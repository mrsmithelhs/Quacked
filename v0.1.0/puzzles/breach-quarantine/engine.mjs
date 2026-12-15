import { assertValidDailyId } from '../../core/engine-contract.mjs';

const PACK_CACHE = new Map();
const CELL_PATTERN = /^(\d+),(\d+)$/;
const EDGE_PATTERN = /^(\d+),(\d+)-(\d+),(\d+)$/;

function cellKey(r, c) {
  return `${r},${c}`;
}

function parseCell(key) {
  if (typeof key !== 'string') return null;
  const m = CELL_PATTERN.exec(key.trim());
  if (!m) return null;
  return { r: Number(m[1]), c: Number(m[2]) };
}

function canonicalEdgeId(a, b) {
  const c1 = typeof a === 'string' ? parseCell(a) : a;
  const c2 = typeof b === 'string' ? parseCell(b) : b;
  if (!c1 || !c2) return null;
  if (Math.abs(c1.r - c2.r) + Math.abs(c1.c - c2.c) !== 1) return null;
  const firstFirst = c1.r < c2.r || (c1.r === c2.r && c1.c < c2.c);
  const p1 = firstFirst ? c1 : c2;
  const p2 = firstFirst ? c2 : c1;
  return `${p1.r},${p1.c}-${p2.r},${p2.c}`;
}

function parseEdgeId(edgeId) {
  if (typeof edgeId !== 'string') return null;
  const m = EDGE_PATTERN.exec(edgeId.trim());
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
    orientation: a.r === b.r ? 'v' : 'h',
  };
}

function getAllGridEdges(rows, cols) {
  const edges = [];
  for (let r = 1; r <= rows; r += 1) {
    for (let c = 1; c <= cols; c += 1) {
      if (c < cols) edges.push(`${r},${c}-${r},${c + 1}`);
      if (r < rows) edges.push(`${r},${c}-${r + 1},${c}`);
    }
  }
  return edges;
}

function getInteractiveEdges(pack) {
  const perm = new Set(pack.permWalls ?? []);
  const gates = new Set(pack.gates ?? []);
  return getAllGridEdges(pack.rows, pack.cols).filter((e) => !perm.has(e) && !gates.has(e));
}

