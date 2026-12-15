import { iconSvg } from './icon.mjs';
import { createOpener } from './opener.mjs';

function syncOpenerForPack(container, view) {
  if (typeof document === 'undefined' || !view) return;
  const modal = container.closest?.('#daily-root')?.querySelector('#daily-opener-modal')
    ?? document.getElementById('daily-opener-modal');
  if (!modal) return;
  const packed = createOpener(view);
  for (const sceneData of packed.scenes) {
    const sceneEl = modal.querySelector(`.daily-opener-scene[data-scene-id="${sceneData.id}"]`);
    if (!sceneEl) continue;
    const captionEl = sceneEl.querySelector('.daily-opener-caption');
    if (captionEl && sceneData.caption) {
      captionEl.textContent = sceneData.caption;
    }
    const stageEl = sceneEl.querySelector('.daily-opener-stage');
    if (stageEl && typeof sceneData.render === 'function') {
      sceneData.render(stageEl);
    }
  }
}

const UI_STATE_BY_CONTAINER = new WeakMap();
const SVG_NS = 'http://www.w3.org/2000/svg';
let emblemInstanceCounter = 0;

function getUiState(container) {
  let state = UI_STATE_BY_CONTAINER.get(container);
  if (!state) {
    state = {
      isAnimating: false,
      pendingFire: false,
      lastPackId: null,
      lastDims: '',
      liveToggle: false,
      localWarning: '',
      blockedTimer: null,
      suppressClickUntil: 0,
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
  return container.__swCtx ?? fallbackCtx;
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
      const suffix = `-sw-i${++emblemInstanceCounter}`;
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

function stopLabelShort(shift, maxShift) {
  if (maxShift === 1) return shift === 0 ? 'L' : 'R';
  if (maxShift === 2) return shift === 0 ? 'L' : shift === 1 ? 'M' : 'R';
  return `S${shift + 1}`;
}

function stopLabelFull(shift, maxShift) {
  if (maxShift === 1) return shift === 0 ? 'Left' : 'Right';
  if (maxShift === 2) return shift === 0 ? 'Left' : shift === 1 ? 'Mid' : 'Right';
  return `Stop ${shift + 1}`;
}

function describeRowLayout(view, r) {
  const shift = view.shifts[r];
  const stopName = stopLabelFull(shift, view.maxShift);
  const parts = [];
  for (let c = 0; c < view.cols; c += 1) {
    const cell = view.grid[r]?.[c];
    if (!cell) continue;
    if (!cell.inTray) {
      parts.push(`open track at C${c + 1}`);
    } else if (cell.ch === 'W') {
      parts.push(`concrete at C${c + 1}`);
    } else if (cell.ch === 'H') {
      parts.push(cell.hasPin ? `pinned glitch at C${c + 1}` : `glitch at C${c + 1}`);
    } else {
      parts.push(`open slot at C${c + 1}`);
    }
  }
  return `Row ${r + 1} at ${stopName}: ${parts.join(', ')}`;
}

function announceLive(root, ui, message) {
  const region = root.querySelector('#sw-aria-live');
  if (!region) return;
  ui.liveToggle = !ui.liveToggle;
  region.textContent = ui.liveToggle ? `${message}\u00A0` : message;
}

function createPinIconSvg() {
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 24 24',
    class: 'sw-pin-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  svg.append(
    svgEl('path', {
      d: 'M5 4 H19 V12.5 L12 19.5 L5 12.5 Z',
      fill: '#fbbf24',
      stroke: '#fef3c7',
      'stroke-width': '1.6',
      'stroke-linejoin': 'round',
    }),
    svgEl('line', {
      x1: '8.5',
      y1: '8.5',
      x2: '15.5',
      y2: '8.5',
      stroke: '#78350f',
      'stroke-width': '1.8',
      'stroke-linecap': 'round',
    }),
  );
  return svg;
}

function createHazardIconSvg() {
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 24 24',
    class: 'sw-hazard-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  svg.append(
    svgEl('rect', {
      x: '5',
      y: '5',
      width: '14',
      height: '14',
      rx: '3',
      fill: 'currentColor',
      'fill-opacity': '0.24',
      stroke: 'currentColor',
      'stroke-width': '1.8',
    }),
    svgEl('circle', { cx: '9.5', cy: '11', r: '1.5', fill: 'currentColor' }),
    svgEl('circle', { cx: '14.5', cy: '11', r: '1.5', fill: 'currentColor' }),
    svgEl('line', {
      x1: '9',
      y1: '15',
      x2: '15',
      y2: '15',
      stroke: 'currentColor',
      'stroke-width': '1.6',
      'stroke-linecap': 'round',
    }),
  );
  return svg;
}

function createWallSvg() {
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 24 24',
    class: 'sw-wall-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  svg.append(
    svgEl('rect', {
      x: '3',
      y: '4',
      width: '18',
      height: '16',
      rx: '3',
      fill: '#334155',
      stroke: '#64748b',
      'stroke-width': '1.5',
    }),
    svgEl('line', { x1: '6', y1: '9', x2: '18', y2: '9', stroke: '#475569', 'stroke-width': '1.6', 'stroke-linecap': 'round' }),
    svgEl('line', { x1: '6', y1: '15', x2: '18', y2: '15', stroke: '#475569', 'stroke-width': '1.6', 'stroke-linecap': 'round' }),
  );
  return svg;
}

