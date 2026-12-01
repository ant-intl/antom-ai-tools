import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createZip } from './workbench-archive.mjs';
import { createClassFile, createSpiClassFixture } from './workbench-jar-fixtures.mjs';
import { JarMetadataError, readJarImplementation, readJarMetadata } from './workbench-jar.mjs';
import { readClassFile } from './workbench-classfile.mjs';

const paymentService = 'com.alipay.iacqintegrationhub.channel.sdk.spi.payment.PaymentService';
const refundService = 'com.alipay.iacqintegrationhub.channel.sdk.spi.refund.RefundService';
const payDescriptor = '(Lcom/alipay/iacqintegrationhub/channel/sdk/spi/payment/request/PayRequest;)Lcom/alipay/iacqintegrationhub/channel/sdk/spi/payment/response/PayResponse;';
const classEntry = (name, data) => ({ name: name.replaceAll('.', '/') + '.class', data });
const ownMetadata = [
  { name: 'META-INF/MANIFEST.MF', data: 'Implementation-Title: adapter\nImplementation-Version: 2.4.0\n' },
  { name: 'META-INF/maven/com.example/adapter/pom.properties', data: 'groupId=com.example\nartifactId=adapter\nversion=2.4.0\n' },
];
const ownPom = data => ({ name: 'META-INF/maven/com.example/adapter/pom.xml', data });

test('implementation scan recognizes exact SPI methods and omits inherited SDK defaults or unrelated same-name methods', () => {
  const methods = ['pay', 'inquiryPayment', 'refund', 'notifyPayment', 'notifyVaulting'];
  const archive = createZip([
    classEntry('com.example.ChannelAdapter', createSpiClassFixture(methods, { className: 'com.example.ChannelAdapter' })),
    classEntry('com.example.Unrelated', createClassFile({ name: 'com.example.Unrelated', methods: [{ name: 'pay', descriptor: payDescriptor }] })),
    classEntry('com.example.WrongSignature', createClassFile({ name: 'com.example.WrongSignature', interfaces: [paymentService], methods: [{ name: 'pay', descriptor: '()V' }] })),
  ]);
  const result = readJarImplementation(archive);
  assert.deepEqual(result.interfaces.map(item => item.method).sort(), [...methods].sort());
  assert.ok(result.interfaces.every(item => item.implementationClass === 'com.example.ChannelAdapter'));
  const payment = result.interfaces.find(item => item.method === 'pay');
  assert.equal(payment.spi, paymentService);
  assert.equal(payment.requestType, 'PayRequest');
  assert.equal(payment.responseType, 'PayResponse');
  assert.equal(payment.declaringClass, 'com.example.ChannelAdapter');
  assert.equal(result.interfaces.some(item => item.method === 'cancel'), false);
  assert.equal(result.classNames.length, 3);
  assert.deepEqual(result.dependencies, []);
});

test('implementation scan follows uploaded parent classes and custom interface inheritance', () => {
  const archive = createZip([
    classEntry('com.example.AbstractBase', createClassFile({ name: 'com.example.AbstractBase', access: 0x421,
      interfaces: [paymentService], methods: [{ name: 'pay', descriptor: payDescriptor }] })),
    classEntry('com.example.ConcreteAdapter', createClassFile({ name: 'com.example.ConcreteAdapter', superName: 'com.example.AbstractBase' })),
    classEntry('com.example.CustomRefund', createClassFile({ name: 'com.example.CustomRefund', access: 0x601, interfaces: [refundService] })),
    classEntry('com.example.RefundAdapter', createClassFile({ name: 'com.example.RefundAdapter', interfaces: ['com.example.CustomRefund'],
      methods: [{ name: 'refund', descriptor: '(Lcom/alipay/iacqintegrationhub/channel/sdk/spi/refund/request/RefundRequest;)Lcom/alipay/iacqintegrationhub/channel/sdk/spi/refund/response/RefundResponse;' }] })),
    classEntry('com.example.ConcreteAdapter$1', createClassFile({ name: 'com.example.ConcreteAdapter$1' })),
  ]);
  const result = readJarImplementation(archive);
  assert.deepEqual(result.interfaces.map(item => [item.method, item.implementationClass]), [
    ['pay', 'com.example.ConcreteAdapter'], ['refund', 'com.example.RefundAdapter'],
  ]);
  assert.ok(result.classNames.includes('com.example.ConcreteAdapter$1'));
  assert.equal(result.interfaces.find(item => item.method === 'pay').declaringClass, 'com.example.AbstractBase');
  assert.equal(result.interfaces.find(item => item.method === 'refund').declaringClass, 'com.example.RefundAdapter');
});

