import { assertValidDailyId, assertValidDifficulty } from '../../core/engine-contract.mjs';

const PACK_CACHE = new Map();

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function cellKey(r, c) {
  return `${r},${c}`;
}

function parseCellKey(raw) {
  if (typeof raw !== 'string') return null;
  const m = /^(\d+),(\d+)$/.exec(raw.trim());
  if (!m) return null;
  return { r: Number(m[1]), c: Number(m[2]) };
}

function gateKey(r1, c1, r2, c2) {
  return `${r1},${c1}<${r2},${c2}`;
}

function gateDomId(g) {
  return `gh-gate-${g.r1}-${g.c1}-${g.r2}-${g.c2}`;
}

function cellDomId(r, c) {
  return `gh-cell-${r}-${c}`;
}

function computePackHash(pack) {
  const canonical = JSON.stringify({
    id: pack.id,
    size: pack.size,
    gates: pack.gates,
    givens: pack.givens,
    par: pack.par,
  });
  let hash = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i += 1) {
    hash ^= canonical.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `gh-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function gateOrientation(g) {
  if (g.r1 === g.r2) return 'h';
  return 'v';
}

// Standard mathematical inequality: wide open mouth faces the taller tower (cell 2).
function gateSymbol(g) {
  if (g.r1 === g.r2) return g.c2 > g.c1 ? '<' : '>';
  return g.r2 > g.r1 ? '^' : 'v';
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
  try {
    assertValidDifficulty(pack.difficulty, 'pack.difficulty');
  } catch (err) {
    errors.push(err.message);
  }
  const difficulty = pack.difficulty;
  const size = pack.size;
  if (!Number.isInteger(size) || (size !== 3 && size !== 4 && size !== 5)) {
    errors.push('pack.size must be 3, 4, or 5');
  }
  if (Number.isInteger(difficulty) && Number.isInteger(size)) {
    if (difficulty === 1 && size !== 3) errors.push('difficulty 1 packs must use a 3x3 grid');
    if ((difficulty === 2 || difficulty === 3) && size !== 4) errors.push('difficulty 2-3 packs must use a 4x4 grid');
    if (difficulty >= 4 && size !== 5) errors.push('difficulty 4-5 packs must use a 5x5 grid');
  }

  const GATE_RANGES = { 1: [2, 4], 2: [7, 10], 3: [7, 10], 4: [12, 16], 5: [12, 18] };
  if (!Array.isArray(pack.gates)) {
    errors.push('pack.gates must be an array');
  } else if (Number.isInteger(difficulty) && GATE_RANGES[difficulty]) {
    const [lo, hi] = GATE_RANGES[difficulty];
    if (pack.gates.length < lo || pack.gates.length > hi) {
      errors.push(`difficulty ${difficulty} packs need ${lo}-${hi} gates, got ${pack.gates.length}`);
    }
  }

  if (!Array.isArray(pack.givens)) {
    errors.push('pack.givens must be an array');
  } else if (Number.isInteger(difficulty)) {
    if (difficulty <= 3 && (pack.givens.length < 1 || pack.givens.length > 2)) {
      errors.push(`difficulty ${difficulty} packs need 1-2 givens, got ${pack.givens.length}`);
    }
    if (difficulty >= 4 && pack.givens.length !== 1) {
      errors.push(`difficulty ${difficulty} packs need exactly 1 given, got ${pack.givens.length}`);
    }
  }

  if (pack.par !== 1) {
    errors.push('pack.par must be 1 (a single building check)');
  }

  if (errors.length > 0) {
    return { errors, index: null };
  }

  const N = size;
  const inBounds = (r, c) => Number.isInteger(r) && Number.isInteger(c) && r >= 1 && r <= N && c >= 1 && c <= N;

  const gates = [];
  const gateKeys = new Set();
  for (const raw of pack.gates) {
    if (!isPlainObject(raw) || !inBounds(raw.r1, raw.c1) || !inBounds(raw.r2, raw.c2)) {
      errors.push(`Gate ${JSON.stringify(raw)} must link two in-bounds squares`);
      continue;
    }
    if (Math.abs(raw.r1 - raw.r2) + Math.abs(raw.c1 - raw.c2) !== 1) {
      errors.push(`Gate (${raw.r1},${raw.c1})-(${raw.r2},${raw.c2}) must join side-by-side buildings`);
      continue;
    }
    const key = gateKey(raw.r1, raw.c1, raw.r2, raw.c2);
    const flip = gateKey(raw.r2, raw.c2, raw.r1, raw.c1);
    if (gateKeys.has(key) || gateKeys.has(flip)) {
      errors.push(`Duplicate gate ${key}`);
      continue;
    }
    gateKeys.add(key);
    gates.push({ r1: raw.r1, c1: raw.c1, r2: raw.r2, c2: raw.c2, key });
  }

  const givens = new Map();
  for (const raw of pack.givens) {
    if (!isPlainObject(raw) || !inBounds(raw.r, raw.c)) {
      errors.push(`Given ${JSON.stringify(raw)} must sit inside the grid`);
      continue;
    }
    if (!Number.isInteger(raw.value) || raw.value < 1 || raw.value > N) {
      errors.push(`Given at (${raw.r},${raw.c}) must hold a height from 1 to ${N}`);
      continue;
    }
    const key = cellKey(raw.r, raw.c);
    if (givens.has(key)) {
      errors.push(`Duplicate given at (${key})`);
      continue;
    }
    givens.set(key, raw.value);
  }

  if (errors.length > 0) {
    return { errors, index: null };
  }

  return {
    errors,
    index: Object.freeze({
      id: pack.id,
      label: pack.label ?? pack.id,
      difficulty,
      size: N,
      gates: Object.freeze(gates.map((g) => Object.freeze({ ...g }))),
      givens,
      par: 1,
      takeaway: pack.takeaway ?? '',
      apConnection: pack.apConnection ?? '',
      packHash: computePackHash(pack),
    }),
  };
}

function cachePackConfig(pack) {
  const hash = computePackHash(pack);
  if (!PACK_CACHE.has(hash)) {
    const { errors, index } = validateAndIndexPack(pack);
    if (errors.length > 0 || !index) {
      throw new TypeError(`Invalid pack "${pack?.id}": ${errors.join('; ')}`);
    }
    PACK_CACHE.set(hash, index);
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

// Exhaustive grid search with a solution cap. Skips gate objects listed in skipGateKeys.
function countCompletions(index, cap = 2, skipGateKeys = null) {
  const N = index.size;
  const grid = new Array(N * N).fill(0);
  for (const [key, value] of index.givens) {
    const pt = parseCellKey(key);
    grid[(pt.r - 1) * N + (pt.c - 1)] = value;
  }
  const gates = skipGateKeys
    ? index.gates.filter((g) => !skipGateKeys.has(g.key))
    : index.gates;
  const gatesByCell = new Map();
  for (const g of gates) {
    const k1 = cellKey(g.r1, g.c1);
    const k2 = cellKey(g.r2, g.c2);
    if (!gatesByCell.has(k1)) gatesByCell.set(k1, []);
    if (!gatesByCell.has(k2)) gatesByCell.set(k2, []);
    gatesByCell.get(k1).push(g);
    gatesByCell.get(k2).push(g);
  }
  const rowUsed = Array.from({ length: N }, () => new Array(N + 1).fill(false));
  const colUsed = Array.from({ length: N }, () => new Array(N + 1).fill(false));
  for (let r = 1; r <= N; r += 1) {
    for (let c = 1; c <= N; c += 1) {
      const v = grid[(r - 1) * N + (c - 1)];
      if (v !== 0) {
        if (rowUsed[r - 1][v] || colUsed[c - 1][v]) return { count: 2, sample: null };
        rowUsed[r - 1][v] = true;
        colUsed[c - 1][v] = true;
      }
    }
  }
  // Early gate check on fully given endpoints.
  for (const g of gates) {
    const a = grid[(g.r1 - 1) * N + (g.c1 - 1)];
    const b = grid[(g.r2 - 1) * N + (g.c2 - 1)];
    if (a !== 0 && b !== 0 && !(a < b)) return { count: 0, sample: null };
  }
  const order = [];
  for (let r = 1; r <= N; r += 1) {
    for (let c = 1; c <= N; c += 1) {
      if (grid[(r - 1) * N + (c - 1)] === 0) order.push([r, c]);
    }
  }
  let count = 0;
  let sample = null;
  const at = (r, c) => grid[(r - 1) * N + (c - 1)];

  const backtrack = (pos) => {
    if (count >= cap) return;
    if (pos === order.length) {
      count += 1;
      if (sample === null) sample = grid.slice();
      return;
    }
    const [r, c] = order[pos];
    for (let v = 1; v <= N; v += 1) {
      if (rowUsed[r - 1][v] || colUsed[c - 1][v]) continue;
      let gateOk = true;
      for (const g of gatesByCell.get(cellKey(r, c)) ?? []) {
        const otherR = g.r1 === r && g.c1 === c ? g.r2 : g.r1;
        const otherC = g.r1 === r && g.c1 === c ? g.c2 : g.c1;
        const other = at(otherR, otherC);
        if (other === 0) continue;
        const mineIsFirst = g.r1 === r && g.c1 === c;
        const first = mineIsFirst ? v : other;
        const second = mineIsFirst ? other : v;
        if (!(first < second)) {
          gateOk = false;
          break;
        }
      }
      if (!gateOk) continue;
      grid[(r - 1) * N + (c - 1)] = v;
      rowUsed[r - 1][v] = true;
      colUsed[c - 1][v] = true;
      backtrack(pos + 1);
      grid[(r - 1) * N + (c - 1)] = 0;
      rowUsed[r - 1][v] = false;
      colUsed[c - 1][v] = false;
      if (count >= cap) return;
    }
  };
  backtrack(0);
  return { count, sample };
}

// Forward-checking row-local greedy solver: solves each row independently
// using only givens and same-row horizontal gates (lexicographically smallest
// feasible row permutation), ignoring other rows, columns, and vertical gates.
// Boards needing cross-axis column propagation defeat it.
function greedyRowSortSolve(index) {
  const N = index.size;
  const grid = new Array(N * N).fill(0);
  const at = (r, c) => grid[(r - 1) * N + (c - 1)];
  const set = (r, c, v) => {
    grid[(r - 1) * N + (c - 1)] = v;
  };
  for (let r = 1; r <= N; r += 1) {
    const rowGates = index.gates.filter((g) => g.r1 === r && g.r2 === r);
    const fixed = new Array(N + 1).fill(0);
    const used = new Array(N + 1).fill(false);
    for (let c = 1; c <= N; c += 1) {
      const v = index.givens.get(cellKey(r, c)) ?? 0;
      if (v !== 0) {
        if (used[v]) return null;
        fixed[c] = v;
        used[v] = true;
      }
    }
    const rowVals = fixed.slice();
    const solveRow = (c) => {
      if (c > N) return true;
      if (fixed[c] !== 0) {
        for (const g of rowGates) {
          const otherC = g.c1 === c ? g.c2 : (g.c2 === c ? g.c1 : 0);
          if (otherC > 0 && otherC < c) {
            const ok = g.c1 === c ? rowVals[c] < rowVals[otherC] : rowVals[otherC] < rowVals[c];
            if (!ok) return false;
          }
        }
        return solveRow(c + 1);
      }
      for (let v = 1; v <= N; v += 1) {
        if (used[v]) continue;
        rowVals[c] = v;
        let ok = true;
        for (const g of rowGates) {
          const otherC = g.c1 === c ? g.c2 : (g.c2 === c ? g.c1 : 0);
          if (otherC > 0 && (otherC < c || fixed[otherC] !== 0)) {
            const valid = g.c1 === c ? v < rowVals[otherC] : rowVals[otherC] < v;
            if (!valid) {
              ok = false;
              break;
            }
          }
        }
        if (!ok) continue;
        used[v] = true;
        if (solveRow(c + 1)) return true;
        used[v] = false;
        rowVals[c] = 0;
      }
      return false;
    };
    if (!solveRow(1)) return null;
    for (let c = 1; c <= N; c += 1) {
      set(r, c, rowVals[c]);
    }
  }
  // Full-board verification: columns plus every gate.
  for (let c = 1; c <= N; c += 1) {
    const seen = new Set();
    for (let r = 1; r <= N; r += 1) {
      const v = at(r, c);
      if (v === 0 || seen.has(v)) return null;
      seen.add(v);
    }
  }
  for (const g of index.gates) {
    if (!(at(g.r1, g.c1) < at(g.r2, g.c2))) return null;
  }
  return grid.slice();
}

function findUniqueSolution(index) {
  const { count, sample } = countCompletions(index, 2, null);
  if (count !== 1 || !sample) {
    throw new Error(`Pack "${index.id}" does not have a unique solution`);
  }
  return sample;
}

function firstOpenCellKey(index) {
  for (let r = 1; r <= index.size; r += 1) {
    for (let c = 1; c <= index.size; c += 1) {
      const key = cellKey(r, c);
      if (!index.givens.has(key)) return key;
    }
  }
  return '1,1';
}

function sanitizeSavedState(pack, savedState) {
  const index = cachePackConfig(pack);
  const N = index.size;
  if (savedState === null || savedState === undefined) {
    return {
      v: 1,
      packId: index.id,
      packHash: index.packHash,
      grid: new Array(N * N).fill(0),
      checks: 0,
      checked: false,
      status: null,
      sel: firstOpenCellKey(index),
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
  const grid = new Array(N * N).fill(0);
  if (Array.isArray(savedState.grid) && savedState.grid.length === N * N) {
    for (let i = 0; i < grid.length; i += 1) {
      const v = savedState.grid[i];
      grid[i] = Number.isInteger(v) && v >= 0 && v <= N ? v : 0;
    }
  }
  // Fixed blocks always win over restored entries.
  for (const [key, value] of index.givens) {
    const pt = parseCellKey(key);
    grid[(pt.r - 1) * N + (pt.c - 1)] = 0;
  }
  const checks = Number.isInteger(savedState.checks) && savedState.checks >= 0 ? savedState.checks : 0;
  let sel = firstOpenCellKey(index);
  if (typeof savedState.sel === 'string') {
    const pt = parseCellKey(savedState.sel);
    if (pt && pt.r >= 1 && pt.r <= N && pt.c >= 1 && pt.c <= N) sel = savedState.sel;
  }
  return {
    v: 1,
    packId: index.id,
    packHash: index.packHash,
    grid,
    checks,
    checked: false,
    status: null,
    sel,
  };
}

function parseActionCell(action, index) {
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
  if (r < 1 || r > index.size || c < 1 || c > index.size) return null;
  return { r, c, key: cellKey(r, c) };
}

// Visible-board analysis shared by getView and getHint. Never reads the solution.
function analyzeBoard(index, grid) {
  const N = index.size;
  const at = (r, c) => grid[(r - 1) * N + (c - 1)];
  const valueAt = (r, c) => {
    const given = index.givens.get(cellKey(r, c));
    if (given !== undefined) return given;
    return at(r, c);
  };
  let filled = 0;
  for (let r = 1; r <= N; r += 1) {
    for (let c = 1; c <= N; c += 1) {
      if (valueAt(r, c) !== 0) filled += 1;
    }
  }
  const dupKeys = [];
  const dupSeen = new Set();
  const markDup = (key) => {
    if (!dupSeen.has(key)) {
      dupSeen.add(key);
      dupKeys.push(key);
    }
  };
  for (let r = 1; r <= N; r += 1) {
    const byValue = new Map();
    for (let c = 1; c <= N; c += 1) {
      const v = valueAt(r, c);
      if (v === 0) continue;
      if (!byValue.has(v)) byValue.set(v, []);
      byValue.get(v).push(cellKey(r, c));
    }
    for (const keys of byValue.values()) {
      if (keys.length > 1) keys.forEach(markDup);
    }
  }
  for (let c = 1; c <= N; c += 1) {
    const byValue = new Map();
    for (let r = 1; r <= N; r += 1) {
      const v = valueAt(r, c);
      if (v === 0) continue;
      if (!byValue.has(v)) byValue.set(v, []);
      byValue.get(v).push(cellKey(r, c));
    }
    for (const keys of byValue.values()) {
      if (keys.length > 1) keys.forEach(markDup);
    }
  }
  const brokenGates = [];
  for (const g of index.gates) {
    const a = valueAt(g.r1, g.c1);
    const b = valueAt(g.r2, g.c2);
    if (a !== 0 && b !== 0 && !(a < b)) brokenGates.push(g);
  }
  const missing = N * N - filled;
  return { valueAt, filled, missing, dupKeys, brokenGates, full: missing === 0 };
}

// Heights an empty block could still take under visible row/column/gate rules.
function legalHeights(index, grid, analysis, r, c) {
  const N = index.size;
  if (analysis.valueAt(r, c) !== 0) return [];
  const out = [];
  for (let v = 1; v <= N; v += 1) {
    let ok = true;
    for (let cc = 1; cc <= N && ok; cc += 1) {
      if (cc !== c && analysis.valueAt(r, cc) === v) ok = false;
    }
    for (let rr = 1; rr <= N && ok; rr += 1) {
      if (rr !== r && analysis.valueAt(rr, c) === v) ok = false;
    }
    if (!ok) continue;
    for (const g of index.gates) {
      const isFirst = g.r1 === r && g.c1 === c;
      const isSecond = g.r2 === r && g.c2 === c;
      if (!isFirst && !isSecond) continue;
      const other = isFirst ? analysis.valueAt(g.r2, g.c2) : analysis.valueAt(g.r1, g.c1);
      if (other === 0) continue;
      const first = isFirst ? v : other;
      const second = isFirst ? other : v;
      if (!(first < second)) {
        ok = false;
        break;
      }
    }
    if (ok) out.push(v);
  }
  return out;
}

function describeDuplicate(analysis) {
  if (analysis.dupKeys.length === 0) return null;
  const key = analysis.dupKeys[0];
  const pt = parseCellKey(key);
  const v = analysis.valueAt(pt.r, pt.c);
  const rowClash = analysis.dupKeys.some((k) => {
    const p = parseCellKey(k);
    return p.r === pt.r && k !== key && analysis.valueAt(p.r, p.c) === v;
  });
  const lane = rowClash ? `Row ${pt.r}` : `Column ${pt.c}`;
  const targetIds = analysis.dupKeys.filter((k) => {
    const p = parseCellKey(k);
    return analysis.valueAt(p.r, p.c) === v && (rowClash ? p.r === pt.r : p.c === pt.c);
  }).map((k) => {
    const p = parseCellKey(k);
    return cellDomId(p.r, p.c);
  });
  return {
    text: `${lane} has two ${v}-floor buildings - each row and column uses every height once.`,
    targetIds,
  };
}

function buildHintCandidates(index, grid, analysis) {
  const candidates = [];
  const dupInfo = describeDuplicate(analysis);
  if (dupInfo) {
    candidates.push(dupInfo);
  }
  if (analysis.brokenGates.length > 0) {
    const g = analysis.brokenGates[0];
    candidates.push({
      text: `Gate between row ${g.r1} column ${g.c1} and row ${g.r2} column ${g.c2} is backwards - the wide side must face the taller building.`,
      targetIds: [gateDomId(g), cellDomId(g.r1, g.c1), cellDomId(g.r2, g.c2)],
    });
  }
  // Never present single-height deductions as guaranteed facts when current entries already conflict.
  if (candidates.length > 0) {
    return candidates;
  }

  const N = index.size;
  const forced = [];
  const deadEnds = [];
  for (let r = 1; r <= N; r += 1) {
    for (let c = 1; c <= N; c += 1) {
      if (analysis.valueAt(r, c) !== 0) continue;
      const legal = legalHeights(index, grid, analysis, r, c);
      if (legal.length === 0) deadEnds.push({ r, c });
      else if (legal.length === 1) forced.push({ r, c, v: legal[0] });
    }
  }
  if (deadEnds.length > 0) {
    const d = deadEnds[0];
    candidates.push({
      text: `No height still fits in row ${d.r} column ${d.c} with your current entries. One or more earlier buildings may need a different height.`,
      targetIds: [cellDomId(d.r, d.c)],
    });
    return candidates;
  }
  for (const f of forced) {
    candidates.push({
      text: `Only ${f.v} ${f.v === 1 ? 'floor' : 'floors'} still fits in row ${f.r} column ${f.c} based on your current board.`,
      targetIds: [cellDomId(f.r, f.c)],
    });
  }
  if (analysis.missing > 0) {
    candidates.push({
      text: `${analysis.missing} ${analysis.missing === 1 ? 'building square' : 'building squares'} still ${analysis.missing === 1 ? 'needs' : 'need'} a height. Use 1 to ${N} floors once per row and column.`,
      targetIds: [],
    });
  } else {
    candidates.push({
      text: 'Every building has a height. Press Check Buildings to verify rows, columns, and < or > gates.',
      targetIds: ['gh-check-btn'],
    });
  }
  return candidates;
}

function formatStatusMessage(index, analysis, status, checked = false) {
  if (status === 'ok') {
    return 'Buildings verified! Every row, column, and < or > gate checks out.';
  }
  if (status === 'missing') {
    const missingText = `${analysis.missing} ${analysis.missing === 1 ? 'building square' : 'building squares'} still ${analysis.missing === 1 ? 'needs' : 'need'} a height`;
    const dupInfo = describeDuplicate(analysis);
    if (dupInfo) {
      return `${dupInfo.text} (${missingText}.)`;
    }
    const g = analysis.brokenGates[0];
    if (g) {
      return `Gate between row ${g.r1} column ${g.c1} and row ${g.r2} column ${g.c2} is backwards - the wide side must face the taller building (${missingText}.)`;
    }
    return `${missingText} before checking.`;
  }
  if (status === 'invalid') {
    const dupInfo = describeDuplicate(analysis);
    if (dupInfo) {
      return dupInfo.text;
    }
    const g = analysis.brokenGates[0];
    if (g) {
      return `Gate between row ${g.r1} column ${g.c1} and row ${g.r2} column ${g.c2} is backwards - the wide side must face the taller building.`;
    }
  }
  if (!checked) {
    const dupInfo = describeDuplicate(analysis);
    if (dupInfo) {
      return `Local clash: ${dupInfo.text}`;
    }
    const g = analysis.brokenGates[0];
    if (g) {
      return `Local clash: Gate between row ${g.r1} column ${g.c1} and row ${g.r2} column ${g.c2} is backwards - the wide side must face the taller building.`;
    }
  }
  if (analysis.filled <= index.givens.size) {
    return `Tap a building square, then choose 1 to ${index.size} floors below (or use Arrows + 1-${index.size}).`;
  }
  return `${analysis.filled} of ${index.size * index.size} buildings have heights. Press Check Buildings when ready.`;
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

    if (action.type === 'SELECT_CELL') {
      const pt = parseActionCell(action, index);
      if (!pt) {
        return { state, accepted: false, effects: ['out-of-bounds'], telemetryEvent: null };
      }
      return {
        state: { ...state, grid: state.grid.slice(), sel: pt.key },
        accepted: true,
        undoable: false,
        effects: ['select-cell'],
        telemetryEvent: null,
      };
    }

    const solved = Boolean(state.checked && state.status === 'ok');
    if (solved && (action.type === 'SET_CELL' || action.type === 'CLEAR_CELL' || action.type === 'CHECK_GRID')) {
      return { state, accepted: false, effects: ['already-solved'], telemetryEvent: null };
    }

    if (action.type === 'SET_CELL') {
      const pt = parseActionCell(action, index);
      if (!pt) {
        return { state, accepted: false, effects: ['out-of-bounds'], telemetryEvent: null };
      }
      if (index.givens.has(pt.key)) {
        return { state, accepted: false, effects: ['fixed-cell'], telemetryEvent: null };
      }
      const value = action.value;
      if (!Number.isInteger(value) || value < 1 || value > index.size) {
        return { state, accepted: false, effects: ['invalid-value'], telemetryEvent: null };
      }
      const nextGrid = state.grid.slice();
      nextGrid[(pt.r - 1) * index.size + (pt.c - 1)] = value;
      return {
        state: { ...state, grid: nextGrid, checked: false, status: null, sel: pt.key },
        accepted: true,
        undoable: true,
        effects: ['set-cell'],
        telemetryEvent: {
          event: 'action',
          detail: { type: 'SET_CELL', cellId: pt.key, value, filled: nextGrid.filter((v) => v !== 0).length },
        },
      };
    }

    if (action.type === 'CLEAR_CELL') {
      const pt = parseActionCell(action, index);
      if (!pt) {
        return { state, accepted: false, effects: ['out-of-bounds'], telemetryEvent: null };
      }
      if (index.givens.has(pt.key)) {
        return { state, accepted: false, effects: ['fixed-cell'], telemetryEvent: null };
      }
      const nextGrid = state.grid.slice();
      nextGrid[(pt.r - 1) * index.size + (pt.c - 1)] = 0;
      return {
        state: { ...state, grid: nextGrid, checked: false, status: null, sel: pt.key },
        accepted: true,
        undoable: true,
        effects: ['clear-cell'],
        telemetryEvent: {
          event: 'action',
          detail: { type: 'CLEAR_CELL', cellId: pt.key },
        },
      };
    }

    if (action.type === 'CHECK_GRID') {
      const analysis = analyzeBoard(index, state.grid);
      if (!analysis.full) {
        return {
          state: { ...state, grid: state.grid.slice(), checked: true, status: 'missing' },
          accepted: true,
          undoable: false,
          effects: ['check', 'check-missing'],
          telemetryEvent: {
            event: 'sim_run',
            detail: { type: 'CHECK_GRID', full: false, missing: analysis.missing },
          },
        };
      }
      const nextChecks = state.checks + 1;
      const invalid = analysis.dupKeys.length > 0 || analysis.brokenGates.length > 0;
      const status = invalid ? 'invalid' : 'ok';
      return {
        state: { ...state, grid: state.grid.slice(), checked: true, status, checks: nextChecks },
        accepted: true,
        undoable: false,
        effects: ['check', status === 'ok' ? 'solved' : 'check-fail'],
        telemetryEvent: {
          event: 'sim_run',
          detail: {
            type: 'CHECK_GRID',
            full: true,
            allValid: status === 'ok',
            checkRuns: nextChecks,
            dupCount: analysis.dupKeys.length,
            brokenGateCount: analysis.brokenGates.length,
            ...(status !== 'ok' ? { failReason: analysis.dupKeys.length > 0 ? 'duplicate' : 'gate' } : {}),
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
      checks: Math.max(prev.checks ?? 0, current?.checks ?? 0),
    };
  },

  getView(state, packContext = null) {
    const index = resolvePackConfig(state, packContext, this._packById);
    if (!index) {
      throw new Error(`Pack "${state.packId}" not found for getView`);
    }
    const N = index.size;
    const analysis = analyzeBoard(index, state.grid);
    const showViolations = Boolean(state.checked && state.status !== 'ok');
    const dupKeys = showViolations ? analysis.dupKeys : [];
    const brokenGates = showViolations ? analysis.brokenGates : [];
    const dupSet = new Set(dupKeys);
    const brokenGateKeys = new Set(brokenGates.map((g) => g.key));
    const cells = [];
    for (let r = 1; r <= N; r += 1) {
      for (let c = 1; c <= N; c += 1) {
        const key = cellKey(r, c);
        const given = index.givens.get(key);
        cells.push({
          r,
          c,
          key,
          domId: cellDomId(r, c),
          value: given !== undefined ? given : (analysis.valueAt(r, c) || null),
          given: given !== undefined,
          selected: state.sel === key,
          duplicate: dupSet.has(key),
          inBrokenGate: brokenGates.some((g) => cellKey(g.r1, g.c1) === key || cellKey(g.r2, g.c2) === key),
        });
      }
    }
    const gates = index.gates.map((g) => ({
      key: g.key,
      domId: gateDomId(g),
      r1: g.r1,
      c1: g.c1,
      r2: g.r2,
      c2: g.c2,
      orientation: gateOrientation(g),
      symbol: gateSymbol(g),
      broken: brokenGateKeys.has(g.key),
    }));
    const liveDupKeys = analysis.dupKeys.slice();
    const liveBrokenGateKeys = analysis.brokenGates.map((g) => g.key);
    const solved = Boolean(state.checked && state.status === 'ok');
    return {
      packId: index.id,
      label: index.label,
      size: N,
      difficulty: index.difficulty,
      par: index.par,
      cells,
      gates,
      filled: analysis.filled,
      total: N * N,
      missing: analysis.missing,
      full: analysis.full,
      checked: Boolean(state.checked),
      status: state.status,
      dupKeys,
      brokenGateKeys: [...brokenGateKeys],
      liveDupKeys,
      liveBrokenGateKeys,
      checks: state.checks,
      solved,
      complete: solved,
      statusMessage: formatStatusMessage(index, analysis, state.status, Boolean(state.checked)),
    };
  },

  getResult(state, packContext = null) {
    const index = resolvePackConfig(state, packContext, this._packById);
    if (!index) {
      throw new Error(`Pack "${state.packId}" not found for getResult`);
    }
    const solved = Boolean(state.checked && state.status === 'ok');
    const unit = state.checks === 1 ? 'check' : 'checks';
    return {
      complete: solved,
      solved,
      score: state.checks,
      par: index.par,
      metricLabel: 'checks',
      shareStrip: `Gate Heights - ${index.label ?? index.id} - ${state.checks} ${unit} - Par ${index.par}`,
      takeaway: index.takeaway ?? '',
      apConnection: index.apConnection ?? '',
    };
  },

  getProgress(state, packContext = null) {
    const index = resolvePackConfig(state, packContext, this._packById);
    if (!index) {
      throw new Error(`Pack "${state.packId}" not found for getProgress`);
    }
    const analysis = analyzeBoard(index, state.grid);
    return {
      value: analysis.filled,
      max: index.size * index.size,
      filled: analysis.filled,
      solved: Boolean(state.checked && state.status === 'ok'),
    };
  },

  getHint(state, hintIndex = 0, packContext = null) {
    const index = resolvePackConfig(state, packContext, this._packById);
    if (!index) return null;
    if (state.checked && state.status === 'ok') return null;
    const step = Number.isInteger(hintIndex) && hintIndex >= 0 ? hintIndex : 0;
    const candidates = buildHintCandidates(index, state.grid, analyzeBoard(index, state.grid));
    if (candidates.length === 0) return null;
    const picked = candidates[step % candidates.length];
    return { text: picked.text, target: { targetIds: picked.targetIds } };
  },

  getHintTarget(state, hintIndex = 0, packContext = null) {
    const index = resolvePackConfig(state, packContext, this._packById);
    if (!index) return null;
    if (state.checked && state.status === 'ok') return null;
    const step = Number.isInteger(hintIndex) && hintIndex >= 0 ? hintIndex : 0;
    const candidates = buildHintCandidates(index, state.grid, analyzeBoard(index, state.grid));
    if (candidates.length === 0) return null;
    return { targetIds: candidates[step % candidates.length].targetIds };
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

    const { count } = countCompletions(index, 2, null);
    if (count === 0) {
      errors.push('No building layout fits these gates and givens');
    } else if (count > 1) {
      errors.push(`Multiple building layouts fit (${count}+); expected a unique solution`);
    }

    let greedyFail = null;
    if (index.difficulty >= 2) {
      let greedy = null;
      try {
        greedy = greedyRowSortSolve(index);
      } catch {
        greedy = null;
      }
      greedyFail = greedy === null;
      if (!greedyFail) {
        errors.push('Row-local forward-checking greedy solver solves this board; harder boards must need cross-axis propagation');
      }
    }

    // Individual necessity: EVERY gate must carry weight (removing any single gate permits 2+ skylines).
    let redundantGateCount = 0;
    for (const g of index.gates) {
      const skip = new Set([g.key]);
      const { count: reopened } = countCompletions(index, 2, skip);
      if (reopened <= 1) {
        redundantGateCount += 1;
        errors.push(`Gate ${g.key} is redundant (removing it still leaves ${reopened} solution)`);
      }
    }

    const nonTrivialDecoys =
      index.gates.length > 0 &&
      redundantGateCount === 0 &&
      (index.difficulty < 2 || greedyFail === true);

    return {
      valid: errors.length === 0,
      unique: count === 1,
      solutionMode: 'unique-solution',
      optimalCount: count > 1 ? 2 : count,
      par: index.par,
      nonTrivialDecoys,
      redundantGateCount,
      greedyFail,
      errors,
    };
  },

  
};



export function registerPackLookup(packs) {
  engine._packById = new Map(packs.map((p) => [p.id, p]));
}
