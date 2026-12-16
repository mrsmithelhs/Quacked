import { iconSvg } from './icon.mjs';

const UI_STATE_BY_CONTAINER = new WeakMap();
const SVG_NS = 'http://www.w3.org/2000/svg';
const MAX_VISIBLE_CIRCLES = 3;
let emblemInstanceCounter = 0;

function getUiState(container) {
  let state = UI_STATE_BY_CONTAINER.get(container);
  if (!state) {
    state = {
      isAnimating: false,
      pendingPulse: false,
      lastPackId: null,
      lastDims: '',
      liveToggle: false,
      localWarning: '',
      suppressNextClickUntil: 0,
      drag: null,
      windowPointerCleanup: null,
    };
    UI_STATE_BY_CONTAINER.set(container, state);
  }
  return state;
}

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getLatestCtx(container, fallbackCtx) {
  return container.__wrgbCtx ?? fallbackCtx;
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
      const suffix = `-wrgb-i${++emblemInstanceCounter}`;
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

function createProbeSvg() {
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 36 36',
    class: 'wrgb-bell-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  svg.append(
    svgEl('circle', { cx: '18', cy: '18', r: '12', fill: '#fef3c7', stroke: '#b45309', 'stroke-width': '2' }),
    svgEl('circle', { cx: '18', cy: '18', r: '7.5', fill: 'none', stroke: '#0f766e', 'stroke-width': '1.6', 'stroke-dasharray': '3 2' }),
    svgEl('circle', { cx: '18', cy: '18', r: '3.6', fill: '#0f766e' }),
    svgEl('line', { x1: '18', y1: '3', x2: '18', y2: '8', stroke: '#78350f', 'stroke-width': '1.8', 'stroke-linecap': 'round' }),
    svgEl('line', { x1: '18', y1: '28', x2: '18', y2: '33', stroke: '#78350f', 'stroke-width': '1.8', 'stroke-linecap': 'round' }),
    svgEl('line', { x1: '3', y1: '18', x2: '8', y2: '18', stroke: '#78350f', 'stroke-width': '1.8', 'stroke-linecap': 'round' }),
    svgEl('line', { x1: '28', y1: '18', x2: '33', y2: '18', stroke: '#78350f', 'stroke-width': '1.8', 'stroke-linecap': 'round' }),
  );
  return svg;
}

function createMicSvg(className = 'wrgb-mic-svg') {
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 24 24',
    class: className,
    'aria-hidden': 'true',
    focusable: 'false',
  });
  svg.append(
    svgEl('rect', { x: '8.5', y: '3', width: '7', height: '11', rx: '3.5', fill: '#0f766e', stroke: '#134e4a', 'stroke-width': '1.4' }),
    svgEl('path', { d: 'M5.5 11.5 C5.5 15.5 18.5 15.5 18.5 11.5', fill: 'none', stroke: '#78350f', 'stroke-width': '1.6', 'stroke-linecap': 'round' }),
    svgEl('line', { x1: '12', y1: '15.2', x2: '12', y2: '19.5', stroke: '#78350f', 'stroke-width': '1.6', 'stroke-linecap': 'round' }),
    svgEl('line', { x1: '8.5', y1: '19.5', x2: '15.5', y2: '19.5', stroke: '#78350f', 'stroke-width': '1.6', 'stroke-linecap': 'round' }),
  );
  return svg;
}

function createObstacleSvg(kind) {
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 40 40',
    class: 'wrgb-obstacle-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  // Solid acoustic partition / baffle barrier (clearly blocks sound waves)
  const accent = kind === 'mats' ? '#38bdf8' : '#f59e0b';
  svg.append(
    svgEl('rect', { x: '2', y: '2', width: '36', height: '36', rx: '5', fill: '#334155', stroke: accent, 'stroke-width': '1.8' }),
    svgEl('rect', { x: '6', y: '6', width: '28', height: '28', rx: '3', fill: '#475569' }),
    svgEl('line', { x1: '9', y1: '13', x2: '31', y2: '13', stroke: '#cbd5e1', 'stroke-width': '2', 'stroke-linecap': 'round' }),
    svgEl('line', { x1: '9', y1: '20', x2: '31', y2: '20', stroke: '#cbd5e1', 'stroke-width': '2', 'stroke-linecap': 'round' }),
    svgEl('line', { x1: '9', y1: '27', x2: '31', y2: '27', stroke: '#cbd5e1', 'stroke-width': '2', 'stroke-linecap': 'round' }),
  );
  return svg;
}

function createHallGridOverlaySvg(rows, cols) {
  const w = cols * 100;
  const h = rows * 100;
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(w, h) * 0.22;

  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: `0 0 ${w} ${h}`,
    class: 'wrgb-court-markings',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  svg.append(
    svgEl('line', { x1: String(cx), y1: '6', x2: String(cx), y2: String(h - 6), stroke: '#475569', 'stroke-opacity': '0.35', 'stroke-width': '2', 'stroke-dasharray': '6 6' }),
    svgEl('circle', { cx: String(cx), cy: String(cy), r: String(r), fill: 'none', stroke: '#475569', 'stroke-opacity': '0.3', 'stroke-width': '2' }),
  );
  return svg;
}

function announceLive(root, ui, message) {
  const region = root.querySelector('#wrgb-aria-live');
  if (!region) return;
  ui.liveToggle = !ui.liveToggle;
  region.textContent = ui.liveToggle ? `${message}\u00A0` : message;
}

function statusGlyph(status) {
  if (status === 'match') return '=';
  if (status === 'early') return '-';
  if (status === 'late') return '+';
  if (status === 'blocked') return 'X';
  return 'o';
}

