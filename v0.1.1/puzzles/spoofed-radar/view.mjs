import { iconSvg } from './icon.mjs';

const UI_STATE_BY_CONTAINER = new WeakMap();
const SVG_NS = 'http://www.w3.org/2000/svg';
let srSvgCounter = 0;

const SENSOR_STYLES = Object.freeze({
  A: Object.freeze({ color: '#22d3ee', stroke: '#67e8f9', dash: 'none', patternId: 'sr-pat-A' }),
  B: Object.freeze({ color: '#34d399', stroke: '#6ee7b7', dash: '7 3', patternId: 'sr-pat-B' }),
  C: Object.freeze({ color: '#fbbf24', stroke: '#fde68a', dash: '3 3', patternId: 'sr-pat-C' }),
  D: Object.freeze({ color: '#fb7185', stroke: '#fda4af', dash: '8 3 2 3', patternId: 'sr-pat-D' }),
  E: Object.freeze({ color: '#c084fc', stroke: '#e9d5ff', dash: '10 4', patternId: 'sr-pat-E' }),
});

function getUiState(container) {
  let state = UI_STATE_BY_CONTAINER.get(container);
  if (!state) {
    state = {
      isAnimating: false,
      lastPackId: null,
      lastDims: '',
      svgSuffix: `sr-${++srSvgCounter}`,
      hoveredSensor: null,
      justToggledSensor: null,
      toggleTimer: null,
      liveToggle: false,
      localWarning: '',
      lockPending: false,
      lockCooldownUntil: 0,
    };
    UI_STATE_BY_CONTAINER.set(container, state);
  }
  return state;
}

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getLatestCtx(container, fallbackCtx) {
  return container.__srCtx ?? fallbackCtx;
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
    if (
      doc?.documentElement &&
      doc.documentElement.tagName.toLowerCase() === 'svg' &&
      !doc.querySelector('parsererror')
    ) {
      span.append(document.importNode(doc.documentElement, true));
    }
  }
  return span;
}

function createSwatchSvg(sensorId) {
  const meta = SENSOR_STYLES[sensorId] ?? SENSOR_STYLES.A;
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 18 18',
    class: 'sr-swatch-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  svg.append(
    svgEl('rect', {
      x: '1.5',
      y: '1.5',
      width: '15',
      height: '15',
      rx: '3.5',
      fill: meta.color,
      'fill-opacity': '0.28',
      stroke: meta.stroke,
      'stroke-width': '1.6',
      ...(meta.dash !== 'none' ? { 'stroke-dasharray': meta.dash } : {}),
    }),
  );
  if (sensorId === 'A') {
    svg.append(svgEl('path', { d: 'M3 15 L15 3 M3 9 L9 3 M9 15 L15 9', stroke: meta.stroke, 'stroke-width': '1.2' }));
  } else if (sensorId === 'B') {
    svg.append(svgEl('path', { d: 'M3 3 L15 15 M9 3 L15 9 M3 9 L9 15', stroke: meta.stroke, 'stroke-width': '1.2' }));
  } else if (sensorId === 'C') {
    svg.append(
      svgEl('circle', { cx: '6', cy: '6', r: '1.3', fill: meta.stroke }),
      svgEl('circle', { cx: '12', cy: '6', r: '1.3', fill: meta.stroke }),
      svgEl('circle', { cx: '6', cy: '12', r: '1.3', fill: meta.stroke }),
      svgEl('circle', { cx: '12', cy: '12', r: '1.3', fill: meta.stroke }),
    );
  } else if (sensorId === 'D') {
    svg.append(
      svgEl('path', { d: 'M4 4 L14 14 M14 4 L4 14', stroke: meta.stroke, 'stroke-width': '1.3' }),
    );
  } else {
    svg.append(
      svgEl('path', { d: 'M6 3 V15 M12 3 V15', stroke: meta.stroke, 'stroke-width': '1.3' }),
    );
  }
  return svg;
}

