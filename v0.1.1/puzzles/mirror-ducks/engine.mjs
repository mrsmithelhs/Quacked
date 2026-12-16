import { DAILY_ID_PATTERN } from '../../core/engine-contract.mjs';

const DIRS = Object.freeze(['up', 'down', 'left', 'right']);

const DIR_DELTAS = Object.freeze({
  up: Object.freeze({ dr: -1, dc: 0, label: 'Up', arrow: '↑', btnId: 'md-dpad-up' }),
  down: Object.freeze({ dr: 1, dc: 0, label: 'Down', arrow: '↓', btnId: 'md-dpad-down' }),
  left: Object.freeze({ dr: 0, dc: -1, label: 'Left', arrow: '←', btnId: 'md-dpad-left' }),
  right: Object.freeze({ dr: 0, dc: 1, label: 'Right', arrow: '→', btnId: 'md-dpad-right' }),
});

const PACK_CACHE = new Map();

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hashString(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `md-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function posKey(r, c) {
  return `${r},${c}`;
}

function normalizePoint(raw, label, rows, cols) {
  let r;
  let c;
  if (Array.isArray(raw) && raw.length === 2) {
    r = raw[0];
    c = raw[1];
  } else if (isPlainObject(raw)) {
    r = raw.r;
    c = raw.c;
  } else {
    throw new TypeError(`${label} must be { r, c } or [r, c]`);
  }
  if (!Number.isInteger(r) || r < 1 || r > rows || !Number.isInteger(c) || c < 1 || c > cols) {
    throw new RangeError(`${label} (${String(r)},${String(c)}) is outside ${rows}x${cols} pond`);
  }
  return Object.freeze({ r, c });
}

function samePoint(a, b) {
  const ar = Array.isArray(a) ? a[0] : a?.r;
  const ac = Array.isArray(a) ? a[1] : a?.c;
  const br = Array.isArray(b) ? b[0] : b?.r;
  const bc = Array.isArray(b) ? b[1] : b?.c;
  return ar === br && ac === bc;
}

function normalizePond(rawPond, pondName) {
  if (!isPlainObject(rawPond)) {
    throw new TypeError(`${pondName} must be a plain object`);
  }
  const rows = Number(rawPond.rows);
  const cols = Number(rawPond.cols);
  if (!Number.isInteger(rows) || rows < 2 || rows > 8 || !Number.isInteger(cols) || cols < 2 || cols > 8) {
    throw new RangeError(`${pondName} dimensions must be between 2x2 and 8x8`);
  }
  const start = normalizePoint(rawPond.start, `${pondName}.start`, rows, cols);
  const star = normalizePoint(rawPond.star, `${pondName}.star`, rows, cols);
  if (!Array.isArray(rawPond.walls)) {
    throw new TypeError(`${pondName}.walls must be an array`);
  }

  const wallKeys = new Set();
  const walls = [];
  for (let i = 0; i < rawPond.walls.length; i += 1) {
    const pt = normalizePoint(rawPond.walls[i], `${pondName}.walls[${i}]`, rows, cols);
    const k = posKey(pt.r, pt.c);
    if (k === posKey(start.r, start.c)) {
      throw new Error(`${pondName}.start (${pt.r},${pt.c}) cannot sit on a wall`);
    }
    if (k === posKey(star.r, star.c)) {
      throw new Error(`${pondName}.star (${pt.r},${pt.c}) cannot sit on a wall`);
    }
    if (!wallKeys.has(k)) {
      wallKeys.add(k);
      walls.push(pt);
    }
  }
  walls.sort((a, b) => (a.r - b.r) || (a.c - b.c));

  return {
    pond: Object.freeze({
      rows,
      cols,
      start,
      star,
      walls: Object.freeze(walls),
    }),
    wallKeys,
  };
}

function normalizePackConfig(pack) {
  if (!isPlainObject(pack)) {
    throw new TypeError('Mirror Ducks pack must be a plain object');
  }
  if (typeof pack.id !== 'string' || !DAILY_ID_PATTERN.test(pack.id)) {
    throw new TypeError(`pack.id must match ${DAILY_ID_PATTERN.toString()}`);
  }
  if (typeof pack.par !== 'number' || !Number.isInteger(pack.par) || pack.par <= 0) {
    throw new TypeError('pack.par must be a positive integer');
  }

  const normA = normalizePond(pack.pondA, 'pondA');
  const normB = normalizePond(pack.pondB, 'pondB');

  const structuralGeometry = {
    id: pack.id,
    pondA: normA.pond,
    pondB: normB.pond,
  };

  const config = Object.freeze({
    id: pack.id,
    label: String(pack.label ?? pack.id),
    date: pack.date ?? null,
    par: pack.par,
    pondA: normA.pond,
    pondB: normB,
    wallKeysA: normA.wallKeys,
    wallKeysB: normB.wallKeys,
    takeaway: String(pack.takeaway ?? ''),
    apConnection: String(pack.apConnection ?? ''),
  });

  const packHash = hashString(JSON.stringify(structuralGeometry));
  return { packHash, config };
}

function resolveConfig(packOrConfig) {
  if (
    isPlainObject(packOrConfig) &&
    packOrConfig.wallKeysA instanceof Set &&
    packOrConfig.wallKeysB instanceof Set &&
    Object.isFrozen(packOrConfig)
  ) {
    return packOrConfig;
  }
  return normalizePackConfig(packOrConfig).config;
}

function getCachedPack(state) {
  const cached = PACK_CACHE.get(state?.packHash);
  if (!cached) {
    throw new Error('Mirror Ducks state references an uninitialized pack');
  }
  return cached;
}

function stepPond(pond, wallKeys, r, c, dr, dc) {
  const nr = r + dr;
  const nc = c + dc;
  if (nr < 1 || nr > pond.rows || nc < 1 || nc > pond.cols || wallKeys.has(posKey(nr, nc))) {
    return { r, c, stalled: true };
  }
  return { r: nr, c: nc, stalled: false };
}

function statePairKey(rA, cA, rB, cB) {
  return `${rA},${cA}|${rB},${cB}`;
}

/**
 * Paired-state shortest-path BFS over (rA, cA, rB, cB) avoiding walls.
 * Computes exact minimum move count `par`, an optimal action sequence,
 * total distinct optimal sequences (`optimalCount`), `minRequiredStalls`
 * across optimal paths, and whether any zero-stall route or identical
 * unobstructed displacement exists (`zeroStallPossible`).
 */
function findOptimalPlan(packOrConfig, fromPosA = null, fromPosB = null) {
  const config = resolveConfig(packOrConfig);
  const startA = fromPosA
    ? normalizePoint(fromPosA, 'fromPosA', config.pondA.rows, config.pondA.cols)
    : config.pondA.start;
  const startB = fromPosB
    ? normalizePoint(fromPosB, 'fromPosB', config.pondB.pond.rows, config.pondB.pond.cols)
    : config.pondB.pond.start;

  const pondA = config.pondA;
  const pondB = config.pondB.pond;
  const wallsA = config.wallKeysA;
  const wallsB = config.wallKeysB;

  if (wallsA.has(posKey(startA.r, startA.c)) || wallsB.has(posKey(startB.r, startB.c))) {
    return {
      reachable: false,
      par: null,
      optimalActions: [],
      optimalCount: 0,
      minRequiredStalls: 0,
      zeroStallPossible: false,
    };
  }

  const sameDelta =
    pondA.star.r - startA.r === pondB.star.r - startB.r &&
    pondA.star.c - startA.c === pondB.star.c - startB.c;

  if (samePoint(startA, pondA.star) && samePoint(startB, pondB.star)) {
    return {
      reachable: true,
      par: 0,
      optimalActions: [],
      optimalCount: 1,
      minRequiredStalls: 0,
      zeroStallPossible: true,
    };
  }

  const startKey = statePairKey(startA.r, startA.c, startB.r, startB.c);
  const goalKey = statePairKey(pondA.star.r, pondA.star.c, pondB.star.r, pondB.star.c);

  const dist = new Map([[startKey, 0]]);
  const minStalls = new Map([[startKey, 0]]);
  const pathCount = new Map([[startKey, 1]]);
  const parent = new Map();
  const queue = [{ rA: startA.r, cA: startA.c, rB: startB.r, cB: startB.c, key: startKey }];

  // Also check zero-stall reachability separately
  const zeroVisited = new Set([startKey]);
  const zeroQueue = [{ rA: startA.r, cA: startA.c, rB: startB.r, cB: startB.c }];
  let zeroHead = 0;
  let zeroStallReachable = false;
  while (zeroHead < zeroQueue.length) {
    const cur = zeroQueue[zeroHead++];
    for (const dir of DIRS) {
      const { dr, dc } = DIR_DELTAS[dir];
      const nextA = stepPond(pondA, wallsA, cur.rA, cur.cA, dr, dc);
      const nextB = stepPond(pondB, wallsB, cur.rB, cur.cB, dr, dc);
      if (nextA.stalled || nextB.stalled) continue;
      const nk = statePairKey(nextA.r, nextA.c, nextB.r, nextB.c);
      if (nk === goalKey) {
        zeroStallReachable = true;
        break;
      }
      if (!zeroVisited.has(nk)) {
        zeroVisited.add(nk);
        zeroQueue.push({ rA: nextA.r, cA: nextA.c, rB: nextB.r, cB: nextB.c });
      }
    }
    if (zeroStallReachable) break;
  }

  let head = 0;
  let goalDist = Infinity;

  while (head < queue.length) {
    const cur = queue[head++];
    const curDist = dist.get(cur.key);
    if (curDist >= goalDist) continue;

    const curStalls = minStalls.get(cur.key);
    const curCount = pathCount.get(cur.key);

    for (const dir of DIRS) {
      const { dr, dc } = DIR_DELTAS[dir];
      const nextA = stepPond(pondA, wallsA, cur.rA, cur.cA, dr, dc);
      const nextB = stepPond(pondB, wallsB, cur.rB, cur.cB, dr, dc);
      if (nextA.stalled && nextB.stalled) continue;

      const nk = statePairKey(nextA.r, nextA.c, nextB.r, nextB.c);
      const nd = curDist + 1;
      const stepStall = nextA.stalled !== nextB.stalled ? 1 : 0;
      const nextStalls = curStalls + stepStall;

      if (!dist.has(nk)) {
        dist.set(nk, nd);
        minStalls.set(nk, nextStalls);
        pathCount.set(nk, curCount);
        parent.set(nk, { prevKey: cur.key, dir });
        if (nk === goalKey) {
          goalDist = nd;
        } else {
          queue.push({ rA: nextA.r, cA: nextA.c, rB: nextB.r, cB: nextB.c, key: nk });
        }
      } else if (dist.get(nk) === nd) {
        pathCount.set(nk, pathCount.get(nk) + curCount);
        if (nextStalls < minStalls.get(nk)) {
          minStalls.set(nk, nextStalls);
          parent.set(nk, { prevKey: cur.key, dir });
        }
      }
    }
  }

  if (!dist.has(goalKey)) {
    return {
      reachable: false,
      par: null,
      optimalActions: [],
      optimalCount: 0,
      minRequiredStalls: 0,
      zeroStallPossible: sameDelta || zeroStallReachable,
    };
  }

  const optimalActions = [];
  let cursor = goalKey;
  while (cursor !== startKey) {
    const edge = parent.get(cursor);
    optimalActions.push({ type: 'MOVE', dir: edge.dir });
    cursor = edge.prevKey;
  }
  optimalActions.reverse();

  return {
    reachable: true,
    par: dist.get(goalKey),
    optimalActions,
    optimalCount: pathCount.get(goalKey) ?? 1,
    minRequiredStalls: minStalls.get(goalKey) ?? 0,
    zeroStallPossible: sameDelta || zeroStallReachable,
  };
}

function validatePack(pack) {
  const errors = [];
  let config;
  try {
    ({ config } = normalizePackConfig(pack));
  } catch (error) {
    return {
      valid: false,
      unique: false,
      par: null,
      solutionMode: 'unique-optimum',
      optimalCount: 0,
      minRequiredStalls: 0,
      zeroStallPossible: false,
      nonTrivialDecoys: false,
      optimalActions: [],
      errors: [error.message],
    };
  }

  const pondA = config.pondA;
  const pondB = config.pondB.pond;
  const alreadySolved =
    samePoint(pondA.start, pondA.star) && samePoint(pondB.start, pondB.star);
  if (alreadySolved) {
    errors.push('Both ducks already start on their stars');
  }

  const plan = findOptimalPlan(config);
  if (!plan.reachable) {
    errors.push('Goal pair is unreachable from starting positions');
  } else if (plan.par !== config.par) {
    errors.push(`pack.par (${config.par}) does not match shortest-path par (${plan.par})`);
  }

  if (plan.zeroStallPossible) {
    errors.push('Goal pair can be reached without stalling a duck against a wall');
  }

  const isMini = config.id === 'day-00-mini' || (pondA.rows <= 3 && pondA.cols <= 3);
  const requiredStalls = isMini ? 1 : 2;
  if (plan.reachable && plan.minRequiredStalls < requiredStalls) {
    errors.push(
      `Pack requires only ${plan.minRequiredStalls} wall stall(s), expected >= ${requiredStalls}`,
    );
  }

  const nonTrivialDecoys =
    !alreadySolved &&
    plan.reachable &&
    !plan.zeroStallPossible &&
    plan.minRequiredStalls >= requiredStalls;

  return {
    valid: errors.length === 0,
    unique: plan.optimalCount === 1,
    par: plan.par,
    solutionMode: 'unique-optimum',
    optimalCount: plan.optimalCount,
    minRequiredStalls: plan.minRequiredStalls,
    zeroStallPossible: plan.zeroStallPossible,
    nonTrivialDecoys,
    optimalActions: plan.optimalActions,
    errors,
  };
}



function init(pack, savedState = null) {
  const { packHash, config } = normalizePackConfig(pack);
  PACK_CACHE.set(packHash, config);

  const pondA = config.pondA;
  const pondB = config.pondB.pond;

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

    const ptA = normalizePoint(savedState.posA, 'savedState.posA', pondA.rows, pondA.cols);
    const ptB = normalizePoint(savedState.posB, 'savedState.posB', pondB.rows, pondB.cols);
    if (config.wallKeysA.has(posKey(ptA.r, ptA.c))) {
      throw new Error('Snapshot posA sits on a wall');
    }
    if (config.wallKeysB.has(posKey(ptB.r, ptB.c))) {
      throw new Error('Snapshot posB sits on a wall');
    }

    const moves = savedState.moves === undefined ? 0 : savedState.moves;
    if (!Number.isInteger(moves) || moves < 0) {
      throw new Error('Snapshot moves must be a nonnegative integer');
    }
    const desyncCount = savedState.desyncCount === undefined ? 0 : savedState.desyncCount;
    if (!Number.isInteger(desyncCount) || desyncCount < 0 || desyncCount > moves) {
      throw new Error('Snapshot desyncCount is invalid');
    }
    const lastDir = savedState.lastDir ?? null;
    if (lastDir !== null && !DIRS.includes(lastDir)) {
      throw new Error('Snapshot lastDir is invalid');
    }

    return {
      v: 1,
      packId: config.id,
      packHash,
      posA: [ptA.r, ptA.c],
      posB: [ptB.r, ptB.c],
      moves,
      desyncCount,
      stalledA: Boolean(savedState.stalledA),
      stalledB: Boolean(savedState.stalledB),
      lastDir,
    };
  }

  return {
    v: 1,
    packId: config.id,
    packHash,
    posA: [pondA.start.r, pondA.start.c],
    posB: [pondB.start.r, pondB.start.c],
    moves: 0,
    desyncCount: 0,
    stalledA: false,
    stalledB: false,
    lastDir: null,
  };
}

function isSolvedState(config, state) {
  return (
    samePoint(state.posA, config.pondA.star) &&
    samePoint(state.posB, config.pondB.pond.star)
  );
}

function applyAction(state, action) {
  if (!isPlainObject(state) || !isPlainObject(action)) {
    return { state, accepted: false, effects: ['invalid-action'], telemetryEvent: null };
  }

  const config = getCachedPack(state);
  if (isSolvedState(config, state)) {
    return { state, accepted: false, effects: ['already-solved'], telemetryEvent: null };
  }

  if (action.type !== 'MOVE') {
    return { state, accepted: false, effects: ['unknown-action'], telemetryEvent: null };
  }

  const dir = typeof action.dir === 'string' ? action.dir : '';
  const dirMeta = DIR_DELTAS[dir];
  if (!dirMeta) {
    return { state, accepted: false, effects: ['invalid-direction'], telemetryEvent: null };
  }

  const pondA = config.pondA;
  const pondB = config.pondB.pond;
  const nextA = stepPond(pondA, config.wallKeysA, state.posA[0], state.posA[1], dirMeta.dr, dirMeta.dc);
  const nextB = stepPond(pondB, config.wallKeysB, state.posB[0], state.posB[1], dirMeta.dr, dirMeta.dc);

  if (nextA.stalled && nextB.stalled) {
    return {
      state,
      accepted: false,
      reason: 'Both ducks are blocked that way.',
      effects: ['both-blocked'],
      telemetryEvent: null,
    };
  }

  const desync = nextA.stalled !== nextB.stalled;
  const nextMoves = state.moves + 1;
  const nextDesync = state.desyncCount + (desync ? 1 : 0);
  const solved =
    nextA.r === pondA.star.r &&
    nextA.c === pondA.star.c &&
    nextB.r === pondB.star.r &&
    nextB.c === pondB.star.c;

  const nextState = {
    v: 1,
    packId: config.id,
    packHash: state.packHash,
    posA: [nextA.r, nextA.c],
    posB: [nextB.r, nextB.c],
    moves: nextMoves,
    desyncCount: nextDesync,
    stalledA: nextA.stalled,
    stalledB: nextB.stalled,
    lastDir: dir,
  };

  const effects = ['move'];
  if (nextA.stalled) effects.push('stall-a');
  if (nextB.stalled) effects.push('stall-b');
  if (solved) effects.push('solved');

  return {
    state: nextState,
    accepted: true,
    undoable: true,
    effects,
    telemetryEvent: {
      event: 'action',
      detail: {
        type: 'MOVE',
        dir,
        moves: nextMoves,
        desyncCount: nextDesync,
        stalledA: nextA.stalled,
        stalledB: nextB.stalled,
        solved,
      },
    },
  };
}

function buildStatusMessage(state, solved) {
  if (solved) {
    return 'Both ducks landed on their golden stars together!';
  }
  if (!state.lastDir) {
    return 'Pick a direction to paddle both ducks together.';
  }
  const dirWord = DIR_DELTAS[state.lastDir]?.label ?? state.lastDir;
  if (state.stalledA && !state.stalledB) {
    return `Gold bumped a wall & waited · Teal paddled ${dirWord}`;
  }
  if (state.stalledB && !state.stalledA) {
    return `Teal bumped a wall & waited · Gold paddled ${dirWord}`;
  }
  return `Both ducks paddled ${dirWord}`;
}

function getView(state) {
  const config = getCachedPack(state);
  const pondA = config.pondA;
  const pondB = config.pondB.pond;
  const onStarA = samePoint(state.posA, pondA.star);
  const onStarB = samePoint(state.posB, pondB.star);
  const solved = onStarA && onStarB;

  return {
    packId: config.id,
    label: config.label,
    date: config.date,
    par: config.par,
    moves: state.moves,
    desyncCount: state.desyncCount,
    stalledA: Boolean(state.stalledA),
    stalledB: Boolean(state.stalledB),
    lastDir: state.lastDir ?? null,
    canUndo: state.moves > 0 && !solved,
    solved,
    complete: solved,
    statusMessage: buildStatusMessage(state, solved),
    pondA: {
      rows: pondA.rows,
      cols: pondA.cols,
      pos: [state.posA[0], state.posA[1]],
      star: [pondA.star.r, pondA.star.c],
      walls: pondA.walls.map((w) => [w.r, w.c]),
      onStar: onStarA,
    },
    pondB: {
      rows: pondB.rows,
      cols: pondB.cols,
      pos: [state.posB[0], state.posB[1]],
      star: [pondB.star.r, pondB.star.c],
      walls: pondB.walls.map((w) => [w.r, w.c]),
      onStar: onStarB,
    },
  };
}

function getResult(state) {
  const config = getCachedPack(state);
  const solved = isSolvedState(config, state);
  const badge = solved ? (state.moves <= config.par ? '⭐' : '🟡') : '⬜';

  return {
    complete: solved,
    solved,
    score: state.moves,
    par: config.par,
    metricLabel: 'moves',
    shareStrip: `🦆🦆 Mirror Ducks · ${config.label} · moves ${state.moves}/${config.par} · stalls ${state.desyncCount} ${badge}`,
    takeaway: config.takeaway,
    apConnection: config.apConnection,
  };
}

function getProgress(state) {
  const config = getCachedPack(state);
  const solved = isSolvedState(config, state);
  return {
    value: solved ? 1 : 0,
    max: 1,
    moves: state.moves,
    par: config.par,
    desyncCount: state.desyncCount,
    solved,
  };
}

/**
 * Solution-blind live hint computed exclusively from the current (posA, posB)
 * via shortest-path BFS (never inspects any hidden or pre-authored solution).
 */
function getHint(state, hintIndex = 0) {
  if (!Number.isInteger(hintIndex) || hintIndex < 0) return null;
  const config = getCachedPack(state);
  if (isSolvedState(config, state)) return null;

  const plan = findOptimalPlan(config, state.posA, state.posB);
  if (!plan.reachable || plan.optimalActions.length === 0) return null;

  const nextDir = plan.optimalActions[0].dir;
  const meta = DIR_DELTAS[nextDir];
  const pondA = config.pondA;
  const pondB = config.pondB.pond;
  const stepA = stepPond(pondA, config.wallKeysA, state.posA[0], state.posA[1], meta.dr, meta.dc);
  const stepB = stepPond(pondB, config.wallKeysB, state.posB[0], state.posB[1], meta.dr, meta.dc);

  let text;
  if (stepA.stalled && !stepB.stalled) {
    text = `Paddle ${meta.label} so Gold Duck holds against the edge/wall while Teal Duck steps closer.`;
  } else if (stepB.stalled && !stepA.stalled) {
    text = `Paddle ${meta.label} so Teal Duck holds against the edge/wall while Gold Duck steps closer.`;
  } else {
    text = `Paddle ${meta.label} to glide both ducks together toward their golden stars.`;
  }

  if (hintIndex % 3 >= 1) {
    text = `${text} (${plan.par} move${plan.par === 1 ? '' : 's'} needed from here.)`;
  }

  return {
    text,
    target: {
      targetIds: [meta.btnId],
      dir: nextDir,
      badge: `${meta.arrow} HINT`,
    },
  };
}

function getHintTarget(state, hintIndex = 0) {
  const hint = getHint(state, hintIndex);
  return hint ? hint.target : null;
}

export const engine = Object.freeze({
  init,
  applyAction,
  getView,
  getResult,
  validatePack,
  
  getHint,
  getHintTarget,
  getProgress,
});