function createOpenTileElement(r, c, mic) {
  const cellId = `${r},${c}`;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = `wrgb-tile-${r}-${c}`;
  btn.className = 'wrgb-tile wrgb-tile--open';
  btn.dataset.action = 'place-bell';
  btn.dataset.r = String(r);
  btn.dataset.c = String(c);
  btn.dataset.cellId = cellId;
  btn.dataset.focusKey = `wrgb-tile-${r}-${c}`;
  btn.setAttribute('aria-pressed', 'false');

  if (mic) {
    const micTag = document.createElement('span');
    micTag.className = 'wrgb-tile-mic';
    micTag.dataset.micId = mic.id;
    micTag.setAttribute('aria-hidden', 'true');
    micTag.append(createMicSvg('wrgb-tile-mic-svg'));
    const micLetter = document.createElement('span');
    micLetter.className = 'wrgb-tile-mic-id';
    micLetter.textContent = mic.id;
    micTag.append(micLetter);
    btn.append(micTag);
  }

  const waveRing = document.createElement('span');
  waveRing.className = 'wrgb-wave-ring';
  waveRing.setAttribute('aria-hidden', 'true');
  btn.append(waveRing);

  const pin = document.createElement('span');
  pin.className = 'wrgb-tile-pin';
  pin.hidden = true;
  btn.append(pin);

  const bellToken = document.createElement('span');
  bellToken.className = 'wrgb-bell-token';
  bellToken.setAttribute('aria-hidden', 'true');
  bellToken.append(createProbeSvg());
  bellToken.hidden = true;
  btn.append(bellToken);

  const hintBadge = document.createElement('span');
  hintBadge.className = 'wrgb-hint-badge wrgb-tile-hint-badge';
  hintBadge.textContent = 'HINT';
  hintBadge.hidden = true;
  btn.append(hintBadge);

  return btn;
}

function createObstacleTileElement(obs) {
  const block = document.createElement('div');
  block.id = `wrgb-tile-${obs.r}-${obs.c}`;
  block.className = 'wrgb-tile wrgb-tile--obstacle';
  block.dataset.kind = obs.kind;
  block.dataset.r = String(obs.r);
  block.dataset.c = String(obs.c);
  block.dataset.cellId = `${obs.r},${obs.c}`;
  block.setAttribute('aria-label', `Row ${obs.r} column ${obs.c}, revealed acoustic barrier`);
  block.append(createObstacleSvg(obs.kind));
  return block;
}

function buildCourtPanel(view) {
  const panel = document.createElement('div');
  panel.className = 'wrgb-court-panel';

  const board = document.createElement('div');
  board.className = 'wrgb-court-board';
  board.dataset.rows = String(view.rows);
  board.dataset.cols = String(view.cols);

  const colAxis = document.createElement('div');
  colAxis.className = 'wrgb-col-axis';
  colAxis.style.setProperty('--wrgb-cols', String(view.cols));
  colAxis.setAttribute('aria-hidden', 'true');
  for (let c = 0; c < view.cols; c += 1) {
    const lbl = document.createElement('span');
    lbl.className = 'wrgb-axis-label';
    lbl.textContent = `C${c}`;
    colAxis.append(lbl);
  }

  const boardRow = document.createElement('div');
  boardRow.className = 'wrgb-board-row';

  const rowAxis = document.createElement('div');
  rowAxis.className = 'wrgb-row-axis';
  rowAxis.style.setProperty('--wrgb-rows', String(view.rows));
  rowAxis.setAttribute('aria-hidden', 'true');
  for (let r = 0; r < view.rows; r += 1) {
    const lbl = document.createElement('span');
    lbl.className = 'wrgb-axis-label';
    lbl.textContent = `R${r}`;
    rowAxis.append(lbl);
  }

  const gridWrap = document.createElement('div');
  gridWrap.className = 'wrgb-grid-wrap';
  gridWrap.style.setProperty('--wrgb-rows', String(view.rows));
  gridWrap.style.setProperty('--wrgb-cols', String(view.cols));

  const grid = document.createElement('div');
  grid.className = 'wrgb-grid';
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', `${view.rows} by ${view.cols} darkened acoustic hall`);
  grid.style.setProperty('--wrgb-rows', String(view.rows));
  grid.style.setProperty('--wrgb-cols', String(view.cols));

  const obsMap = new Map(view.obstacles.map((o) => [`${o.r},${o.c}`, o]));
  const micMap = new Map(view.mics.map((m) => [`${m.r},${m.c}`, m]));

  for (let r = 0; r < view.rows; r += 1) {
    for (let c = 0; c < view.cols; c += 1) {
      const cellId = `${r},${c}`;
      const obs = obsMap.get(cellId);
      if (obs) {
        grid.append(createObstacleTileElement(obs));
      } else {
        grid.append(createOpenTileElement(r, c, micMap.get(cellId)));
      }
    }
  }

  const rippleSvg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: `0 0 ${view.cols * 100} ${view.rows * 100}`,
    class: 'wrgb-ripple-svg',
    overflow: 'hidden',
    'aria-hidden': 'true',
    focusable: 'false',
  });

  gridWrap.append(createHallGridOverlaySvg(view.rows, view.cols), grid, rippleSvg);
  boardRow.append(rowAxis, gridWrap);
  board.append(colAxis, boardRow);
  panel.append(board);
  return panel;
}

function buildMobileMicStrip(view) {
  const strip = document.createElement('div');
  strip.id = 'wrgb-mobile-mic-strip';
  strip.className = 'wrgb-mobile-mic-strip';
  strip.setAttribute('aria-label', 'Wall microphones status');

  for (const mic of view.mics) {
    const pill = document.createElement('div');
    pill.id = `wrgb-mobile-mic-${mic.id}`;
    pill.className = 'wrgb-mobile-mic-pill';
    pill.dataset.micId = mic.id;
    pill.dataset.status = mic.status;
    pill.dataset.waveArrived = 'false';

    const top = document.createElement('div');
    top.className = 'wrgb-mobile-mic-top';

    const name = document.createElement('span');
    name.className = 'wrgb-mobile-mic-id';
    name.textContent = `Mic ${mic.id}`;

    const log = document.createElement('span');
    log.className = 'wrgb-mobile-mic-log';
    log.textContent = `Log ${mic.targetTick}`;

    top.append(name, log);

    const readout = document.createElement('span');
    readout.className = 'wrgb-mobile-mic-delta';
    readout.textContent = 'Wait';

    pill.append(top, readout);
    strip.append(pill);
  }
  return strip;
}

