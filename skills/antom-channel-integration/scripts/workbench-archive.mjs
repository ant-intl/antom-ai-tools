import { deflateRawSync, inflateRawSync } from 'node:zlib';

const crcTable = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Create a standard UTF-8 ZIP without a runtime package dependency. */
export function createZip(entries) {
  if (entries.length > 65535) throw new Error('Too many archive entries');
  const local = [], central = [], names = new Set();
  let offset = 0;
  for (const entry of entries) {
    if (typeof entry.name !== 'string' || !entry.name || entry.name.startsWith('/')
      || entry.name.includes('\\') || entry.name.split('/').some(part => !part || part === '..' || part === '.')
      || names.has(entry.name)) throw new Error('Unsafe or duplicate archive path');
    names.add(entry.name);
    const name = Buffer.from(entry.name);
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data);
    if (name.length > 65535 || data.length > 100 * 1024 * 1024) throw new Error('Archive entry is too large');
    const compressed = deflateRawSync(data);
    const payload = compressed.length < data.length ? compressed : data;
    const method = payload === data ? 0 : 8;
    const crc = crc32(data);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0); header.writeUInt16LE(20, 4); header.writeUInt16LE(0x800, 6);
    header.writeUInt16LE(method, 8); header.writeUInt16LE(0x5021, 12);
    header.writeUInt32LE(crc, 14); header.writeUInt32LE(payload.length, 18);
    header.writeUInt32LE(data.length, 22); header.writeUInt16LE(name.length, 26);
    const directory = Buffer.alloc(46);
    directory.writeUInt32LE(0x02014b50, 0); directory.writeUInt16LE(20, 4); directory.writeUInt16LE(20, 6);
    directory.writeUInt16LE(0x800, 8); directory.writeUInt16LE(method, 10); directory.writeUInt16LE(0x5021, 14);
    directory.writeUInt32LE(crc, 16); directory.writeUInt32LE(payload.length, 20);
    directory.writeUInt32LE(data.length, 24); directory.writeUInt16LE(name.length, 28);
    directory.writeUInt32LE(offset, 42);
    local.push(header, name, payload); central.push(directory, name);
    offset += header.length + name.length + payload.length;
    if (offset > 200 * 1024 * 1024) throw new Error('Archive exceeds the workspace export limit');
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

// This reader accepts the workbench writer's own archives, after the caller verifies their stored SHA-256.
export function replaceZipFiles(archive, replacements) {
  const entries = [];
  const pending = new Map(replacements);
  const previous = new Map();
  let offset = 0;
  while (archive.readUInt32LE(offset) === 0x04034b50) {
    const method = archive.readUInt16LE(offset + 8);
    const packedSize = archive.readUInt32LE(offset + 18);
    const size = archive.readUInt32LE(offset + 22);
    const nameStart = offset + 30;
    const start = nameStart + archive.readUInt16LE(offset + 26);
    const name = archive.toString('utf8', nameStart, start);
    const end = start + packedSize;
    if (archive.readUInt16LE(offset + 28) || end > archive.length || size > 100 * 1024 * 1024
      || (method !== 0 && method !== 8)) throw new Error('Invalid workbench source archive');
    const packed = archive.subarray(start, end);
    const data = method === 0 ? packed : inflateRawSync(packed, { maxOutputLength: size });
    const updated = pending.get(name);
    if (updated && !updated.equals(data)) previous.set(name, data);
    pending.delete(name);
    entries.push({name, data: updated ?? data});
    offset = end;
  }
  if (pending.size || archive.readUInt32LE(offset) !== 0x02014b50
    || archive.readUInt32LE(archive.length - 22) !== 0x06054b50
    || entries.length !== archive.readUInt16LE(archive.length - 12)) throw new Error('Incomplete workbench source archive');
  return { bytes: previous.size ? createZip(entries) : archive, previous };
}
