import { iconSvg } from './icon.mjs';

const UI_STATE_BY_CONTAINER = new WeakMap();
const SVG_NS = 'http://www.w3.org/2000/svg';
let emblemInstanceCounter = 0;

const DIR_WORDS = Object.freeze({
  U: 'up',
  D: 'down',
  L: 'left',
  R: 'right',
});

const CHANNEL_TONES = Object.freeze({
  1: Object.freeze({ bg: '#451a03', border: '#fbbf24', ink: '#fef3c7', badgeBg: '#fbbf24', badgeInk: '#0f172a' }),
  2: Object.freeze({ bg: '#082f49', border: '#38bdf8', ink: '#e0f2fe', badgeBg: '#38bdf8', badgeInk: '#0f172a' }),
  3: Object.freeze({ bg: '#3b0764', border: '#c084fc', ink: '#f3e8ff', badgeBg: '#c084fc', badgeInk: '#0f172a' }),
});

const KEY_TO_DIR = Object.freeze({
  ArrowUp: 'U',
  ArrowDown: 'D',
  ArrowLeft: 'L',
  ArrowRight: 'R',
  w: 'U',
  W: 'U',
  s: 'D',
  S: 'D',
  a: 'L',
  A: 'L',
  d: 'R',
  D: 'R',
});

const DPAD_SPECS = Object.freeze([
  Object.freeze({ dir: 'U', id: 'lp-dpad-U', arrow: '↑', label: 'Up', area: 'up', badge: '↑ HINT' }),
  Object.freeze({ dir: 'L', id: 'lp-dpad-L', arrow: '←', label: 'Left', area: 'left', badge: '← HINT' }),
  Object.freeze({ dir: 'D', id: 'lp-dpad-D', arrow: '↓', label: 'Down', area: 'down', badge: '↓ HINT' }),
  Object.freeze({ dir: 'R', id: 'lp-dpad-R', arrow: '→', label: 'Right', area: 'right', badge: '→ HINT' }),
]);

function getUiState(container) {
  let state = UI_STATE_BY_CONTAINER.get(container);
  if (!state) {
    state = {
      isAnimating: false,
      lastPackId: null,
      lastDims: '',
      liveToggle: false,
      blockedTimer: null,
      revealTimer: null,
      revealFadeTimer: null,
      localWarning: '',
      suppressClickUntil: 0,
      keyHandler: null,
    };
    UI_STATE_BY_CONTAINER.set(container, state);
  }
  return state;
}

function clearRevealTimers(ui) {
  if (ui.revealTimer) {
    clearTimeout(ui.revealTimer);
    ui.revealTimer = null;
  }
  if (ui.revealFadeTimer) {
    clearTimeout(ui.revealFadeTimer);
    ui.revealFadeTimer = null;
  }
}

function showRevealOverlay(root, ui) {
  const revealBanner = root.querySelector('#lp-reveal-banner');
  if (!revealBanner) return;
  clearRevealTimers(ui);
  if (revealBanner.hidden) {
    revealBanner.dataset.visible = 'false';
    revealBanner.hidden = false;
    void revealBanner.offsetWidth;
  }
  revealBanner.dataset.visible = 'true';
  ui.revealTimer = setTimeout(() => {
    ui.revealTimer = null;
    if (!root.isConnected) return;
    revealBanner.dataset.visible = 'false';
    ui.revealFadeTimer = setTimeout(() => {
      ui.revealFadeTimer = null;
      if (!root.isConnected) return;
      revealBanner.hidden = true;
    }, 280);
  }, 2200);
}

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getLatestCtx(container, fallbackCtx) {
  return container.__lpCtx ?? fallbackCtx;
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
      const suffix = `-lp-i${++emblemInstanceCounter}`;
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

function createEmitterSvg(dir) {
  const rot = { U: -90, R: 0, D: 90, L: 180 }[dir] ?? 0;
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 36 36',
    class: 'lp-entity-svg lp-emitter-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  const g = svgEl('g', { transform: `translate(18 18) rotate(${rot})` });
  g.append(
    svgEl('rect', { x: '-11', y: '-9', width: '18', height: '18', rx: '4', fill: '#0e7490', stroke: '#67e8f9', 'stroke-width': '1.6' }),
    svgEl('rect', { x: '6', y: '-5', width: '6', height: '10', rx: '2', fill: '#22d3ee', stroke: '#cffafe', 'stroke-width': '1.1' }),
    svgEl('circle', { cx: '-2', cy: '0', r: '3.2', fill: '#a5f3fc' }),
  );
  svg.append(g);
  return svg;
}

function createWallSvg() {
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 36 36',
    class: 'lp-entity-svg lp-wall-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  svg.append(
    svgEl('rect', { x: '3', y: '3', width: '30', height: '30', rx: '5', fill: '#17253f', stroke: '#3b5984', 'stroke-width': '1.6' }),
    svgEl('path', { d: 'M9 12 H27 M9 24 H27 M18 7 V29', stroke: '#2c4770', 'stroke-width': '1.4', 'stroke-linecap': 'round' }),
  );
  return svg;
}

