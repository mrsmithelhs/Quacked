import { DAILY_ID_PATTERN } from '../../core/engine-contract.mjs';

const DIRS = Object.freeze(['U', 'D', 'L', 'R']);

const DIR_DELTAS = Object.freeze({
  U: Object.freeze({ dr: -1, dc: 0, label: 'Up', arrow: '↑', btnId: 'lp-dpad-U' }),
  D: Object.freeze({ dr: 1, dc: 0, label: 'Down', arrow: '↓', btnId: 'lp-dpad-D' }),
  L: Object.freeze({ dr: 0, dc: -1, label: 'Left', arrow: '←', btnId: 'lp-dpad-L' }),
  R: Object.freeze({ dr: 0, dc: 1, label: 'Right', arrow: '→', btnId: 'lp-dpad-R' }),
});

const MIRROR_KINDS = Object.freeze(['\\', '/']);
const MAX_BFS_STATES = 60_000;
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
  return `lp-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function posKey(r, c) {
  return `${r},${c}`;
}

function samePoint(a, b) {
  const ar = Array.isArray(a) ? a[0] : a?.r;
  const ac = Array.isArray(a) ? a[1] : a?.c;
  const br = Array.isArray(b) ? b[0] : b?.r;
  const bc = Array.isArray(b) ? b[1] : b?.c;
  return ar === br && ac === bc;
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
    throw new RangeError(`${label} (${String(r)},${String(c)}) is outside ${rows}x${cols} chamber`);
  }
  return Object.freeze({ r, c });
}

function reflectDir(kind, dr, dc) {
  if (kind === '\\') {
    return { dr: dc, dc: dr };
  }
  return { dr: -dc, dc: -dr };
}

function normalizePackConfig(pack) {
  if (!isPlainObject(pack)) {
    throw new TypeError('Laser Push pack must be a plain object');
  }
  if (typeof pack.id !== 'string' || !DAILY_ID_PATTERN.test(pack.id)) {
    throw new TypeError(`pack.id must match ${DAILY_ID_PATTERN.toString()}`);
  }
  if (typeof pack.par !== 'number' || !Number.isInteger(pack.par) || pack.par <= 0) {
    throw new TypeError('pack.par must be a positive integer');
  }

  const rows = Number(pack.rows);
  const cols = Number(pack.cols);
  if (!Number.isInteger(rows) || rows < 3 || rows > 8 || !Number.isInteger(cols) || cols < 3 || cols > 8) {
    throw new RangeError('Chamber dimensions must be between 3x3 and 8x8');
  }

  const droneStart = normalizePoint(pack.droneStart, 'pack.droneStart', rows, cols);
  const exit = normalizePoint(pack.exit, 'pack.exit', rows, cols);
  if (samePoint(droneStart, exit)) {
    throw new Error('pack.droneStart cannot be on pack.exit');
  }

  if (!Array.isArray(pack.walls)) throw new TypeError('pack.walls must be an array');
  if (!Array.isArray(pack.emitters) || pack.emitters.length < 1) {
    throw new TypeError('pack.emitters must be a non-empty array');
  }
  if (!Array.isArray(pack.receivers)) throw new TypeError('pack.receivers must be an array');
  if (!Array.isArray(pack.gates)) throw new TypeError('pack.gates must be an array');
  if (!Array.isArray(pack.mirrors) || pack.mirrors.length < 1) {
    throw new TypeError('pack.mirrors must be a non-empty array');
  }

  const staticOccupied = new Set();
  const wallKeys = new Set();
  const walls = [];
  for (let i = 0; i < pack.walls.length; i += 1) {
    const pt = normalizePoint(pack.walls[i], `pack.walls[${i}]`, rows, cols);
    const k = posKey(pt.r, pt.c);
    if (k === posKey(droneStart.r, droneStart.c) || k === posKey(exit.r, exit.c)) {
      throw new Error(`Wall (${pt.r},${pt.c}) overlaps droneStart or exit`);
    }
    if (!wallKeys.has(k)) {
      wallKeys.add(k);
      staticOccupied.add(k);
      walls.push(pt);
    }
  }
  walls.sort((a, b) => (a.r - b.r) || (a.c - b.c));

  const emitterKeys = new Set();
  const emitterIds = new Set();
  const emitters = [];
  for (let i = 0; i < pack.emitters.length; i += 1) {
    const raw = pack.emitters[i];
    if (!isPlainObject(raw)) throw new TypeError(`pack.emitters[${i}] must be a plain object`);
    const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `e${i + 1}`;
    if (emitterIds.has(id)) throw new Error(`Duplicate emitter id "${id}"`);
    emitterIds.add(id);
    if (!DIRS.includes(raw.dir)) throw new TypeError(`pack.emitters[${i}].dir must be U/D/L/R`);
    const pt = normalizePoint(raw, `pack.emitters[${i}]`, rows, cols);
    const k = posKey(pt.r, pt.c);
    if (staticOccupied.has(k) || k === posKey(droneStart.r, droneStart.c) || k === posKey(exit.r, exit.c)) {
      throw new Error(`Emitter "${id}" (${pt.r},${pt.c}) overlaps another fixture`);
    }
    staticOccupied.add(k);
    emitterKeys.add(k);
    emitters.push(Object.freeze({ id, r: pt.r, c: pt.c, dir: raw.dir }));
  }

  const receiverByKey = new Map();
  const receiverIds = new Set();
  const receivers = [];
  for (let i = 0; i < pack.receivers.length; i += 1) {
    const raw = pack.receivers[i];
    if (!isPlainObject(raw)) throw new TypeError(`pack.receivers[${i}] must be a plain object`);
    const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `p${i + 1}`;
    if (receiverIds.has(id)) throw new Error(`Duplicate receiver id "${id}"`);
    receiverIds.add(id);
    const pt = normalizePoint(raw, `pack.receivers[${i}]`, rows, cols);
    const k = posKey(pt.r, pt.c);
    if (staticOccupied.has(k) || k === posKey(droneStart.r, droneStart.c) || k === posKey(exit.r, exit.c)) {
      throw new Error(`Receiver "${id}" (${pt.r},${pt.c}) overlaps another fixture`);
    }
    const channel = Number.isInteger(raw.channel) && raw.channel > 0 ? raw.channel : i + 1;
    staticOccupied.add(k);
    const entry = Object.freeze({ id, r: pt.r, c: pt.c, channel });
    receiverByKey.set(k, entry);
    receivers.push(entry);
  }

  const gateByKey = new Map();
  const gateIds = new Set();
  const gates = [];
  for (let i = 0; i < pack.gates.length; i += 1) {
    const raw = pack.gates[i];
    if (!isPlainObject(raw)) throw new TypeError(`pack.gates[${i}] must be a plain object`);
    const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `g${i + 1}`;
    if (gateIds.has(id)) throw new Error(`Duplicate gate id "${id}"`);
    gateIds.add(id);
    const receiverId = typeof raw.receiverId === 'string' ? raw.receiverId.trim() : '';
    if (!receiverIds.has(receiverId)) {
      throw new Error(`Gate "${id}" references unknown receiverId "${receiverId}"`);
    }
    const pt = normalizePoint(raw, `pack.gates[${i}]`, rows, cols);
    const k = posKey(pt.r, pt.c);
    if (staticOccupied.has(k) || k === posKey(droneStart.r, droneStart.c) || k === posKey(exit.r, exit.c)) {
      throw new Error(`Gate "${id}" (${pt.r},${pt.c}) overlaps another fixture`);
    }
    const linked = receivers.find((rec) => rec.id === receiverId);
    const channel = Number.isInteger(raw.channel) && raw.channel > 0 ? raw.channel : linked.channel;
    staticOccupied.add(k);
    const entry = Object.freeze({ id, r: pt.r, c: pt.c, receiverId, channel });
    gateByKey.set(k, entry);
    gates.push(entry);
  }

  const mirrorStartKeys = new Set();
  const mirrorIds = new Set();
  const mirrors = [];
  for (let i = 0; i < pack.mirrors.length; i += 1) {
    const raw = pack.mirrors[i];
    if (!isPlainObject(raw)) throw new TypeError(`pack.mirrors[${i}] must be a plain object`);
    const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `m${i + 1}`;
    if (mirrorIds.has(id)) throw new Error(`Duplicate mirror id "${id}"`);
    mirrorIds.add(id);
    if (!MIRROR_KINDS.includes(raw.kind)) {
      throw new TypeError(`pack.mirrors[${i}].kind must be '\\' or '/'`);
    }
    const pt = normalizePoint(raw, `pack.mirrors[${i}]`, rows, cols);
    const k = posKey(pt.r, pt.c);
    if (
      staticOccupied.has(k) ||
      mirrorStartKeys.has(k) ||
      k === posKey(droneStart.r, droneStart.c) ||
      k === posKey(exit.r, exit.c)
    ) {
      throw new Error(`Mirror "${id}" (${pt.r},${pt.c}) overlaps another entity`);
    }
    mirrorStartKeys.add(k);
    mirrors.push(Object.freeze({ id, r: pt.r, c: pt.c, kind: raw.kind }));
  }

  const nonPushableKeys = new Set([
    ...wallKeys,
    ...emitterKeys,
    ...receiverByKey.keys(),
    ...gateByKey.keys(),
    posKey(exit.r, exit.c),
  ]);

  const structuralGeometry = {
    id: pack.id,
    rows,
    cols,
    droneStart,
    exit,
    walls,
    emitters,
    receivers,
    gates,
    mirrors,
  };

  const config = Object.freeze({
    id: pack.id,
    label: String(pack.label ?? pack.id),
    date: pack.date ?? null,
    par: pack.par,
    rows,
    cols,
    droneStart,
    exit,
    walls: Object.freeze(walls),
    wallKeys,
    emitters: Object.freeze(emitters),
    emitterKeys,
    receivers: Object.freeze(receivers),
    receiverByKey,
    gates: Object.freeze(gates),
    gateByKey,
    mirrors: Object.freeze(mirrors),
    nonPushableKeys,
    takeaway: String(pack.takeaway ?? ''),
    apConnection: String(pack.apConnection ?? ''),
  });

  const packHash = hashString(JSON.stringify(structuralGeometry));
  return { packHash, config };
}

function resolveConfig(packOrConfig) {
  if (
    isPlainObject(packOrConfig) &&
    packOrConfig.wallKeys instanceof Set &&
    packOrConfig.gateByKey instanceof Map &&
    Object.isFrozen(packOrConfig)
  ) {
    return packOrConfig;
  }
  return normalizePackConfig(packOrConfig).config;
}

function getCachedPack(state) {
  const cached = PACK_CACHE.get(state?.packHash);
  if (!cached) {
    throw new Error('Laser Push state references an uninitialized pack');
  }
  return cached;
}

function computeOptics(config, mirrorCoords, { disallowGates = false, collectPaths = false } = {}) {
  const mirrorAt = new Map();
  for (let i = 0; i < config.mirrors.length; i += 1) {
    const coord = mirrorCoords[i];
    mirrorAt.set(posKey(coord[0], coord[1]), {
      idx: i,
      id: config.mirrors[i].id,
      kind: config.mirrors[i].kind,
    });
  }

  let litReceiverIds = new Set();
  let beamCells = new Set();
  let openGateIds = new Set();
  let litMirrorIds = new Set();
  let beamPaths = [];
  let reflectionPoints = [];

  for (let pass = 0; pass <= config.gates.length; pass += 1) {
    openGateIds = new Set();
    if (!disallowGates) {
      for (const gate of config.gates) {
        if (litReceiverIds.has(gate.receiverId)) {
          openGateIds.add(gate.id);
        }
      }
    }

    const nextLit = new Set();
    const nextBeamCells = new Set();
    const nextLitMirrors = new Set();
    const nextPaths = [];
    const nextReflections = [];

    for (const emitter of config.emitters) {
      let { dr, dc } = DIR_DELTAS[emitter.dir];
      let r = emitter.r + dr;
      let c = emitter.c + dc;
      const visitedStates = new Set();
      const points = collectPaths ? [[emitter.r + 0.36 * dr, emitter.c + 0.36 * dc]] : null;

      while (true) {
        if (r < 1 || r > config.rows || c < 1 || c > config.cols) {
          if (points) points.push([r - 0.5 * dr, c - 0.5 * dc]);
          break;
        }
        const k = posKey(r, c);
        if (config.wallKeys.has(k) || config.emitterKeys.has(k)) {
          if (points) points.push([r - 0.5 * dr, c - 0.5 * dc]);
          break;
        }
        const gate = config.gateByKey.get(k);
        if (gate && !openGateIds.has(gate.id)) {
          if (points) points.push([r - 0.5 * dr, c - 0.5 * dc]);
          break;
        }

        const dirKey = `${r},${c},${dr},${dc}`;
        if (visitedStates.has(dirKey)) {
          if (points) points.push([r, c]);
          break;
        }
        visitedStates.add(dirKey);

        nextBeamCells.add(k);

        const receiver = config.receiverByKey.get(k);
        if (receiver) {
          nextLit.add(receiver.id);
        }

        const mirror = mirrorAt.get(k);
        if (mirror) {
          nextLitMirrors.add(mirror.id);
          if (points) {
            points.push([r, c]);
            nextReflections.push([r, c]);
          }
          const reflected = reflectDir(mirror.kind, dr, dc);
          dr = reflected.dr;
          dc = reflected.dc;
          r += dr;
          c += dc;
          continue;
        }

        r += dr;
        c += dc;
      }

      if (points && points.length >= 2) {
        nextPaths.push({
          emitterId: emitter.id,
          points,
        });
      }
    }

    beamCells = nextBeamCells;
    litMirrorIds = nextLitMirrors;
    beamPaths = nextPaths;
    reflectionPoints = nextReflections;

    if (nextLit.size === litReceiverIds.size) {
      let identical = true;
      for (const id of nextLit) {
        if (!litReceiverIds.has(id)) {
          identical = false;
          break;
        }
      }
      if (identical) break;
    }
    litReceiverIds = nextLit;
  }

  return {
    beamCells,
    litReceivers: [...litReceiverIds],
    openGates: [...openGateIds],
    litMirrorIds: [...litMirrorIds],
    beamPaths,
    reflectionPoints,
  };
}

function stepPhysics(config, drone, mirrorCoords, dir, { disallowGates = false } = {}) {
  const delta = DIR_DELTAS[dir];
  if (!delta) {
    return { accepted: false, reason: 'Invalid direction.', effects: ['invalid-direction'] };
  }

  const tr = drone[0] + delta.dr;
  const tc = drone[1] + delta.dc;
  if (tr < 1 || tr > config.rows || tc < 1 || tc > config.cols) {
    return { accepted: false, reason: 'Chamber wall blocks that path.', effects: ['blocked-wall'] };
  }

  const targetKey = posKey(tr, tc);
  if (config.wallKeys.has(targetKey)) {
    return { accepted: false, reason: 'Chamber wall blocks that path.', effects: ['blocked-wall'] };
  }
  if (config.emitterKeys.has(targetKey)) {
    return { accepted: false, reason: 'Laser emitter unit blocks that tile.', effects: ['blocked-wall'] };
  }

  const optics = computeOptics(config, mirrorCoords, { disallowGates });
  const gate = config.gateByKey.get(targetKey);
  if (gate && !optics.openGates.includes(gate.id)) {
    return {
      accepted: false,
      reason: 'Energy gate is locked. Power its receiver pad first.',
      effects: ['blocked-gate'],
    };
  }

  const mirrorIdx = mirrorCoords.findIndex((m) => m[0] === tr && m[1] === tc);
  if (mirrorIdx !== -1) {
    const mr = tr + delta.dr;
    const mc = tc + delta.dc;
    if (mr < 1 || mr > config.rows || mc < 1 || mc > config.cols) {
      return {
        accepted: false,
        reason: 'Cannot push that mirror past the chamber wall.',
        effects: ['blocked-mirror'],
      };
    }
    const destKey = posKey(mr, mc);
    const otherMirror = mirrorCoords.some((m, idx) => idx !== mirrorIdx && m[0] === mr && m[1] === mc);
    if (config.nonPushableKeys.has(destKey) || otherMirror) {
      return {
        accepted: false,
        reason: 'Cannot push that mirror onto a wall, gate, pad, or exit.',
        effects: ['blocked-mirror'],
      };
    }

    const nextMirrors = mirrorCoords.map((m, idx) => (idx === mirrorIdx ? [mr, mc] : [m[0], m[1]]));
    const nextOptics = computeOptics(config, nextMirrors, { disallowGates });
    if (nextOptics.beamCells.has(targetKey)) {
      return {
        accepted: false,
        reason: 'Pushing that mirror aims a live laser beam into your path!',
        effects: ['blocked-beam'],
      };
    }

    return {
      accepted: true,
      pushed: true,
      pushedMirrorIdx: mirrorIdx,
      nextDrone: [tr, tc],
      nextMirrors,
      nextOptics,
    };
  }

  if (optics.beamCells.has(targetKey)) {
    return {
      accepted: false,
      reason: 'Live laser beam blocks that tile. Push a mirror to shield or redirect it.',
      effects: ['blocked-beam'],
    };
  }

  return {
    accepted: true,
    pushed: false,
    pushedMirrorIdx: -1,
    nextDrone: [tr, tc],
    nextMirrors: mirrorCoords.map((m) => [m[0], m[1]]),
    nextOptics: optics,
  };
}

function encodeBfsKey(drone, mirrorCoords) {
  let key = `${drone[0]},${drone[1]}`;
  for (let i = 0; i < mirrorCoords.length; i += 1) {
    key += `|${mirrorCoords[i][0]},${mirrorCoords[i][1]}`;
  }
  return key;
}

/**
 * Private exhaustive BFS over (dronePos, mirrorPositions) with coupled laser-gate optics.
 * Kept private (not exported) so export-daily-pages.mjs stripping solve() leaves
 * validatePack() and getHint() 100% functional.
 */
function findOptimalPlan(packOrConfig, fromState = null, { disallowGates = false, maxPushes = Infinity } = {}) {
  const config = resolveConfig(packOrConfig);
  const startDrone = fromState
    ? [fromState.drone[0], fromState.drone[1]]
    : [config.droneStart.r, config.droneStart.c];
  const startMirrors = fromState
    ? fromState.mirrors.map((m) => [m[0], m[1]])
    : config.mirrors.map((m) => [m.r, m.c]);

  const initOptics = computeOptics(config, startMirrors, { disallowGates });
  if (initOptics.beamCells.has(posKey(startDrone[0], startDrone[1]))) {
    return {
      reachable: false,
      truncated: false,
      par: null,
      optimalActions: [],
      optimalCount: 0,
      minRequiredPushes: 0,
      minDistinctMirrorsPushed: 0,
      exploredStates: 1,
    };
  }

  if (samePoint(startDrone, config.exit)) {
    return {
      reachable: true,
      truncated: false,
      par: 0,
      optimalActions: [],
      optimalCount: 1,
      minRequiredPushes: 0,
      minDistinctMirrorsPushed: 0,
      exploredStates: 1,
    };
  }

  const startKey = encodeBfsKey(startDrone, startMirrors);
  const dist = new Map([[startKey, 0]]);
  const minPushes = new Map([[startKey, 0]]);
  const pushedMaskMap = new Map([[startKey, 0]]);
  const pathCount = new Map([[startKey, 1]]);
  const parent = new Map();
  const queue = [{ drone: startDrone, mirrors: startMirrors, key: startKey }];

  let head = 0;
  let goalDist = Infinity;
  let truncated = false;
  const goalKeys = [];

  while (head < queue.length) {
    const cur = queue[head++];
    const curDist = dist.get(cur.key);
    if (curDist >= goalDist) continue;

    const curPushes = minPushes.get(cur.key);
    const curMask = pushedMaskMap.get(cur.key);
    const curCount = pathCount.get(cur.key);

    for (const dir of DIRS) {
      const res = stepPhysics(config, cur.drone, cur.mirrors, dir, { disallowGates });
      if (!res.accepted) continue;

      const nextPushes = curPushes + (res.pushed ? 1 : 0);
      if (nextPushes > maxPushes) continue;

      const nextMask = res.pushed ? (curMask | (1 << res.pushedMirrorIdx)) : curMask;
      const nk = encodeBfsKey(res.nextDrone, res.nextMirrors);
      const nd = curDist + 1;
      const isGoal = samePoint(res.nextDrone, config.exit);

      if (!dist.has(nk)) {
        if (dist.size >= MAX_BFS_STATES) {
          truncated = true;
          continue;
        }
        dist.set(nk, nd);
        minPushes.set(nk, nextPushes);
        pushedMaskMap.set(nk, nextMask);
        pathCount.set(nk, curCount);
        parent.set(nk, { prevKey: cur.key, dir });
        if (isGoal) {
          goalDist = nd;
          goalKeys.push(nk);
        } else {
          queue.push({ drone: res.nextDrone, mirrors: res.nextMirrors, key: nk });
        }
      } else if (dist.get(nk) === nd) {
        pathCount.set(nk, pathCount.get(nk) + curCount);
        if (nextPushes < minPushes.get(nk)) {
          minPushes.set(nk, nextPushes);
          pushedMaskMap.set(nk, nextMask);
          parent.set(nk, { prevKey: cur.key, dir });
        }
      }
    }
  }

  if (goalKeys.length === 0) {
    return {
      reachable: false,
      truncated,
      par: null,
      optimalActions: [],
      optimalCount: 0,
      minRequiredPushes: 0,
      minDistinctMirrorsPushed: 0,
      exploredStates: dist.size,
    };
  }

  let bestGoalKey = goalKeys[0];
  let totalOptimalCount = 0;
  let bestPushes = Infinity;
  let bestDistinct = 0;

  for (const gk of goalKeys) {
    totalOptimalCount += pathCount.get(gk) ?? 1;
    const p = minPushes.get(gk) ?? 0;
    const mask = pushedMaskMap.get(gk) ?? 0;
    let distinct = 0;
    for (let i = 0; i < config.mirrors.length; i += 1) {
      if ((mask & (1 << i)) !== 0) distinct += 1;
    }
    if (p < bestPushes) {
      bestPushes = p;
      bestGoalKey = gk;
      bestDistinct = distinct;
    } else if (p === bestPushes && distinct > bestDistinct) {
      bestDistinct = distinct;
      bestGoalKey = gk;
    }
  }

  const optimalActions = [];
  let cursor = bestGoalKey;
  while (cursor !== startKey) {
    const edge = parent.get(cursor);
    optimalActions.push({ type: 'STEP', dir: edge.dir });
    cursor = edge.prevKey;
  }
  optimalActions.reverse();

  return {
    reachable: true,
    truncated: false,
    par: goalDist,
    optimalActions,
    optimalCount: totalOptimalCount,
    minRequiredPushes: bestPushes,
    minDistinctMirrorsPushed: bestDistinct,
    exploredStates: dist.size,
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
      truncated: false,
      par: null,
      solutionMode: 'unique-optimum',
      optimalCount: 0,
      minRequiredPushes: 0,
      zeroPushPossible: false,
      zeroGatePossible: false,
      nonTrivialDecoys: false,
      exploredStates: 0,
      errors: [error.message],
    };
  }

  const initOptics = computeOptics(
    config,
    config.mirrors.map((m) => [m.r, m.c]),
  );
  if (initOptics.beamCells.has(posKey(config.droneStart.r, config.droneStart.c))) {
    errors.push('droneStart cannot start inside an active laser beam');
  }

  const plan = findOptimalPlan(config);
  if (plan.truncated) {
    errors.push(`Search state limit (${MAX_BFS_STATES}) reached before finding solution`);
  } else if (!plan.reachable) {
    errors.push('Exit is unreachable from droneStart');
  } else {
    if (plan.par < 5) {
      errors.push(`Optimal par (${plan.par}) must be >= 5`);
    }
    if (plan.par !== config.par) {
      errors.push(`pack.par (${config.par}) does not match shortest-path par (${plan.par})`);
    }
  }

  const zeroPushPlan = findOptimalPlan(config, null, { maxPushes: 0 });
  const zeroPushPossible = zeroPushPlan.reachable;
  if (zeroPushPossible) {
    errors.push('Pack can be solved without pushing any mirror');
  }

  const zeroGatePlan = config.gates.length > 0
    ? findOptimalPlan(config, null, { disallowGates: true })
    : { reachable: false };
  const zeroGatePossible = zeroGatePlan.reachable;
  if (config.gates.length > 0 && zeroGatePossible) {
    errors.push('Pack can be solved without activating any receiver/gate');
  }

  const minPushesRequired = config.mirrors.length >= 2 ? 2 : 1;
  if (plan.reachable && plan.minRequiredPushes < minPushesRequired) {
    errors.push(
      `Pack requires only ${plan.minRequiredPushes} mirror push(es), expected >= ${minPushesRequired}`,
    );
  }

  if (config.mirrors.length >= 2 && plan.reachable && plan.minDistinctMirrorsPushed < 2) {
    errors.push(
      `Multi-mirror pack only uses ${plan.minDistinctMirrorsPushed} mirror(s) on optimal path, expected >= 2`,
    );
  }

  const nonTrivialDecoys =
    plan.reachable &&
    !plan.truncated &&
    plan.par >= 5 &&
    !zeroPushPossible &&
    !zeroGatePossible &&
    plan.minRequiredPushes >= minPushesRequired &&
    (config.mirrors.length < 2 || plan.minDistinctMirrorsPushed >= 2);

  return {
    valid: errors.length === 0,
    unique: plan.optimalCount === 1,
    truncated: Boolean(plan.truncated),
    par: plan.par,
    solutionMode: 'unique-optimum',
    optimalCount: plan.optimalCount,
    minRequiredPushes: plan.minRequiredPushes,
    minDistinctMirrorsPushed: plan.minDistinctMirrorsPushed,
    zeroPushPossible,
    zeroGatePossible,
    nonTrivialDecoys,
    exploredStates: plan.exploredStates,
    errors,
  };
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

    const dronePt = normalizePoint(savedState.drone, 'savedState.drone', config.rows, config.cols);
    const dk = posKey(dronePt.r, dronePt.c);
    if (config.wallKeys.has(dk) || config.emitterKeys.has(dk)) {
      throw new Error('Snapshot drone sits on a wall or emitter');
    }

    if (!Array.isArray(savedState.mirrors) || savedState.mirrors.length !== config.mirrors.length) {
      throw new Error('Snapshot mirrors array length mismatch');
    }
    const mirrorCoords = [];
    const seenMirrors = new Set();
    for (let i = 0; i < savedState.mirrors.length; i += 1) {
      const mp = normalizePoint(savedState.mirrors[i], `savedState.mirrors[${i}]`, config.rows, config.cols);
      const mk = posKey(mp.r, mp.c);
      if (config.nonPushableKeys.has(mk) || seenMirrors.has(mk) || mk === dk) {
        throw new Error(`Snapshot mirror ${i} sits on an invalid tile`);
      }
      seenMirrors.add(mk);
      mirrorCoords.push([mp.r, mp.c]);
    }

    const optics = computeOptics(config, mirrorCoords);
    if (optics.beamCells.has(dk)) {
      throw new Error('Snapshot drone sits inside an active beam');
    }
    const gate = config.gateByKey.get(dk);
    if (gate && !optics.openGates.includes(gate.id)) {
      throw new Error('Snapshot drone sits on a closed gate');
    }

    const moves = savedState.moves === undefined ? 0 : savedState.moves;
    if (!Number.isInteger(moves) || moves < 0) {
      throw new Error('Snapshot moves must be a nonnegative integer');
    }
    const pushes = savedState.pushes === undefined ? 0 : savedState.pushes;
    if (!Number.isInteger(pushes) || pushes < 0 || pushes > moves) {
      throw new Error('Snapshot pushes is invalid');
    }
    const lastDir = savedState.lastDir ?? null;
    if (lastDir !== null && !DIRS.includes(lastDir)) {
      throw new Error('Snapshot lastDir is invalid');
    }

    return {
      v: 1,
      packId: config.id,
      packHash,
      drone: [dronePt.r, dronePt.c],
      mirrors: mirrorCoords,
      moves,
      pushes,
      lastDir,
      lastPushed: Boolean(savedState.lastPushed),
    };
  }

  return {
    v: 1,
    packId: config.id,
    packHash,
    drone: [config.droneStart.r, config.droneStart.c],
    mirrors: config.mirrors.map((m) => [m.r, m.c]),
    moves: 0,
    pushes: 0,
    lastDir: null,
    lastPushed: false,
  };
}

function isSolvedState(config, state) {
  return samePoint(state.drone, config.exit);
}

function applyAction(state, action) {
  if (!isPlainObject(state) || !isPlainObject(action)) {
    return { state, accepted: false, effects: ['invalid-action'], telemetryEvent: null };
  }

  const config = getCachedPack(state);
  if (isSolvedState(config, state)) {
    return { state, accepted: false, effects: ['already-solved'], telemetryEvent: null };
  }

  if (action.type !== 'STEP') {
    return { state, accepted: false, effects: ['unknown-action'], telemetryEvent: null };
  }

  const dir = typeof action.dir === 'string' ? action.dir : '';
  const res = stepPhysics(config, state.drone, state.mirrors, dir);
  if (!res.accepted) {
    return {
      state,
      accepted: false,
      reason: res.reason,
      effects: res.effects,
      telemetryEvent: null,
    };
  }

  const nextMoves = state.moves + 1;
  const nextPushes = state.pushes + (res.pushed ? 1 : 0);
  const solved = samePoint(res.nextDrone, config.exit);

  const nextState = {
    v: 1,
    packId: config.id,
    packHash: state.packHash,
    drone: res.nextDrone,
    mirrors: res.nextMirrors,
    moves: nextMoves,
    pushes: nextPushes,
    lastDir: dir,
    lastPushed: res.pushed,
  };

  const effects = ['step'];
  if (res.pushed) effects.push('push');
  if (solved) effects.push('solved');

  return {
    state: nextState,
    accepted: true,
    undoable: true,
    effects,
    telemetryEvent: {
      event: 'action',
      detail: {
        type: 'STEP',
        dir,
        moves: nextMoves,
        pushes: nextPushes,
        pushed: res.pushed,
        litReceivers: res.nextOptics.litReceivers.length,
        totalReceivers: config.receivers.length,
        openGates: res.nextOptics.openGates.length,
        totalGates: config.gates.length,
        solved,
      },
    },
  };
}

function buildStatusMessage(state, optics, config, solved) {
  if (solved) {
    return 'Exit portal reached! All power pathways aligned.';
  }
  if (!state.lastDir) {
    return 'Steer the drone and push mirrors into live laser beams.';
  }
  const dirWord = DIR_DELTAS[state.lastDir]?.label ?? state.lastDir;
  if (state.lastPushed) {
    if (optics.openGates.length > 0) {
      return `Pushed mirror ${dirWord} — ${optics.openGates.length}/${config.gates.length} energy gate${config.gates.length === 1 ? '' : 's'} unlocked!`;
    }
    return `Pushed mirror ${dirWord} into position.`;
  }
  return `Stepped ${dirWord}.`;
}

function getView(state) {
  const config = getCachedPack(state);
  const optics = computeOptics(config, state.mirrors, { collectPaths: true });
  const litSet = new Set(optics.litReceivers);
  const openGateSet = new Set(optics.openGates);
  const litMirrorSet = new Set(optics.litMirrorIds);
  const solved = isSolvedState(config, state);

  return {
    packId: config.id,
    label: config.label,
    date: config.date,
    par: config.par,
    rows: config.rows,
    cols: config.cols,
    moves: state.moves,
    pushes: state.pushes,
    lastDir: state.lastDir ?? null,
    lastPushed: Boolean(state.lastPushed),
    solved,
    complete: solved,
    drone: [state.drone[0], state.drone[1]],
    exit: [config.exit.r, config.exit.c],
    walls: config.walls.map((w) => [w.r, w.c]),
    emitters: config.emitters.map((e) => ({ id: e.id, r: e.r, c: e.c, dir: e.dir })),
    receivers: config.receivers.map((p) => ({
      id: p.id,
      r: p.r,
      c: p.c,
      channel: p.channel,
      lit: litSet.has(p.id),
    })),
    gates: config.gates.map((g) => ({
      id: g.id,
      r: g.r,
      c: g.c,
      receiverId: g.receiverId,
      channel: g.channel,
      open: openGateSet.has(g.id),
    })),
    mirrors: config.mirrors.map((m, idx) => ({
      id: m.id,
      r: state.mirrors[idx][0],
      c: state.mirrors[idx][1],
      kind: m.kind,
      lit: litMirrorSet.has(m.id),
    })),
    beamCells: [...optics.beamCells],
    beamPaths: optics.beamPaths,
    reflectionPoints: optics.reflectionPoints,
    litReceivers: optics.litReceivers.length,
    totalReceivers: config.receivers.length,
    openGates: optics.openGates.length,
    totalGates: config.gates.length,
    statusMessage: buildStatusMessage(state, optics, config, solved),
  };
}

function getResult(state) {
  const config = getCachedPack(state);
  const solved = isSolvedState(config, state);
  const optics = computeOptics(config, state.mirrors);
  const badge = solved ? (state.moves <= config.par ? '⚡' : '🟡') : '⬜';

  return {
    complete: solved,
    solved,
    score: state.moves,
    par: config.par,
    metricLabel: 'moves',
    shareStrip: `🔦 Laser Push · ${config.label} · moves ${state.moves}/${config.par} · pushes ${state.pushes} · gates ${optics.openGates.length}/${config.gates.length} ${badge}`,
    takeaway: config.takeaway,
    apConnection: config.apConnection,
  };
}

function getProgress(state) {
  const config = getCachedPack(state);
  const optics = computeOptics(config, state.mirrors);
  const solved = isSolvedState(config, state);
  return {
    value: solved ? 1 : 0,
    max: 1,
    moves: state.moves,
    par: config.par,
    pushes: state.pushes,
    litReceivers: optics.litReceivers.length,
    openGates: optics.openGates.length,
    solved,
  };
}

/**
 * Solution-blind live hint computed exclusively from the current (drone, mirrors)
 * state via shortest-path search. Never reads any embedded solution field.
 */
function getHint(state, hintIndex = 0) {
  if (!Number.isInteger(hintIndex) || hintIndex < 0) return null;
  const config = getCachedPack(state);
  if (isSolvedState(config, state)) return null;

  const plan = findOptimalPlan(config, state);
  if (plan.truncated) {
    const optics = computeOptics(config, state.mirrors);
    const dr = config.exit.r - state.drone[0];
    const dc = config.exit.c - state.drone[1];
    const prefDirs = [];
    if (Math.abs(dr) >= Math.abs(dc)) {
      if (dr !== 0) prefDirs.push(dr > 0 ? 'D' : 'U');
      if (dc !== 0) prefDirs.push(dc > 0 ? 'R' : 'L');
    } else {
      if (dc !== 0) prefDirs.push(dc > 0 ? 'R' : 'L');
      if (dr !== 0) prefDirs.push(dr > 0 ? 'D' : 'U');
    }
    for (const d of DIRS) {
      if (!prefDirs.includes(d)) prefDirs.push(d);
    }
    let fallbackDir = null;
    for (const d of prefDirs) {
      if (stepPhysics(config, state.drone, state.mirrors, d).accepted) {
        fallbackDir = d;
        break;
      }
    }
    if (fallbackDir) {
      const meta = DIR_DELTAS[fallbackDir];
      const tr = state.drone[0] + meta.dr;
      const tc = state.drone[1] + meta.dc;
      const strategicNote =
        optics.openGates.length < config.gates.length
          ? 'Look for a mirror you can slide into a beam to power a locked gate.'
          : 'Guide your drone around active beams toward the glowing exit portal.';
      return {
        text: `Try stepping ${meta.label}. ${strategicNote}`,
        target: {
          targetIds: [meta.btnId, `lp-cell-${tr}-${tc}`],
          dir: fallbackDir,
          badge: `${meta.arrow} HINT`,
        },
      };
    }
    return {
      text: 'Look for a mirror lane you can adjust, or tap Undo to try a different angle.',
      target: {
        targetIds: ['daily-undo-btn'],
        badge: 'HINT',
      },
    };
  }
  if (!plan.reachable || plan.optimalActions.length === 0) {
    return {
      text: 'The exit cannot be reached from this mirror layout. Tap Undo or Reset to step back.',
      target: {
        targetIds: ['daily-undo-btn'],
        badge: 'UNDO',
      },
    };
  }

  const nextDir = plan.optimalActions[0].dir;
  const meta = DIR_DELTAS[nextDir];
  const stepRes = stepPhysics(config, state.drone, state.mirrors, nextDir);
  const tr = state.drone[0] + meta.dr;
  const tc = state.drone[1] + meta.dc;
  const cellId = `lp-cell-${tr}-${tc}`;

  let text;
  if (stepRes.accepted && stepRes.pushed) {
    const m = config.mirrors[stepRes.pushedMirrorIdx];
    const mirrorLabel = m.kind === '\\' ? 'forward-tilt (\\)' : 'back-tilt (/)';
    if (stepRes.nextOptics.litReceivers.length > computeOptics(config, state.mirrors).litReceivers.length) {
      text = `Step ${meta.label} to push the ${mirrorLabel} mirror into the beam and power the receiver.`;
    } else {
      text = `Step ${meta.label} to slide the ${mirrorLabel} mirror toward the beam lane.`;
    }
  } else {
    const gate = config.gateByKey.get(posKey(tr, tc));
    if (gate) {
      text = `Step ${meta.label} through the unlocked energy gate toward the exit.`;
    } else if (samePoint([tr, tc], config.exit)) {
      text = `Step ${meta.label} onto the glowing exit portal!`;
    } else {
      text = `Step ${meta.label} to reposition your drone cleanly out of active beams.`;
    }
  }

  if (hintIndex % 2 === 1) {
    text = `${text} (${plan.par} move${plan.par === 1 ? '' : 's'} left from here.)`;
  }

  return {
    text,
    target: {
      targetIds: [meta.btnId, cellId],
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


