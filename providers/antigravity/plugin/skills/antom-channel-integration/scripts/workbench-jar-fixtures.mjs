import { readFileSync } from 'node:fs';

const u2 = value => { const buffer = Buffer.alloc(2); buffer.writeUInt16BE(value); return buffer; };
const u4 = value => { const buffer = Buffer.alloc(4); buffer.writeUInt32BE(value); return buffer; };

/** Build small structurally valid class files for static scanner tests, never executed. */
export function createClassFile({ name, superName = 'java.lang.Object', interfaces = [], methods = [], access = 0x21, majorVersion = 52 }) {
  const pool = [];
  const texts = new Map();
  const classNames = new Map();
  const text = value => {
    if (texts.has(value)) return texts.get(value);
    const bytes = Buffer.from(value);
    const index = pool.length + 1;
    pool.push(Buffer.concat([Buffer.from([1]), u2(bytes.length), bytes]));
    texts.set(value, index);
    return index;
  };
  const className = value => {
    if (classNames.has(value)) return classNames.get(value);
    const nameIndex = text(value.replaceAll('.', '/'));
    const index = pool.length + 1;
    pool.push(Buffer.concat([Buffer.from([7]), u2(nameIndex)]));
    classNames.set(value, index);
    return index;
  };
  const thisIndex = className(name);
  const superIndex = superName ? className(superName) : 0;
  const interfaceIndexes = interfaces.map(className);
  const methodBytes = methods.map(method => {
    const nameIndex = text(method.name);
    const descriptorIndex = text(method.descriptor);
    const flags = method.access ?? 1;
    let instructions = method.code || [0x01, 0xb0];
    if (method.throwsOnly) {
      const exception = className(method.throwsOnly.className || 'java.lang.UnsupportedOperationException');
      const constructorName = text('<init>');
      const hasMessage = Object.hasOwn(method.throwsOnly, 'message');
      const constructorType = text(hasMessage ? '(Ljava/lang/String;)V' : '()V');
      const nameAndType = pool.length + 1;
      pool.push(Buffer.concat([Buffer.from([12]), u2(constructorName), u2(constructorType)]));
      const constructor = pool.length + 1;
      pool.push(Buffer.concat([Buffer.from([10]), u2(exception), u2(nameAndType)]));
      const argument = [];
      if (hasMessage) {
        const message = text(method.throwsOnly.message);
        const constant = pool.length + 1;
        pool.push(Buffer.concat([Buffer.from([8]), u2(message)]));
        argument.push(...(method.throwsOnly.wide || constant > 255 ? [0x13, constant >> 8, constant & 255] : [0x12, constant]));
      }
      instructions = [0xbb, exception >> 8, exception & 255, 0x59, ...argument, 0xb7, constructor >> 8, constructor & 255, 0xbf];
    }
    const body = method.code === false || flags & (0x100 | 0x400) ? null : Buffer.from(instructions);
    const attributes = body ? Buffer.concat([u2(text('Code')), u4(12 + body.length), u2(4), u2(4), u4(body.length), body, u2(0), u2(0)]) : Buffer.alloc(0);
    return Buffer.concat([u2(flags), u2(nameIndex), u2(descriptorIndex), u2(body ? 1 : 0), attributes]);
  });
  return Buffer.concat([u4(0xcafebabe), u2(0), u2(majorVersion), u2(pool.length + 1), ...pool,
    u2(access), u2(thisIndex), u2(superIndex), u2(interfaceIndexes.length), ...interfaceIndexes.map(u2),
    u2(0), u2(methodBytes.length), ...methodBytes, u2(0)]);
}

const snapshot = JSON.parse(readFileSync(new URL('../references/guide/reference/contracts.json', import.meta.url), 'utf8'));
const types = new Map(snapshot.types.map(type => [type.name, type]));
const qualified = name => types.get(name)?.qualifiedName || name;

export function createSpiClassFixture(methodNames, { className = 'com.example.synthetic.ChannelAdapter', access } = {}) {
  const contracts = snapshot.spi.filter(item => methodNames.includes(item.method));
  return createClassFile({ name: className, access,
    interfaces: [...new Set(contracts.map(item => qualified(item.spi)))],
    methods: contracts.map(item => ({ name: item.method,
      descriptor: `(L${qualified(item.requestType).replaceAll('.', '/')};)L${qualified(item.responseType).replaceAll('.', '/')};` })),
  });
}