function buildLegendBar() {
  const legend = document.createElement('div');
  legend.className = 'wrgb-legend';
  legend.setAttribute('aria-label', 'Microphone delta legend');

  const items = [
    { cls: 'match', glyph: '=', label: 'Exact' },
    { cls: 'early', glyph: '-', label: 'Faster' },
    { cls: 'late', glyph: '+', label: 'Slower' },
  ];
  for (const item of items) {
    const chip = document.createElement('span');
    chip.className = 'wrgb-legend-chip';
    chip.dataset.status = item.cls;
    const g = document.createElement('strong');
    g.textContent = item.glyph;
    const t = document.createElement('span');
    t.textContent = item.label;
    chip.append(g, t);
    legend.append(chip);
  }
  return legend;
}

function buildSidePanel(view) {
  const panel = document.createElement('aside');
  panel.className = 'wrgb-side-panel';
  panel.setAttribute('aria-label', 'Wall microphones and sonar controls');

  const micsHead = document.createElement('div');
  micsHead.className = 'wrgb-mics-head';

  const micsTitle = document.createElement('span');
  micsTitle.className = 'wrgb-mics-title';
  micsTitle.textContent = 'Wall Microphones';

  micsHead.append(micsTitle, buildLegendBar());

  const micsList = document.createElement('div');
  micsList.className = 'wrgb-mics-list';
  micsList.setAttribute('role', 'group');
  micsList.setAttribute('aria-label', 'Microphone arrival tick comparisons');

  for (const mic of view.mics) {
    const card = document.createElement('div');
    card.id = `wrgb-mic-${mic.id}`;
    card.className = 'wrgb-mic-card';
    card.dataset.micId = mic.id;
    card.dataset.status = mic.status;
    card.dataset.waveArrived = 'false';

    const left = document.createElement('div');
    left.className = 'wrgb-mic-left';

    const iconBox = document.createElement('span');
    iconBox.className = 'wrgb-mic-icon';
    iconBox.setAttribute('aria-hidden', 'true');
    iconBox.append(createMicSvg('wrgb-mic-svg'));

    const meta = document.createElement('div');
    meta.className = 'wrgb-mic-meta';

    const titleLine = document.createElement('span');
    titleLine.className = 'wrgb-mic-title';
    titleLine.textContent = `Mic ${mic.id} (${mic.r}, ${mic.c})`;

    const nameLine = document.createElement('span');
    nameLine.className = 'wrgb-mic-name';
    nameLine.textContent = mic.name;

    meta.append(titleLine, nameLine);
    left.append(iconBox, meta);

    const ticks = document.createElement('div');
    ticks.className = 'wrgb-mic-ticks';

    const logged = document.createElement('span');
    logged.className = 'wrgb-mic-logged';
    logged.textContent = `Logged ${mic.targetTick}`;

    const live = document.createElement('span');
    live.className = 'wrgb-mic-live';
    live.textContent = 'Test --';

    const delta = document.createElement('span');
    delta.className = 'wrgb-mic-delta';
    delta.dataset.status = mic.status;

    const glyph = document.createElement('span');
    glyph.className = 'wrgb-mic-glyph';
    glyph.setAttribute('aria-hidden', 'true');
    glyph.textContent = statusGlyph(mic.status);

    const deltaLabel = document.createElement('span');
    deltaLabel.className = 'wrgb-mic-delta-text';
    deltaLabel.textContent = mic.deltaText;

    delta.append(glyph, deltaLabel);
    ticks.append(logged, live, delta);

    const hintBadge = document.createElement('span');
    hintBadge.className = 'wrgb-hint-badge wrgb-mic-hint-badge';
    hintBadge.textContent = 'HINT';
    hintBadge.hidden = true;

    card.append(left, ticks, hintBadge);
    micsList.append(card);
  }

  const actionBar = document.createElement('div');
  actionBar.className = 'wrgb-action-bar';

  const readout = document.createElement('p');
  readout.id = 'wrgb-bell-readout';
  readout.className = 'wrgb-bell-readout';

  const btnRow = document.createElement('div');
  btnRow.className = 'wrgb-btn-row';

  const ringBtn = document.createElement('button');
  ringBtn.type = 'button';
  ringBtn.id = 'wrgb-ring-btn';
  ringBtn.className = 'wrgb-ring-btn';
  ringBtn.dataset.action = 'ring-bell';
  ringBtn.dataset.focusKey = 'wrgb-ring-btn';

  const ringLabel = document.createElement('span');
  ringLabel.className = 'wrgb-ring-btn-label';
  ringLabel.textContent = 'Send Sonar Ping';

  const ringHintBadge = document.createElement('span');
  ringHintBadge.className = 'wrgb-hint-badge wrgb-ring-hint-badge';
  ringHintBadge.textContent = 'HINT - PING';
  ringHintBadge.hidden = true;

  ringBtn.append(ringLabel, ringHintBadge);

  const confirmBtn = document.createElement('button');
  confirmBtn.type = 'button';
  confirmBtn.id = 'wrgb-confirm-btn';
  confirmBtn.className = 'wrgb-confirm-btn';
  confirmBtn.dataset.action = 'confirm-source';
  confirmBtn.dataset.focusKey = 'wrgb-confirm-btn';

  const confirmLabel = document.createElement('span');
  confirmLabel.className = 'wrgb-confirm-btn-label';
  confirmLabel.textContent = 'Lock Mystery Source';

  confirmBtn.append(confirmLabel);

  btnRow.append(ringBtn, confirmBtn);
  actionBar.append(readout, btnRow);

  panel.append(micsHead, micsList, actionBar);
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
  ui.pendingPulse = false;
  ui.lastPackId = view.packId;
  ui.lastDims = `${view.rows}x${view.cols}:${view.mics.map((m) => m.id).join(',')}`;
  ui.localWarning = '';
  ui.drag = null;

  const root = document.createElement('div');
  root.className = 'wrgb-root';
  root.dataset.wrgbRinging = 'false';
  root.dataset.animating = 'false';
  root.dataset.wrgbResonating = 'false';
  root.dataset.wrgbDragging = 'false';
  root.dataset.solved = String(Boolean(view.solved));

  const liveRegion = document.createElement('div');
  liveRegion.id = 'wrgb-aria-live';
  liveRegion.className = 'wrgb-sr-only';
  liveRegion.setAttribute('aria-live', 'polite');
  liveRegion.setAttribute('aria-atomic', 'true');

  const topBar = document.createElement('div');
  topBar.className = 'wrgb-top-bar';

  const brandCluster = document.createElement('div');
  brandCluster.className = 'wrgb-brand-cluster';

  const emblem = createEmblemSpan(iconSvg, 'wrgb-header-emblem');

  const meters = document.createElement('div');
  meters.className = 'wrgb-meters';

  const ringsSummary = document.createElement('span');
  ringsSummary.id = 'wrgb-rings-summary';
  ringsSummary.className = 'wrgb-meter-rings';

  const wallsSummary = document.createElement('span');
  wallsSummary.id = 'wrgb-walls-summary';
  wallsSummary.className = 'wrgb-meter-walls';

  const micsSummary = document.createElement('span');
  micsSummary.id = 'wrgb-mics-summary';
  micsSummary.className = 'wrgb-meter-mics';

  meters.append(ringsSummary, wallsSummary, micsSummary);
  brandCluster.append(emblem, meters);

  const statusBanner = document.createElement('p');
  statusBanner.id = 'wrgb-status-banner';
  statusBanner.className = 'wrgb-status-banner';
  statusBanner.setAttribute('role', 'status');
  statusBanner.setAttribute('aria-live', 'polite');
  statusBanner.dataset.visible = 'true';
  statusBanner.dataset.tone = 'idle';

  topBar.append(brandCluster, statusBanner);

  const inlineHint = document.createElement('p');
  inlineHint.id = 'wrgb-inline-hint';
  inlineHint.className = 'wrgb-inline-hint';
  inlineHint.setAttribute('role', 'status');
  inlineHint.setAttribute('aria-live', 'polite');
  inlineHint.hidden = true;

  const stage = document.createElement('div');
  stage.className = 'wrgb-stage';
  stage.append(buildMobileMicStrip(view), buildCourtPanel(view), buildSidePanel(view));

  root.append(liveRegion, topBar, inlineHint, stage);
  container.append(root);

  wireEvents(container, root, ui, ctx);
}

