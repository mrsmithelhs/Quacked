import { setDailyStatus } from '../../core/view-kit.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';
const UI_STATE = new WeakMap();

const DIR_BUTTONS = Object.freeze([
  Object.freeze({ dir: 'N', id: 'ics-tilt-N', label: 'Tilt North (Up)', arrow: '↑', key: 'W' }),
  Object.freeze({ dir: 'W', id: 'ics-tilt-W', label: 'Tilt West (Left)', arrow: '←', key: 'A' }),
  Object.freeze({ dir: 'S', id: 'ics-tilt-S', label: 'Tilt South (Down)', arrow: '↓', key: 'S' }),
  Object.freeze({ dir: 'E', id: 'ics-tilt-E', label: 'Tilt East (Right)', arrow: '→', key: 'D' }),
]);

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function getUiState(container) {
  let state = UI_STATE.get(container);
  if (!state) {
    state = {
      lastPackId: null,
      lastTilts: -1,
      lastPegCount: 0,
      ctx: null,
      view: null,
      keyHandler: null,
      liveToggle: false,
      fxTimer: null,
    };
    UI_STATE.set(container, state);
  }
  return state;
}

function createStarCoasterSvg() {
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 40 40',
    class: 'ic-star-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  svg.append(
    svgEl('circle', { cx: '20', cy: '20', r: '16', class: 'ic-star-halo' }),
    svgEl('polygon', {
      points: '20,4 23.6,12.2 32.4,9.6 28.4,17.8 36,22 27.6,25 30.2,33.6 22,29.4 17.8,36.8 15,28.4 6.6,30.6 11,22.8 4,18 12.6,15.6 10.6,7.2 18.2,11.6',
      class: 'ic-star-poly',
      'stroke-linejoin': 'round',
    }),
    svgEl('circle', { cx: '20', cy: '20', r: '4.2', class: 'ic-star-core' }),
  );
  return svg;
}

function createServingMatSvg() {
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 44 44',
    class: 'ic-goal-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  svg.append(
    svgEl('circle', { cx: '22', cy: '22', r: '18', class: 'ic-goal-outer' }),
    svgEl('circle', { cx: '22', cy: '22', r: '13.5', class: 'ic-goal-ring', 'stroke-dasharray': '4 2.5' }),
  );
  const txt = svgEl('text', {
    x: '22',
    y: '24.5',
    'text-anchor': 'middle',
    class: 'ic-goal-label',
  });
  txt.textContent = 'MAT';
  svg.append(txt);
  return svg;
}

function createPegPawnSvg() {
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 40 40',
    class: 'ic-peg-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  svg.append(
    svgEl('ellipse', { cx: '20', cy: '31', rx: '12', ry: '4.5', fill: 'rgba(15, 23, 42, 0.25)' }),
    svgEl('path', {
      d: 'M11 30 C11 22 15 19 20 19 C25 19 29 22 29 30 Z',
      fill: '#dc2626',
      stroke: '#7f1d1d',
      'stroke-width': '2',
      'stroke-linejoin': 'round',
    }),
    svgEl('circle', { cx: '20', cy: '14', r: '8.5', fill: '#ef4444', stroke: '#7f1d1d', 'stroke-width': '2' }),
    svgEl('ellipse', { cx: '17', cy: '11', rx: '3.2', ry: '2', transform: 'rotate(-24 17 11)', fill: '#fecaca', opacity: '0.85' }),
  );
  return svg;
}

