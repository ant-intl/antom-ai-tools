/** Inspect class identity and declared methods without loading or executing Java code. */
export function readClassFile(data) {
  let offset = 0;
  const requireBytes = count => {
    if (!Number.isInteger(count) || count < 0 || offset + count > data.length) throw new Error('Invalid class file bounds');
  };
  const u1 = () => { requireBytes(1); return data.readUInt8(offset++); };
  const u2 = () => { requireBytes(2); const value = data.readUInt16BE(offset); offset += 2; return value; };
  const u4 = () => { requireBytes(4); const value = data.readUInt32BE(offset); offset += 4; return value; };
  const skip = count => { requireBytes(count); offset += count; };
  if (u4() !== 0xcafebabe) throw new Error('Invalid Java class magic');
  u2();
  const majorVersion = u2();
  const count = u2();
  if (count < 1) throw new Error('Invalid constant pool');
  const pool = new Array(count);
  for (let index = 1; index < count; index++) {
    const tag = u1();
    if (tag === 1) {
      const length = u2();
      requireBytes(length);
      // Descriptors and class names use ASCII. Unused literal strings may use JVM modified UTF-8.
      pool[index] = { tag, value: data.subarray(offset, offset + length).toString('utf8') };
      skip(length);
    } else if (tag === 7) pool[index] = { tag, name: u2() };
    else if (tag === 8) pool[index] = { tag, string: u2() };
    else if (tag === 10) pool[index] = { tag, owner: u2(), nameAndType: u2() };
    else if (tag === 12) pool[index] = { tag, name: u2(), descriptor: u2() };
    else if ([3, 4, 9, 11, 17, 18].includes(tag)) skip(4);
    else if ([5, 6].includes(tag)) {
      skip(8);
      if (++index >= count) throw new Error('Invalid wide constant');
    } else if ([16, 19, 20].includes(tag)) skip(2);
    else if (tag === 15) skip(3);
    else throw new Error('Unsupported constant pool entry');
  }
  const text = index => {
    if (pool[index]?.tag !== 1) throw new Error('Invalid constant pool text reference');
    return pool[index].value;
  };
  const className = index => {
    if (pool[index]?.tag !== 7) throw new Error('Invalid class name reference');
    const name = text(pool[index].name);
    const validName = name.split('/').every(part => part === 'module-info' || part === 'package-info'
      || /^[$_\p{ID_Start}][$_\p{ID_Continue}]*$/u.test(part));
    if (!name || !validName) throw new Error('Invalid internal class name');
    return name.replaceAll('/', '.');
  };
  const unsupportedStub = code => {
    // Only recognize the complete javac sequence new/dup/[constant String]/<init>/athrow.
    // Branches, helper calls, side effects and exception handlers remain real implementations.
    if (![8, 10, 11].includes(code.length) || code[0] !== 0xbb || code[3] !== 0x59) return false;
    const owner = code.readUInt16BE(1);
    if (className(owner) !== 'java.lang.UnsupportedOperationException') return false;
    let position = 4;
    let descriptor = '()V';
    if (code[position] === 0x12 || code[position] === 0x13) {
      const constant = code[position] === 0x12 ? code[position + 1] : code.readUInt16BE(position + 1);
      if (pool[constant]?.tag !== 8) return false;
      text(pool[constant].string);
      position += code[position] === 0x12 ? 2 : 3;
      descriptor = '(Ljava/lang/String;)V';
    }
    if (position + 4 !== code.length || code[position] !== 0xb7 || code[position + 3] !== 0xbf) return false;
    const constructor = pool[code.readUInt16BE(position + 1)];
    if (constructor?.tag !== 10 || constructor.owner !== owner) return false;
    const signature = pool[constructor.nameAndType];
    return signature?.tag === 12 && text(signature.name) === '<init>' && text(signature.descriptor) === descriptor;
  };
  const access = u2();
  const name = className(u2());
  const parent = u2();
  const superName = parent ? className(parent) : '';
  const interfaces = Array.from({ length: u2() }, () => className(u2()));
  const attributes = () => {
    const names = []; let stub = false;
    for (let index = 0, length = u2(); index < length; index++) {
      const attribute = text(u2());
      const size = u4();
      requireBytes(size);
      if (attribute === 'Code') {
        if (names.includes('Code')) throw new Error('Duplicate Java method code');
        if (size < 12) throw new Error('Invalid Java method code');
        const codeLength = data.readUInt32BE(offset + 4);
        if (!codeLength || codeLength > 65535 || codeLength + 12 > size) throw new Error('Invalid Java method code length');
        const exceptionOffset = offset + 8 + codeLength;
        const exceptionCount = data.readUInt16BE(exceptionOffset);
        let cursor = exceptionOffset + 2 + exceptionCount * 8;
        const end = offset + size;
        if (cursor + 2 > end) throw new Error('Invalid Java method exception table');
        const nestedCount = data.readUInt16BE(cursor); cursor += 2;
        for (let nested = 0; nested < nestedCount; nested++) {
          if (cursor + 6 > end) throw new Error('Invalid Java code attribute');
          text(data.readUInt16BE(cursor));
          const nestedSize = data.readUInt32BE(cursor + 2); cursor += 6;
          if (cursor + nestedSize > end) throw new Error('Invalid Java code attribute bounds');
          cursor += nestedSize;
        }
        if (cursor !== end) throw new Error('Unexpected Java code attribute trailing bytes');
        stub = exceptionCount === 0 && unsupportedStub(data.subarray(offset + 8, exceptionOffset));
      }
      names.push(attribute);
      skip(size);
    }
    return { names, unsupportedStub: stub };
  };
  for (let index = 0, length = u2(); index < length; index++) {
    u2(); text(u2()); text(u2()); attributes();
  }
  const methods = [];
  for (let index = 0, length = u2(); index < length; index++) {
    const flags = u2();
    const methodName = text(u2());
    const descriptor = text(u2());
    const methodAttributes = attributes();
    methods.push({ name: methodName, descriptor, access: flags, code: methodAttributes.names.includes('Code'), unsupportedStub: methodAttributes.unsupportedStub });
  }
  attributes();
  if (offset !== data.length) throw new Error('Unexpected class file trailing bytes');
  return { name, superName, interfaces, methods, access, majorVersion };
}
