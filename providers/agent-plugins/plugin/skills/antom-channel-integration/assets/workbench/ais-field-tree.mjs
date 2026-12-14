const maxDepth = 6;
const platformFields = new Set(['requestHeaders', 'channelCode', 'runtimeEnv', 'rawBody', 'domain', 'path']);

export function fieldType(type) {
  let component = type.trim();
  let collectionDepth = 0;
  while (component) {
    if (component.endsWith('[]')) component = component.slice(0, -2).trim();
    else {
      const collection = /^(?:java\.util\.)?(?:List|Set|Collection)\s*<(.+)>$/.exec(component);
      if (!collection) break;
      component = collection[1].trim();
    }
    collectionDepth++;
  }
  return { modelName: component.split('.').at(-1), collectionDepth };
}

/** Expand catalog fields for one message direction and mark only supported bindings selectable. */
export function buildAisFieldTree(contract, catalog, side) {
  if (!contract || !['request', 'response'].includes(side)) return [];
  if (side === 'request' && contract.id?.startsWith('notify')) {
    return (contract.mappingFields?.request || []).map(field => ({
      path:field.path, name:field.path, type:'String', description:'通知处理完成后的原始回执文本',
      selectable:true, types:field.types, children:[],
    }));
  }

  const models = new Map((catalog?.models || []).map(model => [model.name, model]));
  const mappingFields = new Map((contract.mappingFields?.[side] || []).map(field => [field.path, field]));

  function expand(fields, prefix, depth, ancestors) {
    return fields.map(field => {
      const name = field.name;
      const path = prefix ? `${prefix}.${name}` : name;
      const { modelName, collectionDepth } = fieldType(field.type);
      const nested = field.nestedTypes?.includes(modelName) && models.get(modelName);
      const childPrefixDepth = depth + 1 + collectionDepth;
      const children = nested && childPrefixDepth < maxDepth && !ancestors.has(modelName)
        ? expand(nested.fields || [], path + '[]'.repeat(collectionDepth), childPrefixDepth,
          new Set(ancestors).add(modelName))
        : [];
      const supported = !collectionDepth && !nested && mappingFields.get(path);
      const types = supported ? [...supported.types] : [];
      return { path, name, type: field.type, description: field.description || '', children,
        selectable: types.length > 0, types };
    });
  }

  const businessFields = (contract[`${side}Fields`] || []).filter(field => !platformFields.has(field.name));
  return expand(businessFields, '', 0, new Set([contract[`${side}Type`]]));
}