function buildBoardFrame(view) {
  const frame = document.createElement('div');
  frame.className = 'sw-board-frame';
  frame.style.setProperty('--sw-rows', String(view.rows));
  frame.style.setProperty('--sw-cols', String(view.cols));
  frame.style.setProperty('--sw-tray-w', String(view.trayWidth));
  frame.dataset.rows = String(view.rows);
  frame.dataset.cols = String(view.cols);

  const emitterRow = document.createElement('div');
  emitterRow.className = 'sw-emitter-row';
  emitterRow.setAttribute('aria-hidden', 'true');
  for (let c = 0; c < view.cols; c += 1) {
    const em = document.createElement('div');
    em.className = 'sw-emitter';
    em.dataset.col = String(c);
    em.textContent = `C${c + 1}`;
    emitterRow.append(em);
  }

  const stackWrap = document.createElement('div');
  stackWrap.className = 'sw-rails-stack-wrap';

  const beamsSvg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: `0 0 ${view.cols * 100} ${view.rows * 100}`,
    preserveAspectRatio: 'none',
    class: 'sw-beams-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  beamsSvg.append(
    svgEl('g', { class: 'sw-beam-glow-layer' }),
    svgEl('g', { class: 'sw-beam-core-layer' }),
  );

  const tracks = document.createElement('div');
  tracks.className = 'sw-rails-stack';
  tracks.setAttribute('role', 'group');
  tracks.setAttribute('aria-label', `${view.rows} sliding gate trays across ${view.cols} columns`);

  for (let r = 0; r < view.rows; r += 1) {
    const track = document.createElement('div');
    track.className = 'sw-rail-track';
    track.dataset.row = String(r);

    const bgSlots = document.createElement('div');
    bgSlots.className = 'sw-track-slots';
    bgSlots.setAttribute('aria-hidden', 'true');
    for (let c = 0; c < view.cols; c += 1) {
      const slot = document.createElement('div');
      slot.className = 'sw-track-slot';
      bgSlots.append(slot);
    }

    const carriage = document.createElement('div');
    carriage.className = 'sw-tray-carriage';
    carriage.id = `sw-carriage-${r}`;
    carriage.dataset.row = String(r);
    carriage.dataset.maxShift = String(view.maxShift);
    carriage.dataset.focusKey = `sw-carriage-${r}`;
    carriage.tabIndex = 0;
    carriage.setAttribute('role', 'group');
    carriage.setAttribute('aria-label', describeRowLayout(view, r));

    const gripLeft = document.createElement('span');
    gripLeft.className = 'sw-tray-grip';
    gripLeft.setAttribute('aria-hidden', 'true');
    gripLeft.textContent = '||';

    const cellsWrap = document.createElement('div');
    cellsWrap.className = 'sw-tray-cells';

    for (let tIdx = 0; tIdx < view.trayWidth; tIdx += 1) {
      const ch = view.trays[r][tIdx];
      if (ch === 'H') {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sw-tray-cell sw-tray-cell--hazard';
        btn.dataset.action = 'toggle-pin';
        btn.dataset.row = String(r);
        btn.dataset.trayCol = String(tIdx);
        btn.dataset.focusKey = `sw-hazard-${r}-${tIdx}`;
        btn.setAttribute('aria-pressed', 'false');

        const iconWrap = document.createElement('span');
        iconWrap.className = 'sw-cell-icon';
        iconWrap.setAttribute('aria-hidden', 'true');
        iconWrap.append(createHazardIconSvg());

        const pinWrap = document.createElement('span');
        pinWrap.className = 'sw-cell-pin';
        pinWrap.setAttribute('aria-hidden', 'true');
        pinWrap.append(createPinIconSvg());
        pinWrap.hidden = true;

        const stateTag = document.createElement('span');
        stateTag.className = 'sw-cell-tag';
        stateTag.textContent = '!';

        const hintBadge = document.createElement('span');
        hintBadge.className = 'sw-hint-badge sw-cell-hint-badge';
        hintBadge.textContent = 'HINT';
        hintBadge.hidden = true;

        btn.append(iconWrap, pinWrap, stateTag, hintBadge);
        cellsWrap.append(btn);
      } else if (ch === 'W') {
        const block = document.createElement('div');
        block.className = 'sw-tray-cell sw-tray-cell--wall';
        block.setAttribute('aria-hidden', 'true');
        block.append(createWallSvg());
        cellsWrap.append(block);
      } else {
        const open = document.createElement('div');
        open.className = 'sw-tray-cell sw-tray-cell--open';
        open.setAttribute('aria-hidden', 'true');
        const wire = document.createElement('span');
        wire.className = 'sw-wire-slot';
        open.append(wire);
        cellsWrap.append(open);
      }
    }

    carriage.append(gripLeft, cellsWrap);
    track.append(bgSlots, carriage);
    tracks.append(track);
  }

  stackWrap.append(beamsSvg, tracks);

  const receiverRow = document.createElement('div');
  receiverRow.className = 'sw-receiver-row';
  receiverRow.setAttribute('aria-hidden', 'true');
  for (let c = 0; c < view.cols; c += 1) {
    const rec = document.createElement('div');
    rec.className = 'sw-receiver';
    rec.dataset.col = String(c);
    receiverRow.append(rec);
  }

  frame.append(emitterRow, stackWrap, receiverRow);
  return frame;
}

