import { iconSvg } from './icon.mjs';

const UI_STATE_BY_CONTAINER = new WeakMap();
const SVG_NS = 'http://www.w3.org/2000/svg';
let emblemInstanceCounter = 0;

function getUiState(container) {
  let state = UI_STATE_BY_CONTAINER.get(container);
  if (!state) {
    state = {
      isAnimating: false,
      pendingProbe: false,
      lastPackId: null,
      lastDims: '',
      liveToggle: false,
      localWarning: '',
      suppressNextClickUntil: 0,
      drag: null,
      windowPointerCleanup: null,
      knownEdgeIds: new Set(),
      edgePackId: null,
    };
    UI_STATE_BY_CONTAINER.set(container, state);
  }
  return state;
}

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getLatestCtx(container, fallbackCtx) {
  return container.__blCtx ?? fallbackCtx;
}

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function createEmblemSpan(svgMarkup, className) {
  const span = document.createElement('span');
  span.className = className;
  span.setAttribute('aria-hidden', 'true');
  if (typeof DOMParser !== 'undefined' && typeof svgMarkup === 'string') {
    const doc = new DOMParser().parseFromString(svgMarkup.trim(), 'image/svg+xml');
    const svgRoot = doc?.documentElement;
    if (
      svgRoot &&
      svgRoot.tagName.toLowerCase() === 'svg' &&
      !doc.querySelector('parsererror')
    ) {
      const idMap = new Map();
      const suffix = `-bl-i${++emblemInstanceCounter}`;
      for (const el of svgRoot.querySelectorAll('[id]')) {
        const oldId = el.getAttribute('id');
        if (!oldId) continue;
        const newId = `${oldId}${suffix}`;
        idMap.set(oldId, newId);
        el.setAttribute('id', newId);
      }
      if (idMap.size > 0) {
        for (const el of [svgRoot, ...svgRoot.querySelectorAll('*')]) {
          for (const attrName of ['fill', 'stroke', 'clip-path']) {
            const val = el.getAttribute(attrName);
            if (!val) continue;
            const m = /^url\(\s*(['"]?)#([a-zA-Z0-9_-]+)\1\s*\)$/i.exec(val.trim());
            if (m && idMap.has(m[2])) {
              el.setAttribute(attrName, `url(#${idMap.get(m[2])})`);
            }
          }
        }
      }
      span.append(document.importNode(svgRoot, true));
    }
  }
  return span;
}

function createHubSvg() {
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 36 36',
    class: 'bl-hub-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  svg.append(
    svgEl('rect', { x: '6', y: '8', width: '24', height: '22', rx: '4', fill: '#0f2942', stroke: '#0f766e', 'stroke-width': '1.8' }),
    svgEl('rect', { x: '11', y: '12', width: '14', height: '10', rx: '2', fill: '#14b8a6' }),
    svgEl('line', { x1: '18', y1: '3', x2: '18', y2: '8', stroke: '#0f766e', 'stroke-width': '2.2', 'stroke-linecap': 'round' }),
    svgEl('circle', { cx: '18', cy: '3', r: '2.2', fill: '#2dd4bf' }),
    svgEl('rect', { x: '13', y: '25', width: '10', height: '5', rx: '1', fill: '#99f6e4' }),
  );
  return svg;
}

function createBoothSvg(className = 'bl-booth-svg') {
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 32 32',
    class: className,
    'aria-hidden': 'true',
    focusable: 'false',
  });
  svg.append(
    svgEl('rect', { x: '5', y: '12', width: '22', height: '16', rx: '3', fill: '#ef5a52', stroke: '#991b1b', 'stroke-width': '1.5' }),
    svgEl('path', { d: 'M3.5 13 L6.5 6.5 H25.5 L28.5 13 Z', fill: '#fb7168', stroke: '#991b1b', 'stroke-width': '1.4', 'stroke-linejoin': 'round' }),
    svgEl('rect', { x: '9.5', y: '16', width: '13', height: '7', rx: '1.5', fill: '#1e293b' }),
  );
  return svg;
}

function createBlockedSvg() {
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 36 36',
    class: 'bl-blocked-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  svg.append(
    svgEl('rect', { x: '5', y: '5', width: '26', height: '26', rx: '5', fill: '#475569', stroke: '#1e293b', 'stroke-width': '1.6' }),
    svgEl('line', { x1: '10', y1: '10', x2: '26', y2: '26', stroke: '#94a3b8', 'stroke-width': '2', 'stroke-linecap': 'round' }),
    svgEl('line', { x1: '26', y1: '10', x2: '10', y2: '26', stroke: '#94a3b8', 'stroke-width': '2', 'stroke-linecap': 'round' }),
  );
  return svg;
}

function announceLive(root, ui, message) {
  const region = root.querySelector('#bl-aria-live');
  if (!region) return;
  ui.liveToggle = !ui.liveToggle;
  region.textContent = ui.liveToggle ? `${message}\u00A0` : message;
}

function boothStatusMeta(status) {
  if (status === 'safe') return { glyph: '=', text: 'Loop Safe' };
  if (status === 'weak') return { glyph: '!', text: 'Weak Link' };
  if (status === 'unplugged') return { glyph: 'x', text: 'Unplugged' };
  if (status === 'linked') return { glyph: '~', text: 'One route' };
  return { glyph: 'o', text: 'Waiting' };
}

