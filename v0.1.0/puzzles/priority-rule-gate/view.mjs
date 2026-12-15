function formatRuleLabel(rule) {
  const cond = Object.values(rule?.match ?? {})
    .filter((v) => v !== undefined && v !== null && String(v) !== '')
    .join(' & ');
  return cond ? `If ${cond} → ${rule.targetLane}` : String(rule?.label ?? rule?.code ?? '');
}
import { iconSvg } from './icon.mjs';

function createEmblemSpan(svgMarkup, className) {
  const span = document.createElement('span');
  span.className = className;
  span.setAttribute('aria-hidden', 'true');
  if (typeof DOMParser !== 'undefined' && typeof svgMarkup === 'string') {
    const doc = new DOMParser().parseFromString(svgMarkup.trim(), 'image/svg+xml');
    if (doc?.documentElement && doc.documentElement.tagName.toLowerCase() === 'svg' && !doc.querySelector('parsererror')) {
      span.append(document.importNode(doc.documentElement, true));
    }
  }
  return span;
}

const UI_STATE_BY_CONTAINER = new WeakMap();

const BAND_COLOR_SWATCHES = Object.freeze({
  Red: '#ef4444',
  Blue: '#3b82f6',
  Amber: '#f59e0b',
  Teal: '#14b8a6',
  Slate: '#64748b',
  Mint: '#34d399',
  Coral: '#fb7185',
  Gold: '#eab308',
});

function getUiState(container) {
  let state = UI_STATE_BY_CONTAINER.get(container);
  if (!state) {
    state = {
      selectedRuleId: null,
      grabbedRuleId: null,
      grabStartOrder: null,
      stagedOrder: null,
      draggedRuleId: null,
      isAnimating: false,
      isCommittingOrder: false,
      liveToggle: false,
      lastRenderedPackId: null,
      renderedRuleIds: [],
      lastRuleOrder: [],
    };
    UI_STATE_BY_CONTAINER.set(container, state);
  }
  return state;
}

function clearGrabState(ui) {
  ui.grabbedRuleId = null;
  ui.grabStartOrder = null;
  ui.stagedOrder = null;
}

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getGuestMarkersMap(constraints) {
  const map = new Map();
  for (const c of constraints ?? []) {
    const marker = c.badge || '';
    if (!marker) continue;
    const ids = Array.isArray(c.guestIds) ? c.guestIds : c.guestId ? [c.guestId] : [];
    for (const gid of ids) {
      if (!map.has(gid)) map.set(gid, []);
      map.get(gid).push({ marker, label: c.label });
    }
  }
  return map;
}

function formatConstraintBadge(conStat) {
  if (!conStat) return '';
  const lanes = Array.isArray(conStat.actualLanes) ? conStat.actualLanes : [];
  if (conStat.type === 'together') {
    return conStat.satisfied
      ? '✓ Same lane'
      : `✕ Split up (${lanes[0] ?? '?'} / ${lanes[1] ?? '?'})`;
  }
  if (conStat.type === 'apart') {
    return conStat.satisfied
      ? '✓ Separated'
      : `✕ Same lane (${lanes[0] ?? '?'})`;
  }
  if (conStat.type === 'lane') {
    return conStat.satisfied
      ? `✓ In ${conStat.laneId}`
      : `✕ Sent to ${lanes[0] ?? '?'}`;
  }
  if (conStat.type === 'not-lane') {
    return conStat.satisfied
      ? `✓ Out of ${conStat.laneId}`
      : `✕ Sent to ${lanes[0] ?? '?'}`;
  }
  return conStat.satisfied ? '✓ Met' : '✕ Conflict';
}

function formatCaughtEarlierText(stat, allValid) {
  if (!stat || stat.shadowedCount <= 0) return '';
  if (allValid) {
    return `${stat.shadowedCount} already routed above`;
  }
  const blockers = [...new Set(stat.shadowedGuests.map((sg) => sg.byRuleCode))];
  const names = stat.shadowedGuests.map((sg) => sg.guestName);
  if (stat.shadowedCount === 1) {
    return `Caught earlier by ${blockers[0]} (${names[0]})`;
  }
  return `${stat.shadowedCount} caught earlier by ${blockers.join(', ')} (${names.join(', ')})`;
}

function buildGuestTraitsLine(traits) {
  const wrap = document.createElement('div');
  wrap.className = 'prg-guest-traits-line';
  const entries = Object.entries(traits ?? {});
  entries.forEach(([key, rawVal], idx) => {
    const val = String(rawVal);
    if (idx > 0) {
      const sep = document.createElement('span');
      sep.className = 'prg-trait-sep';
      sep.textContent = ' · ';
      sep.setAttribute('aria-hidden', 'true');
      wrap.append(sep);
    }
    const item = document.createElement('span');
    item.className = 'prg-trait-item';
    if ((key === 'band' || key === 'wristband') && BAND_COLOR_SWATCHES[val]) {
      const dot = document.createElement('span');
      dot.className = 'prg-color-dot';
      dot.style.backgroundColor = BAND_COLOR_SWATCHES[val];
      dot.setAttribute('aria-hidden', 'true');
      item.append(dot);
    }
    item.append(document.createTextNode(val));
    wrap.append(item);
  });
  return wrap;
}

