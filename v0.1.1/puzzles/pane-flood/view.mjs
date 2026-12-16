import { setDailyStatus } from '../../core/view-kit.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';
const UI_STATE = new WeakMap();
let pfInstanceSeq = 0;

export const PATTERN_PALETTE = Object.freeze([
  Object.freeze({
    index: 0,
    id: 'teal-hatch',
    name: 'Teal Hatch',
    shortName: 'Teal',
    key: '1',
    base: '#0d9488',
    deep: '#0f766e',
    hi: '#99f6e4',
    ink: '#ffffff',
  }),
  Object.freeze({
    index: 1,
    id: 'gold-dots',
    name: 'Gold Dots',
    shortName: 'Gold',
    key: '2',
    base: '#e59212',
    deep: '#b45309',
    hi: '#fef3c7',
    ink: '#1f1300',
  }),
  Object.freeze({
    index: 2,
    id: 'coral-rings',
    name: 'Coral Rings',
    shortName: 'Coral',
    key: '3',
    base: '#e12d58',
    deep: '#9f1239',
    hi: '#ffe4e6',
    ink: '#ffffff',
  }),
  Object.freeze({
    index: 3,
    id: 'slate-grid',
    name: 'Slate Cross',
    shortName: 'Slate',
    key: '4',
    base: '#2b6ee6',
    deep: '#1d4ed8',
    hi: '#dbeafe',
    ink: '#ffffff',
  }),
  Object.freeze({
    index: 4,
    id: 'plum-rays',
    name: 'Plum Rays',
    shortName: 'Plum',
    key: '5',
    base: '#7c3aed',
    deep: '#5b21b6',
    hi: '#ede9fe',
    ink: '#ffffff',
  }),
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
      suffix: `pf${++pfInstanceSeq}`,
      lastPackId: null,
      lastMoves: -1,
      previewPattern: null,
      ctx: null,
      view: null,
      keyHandler: null,
      liveToggle: false,
      waveTimer: null,
    };
    UI_STATE.set(container, state);
  }
  return state;
}

function pointsAttr(pts) {
  return pts.map(([x, y]) => `${x},${y}`).join(' ');
}

function buildSharedSeamSegments(panes) {
  // Identify geometric shared edges between adjacent polygons so internal merged seams
  // can soften smoothly while frontier seams stay crisp charcoal iron.
  const segments = [];
  for (let i = 0; i < panes.length; i += 1) {
    const a = panes[i];
    for (const j of a.neighbors) {
      if (j <= i) continue;
      const b = panes[j];
      const shared = [];
      for (const [ax, ay] of a.points) {
        for (const [bx, by] of b.points) {
          if (Math.hypot(ax - bx, ay - by) < 1.2) {
            shared.push([(ax + bx) / 2, (ay + by) / 2]);
            break;
          }
        }
      }
      if (shared.length >= 2) {
        let bestPair = [shared[0], shared[1]];
        let bestDist = -1;
        for (let u = 0; u < shared.length; u += 1) {
          for (let v = u + 1; v < shared.length; v += 1) {
            const d = Math.hypot(shared[u][0] - shared[v][0], shared[u][1] - shared[v][1]);
            if (d > bestDist) {
              bestDist = d;
              bestPair = [shared[u], shared[v]];
            }
          }
        }
        segments.push({ a: a.id, b: b.id, p1: bestPair[0], p2: bestPair[1] });
      }
    }
  }
  return segments;
}