function buildSweepDefs(svgSuffix) {
  const defs = svgEl('defs');

  const patA = svgEl('pattern', { id: `sr-pat-A-${svgSuffix}`, width: '12', height: '12', patternUnits: 'userSpaceOnUse' });
  patA.append(svgEl('path', { d: 'M0 12 L12 0 M-3 3 L3 -3 M9 15 L15 9', stroke: '#67e8f9', 'stroke-width': '1.6', 'stroke-opacity': '0.55' }));

  const patB = svgEl('pattern', { id: `sr-pat-B-${svgSuffix}`, width: '12', height: '12', patternUnits: 'userSpaceOnUse' });
  patB.append(svgEl('path', { d: 'M0 0 L12 12 M-3 9 L3 15 M9 -3 L15 3', stroke: '#6ee7b7', 'stroke-width': '1.6', 'stroke-opacity': '0.55' }));

  const patC = svgEl('pattern', { id: `sr-pat-C-${svgSuffix}`, width: '12', height: '12', patternUnits: 'userSpaceOnUse' });
  patC.append(
    svgEl('circle', { cx: '3.5', cy: '3.5', r: '1.6', fill: '#fde68a', 'fill-opacity': '0.68' }),
    svgEl('circle', { cx: '9.5', cy: '9.5', r: '1.6', fill: '#fde68a', 'fill-opacity': '0.68' }),
  );

  const patD = svgEl('pattern', { id: `sr-pat-D-${svgSuffix}`, width: '14', height: '14', patternUnits: 'userSpaceOnUse' });
  patD.append(svgEl('path', { d: 'M0 0 L14 14 M14 0 L0 14', stroke: '#fda4af', 'stroke-width': '1.4', 'stroke-opacity': '0.56' }));

  const patE = svgEl('pattern', { id: `sr-pat-E-${svgSuffix}`, width: '10', height: '10', patternUnits: 'userSpaceOnUse' });
  patE.append(svgEl('path', { d: 'M5 0 V10', stroke: '#e9d5ff', 'stroke-width': '1.6', 'stroke-opacity': '0.58' }));

  defs.append(patA, patB, patC, patD, patE);

  for (const [sensorId, meta] of Object.entries(SENSOR_STYLES)) {
    const grad = svgEl('linearGradient', {
      id: `sr-beam-grad-${sensorId}-${svgSuffix}`,
      x1: '0%',
      y1: '0%',
      x2: '100%',
      y2: '0%',
    });
    grad.append(
      svgEl('stop', { offset: '0%', 'stop-color': meta.stroke, 'stop-opacity': '0' }),
      svgEl('stop', { offset: '50%', 'stop-color': meta.stroke, 'stop-opacity': '0.46' }),
      svgEl('stop', { offset: '100%', 'stop-color': meta.stroke, 'stop-opacity': '0' }),
    );
    defs.append(grad);
  }

  return defs;
}

function announceLive(root, ui, message) {
  const region = root.querySelector('#sr-aria-live');
  if (!region) return;
  ui.liveToggle = !ui.liveToggle;
  region.textContent = ui.liveToggle ? `${message}\u00A0` : message;
}

function buildGridAndOverlays(view, ui) {
  const stage = document.createElement('div');
  stage.className = 'sr-scope-stage';

  const frame = document.createElement('div');
  frame.className = 'sr-scope-frame';
  frame.dataset.rows = String(view.rows);
  frame.dataset.cols = String(view.cols);

  const polarRingOuter = document.createElement('span');
  polarRingOuter.className = 'sr-polar-ring sr-polar-ring--outer';
  polarRingOuter.setAttribute('aria-hidden', 'true');

  const polarRingInner = document.createElement('span');
  polarRingInner.className = 'sr-polar-ring sr-polar-ring--inner';
  polarRingInner.setAttribute('aria-hidden', 'true');

  const axisX = document.createElement('span');
  axisX.className = 'sr-polar-axis sr-polar-axis--x';
  axisX.setAttribute('aria-hidden', 'true');

  const axisY = document.createElement('span');
  axisY.className = 'sr-polar-axis sr-polar-axis--y';
  axisY.setAttribute('aria-hidden', 'true');

  const gridWrap = document.createElement('div');
  gridWrap.className = 'sr-grid-wrap';
  gridWrap.style.setProperty('--sr-rows', String(view.rows));
  gridWrap.style.setProperty('--sr-cols', String(view.cols));

  const grid = document.createElement('div');
  grid.className = 'sr-grid';
  grid.setAttribute('role', 'grid');
  grid.setAttribute('aria-label', `${view.rows} by ${view.cols} radar sector grid`);
  grid.style.setProperty('--sr-rows', String(view.rows));
  grid.style.setProperty('--sr-cols', String(view.cols));

  for (let r = 1; r <= view.rows; r += 1) {
    for (let c = 1; c <= view.cols; c += 1) {
      const cellId = `${r},${c}`;
      const domId = `sr-cell-${r}-${c}`;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = domId;
      btn.className = 'sr-cell';
      btn.dataset.action = 'select-cell';
      btn.dataset.cell = cellId;
      btn.dataset.r = String(r);
      btn.dataset.c = String(c);
      btn.dataset.focusKey = domId;
      btn.tabIndex = r === 1 && c === 1 ? 0 : -1;
      btn.setAttribute('aria-pressed', 'false');
      btn.setAttribute('aria-label', `Sector row ${r} column ${c}`);

      const coord = document.createElement('span');
      coord.className = 'sr-cell-coord';
      coord.textContent = `${r},${c}`;

      const tags = document.createElement('span');
      tags.className = 'sr-cell-tags';
      tags.setAttribute('aria-hidden', 'true');

      const hintBadge = document.createElement('span');
      hintBadge.className = 'sr-hint-badge sr-cell-hint-badge';
      hintBadge.textContent = 'HINT · TARGET';
      hintBadge.hidden = true;

      btn.append(coord, tags, hintBadge);
      grid.append(btn);
    }
  }

  grid.addEventListener('keydown', (event) => {
    const cellBtn = event.target.closest('.sr-cell');
    if (!cellBtn) return;
    const r = Number(cellBtn.dataset.r);
    const c = Number(cellBtn.dataset.c);
    let nr = r;
    let nc = c;
    if (event.key === 'ArrowUp') nr -= 1;
    else if (event.key === 'ArrowDown') nr += 1;
    else if (event.key === 'ArrowLeft') nc -= 1;
    else if (event.key === 'ArrowRight') nc += 1;
    else return;
    const next = grid.querySelector(`#sr-cell-${nr}-${nc}`);
    if (!next) return;
    event.preventDefault();
    for (const el of grid.querySelectorAll('.sr-cell')) el.tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
  });

  const sweepSvg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: `0 0 ${view.cols * 100} ${view.rows * 100}`,
    class: 'sr-sweep-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  sweepSvg.append(buildSweepDefs(ui.svgSuffix));

  const clipsGroup = svgEl('g', { class: 'sr-sweep-clips' });
  const layersGroup = svgEl('g', { class: 'sr-sweep-layers' });
  const reticleGroup = svgEl('g', { class: 'sr-reticle-layer' });
  const lockSweepGroup = svgEl('g', { class: 'sr-lock-sweep-layer' });
  sweepSvg.append(clipsGroup, layersGroup, reticleGroup, lockSweepGroup);

  gridWrap.append(grid, sweepSvg);
  frame.append(polarRingOuter, polarRingInner, axisX, axisY, gridWrap);
  stage.append(frame);
  return stage;
}

