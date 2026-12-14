import { mappingFieldParent } from './mapping-design.mjs';
import { mappingEndpointAnchor, mappingScrollportBounds } from './mapping-connections.mjs';

const rowSelector = '.mapping-tree-row';
const dragDistance = 5;
const expandDelay = 450;
const scrollEdge = 52;
const svgNamespace = 'http://www.w3.org/2000/svg';

function connectionPath(connection, model) {
  return model === 'ais' ? connection.dataset.mappingAisPath : connection.dataset.mappingPath;
}

function createPreview(compare) {
  const document = compare.ownerDocument;
  const layer = document.createElementNS(svgNamespace, 'svg');
  layer.classList.add('mapping-drag-layer');
  layer.setAttribute('aria-hidden', 'true');
  const stroke = document.createElementNS(svgNamespace, 'path');
  stroke.classList.add('mapping-drag-stroke');
  layer.append(stroke);
  compare.append(layer);
  return { layer, stroke };
}

function suppressReleaseClick(root, pointerId) {
  const document = root.ownerDocument;
  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  const timer = setTimeout(() => controller.abort(), 400);
  const stop = () => {
    clearTimeout(timer);
    controller.abort();
  };

  document.addEventListener('pointerdown', stop, options);
  document.addEventListener('click', event => {
    if (!root.contains(event.target) || !event.detail || (event.pointerId >= 0 && event.pointerId !== pointerId)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    stop();
  }, options);
}

export function mountMappingDrag(root, { getTargets, setBranchExpanded, onDrop }) {
  const compare = root.querySelector('.mapping-compare');
  if (!compare) return null;

  const [left, right] = compare.querySelectorAll('.mapping-compare-pane');
  const leftScroll = left.querySelector('[data-mapping-scroll]');
  const rightScroll = right.querySelector('[data-mapping-scroll]');
  const source = leftScroll.dataset.mappingScroll;
  const target = rightScroll.dataset.mappingScroll;
  const sourceField = `[data-mapping-${source}]`;
  const sourceSelector = `${sourceField}, [data-mapping-drag-handle]`;
  const targetField = `[data-mapping-${target}]`;
  const targetToggle = target === 'ais' ? '[data-mapping-ais-toggle]' : '[data-mapping-toggle]';
  const document = compare.ownerDocument;
  const view = document.defaultView;
  const controller = new AbortController();
  const options = { signal: controller.signal };
  let session;
  let frame = 0;

  function begin(event) {
    if (session || !event.isPrimary || event.button !== 0 || compare.closest('fieldset')?.disabled) return;
    const control = event.target.closest(sourceSelector);
    if (!control) return;
    const connection = control.closest('[data-mapping-connection]');
    if (connection?.getAttribute('aria-disabled') === 'true') return;
    const side = (connection || control).dataset.mappingSide;
    const leftPath = connection ? connectionPath(connection, source) : control.dataset.mappingPath;
    const oldRightPath = connection ? connectionPath(connection, target) : '';
    const origin = connection
      ? leftScroll.querySelector(`${sourceField}[data-mapping-path="${CSS.escape(leftPath)}"]`)
      : control;
    if (!origin) return;

    session = {
      pointerId: event.pointerId, side, leftPath, oldRightPath, control, origin: origin.closest(rowSelector),
      x: event.clientX, y: event.clientY,
    };
  }

  function startDragging(current) {
    const targets = getTargets(source, current.side, current.leftPath, current.oldRightPath);
    if (!targets) return false;

    const parents = new Set();
    current.targets = new Map();
    for (const endpoint of rightScroll.querySelectorAll(targetField)) {
      const path = endpoint.dataset.mappingPath;
      if (!targets.has(path)) continue;
      const row = endpoint.closest(rowSelector);
      row.classList.add('mapping-drop-target');
      current.targets.set(row, path);
      for (let parent = mappingFieldParent(path); parent && !parents.has(parent); parent = mappingFieldParent(parent)) {
        parents.add(parent);
      }
    }
    current.branches = new Map();
    current.openBranches = [];
    current.temporaryBranches = [];
    for (const toggle of rightScroll.querySelectorAll(targetToggle)) {
      const path = toggle.dataset.mappingPath;
      if (toggle.getAttribute('aria-expanded') === 'true') current.openBranches.push(path);
      if (parents.has(path)) current.branches.set(toggle.closest(rowSelector), toggle);
    }
    current.preview = createPreview(compare);
    compare.classList.add('mapping-drag-active');
    current.originAnchor = mappingEndpointAnchor(current.origin)?.row || current.origin;
    current.originAnchor.classList.add('mapping-drag-origin');
    if (current.control.hasAttribute('data-mapping-drag-handle')) current.control.classList.add('mapping-drag-origin');
    compare.setPointerCapture(current.pointerId);
    return true;
  }

  function rowUnderPointer(current) {
    return document.elementFromPoint(current.x, current.y)?.closest(rowSelector);
  }

  function updateTarget(current, row) {
    const target = current.targets.has(row) ? row : null;
    if (target !== current.target) {
      current.target?.classList.remove('mapping-drop-hover');
      target?.classList.add('mapping-drop-hover');
      current.target = target;
    }
    return target;
  }

  function clearPendingExpansion(current) {
    view.clearTimeout(current.expandTimer);
    current.expandTimer = undefined;
    current.hoveredBranch?.classList.remove('mapping-drop-expand-hover');
    current.hoveredBranch = null;
  }

  function updateExpansion(current, row) {
    const toggle = current.branches.get(row);
    const branch = toggle?.getAttribute('aria-expanded') === 'false' ? row : null;
    if (branch === current.hoveredBranch) return;

    clearPendingExpansion(current);
    if (!branch) return;
    current.hoveredBranch = branch;
    branch.classList.add('mapping-drop-expand-hover');
    current.expandTimer = view.setTimeout(() => {
      if (session !== current || !current.preview) return;
      clearPendingExpansion(current);
      if (rowUnderPointer(current) === branch && toggle.getAttribute('aria-expanded') === 'false') {
        current.temporaryBranches.push(toggle);
        setBranchExpanded(toggle, true);
      }
      paint();
      if (!frame) frame = view.requestAnimationFrame(scrollDrag);
    }, expandDelay);
  }

  function paint() {
    if (!session?.preview) return;
    const row = rowUnderPointer(session);
    const target = updateTarget(session, row);
    updateExpansion(session, row);
    const { layer, stroke } = session.preview;
    const bounds = layer.getBoundingClientRect();
    const origin = mappingEndpointAnchor(session.origin)?.rect || session.origin.getBoundingClientRect();
    const leftBounds = mappingScrollportBounds(leftScroll);
    const hit = target?.getBoundingClientRect();
    const x1 = left.getBoundingClientRect().right - bounds.left;
    const y1 = Math.min(leftBounds.bottom, Math.max(leftBounds.top, origin.top + origin.height / 2)) - bounds.top;
    const rightBounds = mappingScrollportBounds(rightScroll);
    const x2 = (hit ? right.getBoundingClientRect().left : session.x) - bounds.left;
    const y2 = (hit ? Math.min(rightBounds.bottom, Math.max(rightBounds.top, hit.top + hit.height / 2)) : session.y) - bounds.top;
    const bend = (x2 - x1) * 0.48;
    layer.setAttribute('viewBox', `0 0 ${bounds.width} ${bounds.height}`);
    stroke.setAttribute('d', `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`);
  }

  function scrollDrag() {
    frame = 0;
    // Keep the branch under the pointer while its expansion is pending.
    if (!session?.preview || session.hoveredBranch) return;
    const bounds = mappingScrollportBounds(rightScroll);
    const headerBottom = document.querySelector('.global-header')?.getBoundingClientRect().bottom ?? 0;
    const top = Math.max(headerBottom, bounds.top);
    const bottom = Math.min(view.innerHeight, bounds.bottom);
    const { x, y } = session;
    if (x < bounds.left || x > bounds.right || y < top || y > bottom) return;
    const edge = Math.min(scrollEdge, (bottom - top) / 3);
    const distance = Math.max(0, y - (bottom - edge)) - Math.max(0, top + edge - y);
    if (!distance) return;

    const position = rightScroll.scrollTop;
    rightScroll.scrollTop += Math.sign(distance) * Math.min(13, Math.ceil(Math.abs(distance) / 4));
    if (rightScroll.scrollTop !== position) frame = view.requestAnimationFrame(scrollDrag);
  }

  function move(event) {
    const current = session;
    if (!current || current.pointerId !== event.pointerId || current.cancelled) return;
    if (!current.preview) {
      if (Math.hypot(event.clientX - current.x, event.clientY - current.y) < dragDistance) return;
      if (!startDragging(current)) {
        session = undefined;
        return;
      }
    }
    event.preventDefault();
    current.x = event.clientX;
    current.y = event.clientY;
    paint();
    if (!frame) frame = view.requestAnimationFrame(scrollDrag);
  }

  function clearPreview(current) {
    if (!current.preview) return;
    clearPendingExpansion(current);
    view.cancelAnimationFrame(frame);
    frame = 0;
    current.preview.layer.remove();
    current.preview = undefined;
    compare.classList.remove('mapping-drag-active');
    current.originAnchor.classList.remove('mapping-drag-origin');
    current.control.classList.remove('mapping-drag-origin');
    for (const row of current.targets.keys()) row.classList.remove('mapping-drop-target', 'mapping-drop-hover');
    for (const toggle of current.temporaryBranches.reverse()) setBranchExpanded(toggle, false);
  }

  function reset() {
    const current = session;
    session = undefined;
    if (!current) return;
    clearPreview(current);
    if (compare.hasPointerCapture(current.pointerId)) compare.releasePointerCapture(current.pointerId);
  }

  function end(event) {
    const current = session;
    if (!current || current.pointerId !== event.pointerId) return;
    if (current.preview || current.cancelled) suppressReleaseClick(root, current.pointerId);
    let rightPath;
    if (current.preview) {
      current.x = event.clientX;
      current.y = event.clientY;
      rightPath = current.targets.get(rowUnderPointer(current));
    }
    reset();
    if (rightPath) onDrop(source, current.side, current.leftPath, rightPath, current.oldRightPath, current.openBranches);
  }

  compare.addEventListener('pointerdown', begin, options);
  view.addEventListener('pointermove', move, options);
  view.addEventListener('pointerup', end, options);
  view.addEventListener('pointercancel', event => {
    if (session?.pointerId === event.pointerId) reset();
  }, options);
  compare.addEventListener('lostpointercapture', event => {
    if (event.target === compare && session?.pointerId === event.pointerId) reset();
  }, options);
  view.addEventListener('blur', reset, options);
  view.addEventListener('resize', paint, options);
  document.addEventListener('scroll', paint, { ...options, capture: true });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !session?.preview) return;
    event.preventDefault();
    event.stopPropagation();
    session.cancelled = true;
    clearPreview(session);
  }, { ...options, capture: true });

  return {
    disconnect() {
      reset();
      controller.abort();
    },
  };
}