function createReceiverSvg() {
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 36 36',
    class: 'lp-entity-svg lp-receiver-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  svg.append(
    svgEl('polygon', {
      points: '20,5 11,19 17,19 15,31 25,16 19,16',
      fill: '#fbbf24',
      stroke: '#fef3c7',
      'stroke-width': '1.2',
      'stroke-linejoin': 'round',
    }),
  );
  return svg;
}

function createGateSvg() {
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 36 36',
    class: 'lp-entity-svg lp-gate-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  svg.append(
    svgEl('rect', { x: '5', y: '5', width: '26', height: '26', rx: '5', fill: 'none', stroke: 'currentColor', 'stroke-width': '2' }),
    svgEl('line', { x1: '12', y1: '6', x2: '12', y2: '30', stroke: 'currentColor', 'stroke-width': '2.4', class: 'lp-gate-bar' }),
    svgEl('line', { x1: '18', y1: '6', x2: '18', y2: '30', stroke: 'currentColor', 'stroke-width': '2.4', class: 'lp-gate-bar' }),
    svgEl('line', { x1: '24', y1: '6', x2: '24', y2: '30', stroke: 'currentColor', 'stroke-width': '2.4', class: 'lp-gate-bar' }),
  );
  return svg;
}

function createExitSvg() {
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 36 36',
    class: 'lp-entity-svg lp-exit-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  svg.append(
    svgEl('circle', { cx: '18', cy: '18', r: '12', fill: '#064e3b', stroke: '#34d399', 'stroke-width': '2' }),
    svgEl('circle', { cx: '18', cy: '18', r: '6.5', fill: '#10b981', 'fill-opacity': '0.45', stroke: '#a7f3d0', 'stroke-width': '1.4' }),
  );
  return svg;
}

function createMirrorSvg(kind) {
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 36 36',
    class: 'lp-mirror-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  const coords = kind === '\\'
    ? { x1: '6.5', y1: '6.5', x2: '29.5', y2: '29.5', bx1: '5', by1: '8', bx2: '28', by2: '31' }
    : { x1: '6.5', y1: '29.5', x2: '29.5', y2: '6.5', bx1: '8', by1: '31', bx2: '31', by2: '8' };
  svg.append(
    svgEl('rect', { x: '3', y: '3', width: '30', height: '30', rx: '6', fill: 'rgba(10, 25, 48, 0.94)', stroke: '#2b5d96', 'stroke-width': '1.6' }),
    svgEl('line', {
      x1: coords.bx1,
      y1: coords.by1,
      x2: coords.bx2,
      y2: coords.by2,
      stroke: '#030b17',
      'stroke-width': '3.2',
      'stroke-linecap': 'round',
      opacity: '0.85',
    }),
    svgEl('line', {
      x1: coords.x1,
      y1: coords.y1,
      x2: coords.x2,
      y2: coords.y2,
      stroke: '#38bdf8',
      'stroke-width': '6',
      'stroke-linecap': 'round',
      opacity: '0.62',
    }),
    svgEl('line', {
      x1: coords.x1,
      y1: coords.y1,
      x2: coords.x2,
      y2: coords.y2,
      stroke: '#ffffff',
      'stroke-width': '3.4',
      'stroke-linecap': 'round',
    }),
  );
  return svg;
}

