const reservedSegments = new Set(['__proto__', 'prototype', 'constructor', 'class']);

export function mappingPathParts(path) {
  if (typeof path !== 'string' || !path || path.length > 140) return null;
  const parts = [];
  for (const segment of path.split('.')) {
    const match = /^([A-Za-z_][A-Za-z0-9_-]*)((?:\[\])*)$/.exec(segment);
    if (!match || reservedSegments.has(match[1].toLowerCase())) return null;
    parts.push(match[1]);
    for (let index = 0; index < match[2].length; index += 2) parts.push('[]');
    if (parts.length > 6) return null;
  }
  return parts;
}

export function arrayMappingPrefixes(path) {
  return [...path.matchAll(/\[\]/g)].map(match => path.slice(0, match.index + 2));
}

export function isMappableFieldPath(path) {
  const parts = mappingPathParts(path);
  return Boolean(parts && parts.at(-1) !== '[]' && parts.filter(part => part === '[]').length <= 1);
}

// A paired array shares one ordered traversal across its mapped scalar fields.
export function arrayMappingConflict(rows, institutionPath, aisPath) {
  const institution = arrayMappingPrefixes(institutionPath);
  const ais = arrayMappingPrefixes(aisPath);
  if (institution.length !== ais.length || institution.length > 1
    || institutionPath.endsWith('[]') || aisPath.endsWith('[]')) return 'depth';
  if (!institution.length) return '';
  for (const row of rows) {
    if (row.path === institutionPath || !row.aisField) continue;
    const [otherInstitution] = arrayMappingPrefixes(row.path);
    const [otherAis] = arrayMappingPrefixes(row.aisField);
    if ((otherInstitution === institution[0] && otherAis !== ais[0])
      || (otherAis === ais[0] && otherInstitution !== institution[0])) return 'pairing';
  }
  return '';
}
