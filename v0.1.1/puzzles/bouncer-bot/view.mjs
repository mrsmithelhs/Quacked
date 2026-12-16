const MAX_PROBE_LENGTH = 32;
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

const FALLBACK_TOKENS = Object.freeze([
  Object.freeze({ id: 'pond', label: 'pond', value: 'pond', aria: 'Append pond' }),
  Object.freeze({ id: 'ducky', label: 'Ducky', value: 'Ducky', aria: 'Append Ducky' }),
  Object.freeze({ id: '7', label: '7', value: '7', aria: 'Append digit 7' }),
  Object.freeze({ id: 'bang', label: '!', value: '!', aria: 'Append exclamation mark' }),
]);

function collectViewAstTraits(ast, out) {
  if (!ast || typeof ast !== 'object') return;
  switch (ast.op) {
    case 'startsWith':
      if (typeof ast.char === 'string' && ast.char.length === 1) out.startChars.add(ast.char);
      break;
    case 'hasDigit':
      out.hasDigit = true;
      break;
    case 'hasSpecial':
      out.hasSpecial = true;
      break;
    case 'hasVowel':
      out.hasVowel = true;
      break;
    case 'startsUpper':
    case 'hasUpper':
      out.hasUpper = true;
      break;
    case 'allLower':
      out.allLower = true;
      break;
    case 'noSpaces':
      out.noSpaces = true;
      break;
    case 'and':
    case 'or':
      if (Array.isArray(ast.clauses)) {
        for (const c of ast.clauses) collectViewAstTraits(c, out);
      }
      break;
    case 'not':
      collectViewAstTraits(ast.clause, out);
      break;
    default:
      break;
  }
}

export function deriveQuickTokens(cards) {
  const traits = {
    startChars: new Set(),
    hasDigit: false,
    hasSpecial: false,
    hasVowel: false,
    hasUpper: false,
    allLower: false,
    noSpaces: false,
  };
  if (Array.isArray(cards)) {
    for (const card of cards) {
      if (card?.ast) collectViewAstTraits(card.ast, traits);
    }
  }

  const tokens = [];
  const seenIds = new Set();
  const pushToken = (token) => {
    if (tokens.length >= 8 || seenIds.has(token.id)) return;
    seenIds.add(token.id);
    tokens.push(token);
  };

  pushToken(FALLBACK_TOKENS[0]);
  for (const ch of traits.startChars) {
    pushToken({ id: `char-${ch}`, label: ch, value: ch, aria: `Append ${ch}` });
  }
  if (traits.hasUpper) pushToken(FALLBACK_TOKENS[1]);
  if (traits.hasDigit) pushToken(FALLBACK_TOKENS[2]);
  if (traits.hasSpecial) pushToken(FALLBACK_TOKENS[3]);
  if (traits.noSpaces) {
    pushToken({ id: 'space', label: 'space', value: ' ', aria: 'Append space character' });
  }
  if (traits.hasVowel) {
    pushToken({ id: 'sky', label: 'sky', value: 'sky', aria: 'Append sky' });
  }
  for (const fb of FALLBACK_TOKENS) {
    if (tokens.length >= 4) break;
    pushToken(fb);
  }
  return tokens;
}

function getUiState(container) {
  let ui = UI_STATE_BY_CONTAINER.get(container);
  if (!ui) {
    ui = {
      selectedCardId: null,
      isAnimating: false,
      isDispatching: false,
      lastView: null,
      lastPackId: null,
      renderedCardIds: [],
      prevEliminatedIds: new Set(),
    };
    UI_STATE_BY_CONTAINER.set(container, ui);
  }
  return ui;
}

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function syncClearButton(container) {
  const probeInput = container.querySelector('#bb-probe-input');
  const clearBtn = container.querySelector('#bb-clear-btn');
  if (!probeInput || !clearBtn) return;
  const locked = probeInput.disabled;
  clearBtn.hidden = locked || probeInput.value.length === 0;
  clearBtn.disabled = locked;
}