function createMugSvg() {
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 48 48',
    class: 'ic-mug-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  svg.append(
    svgEl('ellipse', { cx: '23', cy: '39', rx: '14', ry: '4.5', fill: 'rgba(15, 23, 42, 0.28)' }),
    svgEl('path', {
      d: 'M34 20 C42 20 42 32 34 32',
      fill: 'none',
      stroke: '#1e3a5f',
      'stroke-width': '4.2',
      'stroke-linecap': 'round',
    }),
    svgEl('rect', {
      x: '11',
      y: '15',
      width: '23',
      height: '23',
      rx: '5.5',
      fill: '#1e3a5f',
      stroke: '#0f172a',
      'stroke-width': '2.2',
    }),
    svgEl('ellipse', { cx: '22.5', cy: '16.5', rx: '9.5', ry: '3.4', fill: '#d6a16b', stroke: '#78350f', 'stroke-width': '1.4' }),
    svgEl('ellipse', { cx: '21', cy: '16', rx: '4.5', ry: '1.3', fill: '#fef3c7', opacity: '0.8' }),
    svgEl('path', { d: 'M17 11 Q19 7 16.5 4', fill: 'none', stroke: '#ffffff', 'stroke-width': '2', 'stroke-linecap': 'round', class: 'ic-steam-1' }),
    svgEl('path', { d: 'M25 11 Q27.5 7 25 4', fill: 'none', stroke: '#ffffff', 'stroke-width': '2', 'stroke-linecap': 'round', class: 'ic-steam-2' }),
  );
  return svg;
}

function announceLive(root, ui, text) {
  const region = root.querySelector('#ic-aria-live');
  if (!region) return;
  ui.liveToggle = !ui.liveToggle;
  region.textContent = ui.liveToggle ? `${text}\u00a0` : text;
}

