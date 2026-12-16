import { DAILY_ID_PATTERN } from '../../core/engine-contract.mjs';

const PACK_CACHE = new Map();
const ANALYSIS_CACHE = new Map();
const ALLOWED_ACCENTS = new Set(['teal', 'amber', 'cobalt', 'coral']);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hashString(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `ct-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function normalizeShift(rawShift) {
  return ((rawShift % 26) + 26) % 26;
}

function decodeWord(cipher, shift) {
  const s = normalizeShift(shift);
  if (s === 0) return cipher;
  let out = '';
  for (let i = 0; i < cipher.length; i += 1) {
    const code = cipher.charCodeAt(i) - 65;
    out += String.fromCharCode(65 + ((code - s + 26) % 26));
  }
  return out;
}

function buildTrayCheckSignature(trayIndex, shift, outerAssign) {
  const placed = [];
  for (let i = 0; i < outerAssign.length; i += 1) {
    if (outerAssign[i] === trayIndex) placed.push(i);
  }
  return `${trayIndex}|${shift}|${placed.join(',')}`;
}

function normalizeSectors(rawSectors) {
  if (!Array.isArray(rawSectors) || rawSectors.length < 2 || rawSectors.length > 4) {
    throw new TypeError('pack.sectors must be an array of 2 to 4 sector definitions');
  }
  const seenIds = new Set();
  const sectors = [];
  for (let i = 0; i < rawSectors.length; i += 1) {
    const raw = rawSectors[i];
    if (!isPlainObject(raw)) {
      throw new TypeError(`sectors[${i}] must be a plain object`);
    }
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    if (!DAILY_ID_PATTERN.test(id)) {
      throw new TypeError(`sectors[${i}].id must match ${DAILY_ID_PATTERN.toString()}`);
    }
    if (seenIds.has(id)) {
      throw new Error(`Duplicate sector id "${id}"`);
    }
    seenIds.add(id);

    const label = typeof raw.label === 'string' ? raw.label.trim() : '';
    if (!label) {
      throw new TypeError(`sectors[${i}].label must be a non-empty string`);
    }
    const accent = typeof raw.accent === 'string' ? raw.accent.trim() : 'teal';
    if (!ALLOWED_ACCENTS.has(accent)) {
      throw new TypeError(`sectors[${i}].accent "${accent}" is unsupported`);
    }

    const capacity = raw.capacity;
    if (!Number.isInteger(capacity) || capacity < 2 || capacity > 5) {
      throw new TypeError(`sectors[${i}].capacity must be an integer in 2..5`);
    }

    if (!Array.isArray(raw.validWords) || raw.validWords.length < capacity) {
      throw new TypeError(`sectors[${i}].validWords must contain at least ${capacity} words`);
    }
    const words = [];
    const wordSet = new Set();
    for (let j = 0; j < raw.validWords.length; j += 1) {
      const w = typeof raw.validWords[j] === 'string' ? raw.validWords[j].trim().toUpperCase() : '';
      if (!/^[A-Z]{3,10}$/.test(w)) {
        throw new TypeError(`sectors[${i}].validWords[${j}] must be 3-10 uppercase letters`);
      }
      if (!wordSet.has(w)) {
        wordSet.add(w);
        words.push(w);
      }
    }

    sectors.push(
      Object.freeze({
        id,
        label,
        accent,
        capacity,
        validWords: Object.freeze(words),
        validSet: wordSet,
      }),
    );
  }
  return Object.freeze(sectors);
}

function normalizeTokens(rawTokens, totalCapacity) {
  if (!Array.isArray(rawTokens) || rawTokens.length < 4 || rawTokens.length > 12) {
    throw new TypeError('pack.tokens must contain 4 to 12 tokens');
  }
  const seenIds = new Set();
  const seenCiphers = new Set();
  const outerTokens = [];

  for (let i = 0; i < rawTokens.length; i += 1) {
    const raw = rawTokens[i];
    if (!isPlainObject(raw)) {
      throw new TypeError(`tokens[${i}] must be a plain object`);
    }
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    if (!DAILY_ID_PATTERN.test(id)) {
      throw new TypeError(`tokens[${i}].id must match ${DAILY_ID_PATTERN.toString()}`);
    }
    if (seenIds.has(id)) {
      throw new Error(`Duplicate token id "${id}"`);
    }
    seenIds.add(id);

    if (raw.role !== undefined && raw.role !== 'theme') {
      throw new TypeError(`tokens[${i}].role must be "theme"`);
    }

    const cipher = typeof raw.cipher === 'string' ? raw.cipher.trim().toUpperCase() : '';
    if (!/^[A-Z]{3,10}$/.test(cipher)) {
      throw new TypeError(`tokens[${i}].cipher must be 3-10 uppercase letters`);
    }
    if (seenCiphers.has(cipher)) {
      throw new Error(`Duplicate cipher token "${cipher}"`);
    }
    seenCiphers.add(cipher);

    outerTokens.push(Object.freeze({ id, role: 'theme', cipher }));
  }

  if (outerTokens.length !== totalCapacity) {
    throw new RangeError(
      `pack theme token count (${outerTokens.length}) must equal total sector capacity (${totalCapacity})`,
    );
  }

  return Object.freeze(outerTokens);
}

function normalizePackConfig(pack) {
  if (!isPlainObject(pack)) {
    throw new TypeError('Cipher Trays pack must be a plain object');
  }
  if (typeof pack.id !== 'string' || !DAILY_ID_PATTERN.test(pack.id)) {
    throw new TypeError(`pack.id must match ${DAILY_ID_PATTERN.toString()}`);
  }
  if (!Number.isInteger(pack.difficulty) || pack.difficulty < 1 || pack.difficulty > 5) {
    throw new TypeError('pack.difficulty must be an integer between 1 and 5');
  }
  if (typeof pack.par !== 'number' || !Number.isInteger(pack.par) || pack.par <= 0) {
    throw new TypeError('pack.par must be a positive integer');
  }

  const sectors = normalizeSectors(pack.sectors);
  const totalCapacity = sectors.reduce((sum, s) => sum + s.capacity, 0);
  const outerTokens = normalizeTokens(pack.tokens, totalCapacity);

  const tokenMetaById = new Map();
  outerTokens.forEach((tok, idx) => {
    tokenMetaById.set(tok.id, { index: idx, token: tok });
  });
  const sectorIndexById = new Map(sectors.map((sec, idx) => [sec.id, idx]));

  const structural = {
    id: pack.id,
    par: pack.par,
    sectors: sectors.map((s) => ({
      id: s.id,
      label: s.label,
      capacity: s.capacity,
      validWords: s.validWords,
    })),
    tokens: outerTokens.map((t) => ({ id: t.id, role: t.role, cipher: t.cipher })),
  };
  const packHash = hashString(JSON.stringify(structural));

  const config = Object.freeze({
    id: pack.id,
    label: String(pack.label ?? pack.id),
    date: pack.date ?? null,
    difficulty: pack.difficulty,
    par: pack.par,
    sectors,
    sectorCount: sectors.length,
    tokens: outerTokens,
    outerTokens,
    tokenMetaById,
    sectorIndexById,
    takeaway: String(pack.takeaway ?? ''),
    apConnection: String(pack.apConnection ?? ''),
    packHash,
  });

  return { packHash, config };
}

function getCachedPack(state) {
  const cached = PACK_CACHE.get(state?.packHash);
  if (!cached) {
    throw new Error('Cipher Trays state references an uninitialized pack');
  }
  return cached;
}

function analyzePackSolutions(config) {
  const cached = ANALYSIS_CACHE.get(config.packHash);
  if (cached) return cached;

  const { outerTokens, sectors, sectorCount } = config;
  const zeroShiftHits = [];

  for (const tok of outerTokens) {
    for (const sec of sectors) {
      if (sec.validSet.has(tok.cipher)) {
        zeroShiftHits.push(`${tok.cipher} (${sec.id})`);
      }
    }
  }

  // Precompute valid candidate tokens per (sectorIndex, non-zero shift in 1..25)
  const sectorShiftCandidates = sectors.map((sec) => {
    const byShift = new Array(26).fill(null);
    for (let shift = 1; shift <= 25; shift += 1) {
      const matches = [];
      for (let tokIdx = 0; tokIdx < outerTokens.length; tokIdx += 1) {
        const decoded = decodeWord(outerTokens[tokIdx].cipher, shift);
        if (sec.validSet.has(decoded)) {
          matches.push({ tokIdx, word: decoded });
        }
      }
      if (matches.length >= sec.capacity) {
        byShift[shift] = matches;
      }
    }
    return byShift;
  });

  // Exhaustive search across distinct non-zero shifts 1..25 for every sector 0..k-1
  const solutions = [];
  const usedOuter = new Uint8Array(outerTokens.length);
  const usedShifts = new Uint8Array(26);
  const assign = new Array(outerTokens.length).fill(-1);
  const chosenShifts = new Array(sectorCount).fill(-1);

  function searchSector(secIdx) {
    if (solutions.length >= 32) return;
    if (secIdx === sectorCount) {
      solutions.push({
        outerShifts: [...chosenShifts],
        outerAssign: [...assign],
      });
      return;
    }

    const sec = sectors[secIdx];
    for (let shift = 1; shift <= 25; shift += 1) {
      if (usedShifts[shift]) continue;
      const candidates = sectorShiftCandidates[secIdx][shift];
      if (!candidates) continue;

      usedShifts[shift] = 1;
      chosenShifts[secIdx] = shift;

      function pickTokens(candPos, pickedWords) {
        if (solutions.length >= 32) return;
        if (pickedWords.length === sec.capacity) {
          searchSector(secIdx + 1);
          return;
        }
        const need = sec.capacity - pickedWords.length;
        for (let c = candPos; c <= candidates.length - need; c += 1) {
          const { tokIdx, word } = candidates[c];
          if (usedOuter[tokIdx] || pickedWords.includes(word)) continue;
          usedOuter[tokIdx] = 1;
          assign[tokIdx] = secIdx;
          pickedWords.push(word);
          pickTokens(c + 1, pickedWords);
          pickedWords.pop();
          assign[tokIdx] = -1;
          usedOuter[tokIdx] = 0;
          if (solutions.length >= 32) return;
        }
      }

      pickTokens(0, []);
      chosenShifts[secIdx] = -1;
      usedShifts[shift] = 0;
      if (solutions.length >= 32) return;
    }
  }

  searchSector(0);

  let crossShiftDecoyCount = 0;
  if (solutions.length === 1) {
    const sol = solutions[0];
    for (let i = 0; i < outerTokens.length; i += 1) {
      const homeSector = sol.outerAssign[i];
      for (let s = 0; s < sectorCount; s += 1) {
        if (s === homeSector) continue;
        const decodedOther = decodeWord(outerTokens[i].cipher, sol.outerShifts[s]);
        if (sectors[s].validSet.has(decodedOther)) {
          crossShiftDecoyCount += 1;
          break;
        }
      }
    }
  }

  const minRequiredDecoys = sectorCount <= 2 ? 1 : 2;
  const result = Object.freeze({
    zeroShiftHits: Object.freeze(zeroShiftHits),
    solutions: Object.freeze(solutions),
    optimalCount: solutions.length,
    unique: solutions.length === 1,
    crossShiftDecoyCount,
    minRequiredDecoys,
    nonTrivialDecoys: solutions.length === 1 && crossShiftDecoyCount >= minRequiredDecoys,
  });

  ANALYSIS_CACHE.set(config.packHash, result);
  return result;
}

function getUniqueSolution(config) {
  const analysis = analyzePackSolutions(config);
  return analysis.solutions.length === 1 ? analysis.solutions[0] : null;
}

function parseLastCheckSig(sig, config) {
  if (typeof sig !== 'string') return null;
  const parts = sig.split('|');
  if (parts.length !== 3) return null;
  const trayIndex = Number(parts[0]);
  const shift = Number(parts[1]);
  if (
    !Number.isInteger(trayIndex) ||
    trayIndex < 0 ||
    trayIndex >= config.sectorCount ||
    !Number.isInteger(shift) ||
    shift < 0 ||
    shift > 25
  ) {
    return null;
  }
  const indices = parts[2] ? parts[2].split(',').map(Number) : [];
  if (indices.some((idx) => !Number.isInteger(idx) || idx < 0 || idx >= config.outerTokens.length)) {
    return null;
  }
  return { trayIndex, shift, indices };
}

function countValidTrayWordsAtShift(config, trayIndex, tokenIndices, shift) {
  const sec = config.sectors[trayIndex];
  const seen = new Set();
  for (const idx of tokenIndices) {
    const word = decodeWord(config.outerTokens[idx].cipher, shift);
    if (sec.validSet.has(word)) {
      seen.add(word);
    }
  }
  return seen.size;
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
      optimalCount: 0,
      par: null,
      nonTrivialDecoys: false,
      errors: [error.message],
    };
  }

  const expectedPar = config.sectorCount;
  if (config.par !== expectedPar) {
    errors.push(`pack.par (${config.par}) must equal sectors.length (${expectedPar})`);
  }

  const analysis = analyzePackSolutions(config);
  if (analysis.zeroShiftHits.length > 0) {
    errors.push(`Ciphertext already matches valid words at shift 0: ${analysis.zeroShiftHits.join(', ')}`);
  }
  if (analysis.optimalCount === 0) {
    errors.push('No valid single-wheel solution exists across shifts 1..25');
  } else if (analysis.optimalCount > 1) {
    errors.push(`Pack is ambiguous (${analysis.optimalCount} valid solutions exist)`);
  }
  if (analysis.unique && !analysis.nonTrivialDecoys) {
    errors.push(
      `Cross-shift decoys (${analysis.crossShiftDecoyCount}) below minimum (${analysis.minRequiredDecoys})`,
    );
  }

  return {
    valid: errors.length === 0,
    unique: analysis.unique,
    optimalCount: analysis.optimalCount,
    par: config.par,
    nonTrivialDecoys: analysis.nonTrivialDecoys,
    crossShiftDecoyCount: analysis.crossShiftDecoyCount,
    errors,
  };
}



function init(pack, savedState = null) {
  const { packHash, config } = normalizePackConfig(pack);
  PACK_CACHE.set(packHash, config);
  const sol = getUniqueSolution(config);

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

    if (!Array.isArray(savedState.outerAssign) || savedState.outerAssign.length !== config.outerTokens.length) {
      throw new Error('Snapshot outerAssign array has invalid length');
    }
    const counts = new Array(config.sectorCount).fill(0);
    const cleanOuterAssign = savedState.outerAssign.map((val) => {
      if (val === null) return null;
      if (!Number.isInteger(val) || val < 0 || val >= config.sectorCount) {
        throw new Error(`Snapshot outerAssign contains invalid sector index "${String(val)}"`);
      }
      counts[val] += 1;
      if (counts[val] > config.sectors[val].capacity) {
        throw new Error(`Snapshot sector ${val} exceeds capacity ${config.sectors[val].capacity}`);
      }
      return val;
    });

    if (!Array.isArray(savedState.lockedTrays) || savedState.lockedTrays.length !== config.sectorCount) {
      throw new Error('Snapshot lockedTrays array has invalid length');
    }
    const cleanLockedTrays = savedState.lockedTrays.map((v) => Boolean(v));

    const shift = savedState.shift;
    if (!Number.isInteger(shift) || shift < 0 || shift > 25) {
      throw new Error(`Snapshot shift "${String(shift)}" must be 0..25`);
    }

    const checks = savedState.checks;
    const minChecks = cleanLockedTrays.filter(Boolean).length;
    if (!Number.isInteger(checks) || checks < minChecks || checks > 9999) {
      throw new Error(`Snapshot checks must be an integer in ${minChecks}..9999`);
    }

    const rawLastCheckSig = savedState.lastCheckSig;
    const lastCheckSig =
      typeof rawLastCheckSig === 'string' &&
      rawLastCheckSig.length <= 32 &&
      /^[0-9]\|[0-9]{1,2}\|[0-9,]{1,16}$/.test(rawLastCheckSig)
        ? rawLastCheckSig
        : null;

    const solved = Boolean(savedState.solved);

    for (let s = 0; s < config.sectorCount; s += 1) {
      if (!cleanLockedTrays[s]) continue;
      if (!sol) {
        throw new Error('Snapshot lockedTrays cannot validate without unique solution');
      }
      for (let i = 0; i < cleanOuterAssign.length; i += 1) {
        const expectedInTray = sol.outerAssign[i] === s;
        const actualInTray = cleanOuterAssign[i] === s;
        if (expectedInTray !== actualInTray) {
          throw new Error(`Snapshot locked tray ${s} does not match valid partition`);
        }
      }
    }

    if (solved && !cleanLockedTrays.every(Boolean)) {
      throw new Error('Snapshot solved flag requires all trays locked');
    }

    return {
      packId: config.id,
      packHash,
      shift,
      outerAssign: cleanOuterAssign,
      lockedTrays: cleanLockedTrays,
      checks,
      lastCheckSig,
      solved,
    };
  }

  return {
    packId: config.id,
    packHash,
    shift: 0,
    outerAssign: new Array(config.outerTokens.length).fill(null),
    lockedTrays: new Array(config.sectorCount).fill(false),
    checks: 0,
    lastCheckSig: null,
    solved: false,
  };
}

function mergeUndoState(current, prev) {
  if (!isPlainObject(prev)) return current;
  if (!isPlainObject(current) || current.packHash !== prev.packHash) return prev;
  const curChecks = Number.isInteger(current.checks) ? current.checks : 0;
  const prevChecks = Number.isInteger(prev.checks) ? prev.checks : 0;

  const lockedTrays = Array.isArray(prev.lockedTrays)
    ? prev.lockedTrays.map((v, i) => Boolean(v || current.lockedTrays?.[i]))
    : current.lockedTrays;

  const nextOuterAssign = Array.isArray(prev.outerAssign) ? [...prev.outerAssign] : [];
  if (Array.isArray(lockedTrays) && Array.isArray(current.outerAssign)) {
    for (let s = 0; s < lockedTrays.length; s += 1) {
      if (lockedTrays[s] && !prev.lockedTrays?.[s]) {
        for (let i = 0; i < nextOuterAssign.length; i += 1) {
          if (current.outerAssign[i] === s) nextOuterAssign[i] = s;
          else if (nextOuterAssign[i] === s) nextOuterAssign[i] = null;
        }
      }
    }
  }

  return {
    ...prev,
    outerAssign: nextOuterAssign,
    lockedTrays,
    checks: Math.max(curChecks, prevChecks),
    lastCheckSig: curChecks > prevChecks ? (current.lastCheckSig ?? prev.lastCheckSig ?? null) : prev.lastCheckSig,
    solved: Boolean(current.solved || prev.solved),
  };
}

function applyAction(state, action) {
  if (!isPlainObject(state) || !isPlainObject(action)) {
    return { state, accepted: false, effects: ['invalid-action'], telemetryEvent: null };
  }
  const config = getCachedPack(state);

  if (action.type === 'RESET') {
    if (state.solved) {
      return {
        state: {
          packId: config.id,
          packHash: config.packHash,
          shift: 0,
          outerAssign: new Array(config.outerTokens.length).fill(null),
          lockedTrays: new Array(config.sectorCount).fill(false),
          checks: state.checks,
          lastCheckSig: null,
          solved: false,
        },
        accepted: true,
        undoable: false,
        effects: ['reset'],
        telemetryEvent: null,
      };
    }

    const nextOuterAssign = state.outerAssign.map((secIdx) =>
      secIdx !== null && state.lockedTrays[secIdx] ? secIdx : null,
    );
    return {
      state: {
        ...state,
        shift: 0,
        outerAssign: nextOuterAssign,
        lockedTrays: [...state.lockedTrays],
        checks: state.checks,
        lastCheckSig: null,
      },
      accepted: true,
      undoable: false,
      effects: ['reset'],
      telemetryEvent: null,
    };
  }

  if (state.solved) {
    return { state, accepted: false, effects: ['run-complete'], telemetryEvent: null };
  }

  if (action.type === 'ASSIGN_TRAY') {
    const tokenId = typeof action.tokenId === 'string' ? action.tokenId.trim() : '';
    const meta = config.tokenMetaById.get(tokenId);
    if (!meta) {
      return { state, accepted: false, effects: ['unknown-token'], telemetryEvent: null };
    }

    const rawTarget = action.trayIndex !== undefined ? action.trayIndex : action.target;
    let target = null;
    if (rawTarget !== null && rawTarget !== undefined && rawTarget !== 'pool') {
      if (!Number.isInteger(rawTarget) || rawTarget < 0 || rawTarget >= config.sectorCount) {
        return { state, accepted: false, effects: ['invalid-tray'], telemetryEvent: null };
      }
      target = rawTarget;
    }

    const prevSector = state.outerAssign[meta.index];
    if (prevSector === target) {
      return { state, accepted: false, effects: ['noop-assign'], telemetryEvent: null };
    }
    if (prevSector !== null && state.lockedTrays[prevSector]) {
      return {
        state,
        accepted: false,
        effects: ['tray-locked'],
        reason: `${config.sectors[prevSector].label} is already locked.`,
        telemetryEvent: null,
      };
    }
    if (target !== null && state.lockedTrays[target]) {
      return {
        state,
        accepted: false,
        effects: ['tray-locked'],
        reason: `${config.sectors[target].label} is already locked.`,
        telemetryEvent: null,
      };
    }

    const nextOuter = [...state.outerAssign];
    if (target !== null) {
      let destCount = 0;
      for (let i = 0; i < nextOuter.length; i += 1) {
        if (nextOuter[i] === target) destCount += 1;
      }
      const cap = config.sectors[target].capacity;
      if (destCount >= cap) {
        const swapId = typeof action.swapTokenId === 'string' ? action.swapTokenId.trim() : '';
        const swapMeta = swapId ? config.tokenMetaById.get(swapId) : null;
        if (
          swapMeta &&
          swapMeta.index !== meta.index &&
          nextOuter[swapMeta.index] === target
        ) {
          nextOuter[swapMeta.index] = prevSector;
        } else {
          return {
            state,
            accepted: false,
            effects: ['tray-full'],
            reason: `${config.sectors[target].label} already holds ${cap} badges — swap onto a badge inside or return one to the pool.`,
            telemetryEvent: null,
          };
        }
      }
    }

    nextOuter[meta.index] = target;
    return {
      state: { ...state, outerAssign: nextOuter },
      accepted: true,
      undoable: true,
      effects: ['assign-tray'],
      telemetryEvent: {
        event: 'action',
        detail: {
          type: 'ASSIGN_TRAY',
          tokenId,
          ...(target !== null ? { trayIndex: target } : {}),
        },
      },
    };
  }

  if (action.type === 'SET_SHIFT') {
    if (typeof action.shift !== 'number' || !Number.isInteger(action.shift)) {
      return { state, accepted: false, effects: ['invalid-shift'], telemetryEvent: null };
    }
    const normalized = normalizeShift(action.shift);
    if (normalized === state.shift) {
      return { state, accepted: false, effects: ['noop-shift'], telemetryEvent: null };
    }
    return {
      state: { ...state, shift: normalized },
      accepted: true,
      undoable: true,
      effects: ['set-shift'],
      telemetryEvent: {
        event: 'action',
        detail: {
          type: 'SET_SHIFT',
          shift: normalized,
        },
      },
    };
  }

  if (action.type === 'CHECK_TRAYS') {
    const trayIndex = action.trayIndex;
    if (!Number.isInteger(trayIndex) || trayIndex < 0 || trayIndex >= config.sectorCount) {
      return {
        state,
        accepted: false,
        effects: ['invalid-tray'],
        reason: 'Select an unlocked category tray first.',
        telemetryEvent: null,
      };
    }
    const sec = config.sectors[trayIndex];
    if (state.lockedTrays[trayIndex]) {
      return {
        state,
        accepted: false,
        effects: ['tray-already-locked'],
        reason: `${sec.label} is already locked.`,
        telemetryEvent: null,
      };
    }

    const placedIndices = [];
    for (let i = 0; i < state.outerAssign.length; i += 1) {
      if (state.outerAssign[i] === trayIndex) placedIndices.push(i);
    }
    if (placedIndices.length < sec.capacity) {
      const need = sec.capacity - placedIndices.length;
      return {
        state,
        accepted: false,
        effects: ['incomplete-tray'],
        reason: `Place ${need} more word badge${need === 1 ? '' : 's'} into ${sec.label} first.`,
        telemetryEvent: null,
      };
    }

    if (state.shift === 0) {
      return {
        state,
        accepted: false,
        effects: ['zero-shift'],
        reason: `Spin the cipher wheel away from +0 before locking ${sec.label}.`,
        telemetryEvent: null,
      };
    }

    const sig = buildTrayCheckSignature(trayIndex, state.shift, state.outerAssign);
    if (state.lastCheckSig === sig) {
      return {
        state,
        accepted: false,
        effects: ['noop-check'],
        reason: `That ${sec.label} combination at +${state.shift} was already checked — spin the wheel or swap badges.`,
        telemetryEvent: null,
      };
    }

    const nextChecks = state.checks + 1;
    const sol = getUniqueSolution(config);
    let trayOk = false;
    if (sol && state.shift === sol.outerShifts[trayIndex]) {
      const expectedIndices = [];
      for (let i = 0; i < sol.outerAssign.length; i += 1) {
        if (sol.outerAssign[i] === trayIndex) expectedIndices.push(i);
      }
      trayOk =
        placedIndices.length === expectedIndices.length &&
        placedIndices.every((v, idx) => v === expectedIndices[idx]);
    }

    const nextLocked = [...state.lockedTrays];
    if (trayOk) nextLocked[trayIndex] = true;
    const trayOkCount = nextLocked.filter(Boolean).length;
    const solved = trayOkCount === config.sectorCount;

    const nextState = {
      ...state,
      checks: nextChecks,
      lockedTrays: nextLocked,
      lastCheckSig: sig,
      solved,
    };

    return {
      state: nextState,
      accepted: true,
      undoable: false,
      effects: solved
        ? ['check', 'tray-locked', 'solved']
        : trayOk
          ? ['check', 'tray-locked']
          : ['check', 'tray-mismatch'],
      telemetryEvent: {
        event: 'action',
        detail: {
          type: 'CHECK_TRAYS',
          trayIndex,
          shift: state.shift,
          checks: nextChecks,
          trayOkCount,
          totalTrays: config.sectorCount,
          solved,
        },
      },
    };
  }

  return { state, accepted: false, effects: ['unknown-action'], telemetryEvent: null };
}

function buildStatusMessage(config, state, { lastCheckInfo, lockedCount }) {
  if (state.solved) {
    return 'All category trays locked! Every word badge and shift matches cleanly.';
  }

  if (lastCheckInfo) {
    const sec = config.sectors[lastCheckInfo.trayIndex];
    if (lastCheckInfo.falseFriendTrap) {
      return `All words fit ${sec.label} at +${state.shift}, but at least one badge is a false friend needed elsewhere — check other categories!`;
    }
    return `${sec.label} at +${state.shift}: ${lastCheckInfo.validWordCount}/${sec.capacity} badges match — spin freely or swap badges.`;
  }

  const nextUnlocked = config.sectors.find((_s, idx) => !state.lockedTrays[idx]);
  if (state.shift === 0 && lockedCount === 0) {
    return `Spin the wheel freely to live-decode word badges, fill ${nextUnlocked?.label ?? 'a tray'}, and press Lock.`;
  }

  return `Wheel at +${state.shift} (${lockedCount}/${config.sectorCount} trays locked) — fill ${nextUnlocked?.label ?? 'a tray'} and press Lock.`;
}

function getView(state) {
  const config = getCachedPack(state);
  const sol = getUniqueSolution(config);

  let lastCheckInfo = null;
  if (!state.solved && state.lastCheckSig) {
    const parsed = parseLastCheckSig(state.lastCheckSig, config);
    if (parsed && !state.lockedTrays[parsed.trayIndex]) {
      const currentSig = buildTrayCheckSignature(parsed.trayIndex, state.shift, state.outerAssign);
      if (currentSig === state.lastCheckSig) {
        const validWordCount = countValidTrayWordsAtShift(
          config,
          parsed.trayIndex,
          parsed.indices,
          state.shift,
        );
        const cap = config.sectors[parsed.trayIndex].capacity;
        lastCheckInfo = {
          trayIndex: parsed.trayIndex,
          validWordCount,
          falseFriendTrap: validWordCount === cap,
        };
      }
    }
  }

  const pool = [];
  const sectorBuckets = config.sectors.map(() => []);

  config.outerTokens.forEach((tok, idx) => {
    const secIdx = state.outerAssign[idx];
    if (secIdx === null) {
      pool.push({
        id: tok.id,
        role: 'theme',
        cipher: tok.cipher,
        text: decodeWord(tok.cipher, state.shift),
      });
    } else {
      const locked = Boolean(state.lockedTrays[secIdx]);
      const shiftToShow = locked && sol ? sol.outerShifts[secIdx] : state.shift;
      sectorBuckets[secIdx].push({
        id: tok.id,
        role: 'theme',
        cipher: tok.cipher,
        text: decodeWord(tok.cipher, shiftToShow),
      });
    }
  });

  const sectors = config.sectors.map((sec, idx) => ({
    id: sec.id,
    label: sec.label,
    accent: sec.accent,
    locked: Boolean(state.lockedTrays[idx]),
    count: sectorBuckets[idx].length,
    capacity: sec.capacity,
    tokens: sectorBuckets[idx],
  }));

  const assignedCount = config.outerTokens.length - pool.length;
  const requiredCount = config.outerTokens.length;
  const lockedCount = state.lockedTrays.filter(Boolean).length;

  return {
    packId: config.id,
    label: config.label,
    date: config.date,
    par: config.par,
    checks: state.checks,
    shift: state.shift,
    dialLabel: `Shift +${state.shift}`,
    lastCheckFailed: Boolean(lastCheckInfo),
    lastCheckTrayIndex: lastCheckInfo ? lastCheckInfo.trayIndex : null,
    lockedCount,
    primaryAction: 'CHECK_TRAYS',
    primaryLabel: state.solved ? 'All Trays Locked' : 'Lock Category',
    pool,
    sectors,
    assignedCount,
    requiredCount,
    totalTokens: config.outerTokens.length,
    statusMessage: buildStatusMessage(config, state, { lastCheckInfo, lockedCount }),
    solved: Boolean(state.solved),
    failed: false,
    complete: Boolean(state.solved),
  };
}

function getFingerprintView(view) {
  if (!view || typeof view !== 'object') return null;
  const tokenTrays = [];
  if (Array.isArray(view.sectors)) {
    view.sectors.forEach((sec, idx) => {
      if (!Array.isArray(sec?.tokens)) return;
      for (const tok of sec.tokens) {
        tokenTrays.push(`${tok.id}:${idx}`);
      }
    });
  }
  tokenTrays.sort();
  return {
    packId: view.packId,
    par: view.par,
    checks: view.checks,
    shift: view.shift,
    assignedCount: view.assignedCount,
    totalTokens: view.totalTokens,
    sectorCounts: Array.isArray(view.sectors)
      ? view.sectors.map((s) => s.count)
      : [],
    lockedTrays: Array.isArray(view.sectors)
      ? view.sectors.map((s) => (s.locked ? 1 : 0))
      : [],
    tokenTrays,
    solved: Boolean(view.solved),
    failed: false,
    complete: Boolean(view.complete),
  };
}

function getResult(state) {
  const config = getCachedPack(state);
  const solved = Boolean(state.solved);
  const complete = solved;
  const score = state.checks;
  const badge = solved ? (score <= config.par ? '⭐' : '🟡') : '⬜';

  return {
    complete,
    solved,
    score,
    par: config.par,
    metricLabel: 'checks',
    shareStrip: `🔐 Cipher Trays · ${config.label} · checks ${score}/${config.par} ${badge}`,
    takeaway: solved ? config.takeaway : '',
    apConnection: solved ? config.apConnection : '',
  };
}

function getProgress(state) {
  const config = getCachedPack(state);
  const assignedCount = state.outerAssign.filter((v) => v !== null).length;
  const requiredCount = config.outerTokens.length;
  return {
    value: state.solved ? requiredCount : assignedCount,
    max: requiredCount,
    checks: state.checks,
    solved: Boolean(state.solved),
  };
}

/**
 * Strictly solution-blind live hint.
 * Inspects only observable placement counts, lock state, and zero-shift checks.
 * Returns hints for hintIndex 0..2 without leaking solution values.
 */
function getHint(state, hintIndex = 0) {
  if (!Number.isInteger(hintIndex) || hintIndex < 0) return null;
  const config = getCachedPack(state);
  if (state.solved) return null;

  const counts = new Array(config.sectorCount).fill(0);
  for (const s of state.outerAssign) {
    if (s !== null) counts[s] += 1;
  }
  const underfilledIdx = config.sectors.findIndex(
    (sec, idx) => !state.lockedTrays[idx] && counts[idx] < sec.capacity,
  );
  const firstUnlockedIdx = state.lockedTrays.findIndex((locked) => !locked);

  const phaseHints = [];
  if (underfilledIdx !== -1) {
    const sec = config.sectors[underfilledIdx];
    const need = sec.capacity - counts[underfilledIdx];
    phaseHints.push({
      text: `Spin the cipher wheel freely to live-decode pool badges, and place ${need} matching word badge${need === 1 ? '' : 's'} into ${sec.label}.`,
      target: { targetIds: [`ct-sector-${sec.id}`], badge: 'HINT · FILL' },
    });
  } else if (state.shift === 0) {
    phaseHints.push({
      text: 'Spin the cipher wheel away from +0 using +, -, dragging the wheel, or tapping a letter until the tray words align.',
      target: { targetIds: ['ct-wheel-controls'], badge: 'HINT · SPIN' },
    });
  } else if (firstUnlockedIdx !== -1) {
    const sec = config.sectors[firstUnlockedIdx];
    phaseHints.push({
      text: `Select ${sec.label}, review its live-decoded words on the wheel, and press Lock ${sec.label}.`,
      target: { targetIds: ['ct-check-btn'], badge: 'HINT · LOCK' },
    });
  }

  phaseHints.push(
    {
      text: 'Spinning or dragging the cipher wheel is free and live-decodes every unplaced or unlocked word badge — read outer cipher letters to inner decoded letters.',
      target: { targetIds: ['ct-wheel-controls'], badge: 'HINT · SPIN' },
    },
    {
      text: 'False-friend badges can spell a real word at another category shift; compare tray capacities and categories together before locking.',
      target: { targetIds: ['ct-check-btn'], badge: 'HINT · TIP' },
    },
  );

  return hintIndex < phaseHints.length ? phaseHints[hintIndex] : null;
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