function buildBoardPanel(view) {
  const panel = document.createElement('div');
  panel.className = 'bl-board-panel';

  const board = document.createElement('div');
  board.className = 'bl-board';
  board.dataset.rows = String(view.rows);
  board.dataset.cols = String(view.cols);

  const gridWrap = document.createElement('div');
  gridWrap.className = 'bl-grid-wrap';
  gridWrap.style.setProperty('--bl-rows', String(view.rows));
  gridWrap.style.setProperty('--bl-cols', String(view.cols));

  const grid = document.createElement('div');
  grid.className = 'bl-grid';
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', `${view.rows} by ${view.cols} festival plaza cable grid`);
  grid.style.setProperty('--bl-rows', String(view.rows));
  grid.style.setProperty('--bl-cols', String(view.cols));

  for (const cell of view.cells) {
    if (cell.kind === 'hub') {
      const hubEl = document.createElement('div');
      hubEl.id = `bl-tile-${cell.r}-${cell.c}`;
      hubEl.className = 'bl-tile bl-tile--hub';
      hubEl.tabIndex = -1;
      hubEl.dataset.r = String(cell.r);
      hubEl.dataset.c = String(cell.c);
      hubEl.dataset.cellId = cell.key;
      hubEl.setAttribute('aria-label', `Row ${cell.r} column ${cell.c}, Main Hub power source`);
      hubEl.append(createHubSvg());
      const tag = document.createElement('span');
      tag.className = 'bl-node-tag bl-hub-tag';
      tag.textContent = 'HUB';
      hubEl.append(tag);
      grid.append(hubEl);
      continue;
    }

    if (cell.kind === 'booth') {
      const boothEl = document.createElement('div');
      boothEl.id = `bl-booth-${cell.boothId}`;
      boothEl.className = 'bl-tile bl-tile--booth';
      boothEl.tabIndex = -1;
      boothEl.dataset.r = String(cell.r);
      boothEl.dataset.c = String(cell.c);
      boothEl.dataset.cellId = cell.key;
      boothEl.dataset.boothId = cell.boothId;
      boothEl.dataset.status = cell.boothStatus ?? 'waiting';
      boothEl.setAttribute('aria-label', `Row ${cell.r} column ${cell.c}, Booth ${cell.boothId} ${cell.boothName}`);
      boothEl.append(createBoothSvg());

      const idTag = document.createElement('span');
      idTag.className = 'bl-node-tag bl-booth-tag';
      idTag.textContent = cell.boothId;
      boothEl.append(idTag);

      const hintBadge = document.createElement('span');
      hintBadge.className = 'bl-hint-badge bl-tile-hint-badge';
      hintBadge.textContent = 'HINT';
      hintBadge.hidden = true;
      boothEl.append(hintBadge);

      grid.append(boothEl);
      continue;
    }

    if (cell.kind === 'prelaid') {
      const preEl = document.createElement('div');
      preEl.id = `bl-tile-${cell.r}-${cell.c}`;
      preEl.className = 'bl-tile bl-tile--prelaid';
      preEl.tabIndex = -1;
      preEl.dataset.r = String(cell.r);
      preEl.dataset.c = String(cell.c);
      preEl.dataset.cellId = cell.key;
      preEl.setAttribute('aria-label', `Row ${cell.r} column ${cell.c}, pre-laid fixed sidewalk cable`);

      const coord = document.createElement('span');
      coord.className = 'bl-tile-coord';
      coord.textContent = `${cell.r},${cell.c}`;

      const node = document.createElement('span');
      node.className = 'bl-prelaid-node';
      node.setAttribute('aria-hidden', 'true');
      node.textContent = '+';

      preEl.append(coord, node);
      grid.append(preEl);
      continue;
    }

    if (cell.kind === 'blocked') {
      const blkEl = document.createElement('div');
      blkEl.id = `bl-tile-${cell.r}-${cell.c}`;
      blkEl.className = 'bl-tile bl-tile--blocked';
      blkEl.tabIndex = -1;
      blkEl.setAttribute('aria-disabled', 'true');
      blkEl.dataset.r = String(cell.r);
      blkEl.dataset.c = String(cell.c);
      blkEl.dataset.cellId = cell.key;
      blkEl.setAttribute('aria-label', `Row ${cell.r} column ${cell.c}, blocked plaza barrier`);
      blkEl.append(createBlockedSvg());
      grid.append(blkEl);
      continue;
    }

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = `bl-tile-${cell.r}-${cell.c}`;
    btn.className = 'bl-tile bl-tile--open';
    btn.dataset.action = 'toggle-tile';
    btn.dataset.r = String(cell.r);
    btn.dataset.c = String(cell.c);
    btn.dataset.cellId = cell.key;
    btn.dataset.focusKey = `bl-tile-${cell.r}-${cell.c}`;
    btn.dataset.placed = String(cell.kind === 'cable');
    btn.setAttribute('aria-pressed', String(cell.kind === 'cable'));

    const coord = document.createElement('span');
    coord.className = 'bl-tile-coord';
    coord.textContent = `${cell.r},${cell.c}`;
    btn.append(coord);

    const cableNode = document.createElement('span');
    cableNode.className = 'bl-cable-node';
    cableNode.setAttribute('aria-hidden', 'true');
    btn.append(cableNode);

    const hintBadge = document.createElement('span');
    hintBadge.className = 'bl-hint-badge bl-tile-hint-badge';
    hintBadge.textContent = 'HINT';
    hintBadge.hidden = true;
    btn.append(hintBadge);

    grid.append(btn);
  }

  const cablesSvg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: `0 0 ${view.cols * 100} ${view.rows * 100}`,
    class: 'bl-cables-svg',
    preserveAspectRatio: 'none',
    'aria-hidden': 'true',
    focusable: 'false',
  });

  gridWrap.append(grid, cablesSvg);
  board.append(gridWrap);
  panel.append(board);
  return panel;
}

