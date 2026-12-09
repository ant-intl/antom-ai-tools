#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadContracts } from './workbench-contracts.mjs';

const usage = 'Usage: aci-contract.mjs [--project <dir>] [--spi <method>] | --model <name>';
class QueryError extends Error {}

function options(args) {
  const flags = new Map();
  for (let i = 0; i < args.length; i += 2) {
    const flag = args[i], value = args[i + 1];
    if (!['--project', '--spi', '--model'].includes(flag) || flags.has(flag)
        || !value?.trim() || value.startsWith('--')) throw new QueryError(usage);
    flags.set(flag, value);
  }
  if (flags.has('--model') && flags.size > 1) throw new QueryError(usage);
  return { project: flags.get('--project'), spi: flags.get('--spi'), model: flags.get('--model') };
}

async function projectMethods(project, methods, read) {
  let spi;
  try {
    spi = JSON.parse(await read(path.join(project, 'adapter-spec.json'), 'utf8'))?.spi;
  } catch {
    // Parse and filesystem errors can contain local paths and raw manifest text.
    throw new QueryError('Cannot read or parse adapter-spec.json in the project directory.');
  }
  if (!Array.isArray(spi) || !spi.length || new Set(spi).size !== spi.length
      || !spi.every(id => methods.some(method => method.id === id))) {
    throw new QueryError('Expected a nonempty list of unique, known SPI names in adapter-spec.json.');
  }
  return methods.filter(method => spi.includes(method.id));
}

function summary({ id, service, availability, signature, purpose }) {
  return { id, service, availability, signature, purpose };
}

function compact(record) {
  return Object.fromEntries(Object.entries(record).filter(([, value]) =>
    value != null && value !== '' && (!Array.isArray(value) || value.length)));
}

// Keep source paths once per declaring class. Preserve method-specific field notes.
function describe(model, fields, sources) {
  sources[model.name] = model.source.path;
  const result = fields.map(field => {
    const { name, type, inheritedFrom, requirement, requirementText, description, format, note,
      nestedTypes, enumTypes, relatedEnumTypes, annotations, defaultValue, source } = field;
    sources[inheritedFrom] = source.path;
    return compact({ name, type, inheritedFrom, line: source.line, requirement,
      requirementText: /^Not (explicitly )?specified\b/i.test(requirementText) ? undefined : requirementText,
      description, format, note, nestedTypes, enumTypes, relatedEnumTypes, annotations, defaultValue });
  });
  return { name: model.name, extends: model.extends, fields: result };
}

export async function queryContracts(args, read = readFile) {
  const { project, spi, model } = options(args);
  const catalog = await loadContracts();
  const metadata = { sdkVersion: catalog.sdkVersion, asOf: catalog.asOf };
  const findModel = name => catalog.models.find(item => item.name === name || item.qualifiedName === name);
  const sources = {};
  if (model) {
    const item = findModel(model);
    if (!item) throw new QueryError('Unknown SDK model or enum.');
    return { ...metadata, kind: item.kind, qualifiedName: item.qualifiedName, description: item.description,
      ...describe(item, item.fields, sources), ...(item.kind === 'enum' ? { values: item.values } : {}), sources };
  }
  const methods = project ? await projectMethods(project, catalog.methods, read) : catalog.methods;
  if (!spi) return { ...metadata, methods: methods.map(summary) };
  const method = methods.find(item => item.id === spi);
  if (!method) throw new QueryError('Unknown SPI or method outside the selected project. List methods without --spi.');
  return { ...metadata, ...summary(method), notes: method.notes, source: method.source,
    request: describe(findModel(method.requestType), method.requestFields, sources),
    response: describe(findModel(method.responseType), method.responseFields, sources), sources };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log(JSON.stringify(await queryContracts(process.argv.slice(2))));
  } catch (error) {
    console.error(JSON.stringify({ error: error instanceof QueryError ? error.message : 'Cannot load the bundled SDK contracts.' }));
    process.exitCode = 1;
  }
}