function buildSkeleton(container, view, ctx) {
  container.innerHTML = '';
  const ui = getUiState(container);
  ui.selectedRuleId = null;
  clearGrabState(ui);
  ui.draggedRuleId = null;
  ui.isAnimating = false;
  ui.isCommittingOrder = false;
  ui.lastRenderedPackId = view.packId;
  ui.renderedRuleIds = view.rules.map((r) => r.id);
  ui.lastRuleOrder = [...view.ruleOrder];

  const root = document.createElement('div');
  root.className = 'prg-root';
  root.dataset.animating = 'false';
  root.dataset.cascadeComplete = view.evaluation ? 'true' : 'false';

  const liveRegion = document.createElement('div');
  liveRegion.id = 'prg-aria-live';
  liveRegion.className = 'prg-sr-only';
  liveRegion.setAttribute('aria-live', 'polite');
  liveRegion.setAttribute('aria-atomic', 'true');

  const board = document.createElement('div');
  board.className = 'prg-board';

  // Compact sticky Target Lanes strip for mobile viewports (< 780px)
  const stickyLanes = document.createElement('div');
  stickyLanes.className = 'prg-sticky-lanes';
  stickyLanes.id = 'prg-sticky-lanes';
  stickyLanes.setAttribute('aria-hidden', 'true');
  for (const lane of view.lanes) {
    const pill = document.createElement('div');
    pill.className = 'prg-sticky-lane';
    pill.dataset.laneId = lane.id;
    pill.dataset.status = 'pending';
    const nameEl = document.createElement('span');
    nameEl.className = 'prg-sticky-lane-name';
    nameEl.textContent = lane.label;
    const countEl = document.createElement('span');
    countEl.className = 'prg-sticky-lane-count';
    countEl.textContent = `0/${lane.capacity}`;
    pill.append(nameEl, countEl);
    stickyLanes.append(pill);
  }
  if (view.constraints.length > 0) {
    const rulesBadge = document.createElement('div');
    rulesBadge.className = 'prg-sticky-rules';
    rulesBadge.id = 'prg-sticky-rules';
    rulesBadge.dataset.status = 'pending';
    rulesBadge.textContent = `Rules 0/${view.constraints.length}`;
    stickyLanes.append(rulesBadge);
  }

  // Left zone: Priority Rule Stack + Action Bar (Swaps + Status + Test Gate)
  const stackPanel = document.createElement('section');
  stackPanel.className = 'prg-zone prg-stack-zone';
  stackPanel.setAttribute('aria-label', 'Priority rule stack');

  const stackHead = document.createElement('div');
  stackHead.className = 'prg-zone-head';
  const stackTitleWrap = document.createElement('div');
  stackTitleWrap.className = 'prg-zone-title-wrap';
  const stackEmblem = createEmblemSpan(iconSvg, 'prg-head-emblem');
  const stackTitle = document.createElement('h2');
  stackTitle.className = 'prg-zone-title';
  stackTitle.textContent = 'Gate Rule Stack';
  stackTitleWrap.append(stackEmblem, stackTitle);
  const stackSub = document.createElement('p');
  stackSub.className = 'prg-zone-sub';
  stackSub.textContent = 'Top-to-bottom · First match wins';
  stackHead.append(stackTitleWrap, stackSub);

  const ruleList = document.createElement('ol');
  ruleList.className = 'prg-rule-list';
  ruleList.id = 'prg-rule-list';

  for (let i = 0; i < view.rules.length; i += 1) {
    const rule = view.rules[i];
    const item = document.createElement('li');
    item.className = 'prg-rule-card';
    item.draggable = true;
    item.dataset.ruleId = rule.id;
    item.dataset.ruleCode = rule.code;
    item.dataset.ruleIndex = String(i);
    item.dataset.selected = 'false';
    item.dataset.grabbed = 'false';

    const tile = document.createElement('div');
    tile.className = 'prg-rule-tile';
    tile.tabIndex = 0;
    tile.setAttribute('role', 'button');
    tile.setAttribute('aria-roledescription', 'sortable rule');
    tile.setAttribute('aria-pressed', 'false');
    tile.dataset.focusKey = `rule-card-${rule.id}`;

    const mainRow = document.createElement('div');
    mainRow.className = 'prg-rule-main';

    const grip = document.createElement('span');
    grip.className = 'prg-drag-grip';
    grip.textContent = '⋮⋮';
    grip.setAttribute('aria-hidden', 'true');

    const rankBadge = document.createElement('span');
    rankBadge.className = 'prg-rank-badge';
    rankBadge.textContent = `#${i + 1}`;

    const codeBadge = document.createElement('span');
    codeBadge.className = 'prg-rule-code';
    codeBadge.textContent = rule.code;

    const ruleText = document.createElement('span');
    ruleText.className = 'prg-rule-text';
    ruleText.textContent = formatRuleLabel(rule);

    mainRow.append(grip, rankBadge, codeBadge, ruleText);

    const traceRow = document.createElement('div');
    traceRow.className = 'prg-rule-trace-row';
    traceRow.hidden = true;
    const pillsWrap = document.createElement('div');
    pillsWrap.className = 'prg-trace-pills';
    const hitsPill = document.createElement('span');
    hitsPill.className = 'prg-pill prg-hits-pill';
    hitsPill.hidden = true;
    const caughtPill = document.createElement('span');
    caughtPill.className = 'prg-pill prg-caught-pill';
    caughtPill.hidden = true;
    pillsWrap.append(hitsPill, caughtPill);

    const stepBadge = document.createElement('span');
    stepBadge.className = 'prg-pill prg-step-pill';
    stepBadge.hidden = true;
    traceRow.append(pillsWrap, stepBadge);

    tile.append(mainRow, traceRow);
    item.append(tile);
    ruleList.append(item);
  }

  const fallbackCard = document.createElement('div');
  fallbackCard.className = 'prg-fallback-card';
  fallbackCard.id = 'prg-fallback-card';
  const fallbackLabel = document.createElement('span');
  fallbackLabel.textContent = `Else (Fallback) → ${view.fallbackLane}`;
  const fallbackCount = document.createElement('span');
  fallbackCount.className = 'prg-pill';
  fallbackCount.id = 'prg-fallback-count';
  fallbackCount.hidden = true;
  fallbackCard.append(fallbackLabel, fallbackCount);

  const actionBar = document.createElement('div');
  actionBar.className = 'prg-action-bar';

  const testBtn = document.createElement('button');
  testBtn.type = 'button';
  testBtn.id = 'prg-test-gate-btn';
  testBtn.className = 'prg-test-btn';
  testBtn.dataset.focusKey = 'test-gate';
  testBtn.textContent = 'Test Gate';

  const actionMeta = document.createElement('div');
  actionMeta.className = 'prg-action-meta';

  const swapsPill = document.createElement('span');
  swapsPill.className = 'prg-swaps-text';
  swapsPill.id = 'prg-swaps-pill';

  const statusPill = document.createElement('span');
  statusPill.className = 'prg-status-text';
  statusPill.id = 'prg-hud-status';

  actionMeta.append(swapsPill, statusPill);
  actionBar.append(testBtn, actionMeta);

  const swapHint = document.createElement('p');
  swapHint.className = 'prg-swap-hint';
  swapHint.id = 'prg-swap-hint';
  swapHint.textContent = 'Drag, tap two rules to swap, or press Space + ↑/↓ to reorder.';

  const inlineHint = document.createElement('p');
  inlineHint.id = 'prg-inline-hint';
  inlineHint.className = 'prg-inline-hint';
  inlineHint.setAttribute('role', 'status');
  inlineHint.hidden = true;

  stackPanel.append(stackHead, ruleList, fallbackCard, actionBar, swapHint, inlineHint);

  // Right column: Target Lanes + Special Guest Rules + Guest Queue
  const rightCol = document.createElement('div');
  rightCol.className = 'prg-right-col';

  const lanesPanel = document.createElement('section');
  lanesPanel.className = 'prg-zone prg-lanes-zone';
  lanesPanel.setAttribute('aria-label', 'Target entry lanes');

  const lanesHead = document.createElement('div');
  lanesHead.className = 'prg-zone-head';
  const lanesTitle = document.createElement('h2');
  lanesTitle.className = 'prg-zone-title';
  lanesTitle.textContent = 'Target Lanes';
  const lanesSub = document.createElement('p');
  lanesSub.className = 'prg-zone-sub';
  lanesSub.textContent = 'Fill each lane to exact capacity';
  lanesHead.append(lanesTitle, lanesSub);

  const lanesGrid = document.createElement('div');
  lanesGrid.className = 'prg-lanes-grid';
  lanesGrid.id = 'prg-lanes-grid';

  for (const lane of view.lanes) {
    const laneCard = document.createElement('div');
    laneCard.className = 'prg-lane-card';
    laneCard.dataset.laneId = lane.id;

    const laneHead = document.createElement('div');
    laneHead.className = 'prg-lane-head';
    const laneName = document.createElement('span');
    laneName.className = 'prg-lane-name';
    laneName.textContent = lane.label;
    const laneCount = document.createElement('span');
    laneCount.className = 'prg-lane-count';
    laneCount.textContent = `0/${lane.capacity}`;
    laneHead.append(laneName, laneCount);

    const pips = document.createElement('div');
    pips.className = 'prg-lane-pips';
    for (let p = 0; p < lane.capacity; p += 1) {
      const pip = document.createElement('span');
      pip.className = 'prg-pip';
      pips.append(pip);
    }

    const guestChips = document.createElement('div');
    guestChips.className = 'prg-lane-guests';

    laneCard.append(laneHead, pips, guestChips);
    lanesGrid.append(laneCard);
  }

  lanesPanel.append(lanesHead, lanesGrid);

  if (view.constraints.length > 0) {
    const conSection = document.createElement('div');
    conSection.className = 'prg-constraints-section';
    const conTitle = document.createElement('h3');
    conTitle.className = 'prg-constraints-heading';
    conTitle.textContent = 'Special Guest Rules';

    const conList = document.createElement('ul');
    conList.className = 'prg-constraints-list';
    conList.id = 'prg-constraints-list';
    for (const constraint of view.constraints) {
      const li = document.createElement('li');
      li.className = 'prg-constraint-item';
      li.dataset.constraintId = constraint.id;

      const labelWrap = document.createElement('span');
      labelWrap.className = 'prg-constraint-label';
      if (constraint.badge) {
        const badgeMarker = document.createElement('span');
        badgeMarker.className = 'prg-constraint-marker';
        badgeMarker.textContent = constraint.badge;
        labelWrap.append(badgeMarker);
      }
      const textSpan = document.createElement('span');
      textSpan.textContent = constraint.label;
      labelWrap.append(textSpan);

      const badgeSpan = document.createElement('span');
      badgeSpan.className = 'prg-constraint-badge';
      badgeSpan.hidden = true;
      li.append(labelWrap, badgeSpan);
      conList.append(li);
    }
    conSection.append(conTitle, conList);
    lanesPanel.append(conSection);
  }

  const guestsPanel = document.createElement('section');
  guestsPanel.className = 'prg-zone prg-guests-zone';
  guestsPanel.setAttribute('aria-label', 'Arrival queue');

  const guestsHead = document.createElement('div');
  guestsHead.className = 'prg-zone-head';
  const guestsTitle = document.createElement('h2');
  guestsTitle.className = 'prg-zone-title';
  guestsTitle.textContent = 'Guest Queue';
  const guestsSub = document.createElement('p');
  guestsSub.className = 'prg-zone-sub';
  guestsSub.textContent = 'Checked top-to-bottom on Test Gate';
  guestsHead.append(guestsTitle, guestsSub);

  const guestList = document.createElement('div');
  guestList.className = 'prg-guest-list';
  guestList.id = 'prg-guest-list';

  const guestMarkers = getGuestMarkersMap(view.constraints);

  for (const guest of view.guests) {
    const card = document.createElement('div');
    card.className = 'prg-guest-card';
    card.dataset.guestId = guest.id;

    const top = document.createElement('div');
    top.className = 'prg-guest-top';

    const nameGroup = document.createElement('span');
    nameGroup.className = 'prg-guest-name-group';
    const nameEl = document.createElement('span');
    nameEl.className = 'prg-guest-name';
    nameEl.textContent = guest.name;
    nameGroup.append(nameEl);

    const markers = guestMarkers.get(guest.id) ?? [];
    for (const m of markers) {
      const markerTag = document.createElement('span');
      markerTag.className = 'prg-guest-rule-tag';
      markerTag.textContent = m.marker;
      markerTag.title = m.label;
      nameGroup.append(markerTag);
    }

    const laneBadge = document.createElement('span');
    laneBadge.className = 'prg-pill prg-guest-lane';
    laneBadge.textContent = 'Waiting';
    laneBadge.dataset.tone = 'pending';
    top.append(nameGroup, laneBadge);

    const traitsLine = buildGuestTraitsLine(guest.traits);

    card.append(top, traitsLine);
    guestList.append(card);
  }

  guestsPanel.append(guestsHead, guestList);
  rightCol.append(lanesPanel, guestsPanel);

  board.append(stackPanel, rightCol);
  root.append(liveRegion, stickyLanes, board);
  container.append(root);

  wireEvents(container, root, ctx);
}