function findOpenTileAtPoint(root, clientX, clientY) {
  if (typeof document.elementsFromPoint === 'function') {
    const els = document.elementsFromPoint(clientX, clientY);
    for (const el of els) {
      const tile = el.closest?.('.wrgb-tile--open');
      if (tile && root.contains(tile)) return tile;
    }
  }
  for (const tile of root.querySelectorAll('.wrgb-tile--open')) {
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
  const board = root.querySelector('.wrgb-court-board');
  const rows = Number(board?.dataset.rows ?? 0);
  const cols = Number(board?.dataset.cols ?? 0);

  let nr = curR + dr;
  let nc = curC + dc;
  while (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
    const candidate = root.querySelector(`#wrgb-tile-${nr}-${nc}`);
    if (candidate && candidate.classList.contains('wrgb-tile--open')) {
      candidate.focus({ preventScroll: true });
      return true;
    }
    nr += dr;
    nc += dc;
  }
  return false;
}

function wireEvents(container, root, ui, initialCtx) {
  container.__wrgbCtx = initialCtx;

  const clearHover = () => {
    for (const tile of root.querySelectorAll('.wrgb-tile--open[data-drop-hover="true"]')) {
      delete tile.dataset.dropHover;
    }
  };

  root.addEventListener('pointerdown', (event) => {
    const curUi = getUiState(container);
    const ctx = getLatestCtx(container, initialCtx);
    if (curUi.isAnimating || ctx.complete) return;
    if (event.button !== undefined && event.button !== 0 && event.pointerType === 'mouse') return;

    const tile = event.target.closest?.('.wrgb-tile--open');
    if (!tile) return;

    curUi.drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      sourceTile: tile,
      startedOnBell: tile.dataset.hasBell === 'true',
      dragging: false,
      lastHoverTile: null,
    };
  });

  const handlePointerMove = (event) => {
    if (!root.isConnected) {
      cleanupPointerListeners();
      return;
    }
    const curUi = getUiState(container);
    if (!curUi.drag || event.pointerId !== curUi.drag.pointerId) return;
    const dist = Math.hypot(event.clientX - curUi.drag.startX, event.clientY - curUi.drag.startY);
    if (!curUi.drag.dragging && dist >= 8) {
      curUi.drag.dragging = true;
      root.dataset.wrgbDragging = 'true';
    }
    if (!curUi.drag.dragging) return;

    const hovered = findOpenTileAtPoint(root, event.clientX, event.clientY);
    clearHover();
    if (hovered) {
      hovered.dataset.dropHover = 'true';
      curUi.drag.lastHoverTile = hovered;
    }
  };

  const handlePointerUp = async (event) => {
    if (!root.isConnected) {
      cleanupPointerListeners();
      return;
    }
    const curUi = getUiState(container);
    if (!curUi.drag || event.pointerId !== curUi.drag.pointerId) return;
    const drag = curUi.drag;
    curUi.drag = null;
    root.dataset.wrgbDragging = 'false';
    clearHover();

    if (!drag.dragging) return;
    curUi.suppressNextClickUntil = Date.now() + 140;

    const ctx = getLatestCtx(container, initialCtx);
    if (curUi.isAnimating || curUi.pendingPulse || ctx.complete) return;

    const targetTile = findOpenTileAtPoint(root, event.clientX, event.clientY) ?? drag.lastHoverTile;
    if (targetTile && targetTile.dataset.r !== undefined && targetTile.dataset.c !== undefined) {
      curUi.localWarning = '';
      await ctx.dispatch({
        type: 'PLACE_BELL',
        r: Number(targetTile.dataset.r),
        c: Number(targetTile.dataset.c),
      });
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
    root.dataset.wrgbDragging = 'false';
    clearHover();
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
    if (curUi.isAnimating || curUi.pendingPulse || ctx.complete) return;

    const btn = event.target.closest?.('button[data-action]');
    if (!btn || btn.disabled) return;

    const actionType = btn.dataset.action;
    if (actionType === 'place-bell') {
      curUi.localWarning = '';
      await ctx.dispatch({
        type: 'PLACE_BELL',
        r: Number(btn.dataset.r),
        c: Number(btn.dataset.c),
      });
      return;
    }
    if (actionType === 'ring-bell' || actionType === 'confirm-source') {
      const dispatchType = actionType === 'confirm-source' ? 'CONFIRM_SOURCE' : 'RING_BELL';
      const ringBtn = root.querySelector('#wrgb-ring-btn');
      const confirmBtn = root.querySelector('#wrgb-confirm-btn');
      curUi.pendingPulse = true;
      if (ringBtn) {
        ringBtn.disabled = true;
        ringBtn.setAttribute('aria-disabled', 'true');
      }
      if (confirmBtn) {
        confirmBtn.disabled = true;
        confirmBtn.setAttribute('aria-disabled', 'true');
      }
      curUi.localWarning = '';
      try {
        const out = await ctx.dispatch({ type: dispatchType });
        if (out && !out.accepted && out.reason) {
          curUi.localWarning = out.reason;
          updateStatusBanner(root, curUi, null);
          announceLive(root, curUi, out.reason);
        }
      } finally {
        curUi.pendingPulse = false;
        const latestCtx = getLatestCtx(container, initialCtx);
        if (root.isConnected && !curUi.isAnimating && !latestCtx.complete) {
          if (ringBtn) {
            ringBtn.disabled = false;
            ringBtn.setAttribute('aria-disabled', 'false');
          }
          if (confirmBtn) {
            confirmBtn.disabled = false;
            confirmBtn.setAttribute('aria-disabled', 'false');
          }
        }
      }
    }
  });

  root.addEventListener('keydown', (event) => {
    const curUi = getUiState(container);
    if (curUi.isAnimating) return;
    const tile = event.target.closest?.('.wrgb-tile--open');
    if (!tile) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
      if (moveGridFocus(root, tile, event.key)) {
        event.preventDefault();
      }
    }
  });
}

