import { DAILY_ID_PATTERN } from '../../core/engine-contract.mjs';

const PACK_CACHE = new Map();
const TRUTH_CACHE = new Map();

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hashString(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `sr-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function cellKey(r, c) {
  return `${r},${c}`;
}

function parseCellId(cellId, rows, cols) {
  if (typeof cellId !== 'string') return null;
  const match = /^(\d+),(\d+)$/.exec(cellId.trim());
  if (!match) return null;
  const r = Number(match[1]);
  const c = Number(match[2]);
  if (!Number.isInteger(r) || r < 1 || r > rows || !Number.isInteger(c) || c < 1 || c > cols) {
    return null;
  }
  return cellKey(r, c);
}

function normalizeCellTuple(raw, label, rows, cols) {
  let r;
  let c;
  if (Array.isArray(raw) && raw.length === 2) {
    r = raw[0];
    c = raw[1];
  } else if (isPlainObject(raw)) {
    r = raw.r;
    c = raw.c;
  } else {
    throw new TypeError(`${label} must be [r, c] or { r, c }`);
  }
  if (!Number.isInteger(r) || r < 1 || r > rows || !Number.isInteger(c) || c < 1 || c > cols) {
    throw new RangeError(`${label} (${String(r)},${String(c)}) is outside ${rows}x${cols} radar grid`);
  }
  return cellKey(r, c);
}

function normalizeSensors(rawSensors, rows, cols) {
  if (!Array.isArray(rawSensors) || rawSensors.length < 3) {
    throw new TypeError('pack.sensors must be an array of at least 3 sensors');
  }
  const seenIds = new Set();
  const seenSignatures = new Set();
  const sensors = [];

  for (let i = 0; i < rawSensors.length; i += 1) {
    const raw = rawSensors[i];
    if (!isPlainObject(raw)) {
      throw new TypeError(`sensors[${i}] must be a plain object`);
    }
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    if (!/^[A-Z0-9]+$/.test(id)) {
      throw new TypeError(`sensors[${i}].id must be uppercase alphanumeric`);
    }
    if (seenIds.has(id)) {
      throw new Error(`Duplicate sensor id "${id}"`);
    }
    seenIds.add(id);

    if (!Array.isArray(raw.cells) || raw.cells.length === 0) {
      throw new TypeError(`sensors[${i}].cells must be a non-empty array`);
    }
    const cellSet = new Set();
    const cellIds = [];
    for (let j = 0; j < raw.cells.length; j += 1) {
      const ck = normalizeCellTuple(raw.cells[j], `sensors[${i}].cells[${j}]`, rows, cols);
      if (cellSet.has(ck)) {
        throw new Error(`sensors[${i}] has duplicate cell "${ck}"`);
      }
      cellSet.add(ck);
      cellIds.push(ck);
    }
    cellIds.sort();
    const sig = cellIds.join('|');
    if (seenSignatures.has(sig)) {
      throw new Error(`Sensor "${id}" duplicates another sensor's footprint`);
    }
    seenSignatures.add(sig);

    sensors.push(
      Object.freeze({
        id,
        name: String(raw.name ?? `Sensor ${id}`),
        cellIds: Object.freeze(cellIds),
        cellSet,
      }),
    );
  }

  return Object.freeze(sensors);
}

