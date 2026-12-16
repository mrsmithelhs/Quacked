import {
  assertValidDailyId,
  assertValidDifficulty,
  DAILY_ID_PATTERN,
} from '../../core/engine-contract.mjs';

const ALLOWED_SHAPES = Object.freeze([
  'circle',
  'diamond',
  'triangle',
  'hexagon',
  'pentagon',
]);

const SHAPE_SET = new Set(ALLOWED_SHAPES);
const BEAM_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
const PACK_CACHE = new Map();

const BEAM_DISPLAY_NAMES = Object.freeze({
  root: 'top bar',
  subA: 'left sub-bar',
  subB: 'right sub-bar',
  midL: 'upper-left bar',
  midR: 'upper-right bar',
  lowL: 'lower-left bar',
  lowR: 'lower-right bar',
});

function friendlyBeamName(beamId) {
  if (typeof beamId !== 'string' || !beamId.trim()) return 'bar';
  const key = beamId.trim();
  if (Object.hasOwn(BEAM_DISPLAY_NAMES, key)) {
    return BEAM_DISPLAY_NAMES[key];
  }
  const clean = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (!clean) return 'bar';
  return clean.endsWith('bar') || clean.endsWith('beam') ? clean : `${clean} bar`;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function computePackHash(pack) {
  const canonical = JSON.stringify({
    id: pack.id,
    par: pack.par,
    beams: pack.beams,
    openHooks: pack.openHooks,
    tray: pack.tray,
  });
  let hash = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i += 1) {
    hash ^= canonical.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `sbm-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function normalizeTextPair(rawPrimary, rawFallback) {
  if (typeof rawPrimary === 'string' && rawPrimary.trim()) return rawPrimary.trim();
  if (typeof rawFallback === 'string' && rawFallback.trim()) return rawFallback.trim();
  return '';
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

  if (pack.par !== 1) {
    errors.push('pack.par must be 1 (balance check)');
  }

  if (!Array.isArray(pack.beams) || pack.beams.length === 0) {
    errors.push('pack.beams must be a non-empty array');
  }

  if (!Array.isArray(pack.openHooks) || pack.openHooks.length === 0) {
    errors.push('pack.openHooks must be a non-empty array');
  }

  if (!Array.isArray(pack.tray) || pack.tray.length === 0) {
    errors.push('pack.tray must be a non-empty array');
  }

  if (errors.length > 0) {
    return { errors, index: null };
  }

  // 1. Validate tray tokens (distinct IDs, distinct positive integer weights, allowed shapes)
  const tray = [];
  const trayById = new Map();
  const trayIndexById = new Map();
  const seenWeights = new Set();

  for (let i = 0; i < pack.tray.length; i += 1) {
    const raw = pack.tray[i];
    if (!isPlainObject(raw)) {
      errors.push(`tray[${i}] must be a plain object`);
      continue;
    }
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    if (!id || !DAILY_ID_PATTERN.test(id)) {
      errors.push(`tray[${i}].id must match ${DAILY_ID_PATTERN.toString()}`);
      continue;
    }
    if (trayById.has(id)) {
      errors.push(`Duplicate tray token id "${id}"`);
      continue;
    }
    if (!Number.isInteger(raw.weight) || raw.weight <= 0) {
      errors.push(`tray[${i}].weight for "${id}" must be a positive integer`);
      continue;
    }
    if (seenWeights.has(raw.weight)) {
      errors.push(`Duplicate tray weight ${raw.weight}; tray weights must be strictly distinct`);
      continue;
    }
    const shape = typeof raw.shape === 'string' ? raw.shape.trim() : '';
    if (!SHAPE_SET.has(shape)) {
      errors.push(`tray[${i}].shape "${String(raw.shape)}" is unsupported`);
      continue;
    }
    seenWeights.add(raw.weight);
    const token = Object.freeze({ id, weight: raw.weight, shape });
    trayIndexById.set(id, tray.length);
    tray.push(token);
    trayById.set(id, token);
  }

  // 2. Validate openHooks list
  const openHooks = [];
  const openHookSet = new Set();
  for (let i = 0; i < pack.openHooks.length; i += 1) {
    const raw = pack.openHooks[i];
    const hookId = typeof raw === 'string' ? raw.trim() : '';
    if (!hookId || !BEAM_ID_PATTERN.test(hookId)) {
      errors.push(`openHooks[${i}] must be a valid identifier`);
      continue;
    }
    if (openHookSet.has(hookId)) {
      errors.push(`Duplicate openHook "${hookId}"`);
      continue;
    }
    openHookSet.add(hookId);
    openHooks.push(hookId);
  }

  // 3. Validate beams & slots
  const rawBeamsById = new Map();
  for (let i = 0; i < pack.beams.length; i += 1) {
    const raw = pack.beams[i];
    if (!isPlainObject(raw)) {
      errors.push(`beams[${i}] must be a plain object`);
      continue;
    }
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    if (!id || !BEAM_ID_PATTERN.test(id)) {
      errors.push(`beams[${i}].id must be a valid identifier`);
      continue;
    }
    if (rawBeamsById.has(id)) {
      errors.push(`Duplicate beam id "${id}"`);
      continue;
    }
    if (!Array.isArray(raw.slots) || raw.slots.length < 2) {
      errors.push(`Beam "${id}" must have at least 2 slots`);
      continue;
    }
    rawBeamsById.set(id, raw);
  }

  if (!rawBeamsById.has('root')) {
    errors.push('pack.beams must include a beam with id "root"');
  }

  const slotHooksSeen = new Set();
  const childParents = new Map();
  const beamMap = new Map();

  for (const [beamId, raw] of rawBeamsById) {
    const slots = [];
    const seenArms = new Set();
    let hasNegArm = false;
    let hasPosArm = false;

    for (let sIdx = 0; sIdx < raw.slots.length; sIdx += 1) {
      const slot = raw.slots[sIdx];
      if (!isPlainObject(slot)) {
        errors.push(`Beam "${beamId}" slot ${sIdx} must be an object`);
        continue;
      }
      const arm = slot.arm;
      if (!Number.isInteger(arm) || arm === 0) {
        errors.push(`Beam "${beamId}" slot ${sIdx} arm must be a non-zero integer`);
        continue;
      }
      if (seenArms.has(arm)) {
        errors.push(`Beam "${beamId}" has duplicate arm position ${arm}`);
        continue;
      }
      seenArms.add(arm);
      if (arm < 0) hasNegArm = true;
      if (arm > 0) hasPosArm = true;

      const hasHook = slot.hookId !== undefined;
      const hasSubBeam = slot.beamId !== undefined;
      const hasFixed = slot.fixedWeight !== undefined;
      const kindCount = (hasHook ? 1 : 0) + (hasSubBeam ? 1 : 0) + (hasFixed ? 1 : 0);
      if (kindCount !== 1) {
        errors.push(`Beam "${beamId}" slot ${sIdx} must define exactly one of hookId, beamId, or fixedWeight`);
        continue;
      }

      if (hasHook) {
        const hookId = typeof slot.hookId === 'string' ? slot.hookId.trim() : '';
        if (!hookId || !BEAM_ID_PATTERN.test(hookId)) {
          errors.push(`Beam "${beamId}" slot ${sIdx} hookId is invalid`);
          continue;
        }
        if (slotHooksSeen.has(hookId)) {
          errors.push(`Duplicate hookId "${hookId}" across mobile`);
          continue;
        }
        slotHooksSeen.add(hookId);
        slots.push(Object.freeze({ arm, hookId }));
      } else if (hasSubBeam) {
        const childId = typeof slot.beamId === 'string' ? slot.beamId.trim() : '';
        if (!childId || !rawBeamsById.has(childId)) {
          errors.push(`Beam "${beamId}" slot ${sIdx} references unknown beamId "${String(slot.beamId)}"`);
          continue;
        }
        if (childId === 'root') {
          errors.push(`Beam "${beamId}" cannot attach "root" as a child sub-beam`);
          continue;
        }
        if (childParents.has(childId)) {
          errors.push(`Beam "${childId}" has multiple parent slots (must form a tree)`);
          continue;
        }
        childParents.set(childId, { parentId: beamId, parentArm: arm });
        slots.push(Object.freeze({ arm, beamId: childId }));
      } else {
        if (!Number.isInteger(slot.fixedWeight) || slot.fixedWeight <= 0) {
          errors.push(`Beam "${beamId}" slot ${sIdx} fixedWeight must be a positive integer`);
          continue;
        }
        slots.push(Object.freeze({ arm, fixedWeight: slot.fixedWeight }));
      }
    }

    if (!hasNegArm || !hasPosArm) {
      errors.push(`Beam "${beamId}" must have slots on both left (arm < 0) and right (arm > 0) sides`);
    }

    beamMap.set(beamId, {
      id: beamId,
      slots: Object.freeze(slots),
    });
  }

  // Verify openHooks matches slotHooksSeen exactly
  for (const hookId of openHooks) {
    if (!slotHooksSeen.has(hookId)) {
      errors.push(`openHooks lists "${hookId}" which is not attached to any beam slot`);
    }
  }
  for (const hookId of slotHooksSeen) {
    if (!openHookSet.has(hookId)) {
      errors.push(`Beam slot hookId "${hookId}" is missing from pack.openHooks`);
    }
  }

  // Spare count budget: 0 <= spares <= 2 (tray must cover all openHooks with <= 2 spares)
  const spares = tray.length - openHooks.length;
  if (tray.length < openHooks.length) {
    errors.push(`Tray has ${tray.length} weights for ${openHooks.length} open hooks`);
  } else if (spares > 2) {
    errors.push(`Tray has ${spares} spare weights; maximum allowed is 2`);
  }

  // Verify rooted acyclic tree reaching every beam
  const topDownOrder = [];
  const postOrder = [];
  const beamMeta = new Map();

  if (beamMap.has('root') && errors.length === 0) {
    const visiting = new Set();
    const visited = new Set();
    let hasCycle = false;

    const visit = (beamId, depth, parentId, parentArm) => {
      if (visiting.has(beamId)) {
        hasCycle = true;
        return null;
      }
      if (visited.has(beamId)) {
        hasCycle = true;
        return null;
      }
      visiting.add(beamId);
      topDownOrder.push(beamId);

      const beam = beamMap.get(beamId);
      const directHookIds = [];
      const subtreeHookIds = [];

      for (const slot of beam.slots) {
        if (slot.hookId) {
          directHookIds.push(slot.hookId);
          subtreeHookIds.push(slot.hookId);
        } else if (slot.beamId) {
          const childMeta = visit(slot.beamId, depth + 1, beamId, slot.arm);
          if (childMeta) {
            subtreeHookIds.push(...childMeta.subtreeHookIds);
          }
        }
      }

      visiting.delete(beamId);
      visited.add(beamId);
      postOrder.push(beamId);

      const meta = Object.freeze({
        id: beamId,
        parentId,
        parentArm,
        depth,
        slots: beam.slots,
        directHookIds: Object.freeze(directHookIds),
        subtreeHookIds: Object.freeze(subtreeHookIds),
      });
      beamMeta.set(beamId, meta);
      return meta;
    };

    visit('root', 0, null, null);
    if (hasCycle) {
      errors.push('Beam hierarchy contains a cycle');
    }
    for (const beamId of beamMap.keys()) {
      if (!visited.has(beamId)) {
        errors.push(`Beam "${beamId}" is disconnected from "root"`);
      }
    }
  }

  if (errors.length > 0) {
    return { errors, index: null };
  }

  const beamsTopDown = Object.freeze(topDownOrder.map((id) => beamMeta.get(id)));
  const beamsPostOrder = Object.freeze(postOrder.map((id) => beamMeta.get(id)));
  const conceptSummary = normalizeTextPair(pack.conceptSummary, pack.takeaway);
  const realWorldTieIn = normalizeTextPair(pack.realWorldTieIn, pack.apConnection);
  const takeaway = normalizeTextPair(pack.takeaway, pack.conceptSummary);
  const apConnection = normalizeTextPair(pack.apConnection, pack.realWorldTieIn);

  return {
    errors,
    index: Object.freeze({
      id: pack.id,
      label: typeof pack.label === 'string' && pack.label.trim() ? pack.label.trim() : pack.id,
      difficulty: pack.difficulty,
      par: 1,
      openHooks: Object.freeze(openHooks.slice()),
      hookSet: openHookSet,
      tray: Object.freeze(tray),
      trayById,
      trayIndexById,
      beams: beamsTopDown,
      beamsPostOrder,
      beamById: beamMeta,
      spares,
      conceptSummary,
      realWorldTieIn,
      takeaway,
      apConnection,
      packHash: computePackHash(pack),
    }),
  };
}

function normalizePack(pack) {
  const { errors, index } = validateAndIndexPack(pack);
  if (errors.length > 0 || !index) {
    throw new TypeError(`Invalid pack "${pack?.id}": ${errors.join('; ')}`);
  }
  return index;
}

function cachePackConfig(pack) {
  const hash = isPlainObject(pack) ? computePackHash(pack) : null;
  if (hash && PACK_CACHE.has(hash)) {
    return PACK_CACHE.get(hash);
  }
  const index = normalizePack(pack);
  PACK_CACHE.set(index.packHash, index);
  return index;
}

function resolvePackConfig(state, packContext = null) {
  if (packContext) return cachePackConfig(packContext);
  if (state?.packHash && PACK_CACHE.has(state.packHash)) {
    return PACK_CACHE.get(state.packHash);
  }
  return null;
}

function copyPlaced(index, rawPlaced) {
  const clean = {};
  if (!isPlainObject(rawPlaced)) return clean;
  for (const hookId of index.openHooks) {
    const tokenId = rawPlaced[hookId];
    if (typeof tokenId === 'string' && index.trayById.has(tokenId)) {
      clean[hookId] = tokenId;
    }
  }
  return clean;
}

function computeTiltDeg(torque) {
  if (torque === 0) return 0;
  const raw = Math.round(Math.atan(torque / 14) * (15 / (Math.PI / 2)) * 10) / 10;
  const clamped = Math.max(-15, Math.min(15, raw));
  return clamped === 0 ? 0 : clamped;
}

function evaluateBeams(index, placed) {
  const evalById = new Map();

  for (const beam of index.beamsPostOrder) {
    let totalWeight = 0;
    let torque = 0;
    let allFilled = true;
    const slots = [];

    for (const slot of beam.slots) {
      if (slot.hookId) {
        const tokenId = placed[slot.hookId] ?? null;
        const token = tokenId ? index.trayById.get(tokenId) : null;
        const weight = token ? token.weight : 0;
        if (!token) allFilled = false;
        totalWeight += weight;
        torque += slot.arm * weight;
        if (token) {
          slots.push({
            arm: slot.arm,
            hookId: slot.hookId,
            weight,
            tokenId: token.id,
            shape: token.shape,
          });
        } else {
          slots.push({
            arm: slot.arm,
            hookId: slot.hookId,
            weight: 0,
          });
        }
      } else if (slot.beamId) {
        const child = evalById.get(slot.beamId);
        const weight = child.totalWeight;
        if (!child.allFilled) allFilled = false;
        totalWeight += weight;
        torque += slot.arm * weight;
        slots.push({
          arm: slot.arm,
          beamId: slot.beamId,
          weight,
        });
      } else {
        const weight = slot.fixedWeight;
        totalWeight += weight;
        torque += slot.arm * weight;
        slots.push({
          arm: slot.arm,
          fixedWeight: slot.fixedWeight,
          weight,
        });
      }
    }

    const cleanTorque = torque === 0 ? 0 : torque;
    const tiltDeg = computeTiltDeg(cleanTorque);
    const balanced = allFilled && cleanTorque === 0;

    evalById.set(beam.id, {
      id: beam.id,
      parentId: beam.parentId,
      parentArm: beam.parentArm,
      depth: beam.depth,
      slots,
      totalWeight,
      torque: cleanTorque,
      tiltDeg,
      balanced,
      allFilled,
    });
  }

  const beams = index.beams.map((b) => evalById.get(b.id));
  const balancedBeamCount = beams.reduce((acc, b) => acc + (b.balanced ? 1 : 0), 0);
  const allHooksFilled = index.openHooks.every((h) => Boolean(placed[h]));
  return {
    beams,
    evalById,
    balancedBeamCount,
    totalBeams: beams.length,
    allHooksFilled,
  };
}

/**
 * Exhaustive bottom-up permutation search using exact integer torque pruning.
 * Finds all unique solutions up to `limit` across all injective assignments
 * from `openHooks` into `tray`.
 */
function findSolutions(index, { rootBeamId = 'root', limit = 64 } = {}) {
  const rootMeta = index.beamById.get(rootBeamId);
  if (!rootMeta) return [];

  // Build post-order restricted to rootBeamId's subtree
  const subtreeBeams = [];
  const collect = (beamId) => {
    const meta = index.beamById.get(beamId);
    for (const slot of meta.slots) {
      if (slot.beamId) collect(slot.beamId);
    }
    subtreeBeams.push(meta);
  };
  collect(rootBeamId);

  const tray = index.tray;
  const usedIdx = new Array(tray.length).fill(false);
  const assignedToken = new Map();
  const beamWeight = new Map();
  const solutions = [];

  function assignBeam(beamIdx) {
    if (solutions.length >= limit) return;
    if (beamIdx === subtreeBeams.length) {
      const out = {};
      for (const [hookId, token] of assignedToken) {
        out[hookId] = token.id;
      }
      solutions.push(out);
      return;
    }

    const beam = subtreeBeams[beamIdx];
    const hooks = beam.directHookIds;

    function assignHook(hIdx) {
      if (solutions.length >= limit) return;
      if (hIdx === hooks.length) {
        let torque = 0;
        let totalWeight = 0;
        for (const slot of beam.slots) {
          let w;
          if (slot.hookId) {
            w = assignedToken.get(slot.hookId).weight;
          } else if (slot.beamId) {
            w = beamWeight.get(slot.beamId);
          } else {
            w = slot.fixedWeight;
          }
          totalWeight += w;
          torque += slot.arm * w;
        }
        if (torque !== 0) return;
        beamWeight.set(beam.id, totalWeight);
        assignBeam(beamIdx + 1);
        beamWeight.delete(beam.id);
        return;
      }

      const hookId = hooks[hIdx];
      for (let tIdx = 0; tIdx < tray.length; tIdx += 1) {
        if (usedIdx[tIdx]) continue;
        usedIdx[tIdx] = true;
        assignedToken.set(hookId, tray[tIdx]);
        assignHook(hIdx + 1);
        assignedToken.delete(hookId);
        usedIdx[tIdx] = false;
        if (solutions.length >= limit) return;
      }
    }

    assignHook(0);
  }

  assignBeam(0);
  return solutions;
}

function buildCheckedKey(index, placed) {
  return index.openHooks
    .map((hookId) => {
      const tokId = placed?.[hookId];
      const idx = tokId ? index.trayIndexById.get(tokId) : undefined;
      return idx === undefined ? '-' : String(idx);
    })
    .join(',');
}

function sanitizeSavedState(pack, savedState) {
  const index = cachePackConfig(pack);
  if (savedState === null || savedState === undefined) {
    return {
      v: 1,
      packId: index.id,
      packHash: index.packHash,
      placed: {},
      checks: 0,
      solved: false,
      lastCheck: null,
      lastCheckedKey: null,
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
  if (savedState.placed !== undefined && !isPlainObject(savedState.placed)) {
    throw new TypeError('savedState.placed must be a plain object');
  }

  const placed = {};
  const seenTokens = new Set();
  if (savedState.placed) {
    for (const hookId of index.openHooks) {
      const tokenId = savedState.placed[hookId];
      if (typeof tokenId === 'string' && index.trayById.has(tokenId) && !seenTokens.has(tokenId)) {
        placed[hookId] = tokenId;
        seenTokens.add(tokenId);
      }
    }
  }

  const checks = Number.isInteger(savedState.checks) && savedState.checks >= 0 ? savedState.checks : 0;

  let lastCheck = null;
  if (isPlainObject(savedState.lastCheck) && typeof savedState.lastCheck.balanced === 'boolean') {
    const imbalancedIds = Array.isArray(savedState.lastCheck.imbalancedIds)
      ? savedState.lastCheck.imbalancedIds.filter((id) => typeof id === 'string' && index.beamById.has(id))
      : [];
    lastCheck = {
      balanced: savedState.lastCheck.balanced,
      imbalancedIds,
    };
  }

  const rawLastCheckedKey = savedState.lastCheckedKey;
  const lastCheckedKey =
    checks > 0 &&
    typeof rawLastCheckedKey === 'string' &&
    rawLastCheckedKey.length <= 64 &&
    /^[0-9]+(,[0-9]+)*$/.test(rawLastCheckedKey)
      ? rawLastCheckedKey
      : null;

  let solved = false;
  if (savedState.solved === true && checks >= 1) {
    const evalRes = evaluateBeams(index, placed);
    if (evalRes.allHooksFilled && evalRes.beams.every((b) => b.torque === 0)) {
      solved = true;
    }
  }

  return {
    v: 1,
    packId: index.id,
    packHash: index.packHash,
    placed,
    checks,
    solved,
    lastCheck,
    lastCheckedKey,
  };
}

function formatStatusMessage(index, state, evalRes) {
  if (state.solved) {
    return 'Mobile balanced! Every tier sits dead level at once.';
  }
  const filledCount = Object.keys(state.placed).length;
  const totalHooks = index.openHooks.length;

  if (state.lastCheck && !state.lastCheck.balanced) {
    const badIds = state.lastCheck.imbalancedIds;
    const badId = badIds[badIds.length - 1];
    const badBeam = evalRes.evalById.get(badId) ?? evalRes.beams.find((b) => b.torque !== 0);
    if (badBeam && badBeam.torque !== 0) {
      const side = badBeam.torque < 0 ? 'left' : 'right';
      const amt = Math.abs(badBeam.torque);
      const badCount = badIds.length || 1;
      const barWord = badCount === 1 ? 'bar' : 'bars';
      return `Check ${state.checks}: ${badCount} ${barWord} still tilted (${friendlyBeamName(badBeam.id)} tilts ${side}, ${amt} ${amt === 1 ? 'unit' : 'units'} heavy). Adjust weights and check again.`;
    }
  }

  if (evalRes.allHooksFilled) {
    if (state.lastCheckedKey && state.lastCheckedKey === buildCheckedKey(index, state.placed)) {
      return 'These exact weights were already checked. Adjust a weight before checking again.';
    }
    return 'All hooks filled. Press Check Balance to test the mobile.';
  }
  if (filledCount === 0) {
    return 'Select a weight from the tray, then tap an empty hook on the mobile.';
  }
  return `${filledCount} of ${totalHooks} hooks filled. Hang the remaining weights, then press Check Balance.`;
}

function describeBeamArms(beam) {
  const left = beam.slots.filter((s) => s.arm < 0).map((s) => Math.abs(s.arm));
  const right = beam.slots.filter((s) => s.arm > 0).map((s) => Math.abs(s.arm));
  return `${left.join(', ')} on left vs ${right.join(', ')} on right`;
}

function buildHintCandidates(index, state, evalRes) {
  const candidates = [];
  // Inspect beams bottom-up (deepest depth first) strictly from visible placed state
  const bottomUp = evalRes.beams.slice().sort((a, b) => b.depth - a.depth);

  for (const beam of bottomUp) {
    const meta = index.beamById.get(beam.id);
    const hookIds = meta.directHookIds.map((h) => `sbm-hook-${h}`);
    const targetIds = [`sbm-beam-${beam.id}`, ...hookIds];
    const beamName = friendlyBeamName(beam.id);

    if (beam.allFilled && beam.torque !== 0) {
      const heavySide = beam.torque < 0 ? 'left' : 'right';
      const lightSide = beam.torque < 0 ? 'right' : 'left';
      candidates.push({
        text: `The ${beamName} is leaning ${heavySide} (arms ${describeBeamArms(beam)}). Swap in a lighter load on the ${heavySide} or move more leverage to the ${lightSide}.`,
        targetIds,
      });
    } else if (!beam.allFilled) {
      const fixedSlot = beam.slots.find((s) => s.fixedWeight !== undefined);
      if (fixedSlot) {
        const fixedSide = fixedSlot.arm < 0 ? 'left' : 'right';
        candidates.push({
          text: `The ${beamName} has a fixed ${fixedSlot.fixedWeight} anchored on the ${fixedSide} at distance ${Math.abs(fixedSlot.arm)} (arms ${describeBeamArms(beam)}). Match that pull from the opposite side.`,
          targetIds,
        });
      } else if (beam.slots.some((s) => s.beamId)) {
        candidates.push({
          text: `Look at the ${beamName} (arms ${describeBeamArms(beam)}): every hanging sub-beam pulls with the sum of all weights beneath it.`,
          targetIds,
        });
      } else {
        candidates.push({
          text: `Start from the ${beamName} (arms ${describeBeamArms(beam)}): a smaller weight placed farther out balances a heavier weight closer to the center.`,
          targetIds,
        });
      }
    }
  }

  if (candidates.length === 0 && evalRes.allHooksFilled) {
    candidates.push({
      text: 'Every hook is filled and every visible beam sits level. Press Check Balance to lock in your answer!',
      targetIds: ['sbm-check-btn'],
    });
  }

  if (candidates.length > 0 && index.beams.length > 1) {
    candidates.push({
      text: 'Each lower sub-beam pulls down on its parent arm with its combined weight, so changing a lower pair changes the upper tier too.',
      targetIds: ['sbm-beam-root'],
    });
  }

  return candidates;
}

export const engine = {
  init(pack, savedState = null) {
    return sanitizeSavedState(pack, savedState);
  },

  mergeUndoState(current, prev) {
    if (!isPlainObject(prev)) return current;
    if (!isPlainObject(current) || current.packHash !== prev.packHash) return prev;
    const maxChecks = Math.max(
      Number.isInteger(current.checks) ? current.checks : 0,
      Number.isInteger(prev.checks) ? prev.checks : 0,
    );
    return {
      ...prev,
      checks: maxChecks,
      solved: false,
      lastCheck: null,
      lastCheckedKey: current.lastCheckedKey ?? prev.lastCheckedKey ?? null,
    };
  },

  applyAction(state, action, packContext = null) {
    if (!isPlainObject(state) || !isPlainObject(action)) {
      return { state, accepted: false, reason: 'invalid-action', effects: ['invalid-action'], telemetryEvent: null };
    }
    const index = resolvePackConfig(state, packContext);
    if (!index) {
      throw new Error(`Pack "${state.packId}" not found for applyAction`);
    }

    if (action.type === 'RESET') {
      return {
        state: {
          v: 1,
          packId: index.id,
          packHash: index.packHash,
          placed: {},
          checks: state.checks,
          solved: false,
          lastCheck: null,
          lastCheckedKey: null,
        },
        accepted: true,
        undoable: false,
        effects: ['reset'],
        telemetryEvent: null,
      };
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

    if (action.type === 'PLACE_WEIGHT') {
      const tokenId = typeof action.tokenId === 'string' ? action.tokenId.trim() : '';
      const hookId = typeof action.hookId === 'string' ? action.hookId.trim() : '';
      if (!index.trayById.has(tokenId)) {
        return { state, accepted: false, reason: 'invalid-token', effects: ['invalid-token'], telemetryEvent: null };
      }
      if (!index.hookSet.has(hookId)) {
        return { state, accepted: false, reason: 'invalid-hook', effects: ['invalid-hook'], telemetryEvent: null };
      }
      if (state.placed[hookId] === tokenId) {
        return { state, accepted: false, reason: 'already-placed', effects: ['no-op'], telemetryEvent: null };
      }

      const rawNext = { ...state.placed };
      for (const [h, t] of Object.entries(rawNext)) {
        if (t === tokenId) delete rawNext[h];
      }
      rawNext[hookId] = tokenId;
      const nextPlaced = copyPlaced(index, rawNext);

      return {
        state: {
          ...state,
          placed: nextPlaced,
          lastCheck: null,
        },
        accepted: true,
        undoable: true,
        effects: ['place-weight'],
        telemetryEvent: {
          event: 'action',
          detail: {
            type: 'PLACE_WEIGHT',
            tokenId,
            filled: Object.keys(nextPlaced).length,
          },
        },
      };
    }

    if (action.type === 'REMOVE_WEIGHT') {
      const hookId = typeof action.hookId === 'string' ? action.hookId.trim() : '';
      if (!index.hookSet.has(hookId)) {
        return { state, accepted: false, reason: 'invalid-hook', effects: ['invalid-hook'], telemetryEvent: null };
      }
      if (!state.placed[hookId]) {
        return { state, accepted: false, reason: 'hook-empty', effects: ['hook-empty'], telemetryEvent: null };
      }
      const rawNext = { ...state.placed };
      delete rawNext[hookId];
      const nextPlaced = copyPlaced(index, rawNext);

      return {
        state: {
          ...state,
          placed: nextPlaced,
          lastCheck: null,
        },
        accepted: true,
        undoable: true,
        effects: ['remove-weight'],
        telemetryEvent: {
          event: 'action',
          detail: {
            type: 'REMOVE_WEIGHT',
            filled: Object.keys(nextPlaced).length,
          },
        },
      };
    }

    if (action.type === 'SWAP_WEIGHTS') {
      const hookA = typeof action.hookA === 'string' ? action.hookA.trim() : '';
      const hookB = typeof action.hookB === 'string' ? action.hookB.trim() : '';
      if (!index.hookSet.has(hookA) || !index.hookSet.has(hookB)) {
        return { state, accepted: false, reason: 'invalid-hook', effects: ['invalid-hook'], telemetryEvent: null };
      }
      if (hookA === hookB) {
        return { state, accepted: false, reason: 'same-hook', effects: ['invalid-action'], telemetryEvent: null };
      }
      const tokA = state.placed[hookA] ?? null;
      const tokB = state.placed[hookB] ?? null;
      if (!tokA && !tokB) {
        return { state, accepted: false, reason: 'both-hooks-empty', effects: ['hook-empty'], telemetryEvent: null };
      }

      const rawNext = { ...state.placed };
      if (tokB) rawNext[hookA] = tokB;
      else delete rawNext[hookA];
      if (tokA) rawNext[hookB] = tokA;
      else delete rawNext[hookB];
      const nextPlaced = copyPlaced(index, rawNext);

      return {
        state: {
          ...state,
          placed: nextPlaced,
          lastCheck: null,
        },
        accepted: true,
        undoable: true,
        effects: ['swap-weights'],
        telemetryEvent: {
          event: 'action',
          detail: {
            type: 'SWAP_WEIGHTS',
            filled: Object.keys(nextPlaced).length,
          },
        },
      };
    }

    if (action.type === 'CHECK_BALANCE') {
      const evalRes = evaluateBeams(index, state.placed);
      if (!evalRes.allHooksFilled) {
        return {
          state,
          accepted: false,
          reason: 'incomplete-hooks',
          effects: ['incomplete-hooks'],
          telemetryEvent: null,
        };
      }

      const checkKey = buildCheckedKey(index, state.placed);
      if (state.lastCheckedKey === checkKey) {
        return {
          state,
          accepted: false,
          reason: 'already-checked',
          effects: ['already-checked'],
          telemetryEvent: null,
        };
      }

      const nextChecks = state.checks + 1;
      const imbalancedIds = evalRes.beams.filter((b) => b.torque !== 0).map((b) => b.id);
      const solved = imbalancedIds.length === 0;

      return {
        state: {
          ...state,
          placed: copyPlaced(index, state.placed),
          checks: nextChecks,
          solved,
          lastCheck: {
            balanced: solved,
            imbalancedIds,
          },
          lastCheckedKey: checkKey,
        },
        accepted: true,
        undoable: false,
        effects: [
          {
            kind: solved ? 'balance-solved' : 'balance-tilted',
            imbalancedBeams: imbalancedIds,
          },
        ],
        telemetryEvent: {
          event: 'sim_run',
          detail: {
            type: 'CHECK_BALANCE',
            full: true,
            allValid: solved,
            solved,
            checkRuns: nextChecks,
            weakLinkCount: imbalancedIds.length,
          },
        },
      };
    }

    return { state, accepted: false, reason: 'unknown-action', effects: ['unknown-action'], telemetryEvent: null };
  },

  getView(state, packContext = null) {
    const index = resolvePackConfig(state, packContext);
    if (!index) {
      throw new Error(`Pack "${state.packId}" not found for getView`);
    }

    const placed = copyPlaced(index, state.placed);
    const evalRes = evaluateBeams(index, placed);

    const placedOnByToken = new Map();
    for (const [hookId, tokenId] of Object.entries(placed)) {
      placedOnByToken.set(tokenId, hookId);
    }

    const tray = index.tray.map((tok) => ({
      id: tok.id,
      weight: tok.weight,
      shape: tok.shape,
      placedOn: placedOnByToken.get(tok.id) ?? null,
    }));

    return {
      packId: index.id,
      label: index.label,
      difficulty: index.difficulty,
      par: index.par,
      checks: state.checks,
      solved: Boolean(state.solved),
      complete: Boolean(state.solved),
      allHooksFilled: evalRes.allHooksFilled,
      openHooks: [...index.openHooks],
      filledHooksCount: Object.keys(placed).length,
      totalHooksCount: index.openHooks.length,
      placed,
      tray,
      beams: evalRes.beams,
      balancedBeamCount: evalRes.balancedBeamCount,
      totalBeams: evalRes.totalBeams,
      lastCheck: state.lastCheck
        ? {
            balanced: Boolean(state.lastCheck.balanced),
            imbalancedIds: [...state.lastCheck.imbalancedIds],
          }
        : null,
      statusMessage: formatStatusMessage(index, state, evalRes),
    };
  },

  getFingerprintView(view) {
    if (!isPlainObject(view)) return null;
    const placedCount = isPlainObject(view.placed) ? Object.keys(view.placed).length : 0;
    return {
      packId: view.packId,
      placedCount,
      balancedBeamCount: Number.isInteger(view.balancedBeamCount) ? view.balancedBeamCount : 0,
      checks: Number.isInteger(view.checks) ? view.checks : 0,
      solved: Boolean(view.solved),
    };
  },

  getProgress(state, packContext = null) {
    const index = resolvePackConfig(state, packContext);
    if (!index) {
      throw new Error(`Pack "${state.packId}" not found for getProgress`);
    }
    const placed = copyPlaced(index, state.placed);
    const evalRes = evaluateBeams(index, placed);
    const filled = Object.keys(placed).length;
    return {
      value: filled,
      max: index.openHooks.length,
      filled,
      aligned: evalRes.balancedBeamCount,
      checks: state.checks,
      solved: Boolean(state.solved),
    };
  },

  getResult(state, packContext = null) {
    const index = resolvePackConfig(state, packContext);
    if (!index) {
      throw new Error(`Pack "${state.packId}" not found for getResult`);
    }
    const solved = Boolean(state.solved);
    const placed = copyPlaced(index, state.placed);
    const evalRes = evaluateBeams(index, placed);
    const shareGrid = evalRes.beams.map((b) => (b.balanced ? '⚖️' : '📐')).join('');
    const unit = state.checks === 1 ? 'check' : 'checks';
    return {
      complete: solved,
      solved,
      score: state.checks,
      par: index.par,
      metricLabel: 'checks',
      shareGrid,
      shareStrip: `Sky-Balance Mobile - ${index.label} - ${shareGrid} - ${state.checks} ${unit} - Par ${index.par}`,
      takeaway: index.takeaway,
      apConnection: index.apConnection,
      conceptSummary: index.conceptSummary,
      realWorldTieIn: index.realWorldTieIn,
    };
  },

  getHint(state, hintIndex = 0, packContext = null) {
    const index = resolvePackConfig(state, packContext);
    if (!index || state.solved) return null;
    const placed = copyPlaced(index, state.placed);
    const evalRes = evaluateBeams(index, placed);
    const candidates = buildHintCandidates(index, state, evalRes);
    if (candidates.length === 0) return null;
    const step = Number.isInteger(hintIndex) && hintIndex >= 0 ? hintIndex : 0;
    const picked = candidates[step % candidates.length];
    return {
      text: picked.text,
      target: { targetIds: picked.targetIds },
    };
  },

  getHintTarget(state, hintIndex = 0, packContext = null) {
    const hint = this.getHint(state, hintIndex, packContext);
    return hint ? hint.target : null;
  },

  validatePack(pack) {
    const { errors, index } = validateAndIndexPack(pack);
    if (errors.length > 0 || !index) {
      return {
        valid: false,
        unique: false,
        solutionMode: 'unique-solution',
        optimalCount: 0,
        solutions: 0,
        par: pack?.par ?? null,
        nonTrivialDecoys: false,
        errors,
      };
    }

    const solutions = findSolutions(index, { limit: 64 });
    const count = solutions.length;

    if (count === 0) {
      errors.push('No tray weight assignment balances every beam simultaneously');
    } else if (count > 1) {
      errors.push(`Multiple weight assignments balance the mobile (${count}+); expected a unique solution`);
    }

    // Sub-beam local solution counts measure cross-tier coupling ("weight theft" / non-trivial decoys)
    const subBeamLocalCounts = {};
    let hasCoupledSubBeam = false;
    for (const beam of index.beams) {
      if (beam.id === 'root') continue;
      const localCount = findSolutions(index, { rootBeamId: beam.id, limit: 64 }).length;
      subBeamLocalCounts[beam.id] = localCount;
      if (localCount >= 2) hasCoupledSubBeam = true;
    }

    const hasLeverage = index.beams.some((b) => b.slots.some((s) => Math.abs(s.arm) >= 2));
    const hasSpareDecoy = index.spares >= 1 && index.spares <= 2;

    if (!hasSpareDecoy) {
      errors.push(`Pack must include 1-2 unused spare weights in tray for decoy tension (got ${index.spares})`);
    }
    if (!hasLeverage) {
      errors.push('Mobile must include at least one non-unit lever arm (|arm| >= 2)');
    }
    if (index.difficulty >= 2 && index.beams.length >= 2 && !hasCoupledSubBeam) {
      errors.push('Difficulty >= 2 packs require at least one sub-beam with 2+ local balances resolved by parent coupling');
    }

    const nonTrivialDecoys =
      hasSpareDecoy &&
      hasLeverage &&
      (index.difficulty < 2 || index.beams.length < 2 || hasCoupledSubBeam);

    return {
      valid: errors.length === 0,
      unique: count === 1,
      solutionMode: 'unique-solution',
      optimalCount: count,
      solutions: count,
      par: index.par,
      nonTrivialDecoys,
      spares: index.spares,
      subBeamLocalCounts,
      errors,
    };
  },
};