function updateStatusBanner(root, ui, view, { ringing = false, resonating = false, isConfirm = false } = {}) {
  const banner = root.querySelector('#wrgb-status-banner');
  if (!banner) return;

  if (resonating) {
    banner.dataset.visible = 'false';
    void banner.offsetWidth;
    banner.dataset.tone = 'solved';
    banner.dataset.visible = 'true';
    banner.textContent = 'All wall microphones matched! Mystery source confirmed.';
    return;
  }

  if (ringing) {
    banner.dataset.tone = 'idle';
    banner.dataset.visible = 'true';
    banner.textContent = isConfirm
      ? 'Verifying lock signal across the hall...'
      : 'Sonar ping expanding across the darkened hall...';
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
    banner.dataset.tone = view.lastBell && view.matchedMics < view.totalMics ? 'mismatch' : 'idle';
    banner.dataset.visible = 'true';
    banner.textContent = view.statusMessage;
  }
}

function syncBoardObstacles(root, view, deferredWallKeys = new Set()) {
  const obsMap = new Map(view.obstacles.map((o) => [`${o.r},${o.c}`, o]));
  const micMap = new Map(view.mics.map((m) => [`${m.r},${m.c}`, m]));

  for (let r = 0; r < view.rows; r += 1) {
    for (let c = 0; c < view.cols; c += 1) {
      const key = `${r},${c}`;
      const existing = root.querySelector(`#wrgb-tile-${r}-${c}`);
      if (!existing) continue;

      const obs = obsMap.get(key);
      const shouldShowObstacle = Boolean(obs) && !deferredWallKeys.has(key);
      const isObstacleEl = existing.classList.contains('wrgb-tile--obstacle');

      if (shouldShowObstacle && !isObstacleEl) {
        const obsEl = createObstacleTileElement(obs);
        existing.replaceWith(obsEl);
      } else if (!shouldShowObstacle && isObstacleEl) {
        const openEl = createOpenTileElement(r, c, micMap.get(key));
        existing.replaceWith(openEl);
      }
    }
  }
}

function syncBoardTiles(root, view, { hidePendingPinCellId = null } = {}) {
  const pinMap = new Map(view.pins.map((p) => [p.cellId, p]));
  const micMap = new Map(view.mics.map((m) => [`${m.r},${m.c}`, m]));
  const bellCellId = view.bell?.cellId ?? null;
  const lastBellCellId = view.lastBell?.cellId ?? null;

  for (const tile of root.querySelectorAll('.wrgb-tile--open')) {
    const cellId = tile.dataset.cellId;
    const hasBell = bellCellId === cellId;
    const isLastBell = lastBellCellId === cellId;
    const pinData = pinMap.get(cellId) ?? null;
    const showPin = Boolean(pinData) && !hasBell && cellId !== hidePendingPinCellId;
    const mic = micMap.get(cellId);

    tile.dataset.hasBell = String(hasBell);
    tile.dataset.lastBell = String(isLastBell);
    tile.dataset.hasPin = String(showPin);
    tile.setAttribute('aria-pressed', String(hasBell));

    const parts = [`Hall tile row ${tile.dataset.r} column ${tile.dataset.c}`];
    if (mic) parts.push(`with Mic ${mic.id}`);
    if (hasBell) parts.push('targeted');
    if (showPin) {
      const summary = pinData.deltas.map((d) => d.short).join(' ');
      parts.push(`tested (${summary})`);
      tile.title = `Tested (${tile.dataset.r}, ${tile.dataset.c}): ${summary}`;
    } else {
      tile.removeAttribute('title');
    }
    tile.setAttribute('aria-label', parts.join(', '));

    const bellEl = tile.querySelector('.wrgb-bell-token');
    if (bellEl) bellEl.hidden = !hasBell;

    const pinEl = tile.querySelector('.wrgb-tile-pin');
    if (pinEl) {
      pinEl.hidden = !showPin;
      if (showPin && pinData) {
        pinEl.innerHTML = '';
        for (const d of pinData.deltas) {
          const chip = document.createElement('span');
          chip.className = 'wrgb-pin-chip';
          chip.dataset.status = d.status;
          chip.textContent = d.short;
          pinEl.append(chip);
        }
      }
    }
  }
}