function normalizePackConfig(pack) {
  if (!isPlainObject(pack)) {
    throw new TypeError('Spoofed Radar pack must be a plain object');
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
  const spoofCount = Number(pack.spoofCount ?? 1);
  const sensors = normalizeSensors(pack.sensors, rows, cols);
  if (!Number.isInteger(spoofCount) || spoofCount < 1 || sensors.length - spoofCount < 2) {
    throw new RangeError('pack.spoofCount must be >= 1 and leave at least 2 truthful sensors');
  }

  const structuralGeometry = {
    id: pack.id,
    rows,
    cols,
    spoofCount,
    sensors: sensors.map((s) => ({ id: s.id, cellIds: s.cellIds })),
  };
  const packHash = hashString(JSON.stringify(structuralGeometry));

  const config = Object.freeze({
    id: pack.id,
    label: String(pack.label ?? pack.id),
    date: pack.date ?? null,
    rows,
    cols,
    par: pack.par,
    spoofCount,
    sensors,
    sensorIds: Object.freeze(sensors.map((s) => s.id)),
    sensorOrder: new Map(sensors.map((s, idx) => [s.id, idx])),
    takeaway: String(pack.takeaway ?? ''),
    apConnection: String(pack.apConnection ?? ''),
    packHash,
  });

  return { packHash, config };
}

function resolveConfig(packOrConfig) {
  if (
    isPlainObject(packOrConfig) &&
    Array.isArray(packOrConfig.sensors) &&
    packOrConfig.sensorOrder instanceof Map &&
    Object.isFrozen(packOrConfig)
  ) {
    return packOrConfig;
  }
  return normalizePackConfig(packOrConfig).config;
}

function getCachedPack(state) {
  const cached = PACK_CACHE.get(state?.packHash);
  if (!cached) {
    throw new Error('Spoofed Radar state references an uninitialized pack');
  }
  return cached;
}

function generateSubsets(items, size) {
  const results = [];
  const current = [];
  function backtrack(start) {
    if (current.length === size) {
      results.push([...current]);
      return;
    }
    const remaining = size - current.length;
    for (let i = start; i <= items.length - remaining; i += 1) {
      current.push(items[i]);
      backtrack(i + 1);
      current.pop();
    }
  }
  backtrack(0);
  return results;
}

function intersectSensors(sensorSubset) {
  if (sensorSubset.length === 0) return [];
  const [first, ...rest] = sensorSubset;
  return first.cellIds.filter((ck) => rest.every((sensor) => sensor.cellSet.has(ck)));
}

/**
 * Exhaustively enumerates all subsets of size (k - spoofCount) across k sensors
 * to verify unique consensus and non-trivial (k - spoofCount - 1) subsets.
 */
function analyzePackConsensus(packOrConfig) {
  const config = resolveConfig(packOrConfig);
  const k = config.sensors.length;
  const truthCount = k - config.spoofCount;
  const subsets = generateSubsets(config.sensors, truthCount);

  const nonEmptySubsets = [];
  for (const subset of subsets) {
    const common = intersectSensors(subset);
    if (common.length > 0) {
      nonEmptySubsets.push({
        truthIds: subset.map((s) => s.id),
        truthSensors: subset,
        commonCells: common,
      });
    }
  }

  const unique =
    nonEmptySubsets.length === 1 &&
    nonEmptySubsets[0].commonCells.length === 1;

  let beaconCell = null;
  let spoofedIds = [];
  let nonTrivialDecoys = false;
  let minPairwiseTruthSize = 0;

  if (unique) {
    const winning = nonEmptySubsets[0];
    beaconCell = winning.commonCells[0];
    const truthSet = new Set(winning.truthIds);
    spoofedIds = config.sensorIds.filter((id) => !truthSet.has(id));

    const reducedSubsets = generateSubsets(winning.truthSensors, truthCount - 1);
    minPairwiseTruthSize = Infinity;
    for (const sub of reducedSubsets) {
      const len = intersectSensors(sub).length;
      if (len < minPairwiseTruthSize) minPairwiseTruthSize = len;
    }
    nonTrivialDecoys = reducedSubsets.length > 0 && minPairwiseTruthSize >= 2;
  }

  return {
    unique,
    nonTrivialDecoys,
    nonEmptySubsetCount: nonEmptySubsets.length,
    minStrictTruthSubsetOverlap: Number.isFinite(minPairwiseTruthSize) ? minPairwiseTruthSize : 0,
    beaconCell,
    spoofedIds,
  };
}

function deriveTruth(config) {
  let cached = TRUTH_CACHE.get(config.packHash);
  if (!cached) {
    const analysis = analyzePackConsensus(config);
    if (!analysis.unique || !analysis.beaconCell) {
      throw new Error(`Pack "${config.id}" does not have a unique sensor consensus`);
    }
    cached = Object.freeze({
      beaconCell: analysis.beaconCell,
      spoofedIds: Object.freeze([...analysis.spoofedIds]),
      truthCount: config.sensors.length - config.spoofCount,
    });
    TRUTH_CACHE.set(config.packHash, cached);
  }
  return cached;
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

  if (config.par !== 1) {
    errors.push(`pack.par (${config.par}) must equal 1`);
  }

  const analysis = analyzePackConsensus(config);
  if (!analysis.unique) {
    if (analysis.nonEmptySubsetCount === 0) {
      errors.push('No (k - spoofCount) sensor subset shares a common cell');
    } else if (analysis.nonEmptySubsetCount > 1) {
      errors.push(
        `Multiple (${analysis.nonEmptySubsetCount}) sensor subsets share non-empty intersections (fake consensus exists)`,
      );
    } else {
      errors.push('Winning sensor subset intersection contains multiple cells instead of 1');
    }
  }
  if (analysis.unique && !analysis.nonTrivialDecoys) {
    errors.push('A strict subset of truthful sensors already narrows to <= 1 cell alone');
  }

  return {
    valid: errors.length === 0,
    unique: analysis.unique,
    par: config.par,
    nonTrivialDecoys: analysis.nonTrivialDecoys,
    errors,
  };
}



function sortSensorIds(config, ids) {
  return [...ids].sort(
    (a, b) => (config.sensorOrder.get(a) ?? 99) - (config.sensorOrder.get(b) ?? 99),
  );
}

function sameIdSet(a, b) {
  if (a.length !== b.length) return false;
  const setB = new Set(b);
  return a.every((id) => setB.has(id));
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
    if (!Array.isArray(savedState.vis)) {
      throw new TypeError('Snapshot vis must be an array');
    }
    const visSet = new Set();
    const truthCount = config.sensors.length - config.spoofCount;
    for (const id of savedState.vis) {
      if (!config.sensorOrder.has(id)) {
        throw new Error(`Snapshot vis references unknown sensor "${String(id)}"`);
      }
      visSet.add(id);
    }
    if (visSet.size > truthCount) {
      throw new Error('Snapshot visible sensors exceeds truthCount');
    }

    let cell = null;
    if (savedState.cell !== null && savedState.cell !== undefined) {
      cell = parseCellId(savedState.cell, config.rows, config.cols);
      if (!cell) {
        throw new Error(`Snapshot cell "${String(savedState.cell)}" is invalid`);
      }
    }

    if (!Array.isArray(savedState.liars)) {
      throw new TypeError('Snapshot liars must be an array');
    }
    const liarSet = new Set();
    for (const id of savedState.liars) {
      if (!config.sensorOrder.has(id)) {
        throw new Error(`Snapshot liars references unknown sensor "${String(id)}"`);
      }
      liarSet.add(id);
    }
    if (liarSet.size > config.spoofCount) {
      throw new Error('Snapshot liars exceeds spoofCount');
    }

    const wrong = savedState.wrong === undefined ? 0 : savedState.wrong;
    if (!Number.isInteger(wrong) || wrong < 0) {
      throw new Error('Snapshot wrong count must be a nonnegative integer');
    }
    const err = savedState.err === 1 ? 1 : 0;
    const solved = Boolean(savedState.solved);
    if (solved) {
      const truth = deriveTruth(config);
      if (cell !== truth.beaconCell || !sameIdSet([...liarSet], truth.spoofedIds)) {
        throw new Error('Snapshot solved flag does not match verified consensus');
      }
    }

    return {
      v: 1,
      packId: config.id,
      packHash,
      vis: sortSensorIds(config, visSet),
      cell,
      liars: sortSensorIds(config, liarSet),
      wrong,
      err,
      solved,
    };
  }

  const truthCount = config.sensors.length - config.spoofCount;
  return {
    v: 1,
    packId: config.id,
    packHash,
    vis: config.sensorIds.slice(0, Math.min(2, truthCount)),
    cell: null,
    liars: [],
    wrong: 0,
    err: 0,
    solved: false,
  };
}