function computePackHash(pack) {
  const canonical = JSON.stringify({
    id: pack.id,
    rows: pack.rows,
    cols: pack.cols,
    redStarts: pack.redStarts,
    greenStarts: pack.greenStarts,
    relays: pack.relays,
    safes: pack.safes,
    permWalls: pack.permWalls,
    gates: pack.gates,
    wallBudget: pack.wallBudget,
    par: pack.par,
  });
  let hash = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i += 1) {
    hash ^= canonical.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `bq-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function buildGridIndex(pack) {
  const rows = pack.rows;
  const cols = pack.cols;
  const n = rows * cols;
  const toIdx = (key) => {
    const p = parseCell(key);
    if (!p || p.r < 1 || p.r > rows || p.c < 1 || p.c > cols) return -1;
    return (p.r - 1) * cols + (p.c - 1);
  };
  const toKey = (idx) => `${Math.floor(idx / cols) + 1},${(idx % cols) + 1}`;

  const permSet = new Set(pack.permWalls ?? []);
  const gateSet = new Set(pack.gates ?? []);
  const interactiveSet = new Set();
  const edgeIndexById = new Map();
  const neighbors = Array.from({ length: n }, () => []);

  for (let r = 1; r <= rows; r += 1) {
    for (let c = 1; c <= cols; c += 1) {
      const u = (r - 1) * cols + (c - 1);
      const dirs = [];
      if (c < cols) dirs.push({ nr: r, nc: c + 1, id: `${r},${c}-${r},${c + 1}` });
      if (r < rows) dirs.push({ nr: r + 1, nc: c, id: `${r},${c}-${r + 1},${c}` });
      for (const { nr, nc, id } of dirs) {
        const v = (nr - 1) * cols + (nc - 1);
        const isPerm = permSet.has(id);
        const isGate = gateSet.has(id);
        if (!isPerm && !isGate) {
          interactiveSet.add(id);
        }
        if (!isPerm) {
          const edgeObj = { id, u, v, isGate };
          edgeIndexById.set(id, edgeObj);
          neighbors[u].push({ to: v, id, isGate });
          neighbors[v].push({ to: u, id, isGate });
        }
      }
    }
  }

  return {
    rows,
    cols,
    n,
    toIdx,
    toKey,
    permSet,
    gateSet,
    interactiveSet,
    interactiveList: [...interactiveSet].sort(),
    edgeIndexById,
    neighbors,
    redStartIdxs: (pack.redStarts ?? []).map(toIdx),
    greenStartIdxs: (pack.greenStarts ?? []).map(toIdx),
    relayIdxs: (pack.relays ?? []).map(toIdx),
    safeIdxs: (pack.safes ?? []).map(toIdx),
  };
}

function canRedReachTargets(grid, placedSet, redVisited, greenVisited, gateOpened, targetSet) {
  const queue = [];
  const seen = new Uint8Array(grid.n);
  for (let i = 0; i < grid.n; i += 1) {
    if (redVisited[i]) {
      seen[i] = 1;
      queue.push(i);
    }
  }
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    if (targetSet.has(cur)) return true;
    for (const edge of grid.neighbors[cur]) {
      if (placedSet.has(edge.id)) continue;
      if (edge.isGate && !gateOpened) continue;
      if (greenVisited[edge.to]) continue;
      if (!seen[edge.to]) {
        seen[edge.to] = 1;
        queue.push(edge.to);
      }
    }
  }
  return false;
}

/**
 * Deterministic Coupled Dual-Wave Simulator.
 *
 * Rules:
 * - Tick 0 places Red on pack.redStarts and Green on pack.greenStarts.
 * - Each tick, Red and Green simultaneously expand 1 orthogonal step across open edges.
 * - Permanent walls (#) and player-placed walls block both waves.
 * - Gates (░) block both waves until unlocked.
 * - Immune patched tiles rule: once Green occupies a tile on tick t, Red cannot enter it
 *   on tick t+1 or later (recorded as a shieldHit deflection).
 * - Contamination tie rule: if Red enters an unoccupied tile on the same tick as Green,
 *   Red claims that tile and Green cannot enter it.
 * - Relay rule: if Red ever occupies any Relay (⚡), containment fails immediately ("Red reached Relay (⚡) first — gate stayed locked").
 *   If Green occupies all Relays (⚡) and Red has not reached any Relay, Gate (░) unlatches open for subsequent ticks.
 * - Safe rule: if Red ever occupies any Safe (★), containment fails immediately ("Red breached Safe (★)").
 * - Win condition: Green occupies all Safe (★) tiles, Red has never occupied any Relay (⚡) or Safe (★),
 *   and Red has no remaining open unshielded route to any Relay (⚡) or Safe (★).
 */
function simulateWaves(pack, placedEdgeIds = [], { grid: prebuiltGrid = null, recordTicks = true } = {}) {
  const grid = prebuiltGrid ?? buildGridIndex(pack);
  const placedSet = placedEdgeIds instanceof Set ? placedEdgeIds : new Set(placedEdgeIds ?? []);

  const redVisited = new Uint8Array(grid.n);
  const greenVisited = new Uint8Array(grid.n);
  const redParentEdge = recordTicks ? new Array(grid.n).fill(null) : null;
  const greenParentEdge = recordTicks ? new Array(grid.n).fill(null) : null;

  const relaySet = new Set(grid.relayIdxs);
  const safeSet = new Set(grid.safeIdxs);
  const targetSet = new Set([...grid.relayIdxs, ...grid.safeIdxs]);

  const redList = [];
  const greenList = [];

  for (const idx of grid.redStartIdxs) {
    if (idx >= 0 && !redVisited[idx]) {
      redVisited[idx] = 1;
      redList.push(idx);
    }
  }
  for (const idx of grid.greenStartIdxs) {
    if (idx >= 0 && !greenVisited[idx] && !redVisited[idx]) {
      greenVisited[idx] = 1;
      greenList.push(idx);
    }
  }

  let gateOpened = false;
  let relayLit = false;
  let won = false;
  let failReason = null;
  let failTile = null;
  let gateCrossed = false;
  let blockedHitsTotal = 0;
  let tickCount = 0;
  const seenShieldEdges = new Set();
  const seenShieldTiles = new Set();

  const ticks = [];
  if (recordTicks) {
    ticks.push({
      tick: 0,
      redTiles: redList.map(grid.toKey),
      greenTiles: greenList.map(grid.toKey),
      redNew: redList.map(grid.toKey),
      greenNew: greenList.map(grid.toKey),
      blockedHits: [],
      shieldedTiles: [],
      shieldHits: [],
      relayLit: false,
      gateOpened: false,
    });
  }

  const maxTicks = grid.n * 2 + 4;
  for (let tick = 1; tick <= maxTicks; tick += 1) {
    tickCount = tick;
    const redNewIdxs = [];
    const greenCandidateIdxs = [];
    const redNewSet = new Uint8Array(grid.n);
    const greenCandSet = new Uint8Array(grid.n);
    const blockedHitsSet = recordTicks ? new Set() : null;
    const shieldedTileSet = recordTicks ? new Set() : null;
    const shieldHitMap = recordTicks ? new Map() : null;

    // 1. Expand Red (immune greenVisited tiles deflect Red)
    for (let u = 0; u < grid.n; u += 1) {
      if (!redVisited[u]) continue;
      for (const edge of grid.neighbors[u]) {
        if (placedSet.has(edge.id)) {
          if (recordTicks && !redVisited[edge.to]) blockedHitsSet.add(edge.id);
          continue;
        }
        if (edge.isGate && !gateOpened) continue;
        if (greenVisited[edge.to]) {
          seenShieldEdges.add(edge.id);
          const tileKey = grid.toKey(edge.to);
          seenShieldTiles.add(tileKey);
          if (recordTicks) {
            shieldedTileSet.add(tileKey);
            shieldHitMap.set(edge.id, { tileKey, edgeId: edge.id });
          }
          continue;
        }
        if (!redVisited[edge.to] && !redNewSet[edge.to]) {
          redNewSet[edge.to] = 1;
          redNewIdxs.push(edge.to);
          if (recordTicks) redParentEdge[edge.to] = { from: u, edgeId: edge.id };
        }
      }
    }

    // 2. Expand Green (same-tick collision still belongs to Red)
    for (let u = 0; u < grid.n; u += 1) {
      if (!greenVisited[u]) continue;
      for (const edge of grid.neighbors[u]) {
        if (placedSet.has(edge.id)) continue;
        if (edge.isGate && !gateOpened) continue;
        const v = edge.to;
        if (!greenVisited[v] && !greenCandSet[v] && !redVisited[v] && !redNewSet[v]) {
          greenCandSet[v] = 1;
          greenCandidateIdxs.push(v);
          if (edge.isGate) gateCrossed = true;
          if (recordTicks) greenParentEdge[v] = { from: u, edgeId: edge.id };
        }
      }
    }

    for (const idx of redNewIdxs) {
      redVisited[idx] = 1;
      redList.push(idx);
    }
    for (const idx of greenCandidateIdxs) {
      greenVisited[idx] = 1;
      greenList.push(idx);
    }

    if (recordTicks) {
      blockedHitsTotal += blockedHitsSet.size;
    }

    // 3. Check Relay (⚡) status
    const compromisedRelay = grid.relayIdxs.find((rIdx) => redVisited[rIdx]);
    const breachedSafe = grid.safeIdxs.find((sIdx) => redVisited[sIdx]);

    let openedThisTick = false;
    if (compromisedRelay === undefined && !gateOpened) {
      const allRelaysLit = grid.relayIdxs.every((rIdx) => greenVisited[rIdx]);
      if (allRelaysLit) {
        relayLit = true;
        gateOpened = true;
        openedThisTick = true;
      }
    }

    if (recordTicks) {
      ticks.push({
        tick,
        redTiles: redList.map(grid.toKey),
        greenTiles: greenList.map(grid.toKey),
        redNew: redNewIdxs.map(grid.toKey),
        greenNew: greenCandidateIdxs.map(grid.toKey),
        blockedHits: [...blockedHitsSet].sort(),
        shieldedTiles: [...shieldedTileSet].sort(),
        shieldHits: [...shieldHitMap.values()].sort((a, b) => a.edgeId.localeCompare(b.edgeId)),
        relayLit,
        gateOpened,
      });
    }

    if (compromisedRelay !== undefined) {
      failTile = grid.toKey(compromisedRelay);
      failReason = 'Red reached Relay (⚡) first — gate stayed locked';
      break;
    }

    if (breachedSafe !== undefined) {
      failTile = grid.toKey(breachedSafe);
      failReason = 'Red breached Safe (★)';
      break;
    }

    const allSafesReached = grid.safeIdxs.every((sIdx) => greenVisited[sIdx]);
    if (allSafesReached && !canRedReachTargets(grid, placedSet, redVisited, greenVisited, gateOpened, targetSet)) {
      won = true;
      break;
    }

    if (redNewIdxs.length === 0 && greenCandidateIdxs.length === 0 && !openedThisTick) {
      const missingRelay = grid.relayIdxs.find((rIdx) => !greenVisited[rIdx]);
      if (missingRelay !== undefined) {
        failTile = grid.toKey(missingRelay);
        failReason = 'Green got cut off from Relay (⚡) — gate stayed locked';
      } else {
        const missingSafe = grid.safeIdxs.find((sIdx) => !greenVisited[sIdx]);
        failTile = missingSafe !== undefined ? grid.toKey(missingSafe) : null;
        failReason = "Green couldn't reach Safe (★)";
      }
      break;
    }
  }

  return {
    won,
    ticks,
    failReason,
    failTile,
    relayLit,
    gateOpened,
    gateCrossed,
    blockedHitsTotal,
    tickCount,
    shieldHitsTotal: seenShieldEdges.size,
    shieldedTilesTotal: seenShieldTiles.size,
    finalRedTiles: redList.map(grid.toKey),
    finalGreenTiles: greenList.map(grid.toKey),
    redParentEdge,
    greenParentEdge,
    relaySet,
    safeSet,
  };
}

function findOptimalPlacements(pack, grid) {
  const edges = grid.interactiveList;
  const maxK = Math.min(pack.par, pack.wallBudget, edges.length);
  const winningBySize = new Map();

  for (let k = 0; k <= maxK; k += 1) {
    const wins = [];
    const current = [];
    const backtrack = (startIdx) => {
      if (current.length === k) {
        const sim = simulateWaves(pack, current, { grid, recordTicks: false });
        if (sim.won) {
          wins.push({ walls: [...current], gateCrossed: sim.gateCrossed });
        }
        return;
      }
      const need = k - current.length;
      for (let i = startIdx; i <= edges.length - need; i += 1) {
        current.push(edges[i]);
        backtrack(i + 1);
        current.pop();
      }
    };
    backtrack(0);
    winningBySize.set(k, wins);
  }

  return winningBySize;
}

function validatePackStructure(pack) {
  const errors = [];
  if (!pack || typeof pack !== 'object') {
    return { errors: ['Pack must be an object'], grid: null };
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
  if (!Number.isInteger(pack.par) || pack.par < 2) {
    errors.push('pack.par must be an integer >= 2');
  }
  if (!Number.isInteger(pack.wallBudget) || pack.wallBudget < (pack.par ?? 2)) {
    errors.push('pack.wallBudget must be an integer >= pack.par');
  }
  for (const field of ['redStarts', 'greenStarts', 'relays', 'safes']) {
    if (!Array.isArray(pack[field]) || pack[field].length === 0) {
      errors.push(`pack.${field} must be a non-empty array`);
    }
  }
  if (errors.length > 0) return { errors, grid: null };

  const allGridEdges = new Set(getAllGridEdges(pack.rows, pack.cols));
  for (const wall of pack.permWalls ?? []) {
    const parsed = parseEdgeId(wall);
    if (!parsed || parsed.id !== wall || !allGridEdges.has(wall)) {
      errors.push(`Invalid permanent wall edge "${String(wall)}"`);
    }
  }
  for (const gate of pack.gates ?? []) {
    const parsed = parseEdgeId(gate);
    if (!parsed || parsed.id !== gate || !allGridEdges.has(gate)) {
      errors.push(`Invalid gate edge "${String(gate)}"`);
    }
    if ((pack.permWalls ?? []).includes(gate)) {
      errors.push(`Edge "${gate}" cannot be both permWall and gate`);
    }
  }
  if (!Array.isArray(pack.gates) || pack.gates.length === 0) {
    errors.push('pack.gates must include at least 1 gate edge');
  }

  const seenTiles = new Set();
  for (const field of ['redStarts', 'greenStarts', 'relays', 'safes']) {
    for (const tile of pack[field]) {
      const p = parseCell(tile);
      if (!p || p.r < 1 || p.r > pack.rows || p.c < 1 || p.c > pack.cols || cellKey(p.r, p.c) !== tile) {
        errors.push(`Invalid tile "${String(tile)}" in ${field}`);
      } else if (seenTiles.has(tile)) {
        errors.push(`Duplicate special tile "${tile}"`);
      } else {
        seenTiles.add(tile);
      }
    }
  }

  if (errors.length > 0) return { errors, grid: null };
  return { errors, grid: buildGridIndex(pack) };
}

function normalizeWalls(pack, walls) {
  if (!Array.isArray(walls)) throw new TypeError('walls must be an array');
  const valid = new Set(getInteractiveEdges(pack));
  const unique = new Set();
  for (const raw of walls) {
    const parsed = parseEdgeId(raw);
    if (!parsed || parsed.id !== raw || !valid.has(raw)) {
      throw new TypeError(`Invalid wall edgeId "${String(raw)}"`);
    }
    unique.add(raw);
  }
  if (unique.size > pack.wallBudget) {
    throw new TypeError(`Wall count ${unique.size} exceeds wallBudget ${pack.wallBudget}`);
  }
  return [...unique].sort();
}

function makeSimulationSummary(sim) {
  return {
    won: sim.won,
    failReason: sim.failReason,
    failTile: sim.failTile,
    tickCount: Math.max(0, sim.ticks.length - 1),
  };
}

function cachePackConfig(pack) {
  const packHash = computePackHash(pack);
  if (!PACK_CACHE.has(packHash)) {
    PACK_CACHE.set(packHash, Object.freeze({
      id: pack.id,
      label: pack.label ?? pack.id,
      rows: pack.rows,
      cols: pack.cols,
      redStarts: [...(pack.redStarts ?? [])],
      greenStarts: [...(pack.greenStarts ?? [])],
      relays: [...(pack.relays ?? [])],
      safes: [...(pack.safes ?? [])],
      permWalls: [...(pack.permWalls ?? [])],
      gates: [...(pack.gates ?? [])],
      wallBudget: pack.wallBudget,
      par: pack.par,
      takeaway: pack.takeaway ?? '',
      apConnection: pack.apConnection ?? '',
    }));
  }
  return PACK_CACHE.get(packHash);
}

function resolvePack(state, packContext, packById) {
  return packContext ?? PACK_CACHE.get(state?.packHash) ?? packById?.get(state?.packId);
}

function sanitizeSavedState(pack, savedState) {
  const cached = cachePackConfig(pack);
  const expectedHash = computePackHash(cached);
  if (savedState === null || savedState === undefined) {
    return {
      v: 1,
      packId: cached.id,
      packHash: expectedHash,
      walls: [],
      simulation: null,
      actionsRun: false,
      runCount: 0,
    };
  }
  if (typeof savedState !== 'object' || Array.isArray(savedState)) {
    throw new TypeError('savedState must be a plain object');
  }
  if (savedState.packId !== cached.id) {
    throw new TypeError(`savedState packId "${savedState.packId}" does not match "${cached.id}"`);
  }
  if (savedState.packHash !== expectedHash) {
    throw new TypeError('savedState packHash mismatch');
  }
  const walls = normalizeWalls(cached, savedState.walls ?? []);
  const actionsRun = Boolean(savedState.actionsRun);
  const runCount = Number.isInteger(savedState.runCount) && savedState.runCount >= 0 ? savedState.runCount : 0;

  let simulation = null;
  if (actionsRun) {
    const sim = simulateWaves(cached, walls);
    simulation = makeSimulationSummary(sim);
  }

  return {
    v: 1,
    packId: cached.id,
    packHash: expectedHash,
    walls,
    simulation,
    actionsRun,
    runCount,
  };
}

function buildInteractiveEdgeList(pack) {
  const perm = new Set(pack.permWalls ?? []);
  const gate = new Set(pack.gates ?? []);
  return getAllGridEdges(pack.rows, pack.cols).map((id) => {
    const parsed = parseEdgeId(id);
    const kind = perm.has(id) ? 'perm' : gate.has(id) ? 'gate' : 'open';
    return {
      id,
      a: parsed.a,
      b: parsed.b,
      orientation: parsed.orientation,
      kind,
    };
  });
}

function traceSimulatedLeakDetails(pack, sim, targetTile) {
  const grid = buildGridIndex(pack);
  const targetIdx = grid.toIdx(targetTile);
  if (targetIdx < 0 || !sim.redParentEdge) return { tiles: [], edges: [] };
  const tiles = [targetTile];
  const edges = [];
  const visited = new Set();
  let cur = targetIdx;
  while (cur >= 0 && !visited.has(cur)) {
    visited.add(cur);
    const parent = sim.redParentEdge[cur];
    if (!parent) break;
    tiles.push(grid.toKey(parent.from));
    if (grid.interactiveSet.has(parent.edgeId)) {
      edges.push(parent.edgeId);
    }
    cur = parent.from;
  }
  return { tiles: tiles.reverse(), edges: edges.reverse() };
}

function traceSimulatedLeakPath(pack, sim, targetTile) {
  const grid = buildGridIndex(pack);
  const targetIdx = grid.toIdx(targetTile);
  if (targetIdx < 0 || !sim.redParentEdge) return [];
  const edges = [];
  const visited = new Set();
  let cur = targetIdx;
  while (cur >= 0 && !visited.has(cur)) {
    visited.add(cur);
    const parent = sim.redParentEdge[cur];
    if (!parent) break;
    if (grid.interactiveSet.has(parent.edgeId)) {
      edges.push(parent.edgeId);
    }
    cur = parent.from;
  }
  return edges;
}

function formatTileLandmark(pack, r, c) {
  const key = `${r},${c}`;
  if ((pack.redStarts ?? []).includes(key)) return `Breach (R${r} C${c})`;
  if ((pack.greenStarts ?? []).includes(key)) return `Patch (R${r} C${c})`;
  if ((pack.relays ?? []).includes(key)) return `Relay (R${r} C${c})`;
  if ((pack.safes ?? []).includes(key)) return `Safe (R${r} C${c})`;
  return `R${r} C${c}`;
}

function formatEdgeHuman(edgeId, pack = null) {
  const parsed = parseEdgeId(edgeId);
  if (!parsed) return edgeId;
  if (pack) {
    return `${formatTileLandmark(pack, parsed.a.r, parsed.a.c)} / ${formatTileLandmark(pack, parsed.b.r, parsed.b.c)}`;
  }
  return `R${parsed.a.r} C${parsed.a.c} / R${parsed.b.r} C${parsed.b.c}`;
}

function computeBlindHint(state, pack) {
  const sim = simulateWaves(pack, state.walls);
  if (sim.won && !state.actionsRun) {
    return {
      text: 'Your current barriers hold back Red and guide Green to Safe (★) — press Run Waves!',
      targetIds: [],
      leakTile: null,
    };
  }
  if (sim.won) {
    return null;
  }

  const grid = buildGridIndex(pack);
  const placedSet = new Set(state.walls);

  // Check if Red reached ⚡ or ★ -> trace the exact simulated leak path
  if (
    sim.failTile &&
    sim.finalRedTiles.includes(sim.failTile) &&
    (grid.relayIdxs.includes(grid.toIdx(sim.failTile)) || grid.safeIdxs.includes(grid.toIdx(sim.failTile)))
  ) {
    const pathEdges = traceSimulatedLeakPath(pack, sim, sim.failTile);
    const candidateEdges = pathEdges.slice(0, 2);
    const tileLabel = grid.relayIdxs.includes(grid.toIdx(sim.failTile)) ? 'Relay (⚡)' : 'Safe (★)';
    const reachTick = sim.ticks.find((t) => t.redNew.includes(sim.failTile))?.tick ?? Math.max(1, sim.ticks.length - 1);
    const focusEdge = candidateEdges[candidateEdges.length - 1] ?? pathEdges[0] ?? null;
    const text = focusEdge
      ? `Red reaches ${tileLabel} on tick ${reachTick} - try blocking the highlighted gap at ${formatEdgeHuman(focusEdge, pack)}.`
      : `Red reaches ${tileLabel} on tick ${reachTick} before Green can secure it.`;
    return {
      text,
      targetIds: candidateEdges,
      leakTile: sim.failTile,
    };
  }

  // Otherwise Green was cut off from ⚡ or ★!
  // Check if removing one of the player's currently placed walls lets Green advance
  // WITHOUT introducing a Red compromise at Relay (⚡) or Safe (★)
  for (const wallId of state.walls) {
    const withoutWall = state.walls.filter((w) => w !== wallId);
    const testSim = simulateWaves(pack, withoutWall);
    const introducesRedCompromise = Boolean(
      !testSim.won &&
      testSim.failTile &&
      testSim.finalRedTiles.includes(testSim.failTile) &&
      (grid.relayIdxs.includes(grid.toIdx(testSim.failTile)) ||
        grid.safeIdxs.includes(grid.toIdx(testSim.failTile))),
    );
    if (!introducesRedCompromise && (testSim.won || testSim.finalGreenTiles.length > sim.finalGreenTiles.length)) {
      return {
        text: `Your barrier at ${formatEdgeHuman(wallId, pack)} is blocking Green's route - tap it to remove that wall.`,
        targetIds: [wallId],
        leakTile: sim.failTile,
      };
    }
  }

  // Or Red contaminated Green's corridor earlier — find where Red entered tiles adjacent to Green
  const greenFrontierEdges = [];
  for (const gKey of sim.finalGreenTiles) {
    const u = grid.toIdx(gKey);
    for (const edge of grid.neighbors[u]) {
      if (placedSet.has(edge.id) || !grid.interactiveSet.has(edge.id)) continue;
      const vKey = grid.toKey(edge.to);
      if (sim.finalRedTiles.includes(vKey)) {
        greenFrontierEdges.push(edge.id);
      }
    }
  }

  if (greenFrontierEdges.length > 0) {
    const edgeFocus = greenFrontierEdges[0];
    return {
      text: `Red contaminated Green's corridor at ${formatEdgeHuman(edgeFocus, pack)} - seal Red off earlier without trapping Green.`,
      targetIds: [edgeFocus],
      leakTile: sim.failTile,
    };
  }

  // Fallback: first open edge bordering Red's frontier so Green keeps room to advance
  for (const rKey of sim.finalRedTiles) {
    const u = grid.toIdx(rKey);
    for (const edge of grid.neighbors[u]) {
      if (placedSet.has(edge.id) || !grid.interactiveSet.has(edge.id)) continue;
      return {
        text: `Red is spreading past ${formatEdgeHuman(edge.id, pack)} - try adjusting barriers along Red's front.`,
        targetIds: [edge.id],
        leakTile: sim.failTile,
      };
    }
  }

  return {
    text: `${sim.failReason ?? 'Containment failed'} — adjust your barriers so Green reaches ⚡ before Red and enters ★.`,
    targetIds: [],
    leakTile: sim.failTile,
  };
}