function syncMicCards(root, view, { revealTicks = true, arrivedMicIds = null } = {}) {
  for (const mic of view.mics) {
    const arrived = arrivedMicIds ? arrivedMicIds.has(mic.id) : revealTicks && mic.liveTick !== null;
    const showLive = revealTicks && (arrivedMicIds ? arrivedMicIds.has(mic.id) : mic.liveTick !== null);
    const status = showLive ? mic.status : 'idle';

    const card = root.querySelector(`#wrgb-mic-${mic.id}`);
    if (card) {
      card.dataset.status = status;
      card.dataset.waveArrived = String(Boolean(arrived));
      card.setAttribute('aria-label', showLive ? `Mic ${mic.id}: ${mic.compareText}` : `Mic ${mic.id}: Logged ${mic.targetTick}, Waiting`);

      const liveEl = card.querySelector('.wrgb-mic-live');
      if (liveEl) {
        liveEl.textContent = showLive && mic.liveTick !== null ? `Test ${mic.liveTick}` : 'Test --';
      }

      const deltaEl = card.querySelector('.wrgb-mic-delta');
      if (deltaEl) {
        deltaEl.dataset.status = status;
      }

      const glyphEl = card.querySelector('.wrgb-mic-glyph');
      if (glyphEl) {
        glyphEl.textContent = statusGlyph(status);
      }

      const deltaTextEl = card.querySelector('.wrgb-mic-delta-text');
      if (deltaTextEl) {
        deltaTextEl.textContent = showLive ? mic.deltaText : 'Waiting';
      }
    }

    const mobilePill = root.querySelector(`#wrgb-mobile-mic-${mic.id}`);
    if (mobilePill) {
      mobilePill.dataset.status = status;
      mobilePill.dataset.waveArrived = String(Boolean(arrived));
      const readoutEl = mobilePill.querySelector('.wrgb-mobile-mic-delta');
      if (readoutEl) {
        if (!showLive) {
          readoutEl.textContent = 'Wait';
        } else if (mic.delta === null) {
          readoutEl.textContent = 'Wall';
        } else if (mic.delta === 0) {
          readoutEl.textContent = `T${mic.liveTick} (=)`;
        } else if (mic.delta < 0) {
          readoutEl.textContent = `T${mic.liveTick} (${mic.delta})`;
        } else {
          readoutEl.textContent = `T${mic.liveTick} (+${mic.delta})`;
        }
      }
    }
  }
}

function syncMetersAndControls(root, view, ui, ctx, { hideResultsDuringAnim = false, revealedOverride = null } = {}) {
  const ringsEl = root.querySelector('#wrgb-rings-summary');
  if (ringsEl) {
    ringsEl.textContent = `Pings: ${view.rings} | Par: ${view.par}`;
    ringsEl.dataset.overPar = String(view.rings > view.par);
  }

  const wallsEl = root.querySelector('#wrgb-walls-summary');
  if (wallsEl) {
    const wallCount = revealedOverride !== null ? revealedOverride : view.revealedCount;
    wallsEl.textContent = `Barriers: ${wallCount}`;
  }

  const micsEl = root.querySelector('#wrgb-mics-summary');
  if (micsEl) {
    if (hideResultsDuringAnim) {
      micsEl.textContent = `${view.totalMics} mics listening...`;
    } else {
      micsEl.textContent = view.lastBell
        ? `${view.matchedMics}/${view.totalMics} mics matched`
        : `${view.totalMics} mics logged`;
    }
  }

  const readout = root.querySelector('#wrgb-bell-readout');
  if (readout) {
    if (hideResultsDuringAnim && view.lastBell) {
      readout.textContent = `Tracing sonar wave from (${view.lastBell.r}, ${view.lastBell.c})...`;
    } else if (view.solved && view.bell) {
      readout.textContent = `Source locked at (${view.bell.r}, ${view.bell.c})`;
    } else if (view.bell) {
      readout.textContent = `Targeted (${view.bell.r}, ${view.bell.c}) - Ping (${view.pingsRemaining} left) or Lock`;
    } else {
      readout.textContent = `Tap any dark hall tile (${view.pingsRemaining} sonar pings left)`;
    }
  }

  const locked = Boolean(ctx?.complete || ui.isAnimating);
  for (const tile of root.querySelectorAll('.wrgb-tile--open')) {
    tile.disabled = locked;
    tile.setAttribute('aria-disabled', String(locked));
  }

  const ringBtn = root.querySelector('#wrgb-ring-btn');
  if (ringBtn) {
    const ringDisabled = locked || ui.pendingPulse || !view.bell || view.pingsRemaining <= 0;
    ringBtn.disabled = ringDisabled;
    ringBtn.setAttribute('aria-disabled', String(ringDisabled));
    const lbl = ringBtn.querySelector('.wrgb-ring-btn-label');
    if (lbl) {
      lbl.textContent = view.pingsRemaining > 0
        ? `Send Sonar Ping (${view.pingsRemaining} left)`
        : 'Sonar Pings Used (0 left)';
    }
  }

  const confirmBtn = root.querySelector('#wrgb-confirm-btn');
  if (confirmBtn) {
    const confirmDisabled = locked || ui.pendingPulse || !view.bell;
    confirmBtn.disabled = confirmDisabled;
    confirmBtn.setAttribute('aria-disabled', String(confirmDisabled));
  }
}

function applyActiveHint(root, ctx) {
  const inlineHint = root.querySelector('#wrgb-inline-hint');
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

  for (const el of root.querySelectorAll('.wrgb-tile--open, .wrgb-mic-card, #wrgb-ring-btn')) {
    const isTarget = targetIds.has(el.id);
    el.dataset.hintTarget = String(isTarget);
    const badge = el.querySelector('.wrgb-hint-badge');
    if (badge) {
      badge.hidden = !isTarget;
      if (isTarget && activeHint?.target?.badge) {
        badge.textContent = activeHint.target.badge;
      }
    }
  }
}

function clearWavefrontStates(root) {
  for (const tile of root.querySelectorAll('.wrgb-tile--open')) {
    delete tile.dataset.waveState;
    delete tile.dataset.waveTick;
  }
  for (const tile of root.querySelectorAll('.wrgb-tile--obstacle')) {
    delete tile.dataset.justRevealed;
  }
  for (const card of root.querySelectorAll('.wrgb-mic-card, .wrgb-mobile-mic-pill')) {
    card.dataset.waveArrived = 'false';
  }
  const svg = root.querySelector('.wrgb-ripple-svg');
  if (svg) svg.innerHTML = '';
}