function mergeUndoState(current, prev) {
  if (!isPlainObject(prev)) return current;
  if (!isPlainObject(current) || current.packHash !== prev.packHash) return prev;
  const mergedWrong = Math.max(
    Number.isInteger(current.wrong) ? current.wrong : 0,
    Number.isInteger(prev.wrong) ? prev.wrong : 0,
  );
  if (mergedWrong === prev.wrong) return prev;
  return {
    ...prev,
    wrong: mergedWrong,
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

  if (action.type === 'TOGGLE_SENSOR') {
    const sensorId = typeof action.sensorId === 'string' ? action.sensorId.trim() : '';
    if (!config.sensorOrder.has(sensorId)) {
      return { state, accepted: false, effects: ['unknown-sensor'], telemetryEvent: null };
    }
    const truthCount = config.sensors.length - config.spoofCount;
    const wasVisible = state.vis.includes(sensorId);
    if (!wasVisible && state.vis.length >= truthCount) {
      return {
        state,
        accepted: false,
        reason: `You can show at most ${truthCount} sweeps at once — turn off one sensor first.`,
        effects: ['sweep-limit'],
        telemetryEvent: null,
      };
    }
    const nextVis = wasVisible
      ? state.vis.filter((id) => id !== sensorId)
      : sortSensorIds(config, [...state.vis, sensorId]);

    const nextState = {
      ...state,
      vis: nextVis,
      err: 0,
    };
    return {
      state: nextState,
      accepted: true,
      undoable: true,
      effects: ['toggle-sensor'],
      telemetryEvent: {
        event: 'action',
        detail: {
          type: 'TOGGLE_SENSOR',
          sensorId,
          active: !wasVisible,
        },
      },
    };
  }

  if (action.type === 'SELECT_CELL') {
    const parsedCell = parseCellId(action.cellId, config.rows, config.cols);
    if (!parsedCell) {
      return { state, accepted: false, effects: ['invalid-cell'], telemetryEvent: null };
    }
    if (state.cell === parsedCell) {
      return { state, accepted: false, effects: ['noop-cell'], telemetryEvent: null };
    }
    const nextState = {
      ...state,
      cell: parsedCell,
      err: 0,
    };
    return {
      state: nextState,
      accepted: true,
      undoable: true,
      effects: ['select-cell'],
      telemetryEvent: {
        event: 'action',
        detail: {
          type: 'SELECT_CELL',
          cellId: parsedCell,
        },
      },
    };
  }

  if (action.type === 'TOGGLE_LIAR') {
    const sensorId = typeof action.sensorId === 'string' ? action.sensorId.trim() : '';
    if (!config.sensorOrder.has(sensorId)) {
      return { state, accepted: false, effects: ['unknown-sensor'], telemetryEvent: null };
    }
    const isMarked = state.liars.includes(sensorId);
    let nextLiars;
    let active;

    if (isMarked) {
      nextLiars = state.liars.filter((id) => id !== sensorId);
      active = false;
    } else if (state.liars.length < config.spoofCount) {
      nextLiars = sortSensorIds(config, [...state.liars, sensorId]);
      active = true;
    } else if (config.spoofCount === 1) {
      nextLiars = [sensorId];
      active = true;
    } else {
      return {
        state,
        accepted: false,
        reason: `You can flag at most ${config.spoofCount} sensors — unflag one first.`,
        effects: ['liar-limit'],
        telemetryEvent: null,
      };
    }

    const nextState = {
      ...state,
      liars: nextLiars,
      err: 0,
    };
    return {
      state: nextState,
      accepted: true,
      undoable: true,
      effects: ['toggle-liar'],
      telemetryEvent: {
        event: 'action',
        detail: {
          type: 'TOGGLE_LIAR',
          sensorId,
          active,
        },
      },
    };
  }

  if (action.type === 'LOCK_FIX') {
    if (!state.cell || state.liars.length !== config.spoofCount) {
      const needSensors = config.spoofCount === 1 ? '1 lying sensor' : `${config.spoofCount} lying sensors`;
      return {
        state,
        accepted: false,
        reason: `Pick a sector cell and flag ${needSensors} before locking your fix.`,
        effects: ['incomplete-fix'],
        telemetryEvent: null,
      };
    }

    const truth = deriveTruth(config);
    const isMatch = state.cell === truth.beaconCell && sameIdSet(state.liars, truth.spoofedIds);

    if (isMatch) {
      const nextState = {
        ...state,
        err: 0,
        solved: true,
      };
      return {
        state: nextState,
        accepted: true,
        undoable: false,
        effects: ['lock-fix', 'solved'],
        telemetryEvent: {
          event: 'action',
          detail: {
            type: 'LOCK_FIX',
            cellId: state.cell,
            wrongAttempts: state.wrong,
            solved: true,
          },
        },
      };
    }

    const nextState = {
      ...state,
      wrong: state.wrong + 1,
      err: 1,
    };
    return {
      state: nextState,
      accepted: true,
      undoable: false,
      effects: ['lock-fix', 'wrong-fix'],
      telemetryEvent: {
        event: 'action',
        detail: {
          type: 'LOCK_FIX',
          cellId: state.cell,
          wrongAttempts: nextState.wrong,
          solved: false,
        },
      },
    };
  }

  return { state, accepted: false, effects: ['unknown-action'], telemetryEvent: null };
}

function buildBlockedMessage(config, state) {
  if (state.err !== 1) return null;
  const truthCount = config.sensors.length - config.spoofCount;
  const outlierWord = config.spoofCount === 1 ? 'outlier' : 'outliers';
  return state.cell
    ? `Either sector (${state.cell}) or your flagged liar choice doesn't match — check which ${truthCount} sensors agree on (${state.cell}) and verify the ${outlierWord}.`
    : `Either that sector or your flagged liar choice doesn't match — check the ${truthCount} agreeing sweeps and verify the ${outlierWord}.`;
}

function getView(state) {
  const config = getCachedPack(state);
  const visSet = new Set(state.vis);
  const liarSet = new Set(state.liars);
  const visibleSensors = {};
  for (const id of config.sensorIds) {
    visibleSensors[id] = visSet.has(id);
  }

  const truthCount = config.sensors.length - config.spoofCount;
  const blockedMessage = buildBlockedMessage(config, state);

  return {
    packId: config.id,
    label: config.label,
    date: config.date,
    rows: config.rows,
    cols: config.cols,
    par: config.par,
    spoofCount: config.spoofCount,
    truthCount,
    sensors: config.sensors.map((s) => ({
      id: s.id,
      name: s.name,
      cells: [...s.cellIds],
      visible: visSet.has(s.id),
      flagged: liarSet.has(s.id),
    })),
    visibleSensors,
    selectedCell: state.cell,
    selectedLiars: [...state.liars],
    wrongAttempts: state.wrong,
    blockedMessage,
    ...(state.solved ? { canUndo: false } : {}),
    solved: Boolean(state.solved),
    complete: Boolean(state.solved),
  };
}

function getResult(state) {
  const config = getCachedPack(state);
  const solved = Boolean(state.solved);
  const score = solved ? 1 + state.wrong : state.wrong;
  const badge = solved ? (score <= config.par ? '⭐' : '🟡') : '⬜';

  return {
    complete: solved,
    solved,
    score,
    par: config.par,
    metricLabel: 'fixes',
    shareStrip: `📡 Spoofed Radar · ${config.label} · fixes ${score}/${config.par} ${badge}`,
    takeaway: config.takeaway,
    apConnection: config.apConnection,
  };
}

function getProgress(state) {
  const config = getCachedPack(state);
  const solved = Boolean(state.solved);
  return {
    value: solved ? 1 : 0,
    max: 1,
    wrongAttempts: state.wrong,
    spoofCount: config.spoofCount,
    solved,
  };
}

/**
 * Truly visible-only live hint computed exclusively from state.vis, state.liars,
 * state.cell, and visible sensor intersection geometry. Never calls deriveTruth()
 * and never leaks an unviewed OFF sensor's hidden truth status.
 */
function getHint(state, hintIndex = 0) {
  if (!Number.isInteger(hintIndex) || hintIndex < 0) return null;
  const config = getCachedPack(state);
  if (state.solved) return null;

  const truthCount = config.sensors.length - config.spoofCount;
  const visSet = new Set(state.vis);
  const visSensors = config.sensors.filter((s) => visSet.has(s.id));
  const visCommon = intersectSensors(visSensors);
  const offIds = config.sensorIds.filter((id) => !visSet.has(id));
  const visList = state.vis.length > 0 ? state.vis.join(', ') : 'none';

  if (state.vis.length < truthCount && offIds.length > 0) {
    const nextOff = offIds[hintIndex % offIds.length];
    const text =
      state.vis.length > 0 && visCommon.length === 0
        ? `Visible sweeps (${visList}) share no square — turn Sweep ON for Sensor ${nextOff} to test another overlap.`
        : `Only ${state.vis.length} of ${truthCount} sweeps are ON (${visList}) — turn Sweep ON for Sensor ${nextOff} to compare.`;
    return {
      text,
      target: {
        targetIds: [`sr-toggle-${nextOff}`],
        sensorId: nextOff,
        badge: 'HINT · SWEEP',
      },
    };
  }

  if (state.vis.length === truthCount) {
    if (visCommon.length === 0) {
      const nextOff = offIds.length > 0 ? offIds[hintIndex % offIds.length] : state.vis[0];
      return {
        text: `Visible sweeps (${visList}) share no square — at least one visible sensor is spoofed. Swap one OFF to test Sensor ${nextOff}.`,
        target: {
          targetIds: [`sr-toggle-${nextOff}`],
          sensorId: nextOff,
          badge: 'HINT · SWEEP',
        },
      };
    }

    if (visCommon.length === 1) {
      const candCell = visCommon[0];
      const offLabel = offIds.length > 0 ? offIds.join(', ') : 'none';
      const offNoun = offIds.length === 1 ? 'sensor' : 'sensors';
      const outlierWord = offIds.length === 1 ? 'outlier' : 'outliers';
      if (state.cell !== candCell) {
        const domId = `sr-cell-${candCell.replace(',', '-')}`;
        return {
          text: `All ${truthCount} visible sweeps (${visList}) agree at (${candCell}) — if they are honest, ${offLabel} would be the ${outlierWord}. Tap (${candCell}) to check.`,
          target: {
            targetIds: [domId],
            cellId: candCell,
            badge: 'HINT · TARGET',
          },
        };
      }
      const unflaggedOff = offIds.filter((id) => !state.liars.includes(id));
      if (unflaggedOff.length > 0 && state.liars.length < config.spoofCount) {
        const candLiar = unflaggedOff[hintIndex % unflaggedOff.length];
        return {
          text: `If visible sweeps (${visList}) agree at (${candCell}), the remaining OFF ${offNoun} (${offLabel}) would be the ${outlierWord} — flag Sensor ${candLiar} or swap sweeps to verify.`,
          target: {
            targetIds: [`sr-liar-${candLiar}`],
            sensorId: candLiar,
            badge: 'HINT · FLAG',
          },
        };
      }
      return {
        text: `Your sector (${candCell}) and ${state.liars.length}/${config.spoofCount} liar flags are ready — press Lock Beacon Fix to verify.`,
        target: {
          targetIds: ['sr-lock-btn'],
          badge: 'HINT · LOCK',
        },
      };
    }

    if (visCommon.length > 1) {
      const nextOff = offIds.length > 0 ? offIds[hintIndex % offIds.length] : state.vis[0];
      return {
        text: `Visible sweeps (${visList}) still overlap at ${visCommon.length} squares — swap one OFF and turn Sensor ${nextOff} ON to narrow it to 1.`,
        target: {
          targetIds: [`sr-toggle-${nextOff}`],
          sensorId: nextOff,
          badge: 'HINT · SWEEP',
        },
      };
    }
  }

  return {
    text: `Compare ${truthCount} sweeps ON at once until they meet at 1 square, pick that sector, and flag ${config.spoofCount} liar${config.spoofCount === 1 ? '' : 's'}.`,
    target: {
      targetIds: [state.cell ? 'sr-lock-btn' : `sr-toggle-${config.sensorIds[0]}`],
      badge: 'HINT · SWEEP',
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
  mergeUndoState,
});