function getLatestCtx(container, fallbackCtx) {
  return container.__prgCtx ?? fallbackCtx;
}

function announceLive(root, ui, message) {
  const region = root.querySelector('#prg-aria-live');
  if (!region) return;
  ui.liveToggle = !ui.liveToggle;
  region.textContent = ui.liveToggle ? `${message}\u00A0` : message;
}

function wireEvents(container, root, initialCtx) {
  container.__prgCtx = initialCtx;

  const cancelPendingGrabToCommitted = (ui, ctx) => {
    if (!ui.grabbedRuleId) return;
    const restoreOrder = ui.grabStartOrder ? [...ui.grabStartOrder] : [...ui.lastRuleOrder];
    clearGrabState(ui);
    applyDomOrder(root, restoreOrder, {
      animateFlip: false,
      reducedMotion: Boolean(ctx?.reducedMotion),
      solved: Boolean(ctx?.complete),
      isAnimating: ui.isAnimating,
    });
  };

  const dispatchSwapRules = (fromRuleId, toRuleId) => {
    const ui = getUiState(container);
    const ctx = getLatestCtx(container, initialCtx);
    if (ui.isAnimating || ui.isCommittingOrder || ctx.complete) return;
    if (!fromRuleId || !toRuleId || fromRuleId === toRuleId) return;
    ui.selectedRuleId = null;
    ctx.dispatch({ type: 'SWAP_RULE', fromRuleId, toRuleId });
  };

  root.addEventListener('click', (event) => {
    const ui = getUiState(container);
    const ctx = getLatestCtx(container, initialCtx);
    if (ui.isAnimating || ui.isCommittingOrder) return;

    const testBtn = event.target.closest('#prg-test-gate-btn');
    if (testBtn) {
      if (ctx.complete) return;
      cancelPendingGrabToCommitted(ui, ctx);
      ui.selectedRuleId = null;
      ctx.dispatch({ type: 'TEST_GATE' });
      return;
    }

    if (ctx.complete) return;

    const ruleCard = event.target.closest('.prg-rule-card');
    if (ruleCard) {
      const ruleId = ruleCard.dataset.ruleId;
      cancelPendingGrabToCommitted(ui, ctx);
      if (!ui.selectedRuleId) {
        ui.selectedRuleId = ruleId;
        syncSelectionUi(root, ui.selectedRuleId, ui.grabbedRuleId);
      } else if (ui.selectedRuleId === ruleId) {
        ui.selectedRuleId = null;
        syncSelectionUi(root, null, null);
      } else {
        dispatchSwapRules(ui.selectedRuleId, ruleId);
      }
    }
  });

  root.addEventListener('keydown', (event) => {
    const ui = getUiState(container);
    const ctx = getLatestCtx(container, initialCtx);
    if (ui.isAnimating || ui.isCommittingOrder || ctx.complete) return;

    const ruleCard = event.target.closest('.prg-rule-card');
    const ruleTile = event.target.closest('.prg-rule-tile');
    if (!ruleCard || !ruleTile) return;

    const ruleId = ruleCard.dataset.ruleId;
    const ruleCode = ruleCard.dataset.ruleCode ?? ruleId.toUpperCase();

    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      ui.selectedRuleId = null;
      if (ui.grabbedRuleId === ruleId) {
        const startOrder = ui.grabStartOrder ? [...ui.grabStartOrder] : [...ui.lastRuleOrder];
        const targetOrder = ui.stagedOrder ? [...ui.stagedOrder] : [...startOrder];
        const finalIdx = targetOrder.indexOf(ruleId);
        const total = targetOrder.length;
        const diffIndices = [];
        for (let i = 0; i < startOrder.length; i += 1) {
          if (startOrder[i] !== targetOrder[i]) diffIndices.push(i);
        }
        clearGrabState(ui);
        syncSelectionUi(root, null, null);
        if (diffIndices.length === 0) {
          announceLive(root, ui, `Dropped Rule ${ruleCode} at position ${finalIdx + 1} of ${total} (unchanged).`);
          return;
        }
        const action = diffIndices.length === 2
          ? { type: 'SWAP_RULE', fromRuleId: startOrder[diffIndices[0]], toRuleId: startOrder[diffIndices[1]] }
          : { type: 'REORDER', order: targetOrder };
        ui.isCommittingOrder = true;
        Promise.resolve(ctx.dispatch(action)).finally(() => {
          ui.isCommittingOrder = false;
          const targetTile = root.querySelector(`[data-focus-key="rule-card-${ruleId}"]`);
          if (targetTile && document.activeElement !== targetTile && typeof targetTile.focus === 'function') {
            targetTile.focus({ preventScroll: true });
          }
          announceLive(root, ui, `Committed Rule ${ruleCode} at position ${finalIdx + 1} of ${total}.`);
        });
      } else {
        cancelPendingGrabToCommitted(ui, ctx);
        const baseOrder = [...ui.lastRuleOrder];
        ui.grabbedRuleId = ruleId;
        ui.grabStartOrder = baseOrder;
        ui.stagedOrder = [...baseOrder];
        const idx = ui.stagedOrder.indexOf(ruleId);
        syncSelectionUi(root, null, ui.grabbedRuleId);
        announceLive(
          root,
          ui,
          `Grabbed Rule ${ruleCode}, position ${idx + 1} of ${ui.stagedOrder.length}. Use Up or Down arrows to move, Space or Enter to commit, Escape to cancel.`,
        );
      }
      return;
    }

    if ((event.key === 'ArrowUp' || event.key === 'ArrowDown') && ui.grabbedRuleId === ruleId) {
      event.preventDefault();
      const order = ui.stagedOrder;
      const idx = order ? order.indexOf(ruleId) : -1;
      const delta = event.key === 'ArrowUp' ? -1 : 1;
      const nextIdx = idx + delta;
      if (idx >= 0 && nextIdx >= 0 && nextIdx < order.length) {
        [order[idx], order[nextIdx]] = [order[nextIdx], order[idx]];
        applyDomOrder(root, order, {
          animateFlip: true,
          reducedMotion: Boolean(ctx?.reducedMotion),
          solved: Boolean(ctx?.complete),
          isAnimating: ui.isAnimating,
          focusRuleId: ruleId,
        });
        syncSelectionUi(root, null, ui.grabbedRuleId);
        announceLive(
          root,
          ui,
          `Position ${nextIdx + 1} of ${order.length} (pending Enter/Space to commit or Escape to cancel).`,
        );
      }
      return;
    }

    if (event.key === 'Escape' && (ui.grabbedRuleId || ui.selectedRuleId)) {
      event.preventDefault();
      const wasGrabbed = ui.grabbedRuleId;
      const restoreOrder = ui.grabStartOrder ? [...ui.grabStartOrder] : [...ui.lastRuleOrder];
      clearGrabState(ui);
      ui.selectedRuleId = null;
      if (wasGrabbed) {
        applyDomOrder(root, restoreOrder, {
          animateFlip: true,
          reducedMotion: Boolean(ctx?.reducedMotion),
          solved: Boolean(ctx?.complete),
          isAnimating: ui.isAnimating,
          focusRuleId: ruleId,
        });
        syncSelectionUi(root, null, null);
        const restoredPos = restoreOrder.indexOf(ruleId) + 1;
        announceLive(
          root,
          ui,
          `Cancelled move — Rule ${ruleCode} kept at position ${restoredPos} of ${restoreOrder.length}.`,
        );
      } else {
        syncSelectionUi(root, null, null);
      }
    }
  });

  root.addEventListener('dragstart', (event) => {
    const ui = getUiState(container);
    const ctx = getLatestCtx(container, initialCtx);
    const card = event.target.closest('.prg-rule-card');
    if (!card || ui.isAnimating || ui.isCommittingOrder || ctx.complete) {
      event.preventDefault();
      return;
    }
    cancelPendingGrabToCommitted(ui, ctx);
    ui.draggedRuleId = card.dataset.ruleId;
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', card.dataset.ruleId);
    }
  });

  root.addEventListener('dragover', (event) => {
    const ui = getUiState(container);
    const card = event.target.closest('.prg-rule-card');
    if (!card || !ui.draggedRuleId || card.dataset.ruleId === ui.draggedRuleId) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    card.dataset.dropTarget = 'true';
  });

  root.addEventListener('dragleave', (event) => {
    const card = event.target.closest('.prg-rule-card');
    if (card) {
      delete card.dataset.dropTarget;
    }
  });

  root.addEventListener('drop', (event) => {
    const ui = getUiState(container);
    const card = event.target.closest('.prg-rule-card');
    if (!card || !ui.draggedRuleId) return;
    event.preventDefault();
    delete card.dataset.dropTarget;
    const fromRuleId = ui.draggedRuleId;
    const toRuleId = card.dataset.ruleId;
    ui.draggedRuleId = null;
    dispatchSwapRules(fromRuleId, toRuleId);
  });

  root.addEventListener('dragend', () => {
    const ui = getUiState(container);
    ui.draggedRuleId = null;
    for (const card of root.querySelectorAll('.prg-rule-card')) {
      delete card.dataset.dropTarget;
    }
  });
}

