const svgNamespace = 'http://www.w3.org/2000/svg';

function endpoints(pane, side) {
  return new Map([...pane.querySelectorAll(`[data-mapping-${side}]`)].map(button => [
    button.dataset.mappingPath, button.closest('.mapping-tree-row'),
  ]));
}

export function mappingScrollportBounds(scrollport) {
  const rect = scrollport.getBoundingClientRect();
  const left = rect.left + scrollport.clientLeft;
  const top = rect.top + scrollport.clientTop;
  return { left, top, right: left + scrollport.clientWidth, bottom: top + scrollport.clientHeight };
}

export function mappingEndpointAnchor(origin) {
  for (let row = origin; row;) {
    const rect = row.getBoundingClientRect();
    if (rect.height) return { row, rect, folded: row !== origin };
    const parent = row.closest('.mapping-tree-node')?.parentElement?.closest('.mapping-tree-node');
    row = parent?.querySelector(':scope > .mapping-tree-row');
  }
  return null;
}

function coordinate(row, viewport, layer) {
  const anchor = mappingEndpointAnchor(row);
  if (!anchor) return null;
  const { rect, folded } = anchor;
  const center = rect.top + rect.height / 2;
  return {
    row: anchor.row,
    folded,
    y: Math.min(viewport.bottom, Math.max(viewport.top, center)) - layer.top,
    top: viewport.top - layer.top,
    bottom: viewport.bottom - layer.top,
    visible: center >= viewport.top && center <= viewport.bottom,
  };
}

function connectionGroups(positions) {
  const byLeftRow = new Map();
  for (const [index, { start, end }] of positions.entries()) {
    if (!start || !end) continue;
    if (!byLeftRow.has(start.row)) byLeftRow.set(start.row, new Map());
    const byRightRow = byLeftRow.get(start.row);
    if (!byRightRow.has(end.row)) byRightRow.set(end.row, []);
    byRightRow.get(end.row).push(index);
  }
  return [...byLeftRow.values()].flatMap(byRightRow => [...byRightRow.values()])
    .filter(indexes => indexes.length > 1 && indexes.some(index => positions[index].start.folded || positions[index].end.folded));
}

function spreadFoldedAnchors(positions, badgeRows) {
  const anchors = new Map();
  for (const { start, end, count } of positions) {
    if (!start || !end) continue;
    for (const endpoint of [start, end]) {
      if (!endpoint.folded) continue;
      const matches = anchors.get(endpoint.row) || { endpoints: [], count: 0 };
      matches.endpoints.push(endpoint);
      matches.count += count;
      anchors.set(endpoint.row, matches);
    }
  }
  for (const [row, { endpoints, count }] of anchors) {
    if (row.dataset.mappingFoldedCount !== String(count)) row.dataset.mappingFoldedCount = String(count);
    if (endpoints.length > 1) {
      const gap = Math.min(7, 24 / (endpoints.length - 1));
      for (const [index, endpoint] of endpoints.entries()) {
        if (!endpoint.visible) continue;
        const offset = (index - (endpoints.length - 1) / 2) * gap;
        endpoint.y = Math.min(endpoint.bottom, Math.max(endpoint.top, endpoint.y + offset));
      }
    }
  }
  for (const row of badgeRows) {
    if (!anchors.has(row)) delete row.dataset.mappingFoldedCount;
  }
  return [...anchors.keys()];
}

function placeTerminal(marker, x, { y, visible, folded }, isHandle = false) {
  marker.setAttribute('cx', x);
  marker.setAttribute('cy', y);
  marker.setAttribute('display', visible && (!isHandle || !folded) ? 'inline' : 'none');
  marker.setAttribute('data-folded', String(folded));
}

function setConnectionGeometry({ paths, terminals }, x1, start, x2, end) {
  const { y: y1 } = start;
  const { y: y2 } = end;
  const bend = (x2 - x1) * 0.48;
  const curve = `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`;
  for (const path of paths) path.setAttribute('d', curve);
  const [startMarker, endMarker, handle] = terminals;
  placeTerminal(startMarker, x1, start);
  placeTerminal(endMarker, x2, end);
  if (handle) placeTerminal(handle, x2, end, true);
}