function buildConsolePanel(view) {
  const panel = document.createElement('aside');
  panel.className = 'sw-console-panel';
  panel.setAttribute('aria-label', 'Tray stop controls and laser seal');

  const stopsHead = document.createElement('div');
  stopsHead.className = 'sw-console-head';
  stopsHead.textContent = 'Tray Stops (Drag or Tap)';

  const rowsRack = document.createElement('div');
  rowsRack.className = 'sw-row-controls-rack';

  for (let r = 0; r < view.rows; r += 1) {
    const rowGroup = document.createElement('div');
    rowGroup.id = `sw-row-${r}`;
    rowGroup.className = 'sw-row-control';
    rowGroup.dataset.row = String(r);
    rowGroup.setAttribute('role', 'group');
    rowGroup.setAttribute('aria-label', `Row R${r + 1} stop selector`);

    const rowTag = document.createElement('span');
    rowTag.className = 'sw-row-label';
    rowTag.textContent = `R${r + 1}`;

    const btns = document.createElement('div');
    btns.className = 'sw-stop-btns';

    for (let s = 0; s <= view.maxShift; s += 1) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = `sw-stop-${r}-${s}`;
      btn.className = 'sw-stop-btn';
      btn.dataset.action = 'slide-stop';
      btn.dataset.row = String(r);
      btn.dataset.shift = String(s);
      btn.dataset.focusKey = btn.id;
      btn.textContent = stopLabelShort(s, view.maxShift);
      btn.setAttribute('aria-label', `Row R${r + 1}, ${stopLabelFull(s, view.maxShift)}`);
      btn.setAttribute('aria-pressed', String(view.shifts[r] === s));
      btns.append(btn);
    }

    const hintBadge = document.createElement('span');
    hintBadge.className = 'sw-hint-badge sw-row-hint-badge';
    hintBadge.textContent = 'HINT';
    hintBadge.hidden = true;

    rowGroup.append(rowTag, btns, hintBadge);
    rowsRack.append(rowGroup);
  }

  const fireBtn = document.createElement('button');
  fireBtn.type = 'button';
  fireBtn.id = 'sw-fire-btn';
  fireBtn.className = 'sw-fire-btn';
  fireBtn.dataset.action = 'fire-barrier';
  fireBtn.dataset.focusKey = 'sw-fire-btn';

  const fireLabel = document.createElement('span');
  fireLabel.className = 'sw-fire-btn-label';
  fireLabel.textContent = 'Seal Laser Wall';

  const fireHintBadge = document.createElement('span');
  fireHintBadge.className = 'sw-hint-badge sw-fire-hint-badge';
  fireHintBadge.textContent = 'HINT · SEAL';
  fireHintBadge.hidden = true;

  fireBtn.append(fireLabel, fireHintBadge);

  const kbCue = document.createElement('p');
  kbCue.id = 'sw-kb-cue';
  kbCue.className = 'sw-kb-cue';
  kbCue.textContent = 'Tab to a tray, then <-/-> to slide; click glitches to pin.';

  panel.append(stopsHead, rowsRack, fireBtn, kbCue);
  return panel;
}