function syncSelectionUi(root, selectedRuleId, grabbedRuleId) {
  for (const card of root.querySelectorAll('.prg-rule-card')) {
    const isSelected = card.dataset.ruleId === selectedRuleId;
    const isGrabbed = card.dataset.ruleId === grabbedRuleId;
    card.dataset.selected = String(isSelected);
    card.dataset.grabbed = String(isGrabbed);
    const tile = card.querySelector('.prg-rule-tile');
    if (tile) {
      tile.setAttribute('aria-pressed', String(isSelected || isGrabbed));
    }
  }
  const hint = root.querySelector('#prg-swap-hint');
  if (hint) {
    if (grabbedRuleId) {
      hint.textContent = 'Use ↑ / ↓ arrows to move this rule, Space or Enter to commit (Esc to cancel).';
    } else if (selectedRuleId) {
      hint.textContent = 'Tap another rule card to swap positions (Esc to cancel).';
    } else {
      hint.textContent = 'Drag, tap two rules to swap, or press Space + ↑/↓ to reorder.';
    }
  }
}

function applyDomOrder(
  root,
  orderIds,
  { animateFlip = false, reducedMotion = false, solved = false, isAnimating = false, focusRuleId = null } = {},
) {
  const ruleList = root.querySelector('#prg-rule-list');
  const cardsById = new Map([...ruleList.querySelectorAll('.prg-rule-card')].map((el) => [el.dataset.ruleId, el]));

  const prevFocus = typeof document !== 'undefined' ? document.activeElement : null;
  const prevFocusKey = focusRuleId ? `rule-card-${focusRuleId}` : (prevFocus?.dataset?.focusKey ?? null);

  const firstTops = new Map();
  if (animateFlip) {
    for (const [id, el] of cardsById) {
      firstTops.set(id, el.getBoundingClientRect().top);
    }
  }

  orderIds.forEach((ruleId, index) => {
    const card = cardsById.get(ruleId);
    if (!card) return;
    card.dataset.ruleIndex = String(index);
    card.draggable = !solved && !isAnimating;
    const tile = card.querySelector('.prg-rule-tile');
    if (tile) {
      tile.setAttribute('aria-disabled', String(Boolean(solved || isAnimating)));
    }

    const rankBadge = card.querySelector('.prg-rank-badge');
    if (rankBadge) rankBadge.textContent = `#${index + 1}`;

    ruleList.append(card);
  });

  if (animateFlip) {
    for (const [id, card] of cardsById) {
      const firstTop = firstTops.get(id);
      const lastTop = card.getBoundingClientRect().top;
      const deltaY = firstTop !== undefined ? firstTop - lastTop : 0;
      if (deltaY !== 0) {
        if (reducedMotion) {
          card.classList.remove('prg-reduced-reorder');
          void card.offsetWidth;
          card.classList.add('prg-reduced-reorder');
        } else {
          card.style.transition = 'none';
          card.style.transform = `translateY(${deltaY}px)`;
          void card.offsetWidth;
          card.style.transition = 'transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1)';
          card.style.transform = '';
        }
      }
    }
  }

  if (prevFocusKey && (!document.activeElement || !root.contains(document.activeElement) || document.activeElement.dataset?.focusKey !== prevFocusKey) && !solved) {
    const sameTarget = root.querySelector(`[data-focus-key="${prevFocusKey}"]`);
    if (sameTarget && typeof sameTarget.focus === 'function') {
      sameTarget.focus({ preventScroll: true });
    }
  }
}

