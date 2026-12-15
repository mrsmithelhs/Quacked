import { assertValidDailyId, DAILY_ID_PATTERN } from '../../core/engine-contract.mjs';

const BOUNCER_SCHEMA_VERSION = 1;
const MAX_PROBE_LENGTH = 32;

const ALLOWED_OPS = new Set([
  'hasDigit',
  'minLen',
  'maxLen',
  'startsUpper',
  'allLower',
  'hasUpper',
  'hasSpecial',
  'hasVowel',
  'startsWith',
  'noSpaces',
  'and',
  'or',
  'not',
]);

const PACK_CACHE = new Map();

function fnv1aHash(str) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function canonicalizeAst(ast) {
  if (!ast || typeof ast !== 'object' || Array.isArray(ast)) {
    throw new TypeError('Predicate AST node must be a plain object');
  }
  const op = ast.op;
  if (typeof op !== 'string' || !ALLOWED_OPS.has(op)) {
    throw new TypeError(`Unsupported predicate op "${String(op)}"`);
  }
  if (op === 'minLen' || op === 'maxLen') {
    if (!Number.isInteger(ast.n) || ast.n < 1 || ast.n > MAX_PROBE_LENGTH) {
      throw new TypeError(`${op}.n must be an integer between 1 and ${MAX_PROBE_LENGTH}`);
    }
    return Object.freeze({ op, n: ast.n });
  }
  if (op === 'startsWith') {
    if (typeof ast.char !== 'string' || ast.char.length !== 1 || !/^[A-Za-z0-9]$/.test(ast.char)) {
      throw new TypeError('startsWith.char must be a single ASCII letter or digit');
    }
    return Object.freeze({ op, char: ast.char });
  }
  if (op === 'and' || op === 'or') {
    if (!Array.isArray(ast.clauses) || ast.clauses.length < 2) {
      throw new TypeError(`${op}.clauses must be an array of at least 2 predicates`);
    }
    return Object.freeze({
      op,
      clauses: Object.freeze(ast.clauses.map(canonicalizeAst)),
    });
  }
  if (op === 'not') {
    if (!ast.clause || typeof ast.clause !== 'object') {
      throw new TypeError('not.clause must be a predicate AST node');
    }
    return Object.freeze({
      op,
      clause: canonicalizeAst(ast.clause),
    });
  }
  return Object.freeze({ op });
}

function evaluatePredicate(ast, code) {
  if (typeof code !== 'string') return false;
  switch (ast.op) {
    case 'hasDigit':
      return /[0-9]/.test(code);
    case 'minLen':
      return code.length >= ast.n;
    case 'maxLen':
      return code.length <= ast.n;
    case 'startsUpper':
      return /^[A-Z]/.test(code);
    case 'allLower':
      return /^[a-z]+$/.test(code);
    case 'hasUpper':
      return /[A-Z]/.test(code);
    case 'hasSpecial':
      return /[^A-Za-z0-9\s]/.test(code);
    case 'hasVowel':
      return /[AEIOUaeiou]/.test(code);
    case 'startsWith':
      return code.startsWith(ast.char);
    case 'noSpaces':
      return code.length > 0 && !/\s/.test(code);
    case 'and':
      return ast.clauses.every((clause) => evaluatePredicate(clause, code));
    case 'or':
      return ast.clauses.some((clause) => evaluatePredicate(clause, code));
    case 'not':
      return !evaluatePredicate(ast.clause, code);
    default:
      return false;
  }
}

function formatPredicateLabel(ast, isNested = false) {
  switch (ast.op) {
    case 'hasDigit':
      return 'Has a digit';
    case 'minLen':
      return `${ast.n}+ characters`;
    case 'maxLen':
      return `At most ${ast.n} chars`;
    case 'startsUpper':
      return 'Starts uppercase';
    case 'allLower':
      return 'Lowercase letters only';
    case 'hasUpper':
      return 'Has an uppercase letter';
    case 'hasSpecial':
      return 'Has a symbol (!, @, ...)';
    case 'hasVowel':
      return 'Has a vowel';
    case 'startsWith':
      return `Starts with "${ast.char}"`;
    case 'noSpaces':
      return 'No spaces';
    case 'not': {
      const inner = formatPredicateLabel(ast.clause, true);
      const text = `NOT ${inner}`;
      return isNested ? `(${text})` : text;
    }
    case 'and': {
      const text = ast.clauses.map((c) => formatPredicateLabel(c, true)).join(' AND ');
      return isNested ? `(${text})` : text;
    }
    case 'or': {
      const text = ast.clauses.map((c) => formatPredicateLabel(c, true)).join(' OR ');
      return isNested ? `(${text})` : text;
    }
    default:
      return 'Unknown rule';
  }
}