function buildSensorDeck(view) {
  const panel = document.createElement('aside');
  panel.className = 'sr-deck-panel';
  panel.setAttribute('aria-label', 'Sensor controls and fix lock');

  const deckHead = document.createElement('div');
  deckHead.className = 'sr-deck-head';

  const deckTitle = document.createElement('span');
  deckTitle.className = 'sr-deck-title';
  deckTitle.textContent = 'Radar Sensors';

  const deckCount = document.createElement('span');
  deckCount.id = 'sr-visible-count';
  deckCount.className = 'sr-visible-count';
  deckHead.append(deckTitle, deckCount);

  const deck = document.createElement('div');
  deck.className = 'sr-sensor-deck';
  deck.setAttribute('role', 'group');
  deck.setAttribute('aria-label', 'Sensor overlay toggles and outlier flags');

  for (const sensor of view.sensors) {
    const row = document.createElement('div');
    row.className = 'sr-sensor-row';
    row.dataset.sensor = sensor.id;

    const info = document.createElement('div');
    info.className = 'sr-sensor-info';

    const chip = document.createElement('span');
    chip.className = 'sr-sensor-chip';
    chip.dataset.sensor = sensor.id;
    chip.append(createSwatchSvg(sensor.id));

    const idSpan = document.createElement('span');
    idSpan.className = 'sr-sensor-id';
    idSpan.textContent = sensor.id;

    const nameSpan = document.createElement('span');
    nameSpan.className = 'sr-sensor-name';
    nameSpan.textContent = sensor.name;

    chip.append(idSpan);
    info.append(chip, nameSpan);

    const actions = document.createElement('div');
    actions.className = 'sr-sensor-actions';

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.id = `sr-toggle-${sensor.id}`;
    toggleBtn.className = 'sr-overlay-btn';
    toggleBtn.dataset.action = 'toggle-sensor';
    toggleBtn.dataset.sensor = sensor.id;
    toggleBtn.dataset.focusKey = `sr-toggle-${sensor.id}`;
    toggleBtn.setAttribute('aria-pressed', String(sensor.visible));
    toggleBtn.setAttribute('aria-label', `Toggle Sensor ${sensor.id} (${sensor.name}) sweep`);

    const toggleText = document.createElement('span');
    toggleText.className = 'sr-overlay-btn-label';
    toggleText.textContent = sensor.visible ? 'Sweep ON' : 'Sweep OFF';

    const toggleBadge = document.createElement('span');
    toggleBadge.className = 'sr-hint-badge sr-overlay-hint-badge';
    toggleBadge.textContent = 'HINT · SWEEP';
    toggleBadge.hidden = true;

    toggleBtn.append(toggleText, toggleBadge);

    const liarBtn = document.createElement('button');
    liarBtn.type = 'button';
    liarBtn.id = `sr-liar-${sensor.id}`;
    liarBtn.className = 'sr-liar-btn';
    liarBtn.dataset.action = 'toggle-liar';
    liarBtn.dataset.sensor = sensor.id;
    liarBtn.dataset.focusKey = `sr-liar-${sensor.id}`;
    liarBtn.setAttribute('aria-pressed', String(sensor.flagged));
    liarBtn.setAttribute('aria-label', `Flag Sensor ${sensor.id} (${sensor.name}) as spoofed`);

    const liarText = document.createElement('span');
    liarText.className = 'sr-liar-btn-label';
    liarText.textContent = sensor.flagged ? 'Spoofed' : 'Flag Liar';

    const liarBadge = document.createElement('span');
    liarBadge.className = 'sr-hint-badge sr-liar-hint-badge';
    liarBadge.textContent = 'HINT · FLAG';
    liarBadge.hidden = true;

    liarBtn.append(liarText, liarBadge);
    actions.append(toggleBtn, liarBtn);
    row.append(info, actions);
    deck.append(row);
  }

  const lockBar = document.createElement('div');
  lockBar.className = 'sr-lock-bar';

  const readout = document.createElement('p');
  readout.id = 'sr-selection-readout';
  readout.className = 'sr-selection-readout';

  const lockBtn = document.createElement('button');
  lockBtn.type = 'button';
  lockBtn.id = 'sr-lock-btn';
  lockBtn.className = 'sr-lock-btn';
  lockBtn.dataset.action = 'lock-fix';
  lockBtn.dataset.focusKey = 'sr-lock-btn';

  const lockLabel = document.createElement('span');
  lockLabel.className = 'sr-lock-btn-label';
  lockLabel.textContent = 'Lock Beacon Fix';

  const lockBadge = document.createElement('span');
  lockBadge.className = 'sr-hint-badge sr-lock-hint-badge';
  lockBadge.textContent = 'HINT · LOCK';
  lockBadge.hidden = true;

  lockBtn.append(lockLabel, lockBadge);
  lockBar.append(readout, lockBtn);

  panel.append(deckHead, deck, lockBar);
  return panel;
}