test('abstract, static, bridge, synthetic and native methods are excluded from implementation inventory', () => {
  const entries = [0x401, 0x9, 0x41, 0x1001, 0x101].map((access, index) => {
    const name = `com.example.Unsupported${index}`;
    return classEntry(name, createClassFile({ name, interfaces: [paymentService], methods: [{ name: 'pay', descriptor: payDescriptor, access }] }));
  });
  entries.push(classEntry('com.example.SyntheticAdapter', createClassFile({ name: 'com.example.SyntheticAdapter', access: 0x1021,
    interfaces: [paymentService], methods: [{ name: 'pay', descriptor: payDescriptor }] })));
  assert.deepEqual(readJarImplementation(createZip(entries)).interfaces, []);
});

test('scans shared webhook verification and identification together, apart from business methods', () => {
  const owner = 'com.alipay.iacqintegrationhub.channel.sdk.spi.notify.UnifiedNotificationHandler';
  const requestType = 'Lcom/alipay/iacqintegrationhub/channel/sdk/spi/notify/request/UnifiedNotificationRequest;';
  const identify = {name: 'identifyNotifyType', descriptor: '(' + requestType + ')Lcom/alipay/iacqintegrationhub/channel/sdk/enums/NotifyType;'};
  const verify = {name: 'verify', descriptor: '(' + requestType + ')V'};
  const decrypt = {name: 'verifyAndDecrypt', descriptor: '(' + requestType + ')Ljava/lang/String;'};
  const stub = method => ({...method, throwsOnly: {message: 'Implement the institution protocol'}});
  const specs = [
    {name:'example.Plain', methods:[identify, verify]}, {name:'example.Cipher', methods:[identify, decrypt]},
    {name:'example.Unknown', methods:[stub(identify), verify]}, {name:'example.Unverified', methods:[identify, stub(verify)]},
    {name:'example.Shadowed', superName:'example.Plain', methods:[stub(decrypt)]},
    {name:'example.Inherited', superName:'example.Plain', methods:[]},
    {name:'example.Protocol', access:0x601, methods:[verify]},
    {name:'example.Defaults', interfaces:['example.Protocol'], methods:[identify]},
    {name:'example.Unrelated', interfaces:[], methods:[verify, identify]},
  ];
  const entries = specs.map(spec => classEntry(spec.name, createClassFile({interfaces:[owner], ...spec})));
  const scan = readJarImplementation(createZip(entries));
  assert.deepEqual(scan.interfaces, []);
  assert.deepEqual(scan.unifiedHandlers, [
    {implementationClass:'example.Cipher', verificationMethod:'verifyAndDecrypt'},
    {implementationClass:'example.Defaults', verificationMethod:'verify'},
    {implementationClass:'example.Inherited', verificationMethod:'verify'},
    {implementationClass:'example.Plain', verificationMethod:'verify'},
  ]);
});

test('pure unsupported bridges are omitted for no-argument, constant-message and wide-message constructors', () => {
  const entries = [{}, { message: 'Not implemented' }, { message: 'Explicit bridge', wide: true }].map((throwsOnly, index) => {
    const name = `com.example.UnsupportedBridge${index}`;
    const bytes = createClassFile({ name, interfaces: [paymentService], methods: [{ name: 'pay', descriptor: payDescriptor, throwsOnly }] });
    assert.equal(readClassFile(bytes).methods[0].unsupportedStub, true);
    return classEntry(name, bytes);
  });
  const inherited = 'com.example.InheritedUnsupportedBridge';
  entries.push(classEntry(inherited, createClassFile({ name: inherited, superName: 'com.example.UnsupportedBridge0' })));
  const otherException = 'com.example.OtherException';
  entries.push(classEntry(otherException, createClassFile({ name: otherException, interfaces: [paymentService], methods: [
    { name: 'pay', descriptor: payDescriptor, throwsOnly: { className: 'java.lang.IllegalStateException', message: 'Not implemented' } },
  ] })));
  const actual = readJarImplementation(createZip(entries)).interfaces;
  assert.deepEqual(actual.map(item => item.implementationClass), [otherException]);
});

