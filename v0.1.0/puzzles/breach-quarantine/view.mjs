import { iconSvg } from './icon.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';
const UI_STATE_BY_CONTAINER = new WeakMap();

function getUiState(container) {
  let state = UI_STATE_BY_CONTAINER.get(container);
  if (!state) {
    state = {
      isAnimating: false,
      lastPackId: null,
      lastRows: 0,
      lastCols: 0,
      liveToggle: false,
      latestView: null,
      resizeAbort: null,
    };
    UI_STATE_BY_CONTAINER.set(container, state);
  }
  return state;
}

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, val] of Object.entries(attrs)) {
    if (val !== undefined && val !== null) {
      el.setAttribute(key, String(val));
    }
  }
  return el;
}

function buildMarkerSvg(kind, className = 'bq-marker-svg') {
  const svg = svgEl('svg', {
    class: className,
    viewBox: '0 0 24 24',
    'aria-hidden': 'true',
    focusable: 'false',
  });

  if (kind === 'red-start') {
    svg.append(
      svgEl('polygon', {
        points: '12,2 21,12 12,22 3,12',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '2.1',
        'stroke-linejoin': 'round',
      }),
      svgEl('path', {
        d: 'M8.5 8.5 L15.5 15.5 M15.5 8.5 L8.5 15.5',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '2.2',
        'stroke-linecap': 'round',
      }),
    );
  } else if (kind === 'green-start') {
    svg.append(
      svgEl('circle', {
        cx: '12',
        cy: '12',
        r: '8.5',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '2.1',
      }),
      svgEl('path', {
        d: 'M8 12.2 L11 15.2 L16.5 9.2',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '2.3',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      }),
    );
  } else if (kind === 'relay') {
    svg.append(
      svgEl('polygon', {
        points: '13.5,2.5 5.5,13.5 11.5,13.5 10.5,21.5 18.5,10.5 12.5,10.5',
        fill: 'currentColor',
      }),
    );
  } else if (kind === 'safe') {
    svg.append(
      svgEl('polygon', {
        points: '12,2.5 14.9,8.4 21.4,9.3 16.7,13.9 17.8,20.4 12,17.3 6.2,20.4 7.3,13.9 2.6,9.3 9.1,8.4',
        fill: 'currentColor',
      }),
    );
  } else if (kind === 'gate') {
    svg.append(
      svgEl('rect', {
        x: '4',
        y: '5',
        width: '16',
        height: '14',
        rx: '2.5',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '2',
      }),
      svgEl('path', {
        class: 'bq-gate-bars',
        d: 'M9 5 V19 M15 5 V19 M4 12 H20',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': '1.9',
        'stroke-linecap': 'round',
      }),
    );
  }
  return svg;
}

