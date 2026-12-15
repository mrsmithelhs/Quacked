import { createOpener } from './opener.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';
const UI_STATE_BY_CONTAINER = new WeakMap();

function getUiState(container) {
  let state = UI_STATE_BY_CONTAINER.get(container);
  if (!state) {
    state = {
      isAnimating: false,
      lastPackId: null,
      lastDims: '',
      liveToggle: false,
      suppressSweep: false,
      ctx: null,
      pendingFocusKey: null,
      suppressFocusSelect: false,
      keyHandler: null,
    };
    UI_STATE_BY_CONTAINER.set(container, state);
  }
  return state;
}

function syncOpenerForPack(container, size) {
  if (typeof document === 'undefined' || !Number.isInteger(size)) return;
  const modal = container.closest?.('#daily-root')?.querySelector('#daily-opener-modal')
    ?? document.getElementById('daily-opener-modal');
  if (!modal) return;
  const sceneEl = modal.querySelector('.daily-opener-scene[data-scene-id="keypad-entry"]');
  if (!sceneEl) return;
  const sized = createOpener(size);
  const sceneData = sized.scenes[0];
  const captionEl = sceneEl.querySelector('.daily-opener-caption');
  if (captionEl && sceneData?.caption) {
    captionEl.textContent = sceneData.caption;
  }
  const stageEl = sceneEl.querySelector('.daily-opener-stage');
  if (stageEl && sceneData?.svgMarkup && typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(sceneData.svgMarkup.trim(), 'image/svg+xml');
    const svgEl = doc?.documentElement;
    if (svgEl && svgEl.tagName.toLowerCase() === 'svg' && !doc.querySelector('parsererror')) {
      stageEl.innerHTML = '';
      stageEl.append(document.importNode(svgEl, true));
    }
  }
}

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function announceLive(root, ui, message) {
  const region = root.querySelector('#gh-aria-live');
  if (!region) return;
  ui.liveToggle = !ui.liveToggle;
  region.textContent = ui.liveToggle ? `${message}\u00A0` : message;
}

function gateAriaLabel(g) {
  const dir = g.orientation === 'h'
    ? (g.c2 > g.c1 ? 'right' : 'left')
    : (g.r2 > g.r1 ? 'down' : 'up');
  return `Gate between row ${g.r1} column ${g.c1} and row ${g.r2} column ${g.c2}, opens ${dir} toward taller building`;
}

function createGateChevronSvg(g) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('xmlns', SVG_NS);
  svg.setAttribute('viewBox', '0 0 18 18');
  svg.setAttribute('class', 'gh-gate-svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const poly = document.createElementNS(SVG_NS, 'polyline');
  let pts;
  if (g.orientation === 'h') {
    pts = g.c2 > g.c1 ? '13,3 5,9 13,15' : '5,3 13,9 5,15';
  } else {
    pts = g.r2 > g.r1 ? '3,13 9,5 15,13' : '3,5 9,13 15,5';
  }
  poly.setAttribute('points', pts);
  poly.setAttribute('fill', 'none');
  poly.setAttribute('stroke', 'currentColor');
  poly.setAttribute('stroke-width', '2.8');
  poly.setAttribute('stroke-linecap', 'round');
  poly.setAttribute('stroke-linejoin', 'round');
  svg.append(poly);
  return svg;
}

function cellAriaLabel(cell, size) {
  const pos = `Row ${cell.r} column ${cell.c}`;
  if (cell.given) return `${pos}, fixed ${cell.value}-floor building`;
  if (cell.value) return `${pos}, ${cell.value} of ${size} floors. Press a digit to change it.`;
  return `${pos}, empty building lot. Choose 1 to ${size} floors.`;
}

function trackList(size) {
  const parts = [];
  for (let i = 0; i < size; i += 1) {
    if (i > 0) parts.push('16px');
    parts.push('minmax(0,1fr)');
  }
  return parts.join(' ');
}

function boardSubtitle(size) {
  return `Each row & column uses 1-${size} once (Sudoku style). Wide side of <, >, ^, or v faces the taller building.`;
}