function buildSkeleton(container, view, ctx) {
  container.innerHTML = '';
  container.__bbCtx = ctx;
  const ui = getUiState(container);
  ui.selectedCardId = null;
  ui.isAnimating = false;
  ui.isDispatching = false;
  ui.lastView = view;
  ui.lastPackId = view.packId;
  ui.renderedCardIds = view.cards.map((c) => c.id);
  ui.prevEliminatedIds = new Set(view.eliminatedCardIds);

  const root = document.createElement('div');
  root.className = 'bb-root';
  root.dataset.animating = 'false';
  root.dataset.probeSettled = view.probes.length > 0 ? 'true' : 'false';

  // 1. Scanner Bay (unified top status strip + input + 4 quick tokens + fixed stamp bay + inline hint)
  const scannerPanel = document.createElement('section');
  scannerPanel.id = 'bb-scanner';
  scannerPanel.className = 'bb-surface bb-scanner-surface';
  scannerPanel.setAttribute('aria-label', 'Passcode scanner');

  const statusRow = document.createElement('div');
  statusRow.className = 'bb-status-row';

  const scannerLead = document.createElement('div');
  scannerLead.className = 'bb-scanner-lead';
  const scannerEmblem = createEmblemSpan(iconSvg, 'bb-scanner-emblem');

  const pipsWrap = document.createElement('div');
  pipsWrap.className = 'bb-pips-wrap';
  const pipsLabel = document.createElement('span');
  pipsLabel.className = 'bb-hud-label';
  pipsLabel.id = 'bb-probes-label';
  const pipsRow = document.createElement('span');
  pipsRow.className = 'bb-pips';
  pipsRow.id = 'bb-pips';
  pipsRow.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < view.probeBudget; i += 1) {
    const pip = document.createElement('span');
    pip.className = 'bb-pip';
    pip.dataset.pipIndex = String(i);
    pipsRow.append(pip);
  }
  pipsWrap.append(pipsLabel, pipsRow);
  scannerLead.append(scannerEmblem, pipsWrap);

  const survivingPill = document.createElement('span');
  survivingPill.className = 'bb-surviving-count';
  survivingPill.id = 'bb-surviving-pill';

  statusRow.append(scannerLead, survivingPill);

  const inputRow = document.createElement('div');
  inputRow.className = 'bb-input-row';

  const inputWrap = document.createElement('div');
  inputWrap.className = 'bb-input-wrap';

  const probeInput = document.createElement('input');
  probeInput.type = 'text';
  probeInput.id = 'bb-probe-input';
  probeInput.className = 'bb-probe-input';
  probeInput.maxLength = MAX_PROBE_LENGTH;
  probeInput.placeholder = 'Test passcode…';
  probeInput.autocomplete = 'off';
  probeInput.autocapitalize = 'off';
  probeInput.spellcheck = false;
  probeInput.dataset.focusKey = 'bb-probe-input';
  probeInput.setAttribute('aria-label', 'Passcode to test against bouncer');

  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.id = 'bb-clear-btn';
  clearBtn.className = 'bb-clear-btn';
  clearBtn.textContent = '×';
  clearBtn.setAttribute('aria-label', 'Clear passcode input');
  clearBtn.hidden = true;
  clearBtn.addEventListener('click', () => {
    if (ui.isAnimating || probeInput.disabled) return;
    probeInput.value = '';
    syncClearButton(container);
    probeInput.focus({ preventScroll: true });
  });

  probeInput.addEventListener('input', () => {
    syncClearButton(container);
  });

  inputWrap.append(probeInput, clearBtn);

  const testBtn = document.createElement('button');
  testBtn.type = 'button';
  testBtn.id = 'bb-test-btn';
  testBtn.className = 'bb-btn bb-btn-brass';
  testBtn.dataset.focusKey = 'bb-test-btn';
  testBtn.textContent = 'Test Passcode';

  inputRow.append(inputWrap, testBtn);

  const quickTokens = deriveQuickTokens(view.cards);
  const chipsRow = document.createElement('div');
  chipsRow.className = 'bb-chips-row';
  chipsRow.dataset.count = String(quickTokens.length);
  chipsRow.setAttribute('role', 'group');
  chipsRow.setAttribute('aria-label', 'Sample passcode tokens');

  for (const token of quickTokens) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'bb-chip';
    chip.dataset.tokenId = token.id;
    chip.dataset.focusKey = `chip-${token.id}`;
    chip.textContent = token.label;
    chip.setAttribute('aria-label', token.aria);
    chip.addEventListener('click', () => {
      if (ui.isAnimating || probeInput.disabled) return;
      probeInput.value = `${probeInput.value}${token.value}`.slice(0, MAX_PROBE_LENGTH);
      syncClearButton(container);
      probeInput.focus({ preventScroll: true });
    });
    chipsRow.append(chip);
  }

  // Fixed-height Stamp & Verdict bay (prevents vertical layout jump)
  const stampBay = document.createElement('div');
  stampBay.className = 'bb-stamp-bay';
  stampBay.id = 'bb-stamp-bay';
  stampBay.setAttribute('role', 'status');
  stampBay.setAttribute('aria-live', 'polite');

  const stampBadge = document.createElement('span');
  stampBadge.className = 'bb-stamp-badge';
  stampBadge.id = 'bb-stamp-badge';

  const verdictText = document.createElement('p');
  verdictText.className = 'bb-verdict-text';
  verdictText.id = 'bb-verdict-text';

  stampBay.append(stampBadge, verdictText);

  const inlineHint = document.createElement('p');
  inlineHint.id = 'bb-inline-hint';
  inlineHint.className = 'bb-inline-hint';
  inlineHint.setAttribute('role', 'status');
  inlineHint.setAttribute('aria-live', 'polite');
  inlineHint.hidden = true;

  const submitProbe = () => {
    if (ui.isAnimating || ui.isDispatching || probeInput.disabled) return;
    const activeCtx = container.__bbCtx ?? ctx;
    const code = probeInput.value;
    ui.isDispatching = true;
    testBtn.disabled = true;
    Promise.resolve(activeCtx.dispatch({ type: 'PROBE', code })).finally(() => {
      ui.isDispatching = false;
      const latestView = ui.lastView;
      const latestCtx = container.__bbCtx ?? activeCtx;
      const locked = Boolean(
        latestCtx?.tamperedBlocked ||
        (latestView && (latestView.solved || latestView.failed || latestView.remainingProbes <= 0)),
      );
      testBtn.disabled = locked || ui.isAnimating;
      syncClearButton(container);
      if (latestView) syncSelectionDom(container, latestView, latestCtx);
    });
  };

  testBtn.addEventListener('click', submitProbe);
  probeInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      submitProbe();
    }
  });

  scannerPanel.append(statusRow, inputRow, chipsRow, stampBay, inlineHint);

  // 2. Main Workspace: Candidate Rule Deck + Scanner Log (unified borderless surfaces)
  const workspace = document.createElement('div');
  workspace.className = 'bb-workspace';

  const deckPanel = document.createElement('section');
  deckPanel.className = 'bb-surface bb-deck-panel';
  deckPanel.setAttribute('aria-label', 'Candidate rule deck');

  const deckHead = document.createElement('div');
  deckHead.className = 'bb-deck-head';

  const deckTitleGroup = document.createElement('div');
  const deckTitle = document.createElement('h2');
  deckTitle.className = 'bb-panel-title';
  deckTitle.textContent = 'Candidate Rules';
  const deckSub = document.createElement('p');
  deckSub.className = 'bb-panel-sub';
  deckSub.id = 'bb-deck-sub';
  deckSub.textContent = 'Select a rule card to choose it.';
  deckTitleGroup.append(deckTitle, deckSub);

  const chooseBtn = document.createElement('button');
  chooseBtn.type = 'button';
  chooseBtn.id = 'bb-accuse-btn';
  chooseBtn.className = 'bb-btn bb-btn-choose';
  chooseBtn.dataset.focusKey = 'bb-accuse-btn';
  chooseBtn.textContent = 'Choose Rule';
  chooseBtn.hidden = true;
  chooseBtn.disabled = true;
  chooseBtn.addEventListener('click', () => {
    if (ui.isAnimating || ui.isDispatching || !ui.selectedCardId) return;
    const activeCtx = container.__bbCtx ?? ctx;
    const cardId = ui.selectedCardId;
    ui.isDispatching = true;
    chooseBtn.disabled = true;
    testBtn.disabled = true;
    Promise.resolve(activeCtx.dispatch({ type: 'GUESS_RULE', cardId })).finally(() => {
      ui.isDispatching = false;
      const latestView = ui.lastView;
      const latestCtx = container.__bbCtx ?? activeCtx;
      const locked = Boolean(
        latestCtx?.tamperedBlocked ||
        (latestView && (latestView.solved || latestView.failed || latestView.remainingProbes <= 0)),
      );
      testBtn.disabled = locked || ui.isAnimating;
      if (latestView) syncSelectionDom(container, latestView, latestCtx);
    });
  });

  deckHead.append(deckTitleGroup, chooseBtn);

  const cardGrid = document.createElement('div');
  cardGrid.className = 'bb-card-grid';
  cardGrid.id = 'bb-card-grid';

  for (const card of view.cards) {
    const cardBtn = document.createElement('button');
    cardBtn.type = 'button';
    cardBtn.className = 'bb-rule-card';
    cardBtn.dataset.cardId = card.id;
    cardBtn.dataset.focusKey = `card-${card.id}`;
    cardBtn.dataset.selected = 'false';
    cardBtn.dataset.eliminated = card.eliminated ? 'true' : 'false';
    cardBtn.setAttribute('aria-pressed', 'false');

    const topRow = document.createElement('span');
    topRow.className = 'bb-card-top';

    const codeBadge = document.createElement('span');
    codeBadge.className = 'bb-card-code';
    codeBadge.textContent = card.code;

    const badgeGroup = document.createElement('span');
    badgeGroup.className = 'bb-card-badges';

    const hintTag = document.createElement('span');
    hintTag.className = 'bb-card-hint-tag';
    hintTag.textContent = 'HINT';
    hintTag.hidden = true;

    const statusTag = document.createElement('span');
    statusTag.className = 'bb-card-status';
    statusTag.hidden = true;

    badgeGroup.append(hintTag, statusTag);
    topRow.append(codeBadge, badgeGroup);

    const labelSpan = document.createElement('span');
    labelSpan.className = 'bb-card-label';
    labelSpan.textContent = card.label;

    cardBtn.append(topRow, labelSpan);
    cardBtn.addEventListener('click', () => {
      if (ui.isAnimating || cardBtn.disabled) return;
      const latestView = ui.lastView ?? view;
      ui.selectedCardId = ui.selectedCardId === card.id ? null : card.id;
      syncSelectionDom(container, latestView);
    });

    cardGrid.append(cardBtn);
  }

  deckPanel.append(deckHead, cardGrid);

  // Probe History Log
  const logPanel = document.createElement('section');
  logPanel.className = 'bb-surface bb-log-panel';
  logPanel.setAttribute('aria-label', 'Probe log');

  const logTitle = document.createElement('h2');
  logTitle.className = 'bb-panel-title';
  logTitle.textContent = 'Scanner Log';

  const logList = document.createElement('ol');
  logList.className = 'bb-probe-log';
  logList.id = 'bb-probe-log';

  const logEmpty = document.createElement('p');
  logEmpty.className = 'bb-log-empty';
  logEmpty.id = 'bb-log-empty';
  logEmpty.textContent = 'No passcodes tested yet. Craft a code that splits surviving rules.';

  logPanel.append(logTitle, logEmpty, logList);
  workspace.append(deckPanel, logPanel);

  root.append(scannerPanel, workspace);
  container.append(root);
}

