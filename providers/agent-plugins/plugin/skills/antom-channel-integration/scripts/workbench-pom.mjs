function xmlText(value) {
  if (/&(?![^\s<&;]+;)/.test(value)) throw new Error('Malformed XML escape');
  return value.replace(/&([^;]+);/g, (_, name) => {
    const literal = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[name];
    if (literal !== undefined) return literal;
    const number = /^#\d+$/.test(name) ? Number(name.slice(1)) : /^#x[\da-f]+$/i.test(name) ? parseInt(name.slice(2), 16) : NaN;
    if (!Number.isInteger(number) || number < 1 || number > 0x10ffff || number >= 0xd800 && number <= 0xdfff) throw new Error('Unsupported XML entity');
    return String.fromCodePoint(number);
  });
}

/** Parse local Maven XML as data. DTDs and external entities are unsupported. */
function parseXml(xml) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('External XML declarations are unsupported');
  const root = { name: '', children: [], text: '' };
  const stack = [root];
  let offset = 0;
  let nodes = 0;
  while (offset < xml.length) {
    const next = xml.indexOf('<', offset);
    if (next < 0) { stack.at(-1).text += xmlText(xml.slice(offset)); break; }
    stack.at(-1).text += xmlText(xml.slice(offset, next));
    if (xml.startsWith('<!--', next)) {
      const end = xml.indexOf('-->', next + 4);
      if (end < 0) throw new Error('Unclosed XML comment');
      offset = end + 3;
      continue;
    }
    if (xml.startsWith('<![CDATA[', next)) {
      const end = xml.indexOf(']]>', next + 9);
      if (end < 0) throw new Error('Unclosed XML literal');
      stack.at(-1).text += xml.slice(next + 9, end);
      offset = end + 3;
      continue;
    }
    if (xml.startsWith('<?', next)) {
      const end = xml.indexOf('?>', next + 2);
      if (end < 0) throw new Error('Unclosed XML instruction');
      offset = end + 2;
      continue;
    }
    let quote = '';
    let end = next + 1;
    for (; end < xml.length; end++) {
      const character = xml[end];
      if (quote) { if (character === quote) quote = ''; }
      else if (character === '"' || character === "'") quote = character;
      else if (character === '>') break;
    }
    if (end >= xml.length || quote) throw new Error('Unclosed XML element');
    const content = xml.slice(next + 1, end).trim();
    const match = content.match(/^(\/)?([A-Za-z_][\w.:-]*)([\s\S]*?)\/?$/);
    if (!match) throw new Error('Malformed XML element');
    const [, closing, qualified, tail] = match;
    if (closing) {
      if (tail.trim() || stack.length === 1 || stack.at(-1).qualified !== qualified) throw new Error('Mismatched XML close tag');
      stack.pop();
    } else {
      const attributes = tail.trim().replace(/\/$/, '').trim();
      if (attributes && !/^(?:[A-Za-z_][\w.:-]*\s*=\s*(?:"[^"]*"|'[^']*')\s*)+$/.test(attributes)) throw new Error('Malformed XML attributes');
      const node = { name: qualified.split(':').at(-1), qualified, children: [], text: '' };
      if (++nodes > 10000 || stack.length > 64) throw new Error('Maven XML exceeds parser limits');
      stack.at(-1).children.push(node);
      if (!content.endsWith('/')) stack.push(node);
    }
    offset = end + 1;
  }
  if (stack.length !== 1 || root.children.length !== 1 || root.text.trim()) throw new Error('Malformed Maven XML document');
  return root.children[0];
}

function child(node, name) { return node?.children.find(item => item.name === name); }
function value(node, name) {
  const element = child(node, name);
  if (!element) return '';
  if (element.children.length) throw new Error('Nested Maven scalar');
  return element.text.trim();
}

/** Return declared direct dependencies, resolving only properties present in this POM. */
export function readPomDependencies(data, artifact = {}) {
  const project = parseXml(new TextDecoder('utf-8', { fatal: true }).decode(data));
  if (project.name !== 'project') throw new Error('Expected Maven project');
  const properties = new Map();
  for (const item of child(project, 'properties')?.children || []) {
    if (properties.has(item.name) || item.children.length) throw new Error('Ambiguous Maven property');
    properties.set(item.name, item.text.trim());
  }
  const parent = child(project, 'parent');
  const coordinates = {
    groupId: value(project, 'groupId') || artifact.groupId || value(parent, 'groupId'),
    artifactId: value(project, 'artifactId') || artifact.artifactId || '',
    version: value(project, 'version') || artifact.version || value(parent, 'version'),
  };
  for (const [key, item] of Object.entries(coordinates)) {
    properties.set(`project.${key}`, item);
    properties.set(`pom.${key}`, item);
    if (parent) properties.set(`project.parent.${key}`, value(parent, key));
  }
  const resolve = input => {
    let result = input;
    for (let round = 0; round < 16 && result.includes('${'); round++) {
      const replaced = result.replace(/\$\{([^}]+)\}/g, (literal, name) => properties.get(name) ?? literal);
      if (replaced === result) break;
      result = replaced;
      if (result.length > 8000) throw new Error('Maven property expansion exceeds limits');
    }
    return result.includes('${') ? '' : result.trim();
  };
  const declared = node => ({
    groupId: resolve(value(node, 'groupId')), artifactId: resolve(value(node, 'artifactId')),
    version: resolve(value(node, 'version')), scope: resolve(value(node, 'scope')),
    versionDeclared: Boolean(value(node, 'version')), scopeDeclared: Boolean(value(node, 'scope')),
  });
  const managed = new Map((child(child(project, 'dependencyManagement'), 'dependencies')?.children || [])
    .filter(node => node.name === 'dependency').map(node => {
      const item = declared(node);
      return [`${item.groupId}:${item.artifactId}`, item];
    }));
  const dependencies = [];
  for (const node of child(project, 'dependencies')?.children || []) {
    if (node.name !== 'dependency') continue;
    const item = declared(node);
    if (!item.groupId || !item.artifactId) continue;
    const inherited = managed.get(`${item.groupId}:${item.artifactId}`);
    dependencies.push({
      coordinates: `${item.groupId}:${item.artifactId}`,
      version: item.versionDeclared ? item.version : inherited?.version || '',
      scope: item.scopeDeclared ? item.scope : inherited?.scopeDeclared ? inherited.scope : 'compile',
      purpose: 'Declared in adapter Maven POM',
    });
  }
  return { coordinates: Object.fromEntries(Object.entries(coordinates).map(([key, item]) => [key, resolve(item)])), dependencies };
}