function normalizeCard(raw, index) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new TypeError(`Rule card at index ${index} must be an object`);
  }
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!id || !DAILY_ID_PATTERN.test(id)) {
    throw new TypeError(`Rule card at index ${index} id must match ${DAILY_ID_PATTERN.toString()}`);
  }
  const ast = canonicalizeAst(raw.ast);
  const code = typeof raw.code === 'string' && raw.code.trim() ? raw.code.trim() : `(${id})`;
  const label = formatPredicateLabel(ast);
  return Object.freeze({ id, code, ast, label });
}

function normalizePack(pack) {
  if (!pack || typeof pack !== 'object' || Array.isArray(pack)) {
    throw new TypeError('Pack must be a plain object');
  }
  const id = assertValidDailyId(pack.id, 'pack.id');
  if (!Array.isArray(pack.cards) || pack.cards.length < 3 || pack.cards.length > 10) {
    throw new TypeError(`${id}: pack.cards must contain between 3 and 10 rule cards`);
  }
  const cards = [];
  const seenCardIds = new Set();
  for (let i = 0; i < pack.cards.length; i += 1) {
    const card = normalizeCard(pack.cards[i], i);
    if (seenCardIds.has(card.id)) {
      throw new TypeError(`${id}: duplicate card id "${card.id}"`);
    }
    seenCardIds.add(card.id);
    cards.push(card);
  }
  const secretCardId = typeof pack.secretCardId === 'string' ? pack.secretCardId.trim() : '';
  if (!seenCardIds.has(secretCardId)) {
    throw new TypeError(`${id}: secretCardId "${secretCardId}" must reference a card in pack.cards`);
  }
  const probeBudget = pack.probeBudget;
  if (!Number.isInteger(probeBudget) || probeBudget < 2 || probeBudget > 10) {
    throw new TypeError(`${id}: probeBudget must be an integer between 2 and 10`);
  }
  const canonicalPayload = JSON.stringify({
    id,
    secretCardId,
    probeBudget,
    par: pack.par ?? null,
    cards: cards.map((c) => ({ id: c.id, code: c.code, ast: c.ast })),
  });
  const packHash = `bb-${fnv1aHash(canonicalPayload)}`;
  const cached = PACK_CACHE.get(packHash);
  if (cached) return cached;

  const config = Object.freeze({
    id,
    packHash,
    secretCardId,
    secretCard: cards.find((c) => c.id === secretCardId),
    probeBudget,
    par: Number.isInteger(pack.par) && pack.par > 0 ? pack.par : null,
    cards: Object.freeze(cards),
    cardById: new Map(cards.map((c) => [c.id, c])),
    cardIndexById: new Map(cards.map((c, idx) => [c.id, idx])),
    takeaway: typeof pack.takeaway === 'string' ? pack.takeaway : '',
    apConnection: typeof pack.apConnection === 'string' ? pack.apConnection : '',
  });
  PACK_CACHE.set(packHash, config);
  return config;
}

const UNIVERSE_CACHE = new Map();

function getProbeUniverse(config) {
  let universe = UNIVERSE_CACHE.get(config.packHash);
  if (!universe) {
    universe = buildProbeUniverse(config.cards);
    UNIVERSE_CACHE.set(config.packHash, universe);
  }
  return universe;
}

function getCachedConfig(state) {
  const cfg = PACK_CACHE.get(state?.packHash);
  if (!cfg) {
    throw new Error(`Pack configuration not initialized for hash "${String(state?.packHash)}"`);
  }
  return cfg;
}

function collectAstTraits(ast, out) {
  switch (ast.op) {
    case 'minLen':
      out.lenThresholds.add(ast.n);
      break;
    case 'maxLen':
      out.lenThresholds.add(ast.n + 1);
      break;
    case 'startsWith':
      out.startChars.add(ast.char);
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
      for (const c of ast.clauses) collectAstTraits(c, out);
      break;
    case 'not':
      collectAstTraits(ast.clause, out);
      break;
    default:
      break;
  }
}

