import { iconSvg } from './icon.mjs';

const UI_STATE_BY_CONTAINER = new WeakMap();
const SVG_NS = 'http://www.w3.org/2000/svg';

const KEY_TO_DIR = Object.freeze({
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  W: 'up',
  s: 'down',
  S: 'down',
  a: 'left',
  A: 'left',
  d: 'right',
  D: 'right',
});

const DPAD_SPECS = Object.freeze([
  Object.freeze({ dir: 'up', id: 'md-dpad-up', arrow: '↑', label: 'Up', area: 'up', badge: '↑ HINT' }),
  Object.freeze({ dir: 'left', id: 'md-dpad-left', arrow: '←', label: 'Left', area: 'left', badge: '← HINT' }),
  Object.freeze({ dir: 'down', id: 'md-dpad-down', arrow: '↓', label: 'Down', area: 'down', badge: '↓ HINT' }),
  Object.freeze({ dir: 'right', id: 'md-dpad-right', arrow: '→', label: 'Right', area: 'right', badge: '→ HINT' }),
]);

function getUiState(container) {
  let state = UI_STATE_BY_CONTAINER.get(container);
  if (!state) {
    state = {
      isAnimating: false,
      lastPackId: null,
      liveToggle: false,
      stallTimer: null,
      blockedTimer: null,
      glideTimer: null,
      keyHandler: null,
    };
    UI_STATE_BY_CONTAINER.set(container, state);
  }
  return state;
}

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function createDuckSvg(kind) {
  const isGold = kind === 'gold';
  const bodyFill = isGold ? '#f59e0b' : '#0d9488';
  const stroke = isGold ? '#92400e' : '#134e4a';
  const beak = isGold ? '#ea580c' : '#f59e0b';
  const wing = isGold ? '#fef3c7' : '#ccfbf1';

  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 36 36',
    class: 'md-duck-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });

  if (isGold) {
    svg.append(
      svgEl('path', {
        d: 'M7 22 C7 17.2 10.8 14.5 15.2 14.5 C15.8 9.8 18.8 6.8 21.5 7.8 C23.2 8.4 23.3 12 22 14.8 C23.5 16.2 24 18.4 23.4 21.2 C22.2 25 17 26.2 12 26.2 C8.8 26.2 7 24.5 7 22 Z',
        fill: bodyFill,
        stroke,
        'stroke-width': '1.6',
        'stroke-linejoin': 'round',
      }),
      svgEl('polygon', { points: '22.3,9.6 26.2,10.8 22.3,12.1', fill: beak }),
      svgEl('circle', { cx: '19.5', cy: '9.8', r: '1.3', fill: '#1e293b' }),
      svgEl('path', {
        d: 'M11.6 19.6 Q15.2 18 18.2 20.5',
        fill: 'none',
        stroke: wing,
        'stroke-width': '1.6',
        'stroke-linecap': 'round',
      }),
    );
  } else {
    svg.append(
      svgEl('path', {
        d: 'M29 22 C29 17.2 25.2 14.5 20.8 14.5 C20.2 9.8 17.2 6.8 14.5 7.8 C12.8 8.4 12.7 12 14 14.8 C12.5 16.2 12 18.4 12.6 21.2 C13.8 25 19 26.2 24 26.2 C27.2 26.2 29 24.5 29 22 Z',
        fill: bodyFill,
        stroke,
        'stroke-width': '1.6',
        'stroke-linejoin': 'round',
      }),
      svgEl('polygon', { points: '13.7,9.6 9.8,10.8 13.7,12.1', fill: beak }),
      svgEl('circle', { cx: '16.5', cy: '9.8', r: '1.3', fill: '#0f172a' }),
      svgEl('path', {
        d: 'M24.4 19.6 Q20.8 18 17.8 20.5',
        fill: 'none',
        stroke: wing,
        'stroke-width': '1.6',
        'stroke-linecap': 'round',
      }),
    );
  }
  return svg;
}

