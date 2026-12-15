import { DAILY_ID_PATTERN } from '../../core/engine-contract.mjs';

const PACK_CACHE = new Map();
const TRUTH_CACHE = new Map();
const REGISTERED_PACKS = new Map();

const VALID_OBSTACLE_KINDS = new Set(['bleachers', 'mats', 'pillars', 'partition', 'baffle']);
const ECHO_RADIUS = 2;
const MAX_PINS = 14;
const CARDINAL_DIRS = Object.freeze([
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
]);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hashString(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `wrgb-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function tileKey(r, c) {
  return `${r},${c}`;
}

function parseTileCoords(rawR, rawC, rows, cols) {
  if (!Number.isInteger(rawR) || !Number.isInteger(rawC)) return null;
  if (rawR < 0 || rawR >= rows || rawC < 0 || rawC >= cols) return null;
  return [rawR, rawC];
}

function parseActionTile(action, rows, cols) {
  if (Number.isInteger(action.r) && Number.isInteger(action.c)) {
    return parseTileCoords(action.r, action.c, rows, cols);
  }
  const rawId = typeof action.tileId === 'string'
    ? action.tileId
    : typeof action.cellId === 'string'
      ? action.cellId
      : null;
  if (typeof rawId !== 'string') return null;
  const match = /^(\d+),(\d+)$/.exec(rawId.trim());
  if (!match) return null;
  return parseTileCoords(Number(match[1]), Number(match[2]), rows, cols);
}

function computeBfsDistances(rows, cols, obsSet, startR, startC) {
  const dist = Array.from({ length: rows }, () => Array(cols).fill(Infinity));
  if (obsSet.has(tileKey(startR, startC))) return dist;
  dist[startR][startC] = 0;
  const queue = [[startR, startC]];
  let head = 0;

  while (head < queue.length) {
    const [r, c] = queue[head];
    head += 1;
    const nextDist = dist[r][c] + 1;
    for (let i = 0; i < CARDINAL_DIRS.length; i += 1) {
      const nr = r + CARDINAL_DIRS[i][0];
      const nc = c + CARDINAL_DIRS[i][1];
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      if (obsSet.has(tileKey(nr, nc))) continue;
      if (dist[nr][nc] > nextDist) {
        dist[nr][nc] = nextDist;
        queue.push([nr, nc]);
      }
    }
  }
  return dist;
}

function computeEchoReveals(config, startR, startC) {
  const startKey = tileKey(startR, startC);
  const revealed = new Set();
  if (config.obsSet.has(startKey)) {
    revealed.add(config.obsIndexByKey.get(startKey));
    return revealed;
  }

  const dist = Array.from({ length: config.rows }, () => Array(config.cols).fill(Infinity));
  dist[startR][startC] = 0;
  const queue = [[startR, startC]];
  let head = 0;

  while (head < queue.length) {
    const [r, c] = queue[head];
    head += 1;
    const curDist = dist[r][c];
    if (curDist >= config.echoRadius) continue;

    for (let i = 0; i < CARDINAL_DIRS.length; i += 1) {
      const nr = r + CARDINAL_DIRS[i][0];
      const nc = c + CARDINAL_DIRS[i][1];
      if (nr < 0 || nr >= config.rows || nc < 0 || nc >= config.cols) continue;
      const nKey = tileKey(nr, nc);
      if (config.obsSet.has(nKey)) {
        revealed.add(config.obsIndexByKey.get(nKey));
        continue;
      }
      if (dist[nr][nc] > curDist + 1) {
        dist[nr][nc] = curDist + 1;
        queue.push([nr, nc]);
      }
    }
  }
  return revealed;
}

function buildWaveMeta(config, startR, startC, revealedIndices) {
  const startKey = tileKey(startR, startC);
  const revealedSet = new Set(revealedIndices.map((idx) => tileKey(config.obstacles[idx].r, config.obstacles[idx].c)));

  if (config.obsSet.has(startKey)) {
    const obsIdx = config.obsIndexByKey.get(startKey);
    const hits = revealedSet.has(startKey)
      ? [{ r: startR, c: startC, kind: config.obstacles[obsIdx].kind, tick: 0, fromDir: [0, 0] }]
      : [];
    return {
      waveByTick: [[startKey]],
      maxTick: 0,
      micPaths: Object.fromEntries(config.mics.map((m) => [m.id, []])),
      wallHits: hits,
    };
  }

  const dist = Array.from({ length: config.rows }, () => Array(config.cols).fill(Infinity));
  const parent = Array.from({ length: config.rows }, () => Array(config.cols).fill(null));
  dist[startR][startC] = 0;
  const queue = [[startR, startC]];
  let head = 0;
  const wallHitMap = new Map();

  while (head < queue.length) {
    const [r, c] = queue[head];
    head += 1;
    const curDist = dist[r][c];
    const nextDist = curDist + 1;

    for (let i = 0; i < CARDINAL_DIRS.length; i += 1) {
      const dr = CARDINAL_DIRS[i][0];
      const dc = CARDINAL_DIRS[i][1];
      const nr = r + dr;
      const nc = c + dc;
      if (nr < 0 || nr >= config.rows || nc < 0 || nc >= config.cols) continue;
      const nKey = tileKey(nr, nc);
      if (config.obsSet.has(nKey)) {
        if (nextDist <= config.echoRadius && revealedSet.has(nKey) && !wallHitMap.has(nKey)) {
          const obsIdx = config.obsIndexByKey.get(nKey);
          wallHitMap.set(nKey, {
            r: nr,
            c: nc,
            kind: config.obstacles[obsIdx].kind,
            tick: nextDist,
            fromDir: [dr, dc],
          });
        }
        continue;
      }
      if (dist[nr][nc] > nextDist) {
        dist[nr][nc] = nextDist;
        parent[nr][nc] = [r, c];
        queue.push([nr, nc]);
      }
    }
  }

  let maxTick = 0;
  for (let r = 0; r < config.rows; r += 1) {
    for (let c = 0; c < config.cols; c += 1) {
      if (Number.isFinite(dist[r][c]) && dist[r][c] > maxTick) {
        maxTick = dist[r][c];
      }
    }
  }
  const waveByTick = Array.from({ length: maxTick + 1 }, () => []);
  for (let r = 0; r < config.rows; r += 1) {
    for (let c = 0; c < config.cols; c += 1) {
      const d = dist[r][c];
      if (Number.isFinite(d)) {
        waveByTick[d].push(tileKey(r, c));
      }
    }
  }

  const micPaths = {};
  for (const mic of config.mics) {
    if (!Number.isFinite(dist[mic.r][mic.c])) {
      micPaths[mic.id] = [];
      continue;
    }
    const path = [];
    let cur = [mic.r, mic.c];
    while (cur) {
      path.push([cur[0], cur[1]]);
      cur = parent[cur[0]][cur[1]];
    }
    path.reverse();
    micPaths[mic.id] = path;
  }

  return {
    waveByTick,
    maxTick,
    micPaths,
    wallHits: [...wallHitMap.values()],
  };
}

function normalizeObstacles(rawObstacles, rows, cols) {
  if (rawObstacles === undefined || rawObstacles === null) {
    return {
      obstacles: Object.freeze([]),
      obsSet: new Set(),
      obsIndexByKey: new Map(),
    };
  }
  if (!Array.isArray(rawObstacles)) {
    throw new TypeError('pack.obstacles must be an array');
  }
  const obsSet = new Set();
  const obstacles = [];
  for (let i = 0; i < rawObstacles.length; i += 1) {
    const raw = rawObstacles[i];
    if (!isPlainObject(raw)) {
      throw new TypeError(`obstacles[${i}] must be a plain object`);
    }
    const coords = parseTileCoords(raw.r, raw.c, rows, cols);
    if (!coords) {
      throw new RangeError(`obstacles[${i}] (${String(raw.r)},${String(raw.c)}) is outside ${rows}x${cols} hall`);
    }
    const key = tileKey(coords[0], coords[1]);
    if (obsSet.has(key)) {
      throw new Error(`Duplicate obstacle at "${key}"`);
    }
    const kind = typeof raw.kind === 'string' ? raw.kind.trim() : 'partition';
    if (!VALID_OBSTACLE_KINDS.has(kind)) {
      throw new TypeError(`obstacles[${i}].kind must be a valid barrier kind`);
    }
    obsSet.add(key);
    obstacles.push(Object.freeze({ r: coords[0], c: coords[1], kind }));
  }
  obstacles.sort((a, b) => (a.r - b.r) || (a.c - b.c));
  const obsIndexByKey = new Map(obstacles.map((o, idx) => [tileKey(o.r, o.c), idx]));
  return { obstacles: Object.freeze(obstacles), obsSet, obsIndexByKey };
}

function normalizeMics(rawMics, rows, cols, obsSet) {
  if (!Array.isArray(rawMics) || rawMics.length < 2) {
    throw new TypeError('pack.mics must be an array of at least 2 microphones');
  }
  const seenIds = new Set();
  const seenCoords = new Set();
  const mics = [];

  for (let i = 0; i < rawMics.length; i += 1) {
    const raw = rawMics[i];
    if (!isPlainObject(raw)) {
      throw new TypeError(`mics[${i}] must be a plain object`);
    }
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    if (!/^[A-Z0-9]+$/.test(id)) {
      throw new TypeError(`mics[${i}].id must be uppercase alphanumeric`);
    }
    if (seenIds.has(id)) {
      throw new Error(`Duplicate microphone id "${id}"`);
    }
    seenIds.add(id);

    const coords = parseTileCoords(raw.r, raw.c, rows, cols);
    if (!coords) {
      throw new RangeError(`mics[${i}] (${String(raw.r)},${String(raw.c)}) is outside ${rows}x${cols} hall`);
    }
    const key = tileKey(coords[0], coords[1]);
    if (obsSet.has(key)) {
      throw new Error(`Microphone "${id}" cannot sit on obstacle tile "${key}"`);
    }
    if (seenCoords.has(key)) {
      throw new Error(`Multiple microphones cannot share tile "${key}"`);
    }
    seenCoords.add(key);

    if (!Number.isInteger(raw.tick) || raw.tick < 1) {
      throw new RangeError(`mics[${i}].tick must be a positive integer`);
    }

    const distGrid = computeBfsDistances(rows, cols, obsSet, coords[0], coords[1]);
    mics.push(
      Object.freeze({
        id,
        name: String(raw.name ?? `Mic ${id}`),
        r: coords[0],
        c: coords[1],
        tick: raw.tick,
        distGrid,
      }),
    );
  }

  return Object.freeze(mics);
}

function normalizePackConfig(pack) {
  if (!isPlainObject(pack)) {
    throw new TypeError('Who Rang the Gym Bell? pack must be a plain object');
  }
  if (typeof pack.id !== 'string' || !DAILY_ID_PATTERN.test(pack.id)) {
    throw new TypeError(`pack.id must match ${DAILY_ID_PATTERN.toString()}`);
  }
  const rows = Number(pack.rows);
  const cols = Number(pack.cols);
  if (!Number.isInteger(rows) || rows < 3 || rows > 8 || !Number.isInteger(cols) || cols < 3 || cols > 8) {
    throw new RangeError('pack.rows and pack.cols must be integers between 3 and 8');
  }
  if (typeof pack.par !== 'number' || !Number.isInteger(pack.par) || pack.par <= 0) {
    throw new TypeError('pack.par must be a positive integer');
  }

  const echoRadius = pack.echoRadius === undefined ? ECHO_RADIUS : Number(pack.echoRadius);
  if (!Number.isInteger(echoRadius) || echoRadius < 1 || echoRadius > 4) {
    throw new RangeError('pack.echoRadius must be an integer between 1 and 4');
  }

  const pingBudget = pack.pingBudget === undefined ? Math.max(4, pack.par + 2) : Number(pack.pingBudget);
  if (!Number.isInteger(pingBudget) || pingBudget < pack.par) {
    throw new RangeError('pack.pingBudget must be an integer >= pack.par');
  }

  const { obstacles, obsSet, obsIndexByKey } = normalizeObstacles(pack.obstacles, rows, cols);
  const mics = normalizeMics(pack.mics, rows, cols, obsSet);

  const openTiles = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (!obsSet.has(tileKey(r, c))) {
        openTiles.push(Object.freeze([r, c]));
      }
    }
  }
  if (openTiles.length < 3) {
    throw new Error('Hall must have at least 3 open floor tiles');
  }

  const structuralGeometry = {
    id: pack.id,
    rows,
    cols,
    echoRadius,
    obstacles: obstacles.map((o) => [o.r, o.c, o.kind]),
    mics: mics.map((m) => [m.id, m.r, m.c, m.tick]),
  };
  const packHash = hashString(JSON.stringify(structuralGeometry));

  const config = Object.freeze({
    id: pack.id,
    label: String(pack.label ?? pack.id),
    date: pack.date ?? null,
    difficulty: pack.difficulty ?? 1,
    rows,
    cols,
    par: pack.par,
    pingBudget,
    echoRadius,
    obstacles,
    obsSet,
    obsIndexByKey,
    mics,
    openTiles: Object.freeze(openTiles),
    takeaway: String(pack.takeaway ?? ''),
    apConnection: String(pack.apConnection ?? ''),
    packHash,
  });

  return { packHash, config };
}

function getCachedPack(state) {
  const cached = PACK_CACHE.get(state?.packHash);
  if (!cached) {
    throw new Error('Who Rang the Gym Bell? state references an uninitialized pack');
  }
  return cached;
}

function analyzeBoard(config) {
  const matchingTiles = [];
  for (const [r, c] of config.openTiles) {
    if (config.mics.every((mic) => mic.distGrid[r][c] === mic.tick)) {
      matchingTiles.push([r, c]);
    }
  }

  const perMicCounts = config.mics.map((mic) =>
    config.openTiles.filter(([r, c]) => mic.distGrid[r][c] === mic.tick).length,
  );

  const pairCounts = [];
  for (let i = 0; i < config.mics.length; i += 1) {
    for (let j = i + 1; j < config.mics.length; j += 1) {
      const mA = config.mics[i];
      const mB = config.mics[j];
      const count = config.openTiles.filter(
        ([r, c]) => mA.distGrid[r][c] === mA.tick && mB.distGrid[r][c] === mB.tick,
      ).length;
      pairCounts.push(count);
    }
  }

  const manhattanMatches = config.openTiles.filter(([r, c]) =>
    config.mics.every((mic) => Math.abs(r - mic.r) + Math.abs(c - mic.c) === mic.tick),
  );

  const unique = matchingTiles.length === 1;
  const solution = unique ? matchingTiles[0] : null;
  const eachMicHasDecoys = perMicCounts.every((cnt) => cnt >= 2);
  const manhattanHasWrongDecoy = solution
    ? manhattanMatches.some((pos) => pos[0] !== solution[0] || pos[1] !== solution[1])
    : false;
  const allPairsLeaveDecoys = config.mics.length >= 3 && pairCounts.every((cnt) => cnt >= 2);

  // Also ensure hidden barriers create genuine straight-line detour shifts for difficulty >= 2
  const solutionShiftedByBarriers = solution
    ? config.mics.some((mic) => Math.abs(solution[0] - mic.r) + Math.abs(solution[1] - mic.c) !== mic.tick)
    : false;

  const nonTrivialDecoys =
    unique &&
    eachMicHasDecoys &&
    (config.obstacles.length === 0 ||
      ((manhattanHasWrongDecoy || allPairsLeaveDecoys) &&
        (config.difficulty < 2 || solutionShiftedByBarriers || manhattanHasWrongDecoy)));

  return {
    matchingTiles,
    solution,
    unique,
    perMicCounts,
    pairCounts,
    manhattanMatches,
    manhattanHasWrongDecoy,
    allPairsLeaveDecoys,
    solutionShiftedByBarriers,
    nonTrivialDecoys,
  };
}

function deriveUniqueBellTile(config) {
  let cached = TRUTH_CACHE.get(config.packHash);
  if (!cached) {
    const analysis = analyzeBoard(config);
    if (!analysis.unique || !analysis.solution) {
      throw new Error(`Pack "${config.id}" does not have a unique mystery source`);
    }
    cached = Object.freeze([analysis.solution[0], analysis.solution[1]]);
    TRUTH_CACHE.set(config.packHash, cached);
  }
  return cached;
}

function visibleMatchesForObsSet(config, obsSet) {
  const micDist = config.mics.map((mic) => computeBfsDistances(config.rows, config.cols, obsSet, mic.r, mic.c));
  const matches = [];
  for (let r = 0; r < config.rows; r += 1) {
    for (let c = 0; c < config.cols; c += 1) {
      if (obsSet.has(tileKey(r, c))) continue;
      if (config.mics.every((mic, idx) => micDist[idx][r][c] === mic.tick)) {
        matches.push(tileKey(r, c));
      }
    }
  }
  return matches;
}

function findMinimalProbePlan(config, target) {
  if (config.obstacles.length === 0) return [];
  const targetKey = tileKey(target[0], target[1]);

  // Deduplicate candidate tiles by the exact subset of obstacles they reveal within echoRadius
  const bySignature = new Map();
  for (const [r, c] of config.openTiles) {
    if (r === target[0] && c === target[1]) continue;
    const revSet = computeEchoReveals(config, r, c);
    if (revSet.size === 0) continue;
    const indices = [...revSet].sort((a, b) => a - b);
    const sig = indices.join(',');
    const manhattanMatched = config.mics.filter(
      (mic) => Math.abs(r - mic.r) + Math.abs(c - mic.c) === mic.tick,
    ).length;
    const existing = bySignature.get(sig);
    if (
      !existing ||
      manhattanMatched > existing.manhattanMatched ||
      (manhattanMatched === existing.manhattanMatched &&
        (r < existing.r || (r === existing.r && c < existing.c)))
    ) {
      bySignature.set(sig, { r, c, indices, manhattanMatched });
    }
  }

  const candidates = [...bySignature.values()].sort(
    (a, b) =>
      b.manhattanMatched - a.manhattanMatched ||
      b.indices.length - a.indices.length ||
      a.r - b.r ||
      a.c - b.c,
  );

  const isUniqueUnderIndices = (indicesSet) => {
    const obsSet = new Set([...indicesSet].map((idx) => tileKey(config.obstacles[idx].r, config.obstacles[idx].c)));
    const matches = visibleMatchesForObsSet(config, obsSet);
    return matches.length === 1 && matches[0] === targetKey;
  };

  for (let depth = 1; depth <= Math.min(4, candidates.length); depth += 1) {
    const chosen = [];
    const search = (startIdx, currentSet) => {
      if (chosen.length === depth) {
        return isUniqueUnderIndices(currentSet);
      }
      for (let i = startIdx; i < candidates.length; i += 1) {
        const cand = candidates[i];
        let addsNew = false;
        for (const idx of cand.indices) {
          if (!currentSet.has(idx)) {
            addsNew = true;
            break;
          }
        }
        if (!addsNew) continue;
        const nextSet = new Set(currentSet);
        for (const idx of cand.indices) nextSet.add(idx);
        chosen.push([cand.r, cand.c]);
        if (search(i + 1, nextSet)) return true;
        chosen.pop();
      }
      return false;
    };
    if (search(0, new Set())) {
      return chosen;
    }
  }

  // Fallback: greedily cover obstacles until unique
  const fallback = [];
  const covered = new Set();
  for (const cand of candidates) {
    if (isUniqueUnderIndices(covered)) break;
    if (cand.indices.some((idx) => !covered.has(idx))) {
      for (const idx of cand.indices) covered.add(idx);
      fallback.push([cand.r, cand.c]);
    }
  }
  return fallback;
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
      nonTrivialDecoys: false,
      errors: [error.message],
    };
  }

  const analysis = analyzeBoard(config);
  if (analysis.matchingTiles.length === 0) {
    errors.push('No open floor tile matches every microphone tick count');
  } else if (analysis.matchingTiles.length > 1) {
    errors.push(`Expected 1 unique source tile, found ${analysis.matchingTiles.length}`);
  }

  if (analysis.unique && !analysis.nonTrivialDecoys) {
    errors.push('Pack lacks non-trivial decoys across individual or paired microphones');
  }

  if (config.obstacles.length === 0) {
    if (config.par !== 1) {
      errors.push(`Open-hall pack.par (${config.par}) must equal 1`);
    }
  } else {
    if (config.par < 2) {
      errors.push(`Hidden-barrier pack.par (${config.par}) must be >= 2 for probing and confirmation`);
    }
    if (analysis.unique && analysis.solution) {
      const probes = findMinimalProbePlan(config, analysis.solution);
      const expectedPar = probes.length + 1;
      if (config.par !== expectedPar) {
        errors.push(`pack.par (${config.par}) should equal optimal probe+lock count (${expectedPar})`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    unique: analysis.unique,
    par: config.par,
    nonTrivialDecoys: analysis.nonTrivialDecoys,
    errors,
  };
}



export function registerPackLookup(packs) {
  REGISTERED_PACKS.clear();
  if (!Array.isArray(packs)) return;
  for (const pack of packs) {
    if (pack && typeof pack.id === 'string') {
      REGISTERED_PACKS.set(pack.id, pack);
    }
  }
}

function normalizeRevList(rawRev, config) {
  if (!Array.isArray(rawRev)) return [];
  const valid = new Set();
  for (const idx of rawRev) {
    if (Number.isInteger(idx) && idx >= 0 && idx < config.obstacles.length) {
      valid.add(idx);
    }
  }
  return [...valid].sort((a, b) => a - b);
}

function mergeRevLists(baseRev, extraSet) {
  const combined = new Set(baseRev);
  for (const idx of extraSet) {
    combined.add(idx);
  }
  return [...combined].sort((a, b) => a - b);
}

function normalizePinList(rawPins, config) {
  if (!Array.isArray(rawPins)) return [];
  const seen = new Set();
  const pins = [];
  for (const item of rawPins) {
    if (!Array.isArray(item) || item.length !== 2) continue;
    const coords = parseTileCoords(item[0], item[1], config.rows, config.cols);
    if (!coords) continue;
    const key = tileKey(coords[0], coords[1]);
    if (seen.has(key)) continue;
    seen.add(key);
    pins.push([coords[0], coords[1]]);
  }
  return pins.slice(-MAX_PINS);
}

function appendPin(pins, r, c) {
  const key = tileKey(r, c);
  const filtered = pins.filter(([pr, pc]) => tileKey(pr, pc) !== key);
  filtered.push([r, c]);
  return filtered.slice(-MAX_PINS);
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

    const rev = normalizeRevList(savedState.rev, config);
    const revKeySet = new Set(rev.map((idx) => tileKey(config.obstacles[idx].r, config.obstacles[idx].c)));

    let bell = null;
    if (savedState.bell !== null && savedState.bell !== undefined) {
      if (!Array.isArray(savedState.bell) || savedState.bell.length !== 2) {
        throw new TypeError('Snapshot bell must be [r, c] or null');
      }
      const coords = parseTileCoords(savedState.bell[0], savedState.bell[1], config.rows, config.cols);
      if (!coords || revKeySet.has(tileKey(coords[0], coords[1]))) {
        throw new Error('Snapshot selected tile coordinates are invalid');
      }
      bell = coords;
    }

    let lastBell = null;
    if (savedState.lastBell !== null && savedState.lastBell !== undefined) {
      if (!Array.isArray(savedState.lastBell) || savedState.lastBell.length !== 2) {
        throw new TypeError('Snapshot lastBell must be [r, c] or null');
      }
      const coords = parseTileCoords(savedState.lastBell[0], savedState.lastBell[1], config.rows, config.cols);
      if (!coords) {
        throw new Error('Snapshot lastBell coordinates are invalid');
      }
      lastBell = coords;
    }

    const rings = savedState.rings === undefined ? 0 : savedState.rings;
    if (!Number.isInteger(rings) || rings < 0) {
      throw new Error('Snapshot rings count must be a nonnegative integer');
    }

    const pings = savedState.pings === undefined ? rings : savedState.pings;
    if (!Number.isInteger(pings) || pings < 0 || pings > rings) {
      throw new Error('Snapshot pings count is invalid');
    }

    const pins = normalizePinList(savedState.pins, config);
    const solved = Boolean(savedState.solved);
    if (solved) {
      const target = deriveUniqueBellTile(config);
      if (!lastBell || lastBell[0] !== target[0] || lastBell[1] !== target[1] || rings < 1) {
        throw new Error('Snapshot solved flag does not match verified mystery source');
      }
    }

    return {
      v: 2,
      packId: config.id,
      packHash,
      bell,
      rings,
      pings,
      lastBell,
      pins,
      rev,
      solved,
    };
  }

  return {
    v: 2,
    packId: config.id,
    packHash,
    bell: null,
    rings: 0,
    pings: 0,
    lastBell: null,
    pins: [],
    rev: [],
    solved: false,
  };
}

function mergeUndoState(current, prev) {
  if (!isPlainObject(prev)) return current;
  if (!isPlainObject(current) || current.packHash !== prev.packHash) return prev;

  const currentRings = Number.isInteger(current.rings) ? current.rings : 0;
  const prevRings = Number.isInteger(prev.rings) ? prev.rings : 0;
  const mergedRings = Math.max(currentRings, prevRings);

  const currentPings = Number.isInteger(current.pings) ? current.pings : 0;
  const prevPings = Number.isInteger(prev.pings) ? prev.pings : 0;
  const mergedPings = Math.max(currentPings, prevPings);

  const combinedPins = [...(prev.pins ?? [])];
  const seenPins = new Set(combinedPins.map(([r, c]) => tileKey(r, c)));
  for (const pt of current.pins ?? []) {
    const key = tileKey(pt[0], pt[1]);
    if (!seenPins.has(key)) {
      seenPins.add(key);
      combinedPins.push(pt);
    }
  }

  const combinedRev = [...new Set([...(prev.rev ?? []), ...(current.rev ?? [])])].sort((a, b) => a - b);
  const keepCurrentLast = currentRings > prevRings && current.lastBell;
  const nextLastBell = keepCurrentLast ? current.lastBell : prev.lastBell;

  if (
    mergedRings === prevRings &&
    mergedPings === prevPings &&
    combinedPins.length === (prev.pins?.length ?? 0) &&
    combinedRev.length === (prev.rev?.length ?? 0) &&
    nextLastBell === prev.lastBell
  ) {
    return prev;
  }

  return {
    ...prev,
    rings: mergedRings,
    pings: mergedPings,
    lastBell: nextLastBell,
    pins: combinedPins.slice(-MAX_PINS),
    rev: combinedRev,
  };
}

function evaluateBellAt(config, r, c) {
  const isObstacle = config.obsSet.has(tileKey(r, c));
  let matchedMics = 0;
  const micEvaluations = config.mics.map((mic) => {
    if (isObstacle) {
      return {
        id: mic.id,
        liveTick: null,
        delta: null,
        status: 'blocked',
      };
    }
    const liveTick = mic.distGrid[r][c];
    const finite = Number.isFinite(liveTick);
    const delta = finite ? liveTick - mic.tick : null;
    let status = 'late';
    if (delta === 0) {
      status = 'match';
      matchedMics += 1;
    } else if (delta !== null && delta < 0) {
      status = 'early';
    }
    return {
      id: mic.id,
      liveTick: finite ? liveTick : null,
      delta,
      status,
    };
  });
  return {
    isObstacle,
    matchedMics,
    allMatch: !isObstacle && matchedMics === config.mics.length,
    micEvaluations,
  };
}

function executePulse(config, state, isConfirm) {
  const [br, bc] = state.bell;
  const evaluation = evaluateBellAt(config, br, bc);
  const revealedNow = computeEchoReveals(config, br, bc);
  const nextRev = mergeRevLists(state.rev, revealedNow);
  const newlyFoundCount = nextRev.length - state.rev.length;
  const nextRings = state.rings + 1;
  const nextPings = isConfirm ? state.pings : state.pings + 1;
  const actionType = isConfirm ? 'CONFIRM_SOURCE' : 'RING_BELL';

  if (evaluation.allMatch) {
    const nextState = {
      ...state,
      rings: nextRings,
      pings: nextPings,
      lastBell: [br, bc],
      rev: nextRev,
      solved: true,
    };
    return {
      state: nextState,
      accepted: true,
      undoable: false,
      effects: isConfirm ? ['ring', 'confirm', 'solved'] : ['ring', 'solved'],
      telemetryEvent: {
        event: 'action',
        detail: {
          type: actionType,
          cellId: tileKey(br, bc),
          rings: nextRings,
          probesUsed: nextPings,
          exposedCount: nextRev.length,
          matchedMics: evaluation.matchedMics,
          totalMics: config.mics.length,
          solved: true,
        },
      },
    };
  }

  const nextPins = appendPin(state.pins, br, bc);
  const nextBell = evaluation.isObstacle ? null : state.bell;
  const nextState = {
    ...state,
    bell: nextBell,
    rings: nextRings,
    pings: nextPings,
    lastBell: [br, bc],
    pins: nextPins,
    rev: nextRev,
    solved: false,
  };
  const effects = isConfirm ? ['ring', 'confirm'] : ['ring'];
  if (evaluation.isObstacle) effects.push('wall-hit');
  else effects.push('mismatch');
  if (newlyFoundCount > 0) effects.push('wall-reveal');

  return {
    state: nextState,
    accepted: true,
    undoable: false,
    effects,
    telemetryEvent: {
      event: 'action',
      detail: {
        type: actionType,
        cellId: tileKey(br, bc),
        rings: nextRings,
        probesUsed: nextPings,
        exposedCount: nextRev.length,
        matchedMics: evaluation.matchedMics,
        totalMics: config.mics.length,
        solved: false,
      },
    },
  };
}

function applyAction(state, action) {
  if (!isPlainObject(state) || !isPlainObject(action)) {
    return { state, accepted: false, effects: ['invalid-action'], telemetryEvent: null };
  }
  const config = getCachedPack(state);
  if (state.solved) {
    return { state, accepted: false, effects: ['already-solved'], telemetryEvent: null };
  }

  if (action.type === 'PLACE_BELL' || action.type === 'SELECT_TILE') {
    const coords = parseActionTile(action, config.rows, config.cols);
    if (!coords) {
      return { state, accepted: false, effects: ['out-of-bounds'], telemetryEvent: null };
    }
    const [r, c] = coords;
    const key = tileKey(r, c);
    const revealedKeys = new Set(state.rev.map((idx) => tileKey(config.obstacles[idx].r, config.obstacles[idx].c)));
    if (revealedKeys.has(key)) {
      return { state, accepted: false, effects: ['blocked-obstacle'], telemetryEvent: null };
    }
    if (state.bell && state.bell[0] === r && state.bell[1] === c) {
      return { state, accepted: false, effects: ['noop-tile'], telemetryEvent: null };
    }

    const nextState = {
      ...state,
      bell: [r, c],
    };
    return {
      state: nextState,
      accepted: true,
      undoable: true,
      effects: ['place-bell'],
      telemetryEvent: {
        event: 'action',
        detail: {
          type: action.type,
          cellId: key,
          rings: state.rings,
          probesUsed: state.pings,
        },
      },
    };
  }

  if (action.type === 'RING_BELL' || action.type === 'PING_TILE') {
    if (!state.bell) {
      return {
        state,
        accepted: false,
        reason: 'Select any dark hall tile before sending a sonar ping.',
        effects: ['no-bell'],
        telemetryEvent: null,
      };
    }
    if (state.pings >= config.pingBudget) {
      return {
        state,
        accepted: false,
        reason: 'Sonar ping budget spent. Use Lock Mystery Source to commit your answer.',
        effects: ['ping-budget-exhausted'],
        telemetryEvent: null,
      };
    }
    const [br, bc] = state.bell;
    if (state.lastBell && state.lastBell[0] === br && state.lastBell[1] === bc) {
      return {
        state,
        accepted: false,
        reason: 'Select a different tile before sending another sonar ping.',
        effects: ['noop-ring'],
        telemetryEvent: null,
      };
    }
    return executePulse(config, state, false);
  }

  if (action.type === 'CONFIRM_SOURCE') {
    if (!state.bell) {
      return {
        state,
        accepted: false,
        reason: 'Select a floor tile before locking the mystery source.',
        effects: ['no-bell'],
        telemetryEvent: null,
      };
    }
    return executePulse(config, state, true);
  }

  return { state, accepted: false, effects: ['unknown-action'], telemetryEvent: null };
}

function formatDeltaText(delta, liveTick, targetTick) {
  if (delta === null || liveTick === null) return 'Blocked by barrier';
  if (delta === 0) return `Test ${liveTick} vs Logged ${targetTick} (= Match)`;
  const abs = Math.abs(delta);
  const unit = abs === 1 ? 'tick' : 'ticks';
  return delta < 0
    ? `Test ${liveTick} vs Logged ${targetTick} (-${abs} ${unit} faster)`
    : `Test ${liveTick} vs Logged ${targetTick} (+${abs} ${unit} slower)`;
}

function formatShortDelta(delta) {
  if (delta === null) return 'Blocked';
  if (delta === 0) return 'Match';
  const abs = Math.abs(delta);
  const unit = abs === 1 ? 'tick' : 'ticks';
  return delta < 0 ? `${abs} ${unit} faster` : `${abs} ${unit} slower`;
}

function buildStatusMessage(config, state, matchedMics, revealedObstacles) {
  if (state.solved) {
    return 'All wall microphones matched! Mystery source confirmed.';
  }
  if (state.lastBell) {
    const [lr, lc] = state.lastBell;
    const hitObs = revealedObstacles.some((o) => o.r === lr && o.c === lc);
    if (state.bell && (state.bell[0] !== lr || state.bell[1] !== lc)) {
      return `Tile (${state.bell[0]}, ${state.bell[1]}) targeted - send a sonar ping or lock as source.`;
    }
    if (hitObs) {
      return `Ping at (${lr}, ${lc}) hit a hidden acoustic barrier! Pick an open tile nearby.`;
    }
    return `Last ping at (${lr}, ${lc}) matched ${matchedMics} of ${config.mics.length} mics. Probe or lock when ready.`;
  }
  if (state.bell) {
    return `Tile (${state.bell[0]}, ${state.bell[1]}) targeted - send a sonar ping to map barriers and check mics.`;
  }
  return 'Tap any dark hall tile to target it, then send a sonar ping.';
}

function getView(state) {
  const config = getCachedPack(state);
  const revealedObstacles = state.rev.map((idx) => {
    const obs = config.obstacles[idx];
    return { r: obs.r, c: obs.c, kind: obs.kind };
  });

  let matchedMics = 0;
  let evalMap = null;
  let waveByTick = null;
  let maxWaveTick = 0;
  let micPaths = null;
  let wallHits = [];

  if (state.lastBell) {
    const [lr, lc] = state.lastBell;
    const evaluation = evaluateBellAt(config, lr, lc);
    matchedMics = evaluation.matchedMics;
    evalMap = new Map(evaluation.micEvaluations.map((e) => [e.id, e]));
    const wave = buildWaveMeta(config, lr, lc, state.rev);
    waveByTick = wave.waveByTick;
    maxWaveTick = wave.maxTick;
    micPaths = wave.micPaths;
    wallHits = wave.wallHits;
  }

  const mics = config.mics.map((mic) => {
    const ev = evalMap?.get(mic.id) ?? null;
    return {
      id: mic.id,
      name: mic.name,
      r: mic.r,
      c: mic.c,
      targetTick: mic.tick,
      liveTick: ev ? ev.liveTick : null,
      delta: ev ? ev.delta : null,
      status: ev ? ev.status : 'idle',
      deltaText: ev ? formatShortDelta(ev.delta) : 'Waiting',
      compareText: ev ? formatDeltaText(ev.delta, ev.liveTick, mic.tick) : `Logged ${mic.tick} - Waiting`,
    };
  });

  const pins = state.pins.map(([r, c]) => {
    const ev = evaluateBellAt(config, r, c);
    return {
      r,
      c,
      cellId: tileKey(r, c),
      blocked: ev.isObstacle,
      deltas: ev.micEvaluations.map((m) => ({
        id: m.id,
        delta: m.delta,
        status: m.status,
        short: m.delta === null ? `${m.id}:X` : m.delta === 0 ? `${m.id}=` : m.delta < 0 ? `${m.id}${m.delta}` : `${m.id}+${m.delta}`,
      })),
    };
  });

  return {
    packId: config.id,
    label: config.label,
    date: config.date,
    rows: config.rows,
    cols: config.cols,
    par: config.par,
    pingBudget: config.pingBudget,
    pingsUsed: state.pings,
    pingsRemaining: Math.max(0, config.pingBudget - state.pings),
    echoRadius: config.echoRadius,
    obstacles: revealedObstacles,
    revealedCount: revealedObstacles.length,
    mics,
    bell: state.bell ? { r: state.bell[0], c: state.bell[1], cellId: tileKey(state.bell[0], state.bell[1]) } : null,
    lastBell: state.lastBell
      ? { r: state.lastBell[0], c: state.lastBell[1], cellId: tileKey(state.lastBell[0], state.lastBell[1]) }
      : null,
    pins,
    rings: state.rings,
    matchedMics,
    totalMics: config.mics.length,
    waveByTick,
    maxWaveTick,
    micPaths,
    wallHits,
    statusMessage: buildStatusMessage(config, state, matchedMics, revealedObstacles),
    ...(state.solved ? { canUndo: false } : {}),
    solved: Boolean(state.solved),
    complete: Boolean(state.solved),
  };
}

function getFingerprintView(view) {
  if (!view || typeof view !== 'object') return null;
  return {
    packId: view.packId,
    gridSize: view.rows * view.cols,
    par: view.par,
    rings: view.rings,
    pingsUsed: view.pingsUsed,
    pingBudget: view.pingBudget,
    revealedCount: Array.isArray(view.obstacles) ? view.obstacles.length : 0,
    revealedWalls: Array.isArray(view.obstacles)
      ? view.obstacles.map((o) => `${o.r},${o.c}`)
      : [],
    pins: Array.isArray(view.pins) ? view.pins.map((p) => p.cellId) : [],
    bell: view.bell ? view.bell.cellId : null,
    lastBell: view.lastBell ? view.lastBell.cellId : null,
    matchedMics: view.matchedMics,
    totalMics: view.totalMics,
    solved: Boolean(view.solved),
    complete: Boolean(view.complete),
  };
}

function getResult(state) {
  const config = getCachedPack(state);
  const solved = Boolean(state.solved);
  const score = state.rings;
  const badge = solved ? (score <= config.par ? '[ON PAR]' : '[SOLVED]') : '[UNSOLVED]';

  return {
    complete: solved,
    solved,
    score,
    par: config.par,
    metricLabel: 'pings',
    shareStrip: `Who Rang the Gym Bell? | ${config.label} | pings ${score}/${config.par} ${badge}`,
    takeaway: config.takeaway,
    apConnection: config.apConnection,
  };
}

function getProgress(state) {
  const config = getCachedPack(state);
  const solved = Boolean(state.solved);
  let matchedMics = 0;
  if (state.lastBell) {
    matchedMics = evaluateBellAt(config, state.lastBell[0], state.lastBell[1]).matchedMics;
  }
  return {
    value: solved ? 1 : 0,
    max: 1,
    rings: state.rings,
    matchedMics,
    totalMics: config.mics.length,
    solved,
  };
}

/**
 * Strictly solution-blind hints: uses ONLY revealed obstacles in state.rev,
 * visible mic evaluations on already-pinged tiles, and config.mics.
 * Never reads unrevealed obstacles or the hidden target coordinate.
 */
function getHint(state, hintIndex = 0) {
  if (!Number.isInteger(hintIndex) || hintIndex < 0) return null;
  const config = getCachedPack(state);
  if (state.solved) return null;

  const revealedSet = new Set(
    state.rev.map((idx) => tileKey(config.obstacles[idx].r, config.obstacles[idx].c)),
  );
  const visibleMicDist = config.mics.map((mic) =>
    computeBfsDistances(config.rows, config.cols, revealedSet, mic.r, mic.c),
  );
  const sortedByTick = [...config.mics]
    .map((mic, idx) => ({ mic, idx }))
    .sort((a, b) => a.mic.tick - b.mic.tick || (a.mic.id < b.mic.id ? -1 : 1));

  const contourIdsFor = (micEntry) => {
    const ids = [];
    for (let r = 0; r < config.rows; r += 1) {
      for (let c = 0; c < config.cols; c += 1) {
        if (!revealedSet.has(tileKey(r, c)) && visibleMicDist[micEntry.idx][r][c] === micEntry.mic.tick) {
          ids.push(`wrgb-tile-${r}-${c}`);
        }
      }
    }
    return ids;
  };

  if (state.lastBell) {
    const evals = evaluateBellAt(config, state.lastBell[0], state.lastBell[1]).micEvaluations;
    const offTargets = evals.filter((e) => e.delta !== 0);
    if (offTargets.length > 0) {
      const offTarget = offTargets[hintIndex % offTargets.length];
      const entry = sortedByTick.find((e) => e.mic.id === offTarget.id) ?? sortedByTick[0];
      const contourIds = contourIdsFor(entry);
      if (offTarget.delta === null) {
        return {
          text: `Your last ping struck a wall. Send a sonar ping on an open tile along Mic ${entry.mic.id}'s highlighted ${entry.mic.tick}-step arc.`,
          target: {
            targetIds: [`wrgb-mic-${entry.mic.id}`, ...contourIds],
            badge: `HINT - MIC ${entry.mic.id}`,
          },
        };
      }
      const abs = Math.abs(offTarget.delta);
      const unit = abs === 1 ? 'tick' : 'ticks';
      const directionText =
        offTarget.delta < 0
          ? `${abs} ${unit} faster than logged (too close)`
          : `${abs} ${unit} slower than logged (hidden or revealed barriers may add a detour)`;
      return {
        text: `Your last ping reached Mic ${entry.mic.id} ${directionText}. Probe along the highlighted ${entry.mic.tick}-step tiles from Mic ${entry.mic.id}.`,
        target: {
          targetIds: [`wrgb-mic-${entry.mic.id}`, ...contourIds],
          badge: `HINT - MIC ${entry.mic.id}`,
        },
      };
    }
  }

  if (hintIndex === 0) {
    const first = sortedByTick[0];
    const contourIds = contourIdsFor(first);
    const wallNote = state.rev.length > 0 ? ' curving around revealed barriers' : '';
    return {
      text: `Start with Mic ${first.mic.id} (${first.mic.tick} ticks): try a sonar ping near the highlighted tiles ${first.mic.tick} steps away${wallNote} to reveal any hidden walls.`,
      target: {
        targetIds: [`wrgb-mic-${first.mic.id}`, ...contourIds],
        badge: `HINT - ${first.mic.tick} TICKS`,
      },
    };
  }

  if (hintIndex === 1) {
    const second = sortedByTick[1] ?? sortedByTick[0];
    const contourIds = contourIdsFor(second);
    return {
      text: `Check Mic ${second.mic.id} (${second.mic.tick} ticks) next. Ping near where its highlighted tiles overlap Mic ${sortedByTick[0].mic.id} to test for hidden walls.`,
      target: {
        targetIds: [`wrgb-mic-${second.mic.id}`, ...contourIds],
        badge: `HINT - MIC ${second.mic.id}`,
      },
    };
  }

  const pairA = sortedByTick[hintIndex % sortedByTick.length];
  const pairB = sortedByTick[(hintIndex + 1) % sortedByTick.length];
  const unionIds = new Set([`wrgb-mic-${pairA.mic.id}`, `wrgb-mic-${pairB.mic.id}`]);
  for (const id of contourIdsFor(pairA)) unionIds.add(id);
  for (const id of contourIdsFor(pairB)) unionIds.add(id);

  return {
    text: `Compare Mic ${pairA.mic.id} (${pairA.mic.tick} ticks) and Mic ${pairB.mic.id} (${pairB.mic.tick} ticks) around revealed walls, then lock the source when all mics match.`,
    target: {
      targetIds: [...unionIds],
      badge: 'HINT - MATCH',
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
  getFingerprintView,
  mergeUndoState,
});