function synthesizeCode({ length, startChar, digit, upper, special, vowel, space }) {
  const parts = [];
  if (startChar) {
    parts.push(startChar);
  } else if (upper) {
    parts.push(vowel ? 'A' : 'B');
  } else if (vowel) {
    parts.push('a');
  } else {
    parts.push('b');
  }

  if (space && length >= 3) parts.push(' ');
  if (digit) parts.push('7');
  if (special) parts.push('!');
  if (upper && startChar && startChar === startChar.toLowerCase()) {
    parts.push('Z');
  }
  if (vowel && !parts.some((ch) => /[AEIOUaeiou]/.test(ch))) {
    parts.push('e');
  }

  const filler = vowel ? 'n' : 'x';
  while (parts.length < length) {
    parts.push(filler);
  }
  const candidate = parts.slice(0, length).join('');
  if (!candidate || candidate.trim().length === 0) return null;
  return candidate;
}

/**
 * Generates a deterministic, canonical probe universe tailored to the pack's
 * predicate ASTs, deduplicated by truth-table signature across pack.cards.
 */
function buildProbeUniverse(cards) {
  const traits = {
    lenThresholds: new Set(),
    startChars: new Set(),
    hasDigit: false,
    hasSpecial: false,
    hasVowel: false,
    hasUpper: false,
    allLower: false,
    noSpaces: false,
  };
  for (const card of cards) {
    collectAstTraits(card.ast, traits);
  }

  const targetLengths = new Set([4, 6]);
  for (const t of traits.lenThresholds) {
    if (t >= 2 && t - 1 <= MAX_PROBE_LENGTH) targetLengths.add(t - 1);
    if (t >= 1 && t <= MAX_PROBE_LENGTH) targetLengths.add(t);
  }
  const lengths = [...targetLengths].sort((a, b) => a - b);

  const startChoices = [null, ...[...traits.startChars].slice(0, 3)];
  const digitChoices = traits.hasDigit || traits.allLower ? [false, true] : [false];
  const specialChoices = traits.hasSpecial || traits.allLower ? [false, true] : [false];
  const upperChoices = traits.hasUpper || traits.allLower || traits.startChars.size > 0 ? [false, true] : [false];
  const vowelChoices = traits.hasVowel ? [false, true] : [true];
  const spaceChoices = traits.noSpaces ? [false, true] : [false];

  // Friendly canonical seed strings first for human-readable solver output
  const rawProbes = [
    'Pond7',
    'pondpond',
    'Ducky7',
    'duck!',
    'pond',
    'ducky',
    'Duck7!',
    'Ducky7!',
    'pond7!',
    'Pond!',
    'k7',
    'kpond',
    'duck pond',
    'b7!',
    'B7!',
    'xz7!',
    'a',
    'A',
    '7',
    '!',
  ];

  for (const length of lengths) {
    for (const startChar of startChoices) {
      for (const digit of digitChoices) {
        for (const special of specialChoices) {
          for (const upper of upperChoices) {
            for (const vowel of vowelChoices) {
              for (const space of spaceChoices) {
                const code = synthesizeCode({ length, startChar, digit, upper, special, vowel, space });
                if (code) rawProbes.push(code);
              }
            }
          }
        }
      }
    }
  }

  const bySignature = new Map();
  for (const code of rawProbes) {
    if (typeof code !== 'string' || code.length === 0 || code.length > MAX_PROBE_LENGTH || !code.trim()) continue;
    let mask = 0;
    for (let i = 0; i < cards.length; i += 1) {
      if (evaluatePredicate(cards[i].ast, code)) {
        mask |= (1 << i);
      }
    }
    if (!bySignature.has(mask)) {
      bySignature.set(mask, { code, mask });
    }
  }
  return [...bySignature.values()];
}

function popcount(mask) {
  let n = mask;
  let count = 0;
  while (n !== 0) {
    n &= n - 1;
    count += 1;
  }
  return count;
}