function renderFloorBands(bar, floors) {
  if (!bar) return;
  const targetCount = floors > 0 ? floors : 0;
  if (bar.childElementCount === targetCount) return;
  bar.innerHTML = '';
  for (let i = 0; i < targetCount; i += 1) {
    const story = document.createElement('span');
    story.className = 'gh-floor';
    bar.append(story);
  }
}

function buildSkeleton(container, view) {
  container.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'gh-root';
  root.dataset.solved = String(Boolean(view.solved));

  const head = document.createElement('div');
  head.className = 'gh-head';
  const headText = document.createElement('div');
  headText.className = 'gh-head-text';
  const summary = document.createElement('p');
  summary.id = 'gh-progress-summary';
  summary.className = 'gh-summary';
  const sub = document.createElement('p');
  sub.id = 'gh-sub';
  sub.className = 'gh-sub';
  sub.textContent = boardSubtitle(view.size);
  headText.append(summary, sub);
  head.append(headText);
  root.append(head);

  const banner = document.createElement('p');
  banner.id = 'gh-status-banner';
  banner.className = 'gh-banner';
  banner.setAttribute('role', 'status');
  root.append(banner);

  const boardPanel = document.createElement('div');
  boardPanel.className = 'gh-board-panel';
  const board = document.createElement('div');
  board.className = 'gh-board';
  board.dataset.size = String(view.size);
  board.style.gridTemplateColumns = trackList(view.size);
  board.style.gridTemplateRows = trackList(view.size);
  board.setAttribute('role', 'group');
  board.setAttribute('aria-label', `${view.size} by ${view.size} building height grid`);
  boardPanel.append(board);
  root.append(boardPanel);

  const keypad = document.createElement('div');
  keypad.className = 'gh-keypad';
  keypad.setAttribute('role', 'group');
  keypad.setAttribute('aria-label', 'Building floor height keypad');
  for (let v = 1; v <= view.size; v += 1) {
    const key = document.createElement('button');
    key.type = 'button';
    key.id = `gh-key-${v}`;
    key.className = 'gh-key';
    key.dataset.action = 'set-height';
    key.dataset.value = String(v);
    key.textContent = String(v);
    key.setAttribute('aria-label', `Set ${v} ${v === 1 ? 'floor' : 'floors'}`);
    keypad.append(key);
  }
  const clearKey = document.createElement('button');
  clearKey.type = 'button';
  clearKey.id = 'gh-key-clear';
  clearKey.className = 'gh-key gh-key--clear';
  clearKey.dataset.action = 'clear-height';
  clearKey.textContent = 'Clear';
  clearKey.setAttribute('aria-label', 'Clear selected building square');
  keypad.append(clearKey);
  root.append(keypad);

  const actions = document.createElement('div');
  actions.className = 'gh-actions';
  const checkBtn = document.createElement('button');
  checkBtn.type = 'button';
  checkBtn.id = 'gh-check-btn';
  checkBtn.className = 'gh-check';
  checkBtn.dataset.action = 'check-grid';
  checkBtn.textContent = 'Check Buildings';
  actions.append(checkBtn);
  root.append(actions);

  const kbCue = document.createElement('p');
  kbCue.className = 'gh-kb-cue';
  kbCue.textContent = `Arrows move, 1-${view.size} fill, Backspace clears.`;
  root.append(kbCue);

  const hint = document.createElement('p');
  hint.id = 'gh-inline-hint';
  hint.className = 'gh-hint';
  hint.hidden = true;
  root.append(hint);

  const live = document.createElement('p');
  live.id = 'gh-aria-live';
  live.className = 'gh-live';
  live.setAttribute('aria-live', 'polite');
  root.append(live);

  container.append(root);
  wireEvents(container, root);
  const ui = getUiState(container);
  ui.lastPackId = view.packId;
  ui.lastDims = `${view.size}`;
}

function selectedCell(view) {
  return view.cells.find((cell) => cell.selected) ?? null;
}

function firstOpenEmpty(view) {
  return view.cells.find((cell) => !cell.given && !cell.value) ?? view.cells.find((cell) => !cell.given) ?? null;
}

