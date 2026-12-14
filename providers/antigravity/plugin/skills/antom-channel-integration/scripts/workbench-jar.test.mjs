import test from 'node:test';
import assert from 'node:assert/strict';
import { createZip } from './workbench-archive.mjs';
import { JarMetadataError, readJarMetadata } from './workbench-jar.mjs';

const manifest = value => ({ name: 'META-INF/MANIFEST.MF', data: value });
const properties = (groupId, artifactId, version) => ({
  name: `META-INF/maven/${groupId}/${artifactId}/pom.properties`,
  data: `groupId=${groupId}\nartifactId=${artifactId}\nversion=${version}\n`,
});
const spring = (name, value) => ({ name: `META-INF/spring/${name}.xml`, data: value });

function directoryOffset(archive) {
  return archive.readUInt32LE(archive.length - 6);
}

function descriptorArchive(entry) {
  const archive = createZip([entry]);
  const centralOffset = directoryOffset(archive);
  const local = Buffer.from(archive.subarray(0, centralOffset));
  const central = Buffer.from(archive.subarray(centralOffset));
  const descriptor = Buffer.alloc(16);
  descriptor.writeUInt32LE(0x08074b50);
  local.copy(descriptor, 4, 14, 26);
  local.writeUInt16LE(local.readUInt16LE(6) | 8, 6);
  local.fill(0, 14, 26);
  central.writeUInt16LE(central.readUInt16LE(8) | 8, 8);
  central.writeUInt32LE(centralOffset + descriptor.length, central.length - 6);
  return Buffer.concat([local, descriptor, central]);
}

function unsignedDescriptorArchive(entry) {
  const archive = descriptorArchive(entry);
  const centralOffset = directoryOffset(archive);
  const descriptorOffset = centralOffset - 16;
  const output = Buffer.concat([archive.subarray(0, descriptorOffset), archive.subarray(descriptorOffset + 4)]);
  output.writeUInt32LE(centralOffset - 4, output.length - 6);
  return output;
}

test('JAR metadata reads real manifest versions, own Maven coordinates and the Spring package', () => {
  const archive = createZip([
    manifest('Manifest-Version: 1.0\r\nImplementation-Title: adapter-one\r\nImplementation-Version: 2.4.0\r\nIAIS-SDK-Version: 1.5.3\r\n\r\n'),
    properties('com.example', 'adapter-one', '2.4.0'),
    spring('adapter-one', '<beans><context:component-scan base-package="com.example.adapter"/></beans>'),
    { name: 'com/example/adapter/PaymentService.class', data: Buffer.from([0xca, 0xfe, 0xba, 0xbe]) },
  ]);
  assert.deepEqual(readJarMetadata(archive), {
    version: '2.4.0', sdkVersion: '1.5.3', groupId: 'com.example', artifactId: 'adapter-one', implementationPackage: 'com.example.adapter',
  });
});

test('manifest folding and main-section boundaries preserve the intended version', () => {
  const archive = createZip([
    manifest('Manifest-Version: 1.0\nImplementation-Version: 2.4.0-\n SNAPSHOT\nIAIS-SDK-Version: 1.5.3\n\nName: ignored.class\nImplementation-Version: 9.9.9\n'),
    properties('com.example', 'adapter-one', '0.0.1'),
  ]);
  assert.equal(readJarMetadata(archive).version, '2.4.0-SNAPSHOT');
  assert.equal(readJarMetadata(archive).sdkVersion, '1.5.3');
  assert.deepEqual(readJarMetadata(createZip([manifest('Manifest-Version: 1.0\n\nName: ignored.class\nImplementation-Version: 9.9.9\n') ])), {});
});

test('Maven properties supply escaped and continued coordinates when the manifest omits a version', () => {
  const entry = properties('com.example', 'adapter-one', 'unused');
  entry.data = '# Maven metadata\r\ngroupId : com.ex\\u0061mple\r\nartifactId=adapter-\\\r\n one\r\nversion=2.\\\r\n 4.0\r\n';
  assert.deepEqual(readJarMetadata(createZip([entry])), { version: '2.4.0', groupId: 'com.example', artifactId: 'adapter-one' });
});

test('a title identifies the adapter among dependencies and ambiguous coordinates remain omitted', () => {
  const dependency = properties('org.vendor', 'library', '9.1');
  const own = properties('com.example', 'adapter-one', '2.4');
  assert.deepEqual(readJarMetadata(createZip([own, dependency])), {});
  assert.deepEqual(readJarMetadata(createZip([manifest('Implementation-Title: adapter-one\n'), own, dependency])), {
    version: '2.4', groupId: 'com.example', artifactId: 'adapter-one',
  });
  assert.deepEqual(readJarMetadata(createZip([manifest('Implementation-Version: 3.0\n'), own, dependency])), { version: '3.0' });
});

