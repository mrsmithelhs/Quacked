import { DAILY_ID_PATTERN } from '../../core/engine-contract.mjs';

const PACK_CACHE = new Map();
const ALLOWED_ACCENTS = new Set(['teal', 'amber', 'cobalt', 'coral']);

const RULE_OPS = Object.freeze({
  ADD: (i, n) => (i + n) % 26,
  PLUS: (i, n) => (i + n) % 26,
  SUB: (i, n) => (i - n + 26) % 26,
  LESS: (i, n) => (i - n + 26) % 26,
  TIMES: (i, n) => (i * n) % 26,
  MIRROR: (i) => (26 - i) % 26,
  DOUBLE: (i) => (i * 2) % 26,
});

const RULE_NUMS = Object.freeze({
  ONE: 1,
  TWO: 2,
  THREE: 3,
  FOUR: 4,
  FIVE: 5,
  SIX: 6,
  SEVEN: 7,
  EIGHT: 8,
  NINE: 9,
});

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

function evaluateInnerRule(decodedWords, innerShift) {
  if (!Array.isArray(decodedWords) || decodedWords.length === 0) return null;
  if (decodedWords.length === 1) {
    const w = decodedWords[0];
    if (w === 'MIRROR' || w === 'DOUBLE') {
      return {
        phrase: w,
        outerShift: RULE_OPS[w](innerShift),
      };
    }
    return null;
  }
  if (decodedWords.length === 2) {
    const [w0, w1] = decodedWords;
    for (const [op, numWord] of [[w0, w1], [w1, w0]]) {
      if (
        Object.hasOwn(RULE_OPS, op) &&
        op !== 'MIRROR' &&
        op !== 'DOUBLE' &&
        Object.hasOwn(RULE_NUMS, numWord)
      ) {
        return {
          phrase: `${op} ${numWord}`,
          outerShift: RULE_OPS[op](innerShift, RULE_NUMS[numWord]),
        };
      }
    }
  }
  return null;
}

function buildCheckSignature(outerAssign, outerShift) {
  const aPart = outerAssign.map((v) => (v === null ? '-' : String(v))).join('');
  return `${aPart}|${outerShift}`;
}

function normalizeSectors(rawSectors) {
  if (!Array.isArray(rawSectors) || rawSectors.length < 2 || rawSectors.length > 4) {
    throw new TypeError('pack.sectors must be an array of 2 to 4 sector definitions');
  }
  const seenIds = new Set();
  const seenOffsets = new Set();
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

    const offset = raw.offset;
    if (!Number.isInteger(offset) || offset < 0 || offset > 25) {
      throw new TypeError(`sectors[${i}].offset must be an integer in 0..25`);
    }
    if (seenOffsets.has(offset)) {
      throw new Error(`Duplicate sector offset ${offset}`);
    }
    seenOffsets.add(offset);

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
        offset,
        capacity,
        validWords: Object.freeze(words),
        validSet: wordSet,
      }),
    );
  }
  return Object.freeze(sectors);
}