function appendLogItem(logList, probe, { enter = false } = {}) {
  const li = document.createElement('li');
  li.className = enter ? 'bb-log-item bb-log-enter' : 'bb-log-item';
  li.dataset.pass = probe.pass ? 'true' : 'false';

  const idxSpan = document.createElement('span');
  idxSpan.className = 'bb-log-index';
  idxSpan.textContent = `#${probe.index}`;

  const codeSpan = document.createElement('code');
  codeSpan.className = 'bb-log-code';
  codeSpan.textContent = probe.code;

  const resSpan = document.createElement('span');
  resSpan.className = 'bb-log-badge';
  resSpan.textContent = probe.pass ? 'ACCEPT ✅' : 'DENY ❌';

  li.append(idxSpan, codeSpan, resSpan);
  logList.append(li);
  return li;
}

function syncSelectionDom(container, view, ctx = container.__bbCtx) {
  const ui = getUiState(container);
  const chooseBtn = container.querySelector('#bb-accuse-btn');
  const isComplete = Boolean(view.solved || view.failed);
  const isTamperedBlocked = Boolean(ctx?.tamperedBlocked);

  if (isTamperedBlocked || (ui.selectedCardId && !view.survivingCardIds.includes(ui.selectedCardId))) {
    ui.selectedCardId = null;
  }

  let selectedCode = null;
  for (const card of view.cards) {
    const btn = container.querySelector(`.bb-rule-card[data-card-id="${card.id}"]`);
    if (!btn) continue;
    const selected = !isComplete && !isTamperedBlocked && !card.eliminated && ui.selectedCardId === card.id;
    if (selected) selectedCode = card.code;
    btn.dataset.selected = String(selected);
    btn.setAttribute('aria-pressed', String(selected));
  }

  if (chooseBtn) {
    const show = !isComplete && !isTamperedBlocked && Boolean(selectedCode);
    chooseBtn.hidden = !show;
    chooseBtn.disabled = !show || ui.isAnimating || ui.isDispatching;
    chooseBtn.textContent = selectedCode ? `Choose Rule ${selectedCode}` : 'Choose Rule';
  }
}

