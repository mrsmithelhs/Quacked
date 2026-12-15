import { DAILY_ID_PATTERN } from '../../core/engine-contract.mjs';

const PACK_CACHE = new Map();
const SOLUTION_CACHE = new WeakMap();
const MAX_PACK_RULES = 5;
const MIN_PACK_RULES = 3;

function formatRuleLabel(rule) {
  const cond = Object.values(rule?.match ?? {})
    .filter((v) => v !== undefined && v !== null && String(v) !== '')
    .join(' & ');
  return cond ? `If ${cond} → ${rule.targetLane}` : String(rule?.label ?? rule?.code ?? '');
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hashString(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `prg-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function cloneFrozen(value) {
  return Object.freeze(JSON.parse(JSON.stringify(value)));
}

function normalizePackConfig(pack) {
  if (!isPlainObject(pack)) {
    throw new TypeError('Priority Rule Gate pack must be a plain object');
  }
  if (typeof pack.id !== 'string' || !DAILY_ID_PATTERN.test(pack.id)) {
    throw new TypeError(`pack.id must match ${DAILY_ID_PATTERN.toString()}`);
  }
  if (!Array.isArray(pack.lanes) || pack.lanes.length < 2) {
    throw new TypeError('pack.lanes must contain at least 2 lanes');
  }
  if (!Array.isArray(pack.guests) || pack.guests.length < 3) {
    throw new TypeError('pack.guests must contain at least 3 guests');
  }
  if (!Array.isArray(pack.rules) || pack.rules.length < MIN_PACK_RULES || pack.rules.length > MAX_PACK_RULES) {
    throw new TypeError(`pack.rules must contain between ${MIN_PACK_RULES} and ${MAX_PACK_RULES} rules`);
  }
  if (!Array.isArray(pack.initialOrder) || pack.initialOrder.length !== pack.rules.length) {
    throw new TypeError('pack.initialOrder must match pack.rules length');
  }
  if (typeof pack.par !== 'number' || !Number.isInteger(pack.par) || pack.par <= 0) {
    throw new TypeError('pack.par must be a positive integer');
  }

  const lanes = pack.lanes.map((lane) => ({
    id: String(lane.id),
    label: String(lane.label ?? lane.id),
    capacity: Number(lane.capacity),
  }));
  const laneIds = new Set(lanes.map((l) => l.id));
  if (laneIds.size !== lanes.length) {
    throw new TypeError('pack.lanes IDs must be unique');
  }
  if (!laneIds.has(pack.fallbackLane)) {
    throw new TypeError('pack.fallbackLane must reference a valid lane ID');
  }

  const guests = pack.guests.map((guest) => ({
    id: String(guest.id),
    name: String(guest.name ?? guest.id),
    traits: { ...(guest.traits ?? {}) },
  }));
  if (new Set(guests.map((g) => g.id)).size !== guests.length) {
    throw new TypeError('pack.guests IDs must be unique');
  }

  const rules = pack.rules.map((rule) => {
    const match = { ...(rule.match ?? {}) };
    const targetLane = String(rule.targetLane);
    return {
      id: String(rule.id),
      code: String(rule.code ?? rule.id).toUpperCase(),
      label: formatRuleLabel({ match, targetLane, label: rule.label, code: rule.code }),
      match,
      targetLane,
    };
  });
  const ruleIds = new Set(rules.map((r) => r.id));
  if (ruleIds.size !== rules.length) {
    throw new TypeError('pack.rules IDs must be unique');
  }
  for (const rule of rules) {
    if (!laneIds.has(rule.targetLane)) {
      throw new TypeError(`Rule "${rule.id}" targets unknown lane "${rule.targetLane}"`);
    }
  }

  const initialOrder = pack.initialOrder.map(String);
  if (new Set(initialOrder).size !== rules.length || !initialOrder.every((id) => ruleIds.has(id))) {
    throw new TypeError('pack.initialOrder must be a permutation of pack.rules IDs');
  }

  const constraints = Array.isArray(pack.constraints)
    ? pack.constraints.map((c, idx) => ({
        id: String(c.id ?? `c-${idx + 1}`),
        type: String(c.type),
        guestIds: Array.isArray(c.guestIds) ? c.guestIds.map(String) : undefined,
        guestId: c.guestId !== undefined ? String(c.guestId) : undefined,
        laneId: c.laneId !== undefined ? String(c.laneId) : undefined,
        badge: typeof c.badge === 'string' && c.badge.trim() ? c.badge.trim() : '',
        label: String(c.label ?? ''),
      }))
    : [];

  const canonical = {
    id: pack.id,
    label: String(pack.label ?? pack.id),
    date: pack.date ?? null,
    par: pack.par,
    fallbackLane: String(pack.fallbackLane),
    lanes,
    guests,
    rules,
    initialOrder,
    constraints,
    takeaway: String(pack.takeaway ?? ''),
    apConnection: String(pack.apConnection ?? ''),
  };

  const packHash = hashString(JSON.stringify(canonical));
  return { packHash, config: Object.freeze(canonical) };
}

function getCachedPack(state) {
  const cached = PACK_CACHE.get(state?.packHash);
  if (!cached) {
    throw new Error('Priority Rule Gate state references an uninitialized pack');
  }
  return cached;
}

function doesRuleMatch(rule, guest) {
  const entries = Object.entries(rule.match);
  if (entries.length === 0) return false;
  return entries.every(([traitKey, expected]) => guest.traits[traitKey] === expected);
}

function evaluateConstraint(constraint, assignmentsByGuestId) {
  if (constraint.type === 'together') {
    const [a, b] = constraint.guestIds ?? [];
    return Boolean(a && b && assignmentsByGuestId[a] === assignmentsByGuestId[b]);
  }
  if (constraint.type === 'apart') {
    const [a, b] = constraint.guestIds ?? [];
    return Boolean(a && b && assignmentsByGuestId[a] !== assignmentsByGuestId[b]);
  }
  if (constraint.type === 'lane') {
    return assignmentsByGuestId[constraint.guestId] === constraint.laneId;
  }
  if (constraint.type === 'not-lane') {
    return assignmentsByGuestId[constraint.guestId] !== constraint.laneId;
  }
  return false;
}

/**
 * Deterministically evaluates guests top-to-bottom across the given rule order,
 * producing lane assignments, per-rule hit/shadow counts, and step-by-step cascade traces.
 */
function evaluateGate(config, ruleOrder) {
  const ruleById = new Map(config.rules.map((r) => [r.id, r]));
  const laneCounts = Object.fromEntries(config.lanes.map((l) => [l.id, 0]));
  const laneGuests = Object.fromEntries(config.lanes.map((l) => [l.id, []]));
  const assignmentsByGuestId = {};

  const ruleStatsMap = new Map(
    ruleOrder.map((ruleId, idx) => [
      ruleId,
      {
        ruleId,
        priority: idx + 1,
        hits: 0,
        shadowedCount: 0,
        matchedGuests: [],
        shadowedGuests: [],
      },
    ]),
  );

  let fallbackHits = 0;
  const fallbackGuests = [];
  const guestTraces = [];

  for (const guest of config.guests) {
    let matchedRule = null;
    let matchedRuleIndex = null;
    const steps = [];

    for (let ruleIndex = 0; ruleIndex < ruleOrder.length; ruleIndex += 1) {
      const ruleId = ruleOrder[ruleIndex];
      const rule = ruleById.get(ruleId);
      const matchesGuest = doesRuleMatch(rule, guest);

      if (matchedRule !== null) {
        if (matchesGuest) {
          const stat = ruleStatsMap.get(ruleId);
          stat.shadowedCount += 1;
          stat.shadowedGuests.push({
            guestId: guest.id,
            guestName: guest.name,
            byRuleId: matchedRule.id,
            byRuleCode: matchedRule.code,
          });
        }
        steps.push({
          testedRuleIndex: ruleIndex,
          ruleId,
          result: 'ALREADY_ROUTED',
          wouldHaveMatched: matchesGuest,
          targetLane: rule.targetLane,
        });
        continue;
      }

      if (matchesGuest) {
        matchedRule = rule;
        matchedRuleIndex = ruleIndex;
        const stat = ruleStatsMap.get(ruleId);
        stat.hits += 1;
        stat.matchedGuests.push(guest.id);
        steps.push({
          testedRuleIndex: ruleIndex,
          ruleId,
          result: 'MATCH',
          wouldHaveMatched: true,
          targetLane: rule.targetLane,
        });
      } else {
        steps.push({
          testedRuleIndex: ruleIndex,
          ruleId,
          result: 'SKIPPED',
          wouldHaveMatched: false,
          targetLane: rule.targetLane,
        });
      }
    }

    const finalLane = matchedRule ? matchedRule.targetLane : config.fallbackLane;
    if (!matchedRule) {
      fallbackHits += 1;
      fallbackGuests.push(guest.id);
      steps.push({
        testedRuleIndex: ruleOrder.length,
        ruleId: '__fallback__',
        result: 'MATCH',
        wouldHaveMatched: true,
        targetLane: config.fallbackLane,
      });
    }

    laneCounts[finalLane] += 1;
    laneGuests[finalLane].push(guest.id);
    assignmentsByGuestId[guest.id] = finalLane;

    guestTraces.push({
      guestId: guest.id,
      guestName: guest.name,
      matchedRuleId: matchedRule ? matchedRule.id : '__fallback__',
      matchedRuleIndex: matchedRuleIndex ?? ruleOrder.length,
      finalLane,
      steps,
    });
  }

  const laneStats = config.lanes.map((lane) => {
    const count = laneCounts[lane.id];
    const status = count === lane.capacity ? 'exact' : count < lane.capacity ? 'under' : 'over';
    return {
      id: lane.id,
      label: lane.label,
      capacity: lane.capacity,
      count,
      status,
      guests: laneGuests[lane.id],
    };
  });

  const constraintStats = config.constraints.map((constraint) => {
    const satisfied = evaluateConstraint(constraint, assignmentsByGuestId);
    const actualLanes = Array.isArray(constraint.guestIds)
      ? constraint.guestIds.map((id) => assignmentsByGuestId[id])
      : constraint.guestId
        ? [assignmentsByGuestId[constraint.guestId]]
        : [];
    return {
      id: constraint.id,
      type: constraint.type,
      badge: constraint.badge ?? '',
      label: constraint.label,
      guestIds: constraint.guestIds,
      guestId: constraint.guestId,
      laneId: constraint.laneId,
      actualLanes,
      satisfied,
    };
  });

  const allLanesBalanced = laneStats.every((lane) => lane.status === 'exact');
  const allConstraintsSatisfied = constraintStats.every((c) => c.satisfied);

  return {
    ruleOrder: [...ruleOrder],
    guestTraces,
    assignmentsByGuestId,
    ruleStats: ruleOrder.map((id) => ruleStatsMap.get(id)),
    fallbackStats: {
      targetLane: config.fallbackLane,
      hits: fallbackHits,
      guests: fallbackGuests,
    },
    laneStats,
    constraintStats,
    allLanesBalanced,
    allConstraintsSatisfied,
    allValid: allLanesBalanced && allConstraintsSatisfied,
  };
}

function generatePermutations(items) {
  if (items.length <= 1) return [[...items]];
  const result = [];
  for (let i = 0; i < items.length; i += 1) {
    const rest = [...items.slice(0, i), ...items.slice(i + 1)];
    for (const sub of generatePermutations(rest)) {
      result.push([items[i], ...sub]);
    }
  }
  return result;
}

/**
 * Exact minimum pairwise swaps (Cayley distance = n - cycles) to transform startOrder into targetOrder.
 */
function computeMinPairwiseSwaps(startOrder, targetOrder) {
  const posByItem = new Map(targetOrder.map((id, index) => [id, index]));
  const visited = new Array(startOrder.length).fill(false);
  let swaps = 0;
  for (let i = 0; i < startOrder.length; i += 1) {
    if (visited[i] || posByItem.get(startOrder[i]) === i) continue;
    let cycleLen = 0;
    let cursor = i;
    while (!visited[cursor]) {
      visited[cursor] = true;
      cursor = posByItem.get(startOrder[cursor]);
      cycleLen += 1;
    }
    swaps += cycleLen - 1;
  }
  return swaps;
}

function longestCommonSubsequenceLength(a, b) {
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1] + 1
        : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }
  return dp[a.length][b.length];
}

function findUniqueSolutionOrder(config) {
  if (SOLUTION_CACHE.has(config)) {
    return SOLUTION_CACHE.get(config);
  }
  const allPerms = generatePermutations(config.rules.map((r) => r.id));
  const validPerms = allPerms.filter((perm) => evaluateGate(config, perm).allValid);
  const solution = validPerms.length === 1 ? validPerms[0] : null;
  SOLUTION_CACHE.set(config, solution);
  return solution;
}

function countSatisfiedTargets(evaluation) {
  const satisfiedLanes = evaluation.laneStats.filter((l) => l.status === 'exact').length;
  const satisfiedConstraints = evaluation.constraintStats.filter((c) => c.satisfied).length;
  return satisfiedLanes + satisfiedConstraints;
}

function buildMinSwapActions(startOrder, targetOrder) {
  const current = [...startOrder];
  const actions = [];
  for (let i = 0; i < targetOrder.length; i += 1) {
    if (current[i] === targetOrder[i]) continue;
    const j = current.indexOf(targetOrder[i], i + 1);
    actions.push({ type: 'SWAP', fromIndex: i, toIndex: j });
    const tmp = current[i];
    current[i] = current[j];
    current[j] = tmp;
  }
  return actions;
}

function isPermutationOf(candidate, expectedIds) {
  if (!Array.isArray(candidate) || candidate.length !== expectedIds.length) return false;
  const expectedSet = new Set(expectedIds);
  const seen = new Set();
  for (const id of candidate) {
    if (typeof id !== 'string' || !expectedSet.has(id) || seen.has(id)) return false;
    seen.add(id);
  }
  return seen.size === expectedIds.length;
}

function init(pack, savedState = null) {
  const { packHash, config } = normalizePackConfig(pack);
  PACK_CACHE.set(packHash, config);

  if (savedState !== null && savedState !== undefined) {
    if (!isPlainObject(savedState)) {
      throw new TypeError('Saved state must be a plain object');
    }
    if (savedState.packId !== config.id) {
      throw new Error(`Snapshot packId "${savedState.packId}" does not match "${config.id}"`);
    }
    if (typeof savedState.packHash !== 'string' || savedState.packHash !== packHash) {
      throw new Error('Snapshot packHash does not match current pack');
    }
    const expectedIds = config.rules.map((r) => r.id);
    if (!isPermutationOf(savedState.ruleOrder, expectedIds)) {
      throw new Error('Snapshot ruleOrder is not a valid rule permutation');
    }
    if (!Number.isInteger(savedState.swaps) || savedState.swaps < 0) {
      throw new Error('Snapshot swaps must be a nonnegative integer');
    }
    if (!Number.isInteger(savedState.testRuns) || savedState.testRuns < 0) {
      throw new Error('Snapshot testRuns must be a nonnegative integer');
    }
    const tested = Boolean(savedState.tested);
    const evaluation = evaluateGate(config, savedState.ruleOrder);
    const recomputedSolved = tested && evaluation.allValid;
    const lastTestedValue = tested
      ? countSatisfiedTargets(evaluation)
      : (Number.isInteger(savedState.lastTestedValue) && savedState.lastTestedValue >= 0
          ? savedState.lastTestedValue
          : 0);

    return {
      v: 1,
      packId: config.id,
      packHash,
      ruleOrder: [...savedState.ruleOrder],
      swaps: savedState.swaps,
      testRuns: savedState.testRuns,
      tested,
      solved: recomputedSolved,
      lastTestedValue,
    };
  }

  return {
    v: 1,
    packId: config.id,
    packHash,
    ruleOrder: [...config.initialOrder],
    swaps: 0,
    testRuns: 0,
    tested: false,
    solved: false,
    lastTestedValue: 0,
  };
}

function applySwapByIndices(state, fromIndex, toIndex) {
  const count = state.ruleOrder.length;
  if (
    !Number.isInteger(fromIndex) ||
    !Number.isInteger(toIndex) ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= count ||
    toIndex >= count ||
    fromIndex === toIndex
  ) {
    return { state, accepted: false, effects: ['invalid-swap'], telemetryEvent: null };
  }

  const fromRuleId = state.ruleOrder[fromIndex];
  const toRuleId = state.ruleOrder[toIndex];
  const nextOrder = [...state.ruleOrder];
  nextOrder[fromIndex] = toRuleId;
  nextOrder[toIndex] = fromRuleId;

  const nextSwaps = state.swaps + 1;
  const nextState = {
    ...state,
    ruleOrder: nextOrder,
    swaps: nextSwaps,
    tested: false,
  };

  return {
    state: nextState,
    accepted: true,
    effects: ['swap_rules'],
    telemetryEvent: {
      event: 'swap_rules',
      detail: {
        swaps: nextSwaps,
        fromIndex,
        toIndex,
        fromRuleId,
        toRuleId,
      },
    },
  };
}

function mergeUndoState(currentState, restoredState) {
  if (!isPlainObject(restoredState)) return currentState;
  return {
    ...restoredState,
    testRuns: Math.max(
      Number.isInteger(currentState?.testRuns) ? currentState.testRuns : 0,
      Number.isInteger(restoredState.testRuns) ? restoredState.testRuns : 0,
    ),
  };
}

function applyAction(state, action) {
  if (!isPlainObject(state) || !isPlainObject(action)) {
    return { state, accepted: false, effects: [], telemetryEvent: null };
  }

  const config = getCachedPack(state);

  if (state.solved) {
    return {
      state,
      accepted: false,
      effects: ['already-solved'],
      telemetryEvent: null,
    };
  }

  if (action.type === 'SWAP') {
    return applySwapByIndices(state, Number(action.fromIndex), Number(action.toIndex));
  }

  if (action.type === 'SWAP_RULE') {
    const fromIndex = typeof action.fromRuleId === 'string' ? state.ruleOrder.indexOf(action.fromRuleId) : -1;
    const toIndex = typeof action.toRuleId === 'string' ? state.ruleOrder.indexOf(action.toRuleId) : -1;
    return applySwapByIndices(state, fromIndex, toIndex);
  }

  if (action.type === 'MOVE_RULE') {
    const index = typeof action.ruleId === 'string' ? state.ruleOrder.indexOf(action.ruleId) : -1;
    const delta = action.direction === 'up' ? -1 : action.direction === 'down' ? 1 : Number(action.delta);
    if (index < 0 || (delta !== -1 && delta !== 1)) {
      return { state, accepted: false, effects: ['invalid-swap'], telemetryEvent: null };
    }
    return applySwapByIndices(state, index, index + delta);
  }

  if (action.type === 'REORDER') {
    const expectedIds = config.rules.map((r) => r.id);
    if (!isPermutationOf(action.order, expectedIds)) {
      return { state, accepted: false, effects: ['invalid-order'], telemetryEvent: null };
    }
    const swapCost = computeMinPairwiseSwaps(state.ruleOrder, action.order);
    if (swapCost === 0) {
      return { state, accepted: false, effects: ['no-op'], telemetryEvent: null };
    }
    const nextSwaps = state.swaps + swapCost;
    const nextState = {
      ...state,
      ruleOrder: [...action.order],
      swaps: nextSwaps,
      tested: false,
    };
    return {
      state: nextState,
      accepted: true,
      effects: ['swap_rules'],
      telemetryEvent: {
        event: 'swap_rules',
        detail: {
          swaps: nextSwaps,
          swapCost,
        },
      },
    };
  }

  if (action.type === 'TEST_GATE') {
    const evaluation = evaluateGate(config, state.ruleOrder);
    const nextTestRuns = state.testRuns + 1;
    const nextSolved = evaluation.allValid;
    const shadowedRulesCount = evaluation.ruleStats.filter((r) => r.shadowedCount > 0).length;
    const satisfiedLanes = evaluation.laneStats.filter((l) => l.status === 'exact').length;
    const testedValue = countSatisfiedTargets(evaluation);

    const nextState = {
      ...state,
      testRuns: nextTestRuns,
      tested: true,
      solved: nextSolved,
      lastTestedValue: testedValue,
    };

    return {
      state: nextState,
      accepted: true,
      undoable: false,
      effects: nextSolved ? ['sim_run', 'solved'] : ['sim_run'],
      telemetryEvent: {
        event: 'sim_run',
        detail: {
          testRuns: nextTestRuns,
          swaps: state.swaps,
          allValid: nextSolved,
          satisfiedLanes,
          totalLanes: evaluation.laneStats.length,
          shadowedRulesCount,
        },
      },
    };
  }

  return { state, accepted: false, effects: [], telemetryEvent: null };
}

function getProgress(state) {
  const config = getCachedPack(state);
  const max = config.lanes.length + config.constraints.length;
  if (!state.tested) {
    return {
      value: Number.isInteger(state.lastTestedValue) ? state.lastTestedValue : 0,
      max,
      tested: false,
    };
  }
  const evaluation = evaluateGate(config, state.ruleOrder);
  return {
    value: countSatisfiedTargets(evaluation),
    max,
    tested: true,
  };
}

function getView(state) {
  const config = getCachedPack(state);
  const ruleById = new Map(config.rules.map((r) => [r.id, r]));
  const orderedRules = state.ruleOrder.map((id, index) => {
    const rule = ruleById.get(id);
    return {
      id: rule.id,
      code: rule.code,
      label: rule.label,
      match: { ...rule.match },
      targetLane: rule.targetLane,
      priority: index + 1,
    };
  });

  const evaluation = state.tested ? evaluateGate(config, state.ruleOrder) : null;

  return {
    packId: config.id,
    label: config.label,
    date: config.date,
    par: config.par,
    swaps: state.swaps,
    testRuns: state.testRuns,
    tested: state.tested,
    solved: state.solved,
    fallbackLane: config.fallbackLane,
    lanes: config.lanes.map((l) => ({ ...l })),
    guests: config.guests.map((g) => ({
      id: g.id,
      name: g.name,
      traits: { ...g.traits },
    })),
    constraints: config.constraints.map((c) => ({ ...c })),
    rules: orderedRules,
    ruleOrder: [...state.ruleOrder],
    evaluation,
  };
}

function getResult(state) {
  const config = getCachedPack(state);
  const swapWord = state.swaps === 1 ? 'swap' : 'swaps';
  const statusBadge = state.solved ? '🟩' : '⬜';
  return {
    complete: Boolean(state.solved),
    solved: Boolean(state.solved),
    score: state.swaps,
    par: config.par,
    metricLabel: 'swaps',
    shareStrip: `🚦 Priority Gate · ${config.label} · ${state.swaps} ${swapWord} · Par ${config.par} ${statusBadge}`,
    takeaway: config.takeaway,
    apConnection: config.apConnection,
  };
}

function collectFailedConstraintGuests(config, curEval) {
  const failedIds = new Set();
  for (let i = 0; i < config.constraints.length; i += 1) {
    if (curEval.constraintStats[i]?.satisfied) continue;
    const c = config.constraints[i];
    if (Array.isArray(c.guestIds)) {
      c.guestIds.forEach((id) => failedIds.add(id));
    }
    if (c.guestId) {
      failedIds.add(c.guestId);
    }
  }
  return failedIds;
}

function analyzeHint(config, state, hintIndex = 0) {
  if (!Number.isInteger(hintIndex) || hintIndex < 0 || hintIndex > 2) return null;

  const curEval = evaluateGate(config, state.ruleOrder);
  if (curEval.allValid) {
    if (hintIndex === 0) {
      return {
        text: state.tested
          ? 'Gate solved!'
          : 'Your current rule stack already balances every lane and constraint — press Test Gate to verify!',
        target: null,
      };
    }
    return null;
  }

  const ruleById = new Map(config.rules.map((r) => [r.id, r]));
  const guestById = new Map(config.guests.map((g) => [g.id, g]));
  const solutionOrder = findUniqueSolutionOrder(config);
  const underLanes = curEval.laneStats.filter((l) => l.status === 'under');
  const overLanes = curEval.laneStats.filter((l) => l.status === 'over');
  const underLaneIds = new Set(underLanes.map((l) => l.id));
  const overLaneIds = new Set(overLanes.map((l) => l.id));
  const failedConstraint = curEval.constraintStats.find((c) => !c.satisfied) ?? null;
  const failedGuestIds = collectFailedConstraintGuests(config, curEval);

  const candidates = [];
  if (solutionOrder) {
    const solEval = evaluateGate(config, solutionOrder);
    const curPos = new Map(state.ruleOrder.map((id, idx) => [id, idx]));
    const solPos = new Map(solutionOrder.map((id, idx) => [id, idx]));
    const solTraceByGuest = new Map(solEval.guestTraces.map((t) => [t.guestId, t]));

    for (const curTrace of curEval.guestTraces) {
      const solTrace = solTraceByGuest.get(curTrace.guestId);
      if (!solTrace || curTrace.finalLane === solTrace.finalLane) continue;
      const blockerId = curTrace.matchedRuleId;
      const neededId = solTrace.matchedRuleId;
      if (blockerId === '__fallback__' || neededId === '__fallback__') continue;
      if (curPos.get(blockerId) >= curPos.get(neededId)) continue;
      if (solPos.get(neededId) >= solPos.get(blockerId)) continue;

      let priority = 0;
      if (underLaneIds.has(solTrace.finalLane)) priority += 100;
      if (failedGuestIds.has(curTrace.guestId)) priority += 50;
      if (overLaneIds.has(curTrace.finalLane)) priority += 20;

      candidates.push({
        priority,
        guest: guestById.get(curTrace.guestId),
        blockerRule: ruleById.get(blockerId),
        neededRule: ruleById.get(neededId),
        curLane: curTrace.finalLane,
        targetLane: solTrace.finalLane,
      });
    }
    candidates.sort((a, b) => b.priority - a.priority);
  }

  const primary = candidates[0] ?? null;

  if (hintIndex === 0) {
    if (primary) {
      const targetLaneObj = curEval.laneStats.find((l) => l.id === primary.targetLane);
      const reason = underLaneIds.has(primary.targetLane)
        ? `Lane "${primary.targetLane}" needs ${primary.guest.name} (${targetLaneObj.count}/${targetLaneObj.capacity})`
        : failedGuestIds.has(primary.guest.id)
          ? `Check ${primary.guest.name}'s gate rule`
          : `${primary.guest.name} belongs in ${primary.targetLane}`;
      return {
        text: `${reason}: Rule ${primary.blockerRule.code} (${primary.blockerRule.label}) catches ${primary.guest.name} first, keeping ${primary.guest.name} out of ${primary.targetLane}.`,
        target: {
          ruleId: primary.neededRule.id,
          blockerRuleId: primary.blockerRule.id,
          guestId: primary.guest.id,
          laneId: primary.targetLane,
        },
      };
    }
    if (overLanes.length > 0 && underLanes.length > 0) {
      return {
        text: `Balance check: ${overLanes[0].label} is over capacity (${overLanes[0].count}/${overLanes[0].capacity}) while ${underLanes[0].label} needs more guests (${underLanes[0].count}/${underLanes[0].capacity}).`,
        target: null,
      };
    }
    return {
      text: 'Check which higher rule is intercepting a guest before a narrower rule below can run.',
      target: null,
    };
  }

  if (hintIndex === 1) {
    const secondary = candidates.find(
      (c) =>
        primary &&
        (c.neededRule.id !== primary.neededRule.id || c.blockerRule.id !== primary.blockerRule.id),
    );
    if (secondary) {
      return {
        text: `Compare Rule ${primary.blockerRule.code} and Rule ${primary.neededRule.code} on ${primary.guest.name} (and check ${secondary.guest.name}: Rule ${secondary.blockerRule.code} catches ${secondary.guest.name} before Rule ${secondary.neededRule.code}).`,
        target: {
          ruleId: secondary.neededRule.id,
          blockerRuleId: secondary.blockerRule.id,
          guestId: secondary.guest.id,
          laneId: secondary.targetLane,
        },
      };
    }
    if (failedConstraint) {
      return {
        text: `Gate rule alert: "${failedConstraint.label}" is not satisfied yet - compare which higher rule captures those guests first.`,
        target: primary
          ? {
              ruleId: primary.neededRule.id,
              blockerRuleId: primary.blockerRule.id,
              guestId: primary.guest.id,
              laneId: primary.targetLane,
            }
          : null,
      };
    }
    if (primary) {
      return {
        text: `Compare Rule ${primary.blockerRule.code} (${primary.blockerRule.label}) and Rule ${primary.neededRule.code} (${primary.neededRule.label}) on ${primary.guest.name}: whichever sits higher wins first.`,
        target: {
          ruleId: primary.neededRule.id,
          blockerRuleId: primary.blockerRule.id,
          guestId: primary.guest.id,
          laneId: primary.targetLane,
        },
      };
    }
    return {
      text: 'Every rule is evaluated top-down and stops on the first match - promote narrow exceptions above broad catch-alls.',
      target: null,
    };
  }

  if (hintIndex === 2) {
    if (primary) {
      return {
        text: `Move Rule ${primary.neededRule.code} (${primary.neededRule.label}) above Rule ${primary.blockerRule.code} (${primary.blockerRule.label}) so ${primary.guest.name} routes to ${primary.targetLane}.${!state.tested ? ' Then press Test Gate.' : ''}`,
        target: {
          ruleId: primary.neededRule.id,
          blockerRuleId: primary.blockerRule.id,
          guestId: primary.guest.id,
          laneId: primary.targetLane,
        },
      };
    }
    if (!state.tested) {
      return {
        text: 'Press Test Gate to run the top-down cascade on your updated rule order and inspect any remaining mismatches.',
        target: null,
      };
    }
    if (curEval.allLanesBalanced && failedConstraint) {
      return {
        text: `All lane counts match, but "${failedConstraint.label}" failed - swap the rules routing those guests without breaking lane capacities.`,
        target: null,
      };
    }
    return {
      text: 'Compare the higher rule stealing guests from an under-filled lane and move the target rule above it.',
      target: null,
    };
  }

  return null;
}