function buildDecisionTree(cards, universe, probeBudget, rootMask = (1 << cards.length) - 1) {
  const memo = new Map();
  const INF = 999;

  function solveMask(mask, remainingDepth) {
    const size = popcount(mask);
    if (size <= 1) return { depth: 0, probe: null, passTree: null, failTree: null };
    if (remainingDepth <= 0) return { depth: INF, probe: null, passTree: null, failTree: null };

    const key = `${mask}:${remainingDepth}`;
    const cached = memo.get(key);
    if (cached) return cached;

    let best = { depth: INF, probe: null, passTree: null, failTree: null };
    for (const entry of universe) {
      const passMask = mask & entry.mask;
      const failMask = mask & ~entry.mask;
      if (passMask === 0 || failMask === 0) continue;

      const passRes = solveMask(passMask, remainingDepth - 1);
      if (passRes.depth >= best.depth - 1) continue;
      const failRes = solveMask(failMask, remainingDepth - 1);
      const worst = 1 + Math.max(passRes.depth, failRes.depth);
      if (worst < best.depth) {
        best = {
          depth: worst,
          probe: entry.code,
          passTree: passRes,
          failTree: failRes,
        };
        if (worst <= Math.ceil(Math.log2(size))) {
          // Information-theoretic lower bound achieved
          break;
        }
      }
    }
    memo.set(key, best);
    return best;
  }

  return solveMask(rootMask, probeBudget);
}

function computeSurvivingCardIds(config, probes) {
  const surviving = [];
  const eliminated = [];
  for (const card of config.cards) {
    const matchesAll = probes.every((p) => evaluatePredicate(card.ast, p.code) === p.pass);
    if (matchesAll) surviving.push(card.id);
    else eliminated.push(card.id);
  }
  return { surviving, eliminated };
}

function buildShareStrip(config, probes, solved, failed) {
  const icons = probes.map((p) => (p.pass ? '✅' : '❌')).join('');
  const endMark = solved ? '🎯' : failed ? '💥' : '⏳';
  const parPart = config.par ? ` · Par ${config.par}` : '';
  return `🤖 ${icons}${endMark} · ${probes.length}/${config.probeBudget}${parPart}`;
}

function init(pack, savedState = null) {
  const config = normalizePack(pack);
  let probes = [];
  let guessedCardId = null;

  if (savedState !== null && savedState !== undefined) {
    if (typeof savedState !== 'object' || Array.isArray(savedState)) {
      throw new TypeError('savedState must be a plain object');
    }
    if (savedState.packHash !== config.packHash) {
      throw new Error('Saved state packHash does not match current pack');
    }
    if (!Array.isArray(savedState.probes) || savedState.probes.length > config.probeBudget) {
      throw new Error('Saved state probes exceed probeBudget or are invalid');
    }
    const seenCodes = new Set();
    for (const entry of savedState.probes) {
      if (!entry || typeof entry.code !== 'string' || !entry.code.trim() || entry.code.length > MAX_PROBE_LENGTH) {
        throw new Error('Saved state contains invalid probe code');
      }
      if (seenCodes.has(entry.code)) {
        throw new Error('Saved state contains duplicate probe code');
      }
      seenCodes.add(entry.code);
      probes.push({
        code: entry.code,
        pass: evaluatePredicate(config.secretCard.ast, entry.code),
      });
    }
    if (savedState.guessedCardId !== null && savedState.guessedCardId !== undefined) {
      if (typeof savedState.guessedCardId !== 'string' || !config.cardById.has(savedState.guessedCardId)) {
        throw new Error('Saved state contains invalid guessedCardId');
      }
      guessedCardId = savedState.guessedCardId;
    }
  }

  const solved = guessedCardId !== null && guessedCardId === config.secretCardId;
  const failed = guessedCardId !== null && guessedCardId !== config.secretCardId;

  return {
    v: BOUNCER_SCHEMA_VERSION,
    packId: config.id,
    packHash: config.packHash,
    probes: probes.map((p) => ({ code: p.code, pass: p.pass })),
    guessedCardId,
    solved,
    failed,
  };
}