function applyViewState(container, view, ctx) {
  const ui = getUiState(container);
  ui.lastView = view;
  const effects = Array.isArray(ctx?.effects) ? ctx.effects : [];
  const isComplete = Boolean(view.solved || view.failed);
  const isTamperedBlocked = Boolean(ctx?.tamperedBlocked || effects.includes('tampered-blocked'));
  if (isComplete || isTamperedBlocked || effects.includes('reset')) {
    ui.selectedCardId = null;
  }
  const lastProbe = view.probes.length > 0 ? view.probes[view.probes.length - 1] : null;

  const probesLabel = container.querySelector('#bb-probes-label');
  if (probesLabel) {
    probesLabel.textContent = `Probes Left: ${view.remainingProbes}/${view.probeBudget}`;
  }
  const pips = container.querySelectorAll('#bb-pips .bb-pip');
  pips.forEach((pip, idx) => {
    const spent = idx < view.probes.length;
    const probe = view.probes[idx];
    pip.dataset.state = spent ? (probe.pass ? 'accept' : 'deny') : 'ready';
    delete pip.dataset.scanning;
  });

  const survivingPill = container.querySelector('#bb-surviving-pill');
  if (survivingPill) {
    survivingPill.textContent = `Surviving: ${view.survivingCardIds.length}/${view.candidatePoolSize}`;
  }

  const deckSub = container.querySelector('#bb-deck-sub');
  if (deckSub) {
    if (isTamperedBlocked) {
      deckSub.textContent = 'Saved run locked — start Replay (Practice) above.';
    } else if (isComplete) {
      deckSub.textContent = view.solved ? 'Rule confirmed.' : 'Final rule revealed.';
    } else if (view.remainingProbes <= 0) {
      deckSub.textContent = '0 probes left — select a rule card to choose.';
    } else {
      deckSub.textContent = 'Select a rule card to choose it.';
    }
  }

  const probeInput = container.querySelector('#bb-probe-input');
  const testBtn = container.querySelector('#bb-test-btn');
  const probesLocked = isTamperedBlocked || isComplete || view.remainingProbes <= 0;

  if (probeInput) {
    probeInput.disabled = probesLocked;
    if (effects.includes('probe-accept') || effects.includes('probe-deny')) {
      if (lastProbe && probeInput.value === lastProbe.code) {
        probeInput.value = '';
      }
    }
  }
  syncClearButton(container);

  if (testBtn) {
    testBtn.disabled = probesLocked || ui.isAnimating || ui.isDispatching;
  }
  container.querySelectorAll('.bb-chip').forEach((chip) => {
    chip.disabled = probesLocked || ui.isAnimating;
  });

  const stampBay = container.querySelector('#bb-stamp-bay');
  const stampBadge = container.querySelector('#bb-stamp-badge');
  const verdictText = container.querySelector('#bb-verdict-text');

  let tone = 'ready';
  let badgeLabel = 'READY';
  let message = 'Enter a passcode or tap a sample token to probe the bouncer.';

  if (view.solved) {
    tone = 'solved';
    badgeLabel = 'ACCESS GRANTED 🎯';
    message = view.resultBanner;
  } else if (view.failed) {
    tone = 'failed';
    badgeLabel = 'LOCKED OUT 💥';
    message = view.resultBanner;
  } else if (isTamperedBlocked) {
    tone = 'warn';
    badgeLabel = 'LOCKED';
    message = 'Saved run could not be verified — start Replay (Practice) above to continue unranked.';
  } else if (effects.includes('save-failed')) {
    tone = 'warn';
    badgeLabel = 'NOT SAVED';
    message = 'NOT SAVED — try again. Action was not recorded and your probe budget was not spent.';
  } else if (effects.includes('duplicate-probe')) {
    tone = 'warn';
    badgeLabel = 'DUPLICATE';
    message = 'You already tested that exact passcode — try changing a trait.';
  } else if (effects.includes('invalid-probe')) {
    tone = 'warn';
    badgeLabel = 'EMPTY';
    message = `Enter 1–${MAX_PROBE_LENGTH} characters before testing.`;
  } else if (effects.includes('no-probes-left')) {
    tone = 'warn';
    badgeLabel = '0 PROBES';
    message = view.resultBanner;
  } else if (lastProbe) {
    tone = lastProbe.pass ? 'accept' : 'deny';
    badgeLabel = lastProbe.pass ? 'ACCEPT ✅' : 'DENY ❌';
    message = view.resultBanner;
  }

  if (stampBay) stampBay.dataset.tone = tone;
  if (stampBadge) stampBadge.textContent = badgeLabel;
  if (verdictText) verdictText.textContent = message;

  // Inline hint & card targets from ctx.activeHint
  const inlineHint = container.querySelector('#bb-inline-hint');
  const activeHintText = !isComplete && !isTamperedBlocked && ctx?.activeHint?.text ? String(ctx.activeHint.text).trim() : '';
  if (inlineHint) {
    inlineHint.textContent = activeHintText;
    inlineHint.hidden = !activeHintText;
  }

  const hintCardIds = new Set(
    !isTamperedBlocked && Array.isArray(ctx?.activeHint?.target?.hintCardIds) ? ctx.activeHint.target.hintCardIds : [],
  );

  for (const card of view.cards) {
    const btn = container.querySelector(`.bb-rule-card[data-card-id="${card.id}"]`);
    if (!btn) continue;

    const isTrueRule = isComplete && view.revealedCardId === card.id;
    const isGuessed = isComplete && view.guessedCardId === card.id;
    const isHintTarget = !isComplete && hintCardIds.has(card.id);
    btn.dataset.eliminated = card.eliminated ? 'true' : 'false';
    btn.dataset.hintTarget = isHintTarget ? 'true' : 'false';
    btn.dataset.revealed = isTrueRule ? 'true' : 'false';
    btn.dataset.wrongGuess = view.failed && isGuessed && !isTrueRule ? 'true' : 'false';
    btn.disabled = isTamperedBlocked || isComplete || card.eliminated;

    const hintTag = btn.querySelector('.bb-card-hint-tag');
    if (hintTag) {
      hintTag.hidden = !isHintTarget;
    }

    const statusTag = btn.querySelector('.bb-card-status');
    if (statusTag) {
      if (isTrueRule) {
        statusTag.textContent = 'TRUE RULE';
        statusTag.hidden = false;
      } else if (view.failed && isGuessed) {
        statusTag.textContent = 'WRONG';
        statusTag.hidden = false;
      } else if (card.eliminated) {
        statusTag.textContent = 'RULED OUT';
        statusTag.hidden = false;
      } else {
        statusTag.textContent = '';
        statusTag.hidden = true;
      }
    }
  }

  const cardGrid = container.querySelector('#bb-card-grid');
  if (cardGrid && !isComplete) {
    const orderedCards = [...view.cards].sort((a, b) => {
      const rank = (c) => {
        if (!c.eliminated && hintCardIds.has(c.id)) return 0;
        if (!c.eliminated) return 1;
        return 2;
      };
      return rank(a) - rank(b);
    });
    const currentOrder = [...cardGrid.children].map((el) => el.dataset.cardId);
    const desiredOrder = orderedCards.map((c) => c.id);
    if (desiredOrder.some((id, idx) => currentOrder[idx] !== id)) {
      for (const c of orderedCards) {
        const el = cardGrid.querySelector(`.bb-rule-card[data-card-id="${c.id}"]`);
        if (el) cardGrid.append(el);
      }
    }
  }

  syncSelectionDom(container, view, ctx);

  // Probe log
  const logList = container.querySelector('#bb-probe-log');
  const logEmpty = container.querySelector('#bb-log-empty');
  if (logList && logEmpty) {
    logEmpty.hidden = view.probes.length > 0;
    logList.innerHTML = '';
    for (const probe of view.probes) {
      appendLogItem(logList, probe);
    }
  }
}