function getHint(state, hintIndex = 0) {
  const config = getCachedPack(state);
  const analysis = analyzeHint(config, state, hintIndex);
  return analysis ? analysis.text : null;
}

function getHintTarget(state, hintIndex = 0) {
  const config = getCachedPack(state);
  const analysis = analyzeHint(config, state, hintIndex);
  return analysis ? analysis.target : null;
}

/**
 * Performs exhaustive n! permutation search and structural/non-triviality validation.
 */
function validatePack(pack) {
  const errors = [];

  if (!isPlainObject(pack)) {
    return { valid: false, unique: false, par: null, nonTrivialDecoys: false, errors: ['Pack must be a plain object'] };
  }

  if (typeof pack.id !== 'string' || !DAILY_ID_PATTERN.test(pack.id)) {
    errors.push(`pack.id must match ${DAILY_ID_PATTERN.toString()}`);
  }

  const rawPar = typeof pack.par === 'number' && Number.isFinite(pack.par) && pack.par > 0 ? pack.par : null;
  if (rawPar === null) {
    errors.push('Missing positive finite pack.par');
  }

  if (!Array.isArray(pack.lanes) || pack.lanes.length < 2) {
    errors.push('pack.lanes must have at least 2 lanes');
  }
  if (!Array.isArray(pack.guests) || pack.guests.length < 3) {
    errors.push('pack.guests must have at least 3 guests');
  }
  if (!Array.isArray(pack.rules) || pack.rules.length < MIN_PACK_RULES || pack.rules.length > MAX_PACK_RULES) {
    errors.push(`pack.rules must contain ${MIN_PACK_RULES}..${MAX_PACK_RULES} rules`);
  }

  if (errors.length > 0) {
    return { valid: false, unique: false, par: rawPar, nonTrivialDecoys: false, errors };
  }

  let normalized;
  try {
    normalized = normalizePackConfig({ ...pack, par: rawPar ?? 1 });
  } catch (error) {
    errors.push(error.message);
    return { valid: false, unique: false, par: rawPar, nonTrivialDecoys: false, errors };
  }

  const { config } = normalized;

  const totalCapacity = config.lanes.reduce((acc, lane) => acc + lane.capacity, 0);
  if (totalCapacity !== config.guests.length) {
    errors.push(`Lane capacities sum to ${totalCapacity}, expected ${config.guests.length} to match guest count`);
  }
  if (config.lanes.some((l) => !Number.isInteger(l.capacity) || l.capacity <= 0)) {
    errors.push('Every lane capacity must be a positive integer');
  }

  const guestIds = new Set(config.guests.map((g) => g.id));
  const laneIds = new Set(config.lanes.map((l) => l.id));
  for (const constraint of config.constraints) {
    if (constraint.type === 'together' || constraint.type === 'apart') {
      if (!Array.isArray(constraint.guestIds) || constraint.guestIds.length !== 2 || !constraint.guestIds.every((id) => guestIds.has(id))) {
        errors.push(`Constraint "${constraint.id}" must reference 2 valid guestIds`);
      }
    } else if (constraint.type === 'lane' || constraint.type === 'not-lane') {
      if (!guestIds.has(constraint.guestId) || !laneIds.has(constraint.laneId)) {
        errors.push(`Constraint "${constraint.id}" must reference valid guestId and laneId`);
      }
    } else {
      errors.push(`Unsupported constraint type "${constraint.type}"`);
    }
  }

  for (const rule of config.rules) {
    if (Object.keys(rule.match).length === 0) {
      errors.push(`Rule "${rule.id}" must match at least one guest trait`);
    }
  }

  const ruleIds = config.rules.map((r) => r.id);
  const allPerms = generatePermutations(ruleIds);
  const validPerms = [];

  for (const perm of allPerms) {
    const res = evaluateGate(config, perm);
    if (res.allValid) {
      validPerms.push(perm);
    }
  }

  const unique = validPerms.length === 1;
  if (validPerms.length === 0) {
    errors.push('No rule permutation satisfies all lane capacities and constraints');
  } else if (validPerms.length > 1) {
    errors.push(`Non-unique pack: ${validPerms.length} valid rule orderings found`);
  }

  // Verify every rule card is non-dead (changes guest-to-lane outcome in at least one permutation when removed)
  const deadRules = [];
  for (const ruleId of ruleIds) {
    const reducedConfig = {
      ...config,
      rules: config.rules.filter((r) => r.id !== ruleId),
    };
    let changesOutcome = false;
    for (const perm of allPerms) {
      const fullEval = evaluateGate(config, perm);
      const reducedEval = evaluateGate(reducedConfig, perm.filter((id) => id !== ruleId));
      const differs = config.guests.some(
        (g) => fullEval.assignmentsByGuestId[g.id] !== reducedEval.assignmentsByGuestId[g.id],
      );
      if (differs) {
        changesOutcome = true;
        break;
      }
    }
    if (!changesOutcome) {
      deadRules.push(ruleId);
    }
  }
  if (deadRules.length > 0) {
    errors.push(`Redundant/dead rule card(s) have no effect in any ordering: ${deadRules.join(', ')}`);
  }

  // Verify non-trivial initial decoy, per-constraint necessity, non-rotation macro check, and exact par match
  let computedPar = rawPar;
  let nonTrivialDecoys = false;

  if (validPerms.length === 1) {
    const solutionOrder = validPerms[0];
    const initialEval = evaluateGate(config, config.initialOrder);
    const minSwaps = computeMinPairwiseSwaps(config.initialOrder, solutionOrder);
    const isMini = config.id.endsWith('-mini') || config.rules.length <= 3;
    const requiredMinSwaps = isMini ? 1 : 2;
    const lcsLen = longestCommonSubsequenceLength(config.initialOrder, solutionOrder);

    let redundantConstraintFound = false;
    if (!isMini && config.constraints.length >= 1) {
      for (let i = 0; i < config.constraints.length; i += 1) {
        const withoutOneConfig = {
          ...config,
          constraints: config.constraints.filter((_, idx) => idx !== i),
        };
        const validWithoutOne = allPerms.filter((perm) => evaluateGate(withoutOneConfig, perm).allValid);
        if (validWithoutOne.length < 2) {
          errors.push(
            `Constraint "${config.constraints[i].id}" is redundant (removing it alone leaves ${validWithoutOne.length} valid ordering)`,
          );
          redundantConstraintFound = true;
        }
      }
    }

    const singleMoveMacro = !isMini && lcsLen >= config.rules.length - 1;
    if (singleMoveMacro) {
      errors.push('Initial starting order can be solved by moving a single rule (rotation/slide macro)');
    }

    if (initialEval.allValid) {
      errors.push('Initial starting order already solves the puzzle');
    } else if (minSwaps < requiredMinSwaps) {
      errors.push(`Initial starting order requires ${minSwaps} swap(s), minimum ${requiredMinSwaps} required`);
    } else if (deadRules.length === 0 && !redundantConstraintFound && !singleMoveMacro) {
      nonTrivialDecoys = true;
    }

    computedPar = minSwaps > 0 ? minSwaps : null;
    if (rawPar !== null && computedPar !== null && rawPar !== computedPar) {
      errors.push(`pack.par (${rawPar}) must equal optimal minimum swaps (${computedPar})`);
    }
  }

  return {
    valid: errors.length === 0,
    unique,
    par: computedPar,
    nonTrivialDecoys,
    errors,
  };
}

/**
 * Computes the optimal sequence of SWAP actions followed by TEST_GATE
 * reaching solved === true at score === pack.par.
 */


export const engine = Object.freeze({
  init,
  applyAction,
  mergeUndoState,
  getView,
  getResult,
  validatePack,
  getHint,
  getHintTarget,
  getProgress,
  
});
