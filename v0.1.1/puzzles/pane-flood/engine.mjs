import {
  assertValidDailyId,
  assertValidDifficulty,
} from '../../core/engine-contract.mjs';

const PANE_PATTERNS = Object.freeze([
  Object.freeze({ id: 'teal-hatch', name: 'Teal Hatch', glyph: '/' }),
  Object.freeze({ id: 'gold-dots', name: 'Gold Dots', glyph: 'o' }),
  Object.freeze({ id: 'coral-rings', name: 'Coral Rings', glyph: '()' }),
  Object.freeze({ id: 'slate-grid', name: 'Slate Cross', glyph: '+' }),
  Object.freeze({ id: 'plum-rays', name: 'Plum Rays', glyph: '*' }),
]);

const MAX_PANES = 15;
const MIN_PANES = 3;
const MIN_PALETTE = 3;
const MAX_PALETTE = 5;
const MAX_BFS_STATES = 50_000;
const PACK_CACHE = new Map();

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function popcount(mask) {
  let x = mask >>> 0;
  let count = 0;
  while (x !== 0) {
    x &= x - 1;
    count += 1;
  }
  return count;
}

function polygonArea(points) {
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[(i + 1) % points.length];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2;
}

function computePackHash(pack) {
  const canonical = JSON.stringify({
    id: pack.id,
    viewBox: pack.viewBox,
    originId: pack.originId,
    paletteCount: pack.paletteCount,
    par: pack.par,
    panes: pack.panes.map((p) => ({
      id: p.id,
      pattern: p.pattern,
      points: p.points,
      centroid: p.centroid,
      neighbors: p.neighbors,
    })),
  });
  let hash = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i += 1) {
    hash ^= canonical.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `pf-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function computeInitialComponent(panes, originId) {
  const initialPattern = panes[originId].pattern;
  let mask = 1 << originId;
  const queue = [originId];
  let head = 0;
  while (head < queue.length) {
    const u = queue[head];
    head += 1;
    for (const v of panes[u].neighbors) {
      if ((mask & (1 << v)) === 0 && panes[v].pattern === initialPattern) {
        mask |= 1 << v;
        queue.push(v);
      }
    }
  }
  return { initialMask: mask, initialPattern };
}

function stepFloodMask(index, prevMask, pattern) {
  const queue = [];
  const dist = new Int16Array(index.panes.length).fill(-1);
  for (let i = 0; i < index.panes.length; i += 1) {
    if ((prevMask & (1 << i)) !== 0) {
      dist[i] = 0;
      queue.push(i);
    }
  }

  let nextMask = prevMask;
  const absorbedIds = [];
  const hopById = {};
  let head = 0;

  while (head < queue.length) {
    const u = queue[head];
    head += 1;
    const nextHop = dist[u] + 1;
    for (const v of index.panes[u].neighbors) {
      if ((nextMask & (1 << v)) !== 0) continue;
      if (index.panes[v].pattern !== pattern) continue;
      nextMask |= 1 << v;
      dist[v] = nextHop;
      absorbedIds.push(v);
      hopById[v] = nextHop;
      queue.push(v);
    }
  }

  if (absorbedIds.length === 0) return null;
  return { nextMask, absorbedIds, hopById };
}

function computeBorderInfo(index, floodedMask) {
  const borderPaneIds = [];
  const borderPatternSet = new Set();
  const bordersById = new Uint8Array(index.panes.length);

  for (let i = 0; i < index.panes.length; i += 1) {
    if ((floodedMask & (1 << i)) !== 0) continue;
    const touchesRegion = index.panes[i].neighbors.some((nb) => (floodedMask & (1 << nb)) !== 0);
    if (touchesRegion) {
      bordersById[i] = 1;
      borderPaneIds.push(i);
      borderPatternSet.add(index.panes[i].pattern);
    }
  }

  return {
    bordersById,
    borderPaneIds,
    borderPatterns: [...borderPatternSet].sort((a, b) => a - b),
  };
}

function isConnectedMask(index, mask) {
  if ((mask & (1 << index.originId)) === 0) return false;
  const seen = new Uint8Array(index.panes.length);
  const queue = [index.originId];
  seen[index.originId] = 1;
  let head = 0;
  while (head < queue.length) {
    const u = queue[head];
    head += 1;
    for (const v of index.panes[u].neighbors) {
      if (!seen[v] && (mask & (1 << v)) !== 0) {
        seen[v] = 1;
        queue.push(v);
      }
    }
  }
  return queue.length === popcount(mask);
}

function validateAndIndexPack(pack) {
  const errors = [];
  if (!isPlainObject(pack)) {
    return { errors: ['Pack must be a plain object'], index: null };
  }

  try {
    assertValidDailyId(pack.id, 'pack.id');
  } catch (err) {
    errors.push(err.message);
  }
  try {
    assertValidDifficulty(pack.difficulty, 'pack.difficulty');
  } catch (err) {
    errors.push(err.message);
  }

  if (!Number.isInteger(pack.par) || pack.par <= 0) {
    errors.push('pack.par must be a positive integer');
  }

  if (
    !isPlainObject(pack.viewBox) ||
    typeof pack.viewBox.width !== 'number' ||
    !Number.isFinite(pack.viewBox.width) ||
    pack.viewBox.width <= 0 ||
    typeof pack.viewBox.height !== 'number' ||
    !Number.isFinite(pack.viewBox.height) ||
    pack.viewBox.height <= 0
  ) {
    errors.push('pack.viewBox must have positive finite width and height');
  }

  if (!Number.isInteger(pack.paletteCount) || pack.paletteCount < MIN_PALETTE || pack.paletteCount > MAX_PALETTE) {
    errors.push(`pack.paletteCount must be an integer between ${MIN_PALETTE} and ${MAX_PALETTE}`);
  }

  if (!Array.isArray(pack.panes) || pack.panes.length < MIN_PANES || pack.panes.length > MAX_PANES) {
    errors.push(`pack.panes must contain between ${MIN_PANES} and ${MAX_PANES} panes`);
  }

  if (errors.length > 0) {
    return { errors, index: null };
  }

  const n = pack.panes.length;
  const vbWidth = pack.viewBox.width;
  const vbHeight = pack.viewBox.height;

  if (!Number.isInteger(pack.originId) || pack.originId < 0 || pack.originId >= n) {
    errors.push(`pack.originId must be an integer in 0..${n - 1}`);
  }

  const byId = new Array(n).fill(null);
  const seenIds = new Set();

  for (let i = 0; i < n; i += 1) {
    const raw = pack.panes[i];
    if (!isPlainObject(raw)) {
      errors.push(`panes[${i}] must be a plain object`);
      continue;
    }
    const id = raw.id;
    if (!Number.isInteger(id) || id < 0 || id >= n) {
      errors.push(`panes[${i}].id must be an integer in 0..${n - 1}`);
      continue;
    }
    if (seenIds.has(id)) {
      errors.push(`Duplicate pane id ${id}`);
      continue;
    }
    seenIds.add(id);

    if (!Number.isInteger(raw.pattern) || raw.pattern < 0 || raw.pattern >= pack.paletteCount) {
      errors.push(`Pane ${id} pattern must be an integer in 0..${pack.paletteCount - 1}`);
    }

    let validPoints = [];
    if (!Array.isArray(raw.points) || raw.points.length < 3) {
      errors.push(`Pane ${id} points must contain at least 3 vertices`);
    } else {
      let allPtsOk = true;
      for (const pt of raw.points) {
        if (
          !Array.isArray(pt) ||
          pt.length !== 2 ||
          typeof pt[0] !== 'number' ||
          !Number.isFinite(pt[0]) ||
          typeof pt[1] !== 'number' ||
          !Number.isFinite(pt[1]) ||
          pt[0] < 0 ||
          pt[0] > vbWidth ||
          pt[1] < 0 ||
          pt[1] > vbHeight
        ) {
          allPtsOk = false;
          break;
        }
        validPoints.push(Object.freeze([pt[0], pt[1]]));
      }
      if (!allPtsOk) {
        errors.push(`Pane ${id} points must lie within viewBox [0..${vbWidth}] x [0..${vbHeight}]`);
      } else if (polygonArea(validPoints) <= 1e-6) {
        errors.push(`Pane ${id} polygon must have non-zero area`);
      }
    }

    let centroid = [0, 0];
    if (
      !Array.isArray(raw.centroid) ||
      raw.centroid.length !== 2 ||
      typeof raw.centroid[0] !== 'number' ||
      !Number.isFinite(raw.centroid[0]) ||
      typeof raw.centroid[1] !== 'number' ||
      !Number.isFinite(raw.centroid[1]) ||
      raw.centroid[0] < 0 ||
      raw.centroid[0] > vbWidth ||
      raw.centroid[1] < 0 ||
      raw.centroid[1] > vbHeight
    ) {
      errors.push(`Pane ${id} centroid must be [cx, cy] inside viewBox`);
    } else {
      centroid = [raw.centroid[0], raw.centroid[1]];
    }

    const neighborSet = new Set();
    if (!Array.isArray(raw.neighbors)) {
      errors.push(`Pane ${id} neighbors must be an array`);
    } else {
      for (const nb of raw.neighbors) {
        if (!Number.isInteger(nb) || nb < 0 || nb >= n) {
          errors.push(`Pane ${id} has out-of-bounds neighbor ${String(nb)}`);
        } else if (nb === id) {
          errors.push(`Pane ${id} cannot neighbor itself`);
        } else if (neighborSet.has(nb)) {
          errors.push(`Pane ${id} has duplicate neighbor ${nb}`);
        } else {
          neighborSet.add(nb);
        }
      }
    }

    byId[id] = Object.freeze({
      id,
      pattern: raw.pattern,
      points: Object.freeze(validPoints),
      centroid: Object.freeze(centroid),
      neighbors: Object.freeze([...neighborSet].sort((a, b) => a - b)),
    });
  }

  if (errors.length > 0 || byId.some((p) => p === null)) {
    return { errors, index: null };
  }

  let directedEdges = 0;
  for (let u = 0; u < n; u += 1) {
    directedEdges += byId[u].neighbors.length;
    for (const v of byId[u].neighbors) {
      if (!byId[v].neighbors.includes(u)) {
        errors.push(`Asymmetric adjacency between pane ${u} and pane ${v}`);
      }
    }
  }

  const edgeCount = directedEdges / 2;
  if (n >= 3 && edgeCount > 3 * n - 6) {
    errors.push(`Graph has ${edgeCount} edges, exceeding planar maximum ${3 * n - 6} for ${n} panes`);
  }

  // Connectivity check from originId
  const visited = new Uint8Array(n);
  const queue = [pack.originId];
  visited[pack.originId] = 1;
  let head = 0;
  while (head < queue.length) {
    const u = queue[head];
    head += 1;
    for (const v of byId[u].neighbors) {
      if (!visited[v]) {
        visited[v] = 1;
        queue.push(v);
      }
    }
  }
  if (queue.length !== n) {
    errors.push(`Pane graph is disconnected (${queue.length}/${n} panes reachable from originId ${pack.originId})`);
  }

  const { initialMask, initialPattern } = computeInitialComponent(byId, pack.originId);
  const fullMask = (1 << n) - 1;
  if (initialMask === fullMask) {
    errors.push('Mosaic starts already unified (at least 2 distinct pattern regions required)');
  }

  if (errors.length > 0) {
    return { errors, index: null };
  }

  const takeawayText = typeof pack.takeaway === 'string' && pack.takeaway.trim()
    ? pack.takeaway
    : (typeof pack.conceptSummary === 'string' ? pack.conceptSummary : '');
  const apText = typeof pack.apConnection === 'string' && pack.apConnection.trim()
    ? pack.apConnection
    : (typeof pack.realWorldTieIn === 'string' ? pack.realWorldTieIn : '');
  const conceptText = typeof pack.conceptSummary === 'string' && pack.conceptSummary.trim()
    ? pack.conceptSummary
    : takeawayText;
  const tieInText = typeof pack.realWorldTieIn === 'string' && pack.realWorldTieIn.trim()
    ? pack.realWorldTieIn
    : apText;

  const index = Object.freeze({
    id: pack.id,
    label: typeof pack.label === 'string' && pack.label.trim() ? pack.label.trim() : pack.id,
    date: pack.date ?? null,
    difficulty: pack.difficulty,
    par: pack.par,
    viewBox: Object.freeze({ width: vbWidth, height: vbHeight }),
    originId: pack.originId,
    paletteCount: pack.paletteCount,
    panes: Object.freeze(byId),
    initialMask,
    initialPattern,
    fullMask,
    takeaway: takeawayText,
    apConnection: apText,
    conceptSummary: conceptText,
    realWorldTieIn: tieInText,
    packHash: computePackHash({
      id: pack.id,
      viewBox: { width: vbWidth, height: vbHeight },
      originId: pack.originId,
      paletteCount: pack.paletteCount,
      par: pack.par,
      panes: byId,
    }),
  });

  return { errors, index };
}

function cachePackConfig(pack) {
  const { errors, index } = validateAndIndexPack(pack);
  if (errors.length > 0 || !index) {
    throw new TypeError(`Invalid pack "${pack?.id}": ${errors.join('; ')}`);
  }
  if (!PACK_CACHE.has(index.packHash)) {
    PACK_CACHE.set(index.packHash, index);
  }
  return PACK_CACHE.get(index.packHash);
}

function resolvePackConfig(state, packContext = null) {
  if (packContext) return cachePackConfig(packContext);
  if (state?.packHash && PACK_CACHE.has(state.packHash)) {
    return PACK_CACHE.get(state.packHash);
  }
  return null;
}

function analyzeFloodSearch(index) {
  const startKey = `${index.initialMask}:${index.initialPattern}`;
  const dist = new Map([[startKey, 0]]);
  const pathCount = new Map([[startKey, 1]]);
  const queue = [{ mask: index.initialMask, pattern: index.initialPattern, key: startKey }];

  let head = 0;
  let goalDist = Infinity;
  let optimalCount = 0;
  let truncated = false;

  while (head < queue.length) {
    const cur = queue[head];
    head += 1;
    const curDist = dist.get(cur.key);
    if (curDist >= goalDist) continue;
    const curCount = pathCount.get(cur.key);

    for (let pat = 0; pat < index.paletteCount; pat += 1) {
      if (pat === cur.pattern) continue;
      const step = stepFloodMask(index, cur.mask, pat);
      if (!step) continue;

      const nd = curDist + 1;
      if (step.nextMask === index.fullMask) {
        if (nd < goalDist) {
          goalDist = nd;
          optimalCount = curCount;
        } else if (nd === goalDist) {
          optimalCount += curCount;
        }
        continue;
      }

      if (nd >= goalDist) continue;
      const nk = `${step.nextMask}:${pat}`;
      if (!dist.has(nk)) {
        if (dist.size >= MAX_BFS_STATES) {
          truncated = true;
          continue;
        }
        dist.set(nk, nd);
        pathCount.set(nk, curCount);
        queue.push({ mask: step.nextMask, pattern: pat, key: nk });
      } else if (dist.get(nk) === nd) {
        pathCount.set(nk, pathCount.get(nk) + curCount);
      }
    }
  }

  return {
    reachable: Number.isFinite(goalDist) && optimalCount >= 1,
    truncated,
    optimalPar: Number.isFinite(goalDist) ? goalDist : null,
    optimalCount,
    exploredStates: dist.size,
  };
}

function runDeterministicGreedy(index) {
  let mask = index.initialMask;
  let pattern = index.initialPattern;
  let moves = 0;
  const maxSteps = index.panes.length + 5;

  while (mask !== index.fullMask && moves < maxSteps) {
    let bestPat = -1;
    let bestGain = 0;
    let bestMask = mask;
    for (let pat = 0; pat < index.paletteCount; pat += 1) {
      if (pat === pattern) continue;
      const step = stepFloodMask(index, mask, pat);
      if (step && step.absorbedIds.length > bestGain) {
        bestGain = step.absorbedIds.length;
        bestPat = pat;
        bestMask = step.nextMask;
      }
    }
    if (bestPat < 0) return null;
    mask = bestMask;
    pattern = bestPat;
    moves += 1;
  }

  return mask === index.fullMask ? moves : null;
}

function minGreedyAcrossTies(index, capMoves) {
  let best = capMoves;
  const maxDepth = Math.min(index.panes.length + 2, capMoves);

  function dfs(mask, pattern, depth) {
    if (mask === index.fullMask) {
      if (depth < best) best = depth;
      return;
    }
    if (depth >= best || depth >= maxDepth) return;

    let maxGain = 0;
    const candidates = [];
    for (let pat = 0; pat < index.paletteCount; pat += 1) {
      if (pat === pattern) continue;
      const step = stepFloodMask(index, mask, pat);
      if (!step) continue;
      const gain = step.absorbedIds.length;
      if (gain > maxGain) {
        maxGain = gain;
        candidates.length = 0;
        candidates.push({ pat, nextMask: step.nextMask });
      } else if (gain === maxGain) {
        candidates.push({ pat, nextMask: step.nextMask });
      }
    }
    for (const cand of candidates) {
      dfs(cand.nextMask, cand.pat, depth + 1);
    }
  }

  dfs(index.initialMask, index.initialPattern, 0);
  return best;
}

function sanitizeLastWave(rawWave, index, floodedMask, currentPattern) {
  if (rawWave === null || rawWave === undefined) return null;
  if (!isPlainObject(rawWave)) {
    throw new TypeError('savedState.lastWave must be a plain object or null');
  }
  if (rawWave.pattern !== currentPattern) {
    throw new Error('Snapshot lastWave.pattern does not match currentPattern');
  }
  if (!Array.isArray(rawWave.absorbedIds) || !isPlainObject(rawWave.hopById)) {
    throw new Error('Snapshot lastWave must contain absorbedIds and hopById');
  }
  const absorbedIds = [];
  const seen = new Set();
  const hopById = {};
  for (const rawId of rawWave.absorbedIds) {
    if (!Number.isInteger(rawId) || rawId < 0 || rawId >= index.panes.length) {
      throw new Error('Snapshot lastWave.absorbedIds contains invalid pane id');
    }
    if ((floodedMask & (1 << rawId)) === 0 || (index.initialMask & (1 << rawId)) !== 0) {
      throw new Error('Snapshot lastWave.absorbedIds references non-absorbed pane');
    }
    if (seen.has(rawId)) {
      throw new Error('Snapshot lastWave.absorbedIds contains duplicate pane id');
    }
    const hop = rawWave.hopById[rawId] ?? rawWave.hopById[String(rawId)];
    if (!Number.isInteger(hop) || hop < 1 || hop > index.panes.length) {
      throw new Error('Snapshot lastWave.hopById contains invalid hop distance');
    }
    seen.add(rawId);
    absorbedIds.push(rawId);
    hopById[rawId] = hop;
  }
  return { pattern: currentPattern, absorbedIds, hopById };
}

function sanitizeSavedState(pack, savedState) {
  const index = cachePackConfig(pack);
  if (savedState === null || savedState === undefined) {
    return {
      v: 1,
      packId: index.id,
      packHash: index.packHash,
      currentPattern: index.initialPattern,
      floodedMask: index.initialMask,
      moves: 0,
      solved: false,
      lastWave: null,
    };
  }

  if (!isPlainObject(savedState)) {
    throw new TypeError('savedState must be a plain object');
  }
  if (savedState.packId !== index.id) {
    throw new Error(`Snapshot packId "${savedState.packId}" does not match "${index.id}"`);
  }
  if (typeof savedState.packHash !== 'string' || savedState.packHash !== index.packHash) {
    throw new Error('Snapshot packHash mismatch');
  }

  const currentPattern = savedState.currentPattern;
  if (!Number.isInteger(currentPattern) || currentPattern < 0 || currentPattern >= index.paletteCount) {
    throw new Error('Snapshot currentPattern is invalid');
  }

  const floodedMask = savedState.floodedMask;
  if (
    !Number.isInteger(floodedMask) ||
    floodedMask < 0 ||
    (floodedMask & ~index.fullMask) !== 0 ||
    (floodedMask & index.initialMask) !== index.initialMask
  ) {
    throw new Error('Snapshot floodedMask is invalid');
  }
  if (!isConnectedMask(index, floodedMask)) {
    throw new Error('Snapshot floodedMask is disconnected from origin');
  }

  // Frontier invariant: no bordering unflooded pane can share currentPattern.
  const border = computeBorderInfo(index, floodedMask);
  if (border.borderPatterns.includes(currentPattern)) {
    throw new Error('Snapshot floodedMask leaves matching adjacent panes unabsorbed');
  }

  const moves = savedState.moves;
  if (!Number.isInteger(moves) || moves < 0) {
    throw new Error('Snapshot moves must be a nonnegative integer');
  }
  if (moves === 0 && (floodedMask !== index.initialMask || currentPattern !== index.initialPattern)) {
    throw new Error('Snapshot moves=0 contradicts modified board state');
  }

  const solved = floodedMask === index.fullMask;
  const lastWave = moves === 0
    ? null
    : sanitizeLastWave(savedState.lastWave ?? null, index, floodedMask, currentPattern);

  return {
    v: 1,
    packId: index.id,
    packHash: index.packHash,
    currentPattern,
    floodedMask,
    moves,
    solved,
    lastWave,
  };
}

function buildStatusMessage(index, state) {
  const floodedCount = popcount(state.floodedMask);
  const totalPanes = index.panes.length;
  if (state.solved) {
    const unit = state.moves === 1 ? 'flood' : 'floods';
    return `Window unified in ${state.moves} ${unit}!`;
  }
  if (state.moves === 0 || !state.lastWave) {
    return `Choose a bordering pattern to merge panes from the origin medallion (${floodedCount}/${totalPanes} unified).`;
  }
  const patName = PANE_PATTERNS[state.lastWave.pattern]?.name ?? `Pattern ${state.lastWave.pattern + 1}`;
  const absorbedCount = state.lastWave.absorbedIds.length;
  const paneWord = absorbedCount === 1 ? 'pane' : 'panes';
  return `Merged ${absorbedCount} ${paneWord} into ${patName} (${floodedCount}/${totalPanes} unified).`;
}

function buildShareGrid(index, state) {
  const glyphs = index.panes.map((pane) => {
    const effective = (state.floodedMask & (1 << pane.id)) !== 0 ? state.currentPattern : pane.pattern;
    return PANE_PATTERNS[effective]?.glyph ?? String(effective);
  });
  return glyphs.join('');
}

function buildHintCandidates(index, state) {
  const n = index.panes.length;
  const floodedMask = state.floodedMask;
  const floodedCount = popcount(floodedMask);
  const remaining = n - floodedCount;
  const border = computeBorderInfo(index, floodedMask);
  const oldBorderSet = new Set(border.borderPaneIds);

  const remainingPats = new Set();
  for (let i = 0; i < n; i += 1) {
    if ((floodedMask & (1 << i)) === 0) {
      remainingPats.add(index.panes[i].pattern);
    }
  }

  const evaluated = [];
  for (const pat of border.borderPatterns) {
    const step = stepFloodMask(index, floodedMask, pat);
    if (!step) continue;

    const nextFloodedCount = floodedCount + step.absorbedIds.length;
    const newlyUnlockedPanes = new Set();
    const newlyUnlockedPats = new Set();
    const nextBorderPats = new Set();

    for (let i = 0; i < n; i += 1) {
      if ((step.nextMask & (1 << i)) !== 0) continue;
      const touchesNext = index.panes[i].neighbors.some((nb) => (step.nextMask & (1 << nb)) !== 0);
      if (touchesNext) {
        nextBorderPats.add(index.panes[i].pattern);
        if (!oldBorderSet.has(i)) {
          newlyUnlockedPanes.add(i);
          newlyUnlockedPats.add(index.panes[i].pattern);
        }
      }
    }

    evaluated.push({
      pat,
      name: PANE_PATTERNS[pat]?.name ?? `Pattern ${pat + 1}`,
      directGain: step.absorbedIds.length,
      absorbedIds: step.absorbedIds,
      finishes: nextFloodedCount === n,
      newlyUnlockedCount: newlyUnlockedPanes.size,
      newlyUnlockedPatsCount: newlyUnlockedPats.size,
      nextBorderPatsCount: nextBorderPats.size,
    });
  }

  evaluated.sort(
    (a, b) =>
      Number(b.finishes) - Number(a.finishes) ||
      b.newlyUnlockedCount - a.newlyUnlockedCount ||
      b.newlyUnlockedPatsCount - a.newlyUnlockedPatsCount ||
      b.nextBorderPatsCount - a.nextBorderPatsCount ||
      b.directGain - a.directGain ||
      a.pat - b.pat,
  );

  const candidates = [];
  const top = evaluated[0] ?? null;

  if (top) {
    const targetIds = [`pf-swatch-${top.pat}`, ...top.absorbedIds.map((id) => `pf-pane-${id}`)];
    if (top.finishes) {
      candidates.push({
        text: `Only ${top.name} panes remain — select ${top.name} to unify all ${n} panes!`,
        targetIds,
      });
    } else if (top.newlyUnlockedCount > 0) {
      const paneWord = top.newlyUnlockedCount === 1 ? 'pane' : 'panes';
      const famWord = top.newlyUnlockedPatsCount === 1 ? 'pattern family' : 'pattern families';
      candidates.push({
        text: `${top.name} connects past the current edge into ${top.newlyUnlockedCount} untouched ${paneWord} across ${top.newlyUnlockedPatsCount} ${famWord} — bridge panes open distant wings faster than outer edges.`,
        targetIds,
      });
    } else {
      const paneWord = top.directGain === 1 ? 'pane' : 'panes';
      candidates.push({
        text: `${top.name} merges ${top.directGain} bordering ${paneWord}; ${remaining} unflooded ${remaining === 1 ? 'pane remains' : 'panes remain'}.`,
        targetIds,
      });
    }
  }

  const borderPaneTargets = border.borderPaneIds.map((id) => `pf-pane-${id}`);
  const remFamWord = remainingPats.size === 1 ? 'pattern family' : 'pattern families';
  const borderPatWord = border.borderPatterns.length === 1 ? 'pattern touches' : 'patterns touch';
  candidates.push({
    text: `${remaining} of ${n} panes remain across ${remainingPats.size} ${remFamWord}. ${border.borderPatterns.length} ${borderPatWord} your active region right now.`,
    targetIds: borderPaneTargets,
  });

  for (let i = 1; i < evaluated.length; i += 1) {
    const alt = evaluated[i];
    const targetIds = [`pf-swatch-${alt.pat}`, ...alt.absorbedIds.map((id) => `pf-pane-${id}`)];
    const paneWord = alt.directGain === 1 ? 'pane' : 'panes';
    candidates.push({
      text: `${alt.name} merges ${alt.directGain} bordering ${paneWord} and opens ${alt.newlyUnlockedCount} new downstream ${alt.newlyUnlockedCount === 1 ? 'pane' : 'panes'}.`,
      targetIds,
    });
  }

  return candidates;
}

function init(pack, savedState = null) {
  return sanitizeSavedState(pack, savedState);
}

function applyAction(state, action, packContext = null) {
  if (!isPlainObject(state) || !isPlainObject(action)) {
    return { state, accepted: false, effects: ['invalid-action'], telemetryEvent: null };
  }
  const index = resolvePackConfig(state, packContext);
  if (!index) {
    throw new Error(`Pack "${state.packId}" not found for applyAction`);
  }
  if (state.solved) {
    return {
      state,
      accepted: false,
      reason: 'already-solved',
      effects: ['already-solved'],
      telemetryEvent: null,
    };
  }
  if (action.type !== 'FLOOD') {
    return { state, accepted: false, effects: ['unknown-action'], telemetryEvent: null };
  }

  const pattern = action.pattern;
  if (!Number.isInteger(pattern) || pattern < 0 || pattern >= index.paletteCount) {
    return {
      state,
      accepted: false,
      reason: 'invalid-pattern',
      effects: ['invalid-pattern'],
      telemetryEvent: null,
    };
  }
  if (pattern === state.currentPattern) {
    return {
      state,
      accepted: false,
      reason: 'same-pattern',
      effects: ['same-pattern'],
      telemetryEvent: null,
    };
  }

  const step = stepFloodMask(index, state.floodedMask, pattern);
  if (!step) {
    return {
      state,
      accepted: false,
      reason: 'no-adjacent-panes',
      effects: ['no-adjacent-panes'],
      telemetryEvent: null,
    };
  }

  const nextMoves = state.moves + 1;
  const solved = step.nextMask === index.fullMask;
  const floodedCount = popcount(step.nextMask);

  const nextState = {
    v: 1,
    packId: index.id,
    packHash: index.packHash,
    currentPattern: pattern,
    floodedMask: step.nextMask,
    moves: nextMoves,
    solved,
    lastWave: {
      pattern,
      absorbedIds: step.absorbedIds,
      hopById: step.hopById,
    },
  };

  const effects = ['flood'];
  if (solved) effects.push('solved');

  return {
    state: nextState,
    accepted: true,
    undoable: true,
    effects,
    telemetryEvent: {
      event: 'action',
      detail: {
        type: 'FLOOD',
        value: pattern,
        moves: nextMoves,
        filled: floodedCount,
        solved,
      },
    },
  };
}

function getView(state, packContext = null) {
  const index = resolvePackConfig(state, packContext);
  if (!index) {
    throw new Error(`Pack "${state?.packId}" not found for getView`);
  }

  const border = computeBorderInfo(index, state.floodedMask);
  const hopById = state.lastWave?.hopById ?? null;
  const absorbedSet = new Set(state.lastWave?.absorbedIds ?? []);
  const floodedCount = popcount(state.floodedMask);
  const solved = Boolean(state.solved);

  const panes = index.panes.map((pane) => {
    const flooded = (state.floodedMask & (1 << pane.id)) !== 0;
    const newlyAbsorbed = absorbedSet.has(pane.id);
    const waveHop = newlyAbsorbed && hopById ? (hopById[pane.id] ?? null) : null;
    return {
      id: pane.id,
      points: pane.points.map(([x, y]) => [x, y]),
      centroid: [pane.centroid[0], pane.centroid[1]],
      neighbors: [...pane.neighbors],
      pattern: pane.pattern,
      effectivePattern: flooded ? state.currentPattern : pane.pattern,
      flooded,
      bordersRegion: border.bordersById[pane.id] === 1,
      newlyAbsorbed,
      waveHop,
    };
  });

  const lastWave = state.lastWave
    ? {
        pattern: state.lastWave.pattern,
        absorbedIds: [...state.lastWave.absorbedIds],
        hopById: { ...state.lastWave.hopById },
      }
    : null;

  return {
    packId: index.id,
    label: index.label,
    difficulty: index.difficulty,
    viewBox: { width: index.viewBox.width, height: index.viewBox.height },
    originId: index.originId,
    paletteCount: index.paletteCount,
    patterns: PANE_PATTERNS.slice(0, index.paletteCount).map((p) => ({ ...p })),
    currentPattern: state.currentPattern,
    moves: state.moves,
    par: index.par,
    floodedCount,
    totalPanes: index.panes.length,
    solved,
    complete: solved,
    borderPatterns: border.borderPatterns,
    panes,
    lastWave,
    statusMessage: buildStatusMessage(index, state),
  };
}

function getFingerprintView(view) {
  if (!isPlainObject(view)) return null;
  return {
    packId: typeof view.packId === 'string' ? view.packId : '',
    currentPattern: Number.isInteger(view.currentPattern) ? view.currentPattern : 0,
    floodedCount: Number.isInteger(view.floodedCount) ? view.floodedCount : 0,
    moves: Number.isInteger(view.moves) ? view.moves : 0,
    solved: Boolean(view.solved),
  };
}

function getResult(state, packContext = null) {
  const index = resolvePackConfig(state, packContext);
  if (!index) {
    throw new Error(`Pack "${state?.packId}" not found for getResult`);
  }
  const solved = Boolean(state.solved);
  const floodedCount = popcount(state.floodedMask);
  const totalPanes = index.panes.length;
  const shareGrid = buildShareGrid(index, state);
  const unit = state.moves === 1 ? 'flood' : 'floods';
  const badge = solved ? (state.moves <= index.par ? '✨' : '🟡') : '⬜';
  const shareStrip = `🔷 Pane Flood · ${index.label} · ${floodedCount}/${totalPanes} panes · ${state.moves}/${index.par} ${unit} ${badge}`;

  return {
    complete: solved,
    solved,
    score: state.moves,
    par: index.par,
    metricLabel: 'floods',
    shareStrip,
    shareGrid,
    takeaway: index.takeaway,
    apConnection: index.apConnection,
    conceptSummary: index.conceptSummary,
    realWorldTieIn: index.realWorldTieIn,
  };
}

function getProgress(state, packContext = null) {
  const index = resolvePackConfig(state, packContext);
  if (!index) {
    throw new Error(`Pack "${state?.packId}" not found for getProgress`);
  }
  return {
    value: popcount(state.floodedMask),
    max: index.panes.length,
    moves: state.moves,
    par: index.par,
    solved: Boolean(state.solved),
  };
}

function getHint(state, hintIndex = 0, packContext = null) {
  if (!isPlainObject(state)) return null;
  const index = resolvePackConfig(state, packContext);
  if (!index || state.solved) return null;

  const step = Number.isInteger(hintIndex) && hintIndex >= 0 ? hintIndex : 0;
  const candidates = buildHintCandidates(index, state);
  if (candidates.length === 0) return null;
  const picked = candidates[step % candidates.length];
  return {
    text: picked.text,
    target: { targetIds: picked.targetIds },
  };
}

function getHintTarget(state, hintIndex = 0, packContext = null) {
  const hint = getHint(state, hintIndex, packContext);
  return hint ? hint.target : null;
}

function validatePack(pack) {
  const { errors, index } = validateAndIndexPack(pack);
  if (errors.length > 0 || !index) {
    return {
      valid: false,
      unique: false,
      solutionMode: 'unique-optimum',
      optimalCount: 0,
      par: Number.isInteger(pack?.par) && pack.par > 0 ? pack.par : null,
      greedyMoves: null,
      nonTrivialDecoys: false,
      errors,
    };
  }

  const search = analyzeFloodSearch(index);
  if (search.truncated) {
    errors.push(`Search limit (${MAX_BFS_STATES}) exceeded before proving optimal par`);
  } else if (!search.reachable || search.optimalCount < 1) {
    errors.push('No flood sequence unifies all panes from originId');
  } else if (search.optimalPar !== index.par) {
    errors.push(`pack.par (${index.par}) does not match exact optimal flood depth (${search.optimalPar})`);
  }

  const greedyMoves = runDeterministicGreedy(index);
  const initBorder = computeBorderInfo(index, index.initialMask);
  let greedyFails = false;
  if (search.reachable && !search.truncated && search.optimalPar !== null) {
    const worstCaseGreedy = minGreedyAcrossTies(index, search.optimalPar + 2);
    greedyFails = greedyMoves !== null && greedyMoves > search.optimalPar && worstCaseGreedy > search.optimalPar;
  }

  if (index.difficulty >= 2 && search.reachable && !search.truncated && !greedyFails) {
    errors.push(
      `Greedy largest-absorption solves difficulty ${index.difficulty} pack in ${greedyMoves} move(s) (must exceed par ${search.optimalPar})`,
    );
  }

  if (index.difficulty === 1 && initBorder.borderPatterns.length < 2) {
    errors.push('Starter pack must present at least 2 bordering pattern choices from origin');
  }

  const nonTrivialDecoys =
    search.reachable &&
    !search.truncated &&
    initBorder.borderPatterns.length >= 2 &&
    (index.difficulty < 2 || greedyFails);

  return {
    valid: errors.length === 0,
    unique: search.optimalCount === 1,
    solutionMode: 'unique-optimum',
    optimalCount: search.optimalCount,
    par: search.optimalPar ?? index.par,
    greedyMoves,
    nonTrivialDecoys,
    errors,
  };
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