function buildPatternDefs(suffix) {
  const defs = svgEl('defs');

  // Subtle glass top-left bevel sheen gradient
  const sheen = svgEl('linearGradient', {
    id: `pf-sheen-${suffix}`,
    x1: '0%',
    y1: '0%',
    x2: '100%',
    y2: '100%',
  });
  sheen.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#ffffff', 'stop-opacity': '0.24' }),
    svgEl('stop', { offset: '45%', 'stop-color': '#ffffff', 'stop-opacity': '0.03' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#0b192c', 'stop-opacity': '0.18' }),
  );
  defs.append(sheen);

  // 0: Teal Diagonal Hatch
  const p0 = svgEl('pattern', {
    id: `pf-pat-0-${suffix}`,
    width: '12',
    height: '12',
    patternUnits: 'userSpaceOnUse',
  });
  p0.append(
    svgEl('rect', { width: '12', height: '12', fill: PATTERN_PALETTE[0].base }),
    svgEl('path', {
      d: 'M-2 10 L10 -2 M2 14 L14 2',
      stroke: PATTERN_PALETTE[0].hi,
      'stroke-width': '2.1',
      'stroke-opacity': '0.68',
    }),
  );
  defs.append(p0);

  // 1: Gold Halftone Dots
  const p1 = svgEl('pattern', {
    id: `pf-pat-1-${suffix}`,
    width: '13',
    height: '13',
    patternUnits: 'userSpaceOnUse',
  });
  p1.append(
    svgEl('rect', { width: '13', height: '13', fill: PATTERN_PALETTE[1].base }),
    svgEl('circle', { cx: '3.5', cy: '3.5', r: '2.1', fill: PATTERN_PALETTE[1].hi, 'fill-opacity': '0.82' }),
    svgEl('circle', { cx: '10', cy: '10', r: '2.1', fill: PATTERN_PALETTE[1].hi, 'fill-opacity': '0.82' }),
  );
  defs.append(p1);

  // 2: Coral Concentric Rings
  const p2 = svgEl('pattern', {
    id: `pf-pat-2-${suffix}`,
    width: '16',
    height: '16',
    patternUnits: 'userSpaceOnUse',
  });
  p2.append(
    svgEl('rect', { width: '16', height: '16', fill: PATTERN_PALETTE[2].base }),
    svgEl('circle', {
      cx: '8',
      cy: '8',
      r: '5.2',
      fill: 'none',
      stroke: PATTERN_PALETTE[2].hi,
      'stroke-width': '1.7',
      'stroke-opacity': '0.78',
    }),
    svgEl('circle', { cx: '8', cy: '8', r: '1.6', fill: PATTERN_PALETTE[2].hi, 'fill-opacity': '0.8' }),
  );
  defs.append(p2);

  // 3: Slate Cross Lattice
  const p3 = svgEl('pattern', {
    id: `pf-pat-3-${suffix}`,
    width: '14',
    height: '14',
    patternUnits: 'userSpaceOnUse',
  });
  p3.append(
    svgEl('rect', { width: '14', height: '14', fill: PATTERN_PALETTE[3].base }),
    svgEl('path', {
      d: 'M7 2.2 V11.8 M2.2 7 H11.8',
      stroke: PATTERN_PALETTE[3].hi,
      'stroke-width': '1.9',
      'stroke-linecap': 'round',
      'stroke-opacity': '0.74',
    }),
  );
  defs.append(p3);

  // 4: Plum Sun-Rays
  const p4 = svgEl('pattern', {
    id: `pf-pat-4-${suffix}`,
    width: '16',
    height: '16',
    patternUnits: 'userSpaceOnUse',
  });
  p4.append(
    svgEl('rect', { width: '16', height: '16', fill: PATTERN_PALETTE[4].base }),
    svgEl('path', {
      d: 'M8 2 V14 M2 8 H14 M3.5 3.5 L12.5 12.5 M12.5 3.5 L3.5 12.5',
      stroke: PATTERN_PALETTE[4].hi,
      'stroke-width': '1.35',
      'stroke-linecap': 'round',
      'stroke-opacity': '0.76',
    }),
  );
  defs.append(p4);

  return defs;
}

function createSwatchMiniSvg(patIndex, suffix) {
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 28 28',
    class: 'pf-swatch-icon',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  svg.append(
    svgEl('rect', {
      x: '2',
      y: '2',
      width: '24',
      height: '24',
      rx: '6',
      fill: `url(#pf-pat-${patIndex}-${suffix})`,
      stroke: '#162536',
      'stroke-width': '2',
    }),
  );
  return svg;
}

function computeDirectGain(view, patIndex) {
  if (!view || patIndex === view.currentPattern) return 0;
  // BFS count of unflooded panes of `patIndex` connected to the current flooded island
  const byId = new Map(view.panes.map((p) => [p.id, p]));
  const seen = new Set();
  const queue = [];
  for (const p of view.panes) {
    if (p.flooded) {
      seen.add(p.id);
      queue.push(p.id);
    }
  }
  let gained = 0;
  while (queue.length > 0) {
    const id = queue.shift();
    const pane = byId.get(id);
    for (const nbId of pane.neighbors) {
      if (seen.has(nbId)) continue;
      const nb = byId.get(nbId);
      if (nb && !nb.flooded && nb.pattern === patIndex) {
        seen.add(nbId);
        gained += 1;
        queue.push(nbId);
      }
    }
  }
  return gained;
}

function computePreviewPaneSet(view, patIndex) {
  const out = new Set();
  if (!view || !Number.isInteger(patIndex) || patIndex === view.currentPattern) return out;
  const byId = new Map(view.panes.map((p) => [p.id, p]));
  const seen = new Set();
  const queue = [];
  for (const p of view.panes) {
    if (p.flooded) {
      seen.add(p.id);
      queue.push(p.id);
    }
  }
  while (queue.length > 0) {
    const id = queue.shift();
    const pane = byId.get(id);
    for (const nbId of pane.neighbors) {
      if (seen.has(nbId)) continue;
      const nb = byId.get(nbId);
      if (nb && !nb.flooded && nb.pattern === patIndex) {
        seen.add(nbId);
        out.add(nbId);
        queue.push(nbId);
      }
    }
  }
  return out;
}

function applyPreviewHighlights(root, view, patIndex) {
  const previewSet = computePreviewPaneSet(view, patIndex);
  for (const g of root.querySelectorAll('.pf-pane-group')) {
    const id = Number(g.dataset.paneId);
    g.dataset.preview = previewSet.has(id) ? 'true' : 'false';
  }
  for (const line of root.querySelectorAll('.pf-seam-line')) {
    const a = Number(line.dataset.paneA);
    const b = Number(line.dataset.paneB);
    const paneA = view.panes.find((p) => p.id === a);
    const paneB = view.panes.find((p) => p.id === b);
    const isFrontierPreview = Boolean(
      paneA && paneB && (
        (paneA.flooded && previewSet.has(b)) ||
        (paneB.flooded && previewSet.has(a))
      ),
    );
    line.dataset.preview = isFrontierPreview ? 'true' : 'false';
  }
}

function applyHintHighlights(root, hintTarget) {
  const ids = new Set(Array.isArray(hintTarget?.targetIds) ? hintTarget.targetIds : []);
  for (const el of root.querySelectorAll('[data-hint-target]')) {
    delete el.dataset.hintTarget;
  }
  for (const id of ids) {
    const target = root.querySelector(`#${CSS.escape(id)}`);
    if (target) target.dataset.hintTarget = 'true';
  }
}

function announceLive(root, ui, text) {
  const el = root.querySelector('#pf-aria-live');
  if (!el) return;
  ui.liveToggle = !ui.liveToggle;
  el.textContent = ui.liveToggle ? `${text}\u00a0` : text;
}

function buildSkeleton(container, view, ui) {
  container.innerHTML = '';

  const root = document.createElement('div');
  root.className = 'pf-root';
  root.dataset.solved = String(Boolean(view.solved));

  // Top compact HUD strip
  const hud = document.createElement('div');
  hud.className = 'pf-hud';

  const stats = document.createElement('div');
  stats.className = 'pf-stats';

  const movesPill = document.createElement('span');
  movesPill.id = 'pf-moves-pill';
  movesPill.className = 'pf-pill pf-pill--moves';

  const progressPill = document.createElement('span');
  progressPill.id = 'pf-progress-pill';
  progressPill.className = 'pf-pill pf-pill--progress';

  const progressTrack = document.createElement('div');
  progressTrack.className = 'pf-progress-track';
  progressTrack.setAttribute('aria-hidden', 'true');
  const progressFill = document.createElement('span');
  progressFill.id = 'pf-progress-fill';
  progressFill.className = 'pf-progress-fill';
  progressTrack.append(progressFill);

  stats.append(movesPill, progressPill, progressTrack);

  const statusLine = document.createElement('p');
  statusLine.id = 'pf-status';
  statusLine.className = 'pf-status';
  statusLine.dataset.dailyStatus = 'true';

  hud.append(stats, statusLine);

  // Inline hint bar
  const hintBox = document.createElement('div');
  hintBox.id = 'pf-hint-box';
  hintBox.className = 'pf-hint-box';
  hintBox.setAttribute('role', 'status');
  hintBox.setAttribute('aria-live', 'polite');
  hintBox.hidden = true;

  // Main Atelier Stained-Glass Window Frame
  const stageWrap = document.createElement('div');
  stageWrap.className = 'pf-stage-wrap';

  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: `0 0 ${view.viewBox.width} ${view.viewBox.height}`,
    class: 'pf-stage-svg',
    role: 'group',
    'aria-label': `Stained glass mosaic with ${view.totalPanes} panes`,
  });

  svg.append(buildPatternDefs(ui.suffix));

  // Dark recessed iron frame behind shards
  svg.append(
    svgEl('rect', {
      x: '4',
      y: '4',
      width: view.viewBox.width - 8,
      height: view.viewBox.height - 8,
      rx: '10',
      fill: '#142233',
      stroke: '#334e6b',
      'stroke-width': '2',
    }),
  );

  const panesLayer = svgEl('g', { class: 'pf-panes-layer' });
  const seamsLayer = svgEl('g', { class: 'pf-seams-layer', 'pointer-events': 'none' });
  const originLayer = svgEl('g', { class: 'pf-origin-layer', 'pointer-events': 'none' });

  for (const pane of view.panes) {
    const g = svgEl('g', {
      id: `pf-pane-${pane.id}`,
      class: 'pf-pane-group',
      'data-pane-id': pane.id,
      'data-focus-key': `pf-pane-${pane.id}`,
      role: 'button',
      tabindex: '0',
    });

    const poly = svgEl('polygon', {
      class: 'pf-pane-poly',
      points: pointsAttr(pane.points),
      fill: `url(#pf-pat-${pane.effectivePattern}-${ui.suffix})`,
    });

    const gloss = svgEl('polygon', {
      class: 'pf-pane-gloss',
      points: pointsAttr(pane.points),
      fill: `url(#pf-sheen-${ui.suffix})`,
      'pointer-events': 'none',
    });

    const flash = svgEl('polygon', {
      class: 'pf-pane-flash',
      points: pointsAttr(pane.points),
      'pointer-events': 'none',
    });

    g.append(poly, gloss, flash);

    const triggerPane = () => {
      const liveView = ui.view;
      const livePane = liveView?.panes?.find((p) => p.id === pane.id);
      if (!livePane || liveView.solved) return;
      if (livePane.flooded) {
        setDailyStatus(statusLine, 'That pane is already part of your unified island — pick a bordering glass pattern.');
        return;
      }
      if (!livePane.bordersRegion) {
        setDailyStatus(statusLine, 'Reach that shard first by flooding a neighboring pane touching your island.');
        return;
      }
      ui.ctx?.dispatch?.({ type: 'FLOOD', pattern: livePane.pattern });
    };

    g.addEventListener('click', triggerPane);
    g.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        triggerPane();
      }
    });
    g.addEventListener('pointerenter', () => {
      const livePane = ui.view?.panes?.find((p) => p.id === pane.id);
      if (livePane && livePane.bordersRegion && !ui.view.solved) {
        ui.previewPattern = livePane.pattern;
        applyPreviewHighlights(root, ui.view, livePane.pattern);
      }
    });
    g.addEventListener('pointerleave', () => {
      ui.previewPattern = null;
      applyPreviewHighlights(root, ui.view, null);
    });
    g.addEventListener('focus', () => {
      const livePane = ui.view?.panes?.find((p) => p.id === pane.id);
      if (livePane && livePane.bordersRegion && !ui.view.solved) {
        ui.previewPattern = livePane.pattern;
        applyPreviewHighlights(root, ui.view, livePane.pattern);
      }
    });
    g.addEventListener('blur', () => {
      ui.previewPattern = null;
      applyPreviewHighlights(root, ui.view, null);
    });

    panesLayer.append(g);
  }

  // Geometric lead seams between every adjacent pane pair
  const seams = buildSharedSeamSegments(view.panes);
  for (const seg of seams) {
    const line = svgEl('line', {
      class: 'pf-seam-line',
      x1: seg.p1[0],
      y1: seg.p1[1],
      x2: seg.p2[0],
      y2: seg.p2[1],
      'data-pane-a': seg.a,
      'data-pane-b': seg.b,
    });
    seamsLayer.append(line);
  }

  // Outer perimeter iron border frame
  svg.append(panesLayer, seamsLayer);
  svg.append(
    svgEl('rect', {
      x: '8',
      y: '8',
      width: view.viewBox.width - 16,
      height: view.viewBox.height - 16,
      rx: '6',
      fill: 'none',
      stroke: '#142030',
      'stroke-width': '5',
      'pointer-events': 'none',
    }),
  );

  // Brass compass-rose origin medallion anchored at origin centroid
  const originPane = view.panes.find((p) => p.id === view.originId) ?? view.panes[0];
  if (originPane) {
    const [ox, oy] = originPane.centroid;
    const med = svgEl('g', {
      class: 'pf-origin-medallion',
      transform: `translate(${ox} ${oy})`,
    });
    med.append(
      svgEl('circle', { r: '13', fill: '#0d1b2c', stroke: '#fde047', 'stroke-width': '2.4' }),
      svgEl('circle', { r: '9.5', fill: 'none', stroke: '#f59e0b', 'stroke-width': '1', 'stroke-opacity': '0.8' }),
      svgEl('polygon', {
        points: '0,-7.5 2.1,-2.1 7.5,0 2.1,2.1 0,7.5 -2.1,2.1 -7.5,0 -2.1,-2.1',
        fill: '#fef08a',
      }),
    );
    originLayer.append(med);
  }
  svg.append(originLayer);
  stageWrap.append(svg);

  // Pattern Swatch Dock (keys 1..N, >= 48x48 tactile buttons)
  const dockWrap = document.createElement('div');
  dockWrap.className = 'pf-dock-wrap';

  const dock = document.createElement('div');
  dock.className = 'pf-dock';
  dock.setAttribute('role', 'group');
  dock.setAttribute('aria-label', 'Choose glass pattern to flood');

  for (let i = 0; i < view.paletteCount; i += 1) {
    const meta = PATTERN_PALETTE[i];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = `pf-swatch-${i}`;
    btn.className = 'pf-swatch-btn';
    btn.dataset.pattern = String(i);
    btn.dataset.focusKey = `pf-swatch-${i}`;

    const icon = createSwatchMiniSvg(i, ui.suffix);
    const labelWrap = document.createElement('span');
    labelWrap.className = 'pf-swatch-labels';

    const nameEl = document.createElement('span');
    nameEl.className = 'pf-swatch-name';
    nameEl.textContent = meta.name;

    const metaEl = document.createElement('span');
    metaEl.className = 'pf-swatch-meta';

    labelWrap.append(nameEl, metaEl);

    const keyHint = document.createElement('kbd');
    keyHint.className = 'pf-swatch-key';
    keyHint.textContent = meta.key;

    btn.append(icon, labelWrap, keyHint);

    btn.addEventListener('click', () => {
      if (!ui.view || ui.view.solved) return;
      ui.ctx?.dispatch?.({ type: 'FLOOD', pattern: i });
    });
    btn.addEventListener('pointerenter', () => {
      if (!ui.view || ui.view.solved) return;
      ui.previewPattern = i;
      applyPreviewHighlights(root, ui.view, i);
    });
    btn.addEventListener('pointerleave', () => {
      ui.previewPattern = null;
      applyPreviewHighlights(root, ui.view, null);
    });
    btn.addEventListener('focus', () => {
      if (!ui.view || ui.view.solved) return;
      ui.previewPattern = i;
      applyPreviewHighlights(root, ui.view, i);
    });
    btn.addEventListener('blur', () => {
      ui.previewPattern = null;
      applyPreviewHighlights(root, ui.view, null);
    });

    dock.append(btn);
  }

  const keyCaption = document.createElement('p');
  keyCaption.className = 'pf-key-caption';
  keyCaption.textContent = 'Tap any pattern swatch (keys 1–' + view.paletteCount + ') or click a bordering glass pane directly.';

  dockWrap.append(dock, keyCaption);

  const liveRegion = document.createElement('div');
  liveRegion.id = 'pf-aria-live';
  liveRegion.className = 'pf-sr-only';
  liveRegion.setAttribute('aria-live', 'polite');

  root.append(hud, hintBox, stageWrap, dockWrap, liveRegion);
  container.append(root);

  // Scoped keyboard shortcuts (digits 1..paletteCount)
  if (ui.keyHandler) {
    document.removeEventListener('keydown', ui.keyHandler);
  }
  ui.keyHandler = (event) => {
    if (!root.isConnected || !ui.view || ui.view.solved) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const tag = event.target?.tagName?.toLowerCase?.();
    if (tag === 'input' || tag === 'textarea' || event.target?.isContentEditable) return;
    if (document.querySelector('dialog[open]') || document.getElementById('daily-opener-modal')?.hidden === false) return;
    const digit = Number(event.key);
    if (Number.isInteger(digit) && digit >= 1 && digit <= ui.view.paletteCount) {
      event.preventDefault();
      ui.ctx?.dispatch?.({ type: 'FLOOD', pattern: digit - 1 });
    }
  };
  document.addEventListener('keydown', ui.keyHandler);
}