test('Java 8 bytecode distinguishes pure bridges from conditional rejection, handlers and real overrides', async t => {
  const located = process.platform === 'darwin' ? spawnSync('/usr/libexec/java_home', ['-v', '1.8'], { encoding: 'utf8' }) : null;
  const javac = located?.status === 0 ? path.join(located.stdout.trim(), 'bin/javac') : 'javac';
  const available = spawnSync(javac, ['-version'], { encoding: 'utf8' });
  if (available.status !== 0) { t.skip('A local JDK is required for the bytecode regression.'); return; }
  const cache = fileURLToPath(new URL('../../../.cache/', import.meta.url));
  await mkdir(cache, { recursive: true });
  const directory = await mkdtemp(path.join(cache, 'aci-jar-bridge-test-'));
  try {
    const source = path.join(directory, 'source'), classes = path.join(directory, 'classes');
    const files = [];
    const put = async (relative, body) => {
      const filename = path.join(source, relative);
      await mkdir(path.dirname(filename), { recursive: true });
      await writeFile(filename, body);
      files.push(filename);
    };
    await put('com/alipay/iacqintegrationhub/channel/sdk/spi/payment/request/PayRequest.java', 'package com.alipay.iacqintegrationhub.channel.sdk.spi.payment.request; public class PayRequest {}');
    await put('com/alipay/iacqintegrationhub/channel/sdk/spi/payment/response/PayResponse.java', 'package com.alipay.iacqintegrationhub.channel.sdk.spi.payment.response; public class PayResponse {}');
    await put('com/alipay/iacqintegrationhub/channel/sdk/spi/payment/PaymentService.java', `package com.alipay.iacqintegrationhub.channel.sdk.spi.payment; import com.alipay.iacqintegrationhub.channel.sdk.spi.payment.request.PayRequest; import com.alipay.iacqintegrationhub.channel.sdk.spi.payment.response.PayResponse; public interface PaymentService { PayResponse pay(PayRequest request); }`);
    const declarations = {
      PureNoArg: 'implements PaymentService { public PayResponse pay(PayRequest request) { throw new UnsupportedOperationException(); } }',
      PureMessage: 'implements PaymentService { public PayResponse pay(PayRequest request) { throw new UnsupportedOperationException("The pay SPI is not selected"); } }',
      InheritedBridge: 'extends PureMessage {}',
      Conditional: 'implements PaymentService { public PayResponse pay(PayRequest request) { if (request == null) throw new UnsupportedOperationException("Missing request"); return new PayResponse(); } }',
      RuntimeMessage: 'implements PaymentService { public PayResponse pay(PayRequest request) { throw new UnsupportedOperationException(request.toString()); } }',
      Handled: 'implements PaymentService { public PayResponse pay(PayRequest request) { try { throw new UnsupportedOperationException("Handled"); } catch (UnsupportedOperationException expected) { return new PayResponse(); } } }',
      Normal: 'implements PaymentService { public PayResponse pay(PayRequest request) { return new PayResponse(); } }',
      RealOverride: 'extends PureMessage { public PayResponse pay(PayRequest request) { return new PayResponse(); } }',
      SideEffect: 'implements PaymentService { private static int counter; public PayResponse pay(PayRequest request) { counter++; throw new UnsupportedOperationException("After logic"); } }',
      AbstractReal: 'implements PaymentService { public PayResponse pay(PayRequest request) { return new PayResponse(); } }',
      RejectedOverride: 'extends AbstractReal { public PayResponse pay(PayRequest request) { throw new UnsupportedOperationException("Disabled"); } }',
    };
    for (const [name, declaration] of Object.entries(declarations)) {
      await put(`com/example/real/${name}.java`, `package com.example.real; import com.alipay.iacqintegrationhub.channel.sdk.spi.payment.PaymentService; import com.alipay.iacqintegrationhub.channel.sdk.spi.payment.request.PayRequest; import com.alipay.iacqintegrationhub.channel.sdk.spi.payment.response.PayResponse; public ${name === 'AbstractReal' ? 'abstract ' : ''}class ${name} ${declaration}`);
    }
    await mkdir(classes, { recursive: true });
    const compiled = spawnSync(javac, ['-source', '8', '-target', '8', '-d', classes, ...files], { encoding: 'utf8', timeout: 15000 });
    assert.equal(compiled.status, 0, compiled.stderr || compiled.error?.message);
    const entries = await Promise.all(Object.keys(declarations).map(async name => {
      const bytes = await readFile(path.join(classes, 'com/example/real', name + '.class'));
      const type = readClassFile(bytes);
      assert.equal(type.majorVersion, 52);
      if (['PureNoArg', 'PureMessage', 'RejectedOverride'].includes(name)) assert.equal(type.methods.find(method => method.name === 'pay').unsupportedStub, true, name);
      if (['Conditional', 'RuntimeMessage', 'Handled', 'Normal', 'RealOverride', 'SideEffect'].includes(name)) assert.equal(type.methods.find(method => method.name === 'pay').unsupportedStub, false, name);
      return classEntry(`com.example.real.${name}`, bytes);
    }));
    assert.deepEqual(readJarImplementation(createZip(entries)).interfaces.map(item => item.implementationClass), [
      'Conditional', 'Handled', 'Normal', 'RealOverride', 'RuntimeMessage', 'SideEffect',
    ].map(name => `com.example.real.${name}`));
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('dependency scan reads own direct Maven dependencies, local properties and embedded coordinates', () => {
  const archive = createZip([...ownMetadata, ownPom(`<?xml version="1.0"?>
    <project xmlns="http://maven.apache.org/POM/4.0.0">
      <modelVersion>4.0.0</modelVersion><groupId>com.example</groupId><artifactId>adapter</artifactId><version>2.4.0</version>
      <properties><sdk.version>1.5.3</sdk.version><managed.version>8.1</managed.version></properties>
      <dependencyManagement><dependencies><dependency><groupId>org.vendor</groupId><artifactId>managed</artifactId><version>\${managed.version}</version><scope>runtime</scope></dependency></dependencies></dependencyManagement>
      <dependencies>
        <dependency><groupId>com.alipay.iacqintegrationhub</groupId><artifactId>common-sdk</artifactId><version>\${sdk.version}</version><scope>provided</scope></dependency>
        <dependency><groupId>org.vendor</groupId><artifactId>managed</artifactId></dependency>
        <dependency><groupId>org.example</groupId><artifactId>unknown-parent-version</artifactId><version>\${external.version}</version></dependency>
      </dependencies>
      <!-- <dependencies><dependency><groupId>fake</groupId><artifactId>ignored</artifactId></dependency></dependencies> -->
    </project>`),
    { name: 'META-INF/maven/org.third/embedded/pom.properties', data: 'groupId=org.third\nartifactId=embedded\nversion=5.0\n' },
  ]);
  const result = readJarImplementation(archive);
  assert.deepEqual(result.dependencies.map(({ coordinates, version, scope }) => ({ coordinates, version, scope })), [
    { coordinates: 'com.alipay.iacqintegrationhub:common-sdk', version: '1.5.3', scope: 'provided' },
    { coordinates: 'org.vendor:managed', version: '8.1', scope: 'runtime' },
    { coordinates: 'org.example:unknown-parent-version', version: '', scope: 'compile' },
    { coordinates: 'org.third:embedded', version: '5.0', scope: 'runtime' },
  ]);
  assert.equal(result.dependencies.some(item => item.coordinates === 'com.example:adapter'), false);
  assert.deepEqual(readJarMetadata(archive), { version: '2.4.0', groupId: 'com.example', artifactId: 'adapter' });
});

test('dependency scan never resolves an external POM and rejects malformed local XML', () => {
  for (const pom of [
    '<!DOCTYPE project SYSTEM "https://example.invalid/pom.dtd"><project/>',
    '<project><dependencies></project>',
    '<project><dependencies><dependency><groupId>&external;</groupId></dependency></dependencies></project>',
  ]) assert.throws(() => readJarImplementation(createZip([...ownMetadata, ownPom(pom)])), JarMetadataError);
  const unresolved = createZip([...ownMetadata, ownPom('<project><parent><groupId>org.external</groupId><artifactId>parent</artifactId><version>9</version></parent><artifactId>adapter</artifactId><dependencies><dependency><groupId>org.vendor</groupId><artifactId>library</artifactId></dependency></dependencies></project>')]);
  assert.equal(readJarImplementation(unresolved).dependencies[0].version, '');
});

test('classfile corruption and class expansion limits fail safely while metadata-only reading stays compatible', () => {
  const valid = createSpiClassFixture(['pay']);
  const badMagic = Buffer.from(valid);
  badMagic[0] = 0;
  const badPool = Buffer.from(valid);
  badPool[10] = 255;
  const codeHeader = valid.indexOf(Buffer.from([0, 4, 0, 4, 0, 0, 0, 2, 1, 0xb0, 0, 0, 0, 0]));
  assert.notEqual(codeHeader, -1);
  const badExceptions = Buffer.from(valid);
  badExceptions.writeUInt16BE(0xffff, codeHeader + 10);
  const badNestedAttributes = Buffer.from(valid);
  badNestedAttributes.writeUInt16BE(1, codeHeader + 12);
  for (const bytes of [valid.subarray(0, valid.length - 1), badMagic, badPool, badExceptions, badNestedAttributes]) {
    assert.throws(() => readJarImplementation(createZip([classEntry('com.example.Bad', bytes)])), JarMetadataError);
  }
  assert.throws(() => readJarImplementation(createZip([classEntry('com.example.WrongLocation', valid)])), JarMetadataError);
  const oversized = createZip([classEntry('com.example.Large', Buffer.alloc(2 * 1024 * 1024 + 1))]);
  assert.throws(() => readJarImplementation(oversized), JarMetadataError);
  assert.deepEqual(readJarMetadata(oversized), {});
});