function createStarSvg() {
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 28 28',
    class: 'md-star-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  svg.append(
    svgEl('polygon', {
      points: '14,3 17.1,9.7 24.5,10.6 19,15.6 20.5,23 14,19.3 7.5,23 9,15.6 3.5,10.6 10.9,9.7',
      fill: '#fbbf24',
      stroke: '#92400e',
      'stroke-width': '1.5',
      'stroke-linejoin': 'round',
    }),
  );
  return svg;
}

function createWallSvg() {
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 28 28',
    class: 'md-wall-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  svg.append(
    svgEl('rect', {
      x: '3',
      y: '5',
      width: '22',
      height: '19',
      rx: '6',
      fill: '#475569',
      stroke: '#1e293b',
      'stroke-width': '1.5',
    }),
    svgEl('circle', {
      cx: '14',
      cy: '14',
      r: '5.5',
      fill: '#34d399',
      stroke: '#065f46',
      'stroke-width': '1.2',
    }),
    svgEl('path', {
      d: 'M14 14 L18.8 11.2',
      stroke: '#065f46',
      'stroke-width': '1.3',
      'stroke-linecap': 'round',
    }),
  );
  return svg;
}

function announceLive(root, ui, message) {
  const region = root.querySelector('#md-aria-live');
  if (!region) return;
  ui.liveToggle = !ui.liveToggle;
  region.textContent = ui.liveToggle ? `${message}\u00A0` : message;
}

function getLatestCtx(container, fallbackCtx) {
  return container.__mdCtx ?? fallbackCtx;
}

function buildPondCard(pondKey, pondData, titleText, badgeText, ariaLabel = titleText) {
  const card = document.createElement('section');
  card.className = `md-pond-card md-pond-card--${pondKey}`;
  card.dataset.pond = pondKey;
  card.setAttribute('aria-label', ariaLabel);

  const head = document.createElement('div');
  head.className = 'md-pond-head';

  const title = document.createElement('span');
  title.className = 'md-pond-title';
  title.textContent = titleText;

  const chip = document.createElement('span');
  chip.className = `md-pond-chip md-pond-chip--${pondKey}`;
  chip.textContent = badgeText;

  head.append(title, chip);

  const gridWrap = document.createElement('div');
  gridWrap.className = 'md-pond-grid-wrap';

  const grid = document.createElement('div');
  grid.className = 'md-pond-grid';
  grid.dataset.pond = pondKey;
  grid.style.setProperty('--md-rows', String(pondData.rows));
  grid.style.setProperty('--md-cols', String(pondData.cols));
  grid.setAttribute('role', 'grid');
  grid.setAttribute('aria-label', `${ariaLabel} ${pondData.rows} by ${pondData.cols} pond`);

  const wallSet = new Set(pondData.walls.map(([r, c]) => `${r},${c}`));
  const [starR, starC] = pondData.star;

  for (let r = 1; r <= pondData.rows; r += 1) {
    for (let c = 1; c <= pondData.cols; c += 1) {
      const cell = document.createElement('div');
      cell.className = 'md-cell';
      cell.dataset.r = String(r);
      cell.dataset.c = String(c);
      cell.setAttribute('role', 'gridcell');

      const isWall = wallSet.has(`${r},${c}`);
      const isStar = r === starR && c === starC;

      if (isWall) {
        cell.classList.add('md-cell--wall');
        cell.dataset.cellKind = 'wall';
        cell.setAttribute('aria-label', `Row ${r} column ${c}, lily rock wall`);
        cell.append(createWallSvg());
      } else if (isStar) {
        cell.classList.add('md-cell--star', 'md-cell-goal');
        cell.dataset.cellKind = 'star';
        cell.setAttribute('aria-label', `Row ${r} column ${c}, golden star goal`);
        cell.append(createStarSvg());
      } else {
        cell.classList.add('md-cell--open');
        cell.dataset.cellKind = 'open';
        cell.setAttribute('aria-label', `Row ${r} column ${c}, open water`);
      }

      grid.append(cell);
    }
  }

  const duckToken = document.createElement('div');
  duckToken.className = `md-duck-token md-duck-token--${pondKey}`;
  duckToken.dataset.pond = pondKey;

  const stallRing = document.createElement('span');
  stallRing.className = 'md-stall-ring';
  stallRing.setAttribute('aria-hidden', 'true');

  const duckLabel = document.createElement('span');
  duckLabel.className = 'md-duck-tag';
  duckLabel.textContent = pondKey === 'a' ? 'A' : 'B';

  duckToken.append(stallRing, createDuckSvg(pondKey === 'a' ? 'gold' : 'teal'), duckLabel);
  grid.append(duckToken);

  gridWrap.append(grid);
  card.append(head, gridWrap);
  return card;
}