test('missing metadata and ambiguous or unresolved component scans are left for manual input', () => {
  assert.deepEqual(readJarMetadata(createZip([{ name: 'some/class.class', data: 'synthetic' }])), {});
  assert.equal(readJarMetadata(createZip([
    spring('one', '<context:component-scan base-package="com.example.one"/>'),
    spring('two', '<context:component-scan base-package="com.example.two"/>'),
  ])).implementationPackage, undefined);
  for (const value of [
    '<context:component-scan base-package="${adapter.package}"/>',
    '<context:component-scan base-package="com.example.one,com.example.two"/>',
    '<!-- <context:component-scan base-package="com.example.fake"/> -->',
    '<!DOCTYPE beans SYSTEM "https://example.invalid/beans.dtd"><context:component-scan base-package="com.example.one"/>',
  ]) assert.deepEqual(readJarMetadata(createZip([spring('adapter', value)])), {});
});

test('central-directory sizes support descriptors and stored or deflated metadata', () => {
  const stored = manifest('Implementation-Version: 1\n');
  const deflated = manifest('Implementation-Version: 1.2.3\nComment: ' + 'Repeated metadata. '.repeat(100) + '\n');
  const storedArchive = createZip([stored]);
  const deflatedArchive = createZip([deflated]);
  assert.equal(storedArchive.readUInt16LE(8), 0);
  assert.equal(deflatedArchive.readUInt16LE(8), 8);
  assert.equal(readJarMetadata(storedArchive).version, '1');
  assert.equal(readJarMetadata(deflatedArchive).version, '1.2.3');
  assert.equal(readJarMetadata(descriptorArchive(deflated)).version, '1.2.3');
  assert.equal(readJarMetadata(unsignedDescriptorArchive(deflated)).version, '1.2.3');
});

test('truncated archives, conflicting headers, bad CRC and forged sizes are rejected', () => {
  const valid = createZip([manifest('Implementation-Version: 1\n')]);
  const corrupted = Buffer.from(valid);
  const payload = 30 + corrupted.readUInt16LE(26) + corrupted.readUInt16LE(28);
  corrupted[payload] ^= 1;
  const mismatchedHeader = Buffer.from(valid);
  mismatchedHeader.writeUInt16LE(8, 8);
  const forgedSize = Buffer.from(valid);
  forgedSize.writeUInt32LE(1, directoryOffset(forgedSize) + 24);
  const zip64 = Buffer.from(valid);
  zip64.writeUInt32LE(0xffffffff, zip64.length - 6);
  for (const value of [Buffer.from('PK\u0003\u0004invalid'), valid.subarray(0, -1), corrupted, mismatchedHeader, forgedSize, zip64]) {
    assert.throws(() => readJarMetadata(value), JarMetadataError);
  }
});

test('encrypted metadata, unsupported compression and oversized metadata are rejected before reading', () => {
  const valid = createZip([manifest('Implementation-Version: 1\n')]);
  const encrypted = Buffer.from(valid);
  encrypted.writeUInt16LE(encrypted.readUInt16LE(6) | 1, 6);
  encrypted.writeUInt16LE(encrypted.readUInt16LE(directoryOffset(encrypted) + 8) | 1, directoryOffset(encrypted) + 8);
  const unsupported = Buffer.from(valid);
  unsupported.writeUInt16LE(9, 8);
  unsupported.writeUInt16LE(9, directoryOffset(unsupported) + 10);
  const tooLarge = createZip([manifest('Comment: ' + 'x'.repeat(64 * 1024))]);
  for (const value of [encrypted, unsupported, tooLarge]) assert.throws(() => readJarMetadata(value), JarMetadataError);
});

test('oversized declared identity fields are rejected instead of truncated or reused', () => {
  const archives = [
    createZip([manifest('Implementation-Version: ' + '1'.repeat(101) + '\n')]),
    createZip([manifest('IAIS-SDK-Version: ' + '1'.repeat(101) + '\n')]),
    createZip([properties('com.example', 'adapter-one', '1'.repeat(101))]),
    createZip([spring('one', `<context:component-scan base-package="com.${'long'.repeat(70)}"/>`)]),
  ];
  for (const archive of archives) assert.throws(() => readJarMetadata(archive), JarMetadataError);
});