function buildSidePanel(view) {
  const panel = document.createElement('aside');
  panel.className = 'bl-side-panel';
  panel.setAttribute('aria-label', 'Booth power status and Scissor Check controls');

  const actionBar = document.createElement('div');
  actionBar.className = 'bl-action-bar';

  const readout = document.createElement('p');
  readout.id = 'bl-probe-readout';
  readout.className = 'bl-probe-readout';

  const testBtn = document.createElement('button');
  testBtn.type = 'button';
  testBtn.id = 'bl-test-btn';
  testBtn.className = 'bl-test-btn';
  testBtn.dataset.action = 'test-loop';
  testBtn.dataset.focusKey = 'bl-test-btn';

  const testLabel = document.createElement('span');
  testLabel.className = 'bl-test-btn-label';
  testLabel.textContent = 'Run Scissor Check';

  const testHintBadge = document.createElement('span');
  testHintBadge.className = 'bl-hint-badge bl-test-hint-badge';
  testHintBadge.textContent = 'HINT';
  testHintBadge.hidden = true;

  testBtn.append(testLabel, testHintBadge);
  actionBar.append(readout, testBtn);

  const boothsHead = document.createElement('div');
  boothsHead.className = 'bl-booths-head';

  const boothsTitle = document.createElement('span');
  boothsTitle.className = 'bl-booths-title';
  boothsTitle.textContent = 'Festival Booths';

  const boothsSub = document.createElement('span');
  boothsSub.className = 'bl-booths-sub';
  boothsSub.textContent = 'Power Check';

  boothsHead.append(boothsTitle, boothsSub);

  const boothsList = document.createElement('div');
  boothsList.className = 'bl-booths-list';
  boothsList.setAttribute('role', 'group');
  boothsList.setAttribute('aria-label', 'Festival booth connection statuses');

  for (const booth of view.booths) {
    const row = document.createElement('div');
    row.id = `bl-booth-card-${booth.id}`;
    row.className = 'bl-booth-row';
    row.dataset.boothId = booth.id;
    row.dataset.status = booth.status;

    const left = document.createElement('div');
    left.className = 'bl-booth-left';

    const icon = document.createElement('span');
    icon.className = 'bl-booth-mini-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.append(createBoothSvg('bl-booth-mini-svg'));

    const meta = document.createElement('div');
    meta.className = 'bl-booth-meta';

    const nameEl = document.createElement('span');
    nameEl.className = 'bl-booth-title';
    nameEl.textContent = `Booth ${booth.id} (${booth.r},${booth.c})`;

    const subEl = document.createElement('span');
    subEl.className = 'bl-booth-name';
    subEl.textContent = booth.name;

    meta.append(nameEl, subEl);
    left.append(icon, meta);

    const pill = document.createElement('span');
    pill.className = 'bl-booth-pill';
    pill.dataset.status = booth.status;

    const glyph = document.createElement('span');
    glyph.className = 'bl-booth-glyph';
    glyph.setAttribute('aria-hidden', 'true');

    const pillText = document.createElement('span');
    pillText.className = 'bl-booth-pill-text';

    pill.append(glyph, pillText);

    const hintBadge = document.createElement('span');
    hintBadge.className = 'bl-hint-badge bl-booth-hint-badge';
    hintBadge.textContent = 'HINT';
    hintBadge.hidden = true;

    row.append(left, pill, hintBadge);
    boothsList.append(row);
  }

  const legend = document.createElement('p');
  legend.className = 'bl-legend';
  legend.textContent = 'Tap, drag, or use Arrows + Space to lay cables. Click any wire join to snip-test it.';

  panel.append(actionBar, boothsHead, boothsList, legend);
  return panel;
}

function buildSkeleton(container, view, ctx) {
  const ui = getUiState(container);
  if (typeof ui.windowPointerCleanup === 'function') {
    ui.windowPointerCleanup();
    ui.windowPointerCleanup = null;
  }
  container.innerHTML = '';
  ui.isAnimating = false;
  ui.pendingProbe = false;
  ui.lastPackId = view.packId;
  ui.lastDims = `${view.rows}x${view.cols}:${view.booths.map((b) => b.id).join(',')}`;
  ui.localWarning = '';
  ui.drag = null;

  const root = document.createElement('div');
  root.className = 'bl-root';
  root.dataset.blProbing = 'false';
  root.dataset.blSurging = 'false';
  root.dataset.blDragging = 'false';
  root.dataset.solved = String(Boolean(view.solved));

  const liveRegion = document.createElement('div');
  liveRegion.id = 'bl-aria-live';
  liveRegion.className = 'bl-sr-only';
  liveRegion.setAttribute('aria-live', 'polite');
  liveRegion.setAttribute('aria-atomic', 'true');

  const topBar = document.createElement('div');
  topBar.className = 'bl-top-bar';

  const brandCluster = document.createElement('div');
  brandCluster.className = 'bl-brand-cluster';

  const emblem = createEmblemSpan(iconSvg, 'bl-header-emblem');

  const meters = document.createElement('div');
  meters.className = 'bl-meters';

  const cablesSummary = document.createElement('span');
  cablesSummary.id = 'bl-cables-summary';
  cablesSummary.className = 'bl-meter-cables';

  const boothsSummary = document.createElement('span');
  boothsSummary.id = 'bl-booths-summary';
  boothsSummary.className = 'bl-meter-booths';

  meters.append(cablesSummary, boothsSummary);
  brandCluster.append(emblem, meters);

  const statusBanner = document.createElement('p');
  statusBanner.id = 'bl-status-banner';
  statusBanner.className = 'bl-status-banner';
  statusBanner.setAttribute('role', 'status');
  statusBanner.setAttribute('aria-live', 'polite');
  statusBanner.dataset.visible = 'true';
  statusBanner.dataset.tone = 'idle';

  topBar.append(brandCluster, statusBanner);

  const inlineHint = document.createElement('p');
  inlineHint.id = 'bl-inline-hint';
  inlineHint.className = 'bl-inline-hint';
  inlineHint.setAttribute('role', 'status');
  inlineHint.setAttribute('aria-live', 'polite');
  inlineHint.hidden = true;

  const stage = document.createElement('div');
  stage.className = 'bl-stage';
  stage.append(buildBoardPanel(view), buildSidePanel(view));

  root.append(liveRegion, topBar, stage, inlineHint);
  container.append(root);

  wireEvents(container, root, ui, ctx);
}

function findOpenTileAtPoint(root, clientX, clientY) {
  if (typeof document.elementsFromPoint === 'function') {
    const els = document.elementsFromPoint(clientX, clientY);
    for (const el of els) {
      const tile = el.closest?.('.bl-tile--open');
      if (tile && root.contains(tile)) return tile;
    }
  }
  for (const tile of root.querySelectorAll('.bl-tile--open')) {
    const rect = tile.getBoundingClientRect();
    if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
      return tile;
    }
  }
  return null;
}

function moveGridFocus(root, currentTile, key) {
  const dr = key === 'ArrowUp' ? -1 : key === 'ArrowDown' ? 1 : 0;
  const dc = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;
  if (dr === 0 && dc === 0) return false;

  const curR = Number(currentTile.dataset.r);
  const curC = Number(currentTile.dataset.c);
  const board = root.querySelector('.bl-board');
  const rows = Number(board?.dataset.rows ?? 0);
  const cols = Number(board?.dataset.cols ?? 0);

  let nr = curR + dr;
  let nc = curC + dc;
  while (nr >= 1 && nr <= rows && nc >= 1 && nc <= cols) {
    const candidate = root.querySelector(`#bl-tile-${nr}-${nc}`);
    if (candidate && candidate.classList.contains('bl-tile--open')) {
      candidate.focus({ preventScroll: true });
      return true;
    }
    nr += dr;
    nc += dc;
  }
  return false;
}