function applyAction(state, action) {
  const config = getCachedConfig(state);
  if (!action || typeof action !== 'object') {
    return { state, accepted: false, effects: [], telemetryEvent: null };
  }

  if (action.type === 'RESET') {
    // Irreversible probe history & verdict are preserved under preserve-irreversible
    return {
      state,
      accepted: false,
      undoable: false,
      irreversible: true,
      effects: ['preserved-irreversible'],
      telemetryEvent: null,
    };
  }

  if (state.solved || state.failed) {
    return { state, accepted: false, effects: ['already-complete'], telemetryEvent: null };
  }

  if (action.type === 'PROBE') {
    if (state.probes.length >= config.probeBudget) {
      return { state, accepted: false, effects: ['no-probes-left'], telemetryEvent: null };
    }
    const rawCode = typeof action.code === 'string' ? action.code : '';
    if (!rawCode || !rawCode.trim() || rawCode.length > MAX_PROBE_LENGTH) {
      return { state, accepted: false, effects: ['invalid-probe'], telemetryEvent: null };
    }
    if (state.probes.some((p) => p.code === rawCode)) {
      return { state, accepted: false, effects: ['duplicate-probe'], telemetryEvent: null };
    }

    const beforeSurviving = computeSurvivingCardIds(config, state.probes).surviving;
    const pass = evaluatePredicate(config.secretCard.ast, rawCode);
    const nextProbes = [...state.probes.map((p) => ({ ...p })), { code: rawCode, pass }];
    const afterSurviving = computeSurvivingCardIds(config, nextProbes).surviving;
    const eliminatedNow = beforeSurviving.length - afterSurviving.length;
    const probeIndex = nextProbes.length;
    const probeBudgetLeft = config.probeBudget - nextProbes.length;

    const nextState = {
      ...state,
      probes: nextProbes,
    };

    return {
      state: nextState,
      accepted: true,
      undoable: false,
      irreversible: true,
      effects: [pass ? 'probe-accept' : 'probe-deny'],
      telemetryEvent: {
        event: 'probe_result',
        detail: {
          probeIndex,
          pass,
          eliminatedNow,
          remainingCards: afterSurviving.length,
          probeBudgetLeft,
        },
      },
    };
  }

  if (action.type === 'GUESS_RULE') {
    const cardId = typeof action.cardId === 'string' ? action.cardId.trim() : '';
    if (!config.cardById.has(cardId)) {
      return { state, accepted: false, effects: ['invalid-card'], telemetryEvent: null };
    }
    const solved = cardId === config.secretCardId;
    const failed = !solved;
    const nextState = {
      ...state,
      guessedCardId: cardId,
      solved,
      failed,
    };
    return {
      state: nextState,
      accepted: true,
      undoable: false,
      irreversible: true,
      effects: [solved ? 'guess-correct' : 'guess-wrong'],
      telemetryEvent: {
        event: 'action',
        detail: {
          kind: 'guess_rule',
          solved,
          probesUsed: state.probes.length,
        },
      },
    };
  }

  return { state, accepted: false, effects: [], telemetryEvent: null };
}

function getView(state) {
  const config = getCachedConfig(state);
  const { surviving, eliminated } = computeSurvivingCardIds(config, state.probes);
  const remainingProbes = Math.max(0, config.probeBudget - state.probes.length);
  const isComplete = Boolean(state.solved || state.failed);
  const lastProbe = state.probes.length > 0 ? state.probes[state.probes.length - 1] : null;

  let resultBanner = null;
  if (state.solved) {
    resultBanner = `Rule exposed! "${config.secretCard.code} ${config.secretCard.label}" confirmed in ${state.probes.length} probe(s).`;
  } else if (state.failed) {
    const guessed = config.cardById.get(state.guessedCardId);
    resultBanner = `Bouncer locked out! You chose ${guessed?.code ?? state.guessedCardId}, but the active rule was ${config.secretCard.code} (${config.secretCard.label}).`;
  } else if (remainingProbes === 0) {
    resultBanner = '0 probes left — select a surviving rule card and click Choose Rule!';
  } else if (lastProbe) {
    resultBanner = lastProbe.pass
      ? `ACCEPT ✅ — "${lastProbe.code}" passed! ${surviving.length} rule(s) still fit.`
      : `DENY ❌ — "${lastProbe.code}" bounced! ${surviving.length} rule(s) still fit.`;
  }

  return {
    packId: config.id,
    cards: config.cards.map((card) => ({
      id: card.id,
      code: card.code,
      label: card.label,
      ast: card.ast,
      eliminated: eliminated.includes(card.id),
    })),
    candidatePoolSize: config.cards.length,
    probes: state.probes.map((p, idx) => ({
      index: idx + 1,
      code: p.code,
      pass: p.pass,
    })),
    remainingProbes,
    probeBudget: config.probeBudget,
    eliminatedCardIds: eliminated,
    survivingCardIds: surviving,
    guessedCardId: state.guessedCardId,
    revealedCardId: isComplete ? config.secretCardId : null,
    solved: Boolean(state.solved),
    failed: Boolean(state.failed),
    canUndo: false,
    resultBanner,
  };
}