function buildSkeleton(container, view, ctx) {
  container.innerHTML = '';
  const ui = getUiState(container);
  if (ui.toggleTimer) {
    clearTimeout(ui.toggleTimer);
    ui.toggleTimer = null;
  }
  ui.isAnimating = false;
  ui.lastPackId = view.packId;
  ui.lastDims = `${view.rows}x${view.cols}:${view.sensors.map((s) => s.id).join(',')}`;
  ui.svgSuffix = `sr-${++srSvgCounter}`;
  ui.hoveredSensor = null;
  ui.justToggledSensor = null;
  ui.localWarning = '';
  ui.lockPending = false;
  ui.lockCooldownUntil = 0;

  const root = document.createElement('div');
  root.className = 'sr-root';
  root.dataset.srLocking = 'false';
  root.dataset.solved = String(Boolean(view.solved));

  const liveRegion = document.createElement('div');
  liveRegion.id = 'sr-aria-live';
  liveRegion.className = 'sr-sr-only';
  liveRegion.setAttribute('aria-live', 'polite');
  liveRegion.setAttribute('aria-atomic', 'true');

  const topBar = document.createElement('div');
  topBar.className = 'sr-top-bar';

  const brandCluster = document.createElement('div');
  brandCluster.className = 'sr-brand-cluster';

  const emblem = createEmblemSpan(iconSvg, 'sr-header-emblem');

  const meters = document.createElement('div');
  meters.className = 'sr-meters';

  const fixesSummary = document.createElement('span');
  fixesSummary.id = 'sr-fixes-summary';
  fixesSummary.className = 'sr-meter-fixes';

  const ruleSummary = document.createElement('span');
  ruleSummary.id = 'sr-rule-summary';
  ruleSummary.className = 'sr-meter-rule';

  meters.append(fixesSummary, ruleSummary);
  brandCluster.append(emblem, meters);

  const statusBanner = document.createElement('p');
  statusBanner.id = 'sr-status-banner';
  statusBanner.className = 'sr-status-banner';
  statusBanner.setAttribute('role', 'status');
  statusBanner.setAttribute('aria-live', 'polite');
  statusBanner.dataset.visible = 'true';
  statusBanner.dataset.tone = 'idle';

  topBar.append(brandCluster, statusBanner);

  const subtitle = document.createElement('p');
  subtitle.id = 'sr-board-subtitle';
  subtitle.className = 'sr-board-subtitle';
  subtitle.textContent =
    `Compare up to ${view.truthCount} sweeps ON at once to find the 1 square covered by all honest sensors, then flag the liar(s).`;

  const inlineHint = document.createElement('p');
  inlineHint.id = 'sr-inline-hint';
  inlineHint.className = 'sr-inline-hint';
  inlineHint.setAttribute('role', 'status');
  inlineHint.setAttribute('aria-live', 'polite');
  inlineHint.hidden = true;

  const stage = document.createElement('div');
  stage.className = 'sr-stage';
  stage.append(buildGridAndOverlays(view, ui), buildSensorDeck(view));

  root.append(liveRegion, topBar, subtitle, inlineHint, stage);
  container.append(root);

  wireEvents(container, root, ctx);
}

function syncHoverHighlights(root, hoveredSensor) {
  for (const el of root.querySelectorAll('.sr-sweep-layer, .sr-sensor-row')) {
    el.dataset.hovered = String(Boolean(hoveredSensor && el.dataset.sensor === hoveredSensor));
  }
}

