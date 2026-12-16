import { assertValidDailyId, assertValidDifficulty } from '../../core/engine-contract.mjs';

const DIRS = Object.freeze(['N', 'S', 'E', 'W']);

const DIR_DELTAS = Object.freeze({
  N: Object.freeze({ dr: -1, dc: 0, axis: 'v', label: 'North', arrow: '\u2191', btnId: 'ics-tilt-N' }),
  S: Object.freeze({ dr: 1, dc: 0, axis: 'v', label: 'South', arrow: '\u2193', btnId: 'ics-tilt-S' }),
  E: Object.freeze({ dr: 0, dc: 1, axis: 'h', label: 'East', arrow: '\u2192', btnId: 'ics-tilt-E' }),
  W: Object.freeze({ dr: 0, dc: -1, axis: 'h', label: 'West', arrow: '\u2190', btnId: 'ics-tilt-W' }),
});

const CLOCKWISE_CYCLES = Object.freeze([
  Object.freeze(['N', 'E', 'S', 'W']),
  Object.freeze(['E', 'S', 'W', 'N']),
  Object.freeze(['S', 'W', 'N', 'E']),
  Object.freeze(['W', 'N', 'E', 'S']),
]);

const PACK_CACHE = new Map();

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function posKey(r, c) {
  return `${r},${c}`;
}

function hashString(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `ics-${(hash >>> 0).toString(16).padStart(8, '0')}`;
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

function parsePoint(raw, label, rows, cols) {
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
  if (!Number.isInteger(r) || r < 0 || r >= rows || !Number.isInteger(c) || c < 0 || c >= cols) {
    throw new RangeError(`${label} (${String(r)},${String(c)}) is outside ${rows}x${cols} board`);
  }
  return Object.freeze({ r, c });
}

function sortPegCoords(pegs) {
  return pegs.slice().sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
}

function normalizePackConfig(pack) {
  if (!isPlainObject(pack)) {
    throw new TypeError('Ice Cafe Slide pack must be a plain object');
  }
  assertValidDailyId(pack.id, 'pack.id');
  assertValidDifficulty(pack.difficulty, 'pack.difficulty');

  const rows = pack.rows;
  const cols = pack.cols;
  if (!Number.isInteger(rows) || rows < 3 || rows > 8 || !Number.isInteger(cols) || cols < 3 || cols > 8) {
    throw new RangeError('pack.rows and pack.cols must be integers between 3 and 8');
  }
  if (!Number.isInteger(pack.pegLimit) || pack.pegLimit < 1 || pack.pegLimit > 4) {
    throw new RangeError('pack.pegLimit must be an integer between 1 and 4');
  }
  if (typeof pack.par !== 'number' || !Number.isInteger(pack.par) || pack.par <= 0) {
    throw new TypeError('pack.par must be a positive integer');
  }

  const start = parsePoint(pack.start, 'pack.start', rows, cols);
  const goal = parsePoint(pack.goal, 'pack.goal', rows, cols);
  if (start.r === goal.r && start.c === goal.c) {
    throw new Error('pack.start cannot sit on pack.goal');
  }

  if (!Array.isArray(pack.stars) || pack.stars.length < 1 || pack.stars.length > 10) {
    throw new TypeError('pack.stars must be an array of 1 to 10 coordinates');
  }
  if (!Array.isArray(pack.obstacles)) {
    throw new TypeError('pack.obstacles must be an array');
  }

  const occupied = new Set([posKey(start.r, start.c), posKey(goal.r, goal.c)]);
  const stars = [];
  for (let i = 0; i < pack.stars.length; i += 1) {
    const pt = parsePoint(pack.stars[i], `pack.stars[${i}]`, rows, cols);
    const k = posKey(pt.r, pt.c);
    if (occupied.has(k)) {
      throw new Error(`Star (${pt.r},${pt.c}) overlaps start, goal, or another star`);
    }
    occupied.add(k);
    stars.push(pt);
  }

  const obsKeys = new Set();
  const obstacles = [];
  for (let i = 0; i < pack.obstacles.length; i += 1) {
    const pt = parsePoint(pack.obstacles[i], `pack.obstacles[${i}]`, rows, cols);
    const k = posKey(pt.r, pt.c);
    if (occupied.has(k)) {
      throw new Error(`Obstacle (${pt.r},${pt.c}) overlaps start, goal, star, or another obstacle`);
    }
    occupied.add(k);
    obsKeys.add(k);
    obstacles.push(pt);
  }
  obstacles.sort((a, b) => (a.r - b.r) || (a.c - b.c));

  const obsGrid = new Uint8Array(rows * cols);
  for (const o of obstacles) {
    obsGrid[o.r * cols + o.c] = 1;
  }

  const starIndexByCell = new Int8Array(rows * cols);
  starIndexByCell.fill(-1);
  for (let i = 0; i < stars.length; i += 1) {
    starIndexByCell[stars[i].r * cols + stars[i].c] = i;
  }

  const openCells = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (!occupied.has(posKey(r, c))) {
        openCells.push(Object.freeze([r, c]));
      }
    }
  }
  if (openCells.length < pack.pegLimit) {
    throw new Error(`Not enough open ice tiles (${openCells.length}) for pegLimit=${pack.pegLimit}`);
  }

  const structural = {
    id: pack.id,
    rows,
    cols,
    pegLimit: pack.pegLimit,
    par: pack.par,
    start,
    goal,
    stars,
    obstacles,
  };
  const packHash = hashString(JSON.stringify(structural));

  const takeaway = String(pack.takeaway ?? pack.conceptSummary ?? '');
  const apConnection = String(pack.apConnection ?? pack.realWorldTieIn ?? '');

  const config = Object.freeze({
    id: pack.id,
    label: String(pack.label ?? pack.id),
    date: pack.date ?? null,
    difficulty: pack.difficulty,
    par: pack.par,
    rows,
    cols,
    pegLimit: pack.pegLimit,
    start,
    goal,
    stars: Object.freeze(stars),
    obstacles: Object.freeze(obstacles),
    obsKeys,
    blockedPegKeys: occupied,
    obsGrid,
    starIndexByCell,
    fullStarMask: (1 << stars.length) - 1,
    openCells: Object.freeze(openCells),
    takeaway,
    apConnection,
    packHash,
  });

  return { packHash, config };
}