function syncRuleOrderDom(root, view, ui, { animateFlip = false, reducedMotion = false } = {}) {
  if (view.solved) {
    clearGrabState(ui);
    ui.selectedRuleId = null;
  }

  applyDomOrder(
    root,
    view.rules.map((r) => r.id),
    {
      animateFlip,
      reducedMotion,
      solved: Boolean(view.solved),
      isAnimating: Boolean(ui.isAnimating),
    },
  );

  syncSelectionUi(root, ui.selectedRuleId, ui.grabbedRuleId);
}

function clearStepHighlights(root) {
  for (const card of root.querySelectorAll('.prg-rule-card')) {
    delete card.dataset.stepResult;
    delete card.dataset.blockedStep;
    const stepPill = card.querySelector('.prg-step-pill');
    if (stepPill) {
      stepPill.textContent = '';
      stepPill.hidden = true;
    }
  }
  const fallbackCard = root.querySelector('#prg-fallback-card');
  if (fallbackCard) delete fallbackCard.dataset.stepResult;
  for (const guestCard of root.querySelectorAll('.prg-guest-card')) {
    delete guestCard.dataset.scanning;
  }
}

function syncStickyLane(root, laneId, count, capacity, status) {
  const pill = root.querySelector(`.prg-sticky-lane[data-lane-id="${laneId}"]`);
  if (!pill) return;
  pill.dataset.status = status;
  const countEl = pill.querySelector('.prg-sticky-lane-count');
  if (countEl) countEl.textContent = `${count}/${capacity}`;
}