function wireEvents(container, root, initialCtx) {
  container.__srCtx = initialCtx;

  const deck = root.querySelector('.sr-sensor-deck');
  if (deck) {
    deck.addEventListener('pointerover', (event) => {
      const ui = getUiState(container);
      const row = event.target.closest('.sr-sensor-row');
      const nextSensor = row?.dataset?.sensor ?? null;
      if (ui.hoveredSensor !== nextSensor) {
        ui.hoveredSensor = nextSensor;
        syncHoverHighlights(root, nextSensor);
      }
    });
    deck.addEventListener('pointerleave', () => {
      const ui = getUiState(container);
      if (ui.hoveredSensor !== null) {
        ui.hoveredSensor = null;
        syncHoverHighlights(root, null);
      }
    });
    deck.addEventListener('focusin', (event) => {
      const ui = getUiState(container);
      const row = event.target.closest('.sr-sensor-row');
      const nextSensor = row?.dataset?.sensor ?? null;
      if (ui.hoveredSensor !== nextSensor) {
        ui.hoveredSensor = nextSensor;
        syncHoverHighlights(root, nextSensor);
      }
    });
    deck.addEventListener('focusout', (event) => {
      const ui = getUiState(container);
      if (!deck.contains(event.relatedTarget)) {
        ui.hoveredSensor = null;
        syncHoverHighlights(root, null);
      }
    });
  }

  root.addEventListener('click', async (event) => {
    const ui = getUiState(container);
    const ctx = getLatestCtx(container, initialCtx);
    if (ui.isAnimating || ctx.complete) return;

    const btn = event.target.closest('button[data-action]');
    if (!btn || btn.disabled) return;

    const actionType = btn.dataset.action;
    if (actionType === 'toggle-sensor' && btn.dataset.sensor) {
      ui.localWarning = '';
      const out = await ctx.dispatch({ type: 'TOGGLE_SENSOR', sensorId: btn.dataset.sensor });
      if (out && !out.accepted && out.reason) {
        ui.localWarning = out.reason;
        updateStatusBanner(root, ui, null, false);
        announceLive(root, ui, out.reason);
      }
      return;
    }
    if (actionType === 'toggle-liar' && btn.dataset.sensor) {
      ui.localWarning = '';
      const out = await ctx.dispatch({ type: 'TOGGLE_LIAR', sensorId: btn.dataset.sensor });
      if (out && !out.accepted && out.reason) {
        ui.localWarning = out.reason;
        updateStatusBanner(root, ui, null, false);
        announceLive(root, ui, out.reason);
      }
      return;
    }
    if (actionType === 'select-cell' && btn.dataset.cell) {
      ui.localWarning = '';
      await ctx.dispatch({ type: 'SELECT_CELL', cellId: btn.dataset.cell });
      return;
    }
    if (actionType === 'lock-fix') {
      if (ui.lockPending || Date.now() < ui.lockCooldownUntil) return;
      ui.lockPending = true;
      ui.localWarning = '';
      try {
        const out = await ctx.dispatch({ type: 'LOCK_FIX' });
        if (out?.effects?.includes('wrong-fix')) {
          ui.lockCooldownUntil = Date.now() + 300;
        }
        if (out && !out.accepted && out.reason) {
          ui.localWarning = out.reason;
          updateStatusBanner(root, ui, null, false);
          announceLive(root, ui, out.reason);
        }
      } finally {
        ui.lockPending = false;
      }
    }
  });
}

function updateStatusBanner(root, ui, view, locking = false, scanSensorId = null) {
  const banner = root.querySelector('#sr-status-banner');
  if (!banner) return;

  if (locking === 'scanning') {
    banner.dataset.tone = 'idle';
    banner.dataset.visible = 'true';
    banner.textContent = scanSensorId
      ? `Verifying Sensor ${scanSensorId} sweep...`
      : 'Verifying radar triangulation...';
    return;
  }

  if (locking === true || locking === 'confirmed') {
    banner.dataset.visible = 'false';
    void banner.offsetWidth;
    banner.dataset.tone = 'solved';
    banner.dataset.visible = 'true';
    banner.textContent = 'LOCK CONFIRMED ★ — Beacon sector verified and spoofed sensor isolated!';
    return;
  }

  if (view?.solved) {
    banner.dataset.tone = 'solved';
    banner.dataset.visible = 'true';
    banner.textContent = 'Beacon locked! Spoofed sensor isolated.';
    return;
  }

  if (view?.blockedMessage) {
    banner.dataset.tone = 'warn';
    banner.dataset.visible = 'true';
    banner.textContent = view.blockedMessage;
    return;
  }

  if (ui.localWarning) {
    banner.dataset.tone = 'warn';
    banner.dataset.visible = 'true';
    banner.textContent = ui.localWarning;
    return;
  }

  banner.dataset.tone = 'idle';
  banner.dataset.visible = 'true';
  if (view) {
    const visibleCount = view.sensors.filter((s) => s.visible).length;
    const liarNeed = view.spoofCount === 1 ? '1 lying sensor' : `${view.spoofCount} lying sensors`;
    banner.textContent = `Sweeps active: ${visibleCount}/${view.truthCount} max · Pick a sector & flag ${liarNeed}.`;
  } else {
    banner.textContent = 'Compare sweeps, pick a sector, and lock your fix.';
  }
}