function cachePackConfig(pack) {
  const { packHash, config } = normalizePackConfig(pack);
  if (!PACK_CACHE.has(packHash)) {
    PACK_CACHE.set(packHash, config);
  }
  return PACK_CACHE.get(packHash);
}

function resolvePackConfig(state, packContext = null) {
  if (packContext) return cachePackConfig(packContext);
  if (state?.packHash && PACK_CACHE.has(state.packHash)) {
    return PACK_CACHE.get(state.packHash);
  }
  return null;
}

function buildPegGrid(config, pegs) {
  const pegGrid = new Uint8Array(config.rows * config.cols);
  for (let i = 0; i < pegs.length; i += 1) {
    const [pr, pc] = pegs[i];
    pegGrid[pr * config.cols + pc] = 1;
  }
  return pegGrid;
}

function slideMug(config, pegGrid, startR, startC, dir) {
  const delta = DIR_DELTAS[dir];
  if (!delta) return null;
  const { dr, dc } = delta;
  const { rows, cols, obsGrid } = config;
  let r = startR;
  let c = startC;
  const path = [{ r, c }];
  let stopper = null;

  while (true) {
    const nr = r + dr;
    const nc = c + dc;
    if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) {
      stopper = { kind: 'wall', r: nr, c: nc };
      break;
    }
    const idx = nr * cols + nc;
    if (obsGrid[idx]) {
      stopper = { kind: 'obstacle', r: nr, c: nc };
      break;
    }
    if (pegGrid[idx]) {
      stopper = { kind: 'peg', r: nr, c: nc };
      break;
    }
    r = nr;
    c = nc;
    path.push({ r, c });
  }

  return {
    moved: r !== startR || c !== startC,
    r,
    c,
    path,
    stopper,
  };
}

function simulateTiltStep(config, pegGrid, r, c, starsMask, dir) {
  const res = slideMug(config, pegGrid, r, c, dir);
  if (!res || !res.moved) {
    return {
      accepted: false,
      r,
      c,
      starsMask,
      path: [{ r, c }],
      passedStars: [],
      collectedStar: null,
      stopper: res?.stopper ?? null,
    };
  }

  const passedStars = [];
  for (let i = 1; i < res.path.length - 1; i += 1) {
    const cell = res.path[i];
    const starIdx = config.starIndexByCell[cell.r * config.cols + cell.c];
    if (starIdx >= 0 && (starsMask & (1 << starIdx)) === 0) {
      passedStars.push({ r: cell.r, c: cell.c });
    }
  }

  let nextMask = starsMask;
  let collectedStar = null;
  const endStarIdx = config.starIndexByCell[res.r * config.cols + res.c];
  if (endStarIdx >= 0 && (starsMask & (1 << endStarIdx)) === 0) {
    nextMask |= 1 << endStarIdx;
    collectedStar = { r: res.r, c: res.c };
  }

  return {
    accepted: true,
    r: res.r,
    c: res.c,
    starsMask: nextMask,
    path: res.path,
    passedStars,
    collectedStar,
    stopper: res.stopper,
  };
}

function bfsForPegGrid(config, pegGrid, fromR, fromC, fromMask, { maxDepth = Infinity } = {}) {
  const { rows, cols, fullStarMask, goal, starIndexByCell } = config;
  const numMasks = fullStarMask + 1;
  const numCells = rows * cols;
  const totalStates = numCells * numMasks;

  if (fromR === goal.r && fromC === goal.c && fromMask === fullStarMask) {
    return { reachable: true, par: 0, tilts: [], goalIdx: -1, dist: null, numMasks };
  }

  const dist = new Int16Array(totalStates);
  dist.fill(-1);
  const parentState = new Int32Array(totalStates);
  parentState.fill(-1);
  const parentDir = new Int8Array(totalStates);
  parentDir.fill(-1);

  const startIdx = (fromR * cols + fromC) * numMasks + fromMask;
  dist[startIdx] = 0;

  const queue = new Int32Array(totalStates);
  let head = 0;
  let tail = 0;
  queue[tail++] = startIdx;

  let goalIdx = -1;
  const goalCell = goal.r * cols + goal.c;

  while (head < tail) {
    const cur = queue[head++];
    const curDist = dist[cur];
    if (curDist >= maxDepth) continue;

    const mask = cur % numMasks;
    const cell = (cur - mask) / numMasks;
    const c = cell % cols;
    const r = (cell - c) / cols;

    for (let dIdx = 0; dIdx < 4; dIdx += 1) {
      const dir = DIRS[dIdx];
      const delta = DIR_DELTAS[dir];
      const dr = delta.dr;
      const dc = delta.dc;
      let nr = r;
      let nc = c;
      while (true) {
        const tr = nr + dr;
        const tc = nc + dc;
        if (tr < 0 || tr >= rows || tc < 0 || tc >= cols) break;
        const tidx = tr * cols + tc;
        if (config.obsGrid[tidx] || pegGrid[tidx]) break;
        nr = tr;
        nc = tc;
      }
      if (nr === r && nc === c) continue;

      const nCell = nr * cols + nc;
      let nMask = mask;
      const sIdx = starIndexByCell[nCell];
      if (sIdx >= 0) nMask |= 1 << sIdx;

      const nextIdx = nCell * numMasks + nMask;
      if (dist[nextIdx] === -1) {
        dist[nextIdx] = curDist + 1;
        parentState[nextIdx] = cur;
        parentDir[nextIdx] = dIdx;
        if (nCell === goalCell && nMask === fullStarMask) {
          goalIdx = nextIdx;
          break;
        }
        queue[tail++] = nextIdx;
      }
    }
    if (goalIdx !== -1) break;
  }

  if (goalIdx === -1) {
    return { reachable: false, par: null, tilts: [], goalIdx: -1, dist, numMasks };
  }

  const tilts = [];
  let cursor = goalIdx;
  while (cursor !== startIdx) {
    tilts.push(DIRS[parentDir[cursor]]);
    cursor = parentState[cursor];
  }
  tilts.reverse();

  return {
    reachable: true,
    par: dist[goalIdx],
    tilts,
    goalIdx,
    dist,
    numMasks,
  };
}