function normalizeTokens(rawTokens, totalCapacity) {
  if (!Array.isArray(rawTokens) || rawTokens.length < 6 || rawTokens.length > 9) {
    throw new TypeError('pack.tokens must contain 6 to 9 tokens');
  }
  const seenIds = new Set();
  const seenCiphers = new Set();
  const innerTokens = [];
  const outerTokens = [];
  const tokens = [];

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

    const role = raw.role === 'key' ? 'key' : raw.role === 'theme' ? 'theme' : '';
    if (!role) {
      throw new TypeError(`tokens[${i}].role must be "key" or "theme"`);
    }

    const cipher = typeof raw.cipher === 'string' ? raw.cipher.trim().toUpperCase() : '';
    if (!/^[A-Z]{3,10}$/.test(cipher)) {
      throw new TypeError(`tokens[${i}].cipher must be 3-10 uppercase letters`);
    }
    if (seenCiphers.has(cipher)) {
      throw new Error(`Duplicate cipher token "${cipher}"`);
    }
    seenCiphers.add(cipher);

    const tok = Object.freeze({ id, role, cipher });
    tokens.push(tok);
    if (role === 'key') {
      innerTokens.push(tok);
    } else {
      outerTokens.push(tok);
    }
  }

  if (innerTokens.length < 1 || innerTokens.length > 2) {
    throw new RangeError(`pack must have 1 or 2 key tokens (got ${innerTokens.length})`);
  }
  if (outerTokens.length !== totalCapacity) {
    throw new RangeError(
      `pack theme token count (${outerTokens.length}) must equal total sector capacity (${totalCapacity})`,
    );
  }

  return {
    tokens: Object.freeze(tokens),
    innerTokens: Object.freeze(innerTokens),
    outerTokens: Object.freeze(outerTokens),
  };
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
  if (typeof pack.maxSpins !== 'number' || !Number.isInteger(pack.maxSpins) || pack.maxSpins < pack.par) {
    throw new TypeError('pack.maxSpins must be an integer >= pack.par');
  }

  const sectors = normalizeSectors(pack.sectors);
  const totalCapacity = sectors.reduce((sum, s) => sum + s.capacity, 0);
  const { tokens, innerTokens, outerTokens } = normalizeTokens(pack.tokens, totalCapacity);

  const tokenMetaById = new Map();
  innerTokens.forEach((tok, idx) => {
    tokenMetaById.set(tok.id, { role: 'key', index: idx, token: tok });
  });
  outerTokens.forEach((tok, idx) => {
    tokenMetaById.set(tok.id, { role: 'theme', index: idx, token: tok });
  });
  const sectorIndexById = new Map(sectors.map((sec, idx) => [sec.id, idx]));

  const structural = {
    id: pack.id,
    par: pack.par,
    maxSpins: pack.maxSpins,
    sectors: sectors.map((s) => ({
      id: s.id,
      label: s.label,
      offset: s.offset,
      capacity: s.capacity,
      validWords: s.validWords,
    })),
    tokens: tokens.map((t) => ({ id: t.id, role: t.role, cipher: t.cipher })),
  };
  const packHash = hashString(JSON.stringify(structural));

  const config = Object.freeze({
    id: pack.id,
    label: String(pack.label ?? pack.id),
    date: pack.date ?? null,
    difficulty: pack.difficulty,
    par: pack.par,
    maxSpins: pack.maxSpins,
    innerCrib: typeof pack.innerCrib === 'string' ? pack.innerCrib.trim() : '',
    sectors,
    sectorCount: sectors.length,
    tokens,
    innerTokens,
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
  const { innerTokens, outerTokens, sectors, sectorCount } = config;
  const zeroShiftHits = [];

  for (const tok of innerTokens) {
    if (Object.hasOwn(RULE_OPS, tok.cipher) || Object.hasOwn(RULE_NUMS, tok.cipher)) {
      zeroShiftHits.push(`${tok.cipher} (inner)`);
    }
  }
  for (const tok of outerTokens) {
    for (const sec of sectors) {
      if (sec.validSet.has(tok.cipher)) {
        zeroShiftHits.push(`${tok.cipher} (${sec.id})`);
      }
    }
  }

  const innerMatches = [];
  for (let s = 1; s <= 25; s += 1) {
    const words = innerTokens.map((t) => decodeWord(t.cipher, s));
    const rule = evaluateInnerRule(words, s);
    if (rule && rule.outerShift !== 0 && rule.outerShift !== s) {
      innerMatches.push({
        innerShift: s,
        outerShift: rule.outerShift,
        phrase: rule.phrase,
      });
    }
  }

  const solutions = [];
  const usedOuter = new Uint8Array(outerTokens.length);
  const assign = new Array(outerTokens.length).fill(-1);

  for (const match of innerMatches) {
    const effectiveShifts = sectors.map((sec) => (match.outerShift + sec.offset) % 26);
    if (effectiveShifts.some((es) => es === 0)) continue;
    if (new Set(effectiveShifts).size !== sectorCount) continue;

    function searchSector(secIdx, startTok, pickedWords) {
      if (solutions.length >= 32) return;
      if (secIdx === sectorCount) {
        solutions.push({
          innerShift: match.innerShift,
          outerShift: match.outerShift,
          phrase: match.phrase,
          outerAssign: [...assign],
        });
        return;
      }
      const sec = sectors[secIdx];
      if (pickedWords.length === sec.capacity) {
        searchSector(secIdx + 1, 0, []);
        return;
      }
      const effShift = effectiveShifts[secIdx];
      const need = sec.capacity - pickedWords.length;
      for (let i = startTok; i <= outerTokens.length - need; i += 1) {
        if (usedOuter[i]) continue;
        const decoded = decodeWord(outerTokens[i].cipher, effShift);
        if (!sec.validSet.has(decoded) || pickedWords.includes(decoded)) continue;
        usedOuter[i] = 1;
        assign[i] = secIdx;
        pickedWords.push(decoded);
        searchSector(secIdx, i + 1, pickedWords);
        pickedWords.pop();
        assign[i] = -1;
        usedOuter[i] = 0;
        if (solutions.length >= 32) return;
      }
    }

    searchSector(0, 0, []);
  }

  let crossShiftDecoyCount = 0;
  if (solutions.length === 1) {
    const sol = solutions[0];
    for (let i = 0; i < outerTokens.length; i += 1) {
      const homeSector = sol.outerAssign[i];
      for (let s = 0; s < sectorCount; s += 1) {
        if (s === homeSector) continue;
        const effShift = (sol.outerShift + sectors[s].offset) % 26;
        const decodedOther = decodeWord(outerTokens[i].cipher, effShift);
        if (sectors[s].validSet.has(decodedOther)) {
          crossShiftDecoyCount += 1;
          break;
        }
      }
    }
  }

  const minRequiredDecoys = sectorCount <= 2 ? 1 : 2;

  return {
    zeroShiftHits,
    innerMatchCount: innerMatches.length,
    solutions,
    optimalCount: solutions.length,
    unique: solutions.length === 1,
    crossShiftDecoyCount,
    minRequiredDecoys,
    nonTrivialDecoys: solutions.length === 1 && crossShiftDecoyCount >= minRequiredDecoys,
  };
}

function evaluateBoard(config, state) {
  if (!state.innerUnlocked) return { solved: false, sectorOkCount: 0 };
  if (state.innerAssign.some((v) => v !== 0)) return { solved: false, sectorOkCount: 0 };
  if (state.outerAssign.some((v) => v === null)) return { solved: false, sectorOkCount: 0 };

  const innerWords = config.innerTokens.map((t) => decodeWord(t.cipher, state.innerShift));
  const rule = evaluateInnerRule(innerWords, state.innerShift);
  if (!rule || rule.outerShift !== state.outerShift) {
    return { solved: false, sectorOkCount: 0 };
  }

  let sectorOkCount = 0;
  for (let s = 0; s < config.sectorCount; s += 1) {
    const sec = config.sectors[s];
    const effShift = (state.outerShift + sec.offset) % 26;
    if (effShift === 0) continue;
    const words = new Set();
    let count = 0;
    let ok = true;
    for (let i = 0; i < state.outerAssign.length; i += 1) {
      if (state.outerAssign[i] !== s) continue;
      count += 1;
      const decoded = decodeWord(config.outerTokens[i].cipher, effShift);
      if (!sec.validSet.has(decoded) || words.has(decoded)) {
        ok = false;
        break;
      }
      words.add(decoded);
    }
    if (ok && count === sec.capacity) {
      sectorOkCount += 1;
    }
  }

  return {
    solved: sectorOkCount === config.sectorCount,
    sectorOkCount,
  };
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

  if (config.par !== 3) {
    errors.push(`pack.par (${config.par}) must equal 3`);
  }
  if (config.maxSpins <= config.par) {
    errors.push(`pack.maxSpins (${config.maxSpins}) must exceed par (${config.par}) while staying tight`);
  }

  const analysis = analyzePackSolutions(config);
  if (analysis.zeroShiftHits.length > 0) {
    errors.push(`Ciphertext already matches valid words at shift 0: ${analysis.zeroShiftHits.join(', ')}`);
  }
  if (analysis.innerMatchCount !== 1) {
    errors.push(`Inner key tokens must match uniquely (found ${analysis.innerMatchCount} inner shift matches)`);
  }
  if (analysis.optimalCount === 0) {
    errors.push('No valid two-ring key chain solution exists');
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
    if (!Array.isArray(savedState.innerAssign) || savedState.innerAssign.length !== config.innerTokens.length) {
      throw new Error('Snapshot innerAssign array has invalid length');
    }
    const cleanInnerAssign = savedState.innerAssign.map((val) => {
      if (val === null) return null;
      if (val === 0) return 0;
      throw new Error(`Snapshot innerAssign contains invalid value "${String(val)}"`);
    });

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

    const innerShift = savedState.innerShift;
    const outerShift = savedState.outerShift;
    if (!Number.isInteger(innerShift) || innerShift < 0 || innerShift > 25) {
      throw new Error(`Snapshot innerShift "${String(innerShift)}" must be 0..25`);
    }
    if (!Number.isInteger(outerShift) || outerShift < 0 || outerShift > 25) {
      throw new Error(`Snapshot outerShift "${String(outerShift)}" must be 0..25`);
    }

    const innerUnlocked = Boolean(savedState.innerUnlocked);
    const outerEngagedShift = savedState.outerEngagedShift === undefined ? null : savedState.outerEngagedShift;
    if (
      outerEngagedShift !== null &&
      (!Number.isInteger(outerEngagedShift) || outerEngagedShift < 0 || outerEngagedShift > 25)
    ) {
      throw new Error('Snapshot outerEngagedShift must be null or 0..25');
    }

    const spins = savedState.spins === undefined ? 0 : savedState.spins;
    if (!Number.isInteger(spins) || spins < 0 || spins > config.maxSpins) {
      throw new Error('Snapshot spins out of range');
    }

    const rawLastInnerSig = savedState.lastInnerSig;
    const lastInnerSig =
      typeof rawLastInnerSig === 'string' &&
      rawLastInnerSig.length <= 16 &&
      /^[0-9]+$/.test(rawLastInnerSig)
        ? rawLastInnerSig
        : null;

    const rawLastCheckSig = savedState.lastCheckSig;
    const lastCheckSig =
      typeof rawLastCheckSig === 'string' &&
      rawLastCheckSig.length <= 64 &&
      /^[0-9-]+\|[0-9]+$/.test(rawLastCheckSig)
        ? rawLastCheckSig
        : null;

    const solved = Boolean(savedState.solved);
    const failed = Boolean(savedState.failed);

    const restored = {
      v: 2,
      packId: config.id,
      packHash,
      innerAssign: cleanInnerAssign,
      outerAssign: cleanOuterAssign,
      innerShift,
      outerShift,
      innerUnlocked,
      outerEngagedShift,
      spins,
      solved,
      failed,
      lastInnerSig,
      lastCheckSig,
    };

    if (innerUnlocked) {
      if (cleanInnerAssign.some((v) => v !== 0)) {
        throw new Error('Snapshot innerUnlocked requires all key tokens placed');
      }
      const words = config.innerTokens.map((t) => decodeWord(t.cipher, innerShift));
      const rule = evaluateInnerRule(words, innerShift);
      if (!rule || rule.outerShift === 0 || rule.outerShift === innerShift) {
        throw new Error('Snapshot innerUnlocked does not decode a valid inner key rule');
      }
    }
    if (outerEngagedShift !== null) {
      if (!innerUnlocked) {
        throw new Error('Snapshot outerEngagedShift requires innerUnlocked');
      }
      if (outerEngagedShift === 0) {
        throw new Error('Snapshot outerEngagedShift cannot be 0');
      }
    }
    if (solved) {
      if (failed || outerEngagedShift !== outerShift || !evaluateBoard(config, restored).solved) {
        throw new Error('Snapshot solved flag does not match valid solution');
      }
    }
    if (failed && spins < config.maxSpins) {
      throw new Error('Snapshot failed flag requires spins >= maxSpins');
    }
    const validFinalCheck =
      innerUnlocked &&
      outerEngagedShift !== null &&
      outerEngagedShift === outerShift;
    if (spins >= config.maxSpins && !solved && !failed && !validFinalCheck) {
      throw new Error('Snapshot has exhausted spins without completion');
    }

    return restored;
  }

  return {
    v: 2,
    packId: config.id,
    packHash,
    innerAssign: new Array(config.innerTokens.length).fill(null),
    outerAssign: new Array(config.outerTokens.length).fill(null),
    innerShift: 0,
    outerShift: 0,
    innerUnlocked: false,
    outerEngagedShift: null,
    spins: 0,
    solved: false,
    failed: false,
    lastInnerSig: null,
    lastCheckSig: null,
  };
}

function mergeUndoState(current, prev) {
  if (!isPlainObject(prev)) return current;
  if (!isPlainObject(current) || current.packHash !== prev.packHash) return prev;
  const curSpins = Number.isInteger(current.spins) ? current.spins : 0;
  const prevSpins = Number.isInteger(prev.spins) ? prev.spins : 0;
  if (curSpins <= prevSpins && !current.innerUnlocked) return prev;

  const preserveInner = Boolean(current.innerUnlocked && !prev.innerUnlocked);
  return {
    ...prev,
    ...(preserveInner
      ? {
          innerAssign: current.innerAssign,
          innerShift: current.innerShift,
          innerUnlocked: true,
        }
      : {
          innerUnlocked: Boolean(current.innerUnlocked || prev.innerUnlocked),
        }),
    outerEngagedShift:
      curSpins > prevSpins ? (current.outerEngagedShift ?? prev.outerEngagedShift ?? null) : prev.outerEngagedShift,
    spins: Math.max(curSpins, prevSpins),
    failed: Boolean(current.failed || prev.failed),
    lastInnerSig: curSpins > prevSpins ? (current.lastInnerSig ?? prev.lastInnerSig ?? null) : prev.lastInnerSig,
    lastCheckSig: curSpins > prevSpins ? (current.lastCheckSig ?? prev.lastCheckSig ?? null) : prev.lastCheckSig,
  };
}

function applyAction(state, action) {
  if (!isPlainObject(state) || !isPlainObject(action)) {
    return { state, accepted: false, effects: ['invalid-action'], telemetryEvent: null };
  }
  const config = getCachedPack(state);
  if (state.solved || state.failed) {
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
    if (rawTarget === 'inner') {
      target = 'inner';
    } else if (rawTarget !== null && rawTarget !== undefined && rawTarget !== 'pool') {
      if (!Number.isInteger(rawTarget) || rawTarget < 0 || rawTarget >= config.sectorCount) {
        return { state, accepted: false, effects: ['invalid-tray'], telemetryEvent: null };
      }
      target = rawTarget;
    }

    if (meta.role === 'key') {
      if (state.innerUnlocked) {
        return {
          state,
          accepted: false,
          effects: ['inner-locked'],
          reason: 'The Inner Key Ring is already unlocked.',
          telemetryEvent: null,
        };
      }
      if (target !== 'inner' && target !== null) {
        return {
          state,
          accepted: false,
          effects: ['wrong-ring'],
          reason: 'Key badges belong on the Inner Key Ring.',
          telemetryEvent: null,
        };
      }
      const nextVal = target === 'inner' ? 0 : null;
      if (state.innerAssign[meta.index] === nextVal) {
        return { state, accepted: false, effects: ['noop-assign'], telemetryEvent: null };
      }
      const nextInner = [...state.innerAssign];
      nextInner[meta.index] = nextVal;
      return {
        state: { ...state, innerAssign: nextInner },
        accepted: true,
        undoable: true,
        effects: ['assign-tray'],
        telemetryEvent: {
          event: 'action',
          detail: {
            type: 'ASSIGN_TRAY',
            tokenId,
            kind: target === 'inner' ? 'inner' : 'pool',
          },
        },
      };
    }

    // Theme token -> Outer Sector Trays or Pool
    if (target === 'inner') {
      return {
        state,
        accepted: false,
        effects: ['wrong-ring'],
        reason: 'Theme word badges belong on the Outer Sector Trays.',
        telemetryEvent: null,
      };
    }

    const prevSector = state.outerAssign[meta.index];
    if (prevSector === target) {
      return { state, accepted: false, effects: ['noop-assign'], telemetryEvent: null };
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
          swapMeta.role === 'theme' &&
          swapMeta.index !== meta.index &&
          nextOuter[swapMeta.index] === target
        ) {
          nextOuter[swapMeta.index] = prevSector;
        } else {
          return {
            state,
            accepted: false,
            effects: ['tray-full'],
            reason: `That sector already holds ${cap} badges — swap onto a badge inside or return one to the pool.`,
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
          kind: target === null ? 'pool' : 'outer',
          ...(target !== null ? { trayIndex: target } : {}),
        },
      },
    };
  }

  if (action.type === 'SET_SHIFT') {
    const ring = action.ring === 'inner' ? 'inner' : action.ring === 'outer' ? 'outer' : '';
    if (!ring) {
      return { state, accepted: false, effects: ['invalid-ring'], telemetryEvent: null };
    }
    if (typeof action.shift !== 'number' || !Number.isInteger(action.shift)) {
      return { state, accepted: false, effects: ['invalid-shift'], telemetryEvent: null };
    }
    const normalized = normalizeShift(action.shift);

    if (ring === 'inner') {
      if (state.innerUnlocked) {
        return {
          state,
          accepted: false,
          effects: ['inner-locked'],
          reason: 'Inner Key Ring is already unlocked.',
          telemetryEvent: null,
        };
      }
      if (normalized === state.innerShift) {
        return { state, accepted: false, effects: ['noop-shift'], telemetryEvent: null };
      }
      return {
        state: { ...state, innerShift: normalized },
        accepted: true,
        undoable: true,
        effects: ['set-shift', 'set-inner-shift'],
        telemetryEvent: {
          event: 'action',
          detail: {
            type: 'SET_SHIFT',
            kind: 'inner',
            shift: normalized,
          },
        },
      };
    }

    if (!state.innerUnlocked) {
      return {
        state,
        accepted: false,
        effects: ['outer-locked'],
        reason: 'Unlock the Inner Key Ring first to reveal the outer ring rule.',
        telemetryEvent: null,
      };
    }
    if (normalized === state.outerShift) {
      return { state, accepted: false, effects: ['noop-shift'], telemetryEvent: null };
    }
    return {
      state: { ...state, outerShift: normalized },
      accepted: true,
      undoable: true,
      effects: ['set-shift', 'set-outer-shift'],
      telemetryEvent: {
        event: 'action',
        detail: {
          type: 'SET_SHIFT',
          kind: 'outer',
          shift: normalized,
        },
      },
    };
  }

  if (action.type === 'UNLOCK_INNER') {
    if (state.innerUnlocked) {
      return { state, accepted: false, effects: ['inner-already-unlocked'], telemetryEvent: null };
    }
    if (state.spins >= config.maxSpins) {
      return {
        state,
        accepted: false,
        effects: ['out-of-spins'],
        reason: 'Out of spins — Reset to try again.',
        telemetryEvent: null,
      };
    }
    if (state.innerAssign.some((v) => v !== 0)) {
      const need = state.innerAssign.filter((v) => v !== 0).length;
      return {
        state,
        accepted: false,
        effects: ['incomplete-inner'],
        reason: `Place ${need} more key badge${need === 1 ? '' : 's'} onto the Inner Key Ring first.`,
        telemetryEvent: null,
      };
    }
    if (state.innerShift === 0) {
      return {
        state,
        accepted: false,
        effects: ['zero-shift'],
        reason: 'Turn the Inner Wheel away from +0 before unlocking.',
        telemetryEvent: null,
      };
    }
    const sig = String(state.innerShift);
    if (state.lastInnerSig === sig) {
      return {
        state,
        accepted: false,
        effects: ['noop-inner'],
        reason: `Shift +${state.innerShift} was already tested — align a different letter on the wheel.`,
        telemetryEvent: null,
      };
    }

    const nextSpins = state.spins + 1;
    const decodedWords = config.innerTokens.map((t) => decodeWord(t.cipher, state.innerShift));
    const rule = evaluateInnerRule(decodedWords, state.innerShift);
    const unlocked = Boolean(rule && rule.outerShift !== 0 && rule.outerShift !== state.innerShift);
    const outOfSpins = nextSpins >= config.maxSpins;
    const failed = outOfSpins;

    const nextState = {
      ...state,
      spins: nextSpins,
      innerUnlocked: unlocked,
      failed,
      lastInnerSig: sig,
    };

    const effects = ['unlock-inner'];
    if (unlocked) effects.push('inner-ok');
    else effects.push('inner-miss');
    if (failed) effects.push('out-of-spins');

    return {
      state: nextState,
      accepted: true,
      undoable: false,
      effects,
      telemetryEvent: {
        event: 'action',
        detail: {
          type: 'UNLOCK_INNER',
          shift: state.innerShift,
          checks: nextSpins,
          solved: false,
        },
      },
    };
  }

  if (action.type === 'ENGAGE_OUTER') {
    if (!state.innerUnlocked) {
      return {
        state,
        accepted: false,
        effects: ['outer-locked'],
        reason: 'Unlock the Inner Key Ring first.',
        telemetryEvent: null,
      };
    }
    if (state.spins >= config.maxSpins) {
      return {
        state,
        accepted: false,
        effects: ['out-of-spins'],
        reason:
          state.outerEngagedShift !== null
            ? `Out of spins to re-decode — turn Outer Wheel back to +${state.outerEngagedShift} for your final Check Trays, or Reset.`
            : 'Out of spins — Reset to try again.',
        telemetryEvent: null,
      };
    }
    if (state.outerShift === 0) {
      return {
        state,
        accepted: false,
        effects: ['zero-shift'],
        reason: 'Turn the Outer Wheel to your deduced shift before decoding.',
        telemetryEvent: null,
      };
    }
    if (state.outerEngagedShift === state.outerShift) {
      return {
        state,
        accepted: false,
        effects: ['noop-outer'],
        telemetryEvent: null,
      };
    }

    const nextSpins = state.spins + 1;

    const nextState = {
      ...state,
      spins: nextSpins,
      outerEngagedShift: state.outerShift,
      failed: false,
    };

    return {
      state: nextState,
      accepted: true,
      undoable: false,
      effects: ['engage-outer'],
      telemetryEvent: {
        event: 'action',
        detail: {
          type: 'ENGAGE_OUTER',
          shift: state.outerShift,
          checks: nextSpins,
          solved: false,
        },
      },
    };
  }

  if (action.type === 'CHECK_TRAYS') {
    if (!state.innerUnlocked) {
      return {
        state,
        accepted: false,
        effects: ['outer-locked'],
        reason: 'Unlock the Inner Key Ring before checking outer trays.',
        telemetryEvent: null,
      };
    }
    if (state.outerEngagedShift === null || state.outerEngagedShift !== state.outerShift) {
      return {
        state,
        accepted: false,
        effects: ['outer-not-engaged'],
        reason: `Press Decode Outer (+${state.outerShift}) first so the outer badges decode at +${state.outerShift}.`,
        telemetryEvent: null,
      };
    }
    if (state.outerAssign.some((v) => v === null)) {
      const left = state.outerAssign.filter((v) => v === null).length;
      return {
        state,
        accepted: false,
        effects: ['incomplete-trays'],
        reason: `Sort ${left} more theme badge${left === 1 ? '' : 's'} into the Outer Sector Trays first.`,
        telemetryEvent: null,
      };
    }
    const finalCheckReady =
      state.spins === config.maxSpins &&
      state.innerUnlocked &&
      state.outerEngagedShift !== null &&
      state.outerEngagedShift === state.outerShift &&
      !state.failed &&
      !state.solved;
    if (state.spins > config.maxSpins || (state.spins === config.maxSpins && !finalCheckReady)) {
      return {
        state,
        accepted: false,
        effects: ['out-of-spins'],
        reason: 'Out of spins — Reset to try again.',
        telemetryEvent: null,
      };
    }

    const sig = buildCheckSignature(state.outerAssign, state.outerShift);
    if (state.lastCheckSig === sig) {
      return {
        state,
        accepted: false,
        effects: ['noop-check'],
        telemetryEvent: null,
      };
    }

    const nextSpins = finalCheckReady ? config.maxSpins : state.spins + 1;
    const evalRes = evaluateBoard(config, state);
    const solved = evalRes.solved;
    const failed = !solved && (finalCheckReady || nextSpins >= config.maxSpins);

    const nextState = {
      ...state,
      spins: nextSpins,
      solved,
      failed,
      lastCheckSig: sig,
    };

    return {
      state: nextState,
      accepted: true,
      undoable: false,
      effects: solved ? ['check', 'solved'] : failed ? ['check', 'mismatch', 'out-of-spins'] : ['check', 'mismatch'],
      telemetryEvent: {
        event: 'action',
        detail: {
          type: 'CHECK_TRAYS',
          checks: nextSpins,
          trayOkCount: evalRes.sectorOkCount,
          totalTrays: config.sectorCount,
          solved,
        },
      },
    };
  }

  return { state, accepted: false, effects: ['unknown-action'], telemetryEvent: null };
}

