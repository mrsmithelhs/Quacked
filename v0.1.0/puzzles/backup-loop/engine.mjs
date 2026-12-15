import { assertValidDailyId } from '../../core/engine-contract.mjs';

const PACK_CACHE = new Map();
const CELL_KEY_PATTERN = /^(\d+),(\d+)$/;
const EDGE_KEY_PATTERN = /^(\d+),(\d+)-(\d+),(\d+)$/;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function cellKey(r, c) {
  return `${r},${c}`;
}

function parseCellKey(raw) {
  if (typeof raw !== 'string') return null;
  const m = CELL_KEY_PATTERN.exec(raw.trim());
  if (!m) return null;
  return { r: Number(m[1]), c: Number(m[2]) };
}

function parsePointTuple(raw) {
  if (Array.isArray(raw) && raw.length === 2 && Number.isInteger(raw[0]) && Number.isInteger(raw[1])) {
    return { r: raw[0], c: raw[1] };
  }
  if (isPlainObject(raw) && Number.isInteger(raw.r) && Number.isInteger(raw.c)) {
    return { r: raw.r, c: raw.c };
  }
  return null;
}

function canonicalEdgeKey(r1, c1, r2, c2) {
  const firstFirst = r1 < r2 || (r1 === r2 && c1 < c2);
  const ar = firstFirst ? r1 : r2;
  const ac = firstFirst ? c1 : c2;
  const br = firstFirst ? r2 : r1;
  const bc = firstFirst ? c2 : c1;
  return `${ar},${ac}-${br},${bc}`;
}

function edgeDomId(a, b) {
  return `bl-edge-${a.r}-${a.c}--${b.r}-${b.c}`;
}

function parseEdgeKey(raw) {
  if (typeof raw !== 'string') return null;
  const m = EDGE_KEY_PATTERN.exec(raw.trim());
  if (!m) return null;
  const r1 = Number(m[1]);
  const c1 = Number(m[2]);
  const r2 = Number(m[3]);
  const c2 = Number(m[4]);
  if (Math.abs(r1 - r2) + Math.abs(c1 - c2) !== 1) return null;
  const firstFirst = r1 < r2 || (r1 === r2 && c1 < c2);
  const a = firstFirst ? { r: r1, c: c1 } : { r: r2, c: c2 };
  const b = firstFirst ? { r: r2, c: c2 } : { r: r1, c: c1 };
  return {
    id: `${a.r},${a.c}-${b.r},${b.c}`,
    a,
    b,
    orientation: a.r === b.r ? 'h' : 'v',
  };
}