function getResult(state) {
  const config = getCachedConfig(state);
  const solved = Boolean(state.solved);
  const failed = Boolean(state.failed);
  const complete = solved || failed;
  const par = config.par ?? config.probeBudget;
  const rawScore = state.probes.length + (state.guessedCardId ? 1 : 0);
  const score = failed && !solved ? config.probeBudget + 2 : rawScore;
  return {
    complete,
    solved,
    score,
    par,
    metricLabel: 'turns',
    shareStrip: buildShareStrip(config, state.probes, solved, failed),
    takeaway: config.takeaway,
    apConnection: config.apConnection,
  };
}

function getProgress(state) {
  const config = getCachedConfig(state);
  const { surviving } = computeSurvivingCardIds(config, state.probes);
  const totalCards = config.cards.length;
  return {
    value: Math.max(0, totalCards - surviving.length),
    max: Math.max(1, totalCards - 1),
  };
}

/**
 * Inspects ONLY currently surviving candidate cards (never reading hidden secretCardId).
 * When probes remain, prioritizes pairs split by an effective decision-tree probe;
 * when 0 probes remain, advises picking from the surviving candidates to accuse.
 */
function getHint(state, hintIndex = 0) {
  if (state.solved || state.failed) return null;
  const config = getCachedConfig(state);
  const { surviving } = computeSurvivingCardIds(config, state.probes);
  const remainingProbes = Math.max(0, config.probeBudget - state.probes.length);

  if (surviving.length === 0) return null;
  if (surviving.length === 1) {
    const onlyCard = config.cardById.get(surviving[0]);
    return {
      text: `Only ${onlyCard.code} (${onlyCard.label}) still fits every probe — select it and click Choose Rule!`,
      hintCardIds: [onlyCard.id],
      target: { hintCardIds: [onlyCard.id] },
    };
  }

  if (remainingProbes === 0) {
    const survivingSummary = surviving.map((id) => config.cardById.get(id).code).join(', ');
    return {
      text: `0 probes left — pick your final choice from surviving rules ${survivingSummary} and click Choose Rule!`,
      hintCardIds: [...surviving],
      target: { hintCardIds: [...surviving] },
    };
  }

  let survivingMask = 0;
  for (const id of surviving) {
    survivingMask |= 1 << config.cardIndexById.get(id);
  }
  const universe = getProbeUniverse(config);
  let splitTree = buildDecisionTree(config.cards, universe, remainingProbes, survivingMask);
  if (!splitTree?.probe) {
    splitTree = buildDecisionTree(config.cards, universe, config.probeBudget, survivingMask);
  }
  let splitProbeEntry = splitTree?.probe ? (universe.find((u) => u.code === splitTree.probe) ?? null) : null;
  if (!splitProbeEntry) {
    let bestImbalance = Infinity;
    for (const u of universe) {
      const passCount = popcount(survivingMask & u.mask);
      const failCount = surviving.length - passCount;
      if (passCount > 0 && failCount > 0) {
        const imbalance = Math.abs(passCount - failCount);
        if (imbalance < bestImbalance) {
          bestImbalance = imbalance;
          splitProbeEntry = u;
        }
      }
    }
  }

  const splitPairs = [];
  const otherPairs = [];
  for (let i = 0; i < surviving.length; i += 1) {
    for (let j = i + 1; j < surviving.length; j += 1) {
      const idA = surviving[i];
      const idB = surviving[j];
      const bitA = 1 << config.cardIndexById.get(idA);
      const bitB = 1 << config.cardIndexById.get(idB);
      if (splitProbeEntry && ((splitProbeEntry.mask & bitA) !== 0) !== ((splitProbeEntry.mask & bitB) !== 0)) {
        splitPairs.push([idA, idB]);
      } else {
        otherPairs.push([idA, idB]);
      }
    }
  }

  const orderedPairs = [...splitPairs, ...otherPairs];
  const idx = Number.isInteger(hintIndex) && hintIndex >= 0 ? hintIndex % orderedPairs.length : 0;
  const [idA, idB] = orderedPairs[idx];
  const cardA = config.cardById.get(idA);
  const cardB = config.cardById.get(idB);

  return {
    text: `Pick a passcode that splits ${cardA.code} (${cardA.label}) from ${cardB.code} (${cardB.label}) — pass on one, fail on the other.`,
    hintCardIds: [cardA.id, cardB.id],
    target: { hintCardIds: [cardA.id, cardB.id] },
  };
}