function buildSkeleton(container, view, ui) {
  container.innerHTML = '';

  const root = document.createElement('div');
  root.className = 'ic-root';
  root.dataset.solved = String(Boolean(view.solved));
  root.dataset.phase = view.phase;

  // Top compact HUD
  const hud = document.createElement('div');
  hud.className = 'ic-hud';

  const stats = document.createElement('div');
  stats.className = 'ic-stats';

  const phasePill = document.createElement('span');
  phasePill.id = 'ic-phase-pill';
  phasePill.className = 'ic-pill ic-pill--phase';

  const pegsPill = document.createElement('span');
  pegsPill.id = 'ic-pegs-pill';
  pegsPill.className = 'ic-pill ic-pill--pegs';

  const starsPill = document.createElement('span');
  starsPill.id = 'ic-stars-pill';
  starsPill.className = 'ic-pill ic-pill--stars';

  const tiltsPill = document.createElement('span');
  tiltsPill.id = 'ic-tilts-pill';
  tiltsPill.className = 'ic-pill ic-pill--tilts';

  stats.append(phasePill, pegsPill, starsPill, tiltsPill);

  const statusLine = document.createElement('p');
  statusLine.id = 'ic-status';
  statusLine.className = 'ic-status';
  statusLine.dataset.dailyStatus = 'true';

  hud.append(stats, statusLine);

  const hintBox = document.createElement('div');
  hintBox.id = 'ic-hint-box';
  hintBox.className = 'ic-hint-box';
  hintBox.setAttribute('role', 'status');
  hintBox.setAttribute('aria-live', 'polite');
  hintBox.hidden = true;

  // Workspace: Ice Rink + D-Pad Control Column
  const layout = document.createElement('div');
  layout.className = 'ic-layout';

  const trayFrame = document.createElement('div');
  trayFrame.className = 'ic-tray-frame';

  const rink = document.createElement('div');
  rink.className = 'ic-rink';
  rink.style.setProperty('--ic-cols', String(view.cols));
  rink.style.setProperty('--ic-rows', String(view.rows));
  rink.setAttribute('role', 'group');
  rink.setAttribute('aria-label', `${view.rows} by ${view.cols} Ice Cafe Slide board`);

  const obsSet = new Set(view.obstacles.map((o) => `${o.r},${o.c}`));
  const starMap = new Map(view.stars.map((s, idx) => [`${s.r},${s.c}`, idx]));

  for (let r = 0; r < view.rows; r += 1) {
    for (let c = 0; c < view.cols; c += 1) {
      const key = `${r},${c}`;
      const isObs = obsSet.has(key);
      const isStart = r === view.start.r && c === view.start.c;
      const isGoal = r === view.goal.r && c === view.goal.c;
      const starIdx = starMap.has(key) ? starMap.get(key) : -1;
      const canHoldPeg = !isObs && !isStart && !isGoal && starIdx < 0;

      const cell = document.createElement('button');
      cell.type = 'button';
      cell.id = `ic-cell-${r}-${c}`;
      cell.className = 'ic-cell';
      cell.dataset.r = String(r);
      cell.dataset.c = String(c);
      cell.dataset.focusKey = `ic-cell-${r}-${c}`;
      cell.dataset.kind = isObs
        ? 'obstacle'
        : isGoal
          ? 'goal'
          : starIdx >= 0
            ? 'star'
            : isStart
              ? 'start'
              : 'ice';

      if (isObs) {
        cell.disabled = true;
        const block = document.createElement('span');
        block.className = 'ic-obstacle-block';
        block.setAttribute('aria-hidden', 'true');
        cell.append(block);
        cell.setAttribute('aria-label', `Row ${r + 1} column ${c + 1}, walnut espresso counter`);
      } else if (isGoal) {
        const mat = document.createElement('span');
        mat.className = 'ic-goal-mat';
        mat.append(createServingMatSvg());
        cell.append(mat);
        cell.setAttribute('aria-label', `Row ${r + 1} column ${c + 1}, serving mat goal`);
      } else if (starIdx >= 0) {
        const coaster = document.createElement('span');
        coaster.className = 'ic-star-coaster';
        coaster.dataset.starIdx = String(starIdx);
        coaster.append(createStarCoasterSvg());
        cell.append(coaster);
      } else if (isStart) {
        const startMark = document.createElement('span');
        startMark.className = 'ic-start-mark';
        startMark.textContent = 'START';
        cell.append(startMark);
        cell.setAttribute('aria-label', `Row ${r + 1} column ${c + 1}, mug start tile`);
      } else if (canHoldPeg) {
        const pegSlot = document.createElement('span');
        pegSlot.className = 'ic-peg-slot';
        cell.append(pegSlot);
      }

      if (canHoldPeg) {
        cell.addEventListener('click', () => {
          const liveView = ui.view;
          if (!liveView || liveView.solved) return;
          if (!liveView.canEditPegs) {
            setDailyStatus(statusLine, 'Pegs lock once sliding starts — press Undo or Reset to reposition them.');
            return;
          }
          ui.ctx?.dispatch?.({ type: 'PLACE_PEG', r, c });
        });
      } else {
        cell.tabIndex = -1;
        cell.addEventListener('click', () => {
          if (!ui.view || ui.view.solved) return;
          const msg = kind === 'star'
            ? 'Star coaster — glide and come to a full stop here to light it (pegs go on open ice tiles).'
            : kind === 'goal'
              ? 'Serving mat — dock here after lighting every star coaster.'
              : kind === 'start'
                ? 'Start tile — tilt N/S/E/W once your coral stopper pegs are set.'
                : 'Walnut espresso counter — fixed barrier that stops the sliding mug.';
          setDailyStatus(statusLine, msg);
        });
      }

      rink.append(cell);
    }
  }

  // Twin-groove ice-skate trail SVG overlay
  const trailSvg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: `0 0 ${view.cols * 100} ${view.rows * 100}`,
    preserveAspectRatio: 'none',
    class: 'ic-trail-svg',
    'aria-hidden': 'true',
  });
  const trailOuter = svgEl('line', { class: 'ic-trail-outer', x1: '0', y1: '0', x2: '0', y2: '0' });
  const trailInner = svgEl('line', { class: 'ic-trail-inner', x1: '0', y1: '0', x2: '0', y2: '0' });
  trailSvg.append(trailOuter, trailInner);

  // Sliding Mug overlay token
  const mugLayer = document.createElement('div');
  mugLayer.className = 'ic-mug-layer';
  mugLayer.setAttribute('aria-hidden', 'true');
  const mugToken = document.createElement('div');
  mugToken.className = 'ic-mug-token';
  mugToken.append(createMugSvg());
  mugLayer.append(mugToken);

  rink.append(trailSvg, mugLayer);
  trayFrame.append(rink);

  // Controls Column (D-Pad + Legend)
  const sidePanel = document.createElement('div');
  sidePanel.className = 'ic-controls-panel';

  const dpad = document.createElement('div');
  dpad.className = 'ic-dpad';
  dpad.setAttribute('role', 'group');
  dpad.setAttribute('aria-label', 'Tilt board direction');

  for (const b of DIR_BUTTONS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = b.id;
    btn.className = `ic-tilt-btn ic-tilt-btn--${b.dir}`;
    btn.dataset.dir = b.dir;
    btn.dataset.focusKey = b.id;
    btn.setAttribute('aria-label', b.label);

    const arrow = document.createElement('span');
    arrow.className = 'ic-tilt-arrow';
    arrow.textContent = b.arrow;

    const tag = document.createElement('span');
    tag.className = 'ic-tilt-label';
    tag.textContent = b.dir;

    btn.append(arrow, tag);
    btn.addEventListener('click', () => {
      if (!ui.view || ui.view.solved) return;
      ui.ctx?.dispatch?.({ type: 'TILT', dir: b.dir });
    });
    dpad.append(btn);
  }

  const legend = document.createElement('div');
  legend.className = 'ic-legend';
  legend.innerHTML = '';

  const legItems = [
    ['Coral Peg', 'Tap open ice before sliding to drop stoppers'],
    ['Brown Counter', 'Fixed wood barrier that stops the mug'],
    ['Star Coaster', 'Come to a full stop on a star to light it'],
    ['Serving Mat', 'Dock here after all stars are lit'],
  ];
  for (const [term, desc] of legItems) {
    const row = document.createElement('p');
    row.className = 'ic-legend-row';
    const strong = document.createElement('strong');
    strong.textContent = `${term}: `;
    row.append(strong, document.createTextNode(desc));
    legend.append(row);
  }

  const keyHint = document.createElement('p');
  keyHint.className = 'ic-key-hint';
  keyHint.textContent = 'Arrow keys or WASD tilt the tray.';

  sidePanel.append(dpad, keyHint, hintBox, legend);
  layout.append(trayFrame, sidePanel);

  const liveRegion = document.createElement('div');
  liveRegion.id = 'ic-aria-live';
  liveRegion.className = 'ic-sr-only';
  liveRegion.setAttribute('aria-live', 'polite');

  root.append(hud, layout, liveRegion);
  container.append(root);

  if (ui.keyHandler) {
    document.removeEventListener('keydown', ui.keyHandler);
  }
  ui.keyHandler = (event) => {
    if (!root.isConnected || !ui.view || ui.view.solved) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const tag = event.target?.tagName?.toLowerCase?.();
    if (tag === 'input' || tag === 'textarea' || event.target?.isContentEditable) return;
    if (document.querySelector('dialog[open]') || !document.getElementById('daily-opener-modal')?.hidden) return;
    const keyMap = {
      ArrowUp: 'N', w: 'N', W: 'N',
      ArrowDown: 'S', s: 'S', S: 'S',
      ArrowLeft: 'W', a: 'W', A: 'W',
      ArrowRight: 'E', d: 'E', D: 'E',
    };
    const dir = keyMap[event.key];
    if (dir) {
      event.preventDefault();
      ui.ctx?.dispatch?.({ type: 'TILT', dir });
    }
  };
  document.addEventListener('keydown', ui.keyHandler);
}