function wireEvents(container, root, ui, initialCtx) {
  container.__blCtx = initialCtx;

  const applyPaintTile = async (tile, drag) => {
    const ctx = getLatestCtx(container, initialCtx);
    if (ctx.complete || ui.isAnimating || ui.pendingProbe) return;
    const cellId = tile.dataset.cellId;
    if (!cellId || drag.visited.has(cellId)) return;
    const isPlaced = tile.dataset.placed === 'true';
    if (isPlaced === drag.paintPlaced) {
      drag.visited.add(cellId);
      return;
    }
    drag.visited.add(cellId);
    ui.localWarning = '';
    const out = await ctx.dispatch({
      type: 'TOGGLE_TILE',
      r: Number(tile.dataset.r),
      c: Number(tile.dataset.c),
    });
    if (out && !out.accepted && out.reason) {
      ui.localWarning = out.reason;
      updateStatusBanner(root, ui, null);
      announceLive(root, ui, out.reason);
    }
  };

  root.addEventListener('pointerdown', (event) => {
    const curUi = getUiState(container);
    curUi.suppressNextClickUntil = 0;
    const ctx = getLatestCtx(container, initialCtx);
    if (curUi.isAnimating || curUi.pendingProbe || ctx.complete) return;
    if (event.button !== undefined && event.button !== 0 && event.pointerType === 'mouse') return;

    const tile = event.target.closest?.('.bl-tile--open');
    if (!tile || tile.disabled) return;

    curUi.drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      sourceTile: tile,
      paintPlaced: tile.dataset.placed !== 'true',
      dragging: false,
      visited: new Set(),
      queue: Promise.resolve(),
    };
  });

  const handlePointerMove = (event) => {
    if (!root.isConnected) {
      cleanupPointerListeners();
      return;
    }
    const curUi = getUiState(container);
    const drag = curUi.drag;
    if (!drag || event.pointerId !== drag.pointerId) return;

    const dist = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
    if (!drag.dragging && dist >= 8) {
      drag.dragging = true;
      root.dataset.blDragging = 'true';
      drag.queue = drag.queue.then(() => applyPaintTile(drag.sourceTile, drag));
    }
    if (!drag.dragging) return;

    const hovered = findOpenTileAtPoint(root, event.clientX, event.clientY);
    if (hovered && !hovered.disabled) {
      drag.queue = drag.queue.then(() => applyPaintTile(hovered, drag));
    }
  };

  const handlePointerUp = async (event) => {
    if (!root.isConnected) {
      cleanupPointerListeners();
      return;
    }
    const curUi = getUiState(container);
    const drag = curUi.drag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    curUi.drag = null;
    root.dataset.blDragging = 'false';

    if (!drag.dragging) return;
    curUi.suppressNextClickUntil = Date.now() + 40;

    const hovered = findOpenTileAtPoint(root, event.clientX, event.clientY);
    if (hovered && !hovered.disabled) {
      await drag.queue.then(() => applyPaintTile(hovered, drag));
    } else {
      await drag.queue;
    }
  };

  const handlePointerCancel = (event) => {
    if (!root.isConnected) {
      cleanupPointerListeners();
      return;
    }
    const curUi = getUiState(container);
    if (curUi.drag && event.pointerId !== undefined && event.pointerId !== curUi.drag.pointerId) return;
    curUi.drag = null;
    root.dataset.blDragging = 'false';
  };

  const pointerTarget = typeof window !== 'undefined' ? window : root;
  function cleanupPointerListeners() {
    pointerTarget.removeEventListener('pointermove', handlePointerMove);
    pointerTarget.removeEventListener('pointerup', handlePointerUp);
    pointerTarget.removeEventListener('pointercancel', handlePointerCancel);
    if (ui.windowPointerCleanup === cleanupPointerListeners) {
      ui.windowPointerCleanup = null;
    }
  }
  pointerTarget.addEventListener('pointermove', handlePointerMove);
  pointerTarget.addEventListener('pointerup', handlePointerUp);
  pointerTarget.addEventListener('pointercancel', handlePointerCancel);
  ui.windowPointerCleanup = cleanupPointerListeners;

  root.addEventListener('click', async (event) => {
    const curUi = getUiState(container);
    if (Date.now() < curUi.suppressNextClickUntil) return;

    const ctx = getLatestCtx(container, initialCtx);
    if (curUi.isAnimating || curUi.pendingProbe || ctx.complete) return;

    const edgeHit = event.target.closest?.('.bl-edge-hit');
    if (edgeHit && edgeHit.dataset.edgeKey) {
      curUi.pendingProbe = true;
      curUi.localWarning = '';
      try {
        const out = await ctx.dispatch({
          type: 'PROBE_EDGE',
          edgeKey: edgeHit.dataset.edgeKey,
        });
        if (out && !out.accepted && out.reason) {
          curUi.localWarning = out.reason;
          updateStatusBanner(root, curUi, null);
          announceLive(root, curUi, out.reason);
        }
      } finally {
        curUi.pendingProbe = false;
      }
      return;
    }

    const btn = event.target.closest?.('button[data-action]');
    if (!btn || btn.disabled) return;

    const actionType = btn.dataset.action;
    if (actionType === 'toggle-tile') {
      curUi.localWarning = '';
      const out = await ctx.dispatch({
        type: 'TOGGLE_TILE',
        r: Number(btn.dataset.r),
        c: Number(btn.dataset.c),
      });
      if (out && !out.accepted && out.reason) {
        curUi.localWarning = out.reason;
        updateStatusBanner(root, curUi, null);
        announceLive(root, curUi, out.reason);
      }
      return;
    }

    if (actionType === 'test-loop') {
      curUi.pendingProbe = true;
      btn.disabled = true;
      btn.setAttribute('aria-disabled', 'true');
      curUi.localWarning = '';
      try {
        const out = await ctx.dispatch({ type: 'TEST_LOOP' });
        if (out && !out.accepted && out.reason) {
          curUi.localWarning = out.reason;
          updateStatusBanner(root, curUi, null);
          announceLive(root, curUi, out.reason);
        }
      } finally {
        curUi.pendingProbe = false;
        const latestCtx = getLatestCtx(container, initialCtx);
        if (root.isConnected && !curUi.isAnimating && !latestCtx.complete) {
          btn.disabled = false;
          btn.setAttribute('aria-disabled', 'false');
        }
      }
    }
  });

  root.addEventListener('keydown', async (event) => {
    const curUi = getUiState(container);
    if (curUi.isAnimating) return;

    const edgeHit = event.target.closest?.('.bl-edge-hit');
    if (edgeHit && edgeHit.dataset.edgeKey && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      const ctx = getLatestCtx(container, initialCtx);
      if (curUi.pendingProbe || ctx.complete) return;
      curUi.pendingProbe = true;
      curUi.localWarning = '';
      try {
        const out = await ctx.dispatch({
          type: 'PROBE_EDGE',
          edgeKey: edgeHit.dataset.edgeKey,
        });
        if (out && !out.accepted && out.reason) {
          curUi.localWarning = out.reason;
          updateStatusBanner(root, curUi, null);
          announceLive(root, curUi, out.reason);
        }
      } finally {
        curUi.pendingProbe = false;
      }
      return;
    }

    const tile = event.target.closest?.('.bl-tile--open');
    if (!tile) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
      if (moveGridFocus(root, tile, event.key)) {
        event.preventDefault();
      }
    }
  });
}