function syncDom(container, view, ctx, ui) {
  const root = container.querySelector('.pf-root');
  if (!root) return;

  root.dataset.solved = String(Boolean(view.solved));
  const moveChanged = ui.lastMoves >= 0 && view.moves !== ui.lastMoves;
  const moveAdvanced = ui.lastMoves >= 0 && view.moves > ui.lastMoves;
  ui.lastMoves = view.moves;
  if (moveChanged) {
    ui.previewPattern = null;
    if (typeof document !== 'undefined' && root.contains(document.activeElement) && document.activeElement.classList?.contains('pf-pane-group')) {
      document.activeElement.blur();
    }
  }

  // Update HUD pills & progress bar
  const movesPill = root.querySelector('#pf-moves-pill');
  const progressPill = root.querySelector('#pf-progress-pill');
  const progressFill = root.querySelector('#pf-progress-fill');
  const statusLine = root.querySelector('#pf-status');

  if (movesPill) {
    movesPill.textContent = `Floods: ${view.moves} · Par ${view.par}`;
    movesPill.dataset.overPar = String(view.moves > view.par);
  }
  if (progressPill) {
    progressPill.textContent = `${view.floodedCount} / ${view.totalPanes} panes`;
  }
  if (progressFill) {
    progressFill.style.width = `${Math.round((view.floodedCount / Math.max(1, view.totalPanes)) * 100)}%`;
  }
  if (statusLine && view.statusMessage) {
    setDailyStatus(statusLine, view.statusMessage);
  }

  // Inline hint slot (match-runner passes ctx.activeHint = { text, target })
  const activeHint = !ctx?.complete ? (ctx?.activeHint ?? null) : null;
  const activeHintText = activeHint?.text
    ? String(activeHint.text).trim()
    : (!ctx?.complete && ctx?.hintText ? String(ctx.hintText).trim() : '');
  const activeHintTarget = activeHint?.target ?? (!ctx?.complete ? (ctx?.hintTarget ?? null) : null);

  const hintBox = root.querySelector('#pf-hint-box');
  if (hintBox) {
    if (activeHintText) {
      hintBox.hidden = false;
      hintBox.textContent = activeHintText;
    } else {
      hintBox.hidden = true;
      hintBox.textContent = '';
    }
  }

  // Update Voronoi glass panes
  const paneById = new Map(view.panes.map((p) => [p.id, p]));
  for (const g of root.querySelectorAll('.pf-pane-group')) {
    const id = Number(g.dataset.paneId);
    const pane = paneById.get(id);
    if (!pane) continue;

    const poly = g.querySelector('.pf-pane-poly');
    if (poly) {
      poly.setAttribute('fill', `url(#pf-pat-${pane.effectivePattern}-${ui.suffix})`);
    }

    const patMeta = PATTERN_PALETTE[pane.effectivePattern] ?? PATTERN_PALETTE[0];
    g.dataset.flooded = String(pane.flooded);
    g.dataset.border = String(pane.bordersRegion);
    g.dataset.pattern = String(pane.effectivePattern);

    if (pane.flooded) {
      g.setAttribute('aria-label', `Pane ${id + 1}, unified ${patMeta.name}`);
    } else if (pane.bordersRegion) {
      g.setAttribute('aria-label', `Bordering pane ${id + 1}, ${patMeta.name}. Activate to flood.`);
    } else {
      g.setAttribute('aria-label', `Distant pane ${id + 1}, ${patMeta.name}.`);
    }

    // BFS-staggered wavefront flash when a flood move just absorbed panes
    g.classList.remove('pf-wave-flash');
    if (moveAdvanced && pane.newlyAbsorbed && !ctx?.reducedMotion) {
      const hop = Math.max(1, pane.waveHop ?? 1);
      g.style.setProperty('--pf-hop-ms', `${(hop - 1) * 90}ms`);
      void g.getBoundingClientRect();
      g.classList.add('pf-wave-flash');
    } else {
      g.style.removeProperty('--pf-hop-ms');
    }
  }

  if (moveAdvanced && ui.waveTimer) {
    clearTimeout(ui.waveTimer);
    ui.waveTimer = null;
  }
  if (moveAdvanced) {
    ui.waveTimer = setTimeout(() => {
      for (const g of root.querySelectorAll('.pf-wave-flash')) {
        g.classList.remove('pf-wave-flash');
      }
    }, 520);
  }

  // Update physical lead seams: internal merged seams soften cleanly!
  for (const line of root.querySelectorAll('.pf-seam-line')) {
    const a = paneById.get(Number(line.dataset.paneA));
    const b = paneById.get(Number(line.dataset.paneB));
    if (!a || !b) continue;
    const bothFlooded = a.flooded && b.flooded;
    const isFrontier = a.flooded !== b.flooded;
    line.dataset.fused = String(bothFlooded);
    line.dataset.frontier = String(isFrontier);
  }

  // Update Pattern Swatch Dock
  const borderSet = new Set(view.borderPatterns ?? []);
  for (let i = 0; i < view.paletteCount; i += 1) {
    const btn = root.querySelector(`#pf-swatch-${i}`);
    if (!btn) continue;
    const meta = PATTERN_PALETTE[i];
    const isActive = view.currentPattern === i;
    const canFlood = !view.solved && !isActive && borderSet.has(i);
    const gain = canFlood ? computeDirectGain(view, i) : 0;

    btn.disabled = !canFlood;
    btn.dataset.active = String(isActive);
    btn.dataset.available = String(canFlood);
    btn.setAttribute('aria-pressed', String(isActive));

    const metaEl = btn.querySelector('.pf-swatch-meta');
    if (metaEl) {
      if (isActive) {
        metaEl.textContent = 'Current';
      } else if (canFlood) {
        metaEl.textContent = 'Bordering';
      } else {
        metaEl.textContent = 'No border';
      }
    }
    btn.setAttribute(
      'aria-label',
      isActive
        ? `${meta.name}, current island pattern`
        : canFlood
          ? `Flood ${meta.name}, touches your island`
          : `${meta.name}, no bordering panes`,
    );
  }

  applyPreviewHighlights(root, view, ui.previewPattern);
  applyHintHighlights(root, activeHintTarget);

  if (moveAdvanced && view.lastWave) {
    const patName = PATTERN_PALETTE[view.lastWave.pattern]?.name ?? 'pattern';
    const count = view.lastWave.absorbedIds.length;
    announceLive(
      root,
      ui,
      view.solved
        ? `Flooded ${patName}. All ${view.totalPanes} panes unified in ${view.moves} floods!`
        : `Flooded ${patName}, merged ${count} ${count === 1 ? 'pane' : 'panes'}. ${view.floodedCount} of ${view.totalPanes} unified.`,
    );
  }
}

export function renderPlayfield(container, view, ctx) {
  const ui = getUiState(container);
  ui.ctx = ctx;
  ui.view = view;
  ui.lastPackId = view.packId;
  ui.lastMoves = view.moves;
  ui.previewPattern = null;
  buildSkeleton(container, view, ui);
  syncDom(container, view, ctx, ui);
}

export function updatePlayfield(container, view, ctx) {
  const ui = getUiState(container);
  ui.ctx = ctx;
  ui.view = view;
  if (ui.lastPackId !== view.packId || !container.querySelector('.pf-root')) {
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
  if (ui.waveTimer) {
    clearTimeout(ui.waveTimer);
    ui.waveTimer = null;
  }
  ui.ctx = null;
  ui.view = null;
}