export const engine = {
  init(pack, savedState = null) {
    return sanitizeSavedState(pack, savedState);
  },

  applyAction(state, action, packContext = null) {
    if (!action || typeof action !== 'object') {
      return { state, accepted: false, effects: ['invalid-action'], telemetryEvent: null };
    }
    const pack = resolvePack(state, packContext, this._packById);
    if (!pack) {
      throw new Error(`Pack "${state.packId}" not found for applyAction`);
    }

    if (state.actionsRun && state.simulation?.won) {
      return { state, accepted: false, effects: ['already-solved'], telemetryEvent: null };
    }

    if (action.type === 'TOGGLE_WALL') {
      const parsed = parseEdgeId(action.edgeId);
      const validEdges = new Set(getInteractiveEdges(pack));
      if (!parsed || parsed.id !== action.edgeId || !validEdges.has(parsed.id)) {
        return { state, accepted: false, effects: ['invalid-edge'], telemetryEvent: null };
      }

      const exists = state.walls.includes(parsed.id);
      if (!exists && state.walls.length >= pack.wallBudget) {
        return { state, accepted: false, effects: ['budget-full'], telemetryEvent: null };
      }

      const nextWalls = exists
        ? state.walls.filter((id) => id !== parsed.id)
        : [...state.walls, parsed.id].sort();

      const nextState = {
        ...state,
        walls: nextWalls,
        simulation: null,
        actionsRun: false,
      };
      return {
        state: nextState,
        accepted: true,
        undoable: true,
        effects: ['toggle-wall'],
        telemetryEvent: {
          event: 'action',
          detail: {
            type: 'TOGGLE_WALL',
            kind: parsed.id,
            edgeId: parsed.id,
            placed: !exists,
            active: !exists,
          },
        },
      };
    }

    if (action.type === 'RUN_WAVES') {
      const sim = simulateWaves(pack, state.walls);
      const nextRunCount = state.runCount + 1;
      const nextState = {
        ...state,
        actionsRun: true,
        runCount: nextRunCount,
        simulation: makeSimulationSummary(sim),
      };
      return {
        state: nextState,
        accepted: true,
        undoable: false,
        effects: ['sim_run'],
        telemetryEvent: {
          event: 'sim_run',
          detail: {
            type: 'RUN_WAVES',
            testRuns: nextRunCount,
            swaps: state.walls.length,
            allValid: sim.won,
            ...(sim.failReason ? { failReason: sim.failReason } : {}),
          },
        },
      };
    }

    return { state, accepted: false, effects: ['unknown-action'], telemetryEvent: null };
  },

  mergeUndoState(current, prev) {
    if (!prev || typeof prev !== 'object') return current;
    return {
      ...prev,
      runCount: Math.max(prev.runCount ?? 0, current?.runCount ?? 0),
    };
  },

  getView(state, packContext = null) {
    const pack = resolvePack(state, packContext, this._packById);
    if (!pack) {
      throw new Error(`Pack "${state.packId}" not found for getView`);
    }
    const sim = state.actionsRun ? simulateWaves(pack, state.walls) : null;
    const leakDetails = sim && !sim.won && sim.failTile && sim.finalRedTiles.includes(sim.failTile)
      ? traceSimulatedLeakDetails(pack, sim, sim.failTile)
      : { tiles: [], edges: [] };
    const wallsSet = new Set(state.walls);
    return {
      packId: pack.id,
      label: pack.label,
      rows: pack.rows,
      cols: pack.cols,
      redStarts: [...pack.redStarts],
      greenStarts: [...pack.greenStarts],
      relays: [...pack.relays],
      safes: [...pack.safes],
      permWalls: [...(pack.permWalls ?? [])],
      gates: [...(pack.gates ?? [])],
      edges: buildInteractiveEdgeList(pack).map((e) => ({
        ...e,
        placed: wallsSet.has(e.id),
      })),
      walls: [...state.walls],
      wallsPlaced: state.walls.length,
      wallBudget: pack.wallBudget,
      par: pack.par,
      moves: state.walls.length,
      tested: state.actionsRun,
      actionsRun: state.actionsRun,
      runCount: state.runCount,
      solved: Boolean(state.actionsRun && state.simulation?.won),
      failed: Boolean(state.actionsRun && state.simulation && !state.simulation.won),
      complete: Boolean(state.actionsRun && state.simulation?.won),
      canUndo: state.walls.length > 0 && !(state.actionsRun && state.simulation?.won),
      simulation: sim
        ? {
            won: sim.won,
            failReason: sim.failReason,
            failTile: sim.failTile,
            leakPathTiles: leakDetails.tiles,
            leakPathEdges: leakDetails.edges,
            relayLit: sim.relayLit,
            gateOpened: sim.gateOpened,
            blockedHitsTotal: sim.blockedHitsTotal,
            shieldHitsTotal: sim.shieldHitsTotal,
            ticks: sim.ticks,
          }
        : null,
    };
  },

  getResult(state, packContext = null) {
    const pack = resolvePack(state, packContext, this._packById);
    if (!pack) {
      throw new Error(`Pack "${state.packId}" not found for getResult`);
    }
    const won = Boolean(state.actionsRun && state.simulation?.won);
    const wallsCount = state.walls.length;
    const unit = wallsCount === 1 ? 'wall' : 'walls';
    return {
      complete: won,
      solved: won,
      score: wallsCount,
      par: pack.par,
      metricLabel: 'walls',
      shareStrip: `🛡️ Breach Quarantine · ${pack.label ?? pack.id} · ${wallsCount} ${unit} · Par ${pack.par}`,
      takeaway: pack.takeaway ?? '',
      apConnection: pack.apConnection ?? '',
    };
  },

  getProgress(state, packContext = null) {
    const pack = resolvePack(state, packContext, this._packById);
    const won = Boolean(state.actionsRun && state.simulation?.won);
    const max = pack?.par ?? 1;
    return {
      value: won ? Math.min(max, state.walls.length) : 0,
      max,
      moves: state.walls.length,
      runCount: state.runCount,
      tested: state.actionsRun,
    };
  },

  getHint(state, hintIndex = 0, packContext = null) {
    const pack = resolvePack(state, packContext, this._packById);
    if (!pack || state.simulation?.won || hintIndex < 0 || hintIndex > 2) return null;
    const hint = computeBlindHint(state, pack);
    if (!hint) return null;
    if (hintIndex === 0) return hint.text;
    if (hintIndex === 1) {
      if (hint.targetIds.length > 0) {
        return `${hint.text} Focus on the highlighted ${hint.targetIds.length === 1 ? 'wall slot' : 'wall slots'}.`;
      }
      return hint.text;
    }
    const sim = simulateWaves(pack, state.walls);
    return `${hint.text} (${state.walls.length}/${pack.wallBudget} walls placed; Red reached ${sim.finalRedTiles.length} tiles, Green reached ${sim.finalGreenTiles.length} tiles.)`;
  },

  getHintTarget(state, hintIndex = 0, packContext = null) {
    const pack = resolvePack(state, packContext, this._packById);
    if (!pack || state.simulation?.won || hintIndex < 0 || hintIndex > 2) return null;
    const hint = computeBlindHint(state, pack);
    if (!hint) return null;
    return {
      targetIds: hint.targetIds,
      leakTile: hint.leakTile,
    };
  },

  validatePack(pack) {
    const { errors, grid } = validatePackStructure(pack);
    if (errors.length > 0 || !grid) {
      return {
        valid: false,
        unique: false,
        solutionMode: 'unique-optimum',
        optimalCount: 0,
        par: pack?.par ?? null,
        nonTrivialDecoys: false,
        errors,
      };
    }

    const zeroSim = simulateWaves(pack, [], { grid, recordTicks: false });
    let nonTrivialDecoys = true;
    if (zeroSim.won) {
      errors.push('0 walls already wins');
      nonTrivialDecoys = false;
    } else if (!zeroSim.failReason || !/Red (reached Relay|breached Safe)/i.test(zeroSim.failReason)) {
      errors.push(`0 walls fails passively (${zeroSim.failReason}) rather than via Red breaching Relay/Safe`);
      nonTrivialDecoys = false;
    }

    const winningBySize = findOptimalPlacements(pack, grid);
    for (let k = 0; k < pack.par; k += 1) {
      const wins = winningBySize.get(k) ?? [];
      if (wins.length > 0) {
        errors.push(`Pack solved with ${k} walls (< par ${pack.par}): ${wins[0].walls.join(', ')}`);
        nonTrivialDecoys = false;
      }
    }

    const optimalWins = winningBySize.get(pack.par) ?? [];
    if (optimalWins.length === 0) {
      errors.push(`No winning placement found at par=${pack.par}`);
    } else if (!optimalWins.some((w) => w.gateCrossed)) {
      errors.push('Optimal placements never cross the gate');
    }

    return {
      valid: errors.length === 0,
      unique: optimalWins.length === 1,
      solutionMode: 'unique-optimum',
      optimalCount: optimalWins.length,
      par: pack.par,
      nonTrivialDecoys,
      errors,
    };
  },

  
};





export function registerPackLookup(packs) {
  engine._packById = new Map(packs.map((p) => [p.id, p]));
}