function applyPondPositions(root, view, ui, ctx, effects = []) {
  const ponds = [
    { key: 'a', data: view.pondA, stalled: view.stalledA },
    { key: 'b', data: view.pondB, stalled: view.stalledB },
  ];

  for (const { key, data, stalled } of ponds) {
    const card = root.querySelector(`.md-pond-card[data-pond="${key}"]`);
    const grid = root.querySelector(`.md-pond-grid[data-pond="${key}"]`);
    const token = root.querySelector(`.md-duck-token[data-pond="${key}"]`);
    if (!card || !grid || !token) continue;

    const [r, c] = data.pos;
    const prevPos = key === 'a' ? ctx?.prevView?.pondA?.pos : ctx?.prevView?.pondB?.pos;
    const moved = Boolean(prevPos && (prevPos[0] !== r || prevPos[1] !== c));

    card.dataset.stalled = String(Boolean(stalled));
    card.dataset.onStar = String(Boolean(data.onStar));

    token.style.setProperty('--duck-r', String(r));
    token.style.setProperty('--duck-c', String(c));
    token.dataset.r = String(r);
    token.dataset.c = String(c);
    token.dataset.stalled = String(Boolean(stalled));
    token.dataset.onStar = String(Boolean(data.onStar));
    token.dataset.moving = String(moved && !ctx?.reducedMotion);

    const chip = card.querySelector('.md-pond-chip');
    if (chip) {
      if (data.onStar) {
        chip.textContent = '★ Star';
      } else if (stalled) {
        chip.textContent = 'Waited';
      } else {
        chip.textContent = key === 'a' ? 'Gold' : 'Teal';
      }
    }

    for (const cell of grid.querySelectorAll('.md-cell')) {
      const match = Number(cell.dataset.r) === r && Number(cell.dataset.c) === c;
      cell.dataset.hasDuck = String(match);
    }
  }

  if (ui.stallTimer) {
    clearTimeout(ui.stallTimer);
    ui.stallTimer = null;
  }
  if ((view.stalledA || view.stalledB) && !ctx?.reducedMotion) {
    ui.stallTimer = setTimeout(() => {
      for (const token of root.querySelectorAll('.md-duck-token')) {
        token.dataset.moving = 'false';
      }
      ui.stallTimer = null;
    }, 260);
  }

  if (ui.blockedTimer) {
    clearTimeout(ui.blockedTimer);
    ui.blockedTimer = null;
  }
  const blocked = effects.includes('both-blocked');
  root.dataset.blocked = String(blocked);
  if (blocked && !ctx?.reducedMotion) {
    ui.blockedTimer = setTimeout(() => {
      root.dataset.blocked = 'false';
      ui.blockedTimer = null;
    }, 260);
  }
}