function encodePegAxesMask(pegCoords, pegAxes) {
  let mask = 0;
  for (let i = 0; i < pegCoords.length; i += 1) {
    const rec = pegAxes.get(posKey(pegCoords[i][0], pegCoords[i][1]));
    if (rec?.h) mask |= 1 << (i * 2);
    if (rec?.v) mask |= 1 << (i * 2 + 1);
  }
  return mask;
}

function hasPerpendicularPegHitOnOptimalPaths(config, pegCoords, bfsRes) {
  if (!bfsRes.reachable || bfsRes.par <= 0) return false;
  const pegGrid = buildPegGrid(config, pegCoords);
  const { cols, start, goal, fullStarMask, starIndexByCell } = config;
  const numMasks = bfsRes.numMasks;
  const dist = bfsRes.dist;
  const targetPar = bfsRes.par;

  const hitsByPeg = new Map(pegCoords.map(([pr, pc]) => [posKey(pr, pc), { h: false, v: false }]));
  const seenStates = new Set();
  let foundPerpPath = false;

  const checkWinPath = (r, c, mask, depth, pegAxes) => {
    if (foundPerpPath) return;
    if (depth === targetPar) {
      if (r === goal.r && c === goal.c && mask === fullStarMask) {
        for (const axes of pegAxes.values()) {
          if (axes.h && axes.v) {
            foundPerpPath = true;
            return;
          }
        }
      }
      return;
    }
    const curCell = r * cols + c;
    const curIdx = curCell * numMasks + mask;
    if (dist[curIdx] !== depth) return;

    const memoKey = `${curIdx}:${encodePegAxesMask(pegCoords, pegAxes)}`;
    if (seenStates.has(memoKey)) return;
    seenStates.add(memoKey);

    for (let dIdx = 0; dIdx < 4; dIdx += 1) {
      const dir = DIRS[dIdx];
      const res = slideMug(config, pegGrid, r, c, dir);
      if (!res.moved) continue;

      let nMask = mask;
      const sIdx = starIndexByCell[res.r * cols + res.c];
      if (sIdx >= 0) nMask |= 1 << sIdx;
      const nIdx = (res.r * cols + res.c) * numMasks + nMask;
      const validNext = depth + 1 === targetPar
        ? (res.r === goal.r && res.c === goal.c && nMask === fullStarMask)
        : (dist[nIdx] === depth + 1);
      if (!validNext) continue;

      let prevAxis = null;
      let hitPegKey = null;
      const axis = DIR_DELTAS[dir].axis;
      if (res.stopper.kind === 'peg') {
        hitPegKey = posKey(res.stopper.r, res.stopper.c);
        const rec = pegAxes.get(hitPegKey);
        if (rec) {
          prevAxis = rec[axis];
          rec[axis] = true;
        }
      }

      checkWinPath(res.r, res.c, nMask, depth + 1, pegAxes);

      if (hitPegKey && prevAxis !== null) {
        pegAxes.get(hitPegKey)[axis] = prevAxis;
      }
      if (foundPerpPath) return;
    }
  };

  checkWinPath(start.r, start.c, 0, 0, hitsByPeg);
  return foundPerpPath;
}

function testClockwiseSweep(config, pegGrid) {
  const { rows, cols, start, goal, fullStarMask, starIndexByCell } = config;
  const numMasks = fullStarMask + 1;
  const totalCycleStates = rows * cols * numMasks * 4;
  const seen = new Uint8Array(totalCycleStates);

  for (const cycle of CLOCKWISE_CYCLES) {
    seen.fill(0);
    let r = start.r;
    let c = start.c;
    let mask = 0;
    let step = 0;

    while (true) {
      const phase = step & 3;
      const visitKey = ((r * cols + c) * numMasks + mask) * 4 + phase;
      if (seen[visitKey]) break;
      seen[visitKey] = 1;

      const res = slideMug(config, pegGrid, r, c, cycle[phase]);
      if (res.moved) {
        r = res.r;
        c = res.c;
        const sIdx = starIndexByCell[r * cols + c];
        if (sIdx >= 0) mask |= 1 << sIdx;
        if (r === goal.r && c === goal.c && mask === fullStarMask) {
          return true;
        }
      }
      step += 1;
    }
  }
  return false;
}