function buildStatusMessage(config, state, {
  innerPlacedCount,
  outerPlacedCount,
  innerRuleText,
  outerEngaged,
  hasCheckedCurrent,
  lastInnerFailed,
}) {
  if (state.solved) {
    return 'Two-ring chain locked! Inner key and all outer sectors match cleanly.';
  }
  if (state.failed) {
    if (state.innerUnlocked && state.outerEngagedShift === null) {
      return 'Out of spins to decode the Outer Ring — Reset to try again.';
    }
    return `Out of spins (${state.spins}/${config.maxSpins}). Reset to try the key chain again.`;
  }
  if (!state.innerUnlocked) {
    if (innerPlacedCount < config.innerTokens.length) {
      const need = config.innerTokens.length - innerPlacedCount;
      return `Beat 1: Place ${need} key badge${need === 1 ? '' : 's'} on the Inner Key Ring and align the A-Z wheel.`;
    }
    if (lastInnerFailed) {
      const words = config.innerTokens.map((t) => decodeWord(t.cipher, state.innerShift)).join(' ');
      return `Inner +${state.innerShift} reads "${words}" (not a key rule). Re-align the Inner Wheel.`;
    }
    if (state.innerShift === 0) {
      return 'Turn the Inner Wheel away from +0 until the inner letters spell a key rule.';
    }
    return `Inner Wheel aimed at +${state.innerShift} — press Unlock Inner Key when aligned.`;
  }
  if (!outerEngaged) {
    if (state.spins >= config.maxSpins && state.outerEngagedShift !== null) {
      return `Out of spins to re-decode — turn Outer Wheel back to +${state.outerEngagedShift} for your final Check Trays.`;
    }
    if (state.outerShift === 0) {
      return `Key unlocked (${innerRuleText})! Turn the Outer Wheel to the deduced shift.`;
    }
    return `Key (${innerRuleText}) active. Press Decode Outer (+${state.outerShift}) to test this outer shift.`;
  }
  if (hasCheckedCurrent) {
    return 'Not a full sector match yet — check false-friend words or verify your outer ring shift.';
  }
  if (outerPlacedCount < config.outerTokens.length) {
    const left = config.outerTokens.length - outerPlacedCount;
    if (state.spins >= config.maxSpins) {
      return `Final check! Outer +${state.outerShift} decoded — sort ${left} more word badge${left === 1 ? '' : 's'} into sector trays.`;
    }
    return `Outer +${state.outerShift} decoded! Sort ${left} more word badge${left === 1 ? '' : 's'} into sector trays.`;
  }
  if (state.spins >= config.maxSpins) {
    return 'All sector trays filled — press Check Trays for your final check.';
  }
  return 'All sector trays filled — press Check Trays to lock your answer.';
}

