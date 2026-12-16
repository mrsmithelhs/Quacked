import { iconSvg } from './icon.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';
const UI_STATE_BY_CONTAINER = new WeakMap();

const INK_PALETTE = Object.freeze({
  cyan: Object.freeze({
    fill: '#06b6d4',
    stroke: '#0891b2',
  }),
  magenta: Object.freeze({
    fill: '#ec4899',
    stroke: '#db2777',
  }),
  amber: Object.freeze({
    fill: '#f59e0b',
    stroke: '#d97706',
  }),
});

function getUiState(container) {
  let state = UI_STATE_BY_CONTAINER.get(container);
  if (!state) {
    state = {
      isAnimating: false,
      lastPackId: null,
      renderedStencilIds: [],
      lastRotations: {},
      visualAngles: {},
      rotateSeq: 0,
      liveToggle: false,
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

function cellRectMetrics(r, c, gridSize, pad = 6, span = 88) {
  const cell = span / gridSize;
  const inset = Math.max(1.2, cell * 0.08);
  return {
    x: pad + c * cell + inset,
    y: pad + r * cell + inset,
    w: cell - inset * 2,
    h: cell - inset * 2,
    rx: Math.max(1.8, cell * 0.14),
    cx: pad + (c + 0.5) * cell,
    cy: pad + (r + 0.5) * cell,
    cell,
  };
}

function describeCellSummary(gridSize, cells) {
  if (!Array.isArray(cells) || cells.length === 0) return 'none';
  const byRow = new Map();
  for (const [r, c] of cells) {
    if (!byRow.has(r)) byRow.set(r, []);
    byRow.get(r).push(c + 1);
  }
  const rows = [...byRow.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([r, cols]) => `row ${r + 1} col${cols.length > 1 ? 's' : ''} ${cols.sort((a, b) => a - b).join(', ')}`);
  return rows.join('; ');
}

function getActiveMaskCells(view) {
  if (Array.isArray(view?.maskCells) && view.maskCells.length > 0) {
    return view.maskCells;
  }
  const all = [];
  for (let r = 0; r < view.gridSize; r += 1) {
    for (let c = 0; c < view.gridSize; c += 1) {
      all.push([r, c]);
    }
  }
  return all;
}

function isSquareBoard(view, maskCells) {
  return (view?.shape ?? 'square') === 'square' && maskCells.length === view.gridSize * view.gridSize;
}

function formatShapeName(shape) {
  if (shape === 'x-shape') return 'X-shape';
  return shape || 'square';
}

function formatLiveTableAriaLabel(view) {
  const maskCells = getActiveMaskCells(view);
  const inkedCells = [];
  for (const [r, c] of maskCells) {
    if ((view.cellCounts?.[r]?.[c] ?? 0) % 2 === 1) {
      inkedCells.push([r, c]);
    }
  }
  const shapeDesc = isSquareBoard(view, maskCells)
    ? `${view.gridSize} by ${view.gridSize} grid`
    : `${formatShapeName(view.shape)} ${view.gridSize} by ${view.gridSize} cutout (${maskCells.length} squares)`;
  const cancelPart = view.cancelledCount > 0 ? `, ${view.cancelledCount} cancelled clear` : '';
  return `Live light table, ${shapeDesc}, ${view.matchedCount} of ${view.totalCells} squares match, ${view.missingCount ?? 0} missing, ${view.extraCount ?? 0} extra${cancelPart}; ${inkedCells.length} inked squares: ${describeCellSummary(view.gridSize, inkedCells)}`;
}

function createCutoutElements(view, maskCells, {
  pad = 6,
  span = 88,
  cellFill,
  innerStroke,
  borderStroke,
  borderWidth = 1.5,
  clipId = null,
} = {}) {
  const cell = span / view.gridSize;
  const maskSet = new Set(maskCells.map(([r, c]) => `${r},${c}`));
  const tilesGroup = svgEl('g', { class: 'dep-cutout-tiles', 'aria-hidden': 'true' });
  const clipEl = clipId ? svgEl('clipPath', { id: clipId }) : null;
  const segments = [];

  for (const [r, c] of maskCells) {
    const x0 = pad + c * cell;
    const y0 = pad + r * cell;
    const x1 = x0 + cell;
    const y1 = y0 + cell;
    tilesGroup.append(
      svgEl('rect', {
        class: 'dep-cutout-cell',
        'data-mask-cell': `${r},${c}`,
        x: x0.toFixed(2),
        y: y0.toFixed(2),
        width: cell.toFixed(2),
        height: cell.toFixed(2),
        fill: cellFill,
        stroke: innerStroke,
        'stroke-width': '0.65',
      }),
    );
    if (clipEl) {
      clipEl.append(
        svgEl('rect', {
          x: x0.toFixed(2),
          y: y0.toFixed(2),
          width: cell.toFixed(2),
          height: cell.toFixed(2),
        }),
      );
    }
    if (!maskSet.has(`${r - 1},${c}`)) segments.push(`M${x0.toFixed(2)} ${y0.toFixed(2)}H${x1.toFixed(2)}`);
    if (!maskSet.has(`${r + 1},${c}`)) segments.push(`M${x0.toFixed(2)} ${y1.toFixed(2)}H${x1.toFixed(2)}`);
    if (!maskSet.has(`${r},${c - 1}`)) segments.push(`M${x0.toFixed(2)} ${y0.toFixed(2)}V${y1.toFixed(2)}`);
    if (!maskSet.has(`${r},${c + 1}`)) segments.push(`M${x1.toFixed(2)} ${y0.toFixed(2)}V${y1.toFixed(2)}`);
  }

  let defsEl = null;
  if (clipEl) {
    defsEl = svgEl('defs');
    defsEl.append(clipEl);
  }

  const borderPath = svgEl('path', {
    class: 'dep-cutout-border',
    d: segments.join(''),
    fill: 'none',
    stroke: borderStroke,
    'stroke-width': String(borderWidth),
    'stroke-linecap': 'square',
    'aria-hidden': 'true',
  });

  return { defsEl, tilesGroup, borderPath };
}

function appendGridLines(svg, gridSize, { pad = 6, span = 88, stroke = '#e6dac6' } = {}) {
  const gridGroup = svgEl('g', { class: 'dep-grid-lines', 'aria-hidden': 'true' });
  const cell = span / gridSize;
  for (let i = 0; i <= gridSize; i += 1) {
    const pos = pad + i * cell;
    gridGroup.append(
      svgEl('line', {
        x1: pad,
        y1: pos.toFixed(2),
        x2: pad + span,
        y2: pos.toFixed(2),
        stroke,
        'stroke-width': i === 0 || i === gridSize ? '1.1' : '0.7',
      }),
      svgEl('line', {
        x1: pos.toFixed(2),
        y1: pad,
        x2: pos.toFixed(2),
        y2: pad + span,
        stroke,
        'stroke-width': i === 0 || i === gridSize ? '1.1' : '0.7',
      }),
    );
  }
  svg.append(gridGroup);
}

function buildGoalPosterSvg(view) {
  const maskCells = getActiveMaskCells(view);
  const square = isSquareBoard(view, maskCells);
  const shapeDesc = square
    ? `${view.gridSize} by ${view.gridSize} grid`
    : `${formatShapeName(view.shape)} ${view.gridSize} by ${view.gridSize} cutout (${maskCells.length} squares)`;

  const svg = svgEl('svg', {
    id: 'dep-goal-svg',
    class: 'dep-board-svg',
    viewBox: '0 0 100 100',
    role: 'img',
    'aria-label': `Goal poster, ${shapeDesc}, ${view.targetCells.length} inked squares: ${describeCellSummary(view.gridSize, view.targetCells)}`,
  });

  let cutoutBorder = null;
  if (square) {
    svg.append(
      svgEl('rect', {
        x: 2,
        y: 2,
        width: 96,
        height: 96,
        rx: 6,
        fill: '#fffdf8',
        stroke: '#d8c9b0',
        'stroke-width': '1.2',
      }),
    );
    appendGridLines(svg, view.gridSize);
  } else {
    const cutout = createCutoutElements(view, maskCells, {
      pad: 6,
      span: 88,
      cellFill: '#fffdf8',
      innerStroke: '#e6dac6',
      borderStroke: '#9c8360',
      borderWidth: 1.5,
    });
    svg.append(cutout.tilesGroup);
    cutoutBorder = cutout.borderPath;
  }

  const inkGroup = svgEl('g', { class: 'dep-goal-ink' });
  for (const [r, c] of view.targetCells) {
    const m = cellRectMetrics(r, c, view.gridSize);
    inkGroup.append(
      svgEl('rect', {
        x: m.x.toFixed(2),
        y: m.y.toFixed(2),
        width: m.w.toFixed(2),
        height: m.h.toFixed(2),
        rx: m.rx.toFixed(2),
        fill: '#172554',
      }),
    );
  }
  svg.append(inkGroup);
  if (cutoutBorder) {
    svg.append(cutoutBorder);
  }
  return svg;
}

function buildLiveTableSvg(view, ui) {
  const maskCells = getActiveMaskCells(view);
  const square = isSquareBoard(view, maskCells);

  const svg = svgEl('svg', {
    id: 'dep-table-svg',
    class: 'dep-board-svg',
    viewBox: '0 0 100 100',
    role: 'img',
    'aria-label': formatLiveTableAriaLabel(view),
  });

  let cutoutBorder = null;
  if (square) {
    const defsEl = svgEl('defs');
    const frameClip = svgEl('clipPath', { id: 'dep-table-frame-clip' });
    frameClip.append(svgEl('rect', { x: 2, y: 2, width: 96, height: 96, rx: 6 }));
    defsEl.append(frameClip);
    svg.append(defsEl);

    svg.append(
      svgEl('rect', {
        x: 2,
        y: 2,
        width: 96,
        height: 96,
        rx: 6,
        fill: '#fdf6e7',
        stroke: '#d6c19e',
        'stroke-width': '1.2',
      }),
    );
    appendGridLines(svg, view.gridSize, { stroke: '#e8d8be' });
  } else {
    const cutout = createCutoutElements(view, maskCells, {
      pad: 6,
      span: 88,
      cellFill: '#fdf6e7',
      innerStroke: '#e8d8be',
      borderStroke: '#9c8360',
      borderWidth: 1.5,
      clipId: 'dep-table-cutout-clip',
    });
    if (cutout.defsEl) {
      const frameClip = svgEl('clipPath', { id: 'dep-table-frame-clip' });
      frameClip.append(svgEl('rect', { x: 2, y: 2, width: 96, height: 96, rx: 6 }));
      cutout.defsEl.append(frameClip);
      svg.append(cutout.defsEl);
    }
    svg.append(cutout.tilesGroup);
    cutoutBorder = cutout.borderPath;
  }

  const layersGroup = svgEl('g', {
    class: 'dep-stencil-layers',
    'clip-path': 'url(#dep-table-frame-clip)',
  });
  for (const stencil of view.stencils) {
    const palette = INK_PALETTE[stencil.color] ?? INK_PALETTE.cyan;
    const angle = ui.visualAngles[stencil.id] ?? stencil.rotation * 90;
    const g = svgEl('g', {
      class: 'dep-stencil-layer',
      'data-stencil-id': stencil.id,
      'data-color': stencil.color,
    });
    g.style.transform = `rotate(${angle}deg)`;
    for (const [r, c] of stencil.baseCells) {
      const m = cellRectMetrics(r, c, view.gridSize);
      g.append(
        svgEl('rect', {
          x: m.x.toFixed(2),
          y: m.y.toFixed(2),
          width: m.w.toFixed(2),
          height: m.h.toFixed(2),
          rx: m.rx.toFixed(2),
          fill: palette.fill,
          'fill-opacity': '0.52',
          stroke: palette.stroke,
          'stroke-width': '0.8',
          'stroke-opacity': '0.72',
        }),
      );
    }
    layersGroup.append(g);
  }
  svg.append(layersGroup);

  // Persistent per-cell overlay nodes so CSS opacity/fill transitions cross-fade smoothly
  const overlayGroup = svgEl('g', {
    id: 'dep-composite-overlay',
    class: 'dep-composite-overlay',
    'aria-hidden': 'true',
  });
  for (const [r, c] of maskCells) {
    const m = cellRectMetrics(r, c, view.gridSize);
    const pipSize = Math.max(3, m.w * 0.28);
    const cellRect = svgEl('rect', {
      class: 'dep-overlay-rect',
      'data-cell': `${r},${c}`,
      'data-mode': 'none',
      x: m.x.toFixed(2),
      y: m.y.toFixed(2),
      width: m.w.toFixed(2),
      height: m.h.toFixed(2),
      rx: m.rx.toFixed(2),
    });
    cellRect.style.opacity = '0';

    const pipRect = svgEl('rect', {
      class: 'dep-tri-pip',
      'data-cell-pip': `${r},${c}`,
      x: (m.cx - pipSize / 2).toFixed(2),
      y: (m.cy - pipSize / 2).toFixed(2),
      width: pipSize.toFixed(2),
      height: pipSize.toFixed(2),
      rx: '1',
      fill: '#fef3c7',
    });
    pipRect.style.opacity = '0';

    overlayGroup.append(cellRect, pipRect);
  }
  svg.append(overlayGroup);

  if (cutoutBorder) {
    svg.append(cutoutBorder);
  }

  const sweepRect = svgEl('rect', {
    class: 'dep-develop-sweep',
    x: '-40',
    y: '2',
    width: '36',
    height: '96',
    rx: '4',
    fill: '#fffbeb',
    'fill-opacity': '0.55',
    ...(square ? {} : { 'clip-path': 'url(#dep-table-cutout-clip)' }),
  });
  svg.append(sweepRect);

  return svg;
}

function buildTilePreviewSvg(stencil, view) {
  const palette = INK_PALETTE[stencil.color] ?? INK_PALETTE.cyan;
  const maskCells = getActiveMaskCells(view);
  const square = isSquareBoard(view, maskCells);

  const svg = svgEl('svg', {
    class: 'dep-tile-preview-svg',
    viewBox: '0 0 100 100',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  let cutoutBorder = null;
  if (square) {
    svg.append(
      svgEl('rect', {
        x: 4,
        y: 4,
        width: 92,
        height: 92,
        rx: 8,
        fill: '#f7efe0',
      }),
    );
    appendGridLines(svg, view.gridSize, { pad: 8, span: 84, stroke: '#e6d8c0' });
  } else {
    const cutout = createCutoutElements(view, maskCells, {
      pad: 8,
      span: 84,
      cellFill: '#f7efe0',
      innerStroke: '#e6d8c0',
      borderStroke: '#a68b67',
      borderWidth: 1.4,
    });
    svg.append(cutout.tilesGroup);
    cutoutBorder = cutout.borderPath;
  }

  for (const [r, c] of stencil.activeCells) {
    const m = cellRectMetrics(r, c, view.gridSize, 8, 84);
    svg.append(
      svgEl('rect', {
        x: m.x.toFixed(2),
        y: m.y.toFixed(2),
        width: m.w.toFixed(2),
        height: m.h.toFixed(2),
        rx: m.rx.toFixed(2),
        fill: palette.fill,
        'fill-opacity': '0.88',
      }),
    );
  }
  if (cutoutBorder) {
    svg.append(cutoutBorder);
  }
  return svg;
}

function renderCompositeOverlay(root, view) {
  const overlay = root.querySelector('#dep-composite-overlay');
  if (!overlay) return;

  const maskCells = getActiveMaskCells(view);
  const counts = view.cellCounts;

  for (const [r, c] of maskCells) {
    const count = counts[r][c];
    const cellKey = `${r},${c}`;
    const cellRect = overlay.querySelector(`rect[data-cell="${cellKey}"]`);
    const pipRect = overlay.querySelector(`rect[data-cell-pip="${cellKey}"]`);
    if (!cellRect) continue;

    if (count < 2) {
      cellRect.setAttribute('class', 'dep-overlay-rect');
      cellRect.dataset.mode = 'none';
      cellRect.style.opacity = '0';
      if (pipRect) pipRect.style.opacity = '0';
    } else if (count % 2 === 0) {
      cellRect.setAttribute('class', 'dep-overlay-rect dep-cancel-cell');
      cellRect.dataset.mode = 'cancel';
      cellRect.style.opacity = '0.94';
      if (pipRect) pipRect.style.opacity = '0';
    } else {
      cellRect.setAttribute('class', 'dep-overlay-rect dep-tri-cell');
      cellRect.dataset.mode = 'tri';
      cellRect.style.opacity = '0.88';
      if (pipRect) pipRect.style.opacity = '1';
    }
  }

  const tableSvg = root.querySelector('#dep-table-svg');
  if (tableSvg) {
    tableSvg.setAttribute('aria-label', formatLiveTableAriaLabel(view));
  }
}

function setUnitButtonsDisabled(root, disabled) {
  for (const btn of root.querySelectorAll('.dep-stencil-tile, .dep-stencil-ccw')) {
    btn.disabled = Boolean(disabled);
    btn.setAttribute('aria-disabled', String(Boolean(disabled)));
  }
}

function formatStencilTileAriaLabel(view, stencil) {
  return `Turn ${stencil.label} clockwise, currently ${stencil.rotation * 90}°; ink at ${describeCellSummary(view.gridSize, stencil.activeCells)}`;
}

function clearCompositeOverlay(root) {
  const overlay = root.querySelector('#dep-composite-overlay');
  if (!overlay) return;
  for (const rect of overlay.querySelectorAll('.dep-overlay-rect, .dep-tri-pip')) {
    rect.style.opacity = '0';
  }
}

function updateStencilLayersOnly(root, view, ui) {
  for (const stencil of view.stencils) {
    const layer = root.querySelector(`.dep-stencil-layer[data-stencil-id="${stencil.id}"]`);
    if (layer) {
      const angle = ui.visualAngles[stencil.id] ?? stencil.rotation * 90;
      layer.style.transform = `rotate(${angle}deg)`;
    }
  }
}

function waitForLayerSettle(root, fallbackMs = 235) {
  const layers = [...root.querySelectorAll('.dep-stencil-layer')];
  if (layers.length === 0) return waitMs(fallbackMs);
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      for (const layer of layers) {
        layer.removeEventListener('transitionend', onEnd);
      }
      resolve();
    };
    const onEnd = (event) => {
      if (event.propertyName === 'transform') finish();
    };
    for (const layer of layers) {
      layer.addEventListener('transitionend', onEnd);
    }
    const timer = setTimeout(finish, fallbackMs);
  });
}

function updateStencilLayersAndTiles(root, view, ui, ctx) {
  const disabled = Boolean(ctx?.complete || ui.isAnimating);
  updateStencilLayersOnly(root, view, ui);
  for (const stencil of view.stencils) {
    const unit = root.querySelector(`.dep-stencil-unit[data-stencil-id="${stencil.id}"]`);
    if (unit) {
      unit.dataset.rotation = String(stencil.rotation);
    }

    const tile = root.querySelector(`.dep-stencil-tile[data-stencil-id="${stencil.id}"]`);
    if (tile) {
      tile.disabled = disabled;
      tile.setAttribute('aria-disabled', String(disabled));
      tile.dataset.rotation = String(stencil.rotation);
      tile.setAttribute('aria-label', formatStencilTileAriaLabel(view, stencil));

      const angleEl = tile.querySelector('.dep-tile-angle');
      if (angleEl) {
        angleEl.textContent = `${stencil.rotation * 90}°`;
      }

      const previewSlot = tile.querySelector('.dep-tile-preview');
      if (previewSlot) {
        previewSlot.innerHTML = '';
        previewSlot.append(buildTilePreviewSvg(stencil, view));
      }
    }

    const ccwBtn = root.querySelector(`.dep-stencil-ccw[data-stencil-id="${stencil.id}"]`);
    if (ccwBtn) {
      ccwBtn.disabled = disabled;
      ccwBtn.setAttribute('aria-disabled', String(disabled));
    }
  }
}

function applyStatusAndMeta(root, view, { statusOverride = null, toneOverride = null, skipTurns = false } = {}) {
  const turnsEl = root.querySelector('#dep-turns-pill');
  if (turnsEl && !skipTurns) {
    turnsEl.textContent = `Turns: ${view.moves} · Par ${view.par}`;
  }

  const statusEl = root.querySelector('#dep-status-pill');
  if (statusEl) {
    if (statusOverride) {
      statusEl.textContent = statusOverride;
      statusEl.dataset.tone = toneOverride ?? 'developing';
    } else if (view.solved) {
      statusEl.textContent = 'Print matched!';
      statusEl.dataset.tone = 'solved';
    } else {
      const missing = view.missingCount ?? Math.max(0, (view.totalTargetCells ?? 0) - (view.matchingTargetCells ?? 0));
      const extra = view.extraCount ?? Math.max(0, (view.totalCells ?? 0) - (view.matchedCount ?? 0) - missing);
      const parts = [`${missing} missing`, `${extra} extra`];
      if (view.cancelledCount > 0) {
        parts.push(`${view.cancelledCount} cancelled`);
      }
      statusEl.textContent = parts.join(' · ');
      statusEl.dataset.tone = 'active';
    }
  }
}

function applyActiveHint(root, ctx) {
  const inlineHint = root.querySelector('#dep-inline-hint');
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

  const hintStencilId = activeHint?.target?.stencilId ?? null;
  for (const unit of root.querySelectorAll('.dep-stencil-unit')) {
    const isTarget = Boolean(hintStencilId && unit.dataset.stencilId === hintStencilId);
    unit.dataset.hintTarget = String(isTarget);
  }
  for (const tile of root.querySelectorAll('.dep-stencil-tile')) {
    const isTarget = Boolean(hintStencilId && tile.dataset.stencilId === hintStencilId);
    tile.dataset.hintTarget = String(isTarget);
    const hintTag = tile.querySelector('.dep-hint-tag');
    if (hintTag) {
      hintTag.hidden = !isTarget;
    }
  }
}

function announceLive(root, ui, message) {
  const region = root.querySelector('#dep-aria-live');
  if (!region) return;
  ui.liveToggle = !ui.liveToggle;
  region.textContent = ui.liveToggle ? `${message}\u00A0` : message;
}

function getLatestCtx(container, fallbackCtx) {
  return container.__depCtx ?? fallbackCtx;
}

function wireEvents(container, root, initialCtx) {
  container.__depCtx = initialCtx;

  const triggerRotate = (stencilId, dir) => {
    const ui = getUiState(container);
    const ctx = getLatestCtx(container, initialCtx);
    if (ui.isAnimating || ctx.complete) return;
    if (!stencilId || (dir !== 'cw' && dir !== 'ccw')) return;
    ctx.dispatch({ type: 'ROTATE_STENCIL', stencilId, dir });
  };

  root.addEventListener('click', (event) => {
    const ccwBtn = event.target.closest('.dep-stencil-ccw');
    if (ccwBtn) {
      triggerRotate(ccwBtn.dataset.stencilId, 'ccw');
      return;
    }
    const tile = event.target.closest('.dep-stencil-tile');
    if (!tile) return;
    const dir = event.shiftKey ? 'ccw' : 'cw';
    triggerRotate(tile.dataset.stencilId, dir);
  });

  root.addEventListener('keydown', (event) => {
    const unit = event.target.closest('.dep-stencil-unit');
    if (!unit) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      triggerRotate(unit.dataset.stencilId, 'cw');
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      triggerRotate(unit.dataset.stencilId, 'ccw');
    }
  });
}

function buildSkeleton(container, view, ctx) {
  container.innerHTML = '';
  const ui = getUiState(container);
  ui.isAnimating = false;
  ui.lastPackId = view.packId;
  ui.renderedStencilIds = view.stencils.map((s) => s.id);
  ui.lastRotations = {};
  ui.visualAngles = {};
  for (const stencil of view.stencils) {
    ui.lastRotations[stencil.id] = stencil.rotation;
    ui.visualAngles[stencil.id] = stencil.rotation * 90;
  }

  const root = document.createElement('div');
  root.className = 'dep-root';
  root.dataset.animating = 'false';
  root.dataset.solved = String(Boolean(view.solved));
  root.dataset.shape = view.shape ?? 'square';
  root.dataset.maskCount = String(getActiveMaskCells(view).length);

  const liveRegion = document.createElement('div');
  liveRegion.id = 'dep-aria-live';
  liveRegion.className = 'dep-sr-only';
  liveRegion.setAttribute('aria-live', 'polite');
  liveRegion.setAttribute('aria-atomic', 'true');

  // Borderless studio bar with Grid 2 Option A emblem + turns/par + developing status pill
  const studioBar = document.createElement('div');
  studioBar.className = 'dep-studio-bar';

  const studioBrand = document.createElement('div');
  studioBrand.className = 'dep-studio-brand';
  const emblem = createEmblemSpan(iconSvg, 'dep-head-emblem');
  const turnsPill = document.createElement('span');
  turnsPill.id = 'dep-turns-pill';
  turnsPill.className = 'dep-turns-text';
  studioBrand.append(emblem, turnsPill);

  const statusPill = document.createElement('span');
  statusPill.id = 'dep-status-pill';
  statusPill.className = 'dep-status-pill';
  statusPill.dataset.tone = 'active';
  studioBar.append(studioBrand, statusPill);

  // Side-by-side Goal Poster & Live Light Table (controls stacked exclusively beneath Light Table)
  const stage = document.createElement('section');
  stage.className = 'dep-stage';
  stage.setAttribute('aria-label', 'Poster comparison light table');

  const goalCol = document.createElement('div');
  goalCol.className = 'dep-frame-col dep-goal-col';
  const goalLabel = document.createElement('h2');
  goalLabel.className = 'dep-frame-label';
  goalLabel.textContent = 'Goal Poster';
  const goalWrap = document.createElement('div');
  goalWrap.className = 'dep-svg-wrap dep-goal-wrap';
  goalWrap.append(buildGoalPosterSvg(view));
  goalCol.append(goalLabel, goalWrap);

  const tableCol = document.createElement('div');
  tableCol.className = 'dep-frame-col dep-table-col';
  const tableLabel = document.createElement('h2');
  tableLabel.className = 'dep-frame-label';
  tableLabel.textContent = 'Light Table';
  const tableWrap = document.createElement('div');
  tableWrap.className = 'dep-svg-wrap dep-table-wrap';
  tableWrap.append(buildLiveTableSvg(view, ui));

  // Tactile Stencil Units stacked vertically under Live Light Table
  const stencilsSection = document.createElement('div');
  stencilsSection.className = 'dep-stencils-section';
  stencilsSection.setAttribute('role', 'group');
  stencilsSection.setAttribute('aria-label', 'Print stencils');

  const stencilsStack = document.createElement('div');
  stencilsStack.id = 'dep-stencils-row';
  stencilsStack.className = 'dep-controls-stack dep-stencils-row';
  stencilsStack.dataset.count = String(view.stencils.length);

  for (const stencil of view.stencils) {
    const palette = INK_PALETTE[stencil.color] ?? INK_PALETTE.cyan;
    const unit = document.createElement('div');
    unit.className = 'dep-stencil-unit';
    unit.dataset.stencilId = stencil.id;
    unit.dataset.color = stencil.color;
    unit.dataset.rotation = String(stencil.rotation);

    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'dep-stencil-tile';
    tile.dataset.stencilId = stencil.id;
    tile.dataset.color = stencil.color;
    tile.dataset.rotation = String(stencil.rotation);
    tile.dataset.focusKey = `stencil-tile-${stencil.id}`;
    tile.setAttribute('aria-label', formatStencilTileAriaLabel(view, stencil));

    const preview = document.createElement('span');
    preview.className = 'dep-tile-preview';
    preview.setAttribute('aria-hidden', 'true');
    preview.append(buildTilePreviewSvg(stencil, view));

    const meta = document.createElement('span');
    meta.className = 'dep-tile-meta';

    const nameRow = document.createElement('span');
    nameRow.className = 'dep-tile-name-row';
    const dot = document.createElement('span');
    dot.className = 'dep-ink-dot';
    dot.style.backgroundColor = palette.fill;
    dot.setAttribute('aria-hidden', 'true');
    const nameSpan = document.createElement('span');
    nameSpan.className = 'dep-tile-name';
    nameSpan.textContent = `${stencil.label} ↻`;
    nameRow.append(dot, nameSpan);

    const subRow = document.createElement('span');
    subRow.className = 'dep-tile-sub-row';
    const angleSpan = document.createElement('span');
    angleSpan.className = 'dep-tile-angle';
    angleSpan.textContent = `${stencil.rotation * 90}°`;
    const hintTag = document.createElement('span');
    hintTag.id = `dep-hint-badge-${stencil.id}`;
    hintTag.className = 'dep-hint-tag';
    hintTag.textContent = 'HINT';
    hintTag.hidden = true;
    subRow.append(angleSpan, hintTag);

    meta.append(nameRow, subRow);
    tile.append(preview, meta);

    const ccwBtn = document.createElement('button');
    ccwBtn.type = 'button';
    ccwBtn.className = 'dep-stencil-ccw';
    ccwBtn.dataset.stencilId = stencil.id;
    ccwBtn.dataset.focusKey = `stencil-ccw-${stencil.id}`;
    ccwBtn.setAttribute('aria-label', `Turn ${stencil.label} counter-clockwise`);
    ccwBtn.textContent = '↺';

    unit.append(tile, ccwBtn);
    stencilsStack.append(unit);
  }

  const controlsNote = document.createElement('p');
  controlsNote.className = 'dep-controls-note';
  controlsNote.textContent = view.stencils.length >= 3
    ? 'Tap a plate to turn 90° CW or ↺ for CCW (←/→ keys) · Dashed = cancelled. Even overlaps cancel clear; 3 stacked inks print again.'
    : 'Tap a plate to turn 90° CW or ↺ for CCW (←/→ keys) · Dashed = overlapping ink cancels clear.';

  const inlineHint = document.createElement('p');
  inlineHint.id = 'dep-inline-hint';
  inlineHint.className = 'dep-inline-hint';
  inlineHint.setAttribute('role', 'status');
  inlineHint.setAttribute('aria-live', 'polite');
  inlineHint.hidden = true;

  stencilsSection.append(stencilsStack, controlsNote, inlineHint);
  tableCol.append(tableLabel, tableWrap, stencilsSection);
  stage.append(goalCol, tableCol);

  root.append(liveRegion, studioBar, stage);
  container.append(root);

  wireEvents(container, root, ctx);
}

function syncVisualAngles(view, ui, effects) {
  const isReset = effects.includes('reset');
  for (const stencil of view.stencils) {
    const prevRot = ui.lastRotations[stencil.id];
    const nextRot = stencil.rotation;
    if (isReset || prevRot === undefined) {
      ui.visualAngles[stencil.id] = nextRot * 90;
    } else {
      const diff = ((nextRot - prevRot) % 4 + 4) % 4;
      if (diff === 1) ui.visualAngles[stencil.id] += 90;
      else if (diff === 3) ui.visualAngles[stencil.id] -= 90;
      else if (diff === 2) ui.visualAngles[stencil.id] += 180;
    }
    ui.lastRotations[stencil.id] = nextRot;
  }
}

async function runPrintDevelopReveal(root, view, ui, ctx, reducedMotion) {
  ui.rotateSeq += 1;
  ui.isAnimating = true;
  root.dataset.animating = 'true';

  if (reducedMotion) {
    // Hold pre-solve light-table state cleanly during the 260 ms DEVELOPING… beat
    setUnitButtonsDisabled(root, true);
    applyStatusAndMeta(root, view, { statusOverride: 'DEVELOPING…', toneOverride: 'developing', skipTurns: true });
    announceLive(root, ui, 'Developing print…');
    root.classList.add('dep-reduced-settle');
    await waitMs(260);
    root.classList.remove('dep-reduced-settle');

    root.dataset.solved = 'true';
    updateStencilLayersAndTiles(root, view, ui, ctx);
    renderCompositeOverlay(root, view);
    ui.isAnimating = false;
    root.dataset.animating = 'false';
    updateStencilLayersAndTiles(root, view, ui, ctx);
    applyStatusAndMeta(root, view);
    announceLive(root, ui, 'Print matched!');
    return;
  }

  // Begin smooth center rotation while holding turn/angle readouts and clearing stale masks
  setUnitButtonsDisabled(root, true);
  updateStencilLayersOnly(root, view, ui);
  clearCompositeOverlay(root);
  applyStatusAndMeta(root, view, { statusOverride: 'DEVELOPING…', toneOverride: 'developing', skipTurns: true });
  announceLive(root, ui, 'Developing print…');
  root.classList.add('dep-developing');

  await waitForLayerSettle(root, 235);
  if (!root.isConnected) {
    ui.isAnimating = false;
    return;
  }

  root.dataset.solved = 'true';
  updateStencilLayersAndTiles(root, view, ui, ctx);
  const turnsEl = root.querySelector('#dep-turns-pill');
  if (turnsEl) turnsEl.textContent = `Turns: ${view.moves} · Par ${view.par}`;
  renderCompositeOverlay(root, view);
  await waitMs(400);

  if (!root.isConnected) {
    ui.isAnimating = false;
    return;
  }
  root.classList.remove('dep-developing');
  ui.isAnimating = false;
  root.dataset.animating = 'false';
  updateStencilLayersAndTiles(root, view, ui, ctx);
  applyStatusAndMeta(root, view);
  announceLive(root, ui, 'Print matched!');
}

export async function renderPlayfield(container, view, ctx) {
  buildSkeleton(container, view, ctx);
  const ui = getUiState(container);
  const root = container.querySelector('.dep-root');
  updateStencilLayersAndTiles(root, view, ui, ctx);
  renderCompositeOverlay(root, view);
  applyStatusAndMeta(root, view);
  applyActiveHint(root, ctx);
}

export async function updatePlayfield(container, view, ctx) {
  container.__depCtx = ctx;
  const ui = getUiState(container);
  let root = container.querySelector('.dep-root');

  const sameStructure =
    root &&
    ui.lastPackId === view.packId &&
    ui.renderedStencilIds.length === view.stencils.length &&
    view.stencils.every((s, idx) => ui.renderedStencilIds[idx] === s.id);

  if (!sameStructure) {
    buildSkeleton(container, view, ctx);
    root = container.querySelector('.dep-root');
  }

  const effects = Array.isArray(ctx?.effects) ? ctx.effects : [];
  const reducedMotion = Boolean(ctx?.reducedMotion);
  syncVisualAngles(view, ui, effects);
  applyActiveHint(root, ctx);

  if (effects.includes('solved') && view.solved) {
    await runPrintDevelopReveal(root, view, ui, ctx, reducedMotion);
    return;
  }

  ui.rotateSeq += 1;
  const seq = ui.rotateSeq;
  root.dataset.solved = String(Boolean(view.solved));
  root.dataset.animating = 'false';

  if (effects.includes('rotate_stencil') && !reducedMotion) {
    // Rotate plate smoothly around Light Table center; delay turn/angle/XOR status until settled
    updateStencilLayersOnly(root, view, ui);
    clearCompositeOverlay(root);
    await waitForLayerSettle(root, 235);
    if (!root.isConnected || ui.rotateSeq !== seq) return;
  }

  updateStencilLayersAndTiles(root, view, ui, ctx);
  applyStatusAndMeta(root, view);
  renderCompositeOverlay(root, view);

  if (effects.includes('rotate_stencil')) {
    announceLive(root, ui, `${view.missingCount ?? 0} missing, ${view.extraCount ?? 0} extra ink.`);
  }
}