function findOptimalPegSolution(packOrConfig) {
  const config = isPlainObject(packOrConfig) && packOrConfig.obsGrid instanceof Uint8Array
    ? packOrConfig
    : normalizePackConfig(packOrConfig).config;

  const emptyGrid = new Uint8Array(config.rows * config.cols);
  const zeroRes = bfsForPegGrid(config, emptyGrid, config.start.r, config.start.c, 0);
  const zeroPegSolvable = zeroRes.reachable;

  let underPegSolvable = false;
  const open = config.openCells;
  for (let k = 1; k < config.pegLimit && !underPegSolvable; k += 1) {
    const chosen = [];
    const searchUnder = (startIdx) => {
      if (underPegSolvable) return;
      if (chosen.length === k) {
        const pegGrid = buildPegGrid(config, chosen);
        const res = bfsForPegGrid(config, pegGrid, config.start.r, config.start.c, 0);
        if (res.reachable) underPegSolvable = true;
        return;
      }
      const need = k - chosen.length;
      for (let i = startIdx; i <= open.length - need; i += 1) {
        chosen.push(open[i]);
        searchUnder(i + 1);
        chosen.pop();
      }
    };
    searchUnder(0);
  }

  const allSolvable = [];
  let clockwiseSweepSolvesAny = false;

  const chosen = [];
  const searchExact = (startIdx) => {
    if (chosen.length === config.pegLimit) {
      const pegGrid = buildPegGrid(config, chosen);
      if (!clockwiseSweepSolvesAny && testClockwiseSweep(config, pegGrid)) {
        clockwiseSweepSolvesAny = true;
      }
      const res = bfsForPegGrid(config, pegGrid, config.start.r, config.start.c, 0);
      if (res.reachable) {
        allSolvable.push({
          pegs: sortPegCoords(chosen.map(([pr, pc]) => [pr, pc])),
          par: res.par,
          tilts: res.tilts,
          bfsRes: res,
        });
      }
      return;
    }
    const need = config.pegLimit - chosen.length;
    for (let i = startIdx; i <= open.length - need; i += 1) {
      chosen.push(open[i]);
      searchExact(i + 1);
      chosen.pop();
    }
  };
  searchExact(0);

  let bestMinTilts = null;
  for (const sol of allSolvable) {
    if (bestMinTilts === null || sol.par < bestMinTilts) {
      bestMinTilts = sol.par;
    }
  }

  const optimalPegSets = bestMinTilts === null
    ? []
    : allSolvable.filter((sol) => sol.par === bestMinTilts);

  let perpendicularPegHit = null;
  if (optimalPegSets.length > 0) {
    const primary = optimalPegSets[0];
    perpendicularPegHit = hasPerpendicularPegHitOnOptimalPaths(config, primary.pegs, primary.bfsRes);
  }

  return {
    zeroPegSolvable,
    underPegSolvable,
    bestMinTilts,
    optimalPegSets,
    allSolvableCount: allSolvable.length,
    perpendicularPegHit,
    clockwiseSweepFails: !clockwiseSweepSolvesAny,
  };
}

function validatePack(pack) {
  const errors = [];
  let config;
  try {
    config = normalizePackConfig(pack).config;
  } catch (error) {
    return {
      valid: false,
      unique: false,
      solutionMode: 'unique-solution',
      optimalCount: 0,
      par: null,
      nonTrivialDecoys: false,
      errors: [error.message],
    };
  }

  const analysis = findOptimalPegSolution(config);
  if (analysis.zeroPegSolvable) {
    errors.push('Pack is solvable with 0 bumper pegs');
  }
  if (analysis.underPegSolvable) {
    errors.push(`Pack is solvable using fewer than pegLimit=${config.pegLimit} pegs`);
  }

  const optimalCount = analysis.optimalPegSets.length;
  if (optimalCount === 0 || analysis.bestMinTilts === null) {
    errors.push(`No ${config.pegLimit}-peg placement solves the pack`);
  } else {
    if (optimalCount > 1) {
      errors.push(`Expected 1 unique optimal peg placement, found ${optimalCount}`);
    }
    if (analysis.bestMinTilts !== config.par) {
      errors.push(`pack.par (${config.par}) does not match shortest tilt length (${analysis.bestMinTilts})`);
    }
  }

  if (config.difficulty >= 2 && analysis.perpendicularPegHit !== true) {
    errors.push('Difficulty >= 2 requires at least one peg hit from two perpendicular directions');
  }

  if (config.difficulty >= 3 && !analysis.clockwiseSweepFails) {
    errors.push('Difficulty >= 3 must defeat clockwise sweep tilt macros');
  }

  const unique = optimalCount === 1;
  const nonTrivialDecoys =
    !analysis.zeroPegSolvable &&
    !analysis.underPegSolvable &&
    optimalCount === 1 &&
    analysis.bestMinTilts === config.par &&
    (config.difficulty < 2 || analysis.perpendicularPegHit === true) &&
    (config.difficulty < 3 || analysis.clockwiseSweepFails);

  return {
    valid: errors.length === 0,
    unique,
    solutionMode: 'unique-solution',
    optimalCount,
    par: analysis.bestMinTilts,
    nonTrivialDecoys,
    zeroPegSolvable: analysis.zeroPegSolvable,
    underPegSolvable: analysis.underPegSolvable,
    perpendicularPegHit: analysis.perpendicularPegHit,
    clockwiseSweepFails: analysis.clockwiseSweepFails,
    solvableSubsetCount: analysis.allSolvableCount,
    errors,
  };
}

function sanitizeLastMove(raw, config) {
  if (raw === null || raw === undefined) return null;
  if (!isPlainObject(raw)) {
    throw new TypeError('Snapshot lastMove must be a plain object or null');
  }
  if (!DIRS.includes(raw.dir)) {
    throw new TypeError('Snapshot lastMove.dir is invalid');
  }
  const from = parsePoint(raw.from, 'lastMove.from', config.rows, config.cols);
  const to = parsePoint(raw.to, 'lastMove.to', config.rows, config.cols);
  const validStoppers = new Set(['wall', 'obstacle', 'peg']);
  if (!validStoppers.has(raw.stopperKind)) {
    throw new TypeError('Snapshot lastMove.stopperKind is invalid');
  }
  let stopperCell = null;
  if (raw.stopperKind === 'wall') {
    if (raw.stopperCell !== null && raw.stopperCell !== undefined) {
      throw new TypeError('Snapshot lastMove.stopperCell must be null for wall');
    }
  } else {
    const sc = parsePoint(raw.stopperCell, 'lastMove.stopperCell', config.rows, config.cols);
    stopperCell = [sc.r, sc.c];
  }
  return {
    dir: raw.dir,
    from: [from.r, from.c],
    to: [to.r, to.c],
    stopperKind: raw.stopperKind,
    stopperCell,
    passedStar: Boolean(raw.passedStar),
    collectedNow: Boolean(raw.collectedNow),
  };
}