function getView(state) {
  const config = getCachedPack(state);
  const currentCheckSig = buildCheckSignature(state.outerAssign, state.outerShift);
  const hasCheckedCurrent = Boolean(state.lastCheckSig && state.lastCheckSig === currentCheckSig && !state.solved);
  const outerEngaged = Boolean(
    state.innerUnlocked &&
    state.outerEngagedShift !== null &&
    state.outerEngagedShift === state.outerShift,
  );

  let innerRuleText = null;
  if (state.innerUnlocked) {
    const words = config.innerTokens.map((t) => decodeWord(t.cipher, state.innerShift));
    const rule = evaluateInnerRule(words, state.innerShift);
    innerRuleText = rule ? rule.phrase : words.join(' ');
  }

  const lastInnerFailed = Boolean(
    !state.innerUnlocked &&
    state.lastInnerSig !== null &&
    state.lastInnerSig === String(state.innerShift),
  );

  const pool = [];
  const innerPlaced = [];
  const sectorBuckets = config.sectors.map(() => []);

  config.innerTokens.forEach((tok, idx) => {
    const placed = state.innerAssign[idx] === 0;
    if (!placed) {
      pool.push({
        id: tok.id,
        role: 'key',
        cipher: tok.cipher,
        text: tok.cipher,
      });
    } else {
      const showDecoded = state.innerUnlocked || lastInnerFailed;
      innerPlaced.push({
        id: tok.id,
        role: 'key',
        cipher: tok.cipher,
        text: showDecoded ? decodeWord(tok.cipher, state.innerShift) : tok.cipher,
      });
    }
  });

  config.outerTokens.forEach((tok, idx) => {
    const secIdx = state.outerAssign[idx];
    if (secIdx === null) {
      pool.push({
        id: tok.id,
        role: 'theme',
        cipher: tok.cipher,
        text: tok.cipher,
      });
    } else {
      const sec = config.sectors[secIdx];
      const effShift = (state.outerShift + sec.offset) % 26;
      sectorBuckets[secIdx].push({
        id: tok.id,
        role: 'theme',
        cipher: tok.cipher,
        text: outerEngaged ? decodeWord(tok.cipher, effShift) : tok.cipher,
      });
    }
  });

  const sectors = config.sectors.map((sec, idx) => {
    const effShift = (state.outerShift + sec.offset) % 26;
    return {
      id: sec.id,
      label: sec.label,
      accent: sec.accent,
      offset: sec.offset,
      effectiveShift: effShift,
      count: sectorBuckets[idx].length,
      capacity: sec.capacity,
      tokens: sectorBuckets[idx],
    };
  });

  const innerPlacedCount = innerPlaced.length;
  const outerPlacedCount = config.outerTokens.length - pool.filter((t) => t.role === 'theme').length;
  const assignedCount = innerPlacedCount + outerPlacedCount;

  let primaryAction = 'UNLOCK_INNER';
  let primaryLabel = 'Unlock Inner Key';
  if (state.innerUnlocked) {
    if (!outerEngaged) {
      primaryAction = 'ENGAGE_OUTER';
      primaryLabel = `Decode Outer (+${state.outerShift})`;
    } else {
      primaryAction = 'CHECK_TRAYS';
      primaryLabel = 'Check Trays';
    }
  }

  return {
    packId: config.id,
    label: config.label,
    date: config.date,
    par: config.par,
    maxSpins: config.maxSpins,
    spinsUsed: state.spins,
    spinsLeft: Math.max(0, config.maxSpins - state.spins),
    innerShift: state.innerShift,
    outerShift: state.outerShift,
    innerDialLabel: `Shift +${state.innerShift}`,
    outerDialLabel: `Shift +${state.outerShift}`,
    innerUnlocked: Boolean(state.innerUnlocked),
    outerEngaged,
    outerEngagedShift: state.outerEngagedShift,
    innerCrib: config.innerCrib,
    innerRuleText,
    lastInnerFailed,
    hasCheckedCurrent,
    primaryAction,
    primaryLabel,
    pool,
    innerRing: {
      capacity: config.innerTokens.length,
      count: innerPlacedCount,
      shift: state.innerShift,
      dialLabel: `Shift +${state.innerShift}`,
      unlocked: Boolean(state.innerUnlocked),
      tokens: innerPlaced,
    },
    outerRing: {
      shift: state.outerShift,
      dialLabel: `Shift +${state.outerShift}`,
      locked: !state.innerUnlocked,
      engaged: outerEngaged,
      engagedShift: state.outerEngagedShift,
    },
    sectors,
    assignedCount,
    totalTokens: config.tokens.length,
    statusMessage: buildStatusMessage(config, state, {
      innerPlacedCount,
      outerPlacedCount,
      innerRuleText,
      outerEngaged,
      hasCheckedCurrent,
      lastInnerFailed,
    }),
    solved: Boolean(state.solved),
    failed: Boolean(state.failed),
    complete: Boolean(state.solved || state.failed),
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
    maxSpins: view.maxSpins,
    spinsUsed: view.spinsUsed,
    spinsLeft: view.spinsLeft,
    innerShift: view.innerShift,
    outerShift: view.outerShift,
    innerUnlocked: Boolean(view.innerUnlocked),
    outerEngaged: Boolean(view.outerEngaged),
    assignedCount: view.assignedCount,
    totalTokens: view.totalTokens,
    innerTokenIds: Array.isArray(view.innerRing?.tokens)
      ? view.innerRing.tokens.map((t) => t.id).sort()
      : [],
    sectorCounts: Array.isArray(view.sectors)
      ? view.sectors.map((s) => s.count)
      : [],
    tokenTrays,
    solved: Boolean(view.solved),
    failed: Boolean(view.failed),
    complete: Boolean(view.complete),
  };
}