function syncBoard(root, view, ui, ctx, { revealing = false } = {}) {
  const locked = Boolean(ctx?.complete || ui.isAnimating || revealing);
  const frame = root.querySelector('.sw-board-frame');
  if (frame) {
    frame.dataset.solved = String(Boolean(view.solved));
  }

  for (const em of root.querySelectorAll('.sw-emitter')) {
    const col = Number(em.dataset.col);
    const beam = view.colBeams[col];
    em.dataset.state = !beam?.hasTray
      ? 'offtray'
      : beam?.isClean
        ? 'clean'
        : beam?.hasExposedHazard
          ? 'exposed'
          : 'blocked';
  }

  for (const rec of root.querySelectorAll('.sw-receiver')) {
    const col = Number(rec.dataset.col);
    const beam = view.colBeams[col];
    rec.dataset.clean = String(Boolean(beam?.isClean));
  }

  for (let r = 0; r < view.rows; r += 1) {
    const shift = view.shifts[r];
    const carriage = root.querySelector(`#sw-carriage-${r}`);
    if (carriage) {
      carriage.style.setProperty('--sw-shift', String(shift));
      carriage.style.removeProperty('--sw-drag-px');
      carriage.dataset.shift = String(shift);
      carriage.dataset.maxShift = String(view.maxShift);
      carriage.setAttribute('aria-label', describeRowLayout(view, r));
      carriage.tabIndex = locked ? -1 : 0;
    }

    for (const btn of root.querySelectorAll(`.sw-tray-cell--hazard[data-row="${r}"]`)) {
      const trayCol = Number(btn.dataset.trayCol);
      const col = shift + trayCol;
      const cellInfo = view.grid[r]?.[col];
      btn.id = `sw-cell-${r}-${col}`;
      btn.dataset.col = String(col);

      const hState = cellInfo?.hazardState ?? 'exposed';
      const shieldSource = cellInfo?.shieldSource ?? '';
      const hasPin = Boolean(cellInfo?.hasPin);
      btn.dataset.hazardState = hState;
      btn.dataset.shieldSource = shieldSource;
      btn.dataset.hasPin = String(hasPin);
      btn.setAttribute('aria-pressed', String(hasPin));
      btn.disabled = locked;
      btn.setAttribute('aria-disabled', String(locked));

      const pinWrap = btn.querySelector('.sw-cell-pin');
      const iconWrap = btn.querySelector('.sw-cell-icon');
      const tag = btn.querySelector('.sw-cell-tag');

      if (pinWrap) pinWrap.hidden = !hasPin;
      if (iconWrap) iconWrap.hidden = hasPin;
      if (tag) {
        tag.textContent = hasPin
          ? 'PIN'
          : hState === 'shielded'
            ? (shieldSource === 'wall' ? 'WALL SAFE' : 'PIN SAFE')
            : 'OPEN';
      }

      const statusWord = hasPin
        ? 'Shield Pin placed'
        : hState === 'shielded'
          ? (shieldSource === 'wall' ? 'shielded by wall above' : 'shielded by pin above')
          : 'exposed glitch, tap to place Shield Pin';
      btn.setAttribute(
        'aria-label',
        `Row R${r + 1}, Column C${col + 1}, ${statusWord}`,
      );
    }

    for (let s = 0; s <= view.maxShift; s += 1) {
      const stopBtn = root.querySelector(`#sw-stop-${r}-${s}`);
      if (!stopBtn) continue;
      const active = shift === s;
      stopBtn.setAttribute('aria-pressed', String(active));
      stopBtn.dataset.active = String(active);
      stopBtn.disabled = locked;
      stopBtn.setAttribute('aria-disabled', String(locked));
    }
  }

  // Update vertical laser SVG overlay
  const glowLayer = root.querySelector('.sw-beam-glow-layer');
  const coreLayer = root.querySelector('.sw-beam-core-layer');
  if (glowLayer && coreLayer) {
    glowLayer.innerHTML = '';
    coreLayer.innerHTML = '';
    const maxY = view.rows * 100;

    for (const beam of view.colBeams) {
      if (!beam.hasTray) continue;
      const cx = beam.col * 100 + 50;
      let endY = maxY;
      let tone = 'clean';

      if (beam.isClean) {
        endY = maxY;
        tone = 'clean';
      } else if (beam.stopRow >= 0) {
        endY = beam.stopRow * 100 + 24;
        tone = beam.hasExposedHazard ? 'exposed' : beam.stopReason === 'pin' ? 'capped' : 'blocked';
      } else {
        endY = maxY;
        tone = beam.hasExposedHazard ? 'exposed' : 'live';
      }

      const glowLine = svgEl('line', {
        x1: String(cx),
        y1: '0',
        x2: String(cx),
        y2: String(endY),
        class: `sw-beam-glow sw-beam-glow--${tone}`,
        'data-col': String(beam.col),
      });
      const coreLine = svgEl('line', {
        x1: String(cx),
        y1: '0',
        x2: String(cx),
        y2: String(endY),
        class: `sw-beam-core sw-beam-core--${tone}`,
        'data-col': String(beam.col),
      });
      if (beam.isClean && revealing) {
        glowLine.setAttribute('stroke-dasharray', String(maxY));
        glowLine.setAttribute('stroke-dashoffset', String(maxY));
        coreLine.setAttribute('stroke-dasharray', String(maxY));
        coreLine.setAttribute('stroke-dashoffset', String(maxY));
      }
      glowLayer.append(glowLine);
      coreLayer.append(coreLine);

      if (!beam.isClean && beam.stopRow >= 0) {
        coreLayer.append(
          svgEl('circle', {
            cx: String(cx),
            cy: String(endY),
            r: '9',
            class: `sw-beam-cap sw-beam-cap--${tone}`,
          }),
        );
      }
    }
  }
}

