import { DAILY_ID_PATTERN } from '../../core/engine-contract.mjs';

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
  return `bts-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function normalizeLevels(rawLevels, columnId) {
  if (!Array.isArray(rawLevels) || rawLevels.length < 2) {
    throw new TypeError(`Column "${columnId}" must define at least 2 blur levels`);
  }
  const out = [];
  for (let i = 0; i < rawLevels.length; i += 1) {
    const lvl = rawLevels[i];
    if (!isPlainObject(lvl)) {
      throw new TypeError(`Column "${columnId}" level[${i}] must be a plain object`);
    }
    const label = typeof lvl.label === 'string' ? lvl.label.trim() : '';
    if (!label) {
      throw new TypeError(`Column "${columnId}" level[${i}].label must be a non-empty string`);
    }
    const cost = Number(lvl.cost);
    if (!Number.isInteger(cost) || cost < 0) {
      throw new TypeError(`Column "${columnId}" level[${i}].cost must be a nonnegative integer`);
    }
    if (i === 0 && cost !== 0) {
      throw new RangeError(`Column "${columnId}" level[0].cost must be 0`);
    }
    if (i > 0 && cost <= out[i - 1].cost) {
      throw new RangeError(`Column "${columnId}" level costs must strictly increase`);
    }
    out.push(Object.freeze({ label, cost }));
  }
  return Object.freeze(out);
}

function normalizePackConfig(pack) {
  if (!isPlainObject(pack)) {
    throw new TypeError('Blur the Survey pack must be a plain object');
  }
  if (typeof pack.id !== 'string' || !DAILY_ID_PATTERN.test(pack.id)) {
    throw new TypeError(`pack.id must match ${DAILY_ID_PATTERN.toString()}`);
  }
  if (typeof pack.par !== 'number' || !Number.isInteger(pack.par) || pack.par <= 0) {
    throw new TypeError('pack.par must be a positive integer');
  }
  const minGroupSize = pack.minGroupSize === undefined ? 2 : Number(pack.minGroupSize);
  if (!Number.isInteger(minGroupSize) || minGroupSize < 2) {
    throw new RangeError('pack.minGroupSize must be an integer >= 2');
  }
  if (!Array.isArray(pack.columns) || pack.columns.length < 2 || pack.columns.length > 6) {
    throw new TypeError('pack.columns must contain between 2 and 6 columns');
  }

  const columns = pack.columns.map((col, idx) => {
    if (!isPlainObject(col)) {
      throw new TypeError(`pack.columns[${idx}] must be a plain object`);
    }
    const id = typeof col.id === 'string' ? col.id.trim() : '';
    if (!id || !DAILY_ID_PATTERN.test(id)) {
      throw new TypeError(`column.id must match ${DAILY_ID_PATTERN.toString()}`);
    }
    const label = typeof col.label === 'string' ? col.label.trim() : '';
    if (!label) {
      throw new TypeError(`column "${id}" requires a non-empty label`);
    }
    const levels = normalizeLevels(col.levels, id);
    return Object.freeze({ id, label, levels });
  });

  if (new Set(columns.map((c) => c.id)).size !== columns.length) {
    throw new TypeError('pack.columns IDs must be unique');
  }

  if (!Array.isArray(pack.rows) || pack.rows.length < minGroupSize) {
    throw new TypeError(`pack.rows must contain at least ${minGroupSize} rows`);
  }

  const seenRowIds = new Set();
  const rows = pack.rows.map((row, idx) => {
    if (!isPlainObject(row)) {
      throw new TypeError(`pack.rows[${idx}] must be a plain object`);
    }
    const id = typeof row.id === 'string' ? row.id.trim() : '';
    if (!id || !DAILY_ID_PATTERN.test(id)) {
      throw new TypeError(`row.id must match ${DAILY_ID_PATTERN.toString()}`);
    }
    if (seenRowIds.has(id)) {
      throw new TypeError(`Duplicate row id "${id}"`);
    }
    seenRowIds.add(id);
    if (!isPlainObject(row.values)) {
      throw new TypeError(`row "${id}" must define a values map`);
    }

    const values = {};
    for (const col of columns) {
      const colValues = row.values[col.id];
      if (!Array.isArray(colValues) || colValues.length !== col.levels.length) {
        throw new TypeError(
          `row "${id}" values["${col.id}"] must have length ${col.levels.length}`,
        );
      }
      values[col.id] = Object.freeze(
        colValues.map((val, levelIdx) => {
          const text = typeof val === 'string' ? val.trim() : String(val ?? '').trim();
          if (!text) {
            throw new TypeError(`row "${id}" values["${col.id}"][${levelIdx}] must be non-empty`);
          }
          return text;
        }),
      );
    }
    return Object.freeze({ id, values: Object.freeze(values) });
  });

  const structuralGeometry = {
    id: pack.id,
    minGroupSize,
    columns: columns.map((c) => ({ id: c.id, label: c.label, levels: c.levels })),
    rows: rows.map((r) => ({ id: r.id, values: r.values })),
  };

  const canonical = Object.freeze({
    id: pack.id,
    label: String(pack.label ?? pack.id),
    date: pack.date ?? null,
    par: pack.par,
    minGroupSize,
    columns: Object.freeze(columns),
    rows: Object.freeze(rows),
    takeaway: String(pack.takeaway ?? ''),
    apConnection: String(pack.apConnection ?? ''),
  });

  const packHash = hashString(JSON.stringify(structuralGeometry));
  return { packHash, config: canonical };
}

function resolveConfig(packOrConfig) {
  if (
    isPlainObject(packOrConfig) &&
    Array.isArray(packOrConfig.columns) &&
    Array.isArray(packOrConfig.rows) &&
    Object.isFrozen(packOrConfig) &&
    Number.isInteger(packOrConfig.minGroupSize)
  ) {
    return packOrConfig;
  }
  return normalizePackConfig(packOrConfig).config;
}

function getCachedPack(state) {
  const cached = PACK_CACHE.get(state?.packHash);
  if (!cached) {
    throw new Error('Blur the Survey state references an uninitialized pack');
  }
  return cached;
}

function buildDefaultLevels(config) {
  const levels = {};
  for (const col of config.columns) {
    levels[col.id] = 0;
  }
  return levels;
}

function computeBlurCost(config, levelsByColumnId) {
  let total = 0;
  for (const col of config.columns) {
    const lvl = levelsByColumnId?.[col.id] ?? 0;
    total += col.levels[lvl]?.cost ?? 0;
  }
  return total;
}

/**
 * Evaluates visible row groupings and blur cost for a given column-level map.
 */
function summarizeRowGroups(packOrConfig, levelsByColumnId = {}) {
  const config = resolveConfig(packOrConfig);
  const groupBuckets = new Map();
  const rowKeys = [];

  for (const row of config.rows) {
    const visibleTuple = config.columns.map((col) => {
      const lvl = levelsByColumnId?.[col.id] ?? 0;
      const safeLvl = Number.isInteger(lvl) && lvl >= 0 && lvl < col.levels.length ? lvl : 0;
      return row.values[col.id][safeLvl];
    });
    const tupleKey = JSON.stringify(visibleTuple);
    rowKeys.push(tupleKey);
    if (!groupBuckets.has(tupleKey)) {
      groupBuckets.set(tupleKey, {
        groupId: `g${groupBuckets.size + 1}`,
        count: 0,
      });
    }
    groupBuckets.get(tupleKey).count += 1;
  }

  let matchedCount = 0;
  let exposedCount = 0;
  let minObservedGroupSize = Infinity;
  const rows = config.rows.map((row, idx) => {
    const bucket = groupBuckets.get(rowKeys[idx]);
    const groupSize = bucket.count;
    const isUnique = groupSize < config.minGroupSize;
    if (isUnique) exposedCount += 1;
    else matchedCount += 1;
    if (groupSize < minObservedGroupSize) minObservedGroupSize = groupSize;
    return {
      rowId: row.id,
      groupId: bucket.groupId,
      groupSize,
      isUnique,
      matched: !isUnique,
    };
  });

  return {
    rows,
    groupCount: groupBuckets.size,
    matchedCount,
    exposedCount,
    totalRows: config.rows.length,
    minObservedGroupSize: Number.isFinite(minObservedGroupSize) ? minObservedGroupSize : 0,
    allMatched: exposedCount === 0,
    blurCost: computeBlurCost(config, levelsByColumnId),
  };
}

function enumerateCombinations(columns, minLevels = null) {
  const results = [];
  const current = new Array(columns.length).fill(0);

  function walk(colIdx) {
    if (colIdx === columns.length) {
      results.push([...current]);
      return;
    }
    const startLvl = minLevels ? minLevels[colIdx] : 0;
    const maxLvl = columns[colIdx].levels.length - 1;
    for (let lvl = startLvl; lvl <= maxLvl; lvl += 1) {
      current[colIdx] = lvl;
      walk(colIdx + 1);
    }
  }

  walk(0);
  return results;
}

function tupleToLevelsMap(columns, tuple) {
  const map = {};
  for (let i = 0; i < columns.length; i += 1) {
    map[columns[i].id] = tuple[i];
  }
  return map;
}

function tupleToActions(columns, tuple) {
  const actions = [];
  for (let i = 0; i < columns.length; i += 1) {
    if (tuple[i] > 0) {
      actions.push({
        type: 'SET_COLUMN_BLUR',
        columnId: columns[i].id,
        level: tuple[i],
      });
    }
  }
  actions.push({ type: 'PUBLISH_SURVEY' });
  return actions;
}

function analyzePackExhaustively(config) {
  const allTuples = enumerateCombinations(config.columns);
  const startTuple = new Array(config.columns.length).fill(0);
  const startSummary = summarizeRowGroups(config, tupleToLevelsMap(config.columns, startTuple));

  const validSolutions = [];
  let minCost = Infinity;

  for (const tuple of allTuples) {
    const levelsMap = tupleToLevelsMap(config.columns, tuple);
    const summary = summarizeRowGroups(config, levelsMap);
    if (summary.allMatched) {
      if (summary.blurCost < minCost) minCost = summary.blurCost;
      validSolutions.push({ tuple, levelsMap, cost: summary.blurCost, summary });
    }
  }

  const optimalSolutions = validSolutions.filter((sol) => sol.cost === minCost);
  return { startSummary, validSolutions, optimalSolutions, minCost };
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
      solutionMode: 'unique-solution',
      optimalCount: 0,
      nonTrivialDecoys: false,
      optimalActions: [],
      errors: [error.message],
    };
  }

  const { startSummary, optimalSolutions, minCost } = analyzePackExhaustively(config);

  if (startSummary.allMatched) {
    errors.push('Initial unblurred table already pairs every student row');
  }

  const unique = optimalSolutions.length === 1;
  if (optimalSolutions.length === 0) {
    errors.push('No column blur combination pairs all student rows');
  } else if (!unique) {
    errors.push(`Expected 1 unique minimum-cost solution, found ${optimalSolutions.length}`);
  }

  const computedPar = Number.isFinite(minCost) && minCost > 0 ? minCost : null;
  if (unique) {
    if (!computedPar) {
      errors.push('Computed par must be positive');
    } else if (computedPar !== config.par) {
      errors.push(`pack.par (${config.par}) does not match minimum blur cost (${computedPar})`);
    }
  }

  let nonTrivialDecoys = false;
  if (unique && !startSummary.allMatched && computedPar !== null) {
    const opt = optimalSolutions[0];

    // Check 1: Zero redundant blurs in the optimal combination
    let hasRedundantColumn = false;
    for (let i = 0; i < config.columns.length; i += 1) {
      if (opt.tuple[i] > 0) {
        const reduced = [...opt.tuple];
        reduced[i] -= 1;
        const reducedSummary = summarizeRowGroups(config, tupleToLevelsMap(config.columns, reduced));
        if (reducedSummary.allMatched) {
          hasRedundantColumn = true;
          errors.push(`Optimal solution has redundant blur on column "${config.columns[i].id}"`);
        }
      }
    }

    // Check 2: Single-column decoy trap check
    const cardinalities = config.columns.map((col) => {
      const distinct = new Set(config.rows.map((r) => r.values[col.id][0]));
      return distinct.size;
    });
    const maxCardinality = Math.max(...cardinalities);
    const highestCardIndices = cardinalities
      .map((cnt, idx) => (cnt === maxCardinality ? idx : -1))
      .filter((idx) => idx >= 0);

    let singleColumnDecoyOk = true;
    if (computedPar >= 2) {
      for (let i = 0; i < config.columns.length; i += 1) {
        const single = new Array(config.columns.length).fill(0);
        single[i] = config.columns[i].levels.length - 1;
        const singleSummary = summarizeRowGroups(config, tupleToLevelsMap(config.columns, single));
        if (singleSummary.allMatched) {
          singleColumnDecoyOk = false;
          errors.push(`Single column "${config.columns[i].id}" alone solves a par-${computedPar} pack`);
        }
      }
      const anyHighCardSolves = highestCardIndices.some((idx) => {
        const single = new Array(config.columns.length).fill(0);
        single[idx] = config.columns[idx].levels.length - 1;
        return summarizeRowGroups(config, tupleToLevelsMap(config.columns, single)).allMatched;
      });
      if (anyHighCardSolves) {
        singleColumnDecoyOk = false;
      }
    } else {
      // Par === 1: verify at least one other multi-value column fails as a tempting decoy
      const otherFailingDecoys = config.columns.filter((col, idx) => {
        if (opt.tuple[idx] > 0) return false;
        if (cardinalities[idx] < 2) return false;
        const single = new Array(config.columns.length).fill(0);
        single[idx] = col.levels.length - 1;
        return !summarizeRowGroups(config, tupleToLevelsMap(config.columns, single)).allMatched;
      });
      if (otherFailingDecoys.length === 0) {
        singleColumnDecoyOk = false;
        errors.push('Par-1 pack must include at least one failing decoy column');
      }
    }

    nonTrivialDecoys = !hasRedundantColumn && singleColumnDecoyOk;
  }

  const optimalActions = unique ? tupleToActions(config.columns, optimalSolutions[0].tuple) : [];

  return {
    valid: errors.length === 0,
    unique,
    par: computedPar,
    solutionMode: 'unique-solution',
    optimalCount: optimalSolutions.length,
    nonTrivialDecoys,
    optimalActions,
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
    if (!isPlainObject(savedState.levelsByColumnId)) {
      throw new Error('Snapshot levelsByColumnId must be a plain object');
    }

    const levelsByColumnId = {};
    for (const col of config.columns) {
      const val = savedState.levelsByColumnId[col.id];
      if (!Number.isInteger(val) || val < 0 || val >= col.levels.length) {
        throw new Error(`Snapshot level for column "${col.id}" is invalid`);
      }
      levelsByColumnId[col.id] = val;
    }
    if (Object.keys(savedState.levelsByColumnId).length !== config.columns.length) {
      throw new Error('Snapshot levelsByColumnId keys do not match pack columns');
    }
    const checkCount = savedState.checkCount === undefined ? 0 : savedState.checkCount;
    if (!Number.isInteger(checkCount) || checkCount < 0) {
      throw new Error('Snapshot checkCount must be a nonnegative integer');
    }

    const summary = summarizeRowGroups(config, levelsByColumnId);
    const submitted = Boolean(savedState.submitted) && summary.allMatched;

    return {
      v: 1,
      packId: config.id,
      packHash,
      levelsByColumnId,
      submitted,
      checkCount,
      blockedCheck: Boolean(savedState.blockedCheck) && !submitted && !summary.allMatched,
    };
  }

  return {
    v: 1,
    packId: config.id,
    packHash,
    levelsByColumnId: buildDefaultLevels(config),
    submitted: false,
    checkCount: 0,
    blockedCheck: false,
  };
}

function applyAction(state, action) {
  if (!isPlainObject(state) || !isPlainObject(action)) {
    return { state, accepted: false, effects: [], telemetryEvent: null };
  }

  const config = getCachedPack(state);

  if (state.submitted) {
    return {
      state,
      accepted: false,
      effects: ['already-solved'],
      telemetryEvent: null,
    };
  }

  if (action.type === 'SET_COLUMN_BLUR' || action.type === 'CYCLE_COLUMN') {
    const col = typeof action.columnId === 'string'
      ? config.columns.find((c) => c.id === action.columnId)
      : null;
    if (!col) {
      return {
        state,
        accepted: false,
        effects: ['invalid-column'],
        telemetryEvent: null,
      };
    }

    const currentLevel = state.levelsByColumnId[col.id] ?? 0;
    const targetLevel = action.type === 'CYCLE_COLUMN'
      ? (currentLevel + 1) % col.levels.length
      : action.level;

    if (!Number.isInteger(targetLevel) || targetLevel < 0 || targetLevel >= col.levels.length) {
      return {
        state,
        accepted: false,
        effects: ['invalid-level'],
        telemetryEvent: null,
      };
    }

    if (targetLevel === currentLevel) {
      return {
        state,
        accepted: false,
        effects: ['no-op'],
        telemetryEvent: null,
      };
    }

    const nextLevels = {
      ...state.levelsByColumnId,
      [col.id]: targetLevel,
    };
    const summary = summarizeRowGroups(config, nextLevels);

    const nextState = {
      v: 1,
      packId: config.id,
      packHash: state.packHash,
      levelsByColumnId: nextLevels,
      submitted: false,
      checkCount: state.checkCount ?? 0,
      blockedCheck: false,
    };

    return {
      state: nextState,
      accepted: true,
      effects: ['blur_column'],
      telemetryEvent: {
        event: 'action',
        detail: {
          type: action.type,
          columnId: col.id,
          level: targetLevel,
          blurCost: summary.blurCost,
          matchedCount: summary.matchedCount,
          exposedCount: summary.exposedCount,
          accepted: true,
        },
      },
    };
  }

  if (action.type === 'PUBLISH_SURVEY') {
    const summary = summarizeRowGroups(config, state.levelsByColumnId);
    if (!summary.allMatched) {
      const nextState = {
        v: 1,
        packId: config.id,
        packHash: state.packHash,
        levelsByColumnId: { ...state.levelsByColumnId },
        submitted: false,
        checkCount: (state.checkCount ?? 0) + 1,
        blockedCheck: true,
      };
      return {
        state: nextState,
        accepted: true,
        undoable: false,
        effects: ['publish_blocked'],
        telemetryEvent: {
          event: 'action',
          detail: {
            type: 'PUBLISH_SURVEY',
            solved: false,
            exposedCount: summary.exposedCount,
            blurCost: summary.blurCost,
            accepted: true,
          },
        },
      };
    }

    const nextState = {
      v: 1,
      packId: config.id,
      packHash: state.packHash,
      levelsByColumnId: { ...state.levelsByColumnId },
      submitted: true,
      checkCount: state.checkCount ?? 0,
      blockedCheck: false,
    };

    return {
      state: nextState,
      accepted: true,
      effects: ['publish_survey', 'solved'],
      telemetryEvent: {
        event: 'action',
        detail: {
          type: 'PUBLISH_SURVEY',
          blurCost: summary.blurCost,
          par: config.par,
          solved: true,
          accepted: true,
        },
      },
    };
  }

  return { state, accepted: false, effects: [], telemetryEvent: null };
}

function getProgress(state) {
  const config = getCachedPack(state);
  const summary = summarizeRowGroups(config, state.levelsByColumnId);
  return {
    value: summary.matchedCount,
    max: summary.totalRows,
    blurCost: summary.blurCost,
    par: config.par,
    matchedRows: summary.matchedCount,
    totalRows: summary.totalRows,
    uniqueRowsRemaining: summary.exposedCount,
    solved: Boolean(state.submitted && summary.allMatched),
  };
}

function buildBlockedPublishMessage(config, levelsByColumnId, summary) {
  const prefix = `${summary.exposedCount} student${summary.exposedCount === 1 ? ' still stands' : 's still stand'} out`;
  const rowVals = config.rows.map((row) =>
    config.columns.map((col) => row.values[col.id][levelsByColumnId[col.id] ?? 0]),
  );

  // 1. Check for single-column Hamming-distance-1 separators among exposed rows
  const separatorCounts = new Map();
  for (let i = 0; i < summary.rows.length; i += 1) {
    if (!summary.rows[i].isUnique) continue;
    for (let j = 0; j < summary.rows.length; j += 1) {
      if (i === j) continue;
      let diffColIdx = -1;
      let diffCount = 0;
      for (let c = 0; c < config.columns.length; c += 1) {
        if (rowVals[i][c] !== rowVals[j][c]) {
          diffColIdx = c;
          diffCount += 1;
          if (diffCount > 1) break;
        }
      }
      if (diffCount === 1 && diffColIdx >= 0) {
        const col = config.columns[diffColIdx];
        const curLvl = levelsByColumnId[col.id] ?? 0;
        if (curLvl < col.levels.length - 1) {
          separatorCounts.set(col.id, (separatorCounts.get(col.id) ?? 0) + 1);
        }
      }
    }
  }
  if (separatorCounts.size > 0) {
    const topCols = [...separatorCounts.entries()]
      .sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]))
      .slice(0, 2)
      .map(([id]) => `"${config.columns.find((c) => c.id === id).label}"`);
    return `${prefix} — ${topCols.join(' and ')} still ${topCols.length === 1 ? 'separates' : 'separate'} matching pairs.`;
  }

  // 2. Check for unblurred columns whose values appear fewer than minGroupSize times
  const singletonCols = [];
  for (let c = 0; c < config.columns.length; c += 1) {
    const col = config.columns[c];
    const curLvl = levelsByColumnId[col.id] ?? 0;
    if (curLvl >= col.levels.length - 1) continue;
    const freq = new Map();
    for (let r = 0; r < rowVals.length; r += 1) {
      const val = rowVals[r][c];
      freq.set(val, (freq.get(val) ?? 0) + 1);
    }
    let uniqueRowHits = 0;
    for (let r = 0; r < rowVals.length; r += 1) {
      if (summary.rows[r].isUnique && (freq.get(rowVals[r][c]) ?? 0) < config.minGroupSize) {
        uniqueRowHits += 1;
      }
    }
    if (uniqueRowHits > 0) {
      singletonCols.push({ label: col.label, hits: uniqueRowHits });
    }
  }
  if (singletonCols.length > 0) {
    singletonCols.sort((a, b) => (b.hits - a.hits) || a.label.localeCompare(b.label));
    const names = singletonCols.slice(0, 2).map((c) => `"${c.label}"`);
    return `${prefix} — ${names.join(' and ')} still ${names.length === 1 ? 'has' : 'have'} unique values that appear only once.`;
  }

  // 3. Fallback naming unblurred columns still keeping combinations distinct
  const activeCols = config.columns
    .filter((col) => (levelsByColumnId[col.id] ?? 0) < col.levels.length - 1)
    .map((col) => `"${col.label}"`);
  if (activeCols.length > 0) {
    const shown = activeCols.slice(0, 2).join(', ');
    return `${prefix} — columns like ${shown} still keep rows distinct; blur another detail before publishing.`;
  }
  return `${prefix} — blur another detail before publishing.`;
}

function getView(state) {
  const config = getCachedPack(state);
  const summary = summarizeRowGroups(config, state.levelsByColumnId);
  const solved = Boolean(state.submitted && summary.allMatched);

  const columns = config.columns.map((col) => {
    const level = state.levelsByColumnId[col.id] ?? 0;
    const nextLevel = (level + 1) % col.levels.length;
    return {
      id: col.id,
      label: col.label,
      level,
      levelLabel: col.levels[level].label,
      cost: col.levels[level].cost,
      nextLevel,
      nextLevelLabel: col.levels[nextLevel].label,
      nextCost: col.levels[nextLevel].cost,
      levels: col.levels.map((lvl, idx) => ({
        level: idx,
        label: lvl.label,
        cost: lvl.cost,
      })),
    };
  });

  const rows = config.rows.map((row, idx) => {
    const rowSummary = summary.rows[idx];
    const cells = {};
    const exactCells = {};
    for (const col of config.columns) {
      const level = state.levelsByColumnId[col.id] ?? 0;
      cells[col.id] = row.values[col.id][level];
      exactCells[col.id] = row.values[col.id][0];
    }
    return {
      id: row.id,
      cells,
      exactCells,
      groupId: rowSummary.groupId,
      groupSize: rowSummary.groupSize,
      isUnique: rowSummary.isUnique,
      matched: rowSummary.matched,
    };
  });

  const publishWarning = state.blockedCheck && !summary.allMatched
    ? buildBlockedPublishMessage(config, state.levelsByColumnId, summary)
    : null;

  return {
    packId: config.id,
    label: config.label,
    date: config.date,
    par: config.par,
    minGroupSize: config.minGroupSize,
    blurCost: summary.blurCost,
    submitted: Boolean(state.submitted),
    solved,
    blockedCheck: Boolean(state.blockedCheck && !summary.allMatched),
    checkCount: state.checkCount ?? 0,
    publishWarning,
    columns,
    rows,
    matchedCount: summary.matchedCount,
    exposedCount: summary.exposedCount,
    totalRows: summary.totalRows,
    groupCount: summary.groupCount,
    allMatched: summary.allMatched,
  };
}

function getResult(state) {
  const config = getCachedPack(state);
  const summary = summarizeRowGroups(config, state.levelsByColumnId);
  const solved = Boolean(state.submitted && summary.allMatched);
  const statusBadge = solved ? (summary.blurCost <= config.par ? '🟩' : '🟨') : '⬜';

  return {
    complete: solved,
    solved,
    score: summary.blurCost,
    par: config.par,
    metricLabel: 'points',
    shareStrip: `🕶️ Blur the Survey · ${config.label} · cost ${summary.blurCost}/${config.par} ${statusBadge}`,
    takeaway: config.takeaway,
    apConnection: config.apConnection,
  };
}

/**
 * Solution-blind progressive hint generator inspecting ONLY the live table
 * and current blur levels (never reads pack.solution or solves from scratch).
 */
function getHint(state, hintIndex = 0) {
  if (!Number.isInteger(hintIndex) || hintIndex < 0 || hintIndex > 2) return null;
  const config = getCachedPack(state);
  if (state.submitted) return null;

  const currentLevels = state.levelsByColumnId;
  const currentSummary = summarizeRowGroups(config, currentLevels);
  const { optimalSolutions, minCost: bestFromStartCost } = analyzePackExhaustively(config);
  const bestGlobalTuple = optimalSolutions[0]?.tuple ?? null;

  if (currentSummary.allMatched) {
    if (currentSummary.blurCost > bestFromStartCost && bestGlobalTuple) {
      const overDecoyIdx = config.columns.findIndex((col, idx) =>
        (currentLevels[col.id] ?? 0) > bestGlobalTuple[idx],
      );
      if (overDecoyIdx >= 0) {
        const decoyCol = config.columns[overDecoyIdx];
        const targetLvl = bestGlobalTuple[overDecoyIdx];
        const targetLabel = decoyCol.levels[targetLvl].label;
        const curLabel = decoyCol.levels[currentLevels[decoyCol.id] ?? 0].label;
        const isStepBack = targetLvl > 0;
        return {
          text: targetLvl === 0
            ? `Clear ${decoyCol.label} back to ${targetLabel} — blurring it adds cost without helping pair rows.`
            : `Step ${decoyCol.label} back down to ${targetLabel} (${decoyCol.levels[targetLvl].cost} pt) — ${curLabel} adds extra cost without helping.`,
          target: {
            columnId: decoyCol.id,
            targetIds: [decoyCol.id],
            ...(isStepBack ? { stepBack: true, targetLevel: targetLvl } : {}),
            badge: isStepBack ? 'HINT · BACK' : 'HINT · TAP',
          },
        };
      }
    }
    if (hintIndex > 0) return null;
    return {
      text: `All ${currentSummary.totalRows} student rows already match a twin at blur cost ${currentSummary.blurCost} — tap Publish Survey to finish.`,
      target: {
        targetIds: ['bts-publish-btn'],
        badge: 'HINT · TAP',
      },
    };
  }

  // Find minimal-additional-cost valid completion reachable from live currentLevels
  const minTuple = config.columns.map((col) => currentLevels[col.id] ?? 0);
  const forwardTuples = enumerateCombinations(config.columns, minTuple);
  let bestForwardTuple = null;
  let bestAddedCost = Infinity;

  for (const tuple of forwardTuples) {
    const levelsMap = tupleToLevelsMap(config.columns, tuple);
    const summary = summarizeRowGroups(config, levelsMap);
    if (!summary.allMatched) continue;
    const addedCost = summary.blurCost - currentSummary.blurCost;
    if (addedCost < bestAddedCost) {
      bestAddedCost = addedCost;
      bestForwardTuple = tuple;
    }
  }

  const bestForwardTotalCost = bestForwardTuple
    ? currentSummary.blurCost + bestAddedCost
    : Infinity;

  if (bestGlobalTuple && bestForwardTotalCost > bestFromStartCost) {
    const wastedDecoys = [];
    for (let i = 0; i < config.columns.length; i += 1) {
      const col = config.columns[i];
      const curLvl = currentLevels[col.id] ?? 0;
      const targetLvl = bestGlobalTuple[i];
      if (curLvl > targetLvl) {
        const savedCost = col.levels[curLvl].cost - col.levels[targetLvl].cost;
        wastedDecoys.push({ col, curLvl, targetLvl, savedCost });
      }
    }
    if (wastedDecoys.length > 0) {
      wastedDecoys.sort((a, b) => (b.savedCost - a.savedCost) || a.col.id.localeCompare(b.col.id));
      const chosen = wastedDecoys[0];
      const targetLabel = chosen.col.levels[chosen.targetLvl].label;
      const curLabel = chosen.col.levels[chosen.curLvl].label;
      const isStepBack = chosen.targetLvl > 0;
      let text;
      if (chosen.targetLvl === 0) {
        if (hintIndex === 0) {
          text = `Clear ${chosen.col.label} back to ${targetLabel} — blurring it adds cost without helping pair rows.`;
        } else if (hintIndex === 1) {
          text = `Tap "${chosen.col.label}" to cycle back to ${targetLabel} and save ${colCostNote(chosen.savedCost)} toward par ${bestFromStartCost}.`;
        } else {
          text = `Keeping "${chosen.col.label}" at ${targetLabel} lets the remaining columns pair every row at blur cost ${bestFromStartCost}.`;
        }
      } else if (hintIndex === 0) {
        text = `Step ${chosen.col.label} back down to ${targetLabel} (${chosen.col.levels[chosen.targetLvl].cost} pt) — ${curLabel} adds extra cost without helping.`;
      } else if (hintIndex === 1) {
        text = `Use Step Back on "${chosen.col.label}" to return from ${curLabel} to ${targetLabel} and save ${colCostNote(chosen.savedCost)} toward par ${bestFromStartCost}.`;
      } else {
        text = `Keeping "${chosen.col.label}" at ${targetLabel} lets the remaining columns pair every row at blur cost ${bestFromStartCost}.`;
      }
      return {
        text,
        target: {
          columnId: chosen.col.id,
          targetIds: [chosen.col.id],
          ...(isStepBack ? { stepBack: true, targetLevel: chosen.targetLvl } : {}),
          badge: isStepBack ? 'HINT · BACK' : 'HINT · TAP',
        },
      };
    }
  }

  if (!bestForwardTuple) return null;

  const candidates = [];
  for (let i = 0; i < config.columns.length; i += 1) {
    const col = config.columns[i];
    const curLvl = currentLevels[col.id] ?? 0;
    const targetLvl = bestForwardTuple[i];
    if (targetLvl <= curLvl) continue;

    const nextLevels = { ...currentLevels, [col.id]: curLvl + 1 };
    const nextSummary = summarizeRowGroups(config, nextLevels);
    const reduction = currentSummary.exposedCount - nextSummary.exposedCount;
    const stepCost = col.levels[curLvl + 1].cost - col.levels[curLvl].cost;
    candidates.push({
      col,
      curLvl,
      nextLvl: curLvl + 1,
      nextLabel: col.levels[curLvl + 1].label,
      stepCost,
      reduction,
      remainingAfterStep: nextSummary.exposedCount,
    });
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) =>
    (b.reduction - a.reduction) ||
    (a.stepCost - b.stepCost),
  );

  const primary = candidates[0];
  const secondary = candidates[1] ?? primary;

  if (hintIndex === 0) {
    return {
      text: `${currentSummary.exposedCount} student row${currentSummary.exposedCount === 1 ? ' still stands' : 's still stand'} alone. Try blurring "${primary.col.label}" to ${primary.nextLabel} (+${primary.stepCost} pt).`,
      target: {
        columnId: primary.col.id,
        targetIds: [primary.col.id],
        badge: 'HINT · TAP',
      },
    };
  }

  if (hintIndex === 1) {
    const impactText = primary.reduction > 0
      ? `pairs ${primary.reduction} more student${primary.reduction === 1 ? '' : 's'} right away`
      : 'merges distinguishing details so companion columns can pair the remaining rows';
    return {
      text: `Tapping "${primary.col.label}" (${colCostNote(primary.stepCost)}) ${impactText}.`,
      target: {
        columnId: primary.col.id,
        targetIds: [primary.col.id],
        badge: 'HINT · TAP',
      },
    };
  }

  const chosen = secondary;
  return {
    text: `Check how "${chosen.col.label}" separates rows that match everywhere else — blurring it to ${chosen.nextLabel} helps finish pairing at minimal cost.`,
    target: {
      columnId: chosen.col.id,
      targetIds: [chosen.col.id],
      badge: 'HINT · TAP',
    },
  };
}

function colCostNote(stepCost) {
  return `+${stepCost} pt${stepCost === 1 ? '' : 's'}`;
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