function createDroneSvg() {
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 36 36',
    class: 'lp-drone-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  svg.append(
    svgEl('circle', { cx: '18', cy: '18', r: '12', fill: '#1d4ed8', stroke: '#bfdbfe', 'stroke-width': '1.8' }),
    svgEl('circle', { cx: '18', cy: '18', r: '6', fill: '#0ea5e9', stroke: '#e0f2fe', 'stroke-width': '1.3' }),
    svgEl('circle', { cx: '18', cy: '18', r: '2.5', fill: '#ffffff' }),
  );
  return svg;
}

function announceLive(root, ui, message) {
  const region = root.querySelector('#lp-aria-live');
  if (!region) return;
  ui.liveToggle = !ui.liveToggle;
  region.textContent = ui.liveToggle ? `${message}\u00A0` : message;
}

function buildChamberBoard(view) {
  const stage = document.createElement('div');
  stage.className = 'lp-chamber-stage';

  const boardWrap = document.createElement('div');
  boardWrap.className = 'lp-board-wrap';
  boardWrap.style.setProperty('--lp-rows', String(view.rows));
  boardWrap.style.setProperty('--lp-cols', String(view.cols));
  boardWrap.dataset.rows = String(view.rows);
  boardWrap.dataset.cols = String(view.cols);

  const grid = document.createElement('div');
  grid.className = 'lp-grid';
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', `${view.rows} by ${view.cols} laser chamber`);
  grid.style.setProperty('--lp-rows', String(view.rows));
  grid.style.setProperty('--lp-cols', String(view.cols));

  const wallSet = new Set(view.walls.map(([r, c]) => `${r},${c}`));
  const emitterMap = new Map(view.emitters.map((e) => [`${e.r},${e.c}`, e]));
  const receiverMap = new Map(view.receivers.map((p) => [`${p.r},${p.c}`, p]));
  const gateMap = new Map(view.gates.map((g) => [`${g.r},${g.c}`, g]));
  const exitKey = `${view.exit[0]},${view.exit[1]}`;

  for (let r = 1; r <= view.rows; r += 1) {
    for (let c = 1; c <= view.cols; c += 1) {
      const k = `${r},${c}`;
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.id = `lp-cell-${r}-${c}`;
      cell.className = 'lp-cell';
      cell.dataset.r = String(r);
      cell.dataset.c = String(c);
      cell.dataset.focusKey = cell.id;

      if (wallSet.has(k)) {
        cell.classList.add('lp-cell--wall');
        cell.dataset.cellKind = 'wall';
        cell.tabIndex = -1;
        cell.setAttribute('aria-label', `Row ${r}, Column ${c}, wall`);
        cell.append(createWallSvg());
      } else if (emitterMap.has(k)) {
        const em = emitterMap.get(k);
        cell.classList.add('lp-cell--emitter');
        cell.dataset.cellKind = 'emitter';
        cell.dataset.emitterId = em.id;
        cell.dataset.dir = em.dir;
        cell.tabIndex = -1;
        cell.setAttribute(
          'aria-label',
          `Row ${r}, Column ${c}, laser emitter pointing ${DIR_WORDS[em.dir] ?? em.dir}`,
        );
        cell.append(createEmitterSvg(em.dir));
      } else if (receiverMap.has(k)) {
        const rec = receiverMap.get(k);
        const tone = CHANNEL_TONES[rec.channel] ?? CHANNEL_TONES[1];
        cell.classList.add('lp-cell--receiver');
        cell.dataset.cellKind = 'receiver';
        cell.dataset.receiverId = rec.id;
        cell.dataset.channel = String(rec.channel);
        cell.style.setProperty('--lp-ch-bg', tone.bg);
        cell.style.setProperty('--lp-ch-border', tone.border);
        cell.style.setProperty('--lp-ch-ink', tone.ink);
        cell.style.setProperty('--lp-ch-badge-bg', tone.badgeBg);
        cell.style.setProperty('--lp-ch-badge-ink', tone.badgeInk);
        cell.append(createReceiverSvg());
        const tag = document.createElement('span');
        tag.className = 'lp-channel-tag';
        tag.textContent = String(rec.channel);
        cell.append(tag);
      } else if (gateMap.has(k)) {
        const gate = gateMap.get(k);
        const tone = CHANNEL_TONES[gate.channel] ?? CHANNEL_TONES[1];
        cell.classList.add('lp-cell--gate');
        cell.dataset.cellKind = 'gate';
        cell.dataset.gateId = gate.id;
        cell.dataset.channel = String(gate.channel);
        cell.style.setProperty('--lp-ch-bg', tone.bg);
        cell.style.setProperty('--lp-ch-border', tone.border);
        cell.style.setProperty('--lp-ch-ink', tone.ink);
        cell.style.setProperty('--lp-ch-badge-bg', tone.badgeBg);
        cell.style.setProperty('--lp-ch-badge-ink', tone.badgeInk);
        cell.append(createGateSvg());
        const tag = document.createElement('span');
        tag.className = 'lp-channel-tag';
        tag.textContent = String(gate.channel);
        cell.append(tag);
      } else if (k === exitKey) {
        cell.classList.add('lp-cell--exit');
        cell.dataset.cellKind = 'exit';
        cell.setAttribute('aria-label', `Row ${r} column ${c}, exit portal`);
        cell.append(createExitSvg());
        const tag = document.createElement('span');
        tag.className = 'lp-exit-tag';
        tag.textContent = 'EXIT';
        cell.append(tag);
      } else {
        cell.classList.add('lp-cell--open');
        cell.dataset.cellKind = 'open';
        cell.setAttribute('aria-label', `Row ${r} column ${c}, open floor`);
      }

      const hintBadge = document.createElement('span');
      hintBadge.className = 'lp-hint-badge lp-cell-hint-badge';
      hintBadge.textContent = 'HINT';
      hintBadge.hidden = true;
      cell.append(hintBadge);

      grid.append(cell);
    }
  }

  const opticsSvg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: `0 0 ${view.cols * 100} ${view.rows * 100}`,
    class: 'lp-optics-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  opticsSvg.append(
    svgEl('g', { class: 'lp-beam-layer' }),
    svgEl('g', { class: 'lp-spark-layer' }),
    svgEl('g', { class: 'lp-portal-layer' }),
  );

  const entitiesLayer = document.createElement('div');
  entitiesLayer.className = 'lp-entities-layer';
  entitiesLayer.setAttribute('aria-hidden', 'true');

  for (const mirror of view.mirrors) {
    const token = document.createElement('div');
    token.className = 'lp-mirror-token';
    token.dataset.mirrorId = mirror.id;
    token.dataset.kind = mirror.kind;
    token.append(createMirrorSvg(mirror.kind));
    entitiesLayer.append(token);
  }

  const droneToken = document.createElement('div');
  droneToken.className = 'lp-drone-token';
  droneToken.append(createDroneSvg());
  entitiesLayer.append(droneToken);

  const revealBanner = document.createElement('div');
  revealBanner.id = 'lp-reveal-banner';
  revealBanner.className = 'lp-reveal-banner';
  revealBanner.setAttribute('role', 'status');
  revealBanner.dataset.visible = 'false';
  revealBanner.hidden = true;
  revealBanner.textContent = 'PORTAL UNLOCKED \u2014 Exit reached!';

  boardWrap.append(grid, opticsSvg, entitiesLayer, revealBanner);
  stage.append(boardWrap);
  return stage;
}