function focusedCellFromDom(root, view) {
  const active = typeof document !== 'undefined' ? document.activeElement : null;
  const cellEl = active?.closest?.('[data-cell-key]');
  if (!cellEl || !root.contains(cellEl)) return null;
  const key = cellEl.dataset.cellKey;
  return view.cells.find((cell) => cell.key === key) ?? null;
}

function wireEvents(container, root) {
  if (root.dataset.ghWired === 'true') return;
  root.dataset.ghWired = 'true';

  const getCtx = () => getUiState(container).ctx;
  const dispatch = (action) => {
    const curCtx = getCtx();
    if (typeof curCtx?.dispatch === 'function') return curCtx.dispatch(action);
    return Promise.resolve();
  };

  root.addEventListener('focusin', (event) => {
    const ui = getUiState(container);
    if (ui.suppressFocusSelect || ui.ctx?.complete || ui.isAnimating) return;
    const cellBtn = event.target.closest?.('[data-cell-key]');
    if (!cellBtn || !root.contains(cellBtn) || cellBtn.classList.contains('gh-cell--given')) return;
    const view = container.__ghView;
    const key = cellBtn.dataset.cellKey;
    if (!view || selectedCell(view)?.key === key) return;
    const r = Number(cellBtn.dataset.r);
    const c = Number(cellBtn.dataset.c);
    if (Number.isInteger(r) && Number.isInteger(c)) {
      void dispatch({ type: 'SELECT_CELL', r, c });
    }
  });

  root.addEventListener('click', (event) => {
    const ui = getUiState(container);
    if (ui.ctx?.complete || ui.isAnimating) return;
    const cellBtn = event.target.closest('[data-cell-key]');
    if (cellBtn && root.contains(cellBtn)) {
      const r = Number(cellBtn.dataset.r);
      const c = Number(cellBtn.dataset.c);
      if (Number.isInteger(r) && Number.isInteger(c)) {
        ui.pendingFocusKey = cellBtn.dataset.cellKey;
        ui.suppressFocusSelect = true;
        cellBtn.focus?.({ preventScroll: true });
        ui.suppressFocusSelect = false;
        void dispatch({ type: 'SELECT_CELL', r, c });
      }
      return;
    }
    const keyBtn = event.target.closest('.gh-key');
    if (keyBtn && root.contains(keyBtn)) {
      const view = container.__ghView;
      if (!view) return;
      const target = selectedCell(view) ?? firstOpenEmpty(view);
      if (!target || target.given) return;
      if (keyBtn.dataset.action === 'clear-height') {
        void dispatch({ type: 'CLEAR_CELL', r: target.r, c: target.c });
      } else {
        const value = Number(keyBtn.dataset.value);
        if (Number.isInteger(value)) {
          void dispatch({ type: 'SET_CELL', r: target.r, c: target.c, value });
        }
      }
    }
  });

  const checkBtn = root.querySelector('#gh-check-btn');
  checkBtn?.addEventListener('click', () => {
    const ui = getUiState(container);
    if (ui.ctx?.complete || ui.isAnimating) return;
    void dispatch({ type: 'CHECK_GRID' });
  });

  const ui = getUiState(container);
  if (ui.keyHandler && typeof document !== 'undefined') {
    document.removeEventListener('keydown', ui.keyHandler);
    ui.keyHandler = null;
  }

  const onKeyDown = (event) => {
    if (!root.isConnected) {
      if (typeof document !== 'undefined') {
        document.removeEventListener('keydown', onKeyDown);
      }
      if (ui.keyHandler === onKeyDown) ui.keyHandler = null;
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (typeof document !== 'undefined') {
      const openerModal = document.getElementById('daily-opener-modal');
      if (openerModal && !openerModal.hidden) return;
    }
    if (event.target?.closest?.('#daily-opener-modal, input, textarea, select, [contenteditable="true"]')) {
      return;
    }
    if (ui.ctx?.complete || ui.isAnimating) return;
    const view = container.__ghView;
    if (!view) return;
    const size = view.size;
    const activeTarget = focusedCellFromDom(root, view);

    if (/^[1-9]$/.test(event.key)) {
      const value = Number(event.key);
      if (value < 1 || value > size) return;
      const target = activeTarget ?? selectedCell(view) ?? firstOpenEmpty(view);
      if (!target || target.given) return;
      event.preventDefault();
      void dispatch({ type: 'SET_CELL', r: target.r, c: target.c, value });
      return;
    }
    if (event.key === 'Backspace' || event.key === 'Delete') {
      const target = activeTarget ?? selectedCell(view) ?? firstOpenEmpty(view);
      if (!target || target.given) return;
      event.preventDefault();
      void dispatch({ type: 'CLEAR_CELL', r: target.r, c: target.c });
      return;
    }
    const moves = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    };
    const delta = moves[event.key];
    if (delta) {
      event.preventDefault();
      const anchor = activeTarget ?? selectedCell(view) ?? firstOpenEmpty(view) ?? { r: 1, c: 1 };
      const r = Math.min(size, Math.max(1, anchor.r + delta[0]));
      const c = Math.min(size, Math.max(1, anchor.c + delta[1]));
      const nextKey = `${r},${c}`;
      ui.pendingFocusKey = nextKey;
      const nextEl = root.querySelector(`#gh-cell-${r}-${c}`);
      ui.suppressFocusSelect = true;
      nextEl?.focus?.({ preventScroll: true });
      ui.suppressFocusSelect = false;
      void dispatch({ type: 'SELECT_CELL', r, c });
    }
  };

  if (typeof document !== 'undefined') {
    ui.keyHandler = onKeyDown;
    document.addEventListener('keydown', onKeyDown);
  }
}