function syncMetersAndStatus(root, view, ui, ctx, { revealing = false } = {}) {
  const cleanEl = root.querySelector('#sw-clean-summary');
  if (cleanEl) {
    cleanEl.textContent = `Clean Beams: ${view.cleanCount}/${view.requiredCleanCols}`;
    cleanEl.dataset.met = String(
      view.cleanCount >= view.requiredCleanCols && view.exposedCols.length <= view.pinsRemaining,
    );
  }

  const pinsEl = root.querySelector('#sw-pins-summary');
  if (pinsEl) {
    pinsEl.textContent = `Shield Pins: ${view.pinsRemaining}/${view.maxPins} left`;
    pinsEl.dataset.empty = String(view.pinsRemaining === 0);
  }

  const checksEl = root.querySelector('#sw-checks-summary');
  if (checksEl) {
    checksEl.textContent = `Checks: ${view.checks} · Par: ${view.par}`;
    checksEl.dataset.overPar = String(view.checks > view.par);
  }

  const statusLine = root.querySelector('#sw-status-line');
  if (statusLine) {
    if (revealing || view.solved) {
      statusLine.dataset.tone = 'solved';
      statusLine.textContent = view.statusMessage;
    } else if (ui.localWarning) {
      statusLine.dataset.tone =
        ui.localWarning.startsWith('Pin cleared') || ui.localWarning.startsWith('Use Left or Right')
          ? 'notice'
          : 'blocked';
      statusLine.textContent = ui.localWarning;
    } else if (root.dataset.swBlocked === 'true') {
      statusLine.dataset.tone = 'blocked';
      statusLine.textContent = view.statusMessage;
    } else {
      statusLine.dataset.tone = view.cleanCount >= view.requiredCleanCols && view.exposedCount === 0 ? 'ready' : 'idle';
      statusLine.textContent = view.statusMessage;
    }
  }

  const revealBanner = root.querySelector('#sw-reveal-banner');
  if (revealBanner) {
    if (revealing) {
      if (revealBanner.hidden) {
        revealBanner.dataset.visible = 'false';
        revealBanner.hidden = false;
        void revealBanner.offsetWidth;
      }
      revealBanner.dataset.visible = 'true';
    } else {
      revealBanner.dataset.visible = 'false';
      revealBanner.hidden = true;
    }
  }

  const fireBtn = root.querySelector('#sw-fire-btn');
  if (fireBtn) {
    const locked = Boolean(ctx?.complete || ui.isAnimating || ui.pendingFire || revealing);
    fireBtn.disabled = locked;
    fireBtn.setAttribute('aria-disabled', String(locked));
  }
}

function applyActiveHint(root, ctx) {
  const inlineHint = root.querySelector('#sw-inline-hint');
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

  for (const el of root.querySelectorAll('.sw-row-control, .sw-tray-cell--hazard, #sw-fire-btn')) {
    const isTarget = targetIds.has(el.id);
    el.dataset.hintTarget = String(isTarget);
    const badge = el.querySelector('.sw-hint-badge');
    if (badge) {
      badge.hidden = !isTarget;
      if (isTarget && activeHint?.target?.badge) {
        badge.textContent = activeHint.target.badge;
      }
    }
  }
}