function getResult(state) {
  const config = getCachedPack(state);
  const solved = Boolean(state.solved);
  const complete = Boolean(state.solved || state.failed);
  const score = state.spins;
  const badge = solved ? (score <= config.par ? '⭐' : '🟡') : '⬜';

  return {
    complete,
    solved,
    score,
    par: config.par,
    metricLabel: 'spins',
    shareStrip: `🔐 Cipher Trays · ${config.label} · spins ${score}/${config.par} ${badge}`,
    takeaway: solved
      ? config.takeaway
      : complete
        ? 'Out of spins before locking the two-ring key chain. Reset to try again.'
        : '',
    apConnection: solved ? config.apConnection : '',
  };
}

function getProgress(state) {
  const config = getCachedPack(state);
  const innerCount = state.innerAssign.filter((v) => v === 0).length;
  const outerCount = state.outerAssign.filter((v) => v !== null).length;
  const assignedCount = innerCount + outerCount;
  return {
    value: state.solved ? config.tokens.length : assignedCount,
    max: config.tokens.length,
    checks: state.spins,
    rings: state.innerUnlocked ? (state.outerEngagedShift === state.outerShift ? 2 : 1) : 0,
    solved: Boolean(state.solved),
  };
}

/**
 * Strictly solution-blind live hint.
 * Inspects only observable placement counts, lock phase, and zero-shift checks.
 * Returns phase-appropriate hints for hintIndex 0..2 without contradicting the current phase.
 */