function applySummaryAndControls(root, view, ui, ctx, { splashing = false, blocked = false } = {}) {
  const movesEl = root.querySelector('#md-moves-summary');
  if (movesEl) {
    movesEl.textContent = `Moves: ${view.moves} · Par: ${view.par}`;
    movesEl.dataset.overPar = String(view.moves > view.par);
  }

  const stallsEl = root.querySelector('#md-stalls-summary');
  if (stallsEl) {
    stallsEl.textContent = `Stalls: ${view.desyncCount}`;
  }

  const statusLine = root.querySelector('#md-status-line');
  if (statusLine) {
    statusLine.dataset.blocked = String(Boolean(blocked));
    if (ui.isAnimating && !splashing) {
      statusLine.textContent = 'Paddling both ducks...';
    } else {
      statusLine.textContent = blocked ? 'Both ducks are blocked that way.' : view.statusMessage;
    }
  }

  const splashBanner = root.querySelector('#md-splash-banner');
  if (splashBanner) {
    if (splashing) {
      if (splashBanner.hidden) {
        splashBanner.dataset.visible = 'false';
        splashBanner.hidden = false;
        void splashBanner.offsetWidth;
      }
      splashBanner.dataset.visible = 'true';
    } else {
      splashBanner.dataset.visible = 'false';
      splashBanner.hidden = true;
    }
  }

  const locked = Boolean(ctx?.complete || ui.isAnimating || splashing);
  for (const btn of root.querySelectorAll('.md-dpad-btn')) {
    btn.disabled = locked;
    btn.setAttribute('aria-disabled', String(locked));
  }
}

function applyActiveHint(root, ctx) {
  const inlineHint = root.querySelector('#md-inline-hint');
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

  for (const btn of root.querySelectorAll('.md-dpad-btn')) {
    const isTarget = targetIds.has(btn.id);
    btn.dataset.hintTarget = String(isTarget);
    const badge = btn.querySelector('.md-hint-badge');
    if (badge) {
      badge.hidden = !isTarget;
      if (isTarget && activeHint?.target?.badge) {
        badge.textContent = activeHint.target.badge;
      }
    }
  }
}