function validatePack(pack) {
  const errors = [];
  let config;
  try {
    config = normalizePack(pack);
  } catch (error) {
    return {
      valid: false,
      unique: false,
      par: null,
      nonTrivialDecoys: false,
      errors: [error.message],
    };
  }

  const universe = buildProbeUniverse(config.cards);

  // 1) Strict pairwise distinctness across canonical probe universe
  const maskToCards = new Map();
  for (let i = 0; i < config.cards.length; i += 1) {
    const card = config.cards[i];
    const sig = universe.map((u) => ((u.mask & (1 << i)) !== 0 ? '1' : '0')).join('');
    if (!maskToCards.has(sig)) maskToCards.set(sig, []);
    maskToCards.get(sig).push(card.id);
  }
  const identicalPairs = [...maskToCards.values()].filter((group) => group.length > 1);
  if (identicalPairs.length > 0) {
    errors.push(`Extensionally identical card group(s): ${identicalPairs.map((g) => g.join('=')).join(', ')}`);
  }

  // 2) Anti-triviality: no single probe uniquely isolates the secret card
  const secretIdx = config.cards.findIndex((c) => c.id === config.secretCardId);
  const secretBit = 1 << secretIdx;
  let trivialProbe = null;
  for (const u of universe) {
    const secretPasses = (u.mask & secretBit) !== 0;
    const matchingMask = secretPasses ? u.mask : (((1 << config.cards.length) - 1) & ~u.mask);
    if (popcount(matchingMask) === 1) {
      trivialProbe = u.code;
      break;
    }
  }
  if (trivialProbe !== null) {
    errors.push(`Single probe "${trivialProbe}" uniquely isolates secretCardId "${config.secretCardId}"`);
  }

  // 3) Bounded minimax solvability across the entire deck within probeBudget
  const tree = buildDecisionTree(config.cards, universe, config.probeBudget);
  const solvableWithinBudget = tree.depth <= config.probeBudget;
  if (!solvableWithinBudget) {
    errors.push(`Deck cannot be guaranteed solved within probeBudget=${config.probeBudget} (minimax depth=${tree.depth})`);
  }

  // Trace the secret-blind decision tree for secretCardId to measure exact par
  let derivedPar = null;
  if (solvableWithinBudget && identicalPairs.length === 0) {
    let node = tree;
    let probesUsed = 0;
    while (node && node.probe) {
      probesUsed += 1;
      const pass = evaluatePredicate(config.secretCard.ast, node.probe);
      node = pass ? node.passTree : node.failTree;
    }
    derivedPar = probesUsed + 1;
  }

  const unique = identicalPairs.length === 0 && solvableWithinBudget;
  const nonTrivialDecoys = identicalPairs.length === 0 && trivialProbe === null;

  if (config.par === null) {
    errors.push('Missing positive integer pack.par');
  } else if (derivedPar !== null && config.par !== derivedPar) {
    errors.push(`pack.par (${config.par}) does not match optimal decision-tree par (${derivedPar})`);
  }

  return {
    valid: errors.length === 0,
    unique,
    par: derivedPar ?? config.par,
    nonTrivialDecoys,
    errors,
  };
}

/**
 * Secret-blind minimax bisection solver: walks the precomputed decision tree
 * using only getView(state).survivingCardIds and applyAction(PROBE/GUESS_RULE).
 */


export const engine = {
  init,
  applyAction,
  getView,
  getResult,
  getProgress,
  getHint,
  validatePack,
  
};