function syncOverlaysAndCells(root, view, ui, { locking = false, lockScanSensorId = null } = {}) {
  const cellSensors = new Map();
  for (const sensor of view.sensors) {
    if (!sensor.visible) continue;
    for (const ck of sensor.cells) {
      let list = cellSensors.get(ck);
      if (!list) {
        list = [];
        cellSensors.set(ck, list);
      }
      list.push(sensor.id);
    }
  }

  for (const cellBtn of root.querySelectorAll('.sr-cell')) {
    const ck = cellBtn.dataset.cell;
    const covering = cellSensors.get(ck) ?? [];
    const selected = view.selectedCell === ck;
    const consensusCandidate = covering.length >= view.truthCount;

    cellBtn.dataset.selected = String(selected);
    cellBtn.dataset.overlapCount = String(covering.length);
    cellBtn.dataset.consensusCandidate = String(consensusCandidate);
    cellBtn.setAttribute('aria-pressed', String(selected));
    const coverText = covering.length > 0 ? `, covered by ${covering.join(', ')}` : ', no active sweeps';
    cellBtn.setAttribute(
      'aria-label',
      `Sector row ${cellBtn.dataset.r} column ${cellBtn.dataset.c}${coverText}${selected ? ', selected target' : ''}`,
    );

    const tagsEl = cellBtn.querySelector('.sr-cell-tags');
    if (tagsEl) {
      tagsEl.innerHTML = '';
      for (const id of covering) {
        const tag = document.createElement('span');
        tag.className = 'sr-cell-tag';
        tag.dataset.sensor = id;
        tag.textContent = id;
        tagsEl.append(tag);
      }
    }
  }

  const clipsGroup = root.querySelector('.sr-sweep-clips');
  const layersGroup = root.querySelector('.sr-sweep-layers');
  if (layersGroup) {
    if (clipsGroup) clipsGroup.innerHTML = '';
    layersGroup.innerHTML = '';
    const boardHeight = view.rows * 100;
    for (const sensor of view.sensors) {
      if (!sensor.visible) continue;
      const meta = SENSOR_STYLES[sensor.id] ?? SENSOR_STYLES.A;
      const clipId = `sr-clip-${sensor.id}-${ui.svgSuffix}`;
      if (clipsGroup) {
        const clipPath = svgEl('clipPath', { id: clipId });
        for (const ck of sensor.cells) {
          const [rStr, cStr] = ck.split(',');
          const x = (Number(cStr) - 1) * 100 + 3;
          const y = (Number(rStr) - 1) * 100 + 3;
          clipPath.append(
            svgEl('rect', {
              x: String(x),
              y: String(y),
              width: '94',
              height: '94',
              rx: '12',
            }),
          );
        }
        clipsGroup.append(clipPath);
      }

      const layer = svgEl('g', {
        class: 'sr-sweep-layer',
        'data-sensor': sensor.id,
        'data-hovered': String(ui.hoveredSensor === sensor.id),
        'data-just-toggled': String(ui.justToggledSensor === sensor.id),
        'data-lock-scanning': String(lockScanSensorId === sensor.id),
        'data-solved-role': view.solved ? (sensor.flagged ? 'liar' : 'honest') : 'active',
      });

      for (const ck of sensor.cells) {
        const [rStr, cStr] = ck.split(',');
        const x = (Number(cStr) - 1) * 100 + 3;
        const y = (Number(rStr) - 1) * 100 + 3;
        layer.append(
          svgEl('rect', {
            x: String(x),
            y: String(y),
            width: '94',
            height: '94',
            rx: '12',
            fill: meta.color,
            'fill-opacity': '0.16',
          }),
          svgEl('rect', {
            x: String(x),
            y: String(y),
            width: '94',
            height: '94',
            rx: '12',
            fill: `url(#${meta.patternId}-${ui.svgSuffix})`,
            stroke: meta.stroke,
            'stroke-width': '2.4',
            'stroke-opacity': '0.88',
            ...(meta.dash !== 'none' ? { 'stroke-dasharray': meta.dash } : {}),
          }),
        );
      }

      const beamClipGroup = svgEl('g', clipsGroup ? { 'clip-path': `url(#${clipId})` } : {});
      beamClipGroup.append(
        svgEl('rect', {
          x: '-120',
          y: '0',
          width: '120',
          height: String(boardHeight),
          fill: `url(#sr-beam-grad-${sensor.id}-${ui.svgSuffix})`,
          class: 'sr-sweep-beam',
          'data-sensor': sensor.id,
        }),
      );
      layer.append(beamClipGroup);
      layersGroup.append(layer);
    }
  }

  const reticleGroup = root.querySelector('.sr-reticle-layer');
  if (reticleGroup) {
    reticleGroup.innerHTML = '';
    if (view.selectedCell) {
      const [rStr, cStr] = view.selectedCell.split(',');
      const cx = (Number(cStr) - 0.5) * 100;
      const cy = (Number(rStr) - 0.5) * 100;
      reticleGroup.append(
        svgEl('circle', {
          cx: String(cx),
          cy: String(cy),
          r: '34',
          fill: 'none',
          stroke: '#f0fdfa',
          'stroke-width': '3',
          class: 'sr-reticle-circle',
        }),
        svgEl('circle', {
          cx: String(cx),
          cy: String(cy),
          r: '12',
          fill: '#67e8f9',
          'fill-opacity': '0.45',
          stroke: '#ffffff',
          'stroke-width': '2.2',
        }),
      );
    }
  }

  const lockSweepGroup = root.querySelector('.sr-lock-sweep-layer');
  if (lockSweepGroup) {
    lockSweepGroup.innerHTML = '';
    if (view.selectedCell && (locking || view.solved)) {
      const [rStr, cStr] = view.selectedCell.split(',');
      const cx = (Number(cStr) - 0.5) * 100;
      const cy = (Number(rStr) - 0.5) * 100;
      const w = view.cols * 100;
      const h = view.rows * 100;
      if (view.solved) {
        // Honest perimeter triangulation rays converging cleanly onto the confirmed sector
        const anchors = [
          [0, 0],
          [w, 0],
          [0, h],
          [w, h],
        ];
        let aIdx = 0;
        for (const sensor of view.sensors) {
          if (sensor.flagged) continue;
          const [ax, ay] = anchors[aIdx % anchors.length];
          aIdx += 1;
          lockSweepGroup.append(
            svgEl('line', {
              x1: String(ax),
              y1: String(ay),
              x2: String(cx),
              y2: String(cy),
              class: 'sr-converge-ray',
              'data-sensor': sensor.id,
            }),
          );
        }
      }
      if (locking) {
        lockSweepGroup.append(
          svgEl('line', { x1: '0', y1: String(cy), x2: String(w), y2: String(cy), stroke: '#5eead4', 'stroke-width': '3', class: 'sr-lock-crosshair' }),
          svgEl('line', { x1: String(cx), y1: '0', x2: String(cx), y2: String(h), stroke: '#5eead4', 'stroke-width': '3', class: 'sr-lock-crosshair' }),
          svgEl('circle', { cx: String(cx), cy: String(cy), r: '44', fill: 'none', stroke: '#a7f3d0', 'stroke-width': '4', class: 'sr-lock-ping' }),
        );
      }
    }
  }
}