function syncBoardState(root, view, ctx, { blocked = false, revealing = false } = {}) {
  const beamSet = new Set(view.beamCells);
  const receiverByPos = new Map(view.receivers.map((p) => [`${p.r},${p.c}`, p]));
  const gateByPos = new Map(view.gates.map((g) => [`${g.r},${g.c}`, g]));
  const mirrorByPos = new Map(view.mirrors.map((m) => [`${m.r},${m.c}`, m]));
  const [dr, dc] = view.drone;

  for (const cell of root.querySelectorAll('.lp-cell')) {
    const r = Number(cell.dataset.r);
    const c = Number(cell.dataset.c);
    const k = `${r},${c}`;
    const hasBeam = beamSet.has(k);
    const isDrone = r === dr && c === dc;
    const isAdj = Math.abs(r - dr) + Math.abs(c - dc) === 1;
    const mirror = mirrorByPos.get(k);

    cell.dataset.beam = String(hasBeam);
    cell.dataset.hasDrone = String(isDrone);
    cell.dataset.adjacent = String(isAdj);
    cell.dataset.hasMirror = String(Boolean(mirror));

    const kind = cell.dataset.cellKind;
    const droneSuffix = isDrone ? ' Drone here.' : '';

    if (receiverByPos.has(k)) {
      const rec = receiverByPos.get(k);
      cell.dataset.lit = String(rec.lit);
      cell.setAttribute(
        'aria-label',
        `Row ${r}, Column ${c}, power receiver ${rec.channel}, ${rec.lit ? 'powered' : 'unlit'}.${droneSuffix}`,
      );
    } else if (gateByPos.has(k)) {
      const gate = gateByPos.get(k);
      cell.dataset.open = String(gate.open);
      cell.setAttribute(
        'aria-label',
        `Row ${r}, Column ${c}, energy gate ${gate.channel}, ${gate.open ? 'open' : 'locked'}.${droneSuffix}`,
      );
    } else if (kind === 'exit') {
      cell.setAttribute(
        'aria-label',
        `Row ${r}, Column ${c}, exit portal.${droneSuffix || (isAdj ? ' Tap to step.' : '')}`,
      );
    } else if (mirror) {
      cell.setAttribute(
        'aria-label',
        `Row ${r}, Column ${c}, angled ${mirror.kind === '\\' ? 'forward' : 'back'} mirror${isAdj ? ', tap to push' : ''}.`,
      );
    } else if (kind === 'open') {
      cell.setAttribute(
        'aria-label',
        `Row ${r}, Column ${c}, ${hasBeam ? 'live laser beam' : 'open floor'}.${droneSuffix || (isAdj && !hasBeam ? ' Tap to step.' : '')}`,
      );
    }
    const lockedCell = Boolean(ctx?.complete || revealing);
    cell.tabIndex = !lockedCell && isAdj && kind !== 'wall' && kind !== 'emitter' ? 0 : -1;
  }

  for (const mirror of view.mirrors) {
    const token = root.querySelector(`.lp-mirror-token[data-mirror-id="${mirror.id}"]`);
    if (!token) continue;
    token.style.setProperty('--lp-r', String(mirror.r));
    token.style.setProperty('--lp-c', String(mirror.c));
    token.dataset.r = String(mirror.r);
    token.dataset.c = String(mirror.c);
    token.dataset.lit = String(mirror.lit);
  }

  const droneEl = root.querySelector('.lp-drone-token');
  if (droneEl) {
    droneEl.style.setProperty('--lp-r', String(dr));
    droneEl.style.setProperty('--lp-c', String(dc));
    droneEl.dataset.r = String(dr);
    droneEl.dataset.c = String(dc);
    droneEl.dataset.dir = view.lastDir ?? 'idle';
    droneEl.dataset.solved = String(Boolean(view.solved));
  }

  const beamLayer = root.querySelector('.lp-beam-layer');
  if (beamLayer) {
    beamLayer.innerHTML = '';
    for (const pathInfo of view.beamPaths) {
      const pts = pathInfo.points.map(([r, c]) => `${(c - 0.5) * 100},${(r - 0.5) * 100}`).join(' ');
      beamLayer.append(
        svgEl('polyline', { points: pts, class: 'lp-beam-glow' }),
        svgEl('polyline', { points: pts, class: 'lp-beam-core' }),
      );
    }
  }

  const sparkLayer = root.querySelector('.lp-spark-layer');
  if (sparkLayer) {
    sparkLayer.innerHTML = '';
    for (const [r, c] of view.reflectionPoints) {
      const cx = (c - 0.5) * 100;
      const cy = (r - 0.5) * 100;
      sparkLayer.append(
        svgEl('circle', { cx: String(cx), cy: String(cy), r: '14', class: 'lp-spark-ring' }),
        svgEl('circle', { cx: String(cx), cy: String(cy), r: '5.5', class: 'lp-spark-dot' }),
      );
    }
  }

  const portalLayer = root.querySelector('.lp-portal-layer');
  if (portalLayer) {
    portalLayer.innerHTML = '';
    if (revealing) {
      const ex = (view.exit[1] - 0.5) * 100;
      const ey = (view.exit[0] - 0.5) * 100;
      portalLayer.append(
        svgEl('circle', { cx: String(ex), cy: String(ey), r: '44', class: 'lp-portal-ring' }),
        svgEl('circle', { cx: String(ex), cy: String(ey), r: '24', class: 'lp-portal-core' }),
      );
    }
  }

  root.dataset.blocked = String(Boolean(blocked));
  const locked = Boolean(ctx?.complete || revealing);
  for (const cell of root.querySelectorAll('.lp-cell')) {
    cell.disabled = locked;
  }
}