function buildBoardOnce(root, view) {
  const board = root.querySelector('.gh-board');
  if (!board || board.dataset.built === view.packId) return board;
  board.dataset.built = view.packId;
  board.innerHTML = '';
  for (const cell of view.cells) {
    let el;
    if (cell.given) {
      el = document.createElement('div');
      el.className = 'gh-cell gh-cell--given';
      el.tabIndex = -1;
    } else {
      el = document.createElement('button');
      el.type = 'button';
      el.className = 'gh-cell gh-cell--open';
    }
    el.id = cell.domId;
    el.dataset.r = String(cell.r);
    el.dataset.c = String(cell.c);
    el.dataset.cellKey = cell.key;
    el.style.gridRow = String(cell.r * 2 - 1);
    el.style.gridColumn = String(cell.c * 2 - 1);
    el.setAttribute('aria-label', cellAriaLabel(cell, view.size));

    const tower = document.createElement('span');
    tower.className = 'gh-tower';
    tower.setAttribute('aria-hidden', 'true');
    const bar = document.createElement('span');
    bar.className = 'gh-bar';
    const digit = document.createElement('span');
    digit.className = 'gh-digit';
    const flag = document.createElement('span');
    flag.className = 'gh-flag';
    flag.textContent = '!';
    flag.hidden = true;
    tower.append(bar, digit);
    el.append(tower, flag);
    board.append(el);
  }
  for (const gate of view.gates) {
    const el = document.createElement('div');
    el.id = gate.domId;
    el.className = 'gh-gate';
    el.dataset.gateKey = gate.key;
    el.dataset.orientation = gate.orientation;
    el.setAttribute('aria-label', gateAriaLabel(gate));
    if (gate.orientation === 'h') {
      el.style.gridRow = String(gate.r1 * 2 - 1);
      el.style.gridColumn = String(Math.min(gate.c1, gate.c2) * 2);
    } else {
      el.style.gridRow = String(Math.min(gate.r1, gate.r2) * 2);
      el.style.gridColumn = String(gate.c1 * 2 - 1);
    }
    const flag = document.createElement('span');
    flag.className = 'gh-flag';
    flag.textContent = '!';
    flag.hidden = true;
    el.append(createGateChevronSvg(gate), flag);
    board.append(el);
  }
  return board;
}