function lockControlsForAnimation(container) {
  const ui = getUiState(container);
  ui.isAnimating = true;
  const probeInput = container.querySelector('#bb-probe-input');
  const testBtn = container.querySelector('#bb-test-btn');
  const chooseBtn = container.querySelector('#bb-accuse-btn');
  if (probeInput) probeInput.disabled = true;
  syncClearButton(container);
  if (testBtn) testBtn.disabled = true;
  if (chooseBtn) chooseBtn.disabled = true;
  container.querySelectorAll('.bb-chip').forEach((chip) => {
    chip.disabled = true;
  });
  container.querySelectorAll('.bb-rule-card').forEach((card) => {
    card.disabled = true;
  });
}

export async function renderPlayfield(container, view, ctx) {
  buildSkeleton(container, view, ctx);
  applyViewState(container, view, ctx);
}

async function runProbeSequence(container, view, newlyEliminated, reducedMotion) {
  const scanner = container.querySelector('#bb-scanner');
  const stampBay = container.querySelector('#bb-stamp-bay');
  const stampBadge = container.querySelector('#bb-stamp-badge');
  const verdictText = container.querySelector('#bb-verdict-text');
  const probesLabel = container.querySelector('#bb-probes-label');
  const survivingPill = container.querySelector('#bb-surviving-pill');
  const spentIndex = view.probes.length - 1;
  const activePip = container.querySelector(`#bb-pips .bb-pip[data-pip-index="${spentIndex}"]`);
  const lastProbe = view.probes[spentIndex] ?? null;
  const initialSurviving = view.survivingCardIds.length + newlyEliminated.length;

  // Beat 1: Scanning state BEFORE revealing ACCEPT/DENY, pip color, log row, or ruled-out cards
  if (stampBay) stampBay.dataset.tone = 'scanning';
  if (stampBadge) stampBadge.textContent = 'SCANNING…';
  if (verdictText) verdictText.textContent = 'Checking passcode against bouncer policy…';

  if (reducedMotion) {
    if (stampBay) stampBay.classList.add('bb-reduced-settle');
    await waitMs(260);
    if (stampBay) stampBay.classList.remove('bb-reduced-settle');
    return;
  }

  if (survivingPill) {
    survivingPill.textContent = `Surviving: ${initialSurviving}/${view.candidatePoolSize}`;
  }
  if (scanner) scanner.dataset.scanning = 'true';
  if (activePip) {
    activePip.dataset.state = 'ready';
    activePip.dataset.scanning = 'true';
  }
  await waitMs(220);
  if (scanner) delete scanner.dataset.scanning;
  if (activePip) delete activePip.dataset.scanning;

  // Beat 2: Verdict stamp slam (~180 ms) + pip color + Scanner Log entry fade-in
  if (lastProbe) {
    if (stampBay) stampBay.dataset.tone = lastProbe.pass ? 'accept' : 'deny';
    if (stampBadge) {
      stampBadge.textContent = lastProbe.pass ? 'ACCEPT ✅' : 'DENY ❌';
      stampBadge.classList.remove('bb-stamp-slam');
      void stampBadge.offsetWidth;
      stampBadge.classList.add('bb-stamp-slam');
    }
    if (verdictText) verdictText.textContent = view.resultBanner;
    if (activePip) activePip.dataset.state = lastProbe.pass ? 'accept' : 'deny';
    if (probesLabel) probesLabel.textContent = `Probes Left: ${view.remainingProbes}/${view.probeBudget}`;

    const logList = container.querySelector('#bb-probe-log');
    const logEmpty = container.querySelector('#bb-log-empty');
    if (logList && logEmpty) {
      logEmpty.hidden = true;
      appendLogItem(logList, lastProbe, { enter: true });
    }
  }
  await waitMs(180);
  if (stampBadge) stampBadge.classList.remove('bb-stamp-slam');
  const lastLogItem = container.querySelector('#bb-probe-log .bb-log-item:last-child');
  if (lastLogItem) lastLogItem.classList.remove('bb-log-enter');

  // Beat 3: Staggered elimination ripple (~65 ms per newly ruled-out card)
  let remainingCount = initialSurviving;
  for (const id of newlyEliminated) {
    const cardBtn = container.querySelector(`.bb-rule-card[data-card-id="${id}"]`);
    remainingCount -= 1;
    if (survivingPill) {
      survivingPill.textContent = `Surviving: ${remainingCount}/${view.candidatePoolSize}`;
    }
    if (cardBtn) {
      cardBtn.classList.add('bb-card-rippling');
      cardBtn.dataset.eliminated = 'true';
      cardBtn.disabled = true;
      const statusTag = cardBtn.querySelector('.bb-card-status');
      if (statusTag) {
        statusTag.textContent = 'RULED OUT';
        statusTag.hidden = false;
      }
    }
    await waitMs(65);
  }
  if (newlyEliminated.length > 0) {
    await waitMs(160);
    for (const id of newlyEliminated) {
      const cardBtn = container.querySelector(`.bb-rule-card[data-card-id="${id}"]`);
      if (cardBtn) cardBtn.classList.remove('bb-card-rippling');
    }
  }
}