function updateStatusBanner(root, ui, view, { probing = false, surging = false } = {}) {
  const banner = root.querySelector('#bl-status-banner');
  if (!banner) return;

  if (surging) {
    banner.dataset.visible = 'false';
    void banner.offsetWidth;
    banner.dataset.tone = 'solved';
    banner.dataset.visible = 'true';
    banner.textContent = 'RESILIENT LOOP -- Every booth keeps power around any cut!';
    return;
  }

  if (probing) {
    banner.dataset.tone = 'idle';
    banner.dataset.visible = 'true';
    banner.textContent = 'Running Scissor Check across festival cables...';
    return;
  }

  if (view?.solved) {
    banner.dataset.tone = 'solved';
    banner.dataset.visible = 'true';
    banner.textContent = view.statusMessage;
    return;
  }

  if (ui.localWarning) {
    banner.dataset.tone = 'warn';
    banner.dataset.visible = 'true';
    banner.textContent = ui.localWarning;
    return;
  }

  if (view) {
    const hasWeak = view.weakLinkCount > 0 || view.lastStatus === 'disconnected';
    banner.dataset.tone = hasWeak ? 'mismatch' : (view.singleSnip?.holds ? 'holds' : 'idle');
    banner.dataset.visible = 'true';
    banner.textContent = view.statusMessage;
  }
}

function syncBoardTiles(root, view) {
  const cellMap = new Map(view.cells.map((c) => [c.key, c]));

  for (const tile of root.querySelectorAll('.bl-tile--open')) {
    const cell = cellMap.get(tile.dataset.cellId);
    const placed = cell?.kind === 'cable';
    tile.dataset.placed = String(placed);
    tile.dataset.reachable = String(Boolean(cell?.reachable));
    tile.setAttribute('aria-pressed', String(placed));
    tile.setAttribute(
      'aria-label',
      placed
        ? `Row ${tile.dataset.r} column ${tile.dataset.c}, backup cable placed`
        : `Row ${tile.dataset.r} column ${tile.dataset.c}, open floor tile`,
    );
  }

  for (const boothTile of root.querySelectorAll('.bl-tile--booth')) {
    const cell = cellMap.get(boothTile.dataset.cellId);
    const status = cell?.boothStatus ?? 'waiting';
    boothTile.dataset.status = status;
    const meta = boothStatusMeta(status);
    boothTile.setAttribute(
      'aria-label',
      `Row ${boothTile.dataset.r} column ${boothTile.dataset.c}, Booth ${boothTile.dataset.boothId} ${cell?.boothName ?? ''}, ${meta.text}`,
    );
  }
}

function findContiguousFailureMarkers(view, failingEdges) {
  if (failingEdges.length === 0) return [];
  const cellKindByKey = new Map(view.cells.map((c) => [c.key, c.kind]));
  const adjByCell = new Map();
  const cellCoords = new Map();

  for (const edge of failingEdges) {
    const ka = `${edge.a.r},${edge.a.c}`;
    const kb = `${edge.b.r},${edge.b.c}`;
    cellCoords.set(ka, edge.a);
    cellCoords.set(kb, edge.b);
    if (!adjByCell.has(ka)) adjByCell.set(ka, []);
    if (!adjByCell.has(kb)) adjByCell.set(kb, []);
    adjByCell.get(ka).push({ neighbor: kb, edge });
    adjByCell.get(kb).push({ neighbor: ka, edge });
  }

  const visitedEdges = new Set();
  const markers = [];

  for (const startEdge of failingEdges) {
    if (visitedEdges.has(startEdge.id)) continue;
    const compEdges = [];
    const compCells = new Set();
    const queue = [`${startEdge.a.r},${startEdge.a.c}`];
    const seenCells = new Set(queue);

    while (queue.length > 0) {
      const u = queue.shift();
      compCells.add(u);
      for (const { neighbor, edge } of adjByCell.get(u) ?? []) {
        if (!visitedEdges.has(edge.id)) {
          visitedEdges.add(edge.id);
          compEdges.push(edge);
        }
        if (!seenCells.has(neighbor)) {
          seenCells.add(neighbor);
          queue.push(neighbor);
        }
      }
    }

    const cellList = [...compCells].map((key) => {
      const pt = cellCoords.get(key);
      return { key, r: pt.r, c: pt.c, kind: cellKindByKey.get(key) ?? 'open' };
    });

    const avgR = cellList.reduce((acc, item) => acc + item.r, 0) / cellList.length;
    const avgC = cellList.reduce((acc, item) => acc + item.c, 0) / cellList.length;

    const eccentricity = new Map();
    for (const src of cellList) {
      const dist = new Map([[src.key, 0]]);
      const bfs = [src.key];
      let maxD = 0;
      for (let i = 0; i < bfs.length; i += 1) {
        const cur = bfs[i];
        const d = dist.get(cur);
        if (d > maxD) maxD = d;
        for (const { neighbor } of adjByCell.get(cur) ?? []) {
          if (!dist.has(neighbor)) {
            dist.set(neighbor, d + 1);
            bfs.push(neighbor);
          }
        }
      }
      eccentricity.set(src.key, maxD);
    }

    const isCableTile = (kind) => kind === 'cable' || kind === 'prelaid';
    cellList.sort((a, b) => {
      const eccDiff = eccentricity.get(a.key) - eccentricity.get(b.key);
      if (eccDiff !== 0) return eccDiff;
      const aCable = isCableTile(a.kind) ? 0 : 1;
      const bCable = isCableTile(b.kind) ? 0 : 1;
      if (aCable !== bCable) return aCable - bCable;
      const degDiff = (adjByCell.get(b.key)?.length ?? 0) - (adjByCell.get(a.key)?.length ?? 0);
      if (degDiff !== 0) return degDiff;
      const aDistSq = (a.r - avgR) ** 2 + (a.c - avgC) ** 2;
      const bDistSq = (b.r - avgR) ** 2 + (b.c - avgC) ** 2;
      if (Math.abs(aDistSq - bDistSq) > 1e-6) return aDistSq - bDistSq;
      return a.r - b.r || a.c - b.c;
    });

    const center = cellList[0];
    const incident = adjByCell.get(center.key) ?? [];
    const hasH = incident.some(({ edge }) => edge.orientation === 'h');
    const hasV = incident.some(({ edge }) => edge.orientation === 'v');

    let orientation = 'h';
    let angle = 0;
    if (hasH && hasV) {
      orientation = 'corner';
      let sumDr = 0;
      let sumDc = 0;
      for (const { neighbor } of incident) {
        const nPt = cellCoords.get(neighbor);
        sumDr += nPt.r - center.r;
        sumDc += nPt.c - center.c;
      }
      angle = sumDr * sumDc > 0 ? -45 : 45;
    } else if (hasV) {
      orientation = 'v';
      angle = 90;
    }

    markers.push({
      r: center.r,
      c: center.c,
      cellKey: center.key,
      orientation,
      angle,
      edgeCount: compEdges.length,
    });
  }

  return markers;
}