function applySummaryAndControls(root, view, ui, ctx, { revealing = false, blockedReason = '' } = {}) {
  const movesEl = root.querySelector('#lp-moves-summary');
  if (movesEl) {
    movesEl.textContent = `Moves: ${view.moves} · Par: ${view.par}`;
    movesEl.dataset.overPar = String(view.moves > view.par);
  }

  const pushesEl = root.querySelector('#lp-pushes-summary');
  if (pushesEl) {
    pushesEl.textContent = `Pushes: ${view.pushes}`;
  }

  const gatesEl = root.querySelector('#lp-gates-summary');
  if (gatesEl) {
    gatesEl.textContent = `Gates: ${view.openGates}/${view.totalGates}`;
    gatesEl.dataset.allOpen = String(view.totalGates > 0 && view.openGates === view.totalGates);
  }

  const statusLine = root.querySelector('#lp-status-line');
  if (statusLine) {
    if (revealing || view.solved) {
      statusLine.dataset.tone = 'solved';
      statusLine.textContent = view.statusMessage;
    } else if (blockedReason) {
      statusLine.dataset.tone = 'blocked';
      statusLine.textContent = blockedReason;
    } else {
      statusLine.dataset.tone = 'idle';
      statusLine.textContent = view.statusMessage;
    }
  }

  const revealBanner = root.querySelector('#lp-reveal-banner');
  if (revealBanner) {
    if (revealing) {
      showRevealOverlay(root, ui);
    } else if (!view.solved) {
      clearRevealTimers(ui);
      revealBanner.dataset.visible = 'false';
      revealBanner.hidden = true;
    }
  }

  const locked = Boolean(ctx?.complete || ui.isAnimating || revealing);
  for (const btn of root.querySelectorAll('.lp-dpad-btn')) {
    btn.disabled = locked;
    btn.setAttribute('aria-disabled', String(locked));
  }
}