function syncBoard(root, view, sweepRows = null) {
  const dupSet = new Set(view.dupKeys);
  const liveDupSet = new Set(view.checked ? [] : (view.liveDupKeys ?? []));
  const liveBrokenSet = new Set(view.checked ? [] : (view.liveBrokenGateKeys ?? []));
  const liveBrokenCells = new Set();
  for (const gate of view.gates) {
    if (liveBrokenSet.has(gate.key)) {
      liveBrokenCells.add(`${gate.r1},${gate.c1}`);
      liveBrokenCells.add(`${gate.r2},${gate.c2}`);
    }
  }
  for (const cell of view.cells) {
    const el = root.querySelector(`#${cell.domId}`);
    if (!el) continue;
    el.classList.toggle('is-selected', Boolean(cell.selected));
    el.classList.toggle('is-filled', cell.value !== null);
    el.classList.toggle('is-dup', dupSet.has(cell.key));
    el.classList.toggle('is-broken', Boolean(cell.inBrokenGate));
    el.classList.toggle('is-local-clash', !view.checked && (liveDupSet.has(cell.key) || liveBrokenCells.has(cell.key)));
    el.classList.toggle('is-swept', sweepRows !== null && cell.r <= sweepRows);
    el.setAttribute('aria-label', cellAriaLabel(cell, view.size));
    const bar = el.querySelector('.gh-bar');
    if (bar) {
      const pct = cell.value ? Math.round((cell.value / view.size) * 90) : 0;
      bar.style.height = `${pct}%`;
      bar.dataset.level = cell.value ? String(cell.value) : '0';
      renderFloorBands(bar, cell.value ?? 0);
    }
    const digit = el.querySelector('.gh-digit');
    if (digit) digit.textContent = cell.value ? String(cell.value) : '';
    const flag = el.querySelector('.gh-flag');
    if (flag) flag.hidden = !(dupSet.has(cell.key) || cell.inBrokenGate);
  }
  const brokenSet = new Set(view.brokenGateKeys);
  for (const gate of view.gates) {
    const el = root.querySelector(`#${gate.domId}`);
    if (!el) continue;
    const broken = brokenSet.has(gate.key);
    el.classList.toggle('is-broken', broken);
    el.classList.toggle('is-local-clash', !view.checked && liveBrokenSet.has(gate.key));
    el.classList.toggle('is-swept', sweepRows !== null);
    const flag = el.querySelector('.gh-flag');
    if (flag) flag.hidden = !broken;
  }
}

function syncChrome(root, view, ui, ctx) {
  const summary = root.querySelector('#gh-progress-summary');
  if (summary) {
    const checkWord = view.checks === 1 ? 'check' : 'checks';
    summary.textContent = `Buildings: ${view.filled}/${view.total} placed - ${view.checks} ${checkWord} (Par ${view.par}, free edits)`;
  }
  const sub = root.querySelector('#gh-sub');
  if (sub) {
    sub.textContent = boardSubtitle(view.size);
  }
  const banner = root.querySelector('#gh-status-banner');
  if (banner) {
    banner.textContent = view.statusMessage;
    const hasLocalClash = !view.checked && (
      (view.liveDupKeys?.length ?? 0) > 0 || (view.liveBrokenGateKeys?.length ?? 0) > 0
    );
    banner.dataset.tone = view.solved
      ? 'good'
      : (view.checked ? 'warn' : (hasLocalClash ? 'caution' : 'idle'));
  }
  const locked = Boolean(ctx?.complete || ui.isAnimating);
  for (const tile of root.querySelectorAll('.gh-cell--open')) {
    tile.disabled = locked;
    tile.setAttribute('aria-disabled', String(locked));
  }
  for (const key of root.querySelectorAll('.gh-key')) {
    key.disabled = locked;
    key.setAttribute('aria-disabled', String(locked));
  }
  const checkBtn = root.querySelector('#gh-check-btn');
  if (checkBtn) {
    checkBtn.disabled = locked;
    checkBtn.setAttribute('aria-disabled', String(locked));
  }
}