function init(pack, savedState = null) {
  const config = cachePackConfig(pack);

  if (savedState !== null && savedState !== undefined) {
    if (!isPlainObject(savedState)) {
      throw new TypeError('Saved state must be a plain object');
    }
    if (savedState.packId !== config.id) {
      throw new Error(`Snapshot packId "${savedState.packId}" does not match "${config.id}"`);
    }
    if (typeof savedState.packHash !== 'string' || savedState.packHash !== config.packHash) {
      throw new Error('Snapshot packHash does not match current pack');
    }

    if (!Number.isInteger(savedState.r) || !Number.isInteger(savedState.c)) {
      throw new TypeError('Snapshot mug coordinates must be integers');
    }
    if (
      savedState.r < 0 ||
      savedState.r >= config.rows ||
      savedState.c < 0 ||
      savedState.c >= config.cols ||
      config.obsGrid[savedState.r * config.cols + savedState.c]
    ) {
      throw new Error('Snapshot mug position is out of bounds or on an obstacle');
    }

    if (!Array.isArray(savedState.pegs) || savedState.pegs.length > config.pegLimit) {
      throw new Error('Snapshot pegs array is invalid or exceeds pegLimit');
    }

    const seenPegs = new Set();
    const pegs = [];
    for (let i = 0; i < savedState.pegs.length; i += 1) {
      const pt = parsePoint(savedState.pegs[i], `savedState.pegs[${i}]`, config.rows, config.cols);
      const k = posKey(pt.r, pt.c);
      if (config.blockedPegKeys.has(k) || seenPegs.has(k) || (pt.r === savedState.r && pt.c === savedState.c)) {
        throw new Error(`Snapshot peg (${pt.r},${pt.c}) is on an invalid or occupied cell`);
      }
      seenPegs.add(k);
      pegs.push([pt.r, pt.c]);
    }

    const tilts = savedState.tilts === undefined ? 0 : savedState.tilts;
    if (!Number.isInteger(tilts) || tilts < 0) {
      throw new Error('Snapshot tilts must be a nonnegative integer');
    }

    const starsMask = savedState.starsMask === undefined ? 0 : savedState.starsMask;
    if (!Number.isInteger(starsMask) || starsMask < 0 || starsMask > config.fullStarMask) {
      throw new Error('Snapshot starsMask is invalid');
    }

    if (tilts === 0 && (savedState.r !== config.start.r || savedState.c !== config.start.c || starsMask !== 0)) {
      throw new Error('Snapshot initial position/stars mismatch for tiltCount=0');
    }

    let normalizedMask = starsMask;
    const onStarIdx = config.starIndexByCell[savedState.r * config.cols + savedState.c];
    if (tilts > 0 && onStarIdx >= 0) {
      normalizedMask |= 1 << onStarIdx;
    }

    const solved =
      tilts > 0 &&
      savedState.r === config.goal.r &&
      savedState.c === config.goal.c &&
      normalizedMask === config.fullStarMask;

    const lastMove = sanitizeLastMove(savedState.lastMove ?? null, config);

    return {
      v: 1,
      packId: config.id,
      packHash: config.packHash,
      r: savedState.r,
      c: savedState.c,
      pegs: sortPegCoords(pegs),
      starsMask: normalizedMask,
      tilts,
      solved,
      lastMove,
    };
  }

  return {
    v: 1,
    packId: config.id,
    packHash: config.packHash,
    r: config.start.r,
    c: config.start.c,
    pegs: [],
    starsMask: 0,
    tilts: 0,
    solved: false,
    lastMove: null,
  };
}

function parseTileCoords(action, config) {
  let r = action.r;
  let c = action.c;
  if ((!Number.isInteger(r) || !Number.isInteger(c)) && typeof action.cellId === 'string') {
    const m = /^(\d+),(\d+)$/.exec(action.cellId.trim());
    if (m) {
      r = Number(m[1]);
      c = Number(m[2]);
    }
  }
  if (!Number.isInteger(r) || !Number.isInteger(c)) return null;
  if (r < 0 || r >= config.rows || c < 0 || c >= config.cols) return null;
  return { r, c };
}