function getHint(state, hintIndex = 0) {
  if (!Number.isInteger(hintIndex) || hintIndex < 0) return null;
  const config = getCachedPack(state);
  if (state.solved || state.failed) return null;

  const phaseHints = [];

  if (!state.innerUnlocked) {
    const innerPlaced = state.innerAssign.filter((v) => v === 0).length;
    if (innerPlaced < config.innerTokens.length) {
      const need = config.innerTokens.length - innerPlaced;
      phaseHints.push({
        text: `Drag or tap ${need} more Key badge${need === 1 ? '' : 's'} onto the Inner Key Ring first.`,
        target: { targetIds: ['ct-inner-zone'], badge: 'HINT · KEY' },
      });
    } else if (state.innerShift === 0) {
      phaseHints.push({
        text: 'Turn the Inner Wheel away from +0 using +, -, or clicking a letter on the A-Z wheel until a key rule aligns.',
        target: { targetIds: ['ct-inner-wheel-controls'], badge: 'HINT · SPIN' },
      });
    } else {
      phaseHints.push({
        text: 'Check how the key badge letters line up on the A-Z wheel, then press Unlock Inner Key.',
        target: { targetIds: ['ct-check-btn'], badge: 'HINT · UNLOCK' },
      });
    }
    phaseHints.push(
      {
        text: 'Find ciphertext letters on the static outer A-Z ring and read decoded plaintext letters on the rotating Inner Ring.',
        target: { targetIds: ['ct-inner-wheel-controls'], badge: 'HINT · WHEEL' },
      },
      {
        text: 'Line up repeated letters or vowel patterns on the A-Z wheel before spending a spin to unlock the Inner Key.',
        target: { targetIds: ['ct-inner-wheel-controls'], badge: 'HINT · TIP' },
      },
    );
  } else if (state.outerEngagedShift === null || state.outerEngagedShift !== state.outerShift) {
    if (state.outerShift === 0) {
      phaseHints.push({
        text: `Apply your unlocked key rule to the Inner Shift (+${state.innerShift}) and turn the Outer Wheel to that target shift.`,
        target: { targetIds: ['ct-outer-wheel-controls'], badge: 'HINT · OUTER' },
      });
    } else {
      phaseHints.push({
        text: `Press Decode Outer (+${state.outerShift}) to decode the theme sectors at your chosen shift.`,
        target: { targetIds: ['ct-check-btn'], badge: 'HINT · DECODE' },
      });
    }
    phaseHints.push(
      {
        text: `Apply your unlocked key rule directly to your Inner Shift (+${state.innerShift}) to find the Outer Ring shift without guessing.`,
        target: { targetIds: ['ct-outer-wheel-controls'], badge: 'HINT · RULE' },
      },
      {
        text: 'Each sector Ring +N offset adds to your Outer Dial shift when decoding badges placed in that tray.',
        target: { targetIds: ['ct-outer-wheel-controls'], badge: 'HINT · OFFSET' },
      },
    );
  } else {
    const counts = new Array(config.sectorCount).fill(0);
    for (const s of state.outerAssign) {
      if (s !== null) counts[s] += 1;
    }
    const underfilledIdx = counts.findIndex((c, idx) => c < config.sectors[idx].capacity);
    if (underfilledIdx !== -1) {
      const sec = config.sectors[underfilledIdx];
      const need = sec.capacity - counts[underfilledIdx];
      phaseHints.push({
        text: `${sec.label} still needs ${need} more theme badge${need === 1 ? '' : 's'} — drag or tap a badge to place it.`,
        target: { targetIds: [`ct-sector-${sec.id}`], badge: 'HINT · FILL' },
      });
    } else {
      phaseHints.push({
        text: 'All sector trays are filled — review every decoded word in each tray, then press Check Trays.',
        target: { targetIds: ['ct-check-btn'], badge: 'HINT · CHECK' },
      });
    }
    phaseHints.push(
      {
        text: 'False-friend badges can spell a real word in a neighbor sector; check sector capacities and every word in each sector together.',
        target: { targetIds: ['ct-check-btn'], badge: 'HINT · TIP' },
      },
      {
        text: `Each sector decodes at Outer Dial (+${state.outerShift}) plus its Ring +N offset — swap misplaced badges before checking.`,
        target: { targetIds: ['ct-check-btn'], badge: 'HINT · OFFSET' },
      },
    );
  }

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


