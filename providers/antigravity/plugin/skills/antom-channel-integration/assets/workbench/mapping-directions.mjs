// Legacy workspaces only recorded one decision for the entire plan.
export const mappingDirections = ['request', 'response'];
export const routeKeys = ['DEFAULT', ...Array.from({length:9}, (_, index) => 'V' + (index + 1))];
export const routeKeyOf = item => item?.routeKey || 'DEFAULT';
export const sameRoute = (a, b) => a?.method === b?.method && routeKeyOf(a) === routeKeyOf(b);

export function directionStatus(mapping, item, side) {
  if (mapping?.schemaVersion === 2) return item?.directionStatus?.[side] || 'draft';
  if (mapping?.status === 'manual') return 'manual';
  return mapping?.status === 'confirmed' && item?.[side]?.some(field => field.aisField) ? 'confirmed' : 'draft';
}

export function planStatus(interfaces) {
  const states = interfaces.flatMap(item => mappingDirections.map(side => item.directionStatus[side]));
  if (states.includes('confirmed')) return 'confirmed';
  return states.includes('manual') ? 'manual' : 'draft';
}

function comparableFields(rows) {
  return JSON.stringify((Array.isArray(rows) ? rows : []).filter(field=>field && !field.implicit)
    .map(({path,type,required,aisField})=>[path,type,required,aisField || ''])
    .sort(([a],[b])=>String(a).localeCompare(String(b))));
}

// Save the visible direction and edits made in other tabs. Leave untouched legacy drafts pending.
export function savesDirection(item, previous, side, active) {
  if (item.reuseMapping?.[side]) return false;
  return (sameRoute(active, item) && active.side === side)
    || comparableFields(item[side]) !== comparableFields(previous?.[side]);
}