function buildSkeleton(container, view, ctx) {
  const ui = getUiState(container);
  if (typeof ui.windowPointerCleanup === 'function') {
    ui.windowPointerCleanup();
    ui.windowPointerCleanup = null;
  }
  if (ui.blockedTimer) {
    clearTimeout(ui.blockedTimer);
    ui.blockedTimer = null;
  }
  container.innerHTML = '';
  ui.isAnimating = false;
  ui.pendingFire = false;
  ui.lastPackId = view.packId;
  ui.lastDims = `${view.rows}x${view.cols}x${view.trayWidth}`;
  ui.localWarning = '';
  ui.suppressClickUntil = 0;
  ui.drag = null;

  const root = document.createElement('div');
  root.className = 'sw-root';
  root.dataset.swRevealing = 'false';
  root.dataset.swBlocked = 'false';
  root.dataset.swDragging = 'false';
  root.dataset.solved = String(Boolean(view.solved));

  const liveRegion = document.createElement('div');
  liveRegion.id = 'sw-aria-live';
  liveRegion.className = 'sw-sr-only';
  liveRegion.setAttribute('aria-live', 'polite');
  liveRegion.setAttribute('aria-atomic', 'true');

  const topBar = document.createElement('div');
  topBar.className = 'sw-top-bar';

  const brandCluster = document.createElement('div');
  brandCluster.className = 'sw-brand-cluster';

  const emblem = createEmblemSpan(iconSvg, 'sw-header-emblem');

  const meters = document.createElement('div');
  meters.className = 'sw-meters';

  const cleanSummary = document.createElement('span');
  cleanSummary.id = 'sw-clean-summary';
  cleanSummary.className = 'sw-meter-clean';

  const pinsSummary = document.createElement('span');
  pinsSummary.id = 'sw-pins-summary';
  pinsSummary.className = 'sw-meter-pins';

  const checksSummary = document.createElement('span');
  checksSummary.id = 'sw-checks-summary';
  checksSummary.className = 'sw-meter-checks';

  meters.append(cleanSummary, pinsSummary, checksSummary);
  brandCluster.append(emblem, meters);

  const statusLine = document.createElement('p');
  statusLine.id = 'sw-status-line';
  statusLine.className = 'sw-status-line';
  statusLine.setAttribute('role', 'status');
  statusLine.setAttribute('aria-live', 'polite');

  topBar.append(brandCluster, statusLine);

  const revealBanner = document.createElement('div');
  revealBanner.id = 'sw-reveal-banner';
  revealBanner.className = 'sw-reveal-banner';
  revealBanner.setAttribute('role', 'status');
  revealBanner.dataset.visible = 'false';
  revealBanner.hidden = true;
  revealBanner.textContent = 'LASER WALL SEALED — Zero open glitches!';

  const inlineHint = document.createElement('p');
  inlineHint.id = 'sw-inline-hint';
  inlineHint.className = 'sw-inline-hint';
  inlineHint.setAttribute('role', 'status');
  inlineHint.setAttribute('aria-live', 'polite');
  inlineHint.hidden = true;

  const vaultStage = document.createElement('div');
  vaultStage.className = 'sw-vault-stage';
  vaultStage.append(buildBoardFrame(view), buildConsolePanel(view));

  root.append(liveRegion, topBar, revealBanner, inlineHint, vaultStage);
  container.append(root);

  wireEvents(container, root, ui, view, ctx);
}