function syncDom(container, view, ctx, ui) {
  const root = container.querySelector('.ic-root');
  if (!root) return;

  root.dataset.solved = String(Boolean(view.solved));
  root.dataset.phase = view.phase;
  root.dataset.canEditPegs = String(Boolean(view.canEditPegs));

  const tiltMoved = ui.lastTilts >= 0 && view.tiltCount > ui.lastTilts;
  ui.lastTilts = view.tiltCount;

  // HUD
  const phasePill = root.querySelector('#ic-phase-pill');
  const pegsPill = root.querySelector('#ic-pegs-pill');
  const starsPill = root.querySelector('#ic-stars-pill');
  const tiltsPill = root.querySelector('#ic-tilts-pill');
  const statusLine = root.querySelector('#ic-status');

  const collectedCount = view.stars.filter((s) => s.collected).length;
  if (phasePill) {
    phasePill.textContent = view.solved ? 'Served!' : view.canEditPegs ? 'Setup Pegs' : 'Sliding';
    phasePill.dataset.phase = view.solved ? 'solved' : view.phase;
  }
  if (pegsPill) {
    pegsPill.textContent = `Pegs: ${view.pegs.length}/${view.pegLimit}`;
  }
  if (starsPill) {
    starsPill.textContent = `Stars: ${collectedCount}/${view.stars.length}`;
    starsPill.dataset.allLit = String(collectedCount === view.stars.length);
  }
  if (tiltsPill) {
    tiltsPill.textContent = `Tilts: ${view.tiltCount} · Par ${view.par}`;
    tiltsPill.dataset.overPar = String(view.tiltCount > view.par);
  }
  if (statusLine && view.statusMessage) {
    setDailyStatus(statusLine, view.statusMessage);
  }

  // Inline Hint
  const activeHint = !ctx?.complete ? ctx?.activeHint : null;
  const hintBox = root.querySelector('#ic-hint-box');
  if (hintBox) {
    const hintText = activeHint?.text ? String(activeHint.text).trim() : '';
    if (hintText) {
      hintBox.hidden = false;
      hintBox.textContent = hintText;
    } else {
      hintBox.hidden = true;
      hintBox.textContent = '';
    }
  }

  const hintIds = new Set(Array.isArray(activeHint?.target?.targetIds) ? activeHint.target.targetIds : []);
  const hintCell = activeHint?.target?.cell ?? null;
  const pegSet = new Set(view.pegs.map((p) => `${p.r},${p.c}`));
  const starByKey = new Map(view.stars.map((s) => [`${s.r},${s.c}`, s]));
  const allStarsLit = collectedCount === view.stars.length;

  // Update cells (pegs, stars, serving mat readiness, hint targets)
  for (const cell of root.querySelectorAll('.ic-cell')) {
    const r = Number(cell.dataset.r);
    const c = Number(cell.dataset.c);
    const key = `${r},${c}`;
    const kind = cell.dataset.kind;
    const isCellHint = Boolean(activeHint) && (
      (hintCell && hintCell.r === r && hintCell.c === c) ||
      hintIds.has(cell.id) ||
      hintIds.has(`ics-cell-${r}-${c}`)
    );
    cell.dataset.hintTarget = String(isCellHint);

    if (kind === 'ice') {
      const hasPeg = pegSet.has(key);
      const prevHasPeg = cell.dataset.hasPeg === 'true';
      cell.dataset.hasPeg = String(hasPeg);
      cell.dataset.editable = String(Boolean(view.canEditPegs));
      cell.tabIndex = view.canEditPegs ? 0 : -1;
      const slot = cell.querySelector('.ic-peg-slot');
      if (slot && hasPeg !== prevHasPeg) {
        slot.innerHTML = '';
        if (hasPeg) {
          const pawn = document.createElement('span');
          pawn.className = 'ic-peg-pawn ic-peg-drop';
          pawn.append(createPegPawnSvg());
          slot.append(pawn);
        }
      }
      cell.setAttribute(
        'aria-label',
        hasPeg
          ? `Row ${r + 1} column ${c + 1}, coral bumper peg${view.canEditPegs ? ' (activate to remove)' : ' (locked)'}`
          : `Row ${r + 1} column ${c + 1}, open ice${view.canEditPegs ? ' (activate to place peg)' : ''}`,
      );
    } else if (kind === 'star') {
      const st = starByKey.get(key);
      const lit = Boolean(st?.collected);
      cell.dataset.collected = String(lit);
      cell.setAttribute(
        'aria-label',
        `Row ${r + 1} column ${c + 1}, star coaster (${lit ? 'lit' : 'unlit — stop here to light'})`,
      );
    } else if (kind === 'goal') {
      cell.dataset.ready = String(allStarsLit);
    }
  }

  // Position sliding cocoa mug smoothly using exact percentage coords
  const mugLayer = root.querySelector('.ic-mug-layer');
  if (mugLayer) {
    mugLayer.style.width = `${100 / view.cols}%`;
    mugLayer.style.height = `${100 / view.rows}%`;
    mugLayer.style.transform = `translate(${view.mug.c * 100}%, ${view.mug.r * 100}%)`;
  }

  // Update tilt buttons & hint highlights
  for (const b of DIR_BUTTONS) {
    const btn = root.querySelector(`#${b.id}`);
    if (!btn) continue;
    btn.disabled = Boolean(view.solved);
    btn.dataset.hintTarget = String(Boolean(activeHint) && hintIds.has(b.id));
  }

  // Skate trail & bumper recoil FX on accepted TILT
  const trailOuter = root.querySelector('.ic-trail-outer');
  const trailInner = root.querySelector('.ic-trail-inner');
  if (tiltMoved && view.lastMove && trailOuter && trailInner) {
    const [fr, fc] = view.lastMove.from;
    const [tr, tc] = view.lastMove.to;
    const x1 = fc * 100 + 50;
    const y1 = fr * 100 + 50;
    const x2 = tc * 100 + 50;
    const y2 = tr * 100 + 50;

    for (const ln of [trailOuter, trailInner]) {
      ln.setAttribute('x1', String(x1));
      ln.setAttribute('y1', String(y1));
      ln.setAttribute('x2', String(x2));
      ln.setAttribute('y2', String(y2));
    }

    const trailSvg = root.querySelector('.ic-trail-svg');
    if (trailSvg && !ctx?.reducedMotion) {
      trailSvg.classList.remove('ic-trail-active');
      void trailSvg.getBoundingClientRect();
      trailSvg.classList.add('ic-trail-active');
    }

    // Trigger rubber bumper recoil if mug struck a coral peg!
    if (view.lastMove.stopperKind === 'peg' && Array.isArray(view.lastMove.stopperCell) && !ctx?.reducedMotion) {
      const [sr, sc] = view.lastMove.stopperCell;
      const bumpedPawn = root.querySelector(`#ic-cell-${sr}-${sc} .ic-peg-pawn`);
      if (bumpedPawn) {
        bumpedPawn.classList.remove('ic-bump-N', 'ic-bump-S', 'ic-bump-E', 'ic-bump-W');
        void bumpedPawn.getBoundingClientRect();
        bumpedPawn.classList.add(`ic-bump-${view.lastMove.dir}`);
      }
    }

    // Brief frost brush glint if mug skated past a star without stopping
    if (view.lastMove.passedStar && !ctx?.reducedMotion) {
      for (const coaster of root.querySelectorAll('.ic-cell[data-kind="star"][data-collected="false"] .ic-star-coaster')) {
        coaster.classList.remove('ic-star-brushed');
        void coaster.getBoundingClientRect();
        coaster.classList.add('ic-star-brushed');
      }
    }

    if (ui.fxTimer) clearTimeout(ui.fxTimer);
    ui.fxTimer = setTimeout(() => {
      root.querySelector('.ic-trail-svg')?.classList.remove('ic-trail-active');
    }, 640);

    announceLive(root, ui, view.statusMessage);
  } else if (view.tiltCount === 0 && trailOuter && trailInner) {
    root.querySelector('.ic-trail-svg')?.classList.remove('ic-trail-active');
  }
}

export function renderPlayfield(container, view, ctx) {
  const ui = getUiState(container);
  ui.ctx = ctx;
  ui.view = view;
  ui.lastPackId = view.packId;
  ui.lastTilts = view.tiltCount;
  buildSkeleton(container, view, ui);
  syncDom(container, view, ctx, ui);
}

export function updatePlayfield(container, view, ctx) {
  const ui = getUiState(container);
  ui.ctx = ctx;
  ui.view = view;
  if (ui.lastPackId !== view.packId || !container.querySelector('.ic-root')) {
    renderPlayfield(container, view, ctx);
    return;
  }
  syncDom(container, view, ctx, ui);
}

export function unmountPlayfield(container) {
  const ui = UI_STATE.get(container);
  if (!ui) return;
  if (ui.keyHandler) {
    document.removeEventListener('keydown', ui.keyHandler);
    ui.keyHandler = null;
  }
  if (ui.fxTimer) {
    clearTimeout(ui.fxTimer);
    ui.fxTimer = null;
  }
  ui.ctx = null;
  ui.view = null;
}
