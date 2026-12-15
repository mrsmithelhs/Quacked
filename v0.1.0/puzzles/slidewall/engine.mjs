import { DAILY_ID_PATTERN } from '../../core/engine-contract.mjs';

const VALID_CELLS = new Set(['O', 'H', 'W']);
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
  return `sw-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function cellKey(r, c) {
  return `${r},${c}`;
}

function sortPins(pins) {
  return [...pins].sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
}

function buildCheckKey(shifts, pins) {
  const sPart = shifts.join(',');
  const pPart = sortPins(pins).map(([r, c]) => `${r},${c}`).join(';');
  return `${sPart}|${pPart}`;
}

function normalizePackConfig(pack) {
  if (!isPlainObject(pack)) {
    throw new TypeError('Slidewall pack must be a plain object');
  }
  if (typeof pack.id !== 'string' || !DAILY_ID_PATTERN.test(pack.id)) {
    throw new TypeError(`pack.id must match ${DAILY_ID_PATTERN.toString()}`);
  }
  if (typeof pack.par !== 'number' || !Number.isInteger(pack.par) || pack.par <= 0) {
    throw new TypeError('pack.par must be a positive integer');
  }

  const rows = Number(pack.rows);
  const cols = Number(pack.cols);
  const trayWidth = Number(pack.trayWidth);
  const maxPins = Number(pack.maxPins);
  const requiredCleanCols = Number(pack.requiredCleanCols);

  if (!Number.isInteger(rows) || rows < 2 || rows > 6) {
    throw new RangeError('pack.rows must be an integer between 2 and 6');
  }
  if (!Number.isInteger(cols) || cols < 3 || cols > 8) {
    throw new RangeError('pack.cols must be an integer between 3 and 8');
  }
  if (!Number.isInteger(trayWidth) || trayWidth < 2 || trayWidth >= cols) {
    throw new RangeError(`pack.trayWidth must be an integer in [2, ${cols - 1}]`);
  }
  const maxShift = cols - trayWidth;

  if (!Number.isInteger(maxPins) || maxPins < 1 || maxPins > cols) {
    throw new RangeError('pack.maxPins must be a positive integer');
  }
  if (!Number.isInteger(requiredCleanCols) || requiredCleanCols < 1 || requiredCleanCols > trayWidth) {
    throw new RangeError(`pack.requiredCleanCols must be an integer in [1, ${trayWidth}]`);
  }

  if (!Array.isArray(pack.trays) || pack.trays.length !== rows) {
    throw new TypeError(`pack.trays must be an array of length ${rows}`);
  }
  const trays = [];
  for (let r = 0; r < rows; r += 1) {
    const rawRow = pack.trays[r];
    if (!Array.isArray(rawRow) || rawRow.length !== trayWidth) {
      throw new TypeError(`pack.trays[${r}] must be an array of length ${trayWidth}`);
    }
    const cleanRow = [];
    for (let i = 0; i < trayWidth; i += 1) {
      const ch = rawRow[i];
      if (typeof ch !== 'string' || !VALID_CELLS.has(ch)) {
        throw new TypeError(`pack.trays[${r}][${i}] must be 'O', 'H', or 'W'`);
      }
      cleanRow.push(ch);
    }
    trays.push(Object.freeze(cleanRow));
  }

  let initialShifts;
  if (pack.initialShifts === undefined || pack.initialShifts === null) {
    initialShifts = Object.freeze(Array(rows).fill(0));
  } else {
    if (!Array.isArray(pack.initialShifts) || pack.initialShifts.length !== rows) {
      throw new TypeError(`pack.initialShifts must be an array of length ${rows}`);
    }
    const cleaned = [];
    for (let r = 0; r < rows; r += 1) {
      const s = pack.initialShifts[r];
      if (!Number.isInteger(s) || s < 0 || s > maxShift) {
        throw new RangeError(`pack.initialShifts[${r}] must be an integer in [0, ${maxShift}]`);
      }
      cleaned.push(s);
    }
    initialShifts = Object.freeze(cleaned);
  }

  const structural = {
    id: pack.id,
    rows,
    cols,
    trayWidth,
    maxPins,
    requiredCleanCols,
    initialShifts,
    trays,
  };
  const packHash = hashString(JSON.stringify(structural));

  const config = Object.freeze({
    id: pack.id,
    label: String(pack.label ?? pack.id),
    date: pack.date ?? null,
    par: pack.par,
    rows,
    cols,
    trayWidth,
    maxShift,
    maxPins,
    requiredCleanCols,
    initialShifts,
    trays: Object.freeze(trays),
    takeaway: String(pack.takeaway ?? ''),
    apConnection: String(pack.apConnection ?? ''),
    packHash,
  });

  return { packHash, config };
}

function resolveConfig(packOrConfig) {
  if (
    isPlainObject(packOrConfig) &&
    Array.isArray(packOrConfig.trays) &&
    typeof packOrConfig.packHash === 'string' &&
    Object.isFrozen(packOrConfig)
  ) {
    return packOrConfig;
  }
  return normalizePackConfig(packOrConfig).config;
}

function getCachedPack(state) {
  const cached = PACK_CACHE.get(state?.packHash);
  if (!cached) {
    throw new Error('Slidewall state references an uninitialized pack');
  }
  return cached;
}

function simulateBoard(config, shifts, pins = []) {
  const pinSet = new Set(pins.map(([r, c]) => cellKey(r, c)));
  const grid = Array.from({ length: config.rows }, () => Array(config.cols));
  const cleanCols = [];
  const exposedHazards = [];
  const shieldedHazards = [];
  const exposedColSet = new Set();
  const colBeams = [];

  for (let c = 0; c < config.cols; c += 1) {
    let allOpenInTray = true;
    for (let r = 0; r < config.rows; r += 1) {
      const s = shifts[r];
      const inTray = c >= s && c < s + config.trayWidth;
      const ch = inTray ? config.trays[r][c - s] : 'O';
      if (!inTray || ch !== 'O') {
        allOpenInTray = false;
      }
    }

    let beamActive = true;
    let stopRow = -1;
    let stopReason = allOpenInTray ? 'full' : 'none';
    let colExposedCount = 0;

    for (let r = 0; r < config.rows; r += 1) {
      const s = shifts[r];
      const inTray = c >= s && c < s + config.trayWidth;
      const trayCol = inTray ? c - s : -1;
      const ch = inTray ? config.trays[r][trayCol] : 'O';
      const hasPin = inTray && ch === 'H' && pinSet.has(cellKey(r, c));

      let beamState = 'dark';
      let hazardState = null;
      let shieldSource = null;

      if (allOpenInTray) {
        beamState = 'clean';
      } else if (beamActive) {
        if (ch === 'W') {
          beamState = 'blocked';
          beamActive = false;
          stopRow = r;
          stopReason = 'wall';
        } else if (ch === 'H') {
          if (hasPin) {
            beamState = 'blocked';
            hazardState = 'pinned';
            beamActive = false;
            stopRow = r;
            stopReason = 'pin';
          } else {
            beamState = 'exposed';
            hazardState = 'exposed';
            exposedHazards.push([r, c]);
            exposedColSet.add(c);
            colExposedCount += 1;
          }
        } else {
          beamState = 'live';
        }
      } else {
        beamState = 'dark';
        if (ch === 'H') {
          hazardState = hasPin ? 'pinned' : 'shielded';
          shieldSource = hasPin ? 'pin' : stopReason;
          if (!hasPin) shieldedHazards.push([r, c]);
        }
      }

      grid[r][c] = {
        r,
        c,
        ch,
        inTray,
        trayCol,
        hasPin,
        beamState,
        hazardState,
        shieldSource,
      };
    }

    let hasTray = false;
    for (let r = 0; r < config.rows; r += 1) {
      if (grid[r][c].inTray) {
        hasTray = true;
        break;
      }
    }

    if (allOpenInTray) {
      cleanCols.push(c);
    }
    colBeams.push({
      col: c,
      hasTray,
      isClean: allOpenInTray,
      stopRow,
      stopReason,
      hasExposedHazard: colExposedCount > 0,
      exposedCount: colExposedCount,
    });
  }

  return {
    grid,
    cleanCols,
    exposedHazards,
    exposedCols: [...exposedColSet].sort((a, b) => a - b),
    shieldedHazards,
    colBeams,
  };
}

/**
 * Private exhaustive Cartesian solver over all (maxShift + 1)^rows shift tuples
 * and exact minimal Shield Pin sets. Kept private so stripSolveFromEngineSource
 * leaves validatePack() and runtime 100% functional.
 */
function analyzeAllConfigurations(packOrConfig) {
  const config = resolveConfig(packOrConfig);
  const base = config.maxShift + 1;
  const totalTuples = base ** config.rows;
  const solutions = [];
  const cleanDecoys = [];
  let pinlessShortcuts = 0;

  for (let idx = 0; idx < totalTuples; idx += 1) {
    const shifts = [];
    let tmp = idx;
    for (let r = 0; r < config.rows; r += 1) {
      shifts.push(tmp % base);
      tmp = Math.floor(tmp / base);
    }

    const sim = simulateBoard(config, shifts, []);
    if (sim.cleanCols.length < config.requiredCleanCols) continue;

    // Minimal required pins = topmost exposed hazard in each exposed column
    const minPins = [];
    for (const c of sim.exposedCols) {
      const firstHit = sim.exposedHazards.find(([, hc]) => hc === c);
      if (firstHit) minPins.push([firstHit[0], firstHit[1]]);
    }

    if (minPins.length === 0) {
      pinlessShortcuts += 1;
    }
    if (minPins.length <= config.maxPins) {
      solutions.push({
        shifts,
        cleanCols: sim.cleanCols,
        pins: sortPins(minPins),
      });
    } else {
      cleanDecoys.push({
        shifts,
        cleanCols: sim.cleanCols,
        requiredPins: minPins.length,
      });
    }
  }

  return {
    totalTuples,
    solutions,
    cleanDecoys,
    pinlessShortcuts,
  };
}

function deriveUniqueSolution(config) {
  let cached = TRUTH_CACHE.get(config.packHash);
  if (!cached) {
    const analysis = analyzeAllConfigurations(config);
    if (analysis.solutions.length !== 1) {
      throw new Error(`Pack "${config.id}" does not have a unique solution`);
    }
    const sol = analysis.solutions[0];
    cached = Object.freeze({
      shifts: Object.freeze([...sol.shifts]),
      pins: Object.freeze(sol.pins.map(([r, c]) => Object.freeze([r, c]))),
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
      optimalCount: 0,
      nonTrivialDecoys: false,
      errors: [error.message],
    };
  }

  if (config.par !== 1) {
    errors.push(`pack.par (${config.par}) must equal 1`);
  }

  const analysis = analyzeAllConfigurations(config);
  const optimalCount = analysis.solutions.length;
  const unique = optimalCount === 1;

  if (optimalCount === 0) {
    errors.push('No shift alignment + Shield Pin assignment satisfies the board');
  } else if (optimalCount > 1) {
    errors.push(`Expected 1 unique solution, found ${optimalCount}`);
  }

  if (analysis.pinlessShortcuts > 0) {
    errors.push(`Pack allows ${analysis.pinlessShortcuts} pinless shortcut(s)`);
  }

  let allPinsUsed = false;
  let initialNotSolved = false;
  if (unique) {
    const sol = analysis.solutions[0];
    allPinsUsed = sol.pins.length === config.maxPins;
    if (!allPinsUsed) {
      errors.push(
        `Unique solution only needs ${sol.pins.length} Shield Pin(s), expected all ${config.maxPins}`,
      );
    }
    const initSim = simulateBoard(config, config.initialShifts, []);
    const initSolved =
      initSim.cleanCols.length >= config.requiredCleanCols &&
      initSim.exposedHazards.length === 0;
    const initMatchesSol = sol.shifts.every((s, idx) => s === config.initialShifts[idx]);
    initialNotSolved = !initSolved && !initMatchesSol;
    if (!initialNotSolved) {
      errors.push('Initial tray positions already match solved layout');
    }
  }

  if (analysis.cleanDecoys.length < 1) {
    errors.push('Pack lacks near-miss decoy alignments that meet clean columns but exceed maxPins');
  }

  const nonTrivialDecoys =
    unique &&
    analysis.pinlessShortcuts === 0 &&
    allPinsUsed &&
    initialNotSolved &&
    analysis.cleanDecoys.length >= 1;

  return {
    valid: errors.length === 0,
    unique,
    optimalCount,
    par: config.par,
    cleanDecoyCount: analysis.cleanDecoys.length,
    pinlessShortcuts: analysis.pinlessShortcuts,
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
    if (!Array.isArray(savedState.shifts) || savedState.shifts.length !== config.rows) {
      throw new Error('Snapshot shifts length mismatch');
    }
    const shifts = [];
    for (let r = 0; r < config.rows; r += 1) {
      const s = savedState.shifts[r];
      if (!Number.isInteger(s) || s < 0 || s > config.maxShift) {
        throw new RangeError(`Snapshot shifts[${r}] out of range`);
      }
      shifts.push(s);
    }

    if (!Array.isArray(savedState.pins) || savedState.pins.length > config.maxPins) {
      throw new Error('Snapshot pins invalid');
    }
    const seenPins = new Set();
    const pins = [];
    for (const rawPin of savedState.pins) {
      if (!Array.isArray(rawPin) || rawPin.length !== 2) {
        throw new TypeError('Snapshot pin entry must be [r, c]');
      }
      const [pr, pc] = rawPin;
      if (!Number.isInteger(pr) || pr < 0 || pr >= config.rows || !Number.isInteger(pc) || pc < 0 || pc >= config.cols) {
        throw new RangeError('Snapshot pin out of bounds');
      }
      const s = shifts[pr];
      if (pc < s || pc >= s + config.trayWidth || config.trays[pr][pc - s] !== 'H') {
        throw new Error(`Snapshot pin (${pr},${pc}) does not sit on a visible hazard`);
      }
      const k = cellKey(pr, pc);
      if (seenPins.has(k)) {
        throw new Error(`Duplicate snapshot pin at (${pr},${pc})`);
      }
      seenPins.add(k);
      pins.push([pr, pc]);
    }

    const checks = savedState.checks === undefined ? 0 : savedState.checks;
    if (!Number.isInteger(checks) || checks < 0) {
      throw new Error('Snapshot checks must be a nonnegative integer');
    }
    const solved = Boolean(savedState.solved);
    if (solved) {
      const sim = simulateBoard(config, shifts, pins);
      if (sim.cleanCols.length < config.requiredCleanCols || sim.exposedHazards.length > 0 || checks < 1) {
        throw new Error('Snapshot solved flag does not match board state');
      }
    }

    const rawLastCheckedKey = savedState.lastCheckedKey;
    const lastCheckedKey =
      typeof rawLastCheckedKey === 'string' &&
      rawLastCheckedKey.length <= 128 &&
      /^[0-9,]+\|[0-9,;]*$/.test(rawLastCheckedKey)
        ? rawLastCheckedKey
        : null;

    return {
      v: 1,
      packId: config.id,
      packHash,
      shifts,
      pins: sortPins(pins),
      checks,
      lastCheckedKey,
      solved,
    };
  }

  return {
    v: 1,
    packId: config.id,
    packHash,
    shifts: [...config.initialShifts],
    pins: [],
    checks: 0,
    lastCheckedKey: null,
    solved: false,
  };
}

function mergeUndoState(current, prev) {
  if (!isPlainObject(prev)) return current;
  if (!isPlainObject(current) || current.packHash !== prev.packHash) return prev;

  const curChecks = Number.isInteger(current.checks) ? current.checks : 0;
  const prevChecks = Number.isInteger(prev.checks) ? prev.checks : 0;
  if (curChecks <= prevChecks) return prev;

  return {
    ...prev,
    checks: curChecks,
    lastCheckedKey: current.lastCheckedKey ?? prev.lastCheckedKey ?? null,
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

  if (action.type === 'SLIDE_ROW') {
    const row = action.row;
    const shift = action.shift;
    if (!Number.isInteger(row) || row < 0 || row >= config.rows) {
      return { state, accepted: false, effects: ['out-of-bounds'], telemetryEvent: null };
    }
    if (!Number.isInteger(shift) || shift < 0 || shift > config.maxShift) {
      return { state, accepted: false, effects: ['out-of-bounds'], telemetryEvent: null };
    }
    if (state.shifts[row] === shift) {
      return { state, accepted: false, effects: ['noop-slide'], telemetryEvent: null };
    }

    const nextShifts = [...state.shifts];
    nextShifts[row] = shift;
    const nextPins = state.pins.filter(([pr]) => pr !== row);
    const clearedRowPin = nextPins.length < state.pins.length;
    const sim = simulateBoard(config, nextShifts, nextPins);

    const nextState = {
      ...state,
      shifts: nextShifts,
      pins: nextPins,
    };

    return {
      state: nextState,
      accepted: true,
      undoable: true,
      effects: clearedRowPin ? ['slide-row', 'cleared-pin'] : ['slide-row'],
      telemetryEvent: {
        event: 'action',
        detail: {
          type: 'SLIDE_ROW',
          row,
          shift,
          columnId: `R${row + 1}`,
          level: shift,
          pinsUsed: nextPins.length,
          cleanCols: sim.cleanCols.length,
          matchedCount: sim.cleanCols.length,
          exposedCount: sim.exposedHazards.length,
          solved: false,
        },
      },
    };
  }

  if (action.type === 'TOGGLE_PIN') {
    const row = action.row;
    const col = action.col;
    if (
      !Number.isInteger(row) ||
      row < 0 ||
      row >= config.rows ||
      !Number.isInteger(col) ||
      col < 0 ||
      col >= config.cols
    ) {
      return { state, accepted: false, effects: ['out-of-bounds'], telemetryEvent: null };
    }

    const s = state.shifts[row];
    const inTray = col >= s && col < s + config.trayWidth;
    if (!inTray || config.trays[row][col - s] !== 'H') {
      return {
        state,
        accepted: false,
        reason: 'Shield Pins can only cap red glitches inside a gate tray.',
        effects: ['invalid-pin-cell'],
        telemetryEvent: null,
      };
    }

    const existingIdx = state.pins.findIndex(([pr, pc]) => pr === row && pc === col);
    let nextPins;
    let placed;
    if (existingIdx !== -1) {
      nextPins = state.pins.filter((_, idx) => idx !== existingIdx);
      placed = false;
    } else {
      if (state.pins.length >= config.maxPins) {
        return {
          state,
          accepted: false,
          reason: `All ${config.maxPins} Shield Pin${config.maxPins === 1 ? ' is' : 's are'} in use. Tap a placed pin to move it.`,
          effects: ['pins-full'],
          telemetryEvent: null,
        };
      }
      nextPins = sortPins([...state.pins, [row, col]]);
      placed = true;
    }

    const sim = simulateBoard(config, state.shifts, nextPins);
    const nextState = {
      ...state,
      pins: nextPins,
    };

    return {
      state: nextState,
      accepted: true,
      undoable: true,
      effects: [placed ? 'place-pin' : 'remove-pin'],
      telemetryEvent: {
        event: 'action',
        detail: {
          type: 'TOGGLE_PIN',
          cellId: cellKey(row, col),
          placed,
          pinsUsed: nextPins.length,
          cleanCols: sim.cleanCols.length,
          matchedCount: sim.cleanCols.length,
          exposedCount: sim.exposedHazards.length,
          solved: false,
        },
      },
    };
  }

  if (action.type === 'FIRE_BARRIER') {
    const checkKey = buildCheckKey(state.shifts, state.pins);
    if (state.lastCheckedKey === checkKey) {
      return {
        state,
        accepted: false,
        reason: 'Slide a gate tray or move a Shield Pin before testing again.',
        effects: ['noop-fire'],
        telemetryEvent: null,
      };
    }

    const sim = simulateBoard(config, state.shifts, state.pins);
    const nextChecks = state.checks + 1;
    const isSolved =
      sim.cleanCols.length >= config.requiredCleanCols &&
      sim.exposedHazards.length === 0 &&
      state.pins.length <= config.maxPins;

    const nextState = {
      ...state,
      checks: nextChecks,
      lastCheckedKey: checkKey,
      solved: isSolved,
    };

    return {
      state: nextState,
      accepted: true,
      undoable: false,
      effects: isSolved ? ['fire', 'solved'] : ['fire', 'blocked'],
      telemetryEvent: {
        event: 'action',
        detail: {
          type: 'FIRE_BARRIER',
          checks: nextChecks,
          pinsUsed: state.pins.length,
          cleanCols: sim.cleanCols.length,
          matchedCount: sim.cleanCols.length,
          exposedCount: sim.exposedHazards.length,
          solved: isSolved,
        },
      },
    };
  }

  return { state, accepted: false, effects: ['unknown-action'], telemetryEvent: null };
}

function buildStatusMessage(config, state, sim) {
  if (state.solved) {
    return `Laser wall sealed! ${sim.cleanCols.length} clean beam${sim.cleanCols.length === 1 ? '' : 's'} locked with zero open glitches.`;
  }
  const needClean = config.requiredCleanCols;
  const haveClean = sim.cleanCols.length;
  const exposed = sim.exposedHazards.length;

  if (state.checks > 0 && state.lastCheckedKey === buildCheckKey(state.shifts, state.pins)) {
    if (haveClean < needClean && exposed > 0) {
      return `Seal blocked: need ${needClean} clean laser column${needClean === 1 ? '' : 's'} (have ${haveClean}) and ${exposed} open glitch${exposed === 1 ? '' : 'es'} still sparking.`;
    }
    if (haveClean < needClean) {
      return `Seal blocked: need ${needClean} clean laser column${needClean === 1 ? '' : 's'} (currently ${haveClean}).`;
    }
    if (exposed > 0) {
      return `Seal blocked: ${exposed} open glitch${exposed === 1 ? '' : 'es'} still catching beams across ${sim.exposedCols.length} column${sim.exposedCols.length === 1 ? '' : 's'}.`;
    }
  }

  if (haveClean >= needClean && exposed === 0) {
    return `${haveClean}/${needClean} clean beam${needClean === 1 ? '' : 's'} aligned and zero open glitches — press Seal Laser Wall!`;
  }
  if (haveClean < needClean) {
    return `Slide trays sideways to align ${needClean} clean beam${needClean === 1 ? '' : 's'} (${haveClean}/${needClean} ready).`;
  }
  const pinsLeft = config.maxPins - state.pins.length;
  if (sim.exposedCols.length > pinsLeft) {
    return `Align ${needClean} clean beam${needClean === 1 ? '' : 's'} and stack exposed glitches to share pins (${sim.exposedCols.length} glitch columns, ${pinsLeft} pin${pinsLeft === 1 ? '' : 's'} left).`;
  }
  return `Shield ${exposed} open glitch${exposed === 1 ? '' : 'es'} (${pinsLeft} pin${pinsLeft === 1 ? '' : 's'} left) to seal ${needClean} clean beam${needClean === 1 ? '' : 's'}.`;
}

function getView(state) {
  const config = getCachedPack(state);
  const sim = simulateBoard(config, state.shifts, state.pins);
  const checkKey = buildCheckKey(state.shifts, state.pins);

  return {
    packId: config.id,
    label: config.label,
    date: config.date,
    rows: config.rows,
    cols: config.cols,
    trayWidth: config.trayWidth,
    maxShift: config.maxShift,
    maxPins: config.maxPins,
    requiredCleanCols: config.requiredCleanCols,
    par: config.par,
    checks: state.checks,
    shifts: [...state.shifts],
    trays: config.trays.map((row) => [...row]),
    pins: state.pins.map(([r, c]) => [r, c]),
    pinsUsed: state.pins.length,
    pinsRemaining: config.maxPins - state.pins.length,
    grid: sim.grid.map((row) => row.map((cell) => ({ ...cell }))),
    cleanCols: [...sim.cleanCols],
    cleanCount: sim.cleanCols.length,
    exposedCount: sim.exposedHazards.length,
    exposedCols: [...sim.exposedCols],
    colBeams: sim.colBeams.map((b) => ({ ...b })),
    canFire: !state.solved && state.lastCheckedKey !== checkKey,
    statusMessage: buildStatusMessage(config, state, sim),
    solved: Boolean(state.solved),
    complete: Boolean(state.solved),
  };
}

function getResult(state) {
  const config = getCachedPack(state);
  const sim = simulateBoard(config, state.shifts, state.pins);
  const solved = Boolean(state.solved);
  const score = state.checks;
  const badge = solved ? (score <= config.par ? '🛡️' : '🟡') : '⬜';

  return {
    complete: solved,
    solved,
    score,
    par: config.par,
    metricLabel: 'checks',
    shareStrip: `⚡ Slidewall · ${config.label} · checks ${score}/${config.par} · beams ${sim.cleanCols.length}/${config.requiredCleanCols} · pins ${state.pins.length}/${config.maxPins} ${badge}`,
    takeaway: config.takeaway,
    apConnection: config.apConnection,
  };
}

function getProgress(state) {
  const config = getCachedPack(state);
  const sim = simulateBoard(config, state.shifts, state.pins);
  const solved = Boolean(state.solved);
  return {
    value: solved ? 1 : 0,
    max: 1,
    checks: state.checks,
    cleanCols: sim.cleanCols.length,
    exposedCount: sim.exposedHazards.length,
    pinsUsed: state.pins.length,
    solved,
  };
}

/**
 * Solution-blind hint generator inspecting ONLY observable board state
 * (clean columns, exposed hazard columns, remaining Shield Pins).
 * Never inspects hidden solutions or validates untested shifts against truth.
 */
function getHint(state, hintIndex = 0) {
  if (!Number.isInteger(hintIndex) || hintIndex < 0) return null;
  const config = getCachedPack(state);
  if (state.solved) return null;

  const sim = simulateBoard(config, state.shifts, state.pins);
  const remainingPins = config.maxPins - state.pins.length;

  if (sim.cleanCols.length >= config.requiredCleanCols && sim.exposedHazards.length === 0) {
    const structuralTips = [
      {
        text: 'Stacking red glitches in the same column lets a single Shield Pin block every glitch beneath it, while concrete walls stop beams from above.',
        target: {
          targetIds: ['sw-row-0'],
          badge: 'HINT · STACK',
        },
      },
      {
        text: `Verify ${config.requiredCleanCols} full beam column${config.requiredCleanCols === 1 ? ' is' : 's are'} clear top-to-bottom and every active glitch is covered within your ${config.maxPins}-pin budget.`,
        target: {
          targetIds: ['sw-row-0'],
          badge: 'HINT · CHECK',
        },
      },
    ];
    return structuralTips[hintIndex % structuralTips.length];
  }

  if (sim.cleanCols.length < config.requiredCleanCols) {
    // Find column(s) closest to clean (most rows with inTray && ch === 'O')
    let bestScore = -1;
    let bestCols = [];
    for (let c = 0; c < config.cols; c += 1) {
      if (sim.cleanCols.includes(c)) continue;
      let openCount = 0;
      for (let r = 0; r < config.rows; r += 1) {
        const cell = sim.grid[r][c];
        if (cell.inTray && cell.ch === 'O') openCount += 1;
      }
      if (openCount > bestScore) {
        bestScore = openCount;
        bestCols = [c];
      } else if (openCount === bestScore) {
        bestCols.push(c);
      }
    }
    const focusCol = bestCols.length > 0 ? bestCols[hintIndex % bestCols.length] : 0;
    const blockerRowIds = [];
    for (let r = 0; r < config.rows; r += 1) {
      const cell = sim.grid[r][focusCol];
      if (!cell.inTray || cell.ch !== 'O') {
        blockerRowIds.push(`sw-row-${r}`);
      }
    }
    const targetIds = blockerRowIds.length > 0 ? blockerRowIds : ['sw-row-0'];
    return {
      text: `Column ${focusCol + 1} is blocked on ${blockerRowIds.length} row${blockerRowIds.length === 1 ? '' : 's'}. Slide trays sideways so open wire slots line up across ${config.requiredCleanCols} full column${config.requiredCleanCols === 1 ? '' : 's'}.`,
      target: {
        targetIds,
        badge: `HINT · COL ${focusCol + 1}`,
      },
    };
  }

  // Clean columns met, but exposed hazards remain
  if (sim.exposedCols.length > remainingPins && remainingPins >= 0) {
    // Target rows in the exposed column with the most exposed hazards (ties broken by leftmost)
    const countsByCol = new Map();
    for (const [, hc] of sim.exposedHazards) {
      countsByCol.set(hc, (countsByCol.get(hc) ?? 0) + 1);
    }
    let targetCol = sim.exposedCols[0];
    let maxCount = countsByCol.get(targetCol) ?? 0;
    for (const c of sim.exposedCols) {
      const cnt = countsByCol.get(c) ?? 0;
      if (cnt > maxCount) {
        maxCount = cnt;
        targetCol = c;
      }
    }
    const rowTargets = new Set();
    for (const [hr, hc] of sim.exposedHazards) {
      if (hc === targetCol) {
        rowTargets.add(`sw-row-${hr}`);
      }
    }
    return {
      text: `Glitches are exposed across ${sim.exposedCols.length} separate columns with only ${remainingPins} Shield Pin${remainingPins === 1 ? '' : 's'} left. Slide trays so glitches stack into the same column — 1 pin blocks every glitch below it.`,
      target: {
        targetIds: [...rowTargets],
        badge: 'HINT · STACK',
      },
    };
  }

  if (remainingPins > 0 && sim.exposedCols.length > 0) {
    const col = sim.exposedCols[hintIndex % sim.exposedCols.length];
    const topHazard = sim.exposedHazards.find(([, hc]) => hc === col);
    if (topHazard) {
      const [hr, hc] = topHazard;
      const stackedBelow = sim.exposedHazards.filter(([r2, c2]) => c2 === hc && r2 > hr).length;
      const stackNote =
        stackedBelow > 0
          ? ` — that also shields the ${stackedBelow} glitch${stackedBelow === 1 ? '' : 'es'} stacked below it`
          : '';
      return {
        text: `Drop a Shield Pin on the top open glitch in Column ${hc + 1} (Row ${hr + 1})${stackNote}.`,
        target: {
          targetIds: [`sw-cell-${hr}-${hc}`],
          badge: 'HINT · PIN',
        },
      };
    }
  }

  // Fallback when all pins are already placed but exposed hazards remain
  const pinIds = state.pins.map(([pr, pc]) => `sw-cell-${pr}-${pc}`);
  return {
    text: 'All Shield Pins are placed, but beams still hit uncovered glitches. Remove a pin or slide a tray to stack glitches under fewer columns.',
    target: {
      targetIds: pinIds.length > 0 ? pinIds : ['sw-row-0'],
      badge: 'HINT · MOVE PIN',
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