function applyAction(state, action, packContext = null) {
  if (!isPlainObject(state) || !isPlainObject(action)) {
    return { state, accepted: false, effects: ['invalid-action'], telemetryEvent: null };
  }
  const config = resolvePackConfig(state, packContext);
  if (!config) {
    throw new Error(`Pack "${state.packId}" not found for applyAction`);
  }

  if (state.solved) {
    return { state, accepted: false, reason: 'already-solved', effects: ['already-solved'], telemetryEvent: null };
  }

  if (action.type === 'PLACE_PEG' || action.type === 'REMOVE_PEG') {
    if (state.tilts > 0) {
      return {
        state,
        accepted: false,
        reason: 'locked-after-tilt',
        effects: ['locked-after-tilt'],
        telemetryEvent: null,
      };
    }

    const pt = parseTileCoords(action, config);
    if (!pt) {
      return {
        state,
        accepted: false,
        reason: 'out-of-bounds',
        effects: ['out-of-bounds'],
        telemetryEvent: null,
      };
    }

    const existingIdx = state.pegs.findIndex(([pr, pc]) => pr === pt.r && pc === pt.c);

    if (action.type === 'REMOVE_PEG') {
      if (existingIdx === -1) {
        return {
          state,
          accepted: false,
          reason: 'no-peg',
          effects: ['no-peg'],
          telemetryEvent: null,
        };
      }
      const nextPegs = state.pegs.filter((_, idx) => idx !== existingIdx);
      const nextState = {
        ...state,
        pegs: nextPegs.map(([pr, pc]) => [pr, pc]),
      };
      return {
        state: nextState,
        accepted: true,
        undoable: true,
        effects: ['remove-peg'],
        telemetryEvent: {
          event: 'action',
          detail: {
            type: 'REMOVE_PEG',
            placed: false,
            active: false,
            cellId: posKey(pt.r, pt.c),
            pinsUsed: nextPegs.length,
          },
        },
      };
    }

    // PLACE_PEG toggles off if already present
    if (existingIdx !== -1) {
      const nextPegs = state.pegs.filter((_, idx) => idx !== existingIdx);
      const nextState = {
        ...state,
        pegs: nextPegs.map(([pr, pc]) => [pr, pc]),
      };
      return {
        state: nextState,
        accepted: true,
        undoable: true,
        effects: ['remove-peg'],
        telemetryEvent: {
          event: 'action',
          detail: {
            type: 'PLACE_PEG',
            placed: false,
            active: false,
            cellId: posKey(pt.r, pt.c),
            pinsUsed: nextPegs.length,
          },
        },
      };
    }

    if (config.blockedPegKeys.has(posKey(pt.r, pt.c))) {
      return {
        state,
        accepted: false,
        reason: 'blocked-tile',
        effects: ['invalid-peg-tile'],
        telemetryEvent: null,
      };
    }

    if (state.pegs.length >= config.pegLimit) {
      return {
        state,
        accepted: false,
        reason: 'peg-limit',
        effects: ['peg-limit'],
        telemetryEvent: null,
      };
    }

    const nextPegs = sortPegCoords([...state.pegs.map(([pr, pc]) => [pr, pc]), [pt.r, pt.c]]);
    const nextState = {
      ...state,
      pegs: nextPegs,
    };
    return {
      state: nextState,
      accepted: true,
      undoable: true,
      effects: ['place-peg'],
      telemetryEvent: {
        event: 'action',
        detail: {
          type: 'PLACE_PEG',
          placed: true,
          active: true,
          cellId: posKey(pt.r, pt.c),
          pinsUsed: nextPegs.length,
        },
      },
    };
  }

  if (action.type === 'TILT') {
    const dir = typeof action.dir === 'string' ? action.dir : '';
    if (!DIR_DELTAS[dir]) {
      return {
        state,
        accepted: false,
        reason: 'invalid-direction',
        effects: ['invalid-direction'],
        telemetryEvent: null,
      };
    }

    const pegGrid = buildPegGrid(config, state.pegs);
    const sim = simulateTiltStep(config, pegGrid, state.r, state.c, state.starsMask, dir);
    if (!sim.accepted) {
      return {
        state,
        accepted: false,
        reason: 'blocked',
        effects: ['blocked'],
        telemetryEvent: null,
      };
    }

    const nextTilts = state.tilts + 1;
    const solved =
      sim.r === config.goal.r &&
      sim.c === config.goal.c &&
      sim.starsMask === config.fullStarMask;

    const lastMove = {
      dir,
      from: [state.r, state.c],
      to: [sim.r, sim.c],
      stopperKind: sim.stopper.kind,
      stopperCell: sim.stopper.kind === 'wall' ? null : [sim.stopper.r, sim.stopper.c],
      passedStar: sim.passedStars.length > 0,
      collectedNow: sim.collectedStar !== null,
    };

    const nextState = {
      ...state,
      r: sim.r,
      c: sim.c,
      pegs: state.pegs.map(([pr, pc]) => [pr, pc]),
      starsMask: sim.starsMask,
      tilts: nextTilts,
      solved,
      lastMove,
    };

    const effects = [
      'tilt',
      `stop-${sim.stopper.kind}`,
      ...(sim.passedStars.length > 0 ? ['passed-star'] : []),
      ...(sim.collectedStar ? ['star-collected'] : []),
      ...(solved ? ['solved'] : []),
      {
        type: 'SLIDE_TRACE',
        dir,
        from: { r: state.r, c: state.c },
        to: { r: sim.r, c: sim.c },
        path: sim.path,
        passedStars: sim.passedStars,
        collectedStar: sim.collectedStar,
        stopper: sim.stopper,
        solved,
      },
    ];

    return {
      state: nextState,
      accepted: true,
      undoable: true,
      effects,
      telemetryEvent: {
        event: 'action',
        detail: {
          type: 'TILT',
          dir,
          moves: nextTilts,
          pinsUsed: state.pegs.length,
          matchedCount: popcount(sim.starsMask),
          solved,
        },
      },
    };
  }

  return { state, accepted: false, reason: 'unknown-action', effects: ['unknown-action'], telemetryEvent: null };
}

function buildStatusMessage(config, state, collectedCount) {
  if (state.solved) {
    const starPhrase = config.stars.length === 1 ? 'the star' : `all ${config.stars.length} stars`;
    return `Mug docked cleanly on the serving mat with ${starPhrase}!`;
  }
  if (state.tilts === 0) {
    const remaining = config.pegLimit - state.pegs.length;
    if (state.pegs.length === 0) {
      return `Tap open ice to drop up to ${config.pegLimit} bumper peg${config.pegLimit === 1 ? '' : 's'}, then tilt N/S/E/W.`;
    }
    if (remaining > 0) {
      return `${state.pegs.length} of ${config.pegLimit} bumper peg${state.pegs.length === 1 ? '' : 's'} placed (${remaining} left), or tilt to slide.`;
    }
    return config.pegLimit === 1
      ? 'Bumper peg set - tilt N/S/E/W to launch the mug.'
      : `All ${config.pegLimit} bumper pegs set - tilt N/S/E/W to launch the mug.`;
  }
  const starsLeft = config.stars.length - collectedCount;
  if (state.lastMove?.passedStar) {
    return `Slid past an uncollected star! Only stopping on a coaster lights it up (${collectedCount}/${config.stars.length} lit).`;
  }
  if (state.lastMove?.collectedNow) {
    if (starsLeft === 0) {
      return config.stars.length === 1
        ? 'The star is lit! Glide onto the serving mat to finish.'
        : `All ${config.stars.length} stars lit! Glide onto the serving mat to finish.`;
    }
    return `Star coaster collected (${collectedCount}/${config.stars.length})! ${starsLeft} more to light before docking.`;
  }
  const dirLabel = DIR_DELTAS[state.lastMove?.dir]?.label ?? 'across the ice';
  const stopWord =
    state.lastMove?.stopperKind === 'peg'
      ? 'bumper peg'
      : state.lastMove?.stopperKind === 'obstacle'
        ? 'counter'
        : 'rim';
  return `Glided ${dirLabel} and stopped against the ${stopWord} (${collectedCount}/${config.stars.length} stars).`;
}