function syncStickyRules(root, satisfiedCount, totalCount, tested) {
  const badge = root.querySelector('#prg-sticky-rules');
  if (!badge) return;
  badge.dataset.status = !tested ? 'pending' : satisfiedCount === totalCount ? 'exact' : 'warn';
  badge.textContent = !tested ? `Rules ?/${totalCount}` : `Rules ${satisfiedCount}/${totalCount}`;
}

function renderLaneState(laneCard, laneCapacity, guestNames, status) {
  laneCard.dataset.status = status;
  const countEl = laneCard.querySelector('.prg-lane-count');
  if (countEl) countEl.textContent = `${guestNames.length}/${laneCapacity}`;

  const pipsWrap = laneCard.querySelector('.prg-lane-pips');
  if (pipsWrap) {
    pipsWrap.innerHTML = '';
    const pipTotal = Math.max(laneCapacity, guestNames.length);
    for (let i = 0; i < pipTotal; i += 1) {
      const pip = document.createElement('span');
      pip.className = 'prg-pip';
      if (i < laneCapacity && i < guestNames.length) {
        pip.dataset.filled = 'true';
      } else if (i >= laneCapacity && i < guestNames.length) {
        pip.dataset.overflow = 'true';
      }
      pipsWrap.append(pip);
    }
  }

  const chipsWrap = laneCard.querySelector('.prg-lane-guests');
  if (chipsWrap) {
    chipsWrap.innerHTML = '';
    for (const name of guestNames) {
      const chip = document.createElement('span');
      chip.className = 'prg-lane-guest-chip';
      chip.textContent = name;
      chipsWrap.append(chip);
    }
  }
}

function applyEvaluationState(root, view) {
  const evaluation = view.evaluation;
  const guestNameById = new Map(view.guests.map((g) => [g.id, g.name]));
  const ruleLabelById = new Map(view.rules.map((r) => [r.id, `${r.code}: ${r.label}`]));

  const swapsPill = root.querySelector('#prg-swaps-pill');
  if (swapsPill) swapsPill.textContent = `Swaps: ${view.swaps} · Par ${view.par}`;

  const statusPill = root.querySelector('#prg-hud-status');
  const testBtn = root.querySelector('#prg-test-gate-btn');
  if (testBtn) {
    testBtn.disabled = view.solved;
    testBtn.textContent = view.solved ? 'Gate Solved' : 'Test Gate';
  }

  clearStepHighlights(root);

  if (!evaluation) {
    if (statusPill) {
      statusPill.textContent = 'Order updated - press Test Gate';
      statusPill.dataset.tone = 'pending';
    }
    for (const card of root.querySelectorAll('.prg-rule-card')) {
      const traceRow = card.querySelector('.prg-rule-trace-row');
      const hitsPill = card.querySelector('.prg-hits-pill');
      const caughtPill = card.querySelector('.prg-caught-pill');
      if (hitsPill) {
        hitsPill.textContent = '';
        hitsPill.hidden = true;
      }
      if (caughtPill) {
        caughtPill.textContent = '';
        caughtPill.hidden = true;
      }
      if (traceRow) traceRow.hidden = true;
    }
    const fallbackCount = root.querySelector('#prg-fallback-count');
    if (fallbackCount) {
      fallbackCount.textContent = '';
      fallbackCount.hidden = true;
    }
    for (const lane of view.lanes) {
      const laneCard = root.querySelector(`.prg-lane-card[data-lane-id="${lane.id}"]`);
      if (laneCard) renderLaneState(laneCard, lane.capacity, [], 'pending');
      syncStickyLane(root, lane.id, 0, lane.capacity, 'pending');
    }
    syncStickyRules(root, 0, view.constraints.length, false);
    for (const item of root.querySelectorAll('.prg-constraint-item')) {
      delete item.dataset.satisfied;
      const badge = item.querySelector('.prg-constraint-badge');
      if (badge) {
        badge.textContent = '';
        badge.hidden = true;
      }
    }
    for (const guestCard of root.querySelectorAll('.prg-guest-card')) {
      const laneBadge = guestCard.querySelector('.prg-guest-lane');
      if (laneBadge) {
        laneBadge.textContent = 'Waiting';
        laneBadge.dataset.tone = 'pending';
      }
      guestCard.removeAttribute('title');
    }
    root.dataset.cascadeComplete = 'false';
    return;
  }

  if (statusPill) {
    if (evaluation.allValid) {
      statusPill.textContent = 'Gate Balanced!';
      statusPill.dataset.tone = 'solved';
    } else if (evaluation.allLanesBalanced && !evaluation.allConstraintsSatisfied) {
      statusPill.textContent = 'Lanes full · Special rule conflict';
      statusPill.dataset.tone = 'warn';
    } else {
      statusPill.textContent = 'Unbalanced — reorder & Test Gate';
      statusPill.dataset.tone = 'warn';
    }
  }

  for (const stat of evaluation.ruleStats) {
    const card = root.querySelector(`.prg-rule-card[data-rule-id="${stat.ruleId}"]`);
    if (!card) continue;
    const traceRow = card.querySelector('.prg-rule-trace-row');
    const hitsPill = card.querySelector('.prg-hits-pill');
    const caughtPill = card.querySelector('.prg-caught-pill');

    if (hitsPill) {
      hitsPill.textContent = `${stat.hits} routed`;
      hitsPill.dataset.tone = stat.hits > 0 ? 'match' : 'pending';
      hitsPill.hidden = false;
    }
    if (caughtPill) {
      const caughtText = formatCaughtEarlierText(stat, evaluation.allValid);
      if (caughtText) {
        caughtPill.textContent = caughtText;
        caughtPill.dataset.tone = evaluation.allValid ? 'info' : 'caught';
        caughtPill.hidden = false;
      } else {
        caughtPill.textContent = '';
        caughtPill.hidden = true;
      }
    }
    if (traceRow) traceRow.hidden = false;
  }

  const fallbackCount = root.querySelector('#prg-fallback-count');
  if (fallbackCount) {
    fallbackCount.textContent = `${evaluation.fallbackStats.hits} fallback`;
    fallbackCount.dataset.tone = evaluation.fallbackStats.hits > 0 ? 'match' : 'pending';
    fallbackCount.hidden = false;
  }

  for (const laneStat of evaluation.laneStats) {
    const laneCard = root.querySelector(`.prg-lane-card[data-lane-id="${laneStat.id}"]`);
    if (laneCard) {
      renderLaneState(
        laneCard,
        laneStat.capacity,
        laneStat.guests.map((id) => guestNameById.get(id) ?? id),
        laneStat.status,
      );
    }
    syncStickyLane(root, laneStat.id, laneStat.guests.length, laneStat.capacity, laneStat.status);
  }
  const metConstraints = evaluation.constraintStats.filter((c) => c.satisfied).length;
  syncStickyRules(root, metConstraints, evaluation.constraintStats.length, true);

  for (const conStat of evaluation.constraintStats) {
    const item = root.querySelector(`.prg-constraint-item[data-constraint-id="${conStat.id}"]`);
    if (!item) continue;
    item.dataset.satisfied = String(conStat.satisfied);
    const badge = item.querySelector('.prg-constraint-badge');
    if (badge) {
      badge.textContent = formatConstraintBadge(conStat);
      badge.hidden = false;
    }
  }

  for (const trace of evaluation.guestTraces) {
    const guestCard = root.querySelector(`.prg-guest-card[data-guest-id="${trace.guestId}"]`);
    if (!guestCard) continue;
    const laneBadge = guestCard.querySelector('.prg-guest-lane');
    if (laneBadge) {
      laneBadge.textContent = `→ ${trace.finalLane}`;
      laneBadge.dataset.tone = 'match';
    }
    const matchedLabel = trace.matchedRuleId === '__fallback__'
      ? `Else (Fallback) → ${view.fallbackLane}`
      : (ruleLabelById.get(trace.matchedRuleId) ?? trace.matchedRuleId);
    guestCard.title = `Matched by ${matchedLabel}`;
  }

  root.dataset.cascadeComplete = 'true';
}