function createScissorCutMarkerSvg(marker) {
  const cx = (marker.c - 0.5) * 100;
  const cy = (marker.r - 0.5) * 100;
  const g = svgEl('g', {
    class: 'bl-cut-marker',
    'data-cut-cell': marker.cellKey,
    'data-cut-r': String(marker.r),
    'data-cut-c': String(marker.c),
    'data-cut-orientation': marker.orientation,
    'data-cut-angle': String(marker.angle),
    'data-component-edges': String(marker.edgeCount),
    transform: `translate(${cx} ${cy}) rotate(${marker.angle})`,
  });

  const anim = svgEl('g', { class: 'bl-cut-scissor-anim' });
  anim.append(
    svgEl('circle', {
      class: 'bl-cut-halo',
      cx: '0',
      cy: '0',
      r: '22',
    }),
    svgEl('line', {
      class: 'bl-cut-slash',
      x1: '0',
      y1: '-25',
      x2: '0',
      y2: '25',
    }),
    svgEl('circle', {
      class: 'bl-cut-handle',
      cx: '-7',
      cy: '-17',
      r: '5',
    }),
    svgEl('circle', {
      class: 'bl-cut-handle',
      cx: '7',
      cy: '-17',
      r: '5',
    }),
    svgEl('line', {
      class: 'bl-cut-blade bl-cut-blade--left',
      x1: '-5',
      y1: '-12',
      x2: '5',
      y2: '14',
    }),
    svgEl('line', {
      class: 'bl-cut-blade bl-cut-blade--right',
      x1: '5',
      y1: '-12',
      x2: '-5',
      y2: '14',
    }),
    svgEl('circle', {
      class: 'bl-cut-pivot',
      cx: '0',
      cy: '0',
      r: '2.4',
    }),
  );

  g.append(anim);
  return g;
}

function syncCableSvg(root, view, { sweepStatusById = null, newlyAddedIds = null, reducedMotion = false } = {}) {
  const svg = root.querySelector('.bl-cables-svg');
  if (!svg) return;
  svg.innerHTML = '';

  const sortedEdges = [...view.activeEdges].sort((a, b) => a.stepOrder - b.stepOrder || a.id.localeCompare(b.id));
  const failingEdges = [];

  for (const edge of sortedEdges) {
    const x1 = (edge.a.c - 0.5) * 100;
    const y1 = (edge.a.r - 0.5) * 100;
    const x2 = (edge.b.c - 0.5) * 100;
    const y2 = (edge.b.r - 0.5) * 100;

    // Enlarged boundary seam hit line between adjacent active tiles while keeping tile centers clear
    const hx1 = x1 + (x2 - x1) * 0.38;
    const hy1 = y1 + (y2 - y1) * 0.38;
    const hx2 = x1 + (x2 - x1) * 0.62;
    const hy2 = y1 + (y2 - y1) * 0.62;

    const sweep = sweepStatusById?.get(edge.id) ?? null;
    const isFailing = edge.probeStatus === 'weak' || sweep === 'spark';
    if (isFailing) {
      failingEdges.push(edge);
    }

    const isFresh = Boolean(newlyAddedIds && newlyAddedIds.has(edge.id) && !reducedMotion);
    const g = svgEl('g', {
      id: edge.domId,
      class: 'bl-cable-edge',
      'data-edge-key': edge.id,
      'data-probe-status': edge.probeStatus,
      'data-reachable': String(edge.reachable),
      'data-unspool': String(isFresh),
      ...(sweep ? { 'data-probe-sweep': sweep } : {}),
    });

    g.append(
      svgEl('line', {
        class: 'bl-edge-glow',
        x1: String(x1),
        y1: String(y1),
        x2: String(x2),
        y2: String(y2),
      }),
      svgEl('line', {
        class: 'bl-edge-line',
        x1: String(x1),
        y1: String(y1),
        x2: String(x2),
        y2: String(y2),
      }),
    );

    // Festival string-light bulbs along wired cable segments
    for (const frac of [0.3, 0.7]) {
      g.append(
        svgEl('circle', {
          class: 'bl-bulb-dot',
          cx: String(Number((x1 + (x2 - x1) * frac).toFixed(1))),
          cy: String(Number((y1 + (y2 - y1) * frac).toFixed(1))),
          r: '4.2',
          'pointer-events': 'none',
        }),
      );
    }

    // Dual counter-propagating current pulses ONLY on confirmed resilient/safe loop edges
    const isConfirmedSafe =
      edge.probeStatus === 'safe' ||
      Boolean(view.solved) ||
      sweep === 'done';
    if (isConfirmedSafe && edge.reachable) {
      g.append(
        svgEl('line', {
          class: 'bl-edge-pulse-cw',
          x1: String(x1),
          y1: String(y1),
          x2: String(x2),
          y2: String(y2),
          'stroke-linecap': 'round',
          'pointer-events': 'none',
        }),
        svgEl('line', {
          class: 'bl-edge-pulse-ccw',
          x1: String(x1),
          y1: String(y1),
          x2: String(x2),
          y2: String(y2),
          'stroke-linecap': 'round',
          'pointer-events': 'none',
        }),
      );
    }

    // Confirmed single-link weak cut: crackling spark arcs around the midpoint
    if (isFailing && edge.reachable) {
      const mx = (x1 + x2) * 0.5;
      const my = (y1 + y2) * 0.5;
      g.append(
        svgEl('path', {
          class: 'bl-cut-spark',
          d: `M ${mx - 14} ${my - 9} L ${mx - 7} ${my - 18} M ${mx + 10} ${my - 14} L ${mx + 18} ${my - 6} M ${mx - 11} ${my + 13} L ${mx - 18} ${my + 5} M ${mx + 9} ${my + 11} L ${mx + 17} ${my + 19}`,
          'pointer-events': 'none',
        }),
      );
    }

    g.append(
      svgEl('line', {
        class: 'bl-edge-hit',
        'data-edge-key': edge.id,
        'data-focus-key': `bl-edge-hit-${edge.id}`,
        tabindex: '-1',
        role: 'button',
        'aria-label': `Snip-probe wire between ${edge.a.r},${edge.a.c} and ${edge.b.r},${edge.b.c}`,
        x1: String(hx1),
        y1: String(hy1),
        x2: String(hx2),
        y2: String(hy2),
      }),
    );

    svg.append(g);
  }

  for (const marker of findContiguousFailureMarkers(view, failingEdges)) {
    svg.append(createScissorCutMarkerSvg(marker));
  }
}