function getView(state, packContext = null) {
  const config = resolvePackConfig(state, packContext);
  if (!config) {
    throw new Error(`Pack "${state.packId}" not found for getView`);
  }
  const stars = config.stars.map((s, idx) => ({
    r: s.r,
    c: s.c,
    collected: (state.starsMask & (1 << idx)) !== 0,
  }));
  const collectedCount = stars.filter((s) => s.collected).length;
  const solved = Boolean(state.solved);

  return {
    packId: config.id,
    label: config.label,
    date: config.date,
    rows: config.rows,
    cols: config.cols,
    pegLimit: config.pegLimit,
    pegs: state.pegs.map(([r, c]) => ({ r, c })),
    pegsRemaining: Math.max(0, config.pegLimit - state.pegs.length),
    mug: { r: state.r, c: state.c },
    start: { r: config.start.r, c: config.start.c },
    goal: { r: config.goal.r, c: config.goal.c },
    stars,
    obstacles: config.obstacles.map((o) => ({ r: o.r, c: o.c })),
    tiltCount: state.tilts,
    par: config.par,
    phase: state.tilts === 0 ? 'place' : 'slide',
    canEditPegs: state.tilts === 0 && !solved,
    ...(solved ? { canUndo: false } : {}),
    solved,
    complete: solved,
    lastMove: state.lastMove
      ? {
          dir: state.lastMove.dir,
          from: [...state.lastMove.from],
          to: [...state.lastMove.to],
          stopperKind: state.lastMove.stopperKind,
          stopperCell: state.lastMove.stopperCell ? [...state.lastMove.stopperCell] : null,
          passedStar: Boolean(state.lastMove.passedStar),
          collectedNow: Boolean(state.lastMove.collectedNow),
        }
      : null,
    hintTarget: null,
    statusMessage: buildStatusMessage(config, state, collectedCount),
  };
}

function getFingerprintView(view) {
  if (!view || typeof view !== 'object') return null;
  const starsCollected = Array.isArray(view.stars)
    ? view.stars.filter((s) => Boolean(s?.collected)).length
    : 0;
  return {
    packId: view.packId ?? null,
    mug: view.mug ? `${view.mug.r},${view.mug.c}` : null,
    pegs: Array.isArray(view.pegs) ? view.pegs.map((p) => `${p.r},${p.c}`) : [],
    starsCollected,
    tiltCount: Number.isInteger(view.tiltCount) ? view.tiltCount : 0,
    solved: Boolean(view.solved),
  };
}

function getResult(state, packContext = null) {
  const config = resolvePackConfig(state, packContext);
  if (!config) {
    throw new Error(`Pack "${state.packId}" not found for getResult`);
  }
  const solved = Boolean(state.solved);
  const starsLit = popcount(state.starsMask);
  const starTrack = config.stars
    .map((_, idx) => ((state.starsMask & (1 << idx)) !== 0 ? '\u2605' : '\u2606'))
    .join('');
  const badge = solved ? (state.tilts <= config.par ? '\u2605' : '\u25cf') : '\u25cb';
  const shareGrid = `${starTrack}${solved ? ' \u2192 \u2615' : ''} (${starsLit}/${config.stars.length})`;
  const shareStrip = `Ice Cafe Slide \u00b7 ${config.label} \u00b7 ${shareGrid} \u00b7 tilts ${state.tilts}/${config.par} \u00b7 pegs ${state.pegs.length}/${config.pegLimit} ${badge}`;

  return {
    complete: solved,
    solved,
    score: state.tilts,
    par: config.par,
    metricLabel: 'tilts',
    shareStrip,
    shareGrid,
    takeaway: config.takeaway,
    apConnection: config.apConnection,
    conceptSummary: config.takeaway,
    realWorldTieIn: config.apConnection,
  };
}

function getProgress(state, packContext = null) {
  const config = resolvePackConfig(state, packContext);
  if (!config) {
    throw new Error(`Pack "${state.packId}" not found for getProgress`);
  }
  const solved = Boolean(state.solved);
  const collected = popcount(state.starsMask);
  return {
    value: collected + (solved ? 1 : 0),
    max: config.stars.length + 1,
    moves: state.tilts,
    pinsUsed: state.pegs.length,
    solved,
  };
}

function isValidOpenIceCell(config, pegSet, r, c) {
  if (r < 0 || r >= config.rows || c < 0 || c >= config.cols) return false;
  const k = posKey(r, c);
  return !config.blockedPegKeys.has(k) && !pegSet.has(k);
}

function collectStarStopperCandidates(config, state) {
  const pegSet = new Set(state.pegs.map(([r, c]) => posKey(r, c)));
  const unlit = config.stars.filter((_, idx) => (state.starsMask & (1 << idx)) === 0);
  const focusStars = unlit.length > 0 ? unlit : config.stars;
  const seen = new Set();
  const primary = [];

  const pushCandidate = (list, r, c, anchor) => {
    const k = posKey(r, c);
    if (seen.has(k) || !isValidOpenIceCell(config, pegSet, r, c)) return;
    seen.add(k);
    list.push({ r, c, anchor });
  };

  for (const star of focusStars) {
    for (const dir of DIRS) {
      const { dr, dc } = DIR_DELTAS[dir];
      const sr = star.r + dr;
      const sc = star.c + dc;
      const ar = star.r - dr;
      const ac = star.c - dc;
      const approachOpen =
        ar >= 0 &&
        ar < config.rows &&
        ac >= 0 &&
        ac < config.cols &&
        config.obsGrid[ar * config.cols + ac] === 0;
      if (approachOpen) {
        pushCandidate(primary, sr, sc, star);
      }
    }
  }
  if (primary.length > 0) return primary;

  const secondary = [];
  for (const star of focusStars) {
    for (const dir of DIRS) {
      const { dr, dc } = DIR_DELTAS[dir];
      pushCandidate(secondary, star.r + dr, star.c + dc, star);
    }
  }
  for (const dir of DIRS) {
    const { dr, dc } = DIR_DELTAS[dir];
    pushCandidate(secondary, config.goal.r + dr, config.goal.c + dc, config.goal);
  }
  if (secondary.length > 0) return secondary;

  for (const [r, c] of config.openCells) {
    pushCandidate(secondary, r, c, focusStars[0] ?? config.goal);
  }
  return secondary;
}