async function animateCascade(container, root, view, reducedMotion) {
  const ui = getUiState(container);
  const evaluation = view.evaluation;
  if (!evaluation) return;

  ui.isAnimating = true;
  root.dataset.animating = 'true';
  root.dataset.cascadeComplete = 'false';

  const testBtn = root.querySelector('#prg-test-gate-btn');
  if (testBtn) testBtn.disabled = true;

  if (reducedMotion) {
    applyEvaluationState(root, view);
    root.classList.add('prg-reduced-settle');
    await waitMs(280);
    root.classList.remove('prg-reduced-settle');
    ui.isAnimating = false;
    root.dataset.animating = 'false';
    syncRuleOrderDom(root, view, ui);
    return;
  }

  // Reset visual counters before per-guest cascade
  const ruleHits = Object.fromEntries(view.rules.map((r) => [r.id, 0]));
  const laneBuckets = Object.fromEntries(view.lanes.map((l) => [l.id, []]));
  let fallbackHits = 0;

  for (const lane of view.lanes) {
    const laneCard = root.querySelector(`.prg-lane-card[data-lane-id="${lane.id}"]`);
    if (laneCard) renderLaneState(laneCard, lane.capacity, [], 'under');
    syncStickyLane(root, lane.id, 0, lane.capacity, 'under');
  }
  syncStickyRules(root, 0, view.constraints.length, false);
  for (const rule of view.rules) {
    const card = root.querySelector(`.prg-rule-card[data-rule-id="${rule.id}"]`);
    if (!card) continue;
    const traceRow = card.querySelector('.prg-rule-trace-row');
    const hitsPill = card.querySelector('.prg-hits-pill');
    const caughtPill = card.querySelector('.prg-caught-pill');
    if (traceRow) traceRow.hidden = false;
    if (hitsPill) {
      hitsPill.textContent = '0 routed';
      hitsPill.dataset.tone = 'pending';
      hitsPill.hidden = false;
    }
    if (caughtPill) {
      caughtPill.textContent = '';
      caughtPill.hidden = true;
    }
  }
  const fallbackCount = root.querySelector('#prg-fallback-count');
  if (fallbackCount) {
    fallbackCount.textContent = '0 fallback';
    fallbackCount.hidden = false;
  }
  for (const item of root.querySelectorAll('.prg-constraint-item')) {
    delete item.dataset.satisfied;
    const badge = item.querySelector('.prg-constraint-badge');
    if (badge) {
      badge.textContent = '';
      badge.hidden = true;
    }
  }
  for (const guestCard of root.querySelectorAll('.prg-guest-card')) {
    const laneBadge = guestCard.querySelector('.prg-guest-lane');
    if (laneBadge) {
      laneBadge.textContent = 'Queued';
      laneBadge.dataset.tone = 'pending';
    }
  }

  const ruleCodeById = new Map(view.rules.map((r) => [r.id, r.code]));
  const perGuestMs = 135;

  // Per-guest cascade (~135 ms per guest)
  for (const trace of evaluation.guestTraces) {
    clearStepHighlights(root);
    const guestCard = root.querySelector(`.prg-guest-card[data-guest-id="${trace.guestId}"]`);
    if (guestCard) guestCard.dataset.scanning = 'true';

    const matchStep = trace.steps.find((s) => s.result === 'MATCH');
    const matchedCode = matchStep
      ? (matchStep.ruleId === '__fallback__' ? 'Else' : (ruleCodeById.get(matchStep.ruleId) ?? matchStep.ruleId))
      : '';

    if (matchStep?.ruleId === '__fallback__') {
      const fbCard = root.querySelector('#prg-fallback-card');
      if (fbCard) fbCard.dataset.stepResult = 'MATCH';
      fallbackHits += 1;
      if (fallbackCount) fallbackCount.textContent = `${fallbackHits} fallback`;
    } else if (matchStep) {
      const winCard = root.querySelector(`.prg-rule-card[data-rule-id="${matchStep.ruleId}"]`);
      if (winCard) {
        winCard.dataset.stepResult = 'MATCH';
        ruleHits[matchStep.ruleId] += 1;
        const hitsPill = winCard.querySelector('.prg-hits-pill');
        if (hitsPill) {
          hitsPill.textContent = `${ruleHits[matchStep.ruleId]} routed`;
          hitsPill.dataset.tone = 'match';
        }
      }
    }

    // Pulse any blocked matching rule below
    for (const step of trace.steps) {
      if (step.result === 'ALREADY_ROUTED' && step.wouldHaveMatched) {
        const blockedCard = root.querySelector(`.prg-rule-card[data-rule-id="${step.ruleId}"]`);
        if (blockedCard) {
          blockedCard.dataset.stepResult = 'ALREADY_ROUTED';
          blockedCard.dataset.blockedStep = 'true';
          const stepPill = blockedCard.querySelector('.prg-step-pill');
          if (stepPill) {
            stepPill.textContent = `Caught earlier by ${matchedCode}`;
            stepPill.dataset.tone = 'caught';
            stepPill.hidden = false;
          }
        }
      }
    }

    // Land guest chip into Target Lane + fill capacity pip
    laneBuckets[trace.finalLane].push(trace.guestName);
    const targetLane = view.lanes.find((l) => l.id === trace.finalLane);
    const laneCard = root.querySelector(`.prg-lane-card[data-lane-id="${trace.finalLane}"]`);
    if (laneCard && targetLane) {
      const count = laneBuckets[trace.finalLane].length;
      const status = count === targetLane.capacity ? 'exact' : count < targetLane.capacity ? 'under' : 'over';
      renderLaneState(laneCard, targetLane.capacity, laneBuckets[trace.finalLane], status);
      syncStickyLane(root, trace.finalLane, count, targetLane.capacity, status);
      const lastChip = laneCard.querySelector('.prg-lane-guest-chip:last-child');
      if (lastChip) lastChip.classList.add('prg-chip-land');
    }

    if (guestCard) {
      const laneBadge = guestCard.querySelector('.prg-guest-lane');
      if (laneBadge) {
        laneBadge.textContent = `→ ${trace.finalLane}`;
        laneBadge.dataset.tone = 'match';
      }
    }

    await waitMs(perGuestMs);
    if (guestCard) delete guestCard.dataset.scanning;
  }

  clearStepHighlights(root);

  // Special Guest Rules evaluate sequentially (~140 ms each)
  for (const conStat of evaluation.constraintStats) {
    const item = root.querySelector(`.prg-constraint-item[data-constraint-id="${conStat.id}"]`);
    if (item) {
      item.dataset.satisfied = String(conStat.satisfied);
      item.classList.add('prg-constraint-eval');
      const badge = item.querySelector('.prg-constraint-badge');
      if (badge) {
        badge.textContent = formatConstraintBadge(conStat);
        badge.hidden = false;
      }
      await waitMs(140);
      item.classList.remove('prg-constraint-eval');
    }
  }

  applyEvaluationState(root, view);

  // Synchronized green lock-in wave (~420 ms) when solved before #daily-post-solve opens
  if (evaluation.allValid) {
    root.classList.add('prg-solve-wave');
    await waitMs(420);
    root.classList.remove('prg-solve-wave');
  }

  ui.isAnimating = false;
  root.dataset.animating = 'false';
  syncRuleOrderDom(root, view, ui);
}

