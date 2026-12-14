import { inflateRawSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { readClassFile } from './workbench-classfile.mjs';
import { readPomDependencies } from './workbench-pom.mjs';

const MAX_ARCHIVE_BYTES = 40 * 1024 * 1024;
const MAX_ENTRIES = 10000;
const MAX_METADATA_FILES = 64;
const MAX_METADATA_BYTES = 64 * 1024;
const MAX_TOTAL_METADATA_BYTES = 512 * 1024;
const MAX_CLASS_BYTES = 2 * 1024 * 1024;
const MAX_CLASS_FILES = 2048;
const MAX_TOTAL_CLASS_BYTES = 32 * 1024 * 1024;
const MAX_POM_BYTES = 256 * 1024;
const utf8 = new TextDecoder('utf-8', { fatal: true });
const crcTable = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

export class JarMetadataError extends Error {
  constructor(message = 'JAR metadata could not be read. Use a standard unencrypted JAR.') {
    super(message);
    this.name = 'JarMetadataError';
    this.status = 422;
  }
}

function requireArchive(condition) {
  if (!condition) throw new JarMetadataError();
}

function crc32(data) {
  let value = 0xffffffff;
  for (const byte of data) value = crcTable[(value ^ byte) & 255] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}

function metadataPath(name) {
  return name === 'META-INF/MANIFEST.MF'
    || /^META-INF\/maven\/[^/]+\/[^/]+\/pom\.properties$/.test(name)
    || /^META-INF\/spring\/[^/]+\.xml$/.test(name);
}

function archiveDirectory(data) {
  requireArchive(Buffer.isBuffer(data) && data.length >= 22 && data.length <= MAX_ARCHIVE_BYTES);
  let end = -1;
  for (let offset = data.length - 22; offset >= Math.max(0, data.length - 22 - 65535); offset--) {
    if (data.readUInt32LE(offset) === 0x06054b50 && offset + 22 + data.readUInt16LE(offset + 20) === data.length) {
      end = offset;
      break;
    }
  }
  requireArchive(end >= 0);
  const entries = data.readUInt16LE(end + 10);
  const size = data.readUInt32LE(end + 12);
  const start = data.readUInt32LE(end + 16);
  requireArchive(data.readUInt16LE(end + 4) === 0 && data.readUInt16LE(end + 6) === 0
    && data.readUInt16LE(end + 8) === entries && entries > 0 && entries <= MAX_ENTRIES
    && size !== 0xffffffff && start !== 0xffffffff && start + size === end);
  return { entries, start, end };
}

function descriptorEnd(data, offset, entry, directoryStart) {
  const matches = start => start + 12 <= directoryStart
    && data.readUInt32LE(start) === entry.crc
    && data.readUInt32LE(start + 4) === entry.compressedSize
    && data.readUInt32LE(start + 8) === entry.size;
  if (offset + 16 <= directoryStart && data.readUInt32LE(offset) === 0x08074b50 && matches(offset + 4)) return offset + 16;
  requireArchive(matches(offset));
  return offset + 12;
}

function localEntry(data, entry, directoryStart) {
  const offset = entry.offset;
  requireArchive(offset + 30 <= directoryStart && data.readUInt32LE(offset) === 0x04034b50);
  const flags = data.readUInt16LE(offset + 6);
  const method = data.readUInt16LE(offset + 8);
  const nameLength = data.readUInt16LE(offset + 26);
  const extraLength = data.readUInt16LE(offset + 28);
  const payloadStart = offset + 30 + nameLength + extraLength;
  const payloadEnd = payloadStart + entry.compressedSize;
  requireArchive(flags === entry.flags && method === entry.method
    && nameLength === entry.nameBytes.length && payloadEnd <= directoryStart
    && data.subarray(offset + 30, offset + 30 + nameLength).equals(entry.nameBytes));
  const descriptor = Boolean(flags & 8);
  for (const [relative, expected] of [[14, entry.crc], [18, entry.compressedSize], [22, entry.size]]) {
    const actual = data.readUInt32LE(offset + relative);
    requireArchive(actual === expected || descriptor && actual === 0);
  }
  const end = descriptor ? descriptorEnd(data, payloadEnd, entry, directoryStart) : payloadEnd;
  return { ...entry, payloadStart, payloadEnd, end };
}

function selectedEntries(data, implementation = false) {
  const directory = archiveDirectory(data);
  const names = new Set();
  const all = [];
  let offset = directory.start;
  let totalSize = 0;
  let selectedCount = 0;
  let classCount = 0;
  let classSize = 0;
  for (let index = 0; index < directory.entries; index++) {
    requireArchive(offset + 46 <= directory.end && data.readUInt32LE(offset) === 0x02014b50);
    const flags = data.readUInt16LE(offset + 8);
    const nameLength = data.readUInt16LE(offset + 28);
    const next = offset + 46 + nameLength + data.readUInt16LE(offset + 30) + data.readUInt16LE(offset + 32);
    requireArchive(next <= directory.end && nameLength > 0 && !(flags & 0x2041) && data.readUInt16LE(offset + 34) === 0);
    const nameBytes = data.subarray(offset + 46, offset + 46 + nameLength);
    const name = flags & 0x800 ? utf8.decode(nameBytes) : nameBytes.toString('latin1');
    requireArchive(!name.startsWith('/') && !/[\\\u0000]/.test(name)
      && !name.split('/').some(part => part === '..' || part === '.') && !names.has(name));
    names.add(name);
    const entry = {
      name, nameBytes, flags, method: data.readUInt16LE(offset + 10), crc: data.readUInt32LE(offset + 16),
      compressedSize: data.readUInt32LE(offset + 20), size: data.readUInt32LE(offset + 24), offset: data.readUInt32LE(offset + 42),
    };
    requireArchive(entry.offset !== 0xffffffff && entry.compressedSize !== 0xffffffff && entry.size !== 0xffffffff);
    const classFile = implementation && name.endsWith('.class') && !name.startsWith('META-INF/versions/');
    const pomFile = implementation && /^META-INF\/maven\/[^/]+\/[^/]+\/pom\.xml$/.test(name);
    if (classFile) {
      classCount++;
      classSize += entry.size;
      entry.limit = MAX_CLASS_BYTES;
      requireArchive(classCount <= MAX_CLASS_FILES && classSize <= MAX_TOTAL_CLASS_BYTES
        && entry.size <= MAX_CLASS_BYTES && entry.compressedSize <= 2 * MAX_CLASS_BYTES && [0, 8].includes(entry.method));
    } else if (pomFile) {
      selectedCount++;
      totalSize += entry.size;
      entry.limit = MAX_POM_BYTES;
      requireArchive(selectedCount <= MAX_METADATA_FILES && totalSize <= MAX_TOTAL_METADATA_BYTES
        && entry.size <= MAX_POM_BYTES && entry.compressedSize <= 2 * MAX_POM_BYTES && [0, 8].includes(entry.method));
    } else if (metadataPath(name)) {
      selectedCount++;
      totalSize += entry.size;
      requireArchive(selectedCount <= MAX_METADATA_FILES && entry.size <= MAX_METADATA_BYTES
        && entry.compressedSize <= 2 * MAX_METADATA_BYTES && totalSize <= MAX_TOTAL_METADATA_BYTES
        && [0, 8].includes(entry.method));
    }
    entry.selected = classFile || pomFile || metadataPath(name);
    all.push(localEntry(data, entry, directory.start));
    offset = next;
  }
  requireArchive(offset === directory.end);
  const ordered = [...all].sort((left, right) => left.offset - right.offset);
  requireArchive(ordered[0].offset === 0);
  for (let index = 1; index < ordered.length; index++) requireArchive(ordered[index].offset >= ordered[index - 1].end);
  return all.filter(entry => entry.selected);
}

function readEntry(data, entry) {
  const compressed = data.subarray(entry.payloadStart, entry.payloadEnd);
  let content = compressed;
  if (entry.method === 8) {
    const inflated = inflateRawSync(compressed, { maxOutputLength: entry.limit || MAX_METADATA_BYTES, info: true });
    requireArchive(inflated.engine.bytesWritten === compressed.length);
    content = inflated.buffer;
  }
  requireArchive(content.length === entry.size && crc32(content) === entry.crc);
  return content;
}

function manifestAttributes(content) {
  const attributes = new Map();
  let name;
  for (const line of utf8.decode(content).split(/\r\n|\n|\r/)) {
    if (!line) break;
    if (line.startsWith(' ')) {
      requireArchive(Boolean(name));
      if (attributes.get(name) !== null) attributes.set(name, attributes.get(name) + line.slice(1));
      continue;
    }
    const match = line.match(/^([A-Za-z0-9][A-Za-z0-9_-]*): (.*)$/);
    requireArchive(Boolean(match));
    name = match[1].toLowerCase();
    attributes.set(name, attributes.has(name) ? null : match[2]);
  }
  return attributes;
}

function propertyEscape(value) {
  return value.replace(/\\u([\da-fA-F]{4})|\\(.)/g, (_, unicode, character) => unicode
    ? String.fromCharCode(parseInt(unicode, 16)) : ({ t: '\t', n: '\n', r: '\r', f: '\f' }[character] ?? character));
}

function mavenProperties(content) {
  const logical = [];
  let continuation = '';
  for (const physical of content.toString('latin1').split(/\r\n|\n|\r/)) {
    const line = continuation ? continuation + physical.trimStart() : physical;
    const trailing = line.match(/\\+$/)?.[0].length || 0;
    if (trailing % 2) continuation = line.slice(0, -1);
    else { logical.push(line); continuation = ''; }
  }
  if (continuation) logical.push(continuation);
  const properties = new Map();
  for (const line of logical) {
    if (/^\s*(?:[#!]|$)/.test(line)) continue;
    const match = line.trimStart().match(/^((?:\\.|[^\\\s:=])+)[ \t\f]*(?:[=:][ \t\f]*)?(.*)$/);
    if (!match) continue;
    const name = propertyEscape(match[1]);
    properties.set(name, properties.has(name) ? null : propertyEscape(match[2]));
  }
  return Object.fromEntries(properties);
}

function coordinate(value) {
  requireArchive(typeof value !== 'string' || value.length <= 255);
  return typeof value === 'string' && /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,254}$/.test(value) ? value : undefined;
}

function version(value) {
  requireArchive(typeof value !== 'string' || value.length <= 100);
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.+~\-]{0,99}$/.test(value.trim()) ? value.trim() : undefined;
}

function springPackages(content) {
  const xml = utf8.decode(content);
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) return [];
  const literal = xml.replace(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>/g, '');
  return [...literal.matchAll(/<context:component-scan\b([^<>]*)>/g)].map(match => {
    const attribute = match[1].match(/\bbase-package\s*=\s*(["'])(.*?)\1/);
    const value = attribute?.[2];
    requireArchive(!value || value.length <= 255);
    return value && /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+$/.test(value) ? value : undefined;
  });
}

/** Read only bounded metadata. Uploaded classes and resources are never executed or extracted. */
export function readJarMetadata(data) {
  try {
    let manifest = new Map();
    const coordinates = [];
    const packages = [];
    for (const entry of selectedEntries(data)) {
      const content = readEntry(data, entry);
      if (entry.name === 'META-INF/MANIFEST.MF') manifest = manifestAttributes(content);
      else if (entry.name.endsWith('/pom.properties')) {
        const properties = mavenProperties(content);
        const item = { groupId: coordinate(properties.groupId), artifactId: coordinate(properties.artifactId), version: version(properties.version) };
        if (item.groupId && item.artifactId && item.version) coordinates.push(item);
      } else packages.push(...springPackages(content));
    }
    const title = manifest.get('implementation-title')?.trim();
    requireArchive(!title || title.length <= 255);
    const matching = coordinates.filter(item => item.artifactId === title);
    const candidates = matching.length ? matching : coordinates;
    const own = candidates.length === 1 ? candidates[0] : undefined;
    const result = {};
    const artifactVersion = version(manifest.get('implementation-version')) || own?.version;
    const sdkVersion = version(manifest.get('iais-sdk-version'));
    if (artifactVersion) result.version = artifactVersion;
    if (sdkVersion) result.sdkVersion = sdkVersion;
    if (own) { result.groupId = own.groupId; result.artifactId = own.artifactId; }
    const uniquePackages = [...new Set(packages)];
    if (uniquePackages.length === 1 && uniquePackages[0]) result.implementationPackage = uniquePackages[0];
    return result;
  } catch (error) {
    if (error instanceof JarMetadataError) throw error;
    throw new JarMetadataError();
  }
}

const contractSnapshot = JSON.parse(readFileSync(new URL('../references/guide/reference/contracts.json', import.meta.url), 'utf8'));
const typesByName = new Map(contractSnapshot.types.map(type => [type.name, type]));
const primitiveDescriptors = { void: 'V', boolean: 'Z', byte: 'B', char: 'C', short: 'S', int: 'I', long: 'J', float: 'F', double: 'D' };

function descriptorType(value, owner) {
  const name = value.replace(/<.*>/, '').trim();
  if (name.endsWith('[]')) return '[' + descriptorType(name.slice(0, -2), owner);
  if (primitiveDescriptors[name]) return primitiveDescriptors[name];
  if (name === 'String') return 'Ljava/lang/String;';
  const qualified = name.includes('.') ? name : owner.imports?.find(item => item.endsWith('.' + name)) || typesByName.get(name)?.qualifiedName;
  if (!qualified) throw new Error('Unknown SDK signature type');
  return 'L' + qualified.replaceAll('.', '/') + ';';
}

function sdkMethodContract(owner, method) {
  return { method: method.name, spi: owner.qualifiedName,
    descriptor: '(' + method.parameters.map(parameter => descriptorType(parameter.type, owner)).join('') + ')' + descriptorType(method.returnType, owner) };
}
const spiContracts = contractSnapshot.spi.map(spi => {
  const owner = typesByName.get(spi.spi);
  return { ...sdkMethodContract(owner, owner.methods.find(item => item.name === spi.method)),
    requestType: spi.requestType, responseType: spi.responseType };
});
const sharedHandler = typesByName.get(contractSnapshot.unifiedWebhook.handler);
const webhookContracts = Object.fromEntries(sharedHandler.methods.map(method => [method.name, sdkMethodContract(sharedHandler, method)]));
const spiNames = new Set([...spiContracts.map(item => item.spi), sharedHandler.qualifiedName]);

function implementedServices(name, classes, seen = new Set()) {
  if (!name || seen.has(name)) return new Set();
  seen.add(name);
  if (spiNames.has(name)) return new Set([name]);
  const type = classes.get(name);
  const result = new Set();
  for (const parent of [...(type?.interfaces || []), type?.superName]) {
    for (const service of implementedServices(parent, classes, seen)) result.add(service);
  }
  return result;
}

// A missing declaration permits an inherited SDK default; an explicit unsupported override blocks it.
function methodImplementation(name, contract, classes, includeInterfaceDefaults = false, seen = new Set()) {
  const parentInterfaces = [];
  while (name && !seen.has(name) && (!includeInterfaceDefaults || !spiNames.has(name))) {
    seen.add(name);
    const type = classes.get(name);
    if (!type) break;
    const method = type.methods.find(method => method.name === contract.method && method.descriptor === contract.descriptor);
    if (method) {
      const implemented = Boolean(method.access & 1) && !(method.access & (0x8 | 0x40 | 0x100 | 0x400 | 0x1000)) && method.code && !method.unsupportedStub;
      return implemented ? type.name : false;
    }
    if (includeInterfaceDefaults) parentInterfaces.push(...type.interfaces);
    name = type.superName;
  }
  for (const parent of parentInterfaces) {
    const inherited = methodImplementation(parent, contract, classes, true, seen);
    if (inherited !== undefined) return inherited;
  }
}

function webhookImplementation(name, classes) {
  if (!methodImplementation(name, webhookContracts.identifyNotifyType, classes, true)) return;
  const decrypt = methodImplementation(name, webhookContracts.verifyAndDecrypt, classes, true);
  if (decrypt) return { implementationClass: name, verificationMethod: 'verifyAndDecrypt' };
  if (decrypt === undefined && methodImplementation(name, webhookContracts.verify, classes, true)) {
    return { implementationClass: name, verificationMethod: 'verify' };
  }
}

function artifactDependencies(entries, data, metadata) {
  const poms = entries.filter(entry => entry.name.endsWith('/pom.xml')).map(entry => {
    const parts = entry.name.split('/');
    return readPomDependencies(readEntry(data, entry), { groupId: parts[2], artifactId: parts[3] });
  });
  const matching = poms.filter(pom => pom.coordinates.groupId === metadata.groupId && pom.coordinates.artifactId === metadata.artifactId);
  const own = matching.length === 1 ? matching[0] : poms.length === 1 ? poms[0] : undefined;
  const dependencies = [...(own?.dependencies || [])];
  const ownCoordinates = own?.coordinates || metadata;
  for (const entry of entries.filter(entry => entry.name.endsWith('/pom.properties'))) {
    const properties = mavenProperties(readEntry(data, entry));
    const groupId = coordinate(properties.groupId);
    const artifactId = coordinate(properties.artifactId);
    const artifactVersion = version(properties.version);
    if (!groupId || !artifactId || !artifactVersion || groupId === ownCoordinates.groupId && artifactId === ownCoordinates.artifactId) continue;
    const coordinates = `${groupId}:${artifactId}`;
    if (dependencies.some(item => item.coordinates === coordinates && item.version === artifactVersion)) continue;
    dependencies.push({ coordinates, version: artifactVersion, scope: 'runtime', purpose: 'Embedded Maven artifact metadata' });
  }
  return dependencies;
}

/** Inspect implemented SDK methods and declared dependencies without loading uploaded classes. */
export function readJarImplementation(data) {
  try {
    const metadata = readJarMetadata(data);
    const entries = selectedEntries(data, true);
    const classes = new Map();
    for (const entry of entries.filter(entry => entry.name.endsWith('.class'))) {
      const type = readClassFile(readEntry(data, entry));
      requireArchive(entry.name === type.name.replaceAll('.', '/') + '.class');
      requireArchive(!classes.has(type.name));
      classes.set(type.name, type);
    }
    const interfaces = [];
    const unifiedHandlers = [];
    for (const type of classes.values()) {
      if (type.access & (0x200 | 0x400 | 0x1000)) continue;
      const services = implementedServices(type.name, classes);
      if (services.has(sharedHandler.qualifiedName)) {
        const handler = webhookImplementation(type.name, classes);
        if (handler) unifiedHandlers.push(handler);
      }
      for (const contract of spiContracts) {
        const declaringClass = services.has(contract.spi) && methodImplementation(type.name, contract, classes);
        if (declaringClass) {
          const { descriptor, ...identity } = contract;
          interfaces.push({ ...identity, implementationClass: type.name, declaringClass });
        }
      }
    }
    interfaces.sort((left, right) => left.method.localeCompare(right.method) || left.implementationClass.localeCompare(right.implementationClass));
    unifiedHandlers.sort((a, b) => a.implementationClass.localeCompare(b.implementationClass));
    return { interfaces, unifiedHandlers, dependencies: artifactDependencies(entries, data, metadata), classNames: [...classes.keys()].sort() };
  } catch (error) {
    if (error instanceof JarMetadataError) throw error;
    throw new JarMetadataError();
  }
}