function wireEvents(container, root, ui, initialView, initialCtx) {
  container.__swCtx = initialCtx;

  root.addEventListener('pointerdown', (event) => {
    const curUi = getUiState(container);
    const ctx = getLatestCtx(container, initialCtx);
    if (curUi.isAnimating || curUi.pendingFire || ctx.complete) return;
    if (event.button !== undefined && event.button !== 0 && event.pointerType === 'mouse') return;

    const carriage = event.target.closest?.('.sw-tray-carriage');
    if (!carriage) return;

    const track = carriage.closest('.sw-rail-track');
    const row = Number(carriage.dataset.row);
    const shift = Number(carriage.dataset.shift ?? 0);
    const frame = root.querySelector('.sw-board-frame');
    const cols = Number(frame?.dataset.cols ?? initialView.cols);
    const maxShift = Number(carriage.dataset.maxShift ?? initialView.maxShift);
    const trackWidth = track?.getBoundingClientRect().width || 240;
    const stepPx = trackWidth / cols;

    curUi.drag = {
      pointerId: event.pointerId,
      row,
      startX: event.clientX,
      startShift: shift,
      maxShift,
      stepPx,
      carriage,
      dragging: false,
      currentDeltaPx: 0,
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

    const dx = event.clientX - drag.startX;
    if (!drag.dragging && Math.abs(dx) >= 8) {
      drag.dragging = true;
      root.dataset.swDragging = 'true';
    }
    if (!drag.dragging) return;

    const minPx = -drag.startShift * drag.stepPx;
    const maxPx = (drag.maxShift - drag.startShift) * drag.stepPx;
    const clamped = Math.max(minPx, Math.min(maxPx, dx));
    drag.currentDeltaPx = clamped;
    drag.carriage.style.setProperty('--sw-drag-px', `${Math.round(clamped)}px`);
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
    root.dataset.swDragging = 'false';
    drag.carriage.style.removeProperty('--sw-drag-px');

    if (!drag.dragging) return;
    curUi.suppressClickUntil = Date.now() + 140;

    const ctx = getLatestCtx(container, initialCtx);
    if (curUi.isAnimating || curUi.pendingFire || ctx.complete) return;

    const shiftDelta = Math.round(drag.currentDeltaPx / drag.stepPx);
    const nextShift = Math.max(0, Math.min(drag.maxShift, drag.startShift + shiftDelta));
    if (nextShift !== drag.startShift) {
      curUi.localWarning = '';
      await ctx.dispatch({ type: 'SLIDE_ROW', row: drag.row, shift: nextShift });
    }
  };

  const handlePointerCancel = (event) => {
    if (!root.isConnected) {
      cleanupPointerListeners();
      return;
    }
    const curUi = getUiState(container);
    if (curUi.drag && event.pointerId !== undefined && event.pointerId !== curUi.drag.pointerId) return;
    if (curUi.drag?.carriage) {
      curUi.drag.carriage.style.removeProperty('--sw-drag-px');
    }
    curUi.drag = null;
    root.dataset.swDragging = 'false';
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
    if (Date.now() < curUi.suppressClickUntil && event.target.closest?.('.sw-board-frame')) {
      return;
    }

    const ctx = getLatestCtx(container, initialCtx);
    if (curUi.isAnimating || curUi.pendingFire || ctx.complete) return;

    const btn = event.target.closest?.('button[data-action]');
    if (!btn || btn.disabled) return;

    const actionType = btn.dataset.action;
    if (actionType === 'slide-stop') {
      curUi.localWarning = '';
      await ctx.dispatch({
        type: 'SLIDE_ROW',
        row: Number(btn.dataset.row),
        shift: Number(btn.dataset.shift),
      });
      return;
    }

    if (actionType === 'toggle-pin') {
      curUi.localWarning = '';
      const out = await ctx.dispatch({
        type: 'TOGGLE_PIN',
        row: Number(btn.dataset.row),
        col: Number(btn.dataset.col),
      });
      if (out && !out.accepted && out.reason) {
        curUi.localWarning = out.reason;
        const statusLine = root.querySelector('#sw-status-line');
        if (statusLine) {
          statusLine.dataset.tone = 'blocked';
          statusLine.textContent = out.reason;
        }
        announceLive(root, curUi, out.reason);
      }
      return;
    }

    if (actionType === 'fire-barrier') {
      curUi.pendingFire = true;
      btn.disabled = true;
      btn.setAttribute('aria-disabled', 'true');
      curUi.localWarning = '';
      try {
        const prevStatus = ui.latestView?.statusMessage ?? '';
        const out = await ctx.dispatch({ type: 'FIRE_BARRIER' });
        if (out && !out.accepted && out.reason) {
          const isRepeatBlocked =
            out.effects?.includes('noop-fire') &&
            typeof prevStatus === 'string' &&
            prevStatus.startsWith('Seal blocked:');
          const displayMsg = isRepeatBlocked
            ? `${prevStatus} (Change a tray or pin to re-test.)`
            : out.reason;
          curUi.localWarning = displayMsg;
          const statusLine = root.querySelector('#sw-status-line');
          if (statusLine) {
            statusLine.dataset.tone = 'blocked';
            statusLine.textContent = displayMsg;
          }
          announceLive(root, curUi, displayMsg);
        }
      } finally {
        curUi.pendingFire = false;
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
    const ctx = getLatestCtx(container, initialCtx);
    if (curUi.isAnimating || curUi.pendingFire || ctx.complete) return;

    if ((event.key === 'Enter' || event.key === ' ') && event.target.classList?.contains('sw-tray-carriage')) {
      event.preventDefault();
      const arrowCue = 'Use Left or Right Arrow keys to slide this tray.';
      curUi.localWarning = arrowCue;
      const statusLine = root.querySelector('#sw-status-line');
      if (statusLine) {
        statusLine.dataset.tone = 'notice';
        statusLine.textContent = arrowCue;
      }
      announceLive(root, curUi, arrowCue);
      return;
    }

    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const rowEl = event.target.closest?.('.sw-tray-carriage, .sw-row-control');
    if (!rowEl) return;

    const row = Number(rowEl.dataset.row);
    const carriage = root.querySelector(`#sw-carriage-${row}`);
    const curShift = Number(carriage?.dataset.shift ?? 0);
    const maxShift = Number(carriage?.dataset.maxShift ?? 1);
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    const nextShift = Math.max(0, Math.min(maxShift, curShift + delta));
    if (nextShift === curShift) return;

    event.preventDefault();
    curUi.localWarning = '';
    await ctx.dispatch({ type: 'SLIDE_ROW', row, shift: nextShift });
  });
}

async function runBarrierCascadeReveal(root, view, ui, ctx, reducedMotion) {
  ui.isAnimating = true;
  root.dataset.swRevealing = 'true';
  root.dataset.swBlocked = 'false';
  syncBoard(root, view, ui, ctx, { revealing: true });
  syncMetersAndStatus(root, view, ui, ctx, { revealing: true });
  announceLive(root, ui, view.statusMessage);

  if (reducedMotion) {
    for (const line of root.querySelectorAll('.sw-beam-glow--clean, .sw-beam-core--clean')) {
      line.setAttribute('stroke-dashoffset', '0');
    }
    await waitMs(230);
  } else {
    const maxY = view.rows * 100;
    const steps = Math.max(2, view.rows);
    const stepMs = Math.max(60, Math.floor(380 / steps));
    for (let step = 1; step <= steps; step += 1) {
      if (!root.isConnected) {
        ui.isAnimating = false;
        return;
      }
      const offset = Math.round(maxY * (1 - step / steps));
      for (const line of root.querySelectorAll('.sw-beam-glow--clean, .sw-beam-core--clean')) {
        line.setAttribute('stroke-dashoffset', String(offset));
      }
      await waitMs(stepMs);
    }
    await waitMs(220);
  }

  if (!root.isConnected) {
    ui.isAnimating = false;
    return;
  }

  ui.isAnimating = false;
  root.dataset.swRevealing = 'false';
  root.dataset.solved = 'true';
  syncBoard(root, view, ui, ctx, { revealing: false });
  syncMetersAndStatus(root, view, ui, ctx, { revealing: false });
}

export async function renderPlayfield(container, view, ctx) {
  buildSkeleton(container, view, ctx);
  const ui = getUiState(container);
  ui.latestView = view;
  const root = container.querySelector('.sw-root');
  syncBoard(root, view, ui, ctx);
  syncMetersAndStatus(root, view, ui, ctx);
  applyActiveHint(root, ctx);
  syncOpenerForPack(container, view);
}

export async function updatePlayfield(container, view, ctx) {
  container.__swCtx = ctx;
  const ui = getUiState(container);
  ui.latestView = view;
  let root = container.querySelector('.sw-root');
  const dimsKey = `${view.rows}x${view.cols}x${view.trayWidth}`;

  if (!root || ui.lastPackId !== view.packId || ui.lastDims !== dimsKey) {
    buildSkeleton(container, view, ctx);
    root = container.querySelector('.sw-root');
  }

  const effects = Array.isArray(ctx?.effects) ? ctx.effects : [];
  const reducedMotion = Boolean(ctx?.reducedMotion);

  if (effects.includes('reset') || effects.includes('undo')) {
    ui.localWarning = '';
  } else if (effects.includes('cleared-pin')) {
    ui.localWarning = `Pin cleared when tray slid — ${view.statusMessage}`;
  }

  applyActiveHint(root, ctx);

  if (effects.includes('fire') && effects.includes('solved') && view.solved) {
    await runBarrierCascadeReveal(root, view, ui, ctx, reducedMotion);
    return;
  }

  if (ui.blockedTimer) {
    clearTimeout(ui.blockedTimer);
    ui.blockedTimer = null;
  }

  const isBlocked = effects.includes('blocked') || effects.includes('pins-full');
  root.dataset.swRevealing = 'false';
  root.dataset.swBlocked = String(isBlocked);
  root.dataset.solved = String(Boolean(view.solved));

  syncBoard(root, view, ui, ctx);
  syncMetersAndStatus(root, view, ui, ctx);
  syncOpenerForPack(container, view);

  if (isBlocked) {
    announceLive(root, ui, view.statusMessage);
    if (!reducedMotion) {
      ui.blockedTimer = setTimeout(() => {
        if (root.isConnected) root.dataset.swBlocked = 'false';
        ui.blockedTimer = null;
      }, 320);
    } else {
      ui.blockedTimer = setTimeout(() => {
        if (root.isConnected) root.dataset.swBlocked = 'false';
        ui.blockedTimer = null;
      }, 240);
    }
  } else if (effects.includes('slide-row') || effects.includes('place-pin') || effects.includes('remove-pin')) {
    announceLive(root, ui, view.statusMessage);
  }
}