function svgNode(document, tag, className, attributes = {}) {
  const node = document.createElementNS(svgNamespace, tag);
  node.setAttribute('class', className);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

function createAggregate(layer) {
  const document = layer.ownerDocument;
  const group = svgNode(document, 'g', 'mapping-aggregate mapping-connection', {
    role: 'button', 'aria-haspopup': 'dialog', 'data-mapping-aggregate': '',
  });
  const paths = ['stroke', 'hit'].map(kind => svgNode(document, 'path', `mapping-connection-${kind}`));
  const terminals = [1, 2].map(() => svgNode(document, 'circle', 'mapping-connection-terminal', { r: 3 }));
  const label = svgNode(document, 'g', 'mapping-aggregate-label');
  const background = svgNode(document, 'rect', 'mapping-aggregate-count-bg', { x: -15, y: -10, width: 30, height: 20, rx: 10 });
  const count = svgNode(document, 'text', 'mapping-aggregate-count', { 'text-anchor': 'middle', 'dominant-baseline': 'central' });
  label.append(background, count);
  group.append(...paths, ...terminals, label);
  layer.append(group);
  return { group, paths, terminals, label, count };
}

function setAvailability(group, visible, disabled) {
  group.setAttribute('aria-hidden', String(!visible));
  group.setAttribute('aria-disabled', String(disabled));
  group.setAttribute('tabindex', visible && !disabled ? '0' : '-1');
}

function draw(scene, badgeRows) {
  const { compare, layer, left, right, leftScroll, rightScroll, list, connections, aggregates, aggregateMembers } = scene;
  const bounds = layer.getBoundingClientRect();
  const x1 = left.getBoundingClientRect().right - bounds.left;
  const x2 = right.getBoundingClientRect().left - bounds.left;
  const canDraw = bounds.width > 0 && bounds.height > 0 && x2 > x1;
  const disabled = compare.closest('fieldset')?.disabled === true;
  const leftViewport = mappingScrollportBounds(leftScroll);
  const rightViewport = mappingScrollportBounds(rightScroll);
  const positions = connections.map(({ leftRow, rightRow }) => ({
    start: canDraw ? coordinate(leftRow, leftViewport, bounds) : null,
    end: canDraw ? coordinate(rightRow, rightViewport, bounds) : null,
    count: 1,
  }));
  const groups = connectionGroups(positions);
  const grouped = new Set(groups.flat());
  const firstMembers = new Set(groups.map(([first]) => first));
  for (const [first, aggregate] of aggregates) {
    if (firstMembers.has(first)) continue;
    aggregate.group.remove();
    aggregates.delete(first);
    aggregateMembers.delete(aggregate.group);
  }
  for (const indexes of groups) positions[indexes[0]].count = indexes.length;
  const nextBadgeRows = spreadFoldedAnchors(positions.filter((_, index) => !grouped.has(index) || firstMembers.has(index)), badgeRows);
  let hasFallback = false;

  if (canDraw) layer.setAttribute('viewBox', `0 0 ${bounds.width} ${bounds.height}`);
  for (const [index, connection] of connections.entries()) {
    const { start, end } = positions[index];
    const canRepresent = start !== null && end !== null;
    const visible = canRepresent && !grouped.has(index) && (start.visible || end.visible);
    if (visible) setConnectionGeometry(connection, x1, start, x2, end);
    const { group, fallbackItem } = connection;
    group.setAttribute('data-folded', String(Boolean(start?.folded || end?.folded)));
    setAvailability(group, visible, disabled);
    // Scrolling clips the line without changing the fallback list's layout.
    if (fallbackItem.hidden !== canRepresent) fallbackItem.hidden = canRepresent;
    hasFallback ||= !canRepresent;
  }
  for (const indexes of groups) {
    const first = indexes[0];
    const { start, end } = positions[first];
    const visible = start.visible || end.visible;
    if (!aggregates.has(first)) aggregates.set(first, createAggregate(layer));
    const aggregate = aggregates.get(first);
    setAvailability(aggregate.group, visible, disabled);
    aggregate.group.setAttribute('aria-label', `${indexes.length} 条字段映射，查看详情`);
    aggregate.count.textContent = String(indexes.length);
    aggregateMembers.set(aggregate.group, indexes.map(index => connections[index].member));
    if (visible) {
      setConnectionGeometry(aggregate, x1, start, x2, end);
      aggregate.label.setAttribute('transform', `translate(${(x1 + x2) / 2} ${(start.y + end.y) / 2})`);
    }
  }
  const hideFallback = !hasFallback;
  if (list.hidden !== hideFallback) list.hidden = hideFallback;
  return nextBadgeRows;
}

export function mountMappingConnections(root) {
  const compare = root.querySelector('.mapping-compare');
  const layer = compare?.querySelector('.mapping-connection-layer');
  if (!layer) return null;
  const [left, right] = compare.querySelectorAll('.mapping-compare-pane');
  const [leftScroll, rightScroll] = compare.querySelectorAll('[data-mapping-scroll]');
  const list = compare.parentElement.querySelector('.mapping-connection-list');
  const leftModel = leftScroll.dataset.mappingScroll;
  const leftEndpoints = endpoints(leftScroll, leftModel);
  const rightEndpoints = endpoints(rightScroll, rightScroll.dataset.mappingScroll);
  const fallback = new Map([...list.querySelectorAll('[data-mapping-connection-item]')].map(item => [item.dataset.mappingPath, item]));
  const connections = [...layer.querySelectorAll('[data-mapping-connection]')].map(group => {
    const { mappingPath, mappingAisPath, mappingSide, mappingSource } = group.dataset;
    return {
      group,
      leftRow: leftEndpoints.get(leftModel === 'ais' ? mappingAisPath : mappingPath),
      rightRow: rightEndpoints.get(leftModel === 'ais' ? mappingPath : mappingAisPath),
      fallbackItem: fallback.get(mappingPath),
      paths: group.querySelectorAll('path'),
      terminals: group.querySelectorAll('circle'),
      member: { institution: mappingPath, ais: mappingAisPath, side: mappingSide, source: mappingSource },
    };
  });
  let frame = 0;
  let badgeRows = [];
  const aggregates = new Map();
  const aggregateMembers = new WeakMap();
  const scene = { compare, layer, left, right, leftScroll, rightScroll, list, connections, aggregates, aggregateMembers };
  const repaint = () => {
    badgeRows = draw(scene, badgeRows);
  };
  const refresh = () => {
    if (!frame) frame = requestAnimationFrame(() => {
      frame = 0;
      repaint();
    });
  };
  const layout = typeof ResizeObserver === 'function' ? new ResizeObserver(refresh) : null;
  const folds = new MutationObserver(refresh);
  for (const pane of [left, right, leftScroll, rightScroll]) layout?.observe(pane);
  for (const pane of [leftScroll, rightScroll]) {
    const tree = pane.querySelector(':scope > .mapping-field-tree');
    if (tree) layout?.observe(tree);
    pane.addEventListener('scroll', refresh, { passive: true });
    folds.observe(pane, { attributes: true, attributeFilter: ['hidden'], subtree: true });
  }
  layout?.observe(compare);
  if (!layout) window.addEventListener('resize', refresh);
  repaint();
  return {
    refresh,
    membersFor(group) {
      if (group?.getAttribute('aria-hidden') !== 'false' || group?.getAttribute('aria-disabled') !== 'false') return [];
      return aggregateMembers.get(group) || [];
    },
    disconnect() {
      cancelAnimationFrame(frame);
      layout?.disconnect();
      folds.disconnect();
      for (const aggregate of aggregates.values()) aggregate.group.remove();
      for (const row of badgeRows) delete row.dataset.mappingFoldedCount;
      for (const pane of [leftScroll, rightScroll]) pane.removeEventListener('scroll', refresh);
      if (!layout) window.removeEventListener('resize', refresh);
    },
  };
}