async function runGuessSequence(container, view, isSolved, reducedMotion) {
  const scanner = container.querySelector('#bb-scanner');
  const stampBay = container.querySelector('#bb-stamp-bay');
  const stampBadge = container.querySelector('#bb-stamp-badge');
  const verdictText = container.querySelector('#bb-verdict-text');
  const guessedCard = view.guessedCardId
    ? container.querySelector(`.bb-rule-card[data-card-id="${view.guessedCardId}"]`)
    : null;
  const trueCard = view.revealedCardId
    ? container.querySelector(`.bb-rule-card[data-card-id="${view.revealedCardId}"]`)
    : null;

  // Beat 1: Checking state BEFORE revealing ACCESS GRANTED / LOCKED OUT / WRONG / TRUE RULE
  if (stampBay) stampBay.dataset.tone = 'scanning';
  if (stampBadge) stampBadge.textContent = 'CHECKING…';
  if (verdictText) verdictText.textContent = 'Verifying selected rule card…';

  if (reducedMotion) {
    if (stampBay) stampBay.classList.add('bb-reduced-settle');
    await waitMs(260);
    if (stampBay) stampBay.classList.remove('bb-reduced-settle');
    return;
  }

  if (scanner) scanner.dataset.scanning = 'true';
  if (guessedCard) guessedCard.dataset.verifying = 'true';
  await waitMs(300);
  if (scanner) delete scanner.dataset.scanning;
  if (guessedCard) delete guessedCard.dataset.verifying;

  // Beat 2: Verdict transform (~420 ms) — keep trueCard unrevealed during wrong-guess shake
  if (stampBay) stampBay.dataset.tone = isSolved ? 'solved' : 'failed';
  if (stampBadge) {
    stampBadge.textContent = isSolved ? 'ACCESS GRANTED 🎯' : 'LOCKED OUT 💥';
    stampBadge.classList.remove('bb-stamp-slam');
    void stampBadge.offsetWidth;
    stampBadge.classList.add('bb-stamp-slam');
  }
  if (verdictText) verdictText.textContent = view.resultBanner;

  if (isSolved) {
    if (guessedCard) {
      guessedCard.dataset.revealed = 'true';
      guessedCard.classList.add('bb-card-win-lift');
      const statusTag = guessedCard.querySelector('.bb-card-status');
      if (statusTag) {
        statusTag.textContent = 'TRUE RULE';
        statusTag.hidden = false;
      }
    }
    await waitMs(420);
    if (guessedCard) guessedCard.classList.remove('bb-card-win-lift');
  } else {
    if (guessedCard) {
      guessedCard.dataset.wrongGuess = 'true';
      guessedCard.classList.add('bb-card-wrong-shake');
      const statusTag = guessedCard.querySelector('.bb-card-status');
      if (statusTag) {
        statusTag.textContent = 'WRONG';
        statusTag.hidden = false;
      }
    }
    await waitMs(420);
    if (guessedCard) guessedCard.classList.remove('bb-card-wrong-shake');

    // Beat 3: Spotlight glides onto the true rule (~380 ms)
    if (trueCard && trueCard !== guessedCard) {
      trueCard.dataset.revealed = 'true';
      trueCard.classList.add('bb-card-spotlight');
      const trueStatus = trueCard.querySelector('.bb-card-status');
      if (trueStatus) {
        trueStatus.textContent = 'TRUE RULE';
        trueStatus.hidden = false;
      }
      await waitMs(380);
      trueCard.classList.remove('bb-card-spotlight');
    }
  }
  if (stampBadge) stampBadge.classList.remove('bb-stamp-slam');
}