function syncBoothCards(root, view) {
  for (const booth of view.booths) {
    const card = root.querySelector(`#bl-booth-card-${booth.id}`);
    if (!card) continue;
    card.dataset.status = booth.status;

    const pill = card.querySelector('.bl-booth-pill');
    if (pill) pill.dataset.status = booth.status;

    const meta = boothStatusMeta(booth.status);
    const glyphEl = card.querySelector('.bl-booth-glyph');
    if (glyphEl) glyphEl.textContent = meta.glyph;

    const textEl = card.querySelector('.bl-booth-pill-text');
    if (textEl) textEl.textContent = meta.text;
  }
}

function syncMetersAndControls(root, view, ui, ctx) {
  const cablesEl = root.querySelector('#bl-cables-summary');
  if (cablesEl) {
    cablesEl.textContent = `Cables: ${view.cablesPlaced}/${view.budget} · Par: ${view.par}`;
    cablesEl.dataset.full = String(view.cablesPlaced >= view.budget);
  }

  const boothsEl = root.querySelector('#bl-booths-summary');
  if (boothsEl) {
    if (view.solved && !ui.isAnimating) {
      boothsEl.textContent = `${view.totalBooths}/${view.totalBooths} booths loop-safe`;
    } else if (ui.isAnimating) {
      boothsEl.textContent = `Checking ${view.totalBooths} booths...`;
    } else if (view.tested) {
      boothsEl.textContent = `${view.poweredBooths}/${view.totalBooths} booths powered`;
    } else {
      boothsEl.textContent = `${view.totalBooths} booths · ${view.cablesRemaining} cable${view.cablesRemaining === 1 ? '' : 's'} left`;
    }
  }

  const readout = root.querySelector('#bl-probe-readout');
  if (readout) {
    if (view.solved && !ui.isAnimating) {
      readout.textContent = `Zero weak links confirmed (${view.cablesPlaced}/${view.budget} cables).`;
    } else if (ui.isAnimating) {
      readout.textContent = 'Running Scissor Check across festival cables...';
    } else if (view.cablesPlaced === 0) {
      readout.textContent = `Place up to ${view.budget} cables, then run the Scissor Check.`;
    } else {
      readout.textContent = `${view.cablesPlaced}/${view.budget} cables laid — run Scissor Check or click any wire.`;
    }
  }

  const locked = Boolean(ctx?.complete || ui.isAnimating);
  for (const tile of root.querySelectorAll('.bl-tile--open')) {
    tile.disabled = locked;
    tile.setAttribute('aria-disabled', String(locked));
  }

  const testBtn = root.querySelector('#bl-test-btn');
  if (testBtn) {
    const disabled = locked || ui.pendingProbe;
    testBtn.disabled = disabled;
    testBtn.setAttribute('aria-disabled', String(disabled));
  }
}

function applyActiveHint(root, ctx) {
  const inlineHint = root.querySelector('#bl-inline-hint');
  const activeHint = !ctx?.complete ? ctx?.activeHint : null;

  if (inlineHint) {
    if (activeHint?.text) {
      inlineHint.textContent = activeHint.text;
      inlineHint.hidden = false;
    } else {
      inlineHint.textContent = '';
      inlineHint.hidden = true;
    }
  }

  const targetIds = new Set(
    Array.isArray(activeHint?.target?.targetIds) ? activeHint.target.targetIds : [],
  );

  for (const el of root.querySelectorAll('.bl-tile--booth, .bl-booth-row, #bl-test-btn, .bl-tile--open')) {
    const boothId = el.dataset.boothId;
    const isTarget = targetIds.has(el.id) || (boothId && targetIds.has(`bl-booth-${boothId}`));
    el.dataset.hintTarget = String(Boolean(isTarget));
    const badge = el.querySelector('.bl-hint-badge');
    if (badge) {
      badge.hidden = !isTarget;
    }
  }

  for (const edgeEl of root.querySelectorAll('.bl-cable-edge')) {
    const isEdgeTarget = targetIds.has(edgeEl.id);
    edgeEl.dataset.hintEdge = String(isEdgeTarget);
  }
}

