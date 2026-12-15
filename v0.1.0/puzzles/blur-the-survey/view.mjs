import { iconSvg } from './icon.mjs';

const UI_STATE_BY_CONTAINER = new WeakMap();

function getUiState(container) {
  let state = UI_STATE_BY_CONTAINER.get(container);
  if (!state) {
    state = {
      isAnimating: false,
      lastPackId: null,
      renderedColIds: [],
      renderedRowIds: [],
      liveToggle: false,
      sweepTimer: null,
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

function announceLive(root, ui, message) {
  const region = root.querySelector('#bts-aria-live');
  if (!region) return;
  ui.liveToggle = !ui.liveToggle;
  region.textContent = ui.liveToggle ? `${message}\u00A0` : message;
}

function getLatestCtx(container, fallbackCtx) {
  return container.__btsCtx ?? fallbackCtx;
}

function formatRowStatusLabel(row) {
  if (row.isUnique) return '⚠ Unique';
  if (row.groupSize === 2) return '✓ Twin ×2';
  return `✓ Group ×${row.groupSize}`;
}

function formatCostDelta(col) {
  const diff = col.nextCost - col.cost;
  if (diff > 0) return `Next: ${col.nextLevelLabel} (+${diff})`;
  return 'Tap → Exact (0)';
}

function applySummaryAndControls(root, view, ui, ctx, { verifying = false } = {}) {
  const pairedEl = root.querySelector('#bts-paired-summary');
  if (pairedEl) {
    pairedEl.textContent = `Rows paired: ${view.matchedCount} / ${view.totalRows}`;
    pairedEl.dataset.allMatched = String(Boolean(view.allMatched));
  }

  const costEl = root.querySelector('#bts-cost-summary');
  if (costEl) {
    costEl.textContent = `Blur Cost: ${view.blurCost} · Par: ${view.par}`;
    costEl.dataset.overPar = String(view.blurCost > view.par);
  }

  const publishBtn = root.querySelector('#bts-publish-btn');
  if (publishBtn) {
    const locked = Boolean(ctx?.complete || ui.isAnimating || verifying);
    publishBtn.disabled = locked;
    publishBtn.setAttribute('aria-disabled', String(locked));
    publishBtn.dataset.ready = String(Boolean(view.allMatched));
    const labelSpan = publishBtn.querySelector('.bts-publish-label');
    if (labelSpan) {
      labelSpan.textContent = verifying ? 'Verifying…' : 'Publish Survey';
    } else {
      publishBtn.textContent = verifying ? 'Verifying…' : 'Publish Survey';
    }
  }

  const verifyBanner = root.querySelector('#bts-verify-banner');
  if (verifyBanner) {
    verifyBanner.hidden = !verifying;
  }

  const feedbackEl = root.querySelector('#bts-publish-feedback');
  if (feedbackEl) {
    if (!verifying && view.publishWarning) {
      feedbackEl.textContent = view.publishWarning;
      feedbackEl.hidden = false;
    } else {
      feedbackEl.textContent = '';
      feedbackEl.hidden = true;
    }
  }
}

function applyColumnsAndRows(root, view, ui, ctx) {
  const disabled = Boolean(ctx?.complete || ui.isAnimating);
  const levelByCol = new Map();

  for (const col of view.columns) {
    levelByCol.set(col.id, col.level);
    const btn = root.querySelector(`.bts-col-btn[data-column-id="${col.id}"]`);
    if (!btn) continue;

    btn.disabled = disabled;
    btn.setAttribute('aria-disabled', String(disabled));
    btn.dataset.level = String(col.level);
    btn.setAttribute(
      'aria-label',
      `${col.label}, currently ${col.levelLabel} (${col.cost} points). Tap to switch to ${col.nextLevelLabel}.`,
    );

    const levelPill = btn.querySelector('.bts-col-level');
    if (levelPill) {
      levelPill.textContent = `${col.levelLabel} (${col.cost})`;
    }

    const nextCue = btn.querySelector('.bts-col-next');
    if (nextCue) {
      nextCue.textContent = formatCostDelta(col);
    }

    const stepBtn = root.querySelector(`.bts-col-stepback-btn[data-column-id="${col.id}"]`);
    if (stepBtn) {
      const canStepBack = col.levels.length > 2 && col.level > 0;
      const prevLvl = Math.max(0, col.level - 1);
      const prevMeta = col.levels[prevLvl];
      stepBtn.hidden = !canStepBack;
      stepBtn.disabled = disabled || !canStepBack;
      stepBtn.setAttribute('aria-disabled', String(disabled || !canStepBack));
      stepBtn.dataset.targetLevel = String(prevLvl);
      const lbl = stepBtn.querySelector('.bts-col-stepback-label');
      if (lbl) {
        lbl.textContent = `<- ${prevMeta.label} (${prevMeta.cost})`;
      }
      stepBtn.setAttribute(
        'aria-label',
        `Step ${col.label} back to ${prevMeta.label} (${prevMeta.cost} points)`,
      );
    }
  }

  for (const row of view.rows) {
    const rowEl = root.querySelector(`.bts-row[data-row-id="${row.id}"]`);
    if (!rowEl) continue;

    rowEl.dataset.status = row.isUnique ? 'unique' : 'paired';
    rowEl.dataset.groupId = row.groupId;

    for (const col of view.columns) {
      const cell = rowEl.querySelector(`.bts-cell[data-column-id="${col.id}"]`);
      if (!cell) continue;
      const lvl = levelByCol.get(col.id) ?? 0;
      const maxLvl = col.levels.length - 1;
      const blurKind = lvl === 0 ? 'exact' : (lvl === maxLvl ? 'hidden' : 'group');
      cell.dataset.blurLevel = String(lvl);
      cell.dataset.blurKind = blurKind;

      const underSpan = cell.querySelector('.bts-cell-under');
      if (underSpan) {
        underSpan.textContent = row.exactCells?.[col.id] ?? '';
        underSpan.hidden = blurKind === 'exact';
      }

      const textSpan = cell.querySelector('.bts-cell-val');
      if (textSpan) {
        textSpan.textContent = row.cells[col.id];
      }
    }

    const badge = rowEl.querySelector('.bts-row-badge');
    if (badge) {
      badge.dataset.status = row.isUnique ? 'unique' : 'paired';
      badge.textContent = formatRowStatusLabel(row);
    }
  }
}

function applyActiveHint(root, ctx) {
  const inlineHint = root.querySelector('#bts-inline-hint');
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
    Array.isArray(activeHint?.target?.targetIds)
      ? activeHint.target.targetIds
      : (activeHint?.target?.columnId ? [activeHint.target.columnId] : []),
  );

  const wantsStepBack = Boolean(activeHint?.target?.stepBack);
  for (const btn of root.querySelectorAll('.bts-col-btn')) {
    const colId = btn.dataset.columnId;
    const stepBtn = root.querySelector(`.bts-col-stepback-btn[data-column-id="${colId}"]`);
    const useStepBtn = Boolean(wantsStepBack && stepBtn && !stepBtn.hidden);
    const isColTarget = targetIds.has(colId);
    const isBtnTarget = isColTarget && !useStepBtn;
    btn.dataset.hintTarget = String(isBtnTarget);
    const badge = btn.querySelector('.bts-hint-badge');
    if (badge) {
      badge.hidden = !isBtnTarget;
      if (isBtnTarget && activeHint?.target?.badge) {
        badge.textContent = activeHint.target.badge;
      }
    }
    if (stepBtn) {
      const isStepTarget = isColTarget && useStepBtn;
      stepBtn.dataset.hintTarget = String(isStepTarget);
      const sBadge = stepBtn.querySelector('.bts-hint-badge');
      if (sBadge) {
        sBadge.hidden = !isStepTarget;
        if (isStepTarget && activeHint?.target?.badge) {
          sBadge.textContent = activeHint.target.badge;
        }
      }
    }
  }

  const publishBtn = root.querySelector('#bts-publish-btn');
  if (publishBtn) {
    const isPublishHint = targetIds.has('bts-publish-btn');
    publishBtn.dataset.hintTarget = String(isPublishHint);
    const badge = publishBtn.querySelector('.bts-hint-badge');
    if (badge) {
      badge.hidden = !isPublishHint;
    }
  }
}

function triggerColumnBlurSweep(root, view, ui, ctx) {
  if (ctx?.reducedMotion || !ctx?.prevView) return;
  const changedColIds = [];
  for (const col of view.columns) {
    const prevCol = ctx.prevView.columns?.find((c) => c.id === col.id);
    if (prevCol && prevCol.level !== col.level) {
      changedColIds.push(col.id);
    }
  }
  if (changedColIds.length === 0) return;

  if (ui.sweepTimer) {
    clearTimeout(ui.sweepTimer);
    ui.sweepTimer = null;
  }

  for (const el of root.querySelectorAll('[data-sweeping="true"]')) {
    el.dataset.sweeping = 'false';
  }

  for (const colId of changedColIds) {
    for (const target of root.querySelectorAll(`[data-column-id="${colId}"]`)) {
      target.dataset.sweeping = 'true';
    }
  }

  ui.sweepTimer = setTimeout(() => {
    for (const el of root.querySelectorAll('[data-sweeping="true"]')) {
      el.dataset.sweeping = 'false';
    }
    ui.sweepTimer = null;
  }, 270);
}

function wireEvents(container, root, initialCtx) {
  container.__btsCtx = initialCtx;

  root.addEventListener('click', (event) => {
    const ui = getUiState(container);
    const ctx = getLatestCtx(container, initialCtx);
    if (ui.isAnimating || ctx.complete) return;

    const colBtn = event.target.closest('.bts-col-btn');
    if (colBtn) {
      const columnId = colBtn.dataset.columnId;
      if (columnId) {
        ctx.dispatch({ type: 'CYCLE_COLUMN', columnId });
      }
      return;
    }

    const stepBtn = event.target.closest('.bts-col-stepback-btn');
    if (stepBtn && !stepBtn.disabled) {
      const columnId = stepBtn.dataset.columnId;
      const targetLevel = Number(stepBtn.dataset.targetLevel);
      if (columnId && Number.isInteger(targetLevel)) {
        ctx.dispatch({ type: 'SET_COLUMN_BLUR', columnId, level: targetLevel });
      }
      return;
    }

    const publishBtn = event.target.closest('#bts-publish-btn');
    if (publishBtn) {
      ctx.dispatch({ type: 'PUBLISH_SURVEY' });
    }
  });
}

function buildSkeleton(container, view, ctx) {
  container.innerHTML = '';
  const ui = getUiState(container);
  if (ui.sweepTimer) {
    clearTimeout(ui.sweepTimer);
    ui.sweepTimer = null;
  }
  ui.isAnimating = false;
  ui.lastPackId = view.packId;
  ui.renderedColIds = view.columns.map((c) => c.id);
  ui.renderedRowIds = view.rows.map((r) => r.id);

  const root = document.createElement('div');
  root.className = 'bts-root';
  root.dataset.btsVerifying = 'false';
  root.dataset.solved = String(Boolean(view.solved));
  root.style.setProperty('--bts-col-count', String(view.columns.length));

  const liveRegion = document.createElement('div');
  liveRegion.id = 'bts-aria-live';
  liveRegion.className = 'bts-sr-only';
  liveRegion.setAttribute('aria-live', 'polite');
  liveRegion.setAttribute('aria-atomic', 'true');

  // Top studio strip: Emblem + Paired/Cost meters
  const topBar = document.createElement('div');
  topBar.className = 'bts-top-bar';

  const brandCluster = document.createElement('div');
  brandCluster.className = 'bts-brand-cluster';

  const emblem = createEmblemSpan(iconSvg, 'bts-header-emblem');
  const meters = document.createElement('div');
  meters.className = 'bts-meters';

  const pairedSummary = document.createElement('span');
  pairedSummary.id = 'bts-paired-summary';
  pairedSummary.className = 'bts-meter-paired';

  const costSummary = document.createElement('span');
  costSummary.id = 'bts-cost-summary';
  costSummary.className = 'bts-meter-cost';

  meters.append(pairedSummary, costSummary);
  brandCluster.append(emblem, meters);
  topBar.append(brandCluster);

  const actionBar = document.createElement('div');
  actionBar.className = 'bts-action-bar';

  const publishBtn = document.createElement('button');
  publishBtn.type = 'button';
  publishBtn.id = 'bts-publish-btn';
  publishBtn.className = 'bts-publish-btn';
  publishBtn.dataset.focusKey = 'bts-publish-btn';
  const publishLabel = document.createElement('span');
  publishLabel.className = 'bts-publish-label';
  publishLabel.textContent = 'Publish Survey';
  const publishHintBadge = document.createElement('span');
  publishHintBadge.className = 'bts-hint-badge';
  publishHintBadge.textContent = 'HINT · TAP';
  publishHintBadge.hidden = true;
  publishBtn.append(publishLabel, publishHintBadge);
  actionBar.append(publishBtn);

  // Verification seal banner (visible during deferred reveal beat)
  const verifyBanner = document.createElement('div');
  verifyBanner.id = 'bts-verify-banner';
  verifyBanner.className = 'bts-verify-banner';
  verifyBanner.setAttribute('role', 'status');
  verifyBanner.hidden = true;
  verifyBanner.textContent = 'Scanning shared groups…';

  // Publish early-click inline warning
  const publishFeedback = document.createElement('p');
  publishFeedback.id = 'bts-publish-feedback';
  publishFeedback.className = 'bts-publish-feedback';
  publishFeedback.setAttribute('role', 'status');
  publishFeedback.setAttribute('aria-live', 'polite');
  publishFeedback.hidden = true;

  // Inline hint slot
  const inlineHint = document.createElement('p');
  inlineHint.id = 'bts-inline-hint';
  inlineHint.className = 'bts-inline-hint';
  inlineHint.setAttribute('role', 'status');
  inlineHint.setAttribute('aria-live', 'polite');
  inlineHint.hidden = true;

  // Frosted privacy survey table
  const tableWrap = document.createElement('div');
  tableWrap.className = 'bts-table-wrap';
  tableWrap.setAttribute('role', 'region');
  tableWrap.setAttribute('aria-label', 'Survey responses table');

  const headerRow = document.createElement('div');
  headerRow.className = 'bts-header-row';

  for (const col of view.columns) {
    const slot = document.createElement('div');
    slot.className = 'bts-col-slot';
    slot.dataset.columnId = col.id;

    const colBtn = document.createElement('button');
    colBtn.type = 'button';
    colBtn.className = 'bts-col-btn';
    colBtn.dataset.columnId = col.id;
    colBtn.dataset.focusKey = `bts-col-${col.id}`;
    colBtn.dataset.level = String(col.level);

    const colTitle = document.createElement('span');
    colTitle.className = 'bts-col-title';
    colTitle.textContent = col.label;

    const colLevel = document.createElement('span');
    colLevel.className = 'bts-col-level';

    const colNext = document.createElement('span');
    colNext.className = 'bts-col-next';

    const hintBadge = document.createElement('span');
    hintBadge.className = 'bts-hint-badge';
    hintBadge.textContent = 'HINT · TAP';
    hintBadge.hidden = true;

    colBtn.append(colTitle, colLevel, colNext, hintBadge);
    slot.append(colBtn);

    if (col.levels.length > 2) {
      const stepBtn = document.createElement('button');
      stepBtn.type = 'button';
      stepBtn.className = 'bts-col-stepback-btn';
      stepBtn.dataset.action = 'step-back';
      stepBtn.dataset.columnId = col.id;
      stepBtn.dataset.focusKey = `bts-stepback-${col.id}`;
      stepBtn.hidden = col.level <= 0;

      const stepLabel = document.createElement('span');
      stepLabel.className = 'bts-col-stepback-label';

      const stepHint = document.createElement('span');
      stepHint.className = 'bts-hint-badge';
      stepHint.textContent = 'HINT · BACK';
      stepHint.hidden = true;

      stepBtn.append(stepLabel, stepHint);
      slot.append(stepBtn);
    }

    headerRow.append(slot);
  }

  const statusHeader = document.createElement('div');
  statusHeader.className = 'bts-status-header';
  statusHeader.textContent = 'Match';
  headerRow.append(statusHeader);

  const rowsList = document.createElement('div');
  rowsList.className = 'bts-rows-list';

  for (const row of view.rows) {
    const rowEl = document.createElement('div');
    rowEl.className = 'bts-row';
    rowEl.dataset.rowId = row.id;

    for (const col of view.columns) {
      const cell = document.createElement('div');
      cell.className = 'bts-cell';
      cell.dataset.columnId = col.id;

      const under = document.createElement('span');
      under.className = 'bts-cell-under';
      under.setAttribute('aria-hidden', 'true');

      const val = document.createElement('span');
      val.className = 'bts-cell-val';
      cell.append(under, val);
      rowEl.append(cell);
    }

    const statusCell = document.createElement('div');
    statusCell.className = 'bts-row-status';
    const badge = document.createElement('span');
    badge.className = 'bts-row-badge';
    statusCell.append(badge);
    rowEl.append(statusCell);

    rowsList.append(rowEl);
  }

  tableWrap.append(headerRow, rowsList);

  const helperNote = document.createElement('p');
  helperNote.className = 'bts-helper-note';
  helperNote.textContent = 'Tap any column header to cycle blur levels. Every row needs at least one identical twin.';

  root.append(
    liveRegion,
    topBar,
    verifyBanner,
    publishFeedback,
    inlineHint,
    tableWrap,
    actionBar,
    helperNote,
  );
  container.append(root);

  wireEvents(container, root, ctx);
}

async function runPrivacyVerifyReveal(root, view, ui, ctx, reducedMotion) {
  ui.isAnimating = true;
  root.dataset.btsVerifying = 'true';
  root.dataset.verifyPhase = 'scanning';
  const verifyBanner = root.querySelector('#bts-verify-banner');
  if (verifyBanner) {
    verifyBanner.textContent = 'Scanning shared groups…';
    verifyBanner.dataset.phase = 'scanning';
  }
  applyColumnsAndRows(root, view, ui, ctx);
  applySummaryAndControls(root, view, ui, ctx, { verifying: true });
  announceLive(root, ui, 'Scanning shared groups…');

  const phase1Ms = reducedMotion ? 140 : 280;
  const phase2Ms = reducedMotion ? 140 : 280;
  await waitMs(phase1Ms);

  if (!root.isConnected) {
    ui.isAnimating = false;
    return;
  }

  root.dataset.verifyPhase = 'verified';
  if (verifyBanner) {
    verifyBanner.textContent = 'Privacy Verified!';
    verifyBanner.dataset.phase = 'verified';
  }
  announceLive(root, ui, 'Privacy Verified! Publishing survey…');

  await waitMs(phase2Ms);

  if (!root.isConnected) {
    ui.isAnimating = false;
    return;
  }

  ui.isAnimating = false;
  root.dataset.btsVerifying = 'false';
  delete root.dataset.verifyPhase;
  root.dataset.solved = 'true';
  applyColumnsAndRows(root, view, ui, ctx);
  applySummaryAndControls(root, view, ui, ctx, { verifying: false });
  announceLive(root, ui, `Survey published at blur cost ${view.blurCost}.`);
}

export async function renderPlayfield(container, view, ctx) {
  buildSkeleton(container, view, ctx);
  const ui = getUiState(container);
  const root = container.querySelector('.bts-root');
  applySummaryAndControls(root, view, ui, ctx);
  applyColumnsAndRows(root, view, ui, ctx);
  applyActiveHint(root, ctx);
}

export async function updatePlayfield(container, view, ctx) {
  container.__btsCtx = ctx;
  const ui = getUiState(container);
  let root = container.querySelector('.bts-root');

  const sameStructure =
    root &&
    ui.lastPackId === view.packId &&
    ui.renderedColIds.length === view.columns.length &&
    view.columns.every((c, idx) => ui.renderedColIds[idx] === c.id) &&
    ui.renderedRowIds.length === view.rows.length &&
    view.rows.every((r, idx) => ui.renderedRowIds[idx] === r.id);

  if (!sameStructure) {
    buildSkeleton(container, view, ctx);
    root = container.querySelector('.bts-root');
  }

  const effects = Array.isArray(ctx?.effects) ? ctx.effects : [];
  const reducedMotion = Boolean(ctx?.reducedMotion);

  applyActiveHint(root, ctx);

  if (effects.includes('solved') && view.solved) {
    await runPrivacyVerifyReveal(root, view, ui, ctx, reducedMotion);
    return;
  }

  root.dataset.btsVerifying = 'false';
  root.dataset.solved = String(Boolean(view.solved));
  applySummaryAndControls(root, view, ui, ctx);
  applyColumnsAndRows(root, view, ui, ctx);

  if (effects.includes('blur_column')) {
    triggerColumnBlurSweep(root, view, ui, ctx);
    announceLive(root, ui, `${view.matchedCount} of ${view.totalRows} rows paired. Blur cost ${view.blurCost}.`);
  } else if (effects.includes('publish_blocked') && view.publishWarning) {
    announceLive(root, ui, view.publishWarning);
  }
}