function syncDeckAndMeters(root, view, ui, ctx, locking = false) {
  const fixesCount = view.solved ? 1 + view.wrongAttempts : view.wrongAttempts;
  const fixesSummary = root.querySelector('#sr-fixes-summary');
  if (fixesSummary) {
    fixesSummary.textContent = `Fixes: ${fixesCount} · Par: ${view.par}`;
    fixesSummary.dataset.overPar = String(fixesCount > view.par);
  }

  const ruleSummary = root.querySelector('#sr-rule-summary');
  if (ruleSummary) {
    ruleSummary.textContent = `${view.truthCount} agreeing · ${view.spoofCount} lying`;
  }

  const visibleCount = view.sensors.filter((s) => s.visible).length;
  const visibleEl = root.querySelector('#sr-visible-count');
  if (visibleEl) {
    visibleEl.textContent = `${visibleCount}/${view.sensors.length} sweeps ON`;
  }

  for (const sensor of view.sensors) {
    const row = root.querySelector(`.sr-sensor-row[data-sensor="${sensor.id}"]`);
    if (row) {
      row.dataset.visible = String(sensor.visible);
      row.dataset.flagged = String(sensor.flagged);
    }
    const toggleBtn = root.querySelector(`#sr-toggle-${sensor.id}`);
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-pressed', String(sensor.visible));
      const tLbl = toggleBtn.querySelector('.sr-overlay-btn-label');
      if (tLbl) tLbl.textContent = sensor.visible ? 'Sweep ON' : 'Sweep OFF';
    }
    const liarBtn = root.querySelector(`#sr-liar-${sensor.id}`);
    if (liarBtn) {
      liarBtn.setAttribute('aria-pressed', String(sensor.flagged));
      const lbl = liarBtn.querySelector('.sr-liar-btn-label');
      if (lbl) lbl.textContent = sensor.flagged ? 'Spoofed' : 'Flag Liar';
    }
  }

  const readout = root.querySelector('#sr-selection-readout');
  if (readout) {
    const cellText = view.selectedCell ? `Sector (${view.selectedCell})` : 'Sector —';
    const liarText = view.selectedLiars.length > 0
      ? `Spoofed: ${view.selectedLiars.join(', ')} (${view.selectedLiars.length}/${view.spoofCount})`
      : `Flag ${view.spoofCount} liar${view.spoofCount === 1 ? '' : 's'} (0/${view.spoofCount})`;
    readout.textContent = `${cellText} · ${liarText}`;
  }

  const locked = Boolean(ctx?.complete || ui.isAnimating || locking);
  for (const btn of root.querySelectorAll('button[data-action]')) {
    btn.disabled = locked;
    btn.setAttribute('aria-disabled', String(locked));
  }
}

function applyActiveHint(root, ctx) {
  const inlineHint = root.querySelector('#sr-inline-hint');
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

  for (const el of root.querySelectorAll('.sr-cell, .sr-overlay-btn, .sr-liar-btn, #sr-lock-btn')) {
    const isTarget = targetIds.has(el.id);
    el.dataset.hintTarget = String(isTarget);
    const badge = el.querySelector('.sr-hint-badge');
    if (badge) {
      badge.hidden = !isTarget;
      if (isTarget && activeHint?.target?.badge) {
        badge.textContent = activeHint.target.badge;
      }
    }
  }
}

