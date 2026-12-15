import { assertValidDifficulty, DAILY_ID_PATTERN } from '../../core/engine-contract.mjs';

const PACK_CACHE = new Map();
const VALID_COLORS = new Set(['cyan', 'magenta', 'amber']);
const VALID_SHAPES = Object.freeze([
  'square',
  'circle',
  'plus',
  'x-shape',
  'diamond',
  'ring',
  'pinwheel',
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
  return `dep-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function rotateCellCW([r, c], gridSize) {
  return [c, gridSize - 1 - r];
}

function rotateCellCCW([r, c], gridSize) {
  return [gridSize - 1 - c, r];
}

function rotateCells(cells, gridSize, turns = 0) {
  const k = ((turns % 4) + 4) % 4;
  return cells.map(([r, c]) => {
    let nr = r;
    let nc = c;
    for (let step = 0; step < k; step += 1) {
      [nr, nc] = rotateCellCW([nr, nc], gridSize);
    }
    return [nr, nc];
  });
}

function cellKey(r, c) {
  return `${r},${c}`;
}

function assertC4MaskInvariant(cells, gridSize, label = 'maskCells') {
  const keySet = new Set(cells.map(([r, c]) => cellKey(r, c)));
  for (const [r, c] of cells) {
    const [nr, nc] = rotateCellCW([r, c], gridSize);
    if (!keySet.has(cellKey(nr, nc))) {
      throw new RangeError(
        `${label} is not 90-degree rotationally symmetric (C4 invariant): [${r}, ${c}] rotates to missing [${nr}, ${nc}]`,
      );
    }
  }
}

function resolveBoardMask(gridSize, shape = 'square', customMaskCells = null) {
  const N = Number(gridSize);
  if (!Number.isInteger(N) || N < 3 || N > 7) {
    throw new RangeError('gridSize must be an integer between 3 and 7');
  }
  const normalizedShape = shape ?? 'square';
  if (typeof normalizedShape !== 'string' || !VALID_SHAPES.includes(normalizedShape)) {
    throw new TypeError(`Unsupported board shape "${String(shape)}"; expected one of ${VALID_SHAPES.join(', ')}`);
  }

  if (customMaskCells !== null && customMaskCells !== undefined) {
    const custom = normalizeCellList(customMaskCells, N, 'pack.maskCells');
    assertC4MaskInvariant(custom, N, 'pack.maskCells');
    if (normalizedShape !== 'square' && custom.length >= N * N) {
      throw new RangeError(`Non-square shape "${normalizedShape}" must omit at least one cell`);
    }
    return custom;
  }

  const cells = [];
  const isCircleCell = (r, c) => {
    if (N <= 5) {
      return !((r === 0 || r === N - 1) && (c === 0 || c === N - 1));
    }
    return Math.min(r, N - 1 - r) + Math.min(c, N - 1 - c) >= 2;
  };

  const xOmitted6 = new Set(['0,2', '0,3', '2,0', '3,0', '2,5', '3,5', '5,2', '5,3']);
  const pinwheelOmitted5 = new Set(['0,0', '0,4', '4,4', '4,0', '0,3', '3,4', '4,1', '1,0']);
  const pinwheelOmitted4 = new Set(['0,1', '1,3', '3,2', '2,0']);
  const pinwheelOmitted6 = new Set([
    '0,0', '0,5', '5,5', '5,0',
    '0,4', '4,5', '5,1', '1,0',
    '0,3', '3,5', '5,2', '2,0',
  ]);
  const pinwheelOmitted7 = new Set([
    '0,0', '0,6', '6,6', '6,0',
    '0,5', '5,6', '6,1', '1,0',
    '0,4', '4,6', '6,2', '2,0',
    '1,5', '5,5', '5,1', '1,1',
  ]);

  for (let r = 0; r < N; r += 1) {
    for (let c = 0; c < N; c += 1) {
      let include = true;
      if (normalizedShape === 'square') {
        include = true;
      } else if (normalizedShape === 'circle') {
        include = isCircleCell(r, c);
      } else if (normalizedShape === 'plus') {
        if (N === 3) include = r === 1 || c === 1;
        else if (N === 4) include = (r >= 1 && r <= 2) || (c >= 1 && c <= 2);
        else if (N === 5) include = r === 2 || c === 2;
        else if (N === 6) include = (r >= 2 && r <= 3) || (c >= 2 && c <= 3);
        else include = (r >= 2 && r <= 4) || (c >= 2 && c <= 4);
      } else if (normalizedShape === 'x-shape') {
        if (N === 3) include = r === c || r + c === 2;
        else if (N === 4) include = r === c || r + c === 3;
        else if (N === 5) include = r === c || r + c === 4;
        else if (N === 6) {
          include = (Math.abs(r - c) <= 1 || Math.abs(r + c - 5) <= 1) && !xOmitted6.has(cellKey(r, c));
        } else include = Math.abs(r - c) <= 1 || Math.abs(r + c - (N - 1)) <= 1;
      } else if (normalizedShape === 'diamond') {
        const mid = (N - 1) / 2;
        const limit = N % 2 === 1 ? mid : N / 2;
        include = Math.abs(r - mid) + Math.abs(c - mid) <= limit;
      } else if (normalizedShape === 'ring') {
        const inCircle = isCircleCell(r, c);
        if (N === 3) include = inCircle && !(r === 1 && c === 1);
        else if (N === 4) include = inCircle && !(r >= 1 && r <= 2 && c >= 1 && c <= 2);
        else if (N === 5) include = inCircle && !(r === 2 && c === 2);
        else if (N === 6) include = inCircle && !(r >= 2 && r <= 3 && c >= 2 && c <= 3);
        else include = inCircle && !(r >= 2 && r <= 4 && c >= 2 && c <= 4);
      } else if (normalizedShape === 'pinwheel') {
        const k = cellKey(r, c);
        if (N === 3) include = !new Set(['0,1', '1,2', '2,1', '1,0']).has(k);
        else if (N === 4) include = !pinwheelOmitted4.has(k);
        else if (N === 5) include = !pinwheelOmitted5.has(k);
        else if (N === 6) include = !pinwheelOmitted6.has(k);
        else include = !pinwheelOmitted7.has(k);
      }
      if (include) {
        cells.push([r, c]);
      }
    }
  }

  assertC4MaskInvariant(cells, N, `shape "${normalizedShape}"`);
  if (normalizedShape !== 'square' && cells.length >= N * N) {
    throw new RangeError(`Non-square shape "${normalizedShape}" on ${N}x${N} must omit corners`);
  }
  return cells;
}

function normalizeCellList(rawCells, gridSize, label) {
  if (!Array.isArray(rawCells) || rawCells.length === 0) {
    throw new TypeError(`${label} must be a non-empty array of [row, col] coordinates`);
  }
  const seen = new Set();
  const out = [];
  for (const entry of rawCells) {
    if (!Array.isArray(entry) || entry.length !== 2) {
      throw new TypeError(`${label} entries must be [row, col] pairs`);
    }
    const r = Number(entry[0]);
    const c = Number(entry[1]);
    if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || r >= gridSize || c < 0 || c >= gridSize) {
      throw new RangeError(`${label} cell [${r}, ${c}] is out of bounds for ${gridSize}x${gridSize} grid`);
    }
    const k = cellKey(r, c);
    if (seen.has(k)) {
      throw new TypeError(`${label} contains duplicate cell [${r}, ${c}]`);
    }
    seen.add(k);
    out.push([r, c]);
  }
  out.sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
  return out;
}

function normalizePackConfig(pack) {
  if (!isPlainObject(pack)) {
    throw new TypeError('Double-Exposure Poster pack must be a plain object');
  }
  if (typeof pack.id !== 'string' || !DAILY_ID_PATTERN.test(pack.id)) {
    throw new TypeError(`pack.id must match ${DAILY_ID_PATTERN.toString()}`);
  }
  const gridSize = Number(pack.gridSize);
  if (!Number.isInteger(gridSize) || gridSize < 3 || gridSize > 7) {
    throw new RangeError('pack.gridSize must be an integer between 3 and 7');
  }
  if (typeof pack.par !== 'number' || !Number.isInteger(pack.par) || pack.par <= 0) {
    throw new TypeError('pack.par must be a positive integer');
  }
  assertValidDifficulty(pack.difficulty, `pack "${pack.id}" difficulty`);
  const shape = pack.shape ?? 'square';
  const maskCells = resolveBoardMask(gridSize, shape, pack.maskCells ?? null);
  const maskKeySet = new Set(maskCells.map(([r, c]) => cellKey(r, c)));

  if (!Array.isArray(pack.stencils) || pack.stencils.length < 2 || pack.stencils.length > 3) {
    throw new TypeError('pack.stencils must contain 2 or 3 stencils');
  }

  const stencils = pack.stencils.map((stencil, idx) => {
    if (!isPlainObject(stencil)) {
      throw new TypeError(`pack.stencils[${idx}] must be a plain object`);
    }
    const id = typeof stencil.id === 'string' ? stencil.id.trim() : '';
    if (!id || !DAILY_ID_PATTERN.test(id)) {
      throw new TypeError(`stencil.id must match ${DAILY_ID_PATTERN.toString()}`);
    }
    const color = typeof stencil.color === 'string' && VALID_COLORS.has(stencil.color)
      ? stencil.color
      : 'cyan';
    const initialRotation = Number(stencil.initialRotation ?? 0);
    if (!Number.isInteger(initialRotation) || initialRotation < 0 || initialRotation > 3) {
      throw new RangeError(`stencil "${id}" initialRotation must be 0, 1, 2, or 3`);
    }
    const cells = normalizeCellList(stencil.cells, gridSize, `stencil "${id}" cells`);
    for (const [r, c] of cells) {
      if (!maskKeySet.has(cellKey(r, c))) {
        throw new RangeError(`stencil "${id}" cell [${r}, ${c}] lies outside active "${shape}" cutout mask`);
      }
    }
    return {
      id,
      label: String(stencil.label ?? id),
      color,
      initialRotation,
      cells,
    };
  });

  if (new Set(stencils.map((s) => s.id)).size !== stencils.length) {
    throw new TypeError('pack.stencils IDs must be unique');
  }

  const targetCells = normalizeCellList(pack.targetCells, gridSize, 'pack.targetCells');
  for (const [r, c] of targetCells) {
    if (!maskKeySet.has(cellKey(r, c))) {
      throw new RangeError(`pack.targetCells cell [${r}, ${c}] lies outside active "${shape}" cutout mask`);
    }
  }

  const hasCustomMask = pack.maskCells !== null && pack.maskCells !== undefined;
  const serializedStencils = stencils.map((s) => ({
    id: s.id,
    color: s.color,
    initialRotation: s.initialRotation,
    cells: s.cells,
  }));
  // Preserve pre-Plan-98 packHash for default square boards so existing saved runs restore cleanly.
  const structuralGeometry = shape === 'square' && !hasCustomMask
    ? {
      id: pack.id,
      gridSize,
      stencils: serializedStencils,
      targetCells,
    }
    : {
      id: pack.id,
      gridSize,
      shape,
      maskCells,
      stencils: serializedStencils,
      targetCells,
    };

  const canonical = {
    id: pack.id,
    label: String(pack.label ?? pack.id),
    date: pack.date ?? null,
    difficulty: pack.difficulty,
    gridSize,
    shape,
    maskCells,
    par: pack.par,
    stencils,
    targetCells,
    takeaway: String(pack.takeaway ?? ''),
    apConnection: String(pack.apConnection ?? ''),
  };

  const packHash = hashString(JSON.stringify(structuralGeometry));
  return { packHash, config: Object.freeze(canonical) };
}

function getCachedPack(state) {
  const cached = PACK_CACHE.get(state?.packHash);
  if (!cached) {
    throw new Error('Double-Exposure Poster state references an uninitialized pack');
  }
  return cached;
}

function buildTargetGrid(config) {
  const N = config.gridSize;
  const grid = Array.from({ length: N }, () => new Array(N).fill(false));
  for (const [r, c] of config.targetCells) {
    grid[r][c] = true;
  }
  return grid;
}

function evaluateRotations(config, rotations) {
  const N = config.gridSize;
  const maskCells = Array.isArray(config.maskCells)
    ? config.maskCells
    : resolveBoardMask(N, config.shape ?? 'square', null);
  const cellCounts = Array.from({ length: N }, () => new Array(N).fill(0));
  const targetGrid = buildTargetGrid(config);

  for (let i = 0; i < config.stencils.length; i += 1) {
    const active = rotateCells(config.stencils[i].cells, N, rotations[i]);
    for (const [r, c] of active) {
      cellCounts[r][c] += 1;
    }
  }

  let matchedCount = 0;
  let matchingTargetCells = 0;
  let cancelledCount = 0;
  let overlapCount = 0;
  let triLayerCount = 0;
  const missingCells = [];
  const extraCells = [];

  for (const [r, c] of maskCells) {
    const count = cellCounts[r][c];
    const isInked = count % 2 === 1;
    const isTarget = targetGrid[r][c];
    if (count >= 2) overlapCount += 1;
    if (count >= 2 && !isInked) cancelledCount += 1;
    if (count >= 3 && isInked) triLayerCount += 1;
    if (isInked === isTarget) {
      matchedCount += 1;
      if (isTarget) matchingTargetCells += 1;
    } else if (isTarget && !isInked) {
      missingCells.push([r, c]);
    } else if (!isTarget && isInked) {
      extraCells.push([r, c]);
    }
  }

  const totalCells = maskCells.length;
  return {
    cellCounts,
    matchedCount,
    totalCells,
    matchingTargetCells,
    cancelledCount,
    overlapCount,
    triLayerCount,
    missingCells,
    extraCells,
    solved: matchedCount === totalCells,
  };
}

function quarterTurnDistance(fromRot, toRot) {
  const cw = ((toRot - fromRot) % 4 + 4) % 4;
  return Math.min(cw, 4 - cw);
}

function computeTupleDistance(initRotations, targetRotations) {
  let total = 0;
  for (let i = 0; i < initRotations.length; i += 1) {
    total += quarterTurnDistance(initRotations[i], targetRotations[i]);
  }
  return total;
}

function enumerateAllTuples(stencilCount) {
  const total = 4 ** stencilCount;
  const tuples = [];
  for (let mask = 0; mask < total; mask += 1) {
    const tuple = [];
    let rem = mask;
    for (let i = 0; i < stencilCount; i += 1) {
      tuple.push(rem % 4);
      rem = Math.floor(rem / 4);
    }
    tuples.push(tuple);
  }
  return tuples;
}

function footprintKey(cells) {
  return cells
    .map(([r, c]) => cellKey(r, c))
    .sort()
    .join('|');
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

  const initRotations = config.stencils.map((s) => s.initialRotation);
  const startEval = evaluateRotations(config, initRotations);
  if (startEval.solved) {
    errors.push('Initial stencil orientations already match target poster');
  }

  // Ensure each stencil has non-trivial rotational symmetry (>= 2 distinct footprints)
  for (const stencil of config.stencils) {
    const distinctMasks = new Set(
      [0, 1, 2, 3].map((rot) => footprintKey(rotateCells(stencil.cells, config.gridSize, rot))),
    );
    if (distinctMasks.size < 2) {
      errors.push(`Stencil "${stencil.id}" looks identical under all rotations`);
    }
  }

  const allTuples = enumerateAllTuples(config.stencils.length);
  const matchingSolutions = [];
  for (const tuple of allTuples) {
    const evalRes = evaluateRotations(config, tuple);
    if (evalRes.solved) {
      matchingSolutions.push({ tuple, evalRes });
    }
  }

  const unique = matchingSolutions.length === 1;
  if (!unique) {
    errors.push(
      matchingSolutions.length === 0
        ? 'No stencil orientation tuple matches target poster'
        : `Expected 1 unique solution, found ${matchingSolutions.length}`,
    );
  }

  const computedPar = unique
    ? computeTupleDistance(initRotations, matchingSolutions[0].tuple)
    : null;

  if (unique) {
    if (computedPar <= 0) {
      errors.push('Computed par must be positive');
    } else if (computedPar !== config.par) {
      errors.push(`pack.par (${config.par}) does not match shortest turn count (${computedPar})`);
    }
  }

  // Meaningful cancellation & multi-turn decoy checks
  let nonTrivialDecoys = false;
  if (unique && !startEval.solved && computedPar > 0) {
    const solEval = matchingSolutions[0].evalRes;
    const hasCancellation = startEval.overlapCount >= 1 || solEval.overlapCount >= 1;
    const dailyOverlapOk = computedPar === 1 ? hasCancellation : solEval.overlapCount >= 2;
    const triLayerOk = config.stencils.length < 3 || (solEval.cancelledCount >= 2 && solEval.triLayerCount >= 1);

    // Also verify no single stencil alone creates targetCells
    const targetMask = footprintKey(config.targetCells);
    const singleStencilSolves = config.stencils.some((stencil) =>
      [0, 1, 2, 3].some((rot) => footprintKey(rotateCells(stencil.cells, config.gridSize, rot)) === targetMask),
    );
    if (singleStencilSolves) {
      errors.push('A single stencil alone reproduces the entire target poster');
    }
    if (!dailyOverlapOk) {
      errors.push('True alignment must demonstrate overlapping ink cancellation');
    }
    if (!triLayerOk) {
      errors.push('3-stencil pack must demonstrate both 2-layer cancellation and 3-layer re-inking');
    }

    nonTrivialDecoys = !singleStencilSolves && dailyOverlapOk && triLayerOk;
  }

  return {
    valid: errors.length === 0,
    unique,
    par: computedPar && computedPar > 0 ? computedPar : null,
    nonTrivialDecoys,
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
    if (!Array.isArray(savedState.rotations) || savedState.rotations.length !== config.stencils.length) {
      throw new Error('Snapshot rotations length does not match pack stencils');
    }
    const rotations = savedState.rotations.map((val) => {
      if (!Number.isInteger(val) || val < 0 || val > 3) {
        throw new Error('Snapshot rotation values must be integers in 0..3');
      }
      return val;
    });
    if (!Number.isInteger(savedState.moves) || savedState.moves < 0) {
      throw new Error('Snapshot moves must be a nonnegative integer');
    }

    const evalRes = evaluateRotations(config, rotations);
    return {
      v: 1,
      packId: config.id,
      packHash,
      rotations,
      moves: savedState.moves,
      solved: evalRes.solved,
    };
  }

  const initialRotations = config.stencils.map((s) => s.initialRotation);
  const evalRes = evaluateRotations(config, initialRotations);
  return {
    v: 1,
    packId: config.id,
    packHash,
    rotations: initialRotations,
    moves: 0,
    solved: evalRes.solved,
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

  if (action.type !== 'ROTATE_STENCIL') {
    return { state, accepted: false, effects: [], telemetryEvent: null };
  }

  const stencilIndex = typeof action.stencilId === 'string'
    ? config.stencils.findIndex((s) => s.id === action.stencilId)
    : -1;
  const dir = action.dir;
  if (stencilIndex < 0 || (dir !== 'cw' && dir !== 'ccw')) {
    return {
      state,
      accepted: false,
      effects: ['invalid-rotation'],
      telemetryEvent: null,
    };
  }

  const delta = dir === 'cw' ? 1 : 3;
  const nextRotations = [...state.rotations];
  nextRotations[stencilIndex] = (nextRotations[stencilIndex] + delta) % 4;
  const nextMoves = state.moves + 1;
  const evalRes = evaluateRotations(config, nextRotations);

  const nextState = {
    v: 1,
    packId: config.id,
    packHash: state.packHash,
    rotations: nextRotations,
    moves: nextMoves,
    solved: evalRes.solved,
  };

  return {
    state: nextState,
    accepted: true,
    effects: evalRes.solved ? ['rotate_stencil', 'solved'] : ['rotate_stencil'],
    telemetryEvent: {
      event: 'action',
      detail: {
        type: 'ROTATE_STENCIL',
        stencilId: config.stencils[stencilIndex].id,
        kind: dir,
        solved: evalRes.solved,
        accepted: true,
      },
    },
  };
}

function getProgress(state) {
  const config = getCachedPack(state);
  const evalRes = evaluateRotations(config, state.rotations);
  return {
    value: evalRes.matchedCount,
    max: evalRes.totalCells,
    moves: state.moves,
    solved: Boolean(state.solved),
  };
}

function getView(state) {
  const config = getCachedPack(state);
  const evalRes = evaluateRotations(config, state.rotations);

  return {
    packId: config.id,
    label: config.label,
    date: config.date,
    difficulty: config.difficulty,
    gridSize: config.gridSize,
    shape: config.shape,
    maskCells: config.maskCells.map(([r, c]) => [r, c]),
    par: config.par,
    moves: state.moves,
    solved: Boolean(state.solved),
    targetCells: config.targetCells.map(([r, c]) => [r, c]),
    stencils: config.stencils.map((s, idx) => ({
      id: s.id,
      label: s.label,
      color: s.color,
      rotation: state.rotations[idx],
      baseCells: s.cells.map(([r, c]) => [r, c]),
      activeCells: rotateCells(s.cells, config.gridSize, state.rotations[idx]),
    })),
    cellCounts: evalRes.cellCounts,
    matchedCount: evalRes.matchedCount,
    totalCells: evalRes.totalCells,
    totalTargetCells: config.targetCells.length,
    matchingTargetCells: evalRes.matchingTargetCells,
    missingCount: evalRes.missingCells.length,
    extraCount: evalRes.extraCells.length,
    cancelledCount: evalRes.cancelledCount,
  };
}

function getResult(state) {
  const config = getCachedPack(state);
  const turnWord = state.moves === 1 ? 'turn' : 'turns';
  const statusBadge = state.solved ? '🟩' : '⬜';
  return {
    complete: Boolean(state.solved),
    solved: Boolean(state.solved),
    score: state.moves,
    par: config.par,
    metricLabel: 'turns',
    shareStrip: `🖼️ Double-Exposure Poster · ${config.label} · ${state.moves} ${turnWord} · Par ${config.par} ${statusBadge}`,
    takeaway: config.takeaway,
    apConnection: config.apConnection,
  };
}

function analyzeLiveMismatches(config, state) {
  const currentEval = evaluateRotations(config, state.rotations);
  if (currentEval.solved) return null;

  const currentErrors = currentEval.missingCells.length + currentEval.extraCells.length;
  const mismatchKeys = new Set([
    ...currentEval.missingCells.map(([r, c]) => cellKey(r, c)),
    ...currentEval.extraCells.map(([r, c]) => cellKey(r, c)),
  ]);

  const candidates = config.stencils.map((stencil, idx) => {
    const cwRots = [...state.rotations];
    cwRots[idx] = (cwRots[idx] + 1) % 4;
    const cwEval = evaluateRotations(config, cwRots);
    const cwErrors = cwEval.missingCells.length + cwEval.extraCells.length;

    const ccwRots = [...state.rotations];
    ccwRots[idx] = (ccwRots[idx] + 3) % 4;
    const ccwEval = evaluateRotations(config, ccwRots);
    const ccwErrors = ccwEval.missingCells.length + ccwEval.extraCells.length;

    const bestOneTurnErrors = Math.min(cwErrors, ccwErrors);
    const bestDir = cwErrors <= ccwErrors ? 'cw' : 'ccw';
    const bestGain = currentErrors - bestOneTurnErrors;

    const currentCells = rotateCells(stencil.cells, config.gridSize, state.rotations[idx]);
    const cwCells = rotateCells(stencil.cells, config.gridSize, cwRots[idx]);
    const ccwCells = rotateCells(stencil.cells, config.gridSize, ccwRots[idx]);

    const touchedMismatches = new Set([
      ...currentCells.map(([r, c]) => cellKey(r, c)).filter((k) => mismatchKeys.has(k)),
      ...cwCells.map(([r, c]) => cellKey(r, c)).filter((k) => mismatchKeys.has(k)),
      ...ccwCells.map(([r, c]) => cellKey(r, c)).filter((k) => mismatchKeys.has(k)),
    ]).size;

    const extraTouches = currentCells.filter(([r, c]) =>
      currentEval.extraCells.some(([er, ec]) => er === r && ec === c),
    ).length;

    return {
      stencil,
      bestDir,
      bestGain,
      cwErrors,
      ccwErrors,
      touchedMismatches,
      extraTouches,
    };
  });

  candidates.sort((a, b) =>
    (b.bestGain - a.bestGain) ||
    (b.touchedMismatches - a.touchedMismatches) ||
    (b.extraTouches - a.extraTouches),
  );

  return { currentEval, currentErrors, candidates };
}

function findShortestRotationPath(config, startRotations) {
  const startEval = evaluateRotations(config, startRotations);
  if (startEval.solved) return [];

  const startKey = startRotations.join(',');
  const visited = new Set([startKey]);
  const queue = [{ tuple: [...startRotations], steps: [] }];
  let head = 0;

  while (head < queue.length) {
    const { tuple, steps } = queue[head];
    head += 1;
    for (let idx = 0; idx < config.stencils.length; idx += 1) {
      const stencil = config.stencils[idx];
      for (const dir of ['cw', 'ccw']) {
        const delta = dir === 'cw' ? 1 : 3;
        const nextTuple = [...tuple];
        nextTuple[idx] = (nextTuple[idx] + delta) % 4;
        const key = nextTuple.join(',');
        if (visited.has(key)) continue;
        visited.add(key);
        const nextSteps = [...steps, { stencil, idx, dir, nextTuple }];
        if (evaluateRotations(config, nextTuple).solved) {
          return nextSteps;
        }
        queue.push({ tuple: nextTuple, steps: nextSteps });
      }
    }
  }
  return null;
}

/**
 * Solution-blind progressive hint generator inspecting live mismatches
 * and shortest-path rotation distance (never reads any hidden answer field).
 */
function getHint(state, hintIndex = 0) {
  if (!Number.isInteger(hintIndex) || hintIndex < 0 || hintIndex > 2) return null;
  const config = getCachedPack(state);
  const analysis = analyzeLiveMismatches(config, state);
  if (!analysis) return null;

  const { currentEval, currentErrors, candidates } = analysis;
  const primary = candidates[0];
  const secondary = candidates[1] ?? primary;
  const pathSteps = findShortestRotationPath(config, state.rotations);
  const firstStep = pathSteps && pathSteps.length > 0 ? pathSteps[0] : null;

  const cancelledTargetCount = currentEval.missingCells.filter(
    ([r, c]) => currentEval.cellCounts[r][c] >= 2,
  ).length;

  if (hintIndex === 0) {
    const parts = [];
    if (currentEval.extraCells.length > 0 && currentEval.missingCells.length > 0) {
      parts.push(
        `${currentEval.missingCells.length} poster square${currentEval.missingCells.length === 1 ? '' : 's'} still need ink and ${currentEval.extraCells.length} extra square${currentEval.extraCells.length === 1 ? '' : 's'} are over-inked.`,
      );
    } else if (currentEval.missingCells.length > 0) {
      parts.push(
        `${currentEval.missingCells.length} poster square${currentEval.missingCells.length === 1 ? ' is' : 's are'} still blank.`,
      );
    } else {
      parts.push(
        `${currentEval.extraCells.length} extra square${currentEval.extraCells.length === 1 ? ' needs' : 's need'} to clear.`,
      );
    }
    if (cancelledTargetCount > 0) {
      parts.push(
        `${cancelledTargetCount} target square${cancelledTargetCount === 1 ? ' is' : 's are'} currently cancelled clear by overlapping ink.`,
      );
    }
    const targetStencil = firstStep ? firstStep.stencil : primary.stencil;
    const dir = firstStep ? firstStep.dir : primary.bestDir;
    const dirHint = dir === 'cw'
      ? 'clockwise (tap it)'
      : 'counter-clockwise (tap ↺ or press ←)';
    const remNote = firstStep
      ? (pathSteps.length === 1 ? 'that matches the poster.' : `${pathSteps.length} turns from here.`)
      : `it affects ${primary.touchedMismatches} mismatched squares.`;
    parts.push(`Try rotating ${targetStencil.label} ${dirHint} — ${remNote}`);
    return {
      text: parts.join(' '),
      target: {
        stencilId: targetStencil.id,
        targetIds: [targetStencil.id],
      },
    };
  }

  if (hintIndex === 1) {
    if (firstStep) {
      const afterEval = evaluateRotations(config, firstStep.nextTuple);
      const afterErrors = afterEval.missingCells.length + afterEval.extraCells.length;
      const label = firstStep.stencil.label;
      let text;
      if (firstStep.dir === 'cw') {
        text = afterErrors < currentErrors
          ? `Rotating ${label} one quarter-turn clockwise (tap) cuts live mismatches from ${currentErrors} to ${afterErrors}.`
          : `Rotating ${label} one quarter-turn clockwise (tap) aligns its ink for the next overlap.`;
      } else {
        text = afterErrors < currentErrors
          ? `Tap ↺ on ${label} or use ← to turn it counter-clockwise — that cuts live mismatches from ${currentErrors} to ${afterErrors}.`
          : `Tap ↺ on ${label} or use ← to turn it counter-clockwise — that aligns its ink for the next overlap.`;
      }
      return {
        text,
        target: {
          stencilId: firstStep.stencil.id,
          targetIds: [firstStep.stencil.id],
        },
      };
    }

    const fallbackText = primary.bestGain > 0
      ? (primary.bestDir === 'cw'
        ? `Rotating ${primary.stencil.label} one quarter-turn clockwise (tap) cuts live mismatches from ${currentErrors} to ${currentErrors - primary.bestGain}.`
        : `Tap ↺ on ${primary.stencil.label} or use ← to turn it counter-clockwise — that cuts live mismatches from ${currentErrors} to ${currentErrors - primary.bestGain}.`)
      : `Turn ${primary.stencil.label} to align its ink and open space for another plate.`;
    return {
      text: fallbackText,
      target: {
        stencilId: primary.stencil.id,
        targetIds: [primary.stencil.id],
      },
    };
  }

  const followStep = pathSteps?.find((s) => s.stencil.id !== firstStep?.stencil.id) ?? firstStep;
  const targetStencil = followStep?.stencil ?? (secondary.touchedMismatches > 0 ? secondary.stencil : primary.stencil);
  return {
    text: `Check how ${targetStencil.label} overlaps the other plates — matching two inks on an unwanted square cancels it clear to match the blank poster.`,
    target: {
      stencilId: targetStencil.id,
      targetIds: [targetStencil.id],
    },
  };
}

function getHintTarget(state, hintIndex = 0) {
  return getHint(state, hintIndex)?.target ?? null;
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