/**
 * Strictly solution-blind live hint generator.
 * Inspects ONLY visible local board geometry, uncollected stars, and the player's
 * already-placed pegs in state.pegs. Never reads hidden solutions, never runs global
 * BFS over the player's pegs, and never emits global solvability verdicts or next tilts.
 */
function getHint(state, hintIndex = 0, packContext = null) {
  if (!Number.isInteger(hintIndex) || hintIndex < 0) return null;
  const config = resolvePackConfig(state, packContext);
  if (!config || state.solved) return null;

  if (state.lastMove?.passedStar) {
    if (hintIndex % 2 === 0) {
      return {
        text: 'The mug slid straight past an uncollected star without stopping - only coming to a full rest collects a star. Tap Undo back to placement to set a peg just beyond it.',
        target: {
          targetIds: ['daily-undo-btn'],
          badge: 'HINT \u00b7 STOP RULE',
        },
      };
    }
    return {
      text: 'Once you tilt the tray, placed pegs lock for the run. Use Undo or Reset to adjust your bumper pegs before sliding again.',
      target: {
        targetIds: ['daily-undo-btn', 'daily-reset-btn'],
        badge: 'HINT \u00b7 ADJUST PEGS',
      },
    };
  }

  if (state.tilts === 0 && state.pegs.length < config.pegLimit) {
    const candidates = collectStarStopperCandidates(config, state);
    const cand = candidates.length > 0 ? candidates[hintIndex % candidates.length] : null;
    const mode = hintIndex % 3;

    if (mode === 0 && cand) {
      const cellId = `ic-cell-${cand.r}-${cand.c}`;
      const remaining = config.pegLimit - state.pegs.length;
      const text = state.pegs.length === 0
        ? `Stars only light up when the mug stops on them. Check an open ice tile beside a star's open lane (such as row ${cand.r + 1}, column ${cand.c + 1}) to place a bumper peg (up to ${config.pegLimit}).`
        : `You still have ${remaining} bumper peg${remaining === 1 ? '' : 's'} left (${state.pegs.length}/${config.pegLimit} placed). Try placing a stopper on an open ice tile beside an unlit star's lane, such as row ${cand.r + 1}, column ${cand.c + 1}.`;
      return {
        text,
        target: {
          cell: { r: cand.r, c: cand.c },
          targetIds: [cellId],
          badge: state.pegs.length === 0 ? 'HINT \u00b7 PLACE PEG' : 'HINT \u00b7 ADD PEG',
        },
      };
    }

    if (mode === 1 && cand) {
      const cellId = `ic-cell-${cand.r}-${cand.c}`;
      const anchor = cand.anchor ?? config.stars[0];
      return {
        text: `Look along the open lane past row ${anchor.r + 1}, column ${anchor.c + 1}: if no fixed counter sits directly beyond it, a bumper peg on an open ice tile like row ${cand.r + 1}, column ${cand.c + 1} can stop the mug on target.`,
        target: {
          cell: { r: cand.r, c: cand.c },
          targetIds: [cellId],
          badge: 'HINT \u00b7 STAR STOP',
        },
      };
    }

    return {
      text: config.difficulty >= 2 || config.pegLimit >= 2
        ? 'A single bumper peg can catch perpendicular slides from two sides (for example North/South and East/West) to set up both a star stop and a dock.'
        : 'Once you tilt the board, placed pegs lock for the run - use Undo or Reset anytime to reposition your peg.',
      target: {
        targetIds: [],
        badge: 'HINT \u00b7 REBOUND',
      },
    };
  }

  if (state.tilts === 0) {
    if (hintIndex % 2 === 0) {
      return {
        text: 'Your bumper pegs are set - tilt North, South, East, or West to test your route, or tap a placed peg to move it before sliding.',
        target: {
          targetIds: DIRS.map((d) => DIR_DELTAS[d].btnId),
          badge: 'HINT \u00b7 TILT',
        },
      };
    }
    return {
      text: 'Remember the stop rule: the mug glides until a rim, counter, or bumper peg stops it, and only coming to a full rest on a star lights it.',
      target: {
        targetIds: [],
        badge: 'HINT \u00b7 STOP RULE',
      },
    };
  }

  if (hintIndex % 2 === 0) {
    const text = state.starsMask === config.fullStarMask
      ? 'Every star coaster is lit! Line up a stop on the serving mat, or tap Undo or Reset if you want to adjust your bumper pegs.'
      : 'Remember: only coming to a full stop on a star lights it up. If your current route misses a coaster or the mat, tap Undo or Reset to adjust your pegs.';
    return {
      text,
      target: {
        targetIds: ['daily-undo-btn', 'daily-reset-btn'],
        badge: 'HINT \u00b7 UNDO',
      },
    };
  }

  return {
    text: 'Placed pegs stay locked while sliding. Tap Undo to step back, or Reset to clear the board and try a different peg spot.',
    target: {
      targetIds: ['daily-undo-btn', 'daily-reset-btn'],
      badge: 'HINT \u00b7 ADJUST PEGS',
    },
  };
}

function getHintTarget(state, hintIndex = 0, packContext = null) {
  const hint = getHint(state, hintIndex, packContext);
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
});