function applyActiveHint(root, ctx) {
  const inlineHint = root.querySelector('#gh-inline-hint');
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
  for (const el of root.querySelectorAll('.gh-cell, .gh-gate, #gh-check-btn')) {
    const isTarget = targetIds.has(el.id);
    el.dataset.hintTarget = String(isTarget);
    let badge = el.querySelector(':scope > .gh-hint-dot');
    if (isTarget && !badge) {
      badge = document.createElement('span');
      badge.className = 'gh-hint-dot';
      badge.textContent = 'HINT';
      badge.setAttribute('aria-hidden', 'true');
      el.append(badge);
    } else if (!isTarget && badge) {
      badge.remove();
    }
  }
}

async function runCheckSweep(root, view, ui, ctx, reducedMotion) {
  ui.isAnimating = true;
  root.dataset.ghSweeping = 'true';
  syncChrome(root, view, ui, ctx);
  const banner = root.querySelector('#gh-status-banner');
  if (banner) {
    banner.textContent = 'Checking each row and < / > gate...';
    banner.dataset.tone = 'idle';
  }
  const perRow = reducedMotion ? 55 : 110;
  const settle = reducedMotion ? 60 : 80;
  if (!reducedMotion) {
    for (let row = 1; row <= view.size; row += 1) {
      if (!root.isConnected) {
        ui.isAnimating = false;
        return;
      }
      syncBoard(root, view, row);
      await waitMs(perRow);
    }
  } else {
    syncBoard(root, view, view.size);
    await waitMs(220);
  }
  if (!root.isConnected) {
    ui.isAnimating = false;
    return;
  }
  await waitMs(settle);
  if (!root.isConnected) {
    ui.isAnimating = false;
    return;
  }
  ui.isAnimating = false;
  root.dataset.ghSweeping = 'false';
  root.dataset.solved = String(Boolean(view.solved));
  root.classList.toggle('is-solved', Boolean(view.solved));
  syncBoard(root, view, null);
  syncChrome(root, view, ui, ctx);
  applyActiveHint(root, ctx);
  if (view.solved) {
    announceLive(root, ui, 'Buildings verified! Every row, column, and < or > gate checks out.');
  } else {
    announceLive(root, ui, view.statusMessage);
  }
}

function syncAll(root, view, ui, ctx) {
  root.dataset.solved = String(Boolean(view.solved));
  root.classList.toggle('is-solved', Boolean(view.solved));
  syncBoard(root, view, null);
  syncChrome(root, view, ui, ctx);
  applyActiveHint(root, ctx);
  if (ui.pendingFocusKey) {
    const target = root.querySelector(`[data-cell-key="${ui.pendingFocusKey}"]`);
    ui.pendingFocusKey = null;
    if (target && typeof document !== 'undefined' && document.activeElement !== target) {
      ui.suppressFocusSelect = true;
      target.focus?.({ preventScroll: true });
      ui.suppressFocusSelect = false;
    }
  }
}

export async function renderPlayfield(container, view, ctx) {
  const ui = getUiState(container);
  ui.ctx = ctx;
  buildSkeleton(container, view);
  container.__ghView = view;
  const root = container.querySelector('.gh-root');
  buildBoardOnce(root, view);
  syncAll(root, view, ui, ctx);
  syncOpenerForPack(container, view.size);
}

export async function updatePlayfield(container, view, ctx) {
  container.__ghView = view;
  const ui = getUiState(container);
  ui.ctx = ctx;
  let root = container.querySelector('.gh-root');
  if (!root || ui.lastPackId !== view.packId || ui.lastDims !== `${view.size}`) {
    buildSkeleton(container, view);
    root = container.querySelector('.gh-root');
    buildBoardOnce(root, view);
    syncAll(root, view, ui, ctx);
    syncOpenerForPack(container, view.size);
    return;
  }
  buildBoardOnce(root, view);
  const effects = Array.isArray(ctx?.effects) ? ctx.effects : [];
  const reducedMotion = Boolean(ctx?.reducedMotion);
  if (effects.includes('check') && view.full) {
    await runCheckSweep(root, view, ui, ctx, reducedMotion);
    return;
  }
  root.dataset.ghSweeping = 'false';
  applyActiveHint(root, ctx);
  syncAll(root, view, ui, ctx);
}