async function runScissorProbeSweep(root, view, ui, ctx, reducedMotion, singleEdgeOnly = false) {
  ui.isAnimating = true;
  root.dataset.blProbing = 'true';
  root.dataset.blSurging = 'false';
  syncBoardTiles(root, view);
  syncMetersAndControls(root, view, ui, ctx);

  if (singleEdgeOnly && view.singleSnip) {
    const sweepMap = new Map();
    sweepMap.set(view.singleSnip.edgeKey, view.singleSnip.holds ? 'checking' : 'spark');
    syncCableSvg(root, view, { sweepStatusById: sweepMap });
    updateStatusBanner(root, ui, view);
    await waitMs(reducedMotion ? 140 : 220);
    if (!root.isConnected) {
      ui.isAnimating = false;
      return;
    }
  } else if (reducedMotion) {
    syncCableSvg(root, view);
    if (view.solved) {
      root.dataset.blSurging = 'true';
      updateStatusBanner(root, ui, view, { surging: true });
      announceLive(root, ui, 'Resilient closed loop confirmed! Every booth stays powered around any cut.');
      await waitMs(250);
    } else {
      syncBoothCards(root, view);
      updateStatusBanner(root, ui, view, { probing: true });
      await waitMs(240);
    }
  } else {
    updateStatusBanner(root, ui, view, { probing: true });
    const byStep = new Map();
    for (const edge of view.activeEdges) {
      if (!edge.reachable) continue;
      const list = byStep.get(edge.stepOrder) ?? [];
      list.push(edge);
      byStep.set(edge.stepOrder, list);
    }
    const steps = [...byStep.keys()].sort((a, b) => a - b);

    if (steps.length === 0) {
      syncCableSvg(root, view);
      await waitMs(240);
    } else {
      const sweepBudgetMs = view.solved ? 340 : 400;
      const stepDelay = Math.max(24, Math.floor(sweepBudgetMs / steps.length));
      const sweepMap = new Map();
      for (let i = 0; i < steps.length; i += 1) {
        if (!root.isConnected) {
          ui.isAnimating = false;
          return;
        }
        if (i > 0) {
          for (const prevEdge of byStep.get(steps[i - 1]) ?? []) {
            sweepMap.set(prevEdge.id, prevEdge.probeStatus === 'weak' ? 'spark' : 'done');
          }
        }
        for (const curEdge of byStep.get(steps[i]) ?? []) {
          sweepMap.set(curEdge.id, curEdge.probeStatus === 'weak' ? 'spark' : 'checking');
        }
        syncCableSvg(root, view, { sweepStatusById: sweepMap });
        applyActiveHint(root, ctx);
        await waitMs(stepDelay);
      }
      if (!root.isConnected) {
        ui.isAnimating = false;
        return;
      }
    }

    if (view.solved) {
      root.dataset.blSurging = 'true';
      syncCableSvg(root, view);
      syncBoothCards(root, view);
      updateStatusBanner(root, ui, view, { surging: true });
      announceLive(root, ui, 'Resilient closed loop confirmed! Every booth stays powered around any cut.');
      await waitMs(280);
    } else {
      syncCableSvg(root, view);
      syncBoothCards(root, view);
      await waitMs(120);
    }
  }

  if (!root.isConnected) {
    ui.isAnimating = false;
    return;
  }

  ui.isAnimating = false;
  root.dataset.blProbing = 'false';
  root.dataset.blSurging = 'false';
  root.dataset.solved = String(Boolean(view.solved));
  syncCableSvg(root, view);
  syncBoothCards(root, view);
  syncMetersAndControls(root, view, ui, ctx);
  updateStatusBanner(root, ui, view);
  applyActiveHint(root, ctx);

  if (!view.solved) {
    announceLive(root, ui, view.statusMessage);
  }
}

export async function renderPlayfield(container, view, ctx) {
  buildSkeleton(container, view, ctx);
  const ui = getUiState(container);
  ui.edgePackId = view.packId;
  ui.knownEdgeIds = new Set(view.activeEdges.map((e) => e.id));
  const root = container.querySelector('.bl-root');
  syncBoardTiles(root, view);
  syncCableSvg(root, view);
  syncBoothCards(root, view);
  syncMetersAndControls(root, view, ui, ctx);
  updateStatusBanner(root, ui, view);
  applyActiveHint(root, ctx);
}

export async function updatePlayfield(container, view, ctx) {
  container.__blCtx = ctx;
  const ui = getUiState(container);
  let root = container.querySelector('.bl-root');
  const dimsKey = `${view.rows}x${view.cols}:${view.booths.map((b) => b.id).join(',')}`;

  if (!root || ui.lastPackId !== view.packId || ui.lastDims !== dimsKey) {
    buildSkeleton(container, view, ctx);
    root = container.querySelector('.bl-root');
  }

  const effects = Array.isArray(ctx?.effects) ? ctx.effects : [];
  const reducedMotion = Boolean(ctx?.reducedMotion);

  if (effects.includes('reset') || effects.includes('undo')) {
    ui.localWarning = '';
  }

  applyActiveHint(root, ctx);

  if (effects.includes('probe')) {
    await runScissorProbeSweep(root, view, ui, ctx, reducedMotion, false);
    return;
  }
  if (effects.includes('probe-edge')) {
    await runScissorProbeSweep(root, view, ui, ctx, reducedMotion, true);
    return;
  }

  root.dataset.blProbing = 'false';
  root.dataset.blSurging = 'false';
  root.dataset.solved = String(Boolean(view.solved));
  if (ui.edgePackId !== view.packId) {
    ui.edgePackId = view.packId;
    ui.knownEdgeIds = new Set(view.activeEdges.map((e) => e.id));
  }
  const newlyAddedIds = new Set();
  for (const edge of view.activeEdges) {
    if (!ui.knownEdgeIds.has(edge.id)) newlyAddedIds.add(edge.id);
  }
  ui.knownEdgeIds = new Set(view.activeEdges.map((e) => e.id));
  syncBoardTiles(root, view);
  syncCableSvg(root, view, { newlyAddedIds, reducedMotion });
  syncBoothCards(root, view);
  syncMetersAndControls(root, view, ui, ctx);
  updateStatusBanner(root, ui, view);
  applyActiveHint(root, ctx);
}