async function runTriangulationReveal(root, view, ui, ctx, reducedMotion) {
  ui.isAnimating = true;
  root.dataset.srLocking = 'true';
  syncDeckAndMeters(root, view, ui, ctx, true);
  updateStatusBanner(root, ui, view, 'scanning');
  announceLive(root, ui, 'Verifying radar triangulation across active sweeps.');

  if (reducedMotion) {
    syncOverlaysAndCells(root, view, ui, { locking: true });
    await waitMs(160);
    if (!root.isConnected) {
      ui.isAnimating = false;
      return;
    }
    updateStatusBanner(root, ui, view, 'confirmed');
    announceLive(root, ui, 'Beacon fix locked! Spoofed sensor isolated.');
    await waitMs(160);
  } else {
    const visibleSensors = view.sensors.filter((s) => s.visible);
    const stepMs = visibleSensors.length > 0 ? Math.max(70, Math.floor(380 / visibleSensors.length)) : 120;
    for (const sensor of visibleSensors) {
      if (!root.isConnected) {
        ui.isAnimating = false;
        return;
      }
      updateStatusBanner(root, ui, view, 'scanning', sensor.id);
      syncOverlaysAndCells(root, view, ui, { locking: true, lockScanSensorId: sensor.id });
      const row = root.querySelector(`.sr-sensor-row[data-sensor="${sensor.id}"]`);
      if (row) row.dataset.lockScanning = 'true';
      await waitMs(stepMs);
      if (row) delete row.dataset.lockScanning;
    }
    if (!root.isConnected) {
      ui.isAnimating = false;
      return;
    }
    syncOverlaysAndCells(root, view, ui, { locking: true });
    updateStatusBanner(root, ui, view, 'confirmed');
    announceLive(root, ui, 'Beacon fix locked! Spoofed sensor isolated.');
    await waitMs(220);
  }

  if (!root.isConnected) {
    ui.isAnimating = false;
    return;
  }

  ui.isAnimating = false;
  root.dataset.srLocking = 'false';
  root.dataset.solved = 'true';
  syncOverlaysAndCells(root, view, ui, { locking: false });
  syncDeckAndMeters(root, view, ui, ctx, false);
  updateStatusBanner(root, ui, view, false);
}

export async function renderPlayfield(container, view, ctx) {
  buildSkeleton(container, view, ctx);
  const ui = getUiState(container);
  const root = container.querySelector('.sr-root');
  syncOverlaysAndCells(root, view, ui, { locking: false });
  syncDeckAndMeters(root, view, ui, ctx, false);
  updateStatusBanner(root, ui, view, false);
  applyActiveHint(root, ctx);
}

export async function updatePlayfield(container, view, ctx) {
  container.__srCtx = ctx;
  const ui = getUiState(container);
  let root = container.querySelector('.sr-root');
  const dimsKey = `${view.rows}x${view.cols}:${view.sensors.map((s) => s.id).join(',')}`;

  if (!root || ui.lastPackId !== view.packId || ui.lastDims !== dimsKey) {
    buildSkeleton(container, view, ctx);
    root = container.querySelector('.sr-root');
  }

  const effects = Array.isArray(ctx?.effects) ? ctx.effects : [];
  const reducedMotion = Boolean(ctx?.reducedMotion);

  if (effects.includes('reset') || effects.includes('undo')) {
    ui.localWarning = '';
    ui.lockCooldownUntil = 0;
  }

  const subtitle = root.querySelector('#sr-board-subtitle');
  if (subtitle) {
    subtitle.textContent =
      `Compare up to ${view.truthCount} sweeps ON at once to find the 1 square covered by all honest sensors, then flag the liar(s).`;
  }

  if (effects.includes('toggle-sensor') && ctx?.prevView?.visibleSensors) {
    for (const sensor of view.sensors) {
      if (sensor.visible && !ctx.prevView.visibleSensors[sensor.id]) {
        ui.justToggledSensor = sensor.id;
        if (ui.toggleTimer) clearTimeout(ui.toggleTimer);
        ui.toggleTimer = setTimeout(() => {
          ui.toggleTimer = null;
          ui.justToggledSensor = null;
          const layer = root.querySelector(`.sr-sweep-layer[data-sensor="${sensor.id}"]`);
          if (layer) layer.dataset.justToggled = 'false';
        }, 650);
        break;
      }
    }
  }

  applyActiveHint(root, ctx);

  if (effects.includes('solved') && view.solved) {
    await runTriangulationReveal(root, view, ui, ctx, reducedMotion);
    return;
  }

  root.dataset.srLocking = 'false';
  root.dataset.solved = String(Boolean(view.solved));
  syncOverlaysAndCells(root, view, ui, { locking: false });
  syncDeckAndMeters(root, view, ui, ctx, false);
  updateStatusBanner(root, ui, view, false);

  if (effects.includes('wrong-fix') && view.blockedMessage) {
    announceLive(root, ui, view.blockedMessage);
  }
}