function applyActiveHint(root, ctx) {
  for (const card of root.querySelectorAll('.prg-rule-card')) {
    delete card.dataset.hintTarget;
    delete card.dataset.hintBlocker;
  }
  for (const guestCard of root.querySelectorAll('.prg-guest-card')) {
    delete guestCard.dataset.hintTarget;
  }

  const inlineHint = root.querySelector('#prg-inline-hint');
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

  if (target.ruleId) {
    const ruleCard = root.querySelector(`.prg-rule-card[data-rule-id="${target.ruleId}"]`);
    if (ruleCard) ruleCard.dataset.hintTarget = 'true';
  }
  if (target.blockerRuleId) {
    const blockerCard = root.querySelector(`.prg-rule-card[data-rule-id="${target.blockerRuleId}"]`);
    if (blockerCard) blockerCard.dataset.hintBlocker = 'true';
  }
  if (target.guestId) {
    const guestCard = root.querySelector(`.prg-guest-card[data-guest-id="${target.guestId}"]`);
    if (guestCard) guestCard.dataset.hintTarget = 'true';
  }
}

export async function renderPlayfield(container, view, ctx) {
  buildSkeleton(container, view, ctx);
  const ui = getUiState(container);
  const root = container.querySelector('.prg-root');
  syncRuleOrderDom(root, view, ui);
  applyEvaluationState(root, view);
  applyActiveHint(root, ctx);
}

export async function updatePlayfield(container, view, ctx) {
  container.__prgCtx = ctx;
  const ui = getUiState(container);
  let root = container.querySelector('.prg-root');

  const sameStructure =
    root &&
    ui.lastRenderedPackId === view.packId &&
    ui.renderedRuleIds.length === view.rules.length &&
    view.rules.every((r) => ui.renderedRuleIds.includes(r.id));

  if (!sameStructure) {
    buildSkeleton(container, view, ctx);
    root = container.querySelector('.prg-root');
  }

  const effects = Array.isArray(ctx?.effects) ? ctx.effects : [];
  const orderChanged =
    ui.lastRuleOrder.length === view.ruleOrder.length &&
    view.ruleOrder.some((id, idx) => ui.lastRuleOrder[idx] !== id);
  if (effects.includes('reset') || orderChanged) {
    ui.selectedRuleId = null;
    clearGrabState(ui);
  }
  ui.lastRuleOrder = [...view.ruleOrder];

  syncRuleOrderDom(root, view, ui, {
    animateFlip: orderChanged,
    reducedMotion: Boolean(ctx?.reducedMotion),
  });
  applyActiveHint(root, ctx);

  if (effects.includes('sim_run') && view.evaluation) {
    await animateCascade(container, root, view, Boolean(ctx?.reducedMotion));
    return;
  }

  applyEvaluationState(root, view);
}