export async function updatePlayfield(container, view, ctx) {
  container.__bbCtx = ctx;
  const ui = getUiState(container);
  const samePack =
    ui.lastPackId === view.packId &&
    ui.renderedCardIds.length === view.cards.length &&
    view.cards.every((c, idx) => ui.renderedCardIds[idx] === c.id);

  if (!samePack || !container.querySelector('.bb-root')) {
    await renderPlayfield(container, view, ctx);
    return;
  }

  const root = container.querySelector('.bb-root');
  const effects = Array.isArray(ctx?.effects) ? ctx.effects : [];
  const isProbeCommit = effects.includes('probe-accept') || effects.includes('probe-deny');
  const isGuessCommit = effects.includes('guess-correct') || effects.includes('guess-wrong');
  const prevEliminated = new Set(ui.prevEliminatedIds);
  const newlyEliminated = view.eliminatedCardIds.filter((id) => !prevEliminated.has(id));

  if ((isProbeCommit || isGuessCommit) && root) {
    lockControlsForAnimation(container);
    root.dataset.animating = 'true';
    root.dataset.probeSettled = 'false';

    if (isProbeCommit) {
      await runProbeSequence(container, view, newlyEliminated, Boolean(ctx?.reducedMotion));
    } else if (isGuessCommit) {
      await runGuessSequence(container, view, effects.includes('guess-correct'), Boolean(ctx?.reducedMotion));
    }

    ui.isAnimating = false;
    root.dataset.animating = 'false';
    root.dataset.probeSettled = 'true';
    applyViewState(container, view, ctx);
  } else {
    applyViewState(container, view, ctx);
    if (root) {
      root.dataset.animating = 'false';
      root.dataset.probeSettled = view.probes.length > 0 ? 'true' : 'false';
    }
  }

  ui.prevEliminatedIds = new Set(view.eliminatedCardIds);
}