function wireEvents(container, root, ui, initialCtx) {
  container.__mdCtx = initialCtx;

  root.addEventListener('click', (event) => {
    const curUi = getUiState(container);
    const ctx = getLatestCtx(container, initialCtx);
    if (curUi.isAnimating || ctx.complete) return;

    const dpadBtn = event.target.closest('.md-dpad-btn');
    if (dpadBtn?.dataset?.dir) {
      ctx.dispatch({ type: 'MOVE', dir: dpadBtn.dataset.dir });
    }
  });

  const stage = root.querySelector('.md-ponds-stage');
  if (stage) {
    let pointerStart = null;
    stage.addEventListener('pointerdown', (event) => {
      const curUi = getUiState(container);
      const ctx = getLatestCtx(container, initialCtx);
      if (curUi.isAnimating || ctx.complete) return;
      if (event.button !== undefined && event.button !== 0 && event.pointerType === 'mouse') return;
      pointerStart = { id: event.pointerId, x: event.clientX, y: event.clientY };
    });

    const handlePointerEnd = (event) => {
      if (!pointerStart || event.pointerId !== pointerStart.id) return;
      const start = pointerStart;
      pointerStart = null;
      const curUi = getUiState(container);
      const ctx = getLatestCtx(container, initialCtx);
      if (curUi.isAnimating || ctx.complete) return;

      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      if (Math.hypot(dx, dy) < 24) return;

      const dir =
        Math.abs(dx) >= Math.abs(dy)
          ? dx > 0
            ? 'right'
            : 'left'
          : dy > 0
            ? 'down'
            : 'up';
      ctx.dispatch({ type: 'MOVE', dir });
    };

    stage.addEventListener('pointerup', handlePointerEnd);
    stage.addEventListener('pointercancel', () => {
      pointerStart = null;
    });
  }

  if (ui.keyHandler && typeof document !== 'undefined') {
    document.removeEventListener('keydown', ui.keyHandler);
    ui.keyHandler = null;
  }

  if (typeof document !== 'undefined') {
    const onKeyDown = (event) => {
      if (!root.isConnected) {
        document.removeEventListener('keydown', onKeyDown);
        if (ui.keyHandler === onKeyDown) ui.keyHandler = null;
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const openerModal = document.getElementById('daily-opener-modal');
      if (openerModal && !openerModal.hidden) return;
      if (event.target?.closest?.('#daily-opener-modal, input, textarea, select, [contenteditable="true"]')) {
        return;
      }

      const dir = KEY_TO_DIR[event.key];
      if (!dir) return;

      const curUi = getUiState(container);
      const ctx = getLatestCtx(container, initialCtx);
      if (curUi.isAnimating || ctx.complete) return;

      event.preventDefault();
      ctx.dispatch({ type: 'MOVE', dir });
    };

    ui.keyHandler = onKeyDown;
    document.addEventListener('keydown', onKeyDown);
  }
}

function buildSkeleton(container, view, ctx) {
  container.innerHTML = '';
  const ui = getUiState(container);
  if (ui.stallTimer) {
    clearTimeout(ui.stallTimer);
    ui.stallTimer = null;
  }
  if (ui.blockedTimer) {
    clearTimeout(ui.blockedTimer);
    ui.blockedTimer = null;
  }
  if (ui.glideTimer) {
    clearTimeout(ui.glideTimer);
    ui.glideTimer = null;
  }
  ui.isAnimating = false;
  ui.lastPackId = view.packId;

  const root = document.createElement('div');
  root.className = 'md-root';
  root.dataset.animating = 'false';
  root.dataset.mdSplashing = 'false';
  root.dataset.solved = String(Boolean(view.solved));
  root.dataset.blocked = 'false';

  const liveRegion = document.createElement('div');
  liveRegion.id = 'md-aria-live';
  liveRegion.className = 'md-sr-only';
  liveRegion.setAttribute('aria-live', 'polite');
  liveRegion.setAttribute('aria-atomic', 'true');

  const topBar = document.createElement('div');
  topBar.className = 'md-top-bar';

  const brandCluster = document.createElement('div');
  brandCluster.className = 'md-brand-cluster';

  const emblem = createEmblemSpan(iconSvg, 'md-header-emblem');
  const meters = document.createElement('div');
  meters.className = 'md-meters';

  const movesSummary = document.createElement('span');
  movesSummary.id = 'md-moves-summary';
  movesSummary.className = 'md-meter-moves';

  const stallsSummary = document.createElement('span');
  stallsSummary.id = 'md-stalls-summary';
  stallsSummary.className = 'md-meter-stalls';

  meters.append(movesSummary, stallsSummary);
  brandCluster.append(emblem, meters);

  const statusLine = document.createElement('p');
  statusLine.id = 'md-status-line';
  statusLine.className = 'md-status-line';
  statusLine.setAttribute('role', 'status');
  statusLine.setAttribute('aria-live', 'polite');

  topBar.append(brandCluster, statusLine);

  const splashBanner = document.createElement('div');
  splashBanner.id = 'md-splash-banner';
  splashBanner.className = 'md-splash-banner';
  splashBanner.setAttribute('role', 'status');
  splashBanner.dataset.visible = 'false';
  splashBanner.hidden = true;
  splashBanner.textContent = 'BOTH LANDED ★ — Both ducks reached their golden stars!';

  const inlineHint = document.createElement('p');
  inlineHint.id = 'md-inline-hint';
  inlineHint.className = 'md-inline-hint';
  inlineHint.setAttribute('role', 'status');
  inlineHint.setAttribute('aria-live', 'polite');
  inlineHint.hidden = true;

  const pondsStage = document.createElement('div');
  pondsStage.className = 'md-ponds-stage';
  pondsStage.setAttribute('role', 'region');
  pondsStage.setAttribute('aria-label', 'Twin ponds playfield, swipe or use arrow keys');

  const pondACard = buildPondCard('a', view.pondA, 'Pond A', 'Gold', 'Pond A — Gold Duck');
  const pondBCard = buildPondCard('b', view.pondB, 'Pond B', 'Teal', 'Pond B — Teal Duck');
  pondsStage.append(pondACard, pondBCard);

  const controlsBar = document.createElement('div');
  controlsBar.className = 'md-controls-bar';

  const dpad = document.createElement('div');
  dpad.className = 'md-dpad';
  dpad.setAttribute('role', 'group');
  dpad.setAttribute('aria-label', 'Paddle direction controls');

  for (const spec of DPAD_SPECS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = spec.id;
    btn.className = `md-dpad-btn md-dpad-btn--${spec.area}`;
    btn.dataset.dir = spec.dir;
    btn.dataset.focusKey = spec.id;
    btn.setAttribute('aria-label', `Paddle ${spec.label}`);

    const arrowSpan = document.createElement('span');
    arrowSpan.className = 'md-dpad-arrow';
    arrowSpan.setAttribute('aria-hidden', 'true');
    arrowSpan.textContent = spec.arrow;

    const hintBadge = document.createElement('span');
    hintBadge.className = 'md-hint-badge';
    hintBadge.textContent = spec.badge;
    hintBadge.hidden = true;

    btn.append(arrowSpan, hintBadge);
    dpad.append(btn);
  }

  controlsBar.append(dpad);

  root.append(liveRegion, topBar, splashBanner, inlineHint, pondsStage, controlsBar);
  container.append(root);

  wireEvents(container, root, ui, ctx);
}

async function runTwinSplashReveal(root, view, ui, ctx, reducedMotion) {
  if (ui.glideTimer) {
    clearTimeout(ui.glideTimer);
    ui.glideTimer = null;
  }
  ui.isAnimating = true;
  root.dataset.animating = 'true';
  root.dataset.mdSplashing = 'false';
  applyPondPositions(root, view, ui, ctx, ['solved']);
  applySummaryAndControls(root, view, ui, ctx, { splashing: false });

  if (!reducedMotion) {
    await waitMs(170);
    if (!root.isConnected) {
      ui.isAnimating = false;
      return;
    }
  }

  root.dataset.mdSplashing = 'true';
  applySummaryAndControls(root, view, ui, ctx, { splashing: true });
  announceLive(root, ui, 'Both ducks landed on their golden stars!');

  const durationMs = reducedMotion ? 280 : 390;
  await waitMs(durationMs);

  if (!root.isConnected) {
    ui.isAnimating = false;
    return;
  }

  ui.isAnimating = false;
  root.dataset.animating = 'false';
  root.dataset.mdSplashing = 'false';
  root.dataset.solved = 'true';
  applySummaryAndControls(root, view, ui, ctx, { splashing: false });
}

export async function renderPlayfield(container, view, ctx) {
  buildSkeleton(container, view, ctx);
  const ui = getUiState(container);
  const root = container.querySelector('.md-root');
  applyPondPositions(root, view, ui, ctx);
  applySummaryAndControls(root, view, ui, ctx);
  applyActiveHint(root, ctx);
}

export async function updatePlayfield(container, view, ctx) {
  container.__mdCtx = ctx;
  const ui = getUiState(container);
  let root = container.querySelector('.md-root');

  if (!root || ui.lastPackId !== view.packId) {
    buildSkeleton(container, view, ctx);
    root = container.querySelector('.md-root');
  }

  const effects = Array.isArray(ctx?.effects) ? ctx.effects : [];
  const reducedMotion = Boolean(ctx?.reducedMotion);

  applyActiveHint(root, ctx);

  if (effects.includes('solved') && view.solved) {
    await runTwinSplashReveal(root, view, ui, ctx, reducedMotion);
    return;
  }

  const blocked = effects.includes('both-blocked');
  root.dataset.mdSplashing = 'false';
  root.dataset.solved = String(Boolean(view.solved));
  if (ui.glideTimer) {
    clearTimeout(ui.glideTimer);
    ui.glideTimer = null;
  }
  if (effects.includes('move') && !reducedMotion) {
    root.dataset.animating = 'true';
    ui.glideTimer = setTimeout(() => {
      root.dataset.animating = 'false';
      ui.glideTimer = null;
    }, 170);
  } else {
    root.dataset.animating = 'false';
  }
  applyPondPositions(root, view, ui, ctx, effects);
  applySummaryAndControls(root, view, ui, ctx, { splashing: false, blocked });

  if (blocked) {
    announceLive(root, ui, 'Both ducks are blocked that way.');
  } else if (effects.includes('move')) {
    announceLive(root, ui, `${view.statusMessage} Moves: ${view.moves} of par ${view.par}.`);
  }
}