function renderWaveSvgFrame(root, view, currentTick, hitWalls) {
  const svg = root.querySelector('.wrgb-ripple-svg');
  if (!svg || !view.lastBell) return;
  svg.innerHTML = '';

  const cx = view.lastBell.c * 100 + 50;
  const cy = view.lastBell.r * 100 + 50;

  // Cap visible wavefront circles to MAX_VISIBLE_CIRCLES (<= 3) clipped inside viewBox
  const startTick = Math.max(0, currentTick - (MAX_VISIBLE_CIRCLES - 1));
  for (let t = startTick; t <= currentTick; t += 1) {
    const radius = t * 88 + 26;
    const age = currentTick - t;
    const opacity = age === 0 ? 0.88 : age === 1 ? 0.5 : 0.24;
    const isEchoBoundary = t <= view.echoRadius;
    svg.append(
      svgEl('circle', {
        cx: String(cx),
        cy: String(cy),
        r: String(radius),
        fill: 'none',
        stroke: isEchoBoundary ? '#38bdf8' : '#2dd4bf',
        'stroke-width': age === 0 ? '4.5' : '2.8',
        'stroke-dasharray': isEchoBoundary ? 'none' : '8 6',
        opacity: String(opacity),
      }),
    );
  }

  // Orthogonal route traces toward each microphone up to currentTick
  const micPaths = view.micPaths ?? {};
  for (const mic of view.mics) {
    const path = micPaths[mic.id];
    if (!Array.isArray(path) || path.length < 2) continue;
    const maxStep = Math.min(currentTick, path.length - 1);
    if (maxStep < 1) continue;
    const pts = path.slice(0, maxStep + 1).map(([r, c]) => `${c * 100 + 50},${r * 100 + 50}`).join(' ');
    const arrived = currentTick >= path.length - 1;
    svg.append(
      svgEl('polyline', {
        points: pts,
        fill: 'none',
        stroke: arrived && mic.status === 'match' ? '#10b981' : '#38bdf8',
        'stroke-width': arrived ? '4.2' : '3.2',
        'stroke-linecap': 'square',
        'stroke-linejoin': 'miter',
        'stroke-dasharray': arrived ? 'none' : '10 6',
        opacity: arrived ? '0.92' : '0.78',
      }),
    );
  }

  // Crisp bounce/reflection arcs on hit barrier walls
  for (const hit of hitWalls) {
    const hx = hit.c * 100 + 50;
    const hy = hit.r * 100 + 50;
    const [dr, dc] = hit.fromDir;
    let d = '';
    if (dr === -1) d = `M ${hx - 28} ${hy + 44} Q ${hx} ${hy + 22} ${hx + 28} ${hy + 44}`;
    else if (dr === 1) d = `M ${hx - 28} ${hy - 44} Q ${hx} ${hy - 22} ${hx + 28} ${hy - 44}`;
    else if (dc === -1) d = `M ${hx + 44} ${hy - 28} Q ${hx + 22} ${hy} ${hx + 44} ${hy + 28}`;
    else if (dc === 1) d = `M ${hx - 44} ${hy - 28} Q ${hx - 22} ${hy} ${hx - 44} ${hy + 28}`;
    else d = `M ${hx - 26} ${hy - 26} A 36 36 0 1 1 ${hx - 27} ${hy - 25}`;

    svg.append(
      svgEl('path', {
        d,
        fill: 'none',
        stroke: '#f59e0b',
        'stroke-width': '5',
        'stroke-linecap': 'round',
        opacity: hit.tick === currentTick ? '0.98' : '0.68',
      }),
    );
  }
}