function buildWaveCueSvg() {
  const svg = svgEl('svg', {
    class: 'bq-wave-cue-svg',
    viewBox: '0 0 12 12',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  svg.append(
    svgEl('path', {
      class: 'bq-cue-red-path',
      d: 'M2.5 2.5 L9.5 9.5 M9.5 2.5 L2.5 9.5',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '2',
      'stroke-linecap': 'round',
    }),
    svgEl('path', {
      class: 'bq-cue-green-path',
      d: 'M2.2 6.4 L4.8 9 L9.8 3.2',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '2',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }),
  );
  return svg;
}

function createSvgElement(svgMarkup, className) {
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

function announceLive(root, ui, message) {
  const region = root.querySelector('#bq-aria-live');
  if (!region) return;
  ui.liveToggle = !ui.liveToggle;
  region.textContent = ui.liveToggle ? `${message}\u00A0` : message;
}

function describeEdgeLabel(edge, gateOpen = false) {
  if (edge.kind === 'perm') {
    return `Permanent wall between row ${edge.a.r} col ${edge.a.c} and row ${edge.b.r} col ${edge.b.c}`;
  }
  if (edge.kind === 'gate') {
    return `Security gate between row ${edge.a.r} col ${edge.a.c} and row ${edge.b.r} col ${edge.b.c}, ${gateOpen ? 'open' : 'locked'}`;
  }
  return `Wall between row ${edge.a.r} col ${edge.a.c} and row ${edge.b.r} col ${edge.b.c}`;
}

function describeTileRole(roleKind) {
  if (roleKind === 'red-start') return 'Red breach start';
  if (roleKind === 'green-start') return 'Green patch start';
  if (roleKind === 'relay') return 'Power relay';
  if (roleKind === 'safe') return 'Safe target';
  return 'Empty node';
}

function updateTileAriaLabel(tile) {
  const r = tile.dataset.row;
  const c = tile.dataset.col;
  const base = `Row ${r} col ${c}, ${describeTileRole(tile.dataset.role)}`;
  const states = [];
  if (tile.dataset.wave === 'red') states.push('Red breach wave');
  else if (tile.dataset.wave === 'green') states.push('Green patch wave');
  if (tile.dataset.relayLit === 'true') states.push('relay lit');
  if (tile.dataset.shielded === 'true') states.push('shielded');
  if (tile.dataset.contained === 'true') states.push('contained');
  if (tile.dataset.breachFail === 'true') states.push('breached');
  tile.setAttribute('aria-label', states.length > 0 ? `${base}, ${states.join(', ')}` : base);
}

function getGridGeometry(rows, cols, containerWidth = 360) {
  const desktop = containerWidth >= 560;
  if (desktop) {
    const cell = cols >= 5 ? 72 : cols === 4 ? 76 : 82;
    const gap = 18;
    return { cell, gap };
  }
  // Mobile (360px..559px): fits cleanly inside 360px with <= 332px grid well
  const cell = cols >= 5 ? 50 : cols === 4 ? 64 : 74;
  const gap = cols >= 5 ? 16 : cols === 4 ? 18 : 16;
  return { cell, gap };
}

function applyGeometryVars(gridEl, rows, cols, containerWidth) {
  const { cell, gap } = getGridGeometry(rows, cols, containerWidth);
  gridEl.style.setProperty('--bq-cell', `${cell}px`);
  gridEl.style.setProperty('--bq-gap', `${gap}px`);
  gridEl.style.setProperty('--bq-rows', String(rows));
  gridEl.style.setProperty('--bq-cols', String(cols));
  const totalW = cols * cell + (cols - 1) * gap;
  const totalH = rows * cell + (rows - 1) * gap;
  gridEl.style.width = `${totalW}px`;
  gridEl.style.height = `${totalH}px`;
  return { cell, gap };
}

function buildSkeleton(container, view, ctx) {
  container.innerHTML = '';
  const ui = getUiState(container);
  ui.isAnimating = false;
  ui.lastPackId = view.packId;
  ui.lastRows = view.rows;
  ui.lastCols = view.cols;
  ui.latestView = view;

  const root = document.createElement('div');
  root.className = 'bq-root';
  root.dataset.animating = 'false';

  const liveRegion = document.createElement('div');
  liveRegion.id = 'bq-aria-live';
  liveRegion.className = 'bq-sr-only';
  liveRegion.setAttribute('role', 'status');
  liveRegion.setAttribute('aria-live', 'polite');
  liveRegion.setAttribute('aria-atomic', 'true');

  // Borderless integrated top bar: emblem + Walls: X/Y · Par P + borderless SVG symbol key
  const topbar = document.createElement('div');
  topbar.className = 'bq-topbar';

  const crestGroup = document.createElement('div');
  crestGroup.className = 'bq-crest-group';
  const crest = createSvgElement(iconSvg, 'bq-crest');
  const budgetLabel = document.createElement('span');
  budgetLabel.className = 'bq-budget-label';
  budgetLabel.id = 'bq-walls-label';
  crestGroup.append(crest, budgetLabel);

  const legend = document.createElement('div');
  legend.className = 'bq-legend';
  legend.setAttribute('aria-label', 'Grid symbols');
  const legendItems = [
    { kind: 'red-start', cls: 'bq-leg-red', text: 'Breach' },
    { kind: 'green-start', cls: 'bq-leg-green', text: 'Patch' },
    { kind: 'relay', cls: 'bq-leg-relay', text: 'Relay' },
    { kind: 'gate', cls: 'bq-leg-gate', text: 'Gate' },
    { kind: 'safe', cls: 'bq-leg-safe', text: 'Safe' },
  ];
  for (const item of legendItems) {
    const span = document.createElement('span');
    span.className = `bq-legend-item ${item.cls}`;
    const g = document.createElement('span');
    g.className = 'bq-legend-glyph';
    g.setAttribute('aria-hidden', 'true');
    g.append(buildMarkerSvg(item.kind, 'bq-legend-svg'));
    const t = document.createElement('span');
    t.textContent = item.text;
    span.append(g, t);
    legend.append(span);
  }

  topbar.append(crestGroup, legend);

  // Blueprint-teal / midnight-cyan tactical network matrix
  const boardStage = document.createElement('div');
  boardStage.className = 'bq-board-stage';

  const gridWell = document.createElement('div');
  gridWell.className = 'bq-grid-well';

  const colAxis = document.createElement('div');
  colAxis.className = 'bq-col-axis';
  colAxis.setAttribute('aria-hidden', 'true');

  const gridRowWrap = document.createElement('div');
  gridRowWrap.className = 'bq-grid-row-wrap';

  const rowAxis = document.createElement('div');
  rowAxis.className = 'bq-row-axis';
  rowAxis.setAttribute('aria-hidden', 'true');

  const grid = document.createElement('div');
  grid.className = 'bq-grid';
  grid.id = 'bq-grid';
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', `${view.rows} by ${view.cols} containment grid`);

  const widthHint = typeof window !== 'undefined' ? window.innerWidth : 900;
  const { cell, gap } = applyGeometryVars(grid, view.rows, view.cols, widthHint);

  for (let c = 1; c <= view.cols; c += 1) {
    const lbl = document.createElement('span');
    lbl.className = 'bq-axis-label bq-axis-col';
    lbl.textContent = `C${c}`;
    lbl.style.width = `${cell}px`;
    colAxis.append(lbl);
  }
  colAxis.style.gap = `${gap}px`;

  for (let r = 1; r <= view.rows; r += 1) {
    const lbl = document.createElement('span');
    lbl.className = 'bq-axis-label bq-axis-row';
    lbl.textContent = `R${r}`;
    lbl.style.height = `${cell}px`;
    rowAxis.append(lbl);
  }
  rowAxis.style.gap = `${gap}px`;

  const redSet = new Set(view.redStarts);
  const greenSet = new Set(view.greenStarts);
  const relaySet = new Set(view.relays);
  const safeSet = new Set(view.safes);

  // Render tiles
  for (let r = 1; r <= view.rows; r += 1) {
    for (let c = 1; c <= view.cols; c += 1) {
      const key = `${r},${c}`;
      const tile = document.createElement('div');
      tile.className = 'bq-tile';
      tile.dataset.tile = key;
      tile.dataset.row = String(r);
      tile.dataset.col = String(c);
      tile.setAttribute('role', 'img');
      tile.style.left = `${(c - 1) * (cell + gap)}px`;
      tile.style.top = `${(r - 1) * (cell + gap)}px`;
      tile.style.width = `${cell}px`;
      tile.style.height = `${cell}px`;

      let roleKind = 'empty';
      if (redSet.has(key)) roleKind = 'red-start';
      else if (greenSet.has(key)) roleKind = 'green-start';
      else if (relaySet.has(key)) roleKind = 'relay';
      else if (safeSet.has(key)) roleKind = 'safe';
      tile.dataset.role = roleKind;
      updateTileAriaLabel(tile);

      const glyph = document.createElement('span');
      glyph.className = 'bq-tile-glyph';
      glyph.setAttribute('aria-hidden', 'true');
      if (roleKind !== 'empty') {
        glyph.append(buildMarkerSvg(roleKind, 'bq-tile-svg'));
      }

      const waveCue = document.createElement('span');
      waveCue.className = 'bq-wave-cue';
      waveCue.setAttribute('aria-hidden', 'true');
      waveCue.append(buildWaveCueSvg());

      const badge = document.createElement('span');
      badge.className = 'bq-tile-badge';
      badge.hidden = true;

      tile.append(glyph, waveCue, badge);
      grid.append(tile);
    }
  }

  // Render edges (permanent walls, gates, and interactive >= 44x44px hit buttons)
  for (const edge of view.edges) {
    const isHoriz = edge.orientation === 'h';
    const cx = isHoriz
      ? (edge.a.c - 0.5) * cell + (edge.a.c - 1) * gap
      : edge.a.c * cell + (edge.a.c - 0.5) * gap;
    const cy = isHoriz
      ? edge.a.r * cell + (edge.a.r - 0.5) * gap
      : (edge.a.r - 0.5) * cell + (edge.a.r - 1) * gap;

    if (edge.kind === 'open') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `bq-edge-btn bq-edge-${edge.orientation}`;
      btn.dataset.edgeId = edge.id;
      btn.dataset.focusKey = `edge-${edge.id}`;
      btn.dataset.orientation = edge.orientation;
      btn.dataset.placed = String(Boolean(edge.placed));
      btn.dataset.state = edge.placed ? 'placed' : 'open';
      btn.setAttribute('aria-pressed', String(Boolean(edge.placed)));
      btn.setAttribute('aria-label', describeEdgeLabel(edge));
      btn.style.setProperty('--bq-cx', `${cx}px`);
      btn.style.setProperty('--bq-cy', `${cy}px`);

      const beam = document.createElement('span');
      beam.className = 'bq-edge-beam';
      beam.setAttribute('aria-hidden', 'true');

      const hintTag = document.createElement('span');
      hintTag.className = 'bq-edge-hint-tag';
      hintTag.hidden = true;
      hintTag.textContent = 'HINT';

      btn.append(beam, hintTag);
      grid.append(btn);
    } else {
      const fixed = document.createElement('div');
      fixed.className = `bq-edge-fixed bq-edge-${edge.orientation}`;
      fixed.dataset.edgeId = edge.id;
      fixed.dataset.edgeKind = edge.kind;
      fixed.setAttribute('role', 'img');
      fixed.setAttribute('aria-label', describeEdgeLabel(edge, false));
      fixed.style.setProperty('--bq-cx', `${cx}px`);
      fixed.style.setProperty('--bq-cy', `${cy}px`);
      if (edge.kind === 'gate') {
        fixed.dataset.gateOpen = 'false';
        const gateGlyph = document.createElement('span');
        gateGlyph.className = 'bq-gate-glyph';
        gateGlyph.setAttribute('aria-hidden', 'true');
        gateGlyph.append(buildMarkerSvg('gate', 'bq-gate-svg'));
        fixed.append(gateGlyph);
      }
      grid.append(fixed);
    }
  }

  gridRowWrap.append(rowAxis, grid);
  gridWell.append(colAxis, gridRowWrap);
  boardStage.append(gridWell);

  // Action bar directly below grid (statusBanner intentionally has NO aria-live so tick text never spams SRs)
  const actionBar = document.createElement('div');
  actionBar.className = 'bq-action-bar';

  const runBtn = document.createElement('button');
  runBtn.type = 'button';
  runBtn.id = 'bq-run-waves-btn';
  runBtn.className = 'bq-run-btn';
  runBtn.dataset.focusKey = 'run-waves';
  runBtn.textContent = 'Run Waves';

  const statusBanner = document.createElement('p');
  statusBanner.id = 'bq-status-banner';
  statusBanner.className = 'bq-status-banner';

  actionBar.append(runBtn, statusBanner);

  const inlineHint = document.createElement('p');
  inlineHint.id = 'bq-inline-hint';
  inlineHint.className = 'bq-inline-hint';
  inlineHint.setAttribute('role', 'status');
  inlineHint.hidden = true;

  root.append(liveRegion, topbar, boardStage, actionBar, inlineHint);
  container.append(root);

  wireEvents(container, root, ctx);

  if (typeof window !== 'undefined') {
    ui.resizeAbort?.abort();
    const ac = new AbortController();
    ui.resizeAbort = ac;
    window.addEventListener(
      'resize',
      () => {
        if (!container.isConnected) {
          ac.abort();
          return;
        }
        const currentRoot = container.querySelector('.bq-root');
        if (currentRoot && ui.latestView) {
          repositionGeometry(currentRoot, ui.latestView);
        }
      },
      { signal: ac.signal },
    );
  }
}

function getLatestCtx(container, fallbackCtx) {
  return container.__bqCtx ?? fallbackCtx;
}

function findNearestEdgeInDirection(root, currentBtn, key) {
  const buttons = [...root.querySelectorAll('.bq-edge-btn')];
  if (buttons.length <= 1) return null;
  const curRect = currentBtn.getBoundingClientRect();
  const curX = curRect.left + curRect.width / 2;
  const curY = curRect.top + curRect.height / 2;

  let best = null;
  let bestScore = Infinity;

  for (const cand of buttons) {
    if (cand === currentBtn) continue;
    const r = cand.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const dx = x - curX;
    const dy = y - curY;

    let valid = false;
    let primary = 0;
    let secondary = 0;
    if (key === 'ArrowRight' && dx > 4) {
      valid = true;
      primary = dx;
      secondary = Math.abs(dy);
    } else if (key === 'ArrowLeft' && dx < -4) {
      valid = true;
      primary = -dx;
      secondary = Math.abs(dy);
    } else if (key === 'ArrowDown' && dy > 4) {
      valid = true;
      primary = dy;
      secondary = Math.abs(dx);
    } else if (key === 'ArrowUp' && dy < -4) {
      valid = true;
      primary = -dy;
      secondary = Math.abs(dx);
    }
    if (!valid) continue;
    const score = primary + secondary * 1.8;
    if (score < bestScore) {
      bestScore = score;
      best = cand;
    }
  }
  return best;
}

function wireEvents(container, root, initialCtx) {
  container.__bqCtx = initialCtx;

  root.addEventListener('click', (event) => {
    const ui = getUiState(container);
    const ctx = getLatestCtx(container, initialCtx);
    if (ui.isAnimating) return;

    const runBtn = event.target.closest('#bq-run-waves-btn');
    if (runBtn) {
      if (ctx.complete) return;
      ctx.dispatch({ type: 'RUN_WAVES' });
      return;
    }

    if (ctx.complete) return;

    const edgeBtn = event.target.closest('.bq-edge-btn');
    if (edgeBtn) {
      const edgeId = edgeBtn.dataset.edgeId;
      if (!edgeId) return;
      ctx.dispatch({ type: 'TOGGLE_WALL', edgeId });
    }
  });

  root.addEventListener('keydown', (event) => {
    const ui = getUiState(container);
    if (ui.isAnimating) return;
    const edgeBtn = event.target.closest('.bq-edge-btn');
    if (!edgeBtn) return;

    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
      const next = findNearestEdgeInDirection(root, edgeBtn, event.key);
      if (next) {
        event.preventDefault();
        next.focus({ preventScroll: true });
      }
    }
  });
}

function repositionGeometry(root, view) {
  const grid = root.querySelector('#bq-grid');
  if (!grid) return;
  const widthHint = typeof window !== 'undefined' ? window.innerWidth : 900;
  const { cell, gap } = applyGeometryVars(grid, view.rows, view.cols, widthHint);

  const colAxis = root.querySelector('.bq-col-axis');
  if (colAxis) {
    colAxis.style.gap = `${gap}px`;
    for (const lbl of colAxis.querySelectorAll('.bq-axis-col')) {
      lbl.style.width = `${cell}px`;
    }
  }
  const rowAxis = root.querySelector('.bq-row-axis');
  if (rowAxis) {
    rowAxis.style.gap = `${gap}px`;
    for (const lbl of rowAxis.querySelectorAll('.bq-axis-row')) {
      lbl.style.height = `${cell}px`;
    }
  }

  for (const tile of grid.querySelectorAll('.bq-tile')) {
    const r = Number(tile.dataset.row);
    const c = Number(tile.dataset.col);
    tile.style.left = `${(c - 1) * (cell + gap)}px`;
    tile.style.top = `${(r - 1) * (cell + gap)}px`;
    tile.style.width = `${cell}px`;
    tile.style.height = `${cell}px`;
  }

  for (const edge of view.edges) {
    const isHoriz = edge.orientation === 'h';
    const cx = isHoriz
      ? (edge.a.c - 0.5) * cell + (edge.a.c - 1) * gap
      : edge.a.c * cell + (edge.a.c - 0.5) * gap;
    const cy = isHoriz
      ? edge.a.r * cell + (edge.a.r - 0.5) * gap
      : (edge.a.r - 0.5) * cell + (edge.a.r - 1) * gap;
    const el = grid.querySelector(`[data-edge-id="${edge.id}"]`);
    if (el) {
      el.style.setProperty('--bq-cx', `${cx}px`);
      el.style.setProperty('--bq-cy', `${cy}px`);
    }
  }
}

function clearWaveOverlays(root, view = null) {
  root.classList.remove('bq-solve-wave', 'bq-reduced-settle');
  for (const tile of root.querySelectorAll('.bq-tile')) {
    delete tile.dataset.wave;
    delete tile.dataset.waveNew;
    delete tile.dataset.relayLit;
    delete tile.dataset.shielded;
    delete tile.dataset.breachFail;
    delete tile.dataset.leakPath;
    delete tile.dataset.contained;
    updateTileAriaLabel(tile);
  }
  const edgeMap = view ? new Map(view.edges.map((e) => [e.id, e])) : null;
  for (const gate of root.querySelectorAll('.bq-edge-fixed[data-edge-kind="gate"]')) {
    gate.dataset.gateOpen = 'false';
    const edge = edgeMap?.get(gate.dataset.edgeId);
    if (edge) {
      gate.setAttribute('aria-label', describeEdgeLabel(edge, false));
    }
  }
  for (const edgeBtn of root.querySelectorAll('.bq-edge-btn')) {
    delete edgeBtn.dataset.deflecting;
    delete edgeBtn.dataset.leakEdge;
  }
}

function applyLeakPathHighlight(root, sim) {
  if (!sim || sim.won) return;
  for (const tileKey of sim.leakPathTiles ?? []) {
    const el = root.querySelector(`.bq-tile[data-tile="${tileKey}"]`);
    if (el) el.dataset.leakPath = 'true';
  }
  for (const edgeId of sim.leakPathEdges ?? []) {
    const edgeEl = root.querySelector(`.bq-edge-btn[data-edge-id="${edgeId}"]`);
    if (edgeEl) edgeEl.dataset.leakEdge = 'true';
  }
}

function applyStaticBoardState(root, view) {
  repositionGeometry(root, view);

  const labelEl = root.querySelector('#bq-walls-label');
  if (labelEl) {
    labelEl.textContent = `Walls: ${view.wallsPlaced}/${view.wallBudget} · Par ${view.par}`;
  }

  const edgeMap = new Map(view.edges.map((e) => [e.id, e]));
  for (const edgeBtn of root.querySelectorAll('.bq-edge-btn')) {
    const id = edgeBtn.dataset.edgeId;
    const edge = edgeMap.get(id);
    const placed = Boolean(edge?.placed);
    edgeBtn.dataset.placed = String(placed);
    edgeBtn.dataset.state = placed ? 'placed' : 'open';
    edgeBtn.setAttribute('aria-pressed', String(placed));
    if (edge) {
      edgeBtn.setAttribute('aria-label', describeEdgeLabel(edge));
    }
    edgeBtn.disabled = Boolean(view.solved);
  }

  const runBtn = root.querySelector('#bq-run-waves-btn');
  if (runBtn) {
    runBtn.disabled = Boolean(view.solved);
    runBtn.textContent = view.solved ? 'Contained ★' : 'Run Waves';
  }

  clearWaveOverlays(root, view);

  const statusBanner = root.querySelector('#bq-status-banner');
  const sim = view.simulation;
  if (!sim) {
    if (statusBanner) {
      statusBanner.textContent = view.wallsPlaced === 0
        ? 'Tap boundaries between tiles to place barrier walls, then Run Waves.'
        : `${view.wallsPlaced} of ${view.wallBudget} walls placed — press Run Waves to test containment.`;
      statusBanner.dataset.tone = 'pending';
    }
    return;
  }

  // Paint final wave spread from simulation
  const lastTick = sim.ticks[sim.ticks.length - 1];
  if (lastTick) {
    paintTickFrame(root, lastTick, view);
  }
  if (sim.won) {
    for (const safeKey of view.safes) {
      const safeTile = root.querySelector(`.bq-tile[data-tile="${safeKey}"]`);
      if (safeTile) {
        safeTile.dataset.contained = 'true';
        updateTileAriaLabel(safeTile);
      }
    }
    if (statusBanner) {
      statusBanner.textContent = 'CONTAINED ★';
      statusBanner.dataset.tone = 'solved';
    }
  } else {
    if (sim.failTile) {
      const failEl = root.querySelector(`.bq-tile[data-tile="${sim.failTile}"]`);
      if (failEl) {
        failEl.dataset.breachFail = 'true';
        updateTileAriaLabel(failEl);
      }
    }
    applyLeakPathHighlight(root, sim);
    if (statusBanner) {
      statusBanner.textContent = sim.failReason ?? 'Containment failed — adjust barriers and retry.';
      statusBanner.dataset.tone = 'warn';
    }
  }
}

function paintTickFrame(root, tick, view) {
  const redSet = new Set(tick.redTiles ?? []);
  const greenSet = new Set(tick.greenTiles ?? []);
  const redNewSet = new Set(tick.redNew ?? []);
  const greenNewSet = new Set(tick.greenNew ?? []);
  const relaySet = new Set(view.relays ?? []);
  const shieldedSet = new Set(tick.shieldedTiles ?? []);
  const blockedSet = new Set(tick.blockedHits ?? []);
  const edgeMap = new Map(view.edges.map((e) => [e.id, e]));

  for (const tile of root.querySelectorAll('.bq-tile')) {
    const key = tile.dataset.tile;
    if (redSet.has(key)) {
      tile.dataset.wave = 'red';
    } else if (greenSet.has(key)) {
      tile.dataset.wave = 'green';
    } else {
      delete tile.dataset.wave;
    }

    if (redNewSet.has(key) || greenNewSet.has(key)) {
      tile.dataset.waveNew = 'true';
    } else {
      delete tile.dataset.waveNew;
    }

    if (tick.relayLit && relaySet.has(key)) {
      tile.dataset.relayLit = 'true';
    } else {
      delete tile.dataset.relayLit;
    }

    if (shieldedSet.has(key)) {
      tile.dataset.shielded = 'true';
    } else {
      delete tile.dataset.shielded;
    }
    updateTileAriaLabel(tile);
  }

  for (const gate of root.querySelectorAll('.bq-edge-fixed[data-edge-kind="gate"]')) {
    const open = Boolean(tick.gateOpened);
    gate.dataset.gateOpen = String(open);
    const edge = edgeMap.get(gate.dataset.edgeId);
    if (edge) {
      gate.setAttribute('aria-label', describeEdgeLabel(edge, open));
    }
  }

  for (const edgeBtn of root.querySelectorAll('.bq-edge-btn')) {
    if (blockedSet.has(edgeBtn.dataset.edgeId)) {
      edgeBtn.dataset.deflecting = 'true';
    } else {
      delete edgeBtn.dataset.deflecting;
    }
  }
}

function applyActiveHint(root, ctx) {
  for (const edgeBtn of root.querySelectorAll('.bq-edge-btn')) {
    delete edgeBtn.dataset.hintTarget;
    const tag = edgeBtn.querySelector('.bq-edge-hint-tag');
    if (tag) tag.hidden = true;
  }
  for (const tile of root.querySelectorAll('.bq-tile')) {
    delete tile.dataset.hintLeak;
    const badge = tile.querySelector('.bq-tile-badge');
    if (badge) {
      badge.textContent = '';
      badge.hidden = true;
    }
  }

  const inlineHint = root.querySelector('#bq-inline-hint');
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

  const target = activeHint?.target;
  if (!target) return;

  if (Array.isArray(target.targetIds)) {
    for (const edgeId of target.targetIds) {
      const btn = root.querySelector(`.bq-edge-btn[data-edge-id="${edgeId}"]`);
      if (btn) {
        btn.dataset.hintTarget = 'true';
        const tag = btn.querySelector('.bq-edge-hint-tag');
        if (tag) {
          tag.textContent = 'HINT';
          tag.hidden = false;
        }
      }
    }
  }

  if (target.leakTile) {
    const leakEl = root.querySelector(`.bq-tile[data-tile="${target.leakTile}"]`);
    if (leakEl) {
      leakEl.dataset.hintLeak = 'true';
      const badge = leakEl.querySelector('.bq-tile-badge');
      if (badge) {
        badge.textContent = 'LEAK';
        badge.hidden = false;
      }
    }
  }
}

async function animateWaveRace(container, root, view, reducedMotion) {
  const ui = getUiState(container);
  const sim = view.simulation;
  if (!sim || !Array.isArray(sim.ticks) || sim.ticks.length === 0) return;

  ui.isAnimating = true;
  root.dataset.animating = 'true';

  const runBtn = root.querySelector('#bq-run-waves-btn');
  if (runBtn) {
    runBtn.disabled = true;
    runBtn.textContent = 'Simulating…';
  }
  for (const edgeBtn of root.querySelectorAll('.bq-edge-btn')) {
    edgeBtn.disabled = true;
  }

  const statusBanner = root.querySelector('#bq-status-banner');
  announceLive(root, ui, 'Running wave simulation.');

  if (reducedMotion) {
    // Keep tiles at pre-run state cleanly during the 260 ms calm settle beat (zero frame-0 leak!)
    clearWaveOverlays(root, view);
    if (statusBanner) {
      statusBanner.textContent = 'SIMULATING…';
      statusBanner.dataset.tone = 'pending';
    }
    root.classList.add('bq-reduced-settle');
    await waitMs(260);
    root.classList.remove('bq-reduced-settle');
    applyStaticBoardState(root, view);
    ui.isAnimating = false;
    root.dataset.animating = 'false';
    announceLive(root, ui, sim.won ? 'Contained! Safe secured.' : (sim.failReason ?? 'Containment failed.'));
    return;
  }

  clearWaveOverlays(root, view);
  let gateAnnounced = false;

  for (let i = 0; i < sim.ticks.length; i += 1) {
    const tick = sim.ticks[i];
    paintTickFrame(root, tick, view);

    if (statusBanner) {
      if (tick.relayLit && !gateAnnounced) {
        gateAnnounced = true;
        statusBanner.textContent = `Tick ${tick.tick} · Relay lit — Gate unlocked!`;
        statusBanner.dataset.tone = 'surge';
      } else {
        statusBanner.textContent = `Simulating tick ${tick.tick}…`;
        statusBanner.dataset.tone = 'pending';
      }
    }

    await waitMs(i === 0 ? 120 : 210);
  }

  if (sim.won) {
    for (const safeKey of view.safes) {
      const safeTile = root.querySelector(`.bq-tile[data-tile="${safeKey}"]`);
      if (safeTile) {
        safeTile.dataset.contained = 'true';
        updateTileAriaLabel(safeTile);
      }
    }
    if (statusBanner) {
      statusBanner.textContent = 'CONTAINED ★';
      statusBanner.dataset.tone = 'solved';
    }
    root.classList.add('bq-solve-wave');
    await waitMs(420);
    root.classList.remove('bq-solve-wave');
  } else {
    if (sim.failTile) {
      const failEl = root.querySelector(`.bq-tile[data-tile="${sim.failTile}"]`);
      if (failEl) {
        failEl.dataset.breachFail = 'true';
        updateTileAriaLabel(failEl);
      }
    }
    applyLeakPathHighlight(root, sim);
    if (statusBanner) {
      statusBanner.textContent = sim.failReason ?? 'Containment failed — adjust barriers and retry.';
      statusBanner.dataset.tone = 'warn';
    }
    await waitMs(180);
  }

  ui.isAnimating = false;
  root.dataset.animating = 'false';
  applyStaticBoardState(root, view);
  announceLive(root, ui, sim.won ? 'Contained! Safe secured.' : (sim.failReason ?? 'Containment failed.'));
}

export async function renderPlayfield(container, view, ctx) {
  buildSkeleton(container, view, ctx);
  const root = container.querySelector('.bq-root');
  applyStaticBoardState(root, view);
  applyActiveHint(root, ctx);
}

export async function updatePlayfield(container, view, ctx) {
  container.__bqCtx = ctx;
  const ui = getUiState(container);
  ui.latestView = view;
  let root = container.querySelector('.bq-root');

  const sameStructure =
    root &&
    ui.lastPackId === view.packId &&
    ui.lastRows === view.rows &&
    ui.lastCols === view.cols;

  if (!sameStructure) {
    buildSkeleton(container, view, ctx);
    root = container.querySelector('.bq-root');
  }

  const effects = Array.isArray(ctx?.effects) ? ctx.effects : [];
  applyActiveHint(root, ctx);

  if (effects.includes('sim_run') && view.simulation) {
    const labelEl = root.querySelector('#bq-walls-label');
    if (labelEl) {
      labelEl.textContent = `Walls: ${view.wallsPlaced}/${view.wallBudget} · Par ${view.par}`;
    }
    await animateWaveRace(container, root, view, Boolean(ctx?.reducedMotion));
    return;
  }

  applyStaticBoardState(root, view);

  if (effects.includes('toggle-wall')) {
    const lastAction = view.walls.length;
    announceLive(root, ui, `${lastAction} of ${view.wallBudget} walls placed.`);
  }
}