function applyActiveHint(root, ctx) {
  const inlineHint = root.querySelector('#lp-inline-hint');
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

  for (const el of root.querySelectorAll('.lp-dpad-btn, .lp-cell')) {
    const isTarget = targetIds.has(el.id);
    el.dataset.hintTarget = String(isTarget);
    const badge = el.querySelector('.lp-hint-badge');
    if (badge) {
      badge.hidden = !isTarget;
      if (isTarget && activeHint?.target?.badge) {
        badge.textContent = activeHint.target.badge;
      }
    }
  }
}

function wireEvents(container, root, ui, initialCtx) {
  container.__lpCtx = initialCtx;

  root.addEventListener('click', (event) => {
    const curUi = getUiState(container);
    const ctx = getLatestCtx(container, initialCtx);
    if (curUi.isAnimating || ctx.complete) return;

    const dpadBtn = event.target.closest('.lp-dpad-btn');
    if (dpadBtn?.dataset?.dir) {
      ctx.dispatch({ type: 'STEP', dir: dpadBtn.dataset.dir });
      return;
    }

    if (Date.now() < curUi.suppressClickUntil && event.target.closest('.lp-board-wrap')) {
      return;
    }

    const cellBtn = event.target.closest('.lp-cell');
    if (cellBtn && cellBtn.dataset.r && cellBtn.dataset.c) {
      const droneEl = root.querySelector('.lp-drone-token');
      const dr = Number(droneEl?.dataset?.r ?? 0);
      const dc = Number(droneEl?.dataset?.c ?? 0);
      const tr = Number(cellBtn.dataset.r);
      const tc = Number(cellBtn.dataset.c);
      const diffR = tr - dr;
      const diffC = tc - dc;
      if (Math.abs(diffR) + Math.abs(diffC) === 1) {
        let dir = null;
        if (diffR === -1) dir = 'U';
        else if (diffR === 1) dir = 'D';
        else if (diffC === -1) dir = 'L';
        else if (diffC === 1) dir = 'R';
        if (dir) {
          ctx.dispatch({ type: 'STEP', dir });
        }
      } else {
        const msg = diffR === 0 && diffC === 0
          ? 'Drone is here — tap an adjacent square, D-pad, or arrow keys.'
          : 'Tap a square next to the drone, or use the D-pad / arrow keys.';
        const statusLine = root.querySelector('#lp-status-line');
        if (statusLine) {
          statusLine.dataset.tone = 'info';
          statusLine.textContent = msg;
        }
        announceLive(root, curUi, msg);
      }
    }
  });

  const boardWrap = root.querySelector('.lp-board-wrap');
  if (boardWrap) {
    let pointerStart = null;
    boardWrap.addEventListener('pointerdown', (event) => {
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
            ? 'R'
            : 'L'
          : dy > 0
            ? 'D'
            : 'U';
      curUi.suppressClickUntil = Date.now() + 250;
      ctx.dispatch({ type: 'STEP', dir });
    };

    boardWrap.addEventListener('pointerup', handlePointerEnd);
    boardWrap.addEventListener('pointercancel', () => {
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
      ctx.dispatch({ type: 'STEP', dir });
    };

    ui.keyHandler = onKeyDown;
    document.addEventListener('keydown', onKeyDown);
  }
}

function buildSkeleton(container, view, ctx) {
  container.innerHTML = '';
  const ui = getUiState(container);
  if (ui.blockedTimer) {
    clearTimeout(ui.blockedTimer);
    ui.blockedTimer = null;
  }
  clearRevealTimers(ui);
  ui.isAnimating = false;
  ui.lastPackId = view.packId;
  ui.lastDims = `${view.rows}x${view.cols}`;
  ui.localWarning = '';
  ui.suppressClickUntil = 0;

  const root = document.createElement('div');
  root.className = 'lp-root';
  root.dataset.lpRevealing = 'false';
  root.dataset.solved = String(Boolean(view.solved));
  root.dataset.blocked = 'false';

  const liveRegion = document.createElement('div');
  liveRegion.id = 'lp-aria-live';
  liveRegion.className = 'lp-sr-only';
  liveRegion.setAttribute('aria-live', 'polite');
  liveRegion.setAttribute('aria-atomic', 'true');

  const topBar = document.createElement('div');
  topBar.className = 'lp-top-bar';

  const brandCluster = document.createElement('div');
  brandCluster.className = 'lp-brand-cluster';

  const emblem = createEmblemSpan(iconSvg, 'lp-header-emblem');
  const meters = document.createElement('div');
  meters.className = 'lp-meters';

  const movesSummary = document.createElement('span');
  movesSummary.id = 'lp-moves-summary';
  movesSummary.className = 'lp-meter-moves';

  const pushesSummary = document.createElement('span');
  pushesSummary.id = 'lp-pushes-summary';
  pushesSummary.className = 'lp-meter-pushes';

  const gatesSummary = document.createElement('span');
  gatesSummary.id = 'lp-gates-summary';
  gatesSummary.className = 'lp-meter-gates';

  meters.append(movesSummary, pushesSummary, gatesSummary);
  brandCluster.append(emblem, meters);

  const statusLine = document.createElement('p');
  statusLine.id = 'lp-status-line';
  statusLine.className = 'lp-status-line';
  statusLine.setAttribute('role', 'status');
  statusLine.setAttribute('aria-live', 'polite');

  topBar.append(brandCluster, statusLine);

  const inlineHint = document.createElement('p');
  inlineHint.id = 'lp-inline-hint';
  inlineHint.className = 'lp-inline-hint';
  inlineHint.setAttribute('role', 'status');
  inlineHint.setAttribute('aria-live', 'polite');
  inlineHint.hidden = true;

  const chamberStage = buildChamberBoard(view);

  const controlsBar = document.createElement('div');
  controlsBar.className = 'lp-controls-bar';

  const dpad = document.createElement('div');
  dpad.className = 'lp-dpad';
  dpad.setAttribute('role', 'group');
  dpad.setAttribute('aria-label', 'Drone step controls');

  for (const spec of DPAD_SPECS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = spec.id;
    btn.className = `lp-dpad-btn lp-dpad-btn--${spec.area}`;
    btn.dataset.dir = spec.dir;
    btn.dataset.focusKey = spec.id;
    btn.setAttribute('aria-label', `Step ${spec.label}`);

    const arrowSpan = document.createElement('span');
    arrowSpan.className = 'lp-dpad-arrow';
    arrowSpan.setAttribute('aria-hidden', 'true');
    arrowSpan.textContent = spec.arrow;

    const hintBadge = document.createElement('span');
    hintBadge.className = 'lp-hint-badge';
    hintBadge.textContent = spec.badge;
    hintBadge.hidden = true;

    btn.append(arrowSpan, hintBadge);
    dpad.append(btn);
  }

  controlsBar.append(dpad);

  root.append(liveRegion, topBar, inlineHint, chamberStage, controlsBar);
  container.append(root);

  wireEvents(container, root, ui, ctx);
}

async function runPortalVictoryReveal(root, view, ui, ctx, reducedMotion) {
  ui.isAnimating = true;
  root.dataset.lpRevealing = 'true';
  syncBoardState(root, view, ctx, { revealing: true });
  applySummaryAndControls(root, view, ui, ctx, { revealing: true });
  announceLive(root, ui, `Exit portal unlocked and reached at Row ${view.drone[0]}, Column ${view.drone[1]}!`);

  const durationMs = reducedMotion ? 260 : 650;
  await waitMs(durationMs);

  if (!root.isConnected) {
    ui.isAnimating = false;
    return;
  }

  ui.isAnimating = false;
  root.dataset.lpRevealing = 'false';
  root.dataset.solved = 'true';
  syncBoardState(root, view, ctx, { revealing: false });
  applySummaryAndControls(root, view, ui, ctx, { revealing: false });
}

export async function renderPlayfield(container, view, ctx) {
  buildSkeleton(container, view, ctx);
  const ui = getUiState(container);
  const root = container.querySelector('.lp-root');
  syncBoardState(root, view, ctx);
  applySummaryAndControls(root, view, ui, ctx);
  applyActiveHint(root, ctx);
}

export async function updatePlayfield(container, view, ctx) {
  container.__lpCtx = ctx;
  const ui = getUiState(container);
  let root = container.querySelector('.lp-root');
  const dimsKey = `${view.rows}x${view.cols}`;

  if (!root || ui.lastPackId !== view.packId || ui.lastDims !== dimsKey) {
    buildSkeleton(container, view, ctx);
    root = container.querySelector('.lp-root');
  }

  const effects = Array.isArray(ctx?.effects) ? ctx.effects : [];
  const reducedMotion = Boolean(ctx?.reducedMotion);

  applyActiveHint(root, ctx);

  if (effects.includes('solved') && view.solved) {
    await runPortalVictoryReveal(root, view, ui, ctx, reducedMotion);
    return;
  }

  const isBlocked = effects.some((e) => e.startsWith('blocked-'));
  let blockedReason = '';
  if (effects.includes('blocked-beam')) {
    blockedReason = 'Active laser beam blocks that move — push a mirror to redirect it.';
  } else if (effects.includes('blocked-gate')) {
    blockedReason = 'Energy gate is locked. Aim a beam onto its matching power pad.';
  } else if (effects.includes('blocked-mirror')) {
    blockedReason = 'Cannot push that mirror into a wall, gate, pad, or exit.';
  } else if (effects.includes('blocked-wall')) {
    blockedReason = 'Chamber wall blocks that path.';
  }

  if (ui.blockedTimer) {
    clearTimeout(ui.blockedTimer);
    ui.blockedTimer = null;
  }

  root.dataset.lpRevealing = 'false';
  root.dataset.solved = String(Boolean(view.solved));
  syncBoardState(root, view, ctx, { blocked: isBlocked });
  applySummaryAndControls(root, view, ui, ctx, { blockedReason });

  if (isBlocked) {
    announceLive(root, ui, blockedReason);
    if (!reducedMotion) {
      ui.blockedTimer = setTimeout(() => {
        root.dataset.blocked = 'false';
        ui.blockedTimer = null;
      }, 320);
    }
  } else if (effects.includes('step')) {
    announceLive(
      root,
      ui,
      `${view.statusMessage} Drone at Row ${view.drone[0]}, Column ${view.drone[1]}. Moves: ${view.moves} of par ${view.par}.`,
    );
  }
}