async function runWavefrontAndReveal(root, view, ui, ctx, reducedMotion, isConfirm) {
  ui.isAnimating = true;
  root.dataset.wrgbRinging = 'true';
  root.dataset.animating = 'true';
  root.dataset.wrgbResonating = 'false';
  clearWavefrontStates(root);

  const prevObsKeys = new Set((ctx?.prevView?.obstacles ?? []).map((o) => `${o.r},${o.c}`));
  const newlyRevealed = view.obstacles.filter((o) => !prevObsKeys.has(`${o.r},${o.c}`));
  const pendingRevealKeys = new Set(newlyRevealed.map((o) => `${o.r},${o.c}`));
  const pingCellId = view.lastBell?.cellId ?? null;

  const waveByTick = Array.isArray(view.waveByTick) ? view.waveByTick : [];
  const maxMicTick = Math.max(
    1,
    ...view.mics.map((m) => (Number.isFinite(m.liveTick) ? m.liveTick : 0)),
  );
  const maxWallTick = Math.max(0, ...(view.wallHits ?? []).map((h) => h.tick));
  const animMaxTick = Math.min(
    Math.max(waveByTick.length - 1, 0),
    Math.max(maxMicTick, maxWallTick, 1),
  );
  const micCoordToId = new Map(view.mics.map((m) => [`${m.r},${m.c}`, m.id]));
  const arrivedMics = new Set();
  const hitWallsSoFar = [];
  const wallHitsByTick = new Map();
  for (const hit of view.wallHits ?? []) {
    if (!wallHitsByTick.has(hit.tick)) wallHitsByTick.set(hit.tick, []);
    wallHitsByTick.get(hit.tick).push(hit);
  }

  if (reducedMotion) {
    // Calm ~280ms summary settle: show final path traces, revealed barriers, and arrived mics without rapid stepping
    syncBoardObstacles(root, view, new Set());
    syncBoardTiles(root, view, { hidePendingPinCellId: pingCellId });
    for (const hit of view.wallHits ?? []) {
      const tile = root.querySelector(`#wrgb-tile-${hit.r}-${hit.c}`);
      if (tile) tile.dataset.justRevealed = 'true';
    }
    for (let t = 0; t <= animMaxTick; t += 1) {
      for (const cellId of waveByTick[t] ?? []) {
        const tile = root.querySelector(`.wrgb-tile--open[data-cell-id="${cellId}"]`);
        if (tile) {
          tile.dataset.waveState = t === animMaxTick ? 'active' : 'passed';
          tile.dataset.waveTick = String(t);
        }
        const mId = micCoordToId.get(cellId);
        if (mId) arrivedMics.add(mId);
      }
    }
    if (view.wallHits?.some((h) => h.tick === 0)) {
      for (const m of view.mics) arrivedMics.add(m.id);
    }
    renderWaveSvgFrame(root, view, animMaxTick, view.wallHits ?? []);
    syncMicCards(root, view, { revealTicks: true, arrivedMicIds: arrivedMics });
    syncMetersAndControls(root, view, ui, ctx, { hideResultsDuringAnim: !view.solved });

    if (view.solved) {
      root.dataset.wrgbResonating = 'true';
      updateStatusBanner(root, ui, view, { resonating: true });
      announceLive(root, ui, 'All wall microphones matched! Mystery source confirmed.');
    } else {
      updateStatusBanner(root, ui, view, { ringing: true, isConfirm });
    }
    await waitMs(280);
  } else {
    // Start with newly discovered walls hidden in fog until wavefront reaches their tick
    syncBoardObstacles(root, view, pendingRevealKeys);
    syncBoardTiles(root, view, { hidePendingPinCellId: pingCellId });
    syncMicCards(root, view, { revealTicks: false, arrivedMicIds: arrivedMics });
    syncMetersAndControls(root, view, ui, ctx, {
      hideResultsDuringAnim: true,
      revealedOverride: prevObsKeys.size,
    });
    updateStatusBanner(root, ui, view, { ringing: true, isConfirm });

    const tickDelayMs = 290;
    for (let t = 0; t <= animMaxTick; t += 1) {
      if (!root.isConnected) {
        ui.isAnimating = false;
        return;
      }

      if (t > 0) {
        for (const prevId of waveByTick[t - 1] ?? []) {
          const prevTile = root.querySelector(`.wrgb-tile--open[data-cell-id="${prevId}"]`);
          if (prevTile) prevTile.dataset.waveState = 'passed';
        }
      }

      // Reveal any hidden barriers struck at tick t
      const hitsNow = wallHitsByTick.get(t) ?? [];
      if (hitsNow.length > 0) {
        for (const hit of hitsNow) {
          pendingRevealKeys.delete(`${hit.r},${hit.c}`);
          hitWallsSoFar.push(hit);
        }
        syncBoardObstacles(root, view, pendingRevealKeys);
        syncBoardTiles(root, view, { hidePendingPinCellId: pingCellId });
        for (const hit of hitsNow) {
          const tile = root.querySelector(`#wrgb-tile-${hit.r}-${hit.c}`);
          if (tile) tile.dataset.justRevealed = 'true';
        }
        syncMetersAndControls(root, view, ui, ctx, {
          hideResultsDuringAnim: true,
          revealedOverride: view.revealedCount - pendingRevealKeys.size,
        });
      }

      for (const cellId of waveByTick[t] ?? []) {
        const tile = root.querySelector(`.wrgb-tile--open[data-cell-id="${cellId}"]`);
        if (tile) {
          tile.dataset.waveState = 'active';
          tile.dataset.waveTick = String(t);
        }
        const mId = micCoordToId.get(cellId);
        if (mId) arrivedMics.add(mId);
      }
      if (t === 0 && hitsNow.some((h) => h.tick === 0)) {
        for (const m of view.mics) arrivedMics.add(m.id);
      }

      renderWaveSvgFrame(root, view, t, hitWallsSoFar);
      syncMicCards(root, view, { revealTicks: true, arrivedMicIds: arrivedMics });
      await waitMs(tickDelayMs);
    }

    if (!root.isConnected) {
      ui.isAnimating = false;
      return;
    }

    if (view.solved) {
      root.dataset.wrgbResonating = 'true';
      updateStatusBanner(root, ui, view, { resonating: true });
      announceLive(root, ui, 'All wall microphones matched! Mystery source confirmed.');
      await waitMs(380);
    }
  }

  if (!root.isConnected) {
    ui.isAnimating = false;
    return;
  }

  ui.isAnimating = false;
  root.dataset.wrgbRinging = 'false';
  root.dataset.animating = 'false';
  root.dataset.wrgbResonating = 'false';
  root.dataset.solved = String(Boolean(view.solved));
  clearWavefrontStates(root);
  syncBoardObstacles(root, view);
  syncBoardTiles(root, view);
  syncMicCards(root, view, { revealTicks: true });
  syncMetersAndControls(root, view, ui, ctx);
  updateStatusBanner(root, ui, view);

  if (!view.solved) {
    announceLive(root, ui, view.statusMessage);
  }
}

export async function renderPlayfield(container, view, ctx) {
  buildSkeleton(container, view, ctx);
  const ui = getUiState(container);
  const root = container.querySelector('.wrgb-root');
  syncBoardObstacles(root, view);
  syncBoardTiles(root, view);
  syncMicCards(root, view, { revealTicks: true });
  syncMetersAndControls(root, view, ui, ctx);
  updateStatusBanner(root, ui, view);
  applyActiveHint(root, ctx);
}

export async function updatePlayfield(container, view, ctx) {
  container.__wrgbCtx = ctx;
  const ui = getUiState(container);
  let root = container.querySelector('.wrgb-root');
  const dimsKey = `${view.rows}x${view.cols}:${view.mics.map((m) => m.id).join(',')}`;

  if (!root || ui.lastPackId !== view.packId || ui.lastDims !== dimsKey) {
    buildSkeleton(container, view, ctx);
    root = container.querySelector('.wrgb-root');
  }

  const effects = Array.isArray(ctx?.effects) ? ctx.effects : [];
  const reducedMotion = Boolean(ctx?.reducedMotion);

  if (effects.includes('reset') || effects.includes('undo')) {
    ui.localWarning = '';
    clearWavefrontStates(root);
  }

  applyActiveHint(root, ctx);

  if (effects.includes('ring')) {
    await runWavefrontAndReveal(root, view, ui, ctx, reducedMotion, effects.includes('confirm'));
    return;
  }

  root.dataset.wrgbRinging = 'false';
  root.dataset.animating = 'false';
  root.dataset.wrgbResonating = 'false';
  root.dataset.solved = String(Boolean(view.solved));
  syncBoardObstacles(root, view);
  syncBoardTiles(root, view);
  syncMicCards(root, view, { revealTicks: true });
  syncMetersAndControls(root, view, ui, ctx);
  updateStatusBanner(root, ui, view);
}