function computePackHash(pack) {
  const canonical = JSON.stringify({
    id: pack.id,
    rows: pack.rows,
    cols: pack.cols,
    hub: pack.hub,
    booths: pack.booths,
    prelaid: pack.prelaid,
    blocked: pack.blocked,
    budget: pack.budget,
    par: pack.par,
  });
  let hash = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i += 1) {
    hash ^= canonical.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `bl-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function validateAndIndexPack(pack) {
  const errors = [];
  if (!isPlainObject(pack)) {
    return { errors: ['Pack must be an object'], index: null };
  }
  try {
    assertValidDailyId(pack.id, 'pack.id');
  } catch (err) {
    errors.push(err.message);
  }
  if (!Number.isInteger(pack.rows) || pack.rows < 2 || pack.rows > 8) {
    errors.push('pack.rows must be an integer between 2 and 8');
  }
  if (!Number.isInteger(pack.cols) || pack.cols < 2 || pack.cols > 8) {
    errors.push('pack.cols must be an integer between 2 and 8');
  }
  if (Number.isInteger(pack.rows) && Number.isInteger(pack.cols) && pack.rows * pack.cols > 36) {
    errors.push('pack grid size (rows * cols) must not exceed 36');
  }
  if (!Number.isInteger(pack.budget) || pack.budget < 1) {
    errors.push('pack.budget must be a positive integer');
  }
  if (!Number.isInteger(pack.par) || pack.par < 1 || pack.par > pack.budget) {
    errors.push('pack.par must be a positive integer <= pack.budget');
  }

  const hubPt = parsePointTuple(pack.hub);
  if (!hubPt || hubPt.r < 1 || hubPt.r > (pack.rows ?? 0) || hubPt.c < 1 || hubPt.c > (pack.cols ?? 0)) {
    errors.push('pack.hub must be a valid 1-indexed coordinate inside the grid');
  }
  if (!Array.isArray(pack.booths) || pack.booths.length < 2) {
    errors.push('pack.booths must contain at least 2 booths');
  }
  if (!Array.isArray(pack.prelaid)) {
    errors.push('pack.prelaid must be an array');
  }
  if (!Array.isArray(pack.blocked)) {
    errors.push('pack.blocked must be an array');
  }
  if (errors.length > 0) {
    return { errors, index: null };
  }

  const rows = pack.rows;
  const cols = pack.cols;
  const occupied = new Map();
  const hubKey = cellKey(hubPt.r, hubPt.c);
  occupied.set(hubKey, 'hub');

  const booths = [];
  const boothIds = new Set();
  for (const rawBooth of pack.booths) {
    if (!isPlainObject(rawBooth) || typeof rawBooth.id !== 'string' || !rawBooth.id.trim()) {
      errors.push('Each booth must have a non-empty string id');
      continue;
    }
    const id = rawBooth.id.trim();
    if (boothIds.has(id)) {
      errors.push(`Duplicate booth id "${id}"`);
      continue;
    }
    if (!Number.isInteger(rawBooth.r) || !Number.isInteger(rawBooth.c) || rawBooth.r < 1 || rawBooth.r > rows || rawBooth.c < 1 || rawBooth.c > cols) {
      errors.push(`Booth "${id}" has out-of-bounds coordinates`);
      continue;
    }
    const k = cellKey(rawBooth.r, rawBooth.c);
    if (occupied.has(k)) {
      errors.push(`Booth "${id}" overlaps ${occupied.get(k)} at (${k})`);
      continue;
    }
    occupied.set(k, `booth ${id}`);
    boothIds.add(id);
    booths.push({
      id,
      r: rawBooth.r,
      c: rawBooth.c,
      name: typeof rawBooth.name === 'string' && rawBooth.name.trim() ? rawBooth.name.trim() : `Booth ${id}`,
    });
  }

  const prelaid = [];
  for (const rawPt of pack.prelaid) {
    const pt = parsePointTuple(rawPt);
    if (!pt || pt.r < 1 || pt.r > rows || pt.c < 1 || pt.c > cols) {
      errors.push(`Pre-laid cable ${JSON.stringify(rawPt)} is out of bounds`);
      continue;
    }
    const k = cellKey(pt.r, pt.c);
    if (occupied.has(k)) {
      errors.push(`Pre-laid cable overlaps ${occupied.get(k)} at (${k})`);
      continue;
    }
    occupied.set(k, 'prelaid');
    prelaid.push(pt);
  }

  const blocked = [];
  const blockedSet = new Set();
  for (const rawPt of pack.blocked) {
    const pt = parsePointTuple(rawPt);
    if (!pt || pt.r < 1 || pt.r > rows || pt.c < 1 || pt.c > cols) {
      errors.push(`Blocked tile ${JSON.stringify(rawPt)} is out of bounds`);
      continue;
    }
    const k = cellKey(pt.r, pt.c);
    if (occupied.has(k)) {
      errors.push(`Blocked tile overlaps ${occupied.get(k)} at (${k})`);
      continue;
    }
    occupied.set(k, 'blocked');
    blockedSet.add(k);
    blocked.push(pt);
  }

  if (errors.length > 0) {
    return { errors, index: null };
  }

  const N = rows * cols;
  const toIdx = (r, c) => (r - 1) * cols + (c - 1);
  const toRC = (u) => ({ r: Math.floor(u / cols) + 1, c: (u % cols) + 1 });
  const toKey = (u) => {
    const r = Math.floor(u / cols) + 1;
    const c = (u % cols) + 1;
    return `${r},${c}`;
  };

  const adj = Array.from({ length: N }, (_, u) => {
    const { r, c } = toRC(u);
    const out = [];
    if (r > 1) out.push(u - cols);
    if (r < rows) out.push(u + cols);
    if (c > 1) out.push(u - 1);
    if (c < cols) out.push(u + 1);
    return out;
  });

  const nonBlockedDegree = (r, c) => {
    let deg = 0;
    for (const v of adj[toIdx(r, c)]) {
      if (!blockedSet.has(toKey(v))) deg += 1;
    }
    return deg;
  };
  if (nonBlockedDegree(hubPt.r, hubPt.c) < 2) {
    errors.push('Main Hub must have at least 2 unblocked neighboring tiles');
  }
  for (const b of booths) {
    if (nonBlockedDegree(b.r, b.c) < 2) {
      errors.push(`Booth ${b.id} must have at least 2 unblocked neighboring tiles`);
    }
  }

  const baseActive = new Uint8Array(N);
  const hubIdx = toIdx(hubPt.r, hubPt.c);
  baseActive[hubIdx] = 1;
  const boothIdxs = [];
  const boothIdByIdx = new Map();
  const boothMask = new Uint8Array(N);
  for (const b of booths) {
    const bi = toIdx(b.r, b.c);
    baseActive[bi] = 1;
    boothIdxs.push(bi);
    boothIdByIdx.set(bi, b.id);
    boothMask[bi] = 1;
  }
  const prelaidSet = new Set();
  for (const p of prelaid) {
    const pi = toIdx(p.r, p.c);
    baseActive[pi] = 1;
    prelaidSet.add(cellKey(p.r, p.c));
  }

  const openCells = [];
  const openSet = new Set();
  for (let r = 1; r <= rows; r += 1) {
    for (let c = 1; c <= cols; c += 1) {
      const k = cellKey(r, c);
      if (!occupied.has(k)) {
        const u = toIdx(r, c);
        openCells.push({ r, c, key: k, idx: u });
        openSet.add(k);
      }
    }
  }

  return {
    errors,
    index: {
      id: pack.id,
      label: pack.label ?? pack.id,
      rows,
      cols,
      N,
      hub: hubPt,
      hubKey,
      hubIdx,
      booths,
      boothIdxs,
      boothIdByIdx,
      boothMask,
      prelaid,
      prelaidSet,
      blocked,
      blockedSet,
      openCells,
      openSet,
      baseActive,
      adj,
      toIdx,
      toRC,
      toKey,
      budget: pack.budget,
      par: pack.par,
      takeaway: pack.takeaway ?? '',
      apConnection: pack.apConnection ?? '',
      packHash: computePackHash(pack),
    },
  };
}

function cachePackConfig(pack) {
  const hash = computePackHash(pack);
  if (!PACK_CACHE.has(hash)) {
    const { errors, index } = validateAndIndexPack(pack);
    if (errors.length > 0 || !index) {
      throw new TypeError(`Invalid pack "${pack?.id}": ${errors.join('; ')}`);
    }
    PACK_CACHE.set(hash, Object.freeze(index));
  }
  return PACK_CACHE.get(hash);
}

function resolvePackConfig(state, packContext = null, packById = null) {
  if (packContext) return cachePackConfig(packContext);
  if (state?.packHash && PACK_CACHE.has(state.packHash)) {
    return PACK_CACHE.get(state.packHash);
  }
  const fallbackPack = packById?.get(state?.packId);
  if (fallbackPack) return cachePackConfig(fallbackPack);
  return null;
}

function evalActiveFast(index, active) {
  const { N, hubIdx, boothIdxs, boothMask, adj } = index;
  const disc = new Int16Array(N).fill(-1);
  const low = new Int16Array(N);
  let timer = 0;
  let weakBridges = 0;

  function dfs(u, p) {
    disc[u] = timer;
    low[u] = timer;
    timer += 1;
    let bCount = boothMask[u];
    for (const v of adj[u]) {
      if (!active[v] || v === p) continue;
      if (disc[v] === -1) {
        const childBooths = dfs(v, u);
        bCount += childBooths;
        if (low[v] < low[u]) low[u] = low[v];
        if (low[v] > disc[u] && childBooths > 0) {
          weakBridges += 1;
        }
      } else if (disc[v] < low[u]) {
        low[u] = disc[v];
      }
    }
    return bCount;
  }

  const boothsReached = dfs(hubIdx, -1);
  const allConnected = boothsReached === boothIdxs.length;
  return {
    allConnected,
    resilient: allConnected && weakBridges === 0,
    weakBridges,
  };
}

function evaluateNetworkDetailed(index, cableKeys) {
  const { N, hubIdx, booths, boothIdByIdx, baseActive, adj, toIdx, toRC, toKey } = index;
  const active = baseActive.slice();
  for (const k of cableKeys) {
    const pt = parseCellKey(k);
    if (pt) active[toIdx(pt.r, pt.c)] = 1;
  }

  // BFS from hub for reachability and step ordering
  const dist = new Int16Array(N).fill(-1);
  const queue = [hubIdx];
  dist[hubIdx] = 0;
  let head = 0;
  while (head < queue.length) {
    const u = queue[head];
    head += 1;
    for (const v of adj[u]) {
      if (active[v] && dist[v] === -1) {
        dist[v] = dist[u] + 1;
        queue.push(v);
      }
    }
  }

  const poweredBoothIds = [];
  const unpluggedBooths = [];
  for (const b of booths) {
    const bi = toIdx(b.r, b.c);
    if (dist[bi] !== -1) {
      poweredBoothIds.push(b.id);
    } else {
      unpluggedBooths.push({ id: b.id, r: b.r, c: b.c });
    }
  }

  // Tarjan DFS from hub to find weak bridges and exact severed booth sets
  const disc = new Int16Array(N).fill(-1);
  const low = new Int16Array(N);
  let timer = 0;
  const weakEdgeMap = new Map();

  function dfs(u, parent) {
    disc[u] = timer;
    low[u] = timer;
    timer += 1;
    const subBooths = [];
    const ownBooth = boothIdByIdx.get(u);
    if (ownBooth) subBooths.push(ownBooth);

    for (const v of adj[u]) {
      if (!active[v] || v === parent) continue;
      if (disc[v] === -1) {
        const childBooths = dfs(v, u);
        for (const bid of childBooths) subBooths.push(bid);
        if (low[v] < low[u]) low[u] = low[v];
        if (low[v] > disc[u] && childBooths.length > 0) {
          const pU = toRC(u);
          const pV = toRC(v);
          const eKey = canonicalEdgeKey(pU.r, pU.c, pV.r, pV.c);
          weakEdgeMap.set(eKey, [...childBooths].sort());
        }
      } else if (disc[v] < low[u]) {
        low[u] = disc[v];
      }
    }
    return subBooths;
  }

  dfs(hubIdx, -1);

  const activeEdges = [];
  for (let u = 0; u < N; u += 1) {
    if (!active[u]) continue;
    const { r, c } = toRC(u);
    if (c < index.cols && active[u + 1]) {
      const eKey = canonicalEdgeKey(r, c, r, c + 1);
      const severed = weakEdgeMap.get(eKey) ?? [];
      const d = Math.min(dist[u] >= 0 ? dist[u] : 99, dist[u + 1] >= 0 ? dist[u + 1] : 99);
      activeEdges.push({
        id: eKey,
        a: { r, c },
        b: { r, c: c + 1 },
        orientation: 'h',
        reachable: dist[u] >= 0 && dist[u + 1] >= 0,
        isWeak: severed.length > 0,
        severedBoothIds: severed,
        stepOrder: d,
      });
    }
    if (r < index.rows && active[u + index.cols]) {
      const eKey = canonicalEdgeKey(r, c, r + 1, c);
      const severed = weakEdgeMap.get(eKey) ?? [];
      const d = Math.min(dist[u] >= 0 ? dist[u] : 99, dist[u + index.cols] >= 0 ? dist[u + index.cols] : 99);
      activeEdges.push({
        id: eKey,
        a: { r, c },
        b: { r: r + 1, c },
        orientation: 'v',
        reachable: dist[u] >= 0 && dist[u + index.cols] >= 0,
        isWeak: severed.length > 0,
        severedBoothIds: severed,
        stepOrder: d,
      });
    }
  }

  const weakLinks = [...weakEdgeMap.entries()]
    .map(([edgeKey, severedBoothIds]) => ({
      edgeKey,
      ...parseEdgeKey(edgeKey),
      severedBoothIds,
    }))
    .sort((a, b) => b.severedBoothIds.length - a.severedBoothIds.length || a.edgeKey.localeCompare(b.edgeKey));

  const isResilient =
    unpluggedBooths.length === 0 &&
    weakLinks.length === 0 &&
    cableKeys.length <= index.budget;

  return {
    active,
    dist,
    toKey,
    poweredBoothIds,
    unpluggedBooths,
    weakLinks,
    activeEdges,
    isResilient,
  };
}

function evaluateSingleEdgeSnip(index, cableKeys, edgeKey) {
  const parsed = parseEdgeKey(edgeKey);
  if (!parsed) return null;
  if (
    parsed.a.r < 1 || parsed.a.r > index.rows ||
    parsed.a.c < 1 || parsed.a.c > index.cols ||
    parsed.b.r < 1 || parsed.b.r > index.rows ||
    parsed.b.c < 1 || parsed.b.c > index.cols
  ) {
    return null;
  }
  const active = index.baseActive.slice();
  for (const k of cableKeys) {
    const pt = parseCellKey(k);
    if (pt) active[index.toIdx(pt.r, pt.c)] = 1;
  }
  const u = index.toIdx(parsed.a.r, parsed.a.c);
  const v = index.toIdx(parsed.b.r, parsed.b.c);
  if (!active[u] || !active[v]) return null;

  // Baseline BFS from hub before cutting (u, v)
  const baselineSeen = new Uint8Array(index.N);
  const baseQueue = [index.hubIdx];
  baselineSeen[index.hubIdx] = 1;
  let baseHead = 0;
  while (baseHead < baseQueue.length) {
    const cur = baseQueue[baseHead];
    baseHead += 1;
    for (const nxt of index.adj[cur]) {
      if (!active[nxt] || baselineSeen[nxt]) continue;
      baselineSeen[nxt] = 1;
      baseQueue.push(nxt);
    }
  }

  // BFS from hub while ignoring (u, v)
  const seen = new Uint8Array(index.N);
  const queue = [index.hubIdx];
  seen[index.hubIdx] = 1;
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head];
    head += 1;
    for (const nxt of index.adj[cur]) {
      if (!active[nxt] || seen[nxt]) continue;
      if ((cur === u && nxt === v) || (cur === v && nxt === u)) continue;
      seen[nxt] = 1;
      queue.push(nxt);
    }
  }

  // Report only booths that were reachable before the snip and are newly disconnected by it
  const severedBoothIds = [];
  for (const b of index.booths) {
    const bi = index.toIdx(b.r, b.c);
    if (baselineSeen[bi] && !seen[bi]) {
      severedBoothIds.push(b.id);
    }
  }

  return {
    edgeKey: parsed.id,
    a: parsed.a,
    b: parsed.b,
    holds: severedBoothIds.length === 0,
    severedBoothIds,
  };
}

function enumerateOptimalCableSets(index) {
  const { openCells, budget, baseActive } = index;
  const maxK = Math.min(budget, openCells.length);
  const winningByK = new Map();
  let decoyCount = 0;

  for (let k = 0; k <= maxK; k += 1) {
    const wins = [];
    const active = baseActive.slice();
    const chosen = [];

    const backtrack = (startIdx) => {
      if (chosen.length === k) {
        const res = evalActiveFast(index, active);
        if (res.resilient) {
          wins.push(chosen.map((i) => openCells[i].key));
        } else if (res.allConnected && res.weakBridges > 0) {
          decoyCount += 1;
        }
        return;
      }
      const need = k - chosen.length;
      for (let i = startIdx; i <= openCells.length - need; i += 1) {
        const cell = openCells[i];
        active[cell.idx] = 1;
        chosen.push(i);
        backtrack(i + 1);
        chosen.pop();
        active[cell.idx] = 0;
      }
    };

    backtrack(0);
    winningByK.set(k, wins);
  }

  return { winningByK, decoyCount };
}

function normalizeCables(index, rawCables) {
  if (!Array.isArray(rawCables)) {
    throw new TypeError('cables must be an array');
  }
  const unique = new Set();
  for (const raw of rawCables) {
    const pt = parseCellKey(raw);
    if (!pt || cellKey(pt.r, pt.c) !== raw || !index.openSet.has(raw)) {
      throw new TypeError(`Invalid cable tile "${String(raw)}"`);
    }
    unique.add(raw);
  }
  if (unique.size > index.budget) {
    throw new TypeError(`Cable count ${unique.size} exceeds budget ${index.budget}`);
  }
  return [...unique].sort();
}

function sanitizeSavedState(pack, savedState) {
  const index = cachePackConfig(pack);
  if (savedState === null || savedState === undefined) {
    return {
      v: 1,
      packId: index.id,
      packHash: index.packHash,
      cables: [],
      tested: false,
      testCount: 0,
      probeCount: 0,
      lastStatus: null,
      lastProbeEdge: null,
    };
  }
  if (!isPlainObject(savedState)) {
    throw new TypeError('savedState must be a plain object');
  }
  if (savedState.packId !== index.id) {
    throw new TypeError(`savedState packId "${savedState.packId}" does not match "${index.id}"`);
  }
  if (savedState.packHash !== index.packHash) {
    throw new TypeError('savedState packHash mismatch');
  }

  const cables = normalizeCables(index, savedState.cables ?? []);
  const tested = Boolean(savedState.tested);
  const testCount = Number.isInteger(savedState.testCount) && savedState.testCount >= 0 ? savedState.testCount : 0;
  const probeCount = Number.isInteger(savedState.probeCount) && savedState.probeCount >= 0 ? savedState.probeCount : 0;

  let lastStatus = null;
  if (tested) {
    const evalNet = evaluateNetworkDetailed(index, cables);
    if (evalNet.isResilient) lastStatus = 'solved';
    else if (evalNet.unpluggedBooths.length > 0) lastStatus = 'disconnected';
    else lastStatus = 'weak-link';
  }

  let lastProbeEdge = null;
  if (typeof savedState.lastProbeEdge === 'string' && savedState.lastProbeEdge) {
    const snip = evaluateSingleEdgeSnip(index, cables, savedState.lastProbeEdge);
    if (snip) lastProbeEdge = snip.edgeKey;
  }

  return {
    v: 1,
    packId: index.id,
    packHash: index.packHash,
    cables,
    tested,
    testCount,
    probeCount,
    lastStatus,
    lastProbeEdge,
  };
}

function parseTileCoords(action, index) {
  let r = action.r;
  let c = action.c;
  if ((!Number.isInteger(r) || !Number.isInteger(c)) && typeof action.cellId === 'string') {
    const pt = parseCellKey(action.cellId);
    if (pt) {
      r = pt.r;
      c = pt.c;
    }
  }
  if (!Number.isInteger(r) || !Number.isInteger(c)) return null;
  if (r < 1 || r > index.rows || c < 1 || c > index.cols) return null;
  return { r, c, key: cellKey(r, c) };
}

function buildHintInfo(state, hintIndex, index) {
  if (hintIndex < 0 || hintIndex > 2) return null;
  if (state.tested && state.lastStatus === 'solved') return null;

  const remainingBudget = Math.max(0, index.budget - state.cables.length);

  // If the player snipped a single wire directly via PROBE_EDGE, explain what THAT wire test showed.
  if (state.lastProbeEdge) {
    const snip = evaluateSingleEdgeSnip(index, state.cables, state.lastProbeEdge);
    if (snip) {
      if (!snip.holds) {
        const boothList = snip.severedBoothIds.join(', ');
        const domId = edgeDomId(snip.a, snip.b);
        const boothDomIds = snip.severedBoothIds.map((id) => `bl-booth-${id}`);
        return {
          text: `Snipping the wire between (${snip.a.r},${snip.a.c}) and (${snip.b.r},${snip.b.c}) cuts power to Booth ${boothList}. Add a second route around that link.`,
          targetIds: [domId, ...boothDomIds],
        };
      }
      const probeNet = evaluateNetworkDetailed(index, state.cables);
      if (probeNet.unpluggedBooths.length > 0) {
        const n = probeNet.unpluggedBooths.length;
        return {
          text: `The wire between (${snip.a.r},${snip.a.c}) and (${snip.b.r},${snip.b.c}) holds for connected booths, but ${n} ${n === 1 ? 'booth is' : 'booths are'} still unplugged — link ${n === 1 ? 'it' : 'them'} first.`,
          targetIds: probeNet.unpluggedBooths.map((b) => `bl-booth-${b.id}`),
        };
      }
      return {
        text: `The wire between (${snip.a.r},${snip.a.c}) and (${snip.b.r},${snip.b.c}) holds under a cut! Press Run Scissor Check to test every wire across the plaza.`,
        targetIds: ['bl-test-btn'],
      };
    }
  }

  // Strictly solution-blind on untested layouts: NEVER run the solver or leak whether an untested board is valid.
  if (!state.tested) {
    if (state.cables.length === 0) {
      const initNet = evaluateNetworkDetailed(index, []);
      const firstUnplugged = initNet.unpluggedBooths[0] ?? null;
      const firstBooth = firstUnplugged
        ? index.booths.find((b) => b.id === firstUnplugged.id) ?? index.booths[0]
        : index.booths[0];
      const boothTargetId = firstBooth ? `bl-booth-${firstBooth.id}` : null;
      if (hintIndex === 0) {
        return {
          text: firstUnplugged && firstBooth
            ? `Booth ${firstBooth.id} (${firstBooth.name} at ${firstBooth.r},${firstBooth.c}) has no path to the Main Hub yet. Place cables to link every booth into a closed loop.`
            : 'Every booth needs two separate routes to the Main Hub so one cut wire never breaks power. Tap open floor tiles to place cables.',
          targetIds: boothTargetId ? [boothTargetId] : [],
        };
      }
      if (hintIndex === 1) {
        return {
          text: firstBooth
            ? `Look at Booth ${firstBooth.id} and other dead-end paths: place cables to join them back into a closed loop around barriers.`
            : 'Look for booths on dead-end paths and place cables to join them back into a closed loop around barriers.',
          targetIds: boothTargetId ? [boothTargetId] : [],
        };
      }
      return {
        text: `You have ${index.budget} cables in your budget. Connect booths into closed loops, then press Run Scissor Check.`,
        targetIds: boothTargetId ? [boothTargetId] : [],
      };
    }

    if (state.cables.length < index.budget) {
      return {
        text: `You placed ${state.cables.length} of ${index.budget} cables (${remainingBudget} left). Keep closing open loops or press Run Scissor Check to test every wire.`,
        targetIds: [],
      };
    }

    return {
      text: `You placed all ${index.budget} cables. Press Run Scissor Check (or click any wire between tiles) to see which links hold or snap.`,
      targetIds: ['bl-test-btn'],
    };
  }

  // Tested & failed: diagnose only observable structural symptoms from the failed check.
  const evalNet = evaluateNetworkDetailed(index, state.cables);

  if (evalNet.unpluggedBooths.length > 0) {
    const first = evalNet.unpluggedBooths[0];
    const unpluggedIds = evalNet.unpluggedBooths.map((b) => `bl-booth-${b.id}`);
    if (hintIndex === 0) {
      return {
        text: `Booth ${first.id} at (${first.r},${first.c}) has no route to the Main Hub yet. Place cables to link it in.`,
        targetIds: unpluggedIds,
      };
    }
    if (remainingBudget > 0) {
      return {
        text: `Booth ${first.id} is still unplugged, and you have ${remainingBudget} spare ${remainingBudget === 1 ? 'cable' : 'cables'} left to connect it and close a loop.`,
        targetIds: unpluggedIds,
      };
    }
    return {
      text: `All ${index.budget} cables are placed, yet Booth ${first.id} is unplugged. Tap an unused cable to move it toward Booth ${first.id}.`,
      targetIds: unpluggedIds,
    };
  }

  if (evalNet.weakLinks.length > 0) {
    const weak = evalNet.weakLinks[Math.min(hintIndex, evalNet.weakLinks.length - 1)];
    const domId = edgeDomId(weak.a, weak.b);
    const boothDomIds = weak.severedBoothIds.map((id) => `bl-booth-${id}`);
    const severedNames = weak.severedBoothIds.join(', ');
    const boothNoun = weak.severedBoothIds.length === 1 ? 'Booth' : 'Booths';
    if (hintIndex === 0 || remainingBudget === 0) {
      return {
        text: `Snipping the wire between (${weak.a.r},${weak.a.c}) and (${weak.b.r},${weak.b.c}) cuts power to ${boothNoun} ${severedNames}. Route a second path around that link.`,
        targetIds: [domId, ...boothDomIds],
      };
    }
    return {
      text: `You have ${remainingBudget} spare ${remainingBudget === 1 ? 'cable' : 'cables'} left. Use ${remainingBudget === 1 ? 'it' : 'them'} to give ${boothNoun} ${severedNames} an alternate path past (${weak.a.r},${weak.a.c})-(${weak.b.r},${weak.b.c}).`,
      targetIds: [domId, ...boothDomIds],
    };
  }

  return null;
}

function formatStatusMessage(index, state, evalNet, singleSnip) {
  if (state.tested && state.lastStatus === 'solved') {
    return `Resilient closed loop confirmed with ${state.cables.length} ${state.cables.length === 1 ? 'cable' : 'cables'}!`;
  }
  if (singleSnip) {
    if (singleSnip.holds) {
      const unpluggedCount = evalNet?.unpluggedBooths?.length ?? 0;
      if (unpluggedCount > 0) {
        return `Wire (${singleSnip.a.r},${singleSnip.a.c})-(${singleSnip.b.r},${singleSnip.b.c}) holds for currently connected booths — link ${unpluggedCount} remaining ${unpluggedCount === 1 ? 'booth' : 'booths'} first.`;
      }
      return `Wire (${singleSnip.a.r},${singleSnip.a.c})-(${singleSnip.b.r},${singleSnip.b.c}) holds under a snip — backup path keeps every booth powered.`;
    }
    return `Weak link! Snipping (${singleSnip.a.r},${singleSnip.a.c})-(${singleSnip.b.r},${singleSnip.b.c}) cuts power to Booth ${singleSnip.severedBoothIds.join(', ')}.`;
  }
  if (state.tested && evalNet) {
    if (evalNet.unpluggedBooths.length > 0) {
      const names = evalNet.unpluggedBooths.map((b) => b.id).join(', ');
      return `Unplugged: Booth ${names} cannot reach the Main Hub yet.`;
    }
    if (evalNet.weakLinks.length > 0) {
      const first = evalNet.weakLinks[0];
      const prefix = first.severedBoothIds.length === 1 ? 'Booth' : 'Booths';
      return `Weak link at (${first.a.r},${first.a.c})-(${first.b.r},${first.b.c}): snipping it cuts ${prefix} ${first.severedBoothIds.join(', ')}.`;
    }
  }
  if (state.cables.length === 0) {
    return `Tap or drag open floor tiles to place up to ${index.budget} backup cables.`;
  }
  const left = Math.max(0, index.budget - state.cables.length);
  return `${state.cables.length}/${index.budget} cables placed (${left} left). Press Run Scissor Check to test resilience.`;
}

export const engine = {
  init(pack, savedState = null) {
    return sanitizeSavedState(pack, savedState);
  },

  applyAction(state, action, packContext = null) {
    if (!isPlainObject(state) || !isPlainObject(action)) {
      return { state, accepted: false, effects: ['invalid-action'], telemetryEvent: null };
    }
    const index = resolvePackConfig(state, packContext, this._packById);
    if (!index) {
      throw new Error(`Pack "${state.packId}" not found for applyAction`);
    }

    if (state.tested && state.lastStatus === 'solved') {
      return { state, accepted: false, effects: ['already-solved'], telemetryEvent: null };
    }

    if (action.type === 'TOGGLE_TILE') {
      const pt = parseTileCoords(action, index);
      if (!pt) {
        return { state, accepted: false, effects: ['out-of-bounds'], telemetryEvent: null };
      }
      if (!index.openSet.has(pt.key)) {
        return { state, accepted: false, effects: ['fixed-tile'], telemetryEvent: null };
      }
      const exists = state.cables.includes(pt.key);
      if (!exists && state.cables.length >= index.budget) {
        return {
          state,
          accepted: false,
          reason: `Cable budget full (${state.cables.length}/${index.budget}). Remove a cable before adding another.`,
          effects: ['budget-full'],
          telemetryEvent: null,
        };
      }

      const nextCables = exists
        ? state.cables.filter((k) => k !== pt.key)
        : [...state.cables, pt.key].sort();

      const nextState = {
        ...state,
        cables: nextCables,
        tested: false,
        lastStatus: null,
        lastProbeEdge: null,
      };
      return {
        state: nextState,
        accepted: true,
        undoable: true,
        effects: ['toggle-tile'],
        telemetryEvent: {
          event: 'action',
          detail: {
            type: 'TOGGLE_TILE',
            cellId: pt.key,
            placed: !exists,
            active: !exists,
            cablesPlaced: nextCables.length,
            cableBudget: index.budget,
          },
        },
      };
    }

    if (action.type === 'PROBE_EDGE') {
      const snip = evaluateSingleEdgeSnip(index, state.cables, action.edgeKey);
      if (!snip) {
        return { state, accepted: false, effects: ['invalid-edge'], telemetryEvent: null };
      }
      if (state.lastProbeEdge === snip.edgeKey) {
        return {
          state,
          accepted: false,
          reason: 'Adjust cables or click a different wire before probing that link again.',
          effects: ['noop-probe'],
          telemetryEvent: null,
        };
      }
      const prevProbeCount = state.probeCount ?? 0;
      const nextProbeCount = prevProbeCount + 1;
      const nextTestCount = prevProbeCount === 0 ? state.testCount : state.testCount + 1;
      const nextState = {
        ...state,
        lastProbeEdge: snip.edgeKey,
        probeCount: nextProbeCount,
        testCount: nextTestCount,
      };
      return {
        state: nextState,
        accepted: true,
        undoable: false,
        effects: ['probe-edge', snip.holds ? 'edge-holds' : 'weak-link'],
        telemetryEvent: {
          event: 'probe_result',
          detail: {
            type: 'PROBE_EDGE',
            edgeKey: snip.edgeKey,
            probeCount: nextProbeCount,
            pass: snip.holds,
          },
        },
      };
    }

    if (action.type === 'TEST_LOOP') {
      if (state.tested && !state.lastProbeEdge) {
        return {
          state,
          accepted: false,
          reason: 'Add or move a cable before running the Scissor Check again.',
          effects: ['noop-probe'],
          telemetryEvent: null,
        };
      }
      const evalNet = evaluateNetworkDetailed(index, state.cables);
      const nextTestCount = state.testCount + 1;
      let nextStatus = 'weak-link';
      let outcomeEffect = 'weak-link';
      if (evalNet.isResilient) {
        nextStatus = 'solved';
        outcomeEffect = 'solved';
      } else if (evalNet.unpluggedBooths.length > 0) {
        nextStatus = 'disconnected';
        outcomeEffect = 'disconnected';
      }

      const nextState = {
        ...state,
        tested: true,
        testCount: nextTestCount,
        lastStatus: nextStatus,
        lastProbeEdge: null,
      };
      return {
        state: nextState,
        accepted: true,
        undoable: false,
        effects: ['probe', outcomeEffect],
        telemetryEvent: {
          event: 'sim_run',
          detail: {
            type: 'TEST_LOOP',
            testRuns: nextTestCount,
            swaps: state.cables.length,
            allValid: nextStatus === 'solved',
            weakLinkCount: evalNet.weakLinks.length,
            poweredBooths: evalNet.poweredBoothIds.length,
            totalBooths: index.booths.length,
            ...(nextStatus !== 'solved' ? { failReason: nextStatus } : {}),
          },
        },
      };
    }

    return { state, accepted: false, effects: ['unknown-action'], telemetryEvent: null };
  },

  mergeUndoState(current, prev) {
    if (!isPlainObject(prev)) return current;
    return {
      ...prev,
      testCount: Math.max(prev.testCount ?? 0, current?.testCount ?? 0),
      probeCount: Math.max(prev.probeCount ?? 0, current?.probeCount ?? 0),
    };
  },

  getView(state, packContext = null) {
    const index = resolvePackConfig(state, packContext, this._packById);
    if (!index) {
      throw new Error(`Pack "${state.packId}" not found for getView`);
    }
    const cableSet = new Set(state.cables);
    const evalNet = evaluateNetworkDetailed(index, state.cables);
    const singleSnip = state.lastProbeEdge
      ? evaluateSingleEdgeSnip(index, state.cables, state.lastProbeEdge)
      : null;

    const revealFullProbe = Boolean(state.tested);
    const primaryWeak = revealFullProbe && evalNet.weakLinks.length > 0 ? evalNet.weakLinks[0] : null;
    const primarySeveredSet = new Set(
      singleSnip && !singleSnip.holds
        ? singleSnip.severedBoothIds
        : primaryWeak
          ? primaryWeak.severedBoothIds
          : [],
    );
    const anyWeakSeveredSet = new Set();
    if (revealFullProbe) {
      for (const w of evalNet.weakLinks) {
        for (const bid of w.severedBoothIds) anyWeakSeveredSet.add(bid);
      }
    }

    const boothsByKey = new Map(index.booths.map((b) => [cellKey(b.r, b.c), b]));
    const cells = [];
    for (let r = 1; r <= index.rows; r += 1) {
      for (let c = 1; c <= index.cols; c += 1) {
        const key = cellKey(r, c);
        const booth = boothsByKey.get(key);
        let kind = 'open';
        if (key === index.hubKey) kind = 'hub';
        else if (booth) kind = 'booth';
        else if (index.prelaidSet.has(key)) kind = 'prelaid';
        else if (index.blockedSet.has(key)) kind = 'blocked';
        else if (cableSet.has(key)) kind = 'cable';

        const active = kind !== 'open' && kind !== 'blocked';
        const reachable = evalNet.dist[index.toIdx(r, c)] >= 0;
        let boothStatus = 'idle';
        if (booth) {
          if (state.tested) {
            if (!reachable) boothStatus = 'unplugged';
            else if (anyWeakSeveredSet.has(booth.id)) boothStatus = 'weak';
            else boothStatus = 'safe';
          } else if (singleSnip) {
            if (!reachable) boothStatus = 'unplugged';
            else if (primarySeveredSet.has(booth.id)) boothStatus = 'weak';
            else boothStatus = 'linked';
          } else {
            boothStatus = reachable ? 'linked' : 'waiting';
          }
        }

        cells.push({
          r,
          c,
          key,
          kind,
          active,
          reachable,
          ...(booth ? { boothId: booth.id, boothName: booth.name, boothStatus } : {}),
        });
      }
    }

    const booths = index.booths.map((b) => {
      const reachable = evalNet.dist[index.toIdx(b.r, b.c)] >= 0;
      let status = 'waiting';
      if (state.tested) {
        if (!reachable) status = 'unplugged';
        else if (anyWeakSeveredSet.has(b.id)) status = 'weak';
        else status = 'safe';
      } else if (singleSnip) {
        if (!reachable) status = 'unplugged';
        else if (primarySeveredSet.has(b.id)) status = 'weak';
        else status = 'linked';
      } else if (reachable) {
        status = 'linked';
      }
      return {
        id: b.id,
        r: b.r,
        c: b.c,
        name: b.name,
        status,
        severedByPrimary: primarySeveredSet.has(b.id),
      };
    });

    const activeEdges = evalNet.activeEdges.map((edge) => {
      let probeStatus = 'neutral';
      let severedBoothIds = [];
      if (revealFullProbe) {
        probeStatus = edge.isWeak ? 'weak' : (edge.reachable ? 'holds' : 'unplugged');
        severedBoothIds = edge.isWeak ? edge.severedBoothIds : [];
      } else if (singleSnip && singleSnip.edgeKey === edge.id) {
        probeStatus = singleSnip.holds ? 'holds' : 'weak';
        severedBoothIds = singleSnip.severedBoothIds;
      }
      return {
        id: edge.id,
        domId: edgeDomId(edge.a, edge.b),
        a: edge.a,
        b: edge.b,
        orientation: edge.orientation,
        reachable: edge.reachable,
        stepOrder: edge.stepOrder,
        probeStatus,
        severedBoothIds,
      };
    });

    const solved = Boolean(state.tested && state.lastStatus === 'solved');
    const poweredCount = evalNet.poweredBoothIds.length;
    const safeCount = booths.filter((b) => b.status === 'safe').length;

    return {
      packId: index.id,
      label: index.label,
      rows: index.rows,
      cols: index.cols,
      budget: index.budget,
      par: index.par,
      moves: state.cables.length,
      cables: [...state.cables],
      cablesPlaced: state.cables.length,
      cablesRemaining: Math.max(0, index.budget - state.cables.length),
      tested: state.tested,
      probeCount: state.testCount,
      lastStatus: state.lastStatus,
      lastProbeEdge: singleSnip ? singleSnip.edgeKey : null,
      singleSnip,
      solved,
      complete: solved,
      poweredBooths: poweredCount,
      safeBooths: safeCount,
      totalBooths: booths.length,
      weakLinkCount: revealFullProbe ? evalNet.weakLinks.length : (singleSnip && !singleSnip.holds ? 1 : 0),
      cells,
      booths,
      activeEdges,
      statusMessage: formatStatusMessage(index, state, evalNet, singleSnip),
    };
  },

  getResult(state, packContext = null) {
    const index = resolvePackConfig(state, packContext, this._packById);
    if (!index) {
      throw new Error(`Pack "${state.packId}" not found for getResult`);
    }
    const solved = Boolean(state.tested && state.lastStatus === 'solved');
    const count = state.cables.length;
    const extraChecks = Math.max(0, (state.testCount ?? 0) - 1);
    const score = count + extraChecks;
    const unit = count === 1 ? 'cable' : 'cables';
    const checkSuffix = extraChecks > 0
      ? ` + ${extraChecks} extra ${extraChecks === 1 ? 'check' : 'checks'} · Score ${score} (Par ${index.par})`
      : ` · Par ${index.par}`;
    return {
      complete: solved,
      solved,
      score,
      par: index.par,
      metricLabel: 'cables',
      shareStrip: `🔁 Backup Loop · ${index.label ?? index.id} · ${count} ${unit}${checkSuffix}`,
      takeaway: index.takeaway ?? '',
      apConnection: index.apConnection ?? '',
    };
  },

  getProgress(state, packContext = null) {
    const index = resolvePackConfig(state, packContext, this._packById);
    const solved = Boolean(state.tested && state.lastStatus === 'solved');
    const max = index?.par ?? 1;
    return {
      value: solved ? Math.min(max, state.cables.length) : 0,
      max,
      moves: state.cables.length,
      tested: Boolean(state.tested),
      solved,
    };
  },

  getHint(state, hintIndex = 0, packContext = null) {
    const index = resolvePackConfig(state, packContext, this._packById);
    if (!index) return null;
    const hint = buildHintInfo(state, hintIndex, index);
    if (!hint) return null;
    return {
      text: hint.text,
      target: { targetIds: hint.targetIds },
    };
  },

  getHintTarget(state, hintIndex = 0, packContext = null) {
    const index = resolvePackConfig(state, packContext, this._packById);
    if (!index) return null;
    const hint = buildHintInfo(state, hintIndex, index);
    if (!hint) return null;
    return { targetIds: hint.targetIds };
  },

  validatePack(pack) {
    const { errors, index } = validateAndIndexPack(pack);
    if (errors.length > 0 || !index) {
      return {
        valid: false,
        unique: false,
        solutionMode: 'unique-solution',
        optimalCount: 0,
        par: pack?.par ?? null,
        nonTrivialDecoys: false,
        errors,
      };
    }

    const { winningByK, decoyCount } = enumerateOptimalCableSets(index);
    const zeroWins = winningByK.get(0) ?? [];
    if (zeroWins.length > 0) {
      errors.push('0 cables already forms a resilient network');
    }
    for (let k = 1; k < index.par; k += 1) {
      const subWins = winningByK.get(k) ?? [];
      if (subWins.length > 0) {
        errors.push(`Pack solved with ${k} cables (< par ${index.par}): ${subWins[0].join(', ')}`);
      }
    }
    const optimalWins = winningByK.get(index.par) ?? [];
    if (optimalWins.length === 0) {
      errors.push(`No resilient solution found within par=${index.par}`);
    } else if (optimalWins.length > 1) {
      errors.push(`Multiple optimal solutions found (${optimalWins.length}); expected unique solution`);
    }
    const nonTrivialDecoys = decoyCount > 0;
    if (!nonTrivialDecoys) {
      errors.push('No connected-tree decoy layout with weak links exists within budget');
    }

    return {
      valid: errors.length === 0,
      unique: optimalWins.length === 1,
      solutionMode: 'unique-solution',
      optimalCount: optimalWins.length,
      par: index.par,
      nonTrivialDecoys,
      errors,
    };
  },

  
};



export function registerPackLookup(packs) {
  engine._packById = new Map(packs.map((p) => [p.id, p]));
}
