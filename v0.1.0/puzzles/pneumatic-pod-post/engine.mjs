import { assertValidDailyId } from '../../core/engine-contract.mjs';

const PACK_CACHE = new Map();
const SETUP_CHARS = new Set(['L', 'R']);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function bitToDir(bit) {
  return bit === 1 ? 'R' : 'L';
}

function dirToBit(dir) {
  return dir === 'R' ? 1 : 0;
}

function computePackHash(pack) {
  const canonical = JSON.stringify({
    id: pack.id,
    pods: pack.pods,
    gates: pack.gates,
    targetBins: pack.targetBins,
    targetArrows: pack.targetArrows,
    par: pack.par,
  });
  let hash = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i += 1) {
    hash ^= canonical.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `ppp-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function normalizeDest(raw, gateIndex, gateCount, binCount, errors, side) {
  if (!isPlainObject(raw)) {
    errors.push(`Gate ${gateIndex + 1} ${side} exit must be an object`);
    return null;
  }
  const hasGate = raw.gate !== undefined;
  const hasBin = raw.bin !== undefined;
  if ((hasGate && hasBin) || (!hasGate && !hasBin)) {
    errors.push(`Gate ${gateIndex + 1} ${side} exit must name exactly one of gate/bin`);
    return null;
  }
  if (hasGate) {
    if (!Number.isInteger(raw.gate) || raw.gate <= gateIndex || raw.gate >= gateCount) {
      errors.push(`Gate ${gateIndex + 1} ${side} exit must point at a later gate`);
      return null;
    }
    return { f: raw.gate };
  }
  if (!Number.isInteger(raw.bin) || raw.bin < 0 || raw.bin >= binCount) {
    errors.push(`Gate ${gateIndex + 1} ${side} exit must point at bin 0..${binCount - 1}`);
    return null;
  }
  return { b: raw.bin };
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
  if (!Number.isInteger(pack.pods) || pack.pods < 1 || pack.pods > 12) {
    errors.push('pack.pods must be an integer between 1 and 12');
  }
  if (!Array.isArray(pack.gates) || pack.gates.length < 2 || pack.gates.length > 5) {
    errors.push('pack.gates must be an array of 2..5 flippers');
  }
  if (!Number.isInteger(pack.par) || pack.par !== 1) {
    errors.push('pack.par must be 1 (one launch sends every pod)');
  }
  if (!Array.isArray(pack.targetBins) || pack.targetBins.length < 2) {
    errors.push('pack.targetBins must list a count for every bin');
  }
  if (!Array.isArray(pack.targetArrows) || pack.targetArrows.length !== (pack.gates?.length ?? -1)) {
    errors.push('pack.targetArrows must list one L/R arrow per flipper');
  }
  if (errors.length > 0) {
    return { errors, index: null };
  }

  const gateCount = pack.gates.length;
  const binCount = pack.targetBins.length;
  const left = [];
  const right = [];
  for (let i = 0; i < gateCount; i += 1) {
    const gate = pack.gates[i];
    if (!isPlainObject(gate)) {
      errors.push(`Gate ${i + 1} must be an object`);
      continue;
    }
    left.push(normalizeDest(gate.left, i, gateCount, binCount, errors, 'left'));
    right.push(normalizeDest(gate.right, i, gateCount, binCount, errors, 'right'));
  }
  for (let b = 0; b < binCount; b += 1) {
    if (!Number.isInteger(pack.targetBins[b]) || pack.targetBins[b] < 0) {
      errors.push(`pack.targetBins[${b}] must be a nonnegative integer`);
    }
  }
  const arrowBits = [];
  for (let i = 0; i < gateCount; i += 1) {
    const rawArrow = pack.targetArrows[i];
    if (rawArrow !== 'L' && rawArrow !== 'R' && rawArrow !== null) {
      errors.push(`pack.targetArrows[${i}] must be "L", "R", or null`);
    } else {
      arrowBits.push(rawArrow === null ? null : dirToBit(rawArrow));
    }
  }
  if (arrowBits.length === gateCount && arrowBits.every((b) => b === null)) {
    errors.push('pack.targetArrows must show at least one visible arrow');
  }
  const binTotal = pack.targetBins.reduce((sum, n) => sum + (Number.isInteger(n) ? n : 0), 0);
  if (binTotal !== pack.pods) {
    errors.push(`pack.targetBins must sum to pack.pods (${pack.pods}), got ${binTotal}`);
  }
  if (errors.length > 0) {
    return { errors, index: null };
  }

  // Reachability: every flipper reachable from gate 1, every bin reachable.
  const seenGates = new Set([0]);
  const seenBins = new Set();
  const queue = [0];
  while (queue.length > 0) {
    const u = queue.pop();
    for (const nx of [left[u], right[u]]) {
      if (nx.f !== undefined) {
        if (!seenGates.has(nx.f)) {
          seenGates.add(nx.f);
          queue.push(nx.f);
        }
      } else {
        seenBins.add(nx.b);
      }
    }
  }
  if (seenGates.size !== gateCount) {
    errors.push('Every flipper must be reachable from Gate 1');
  }
  for (let b = 0; b < binCount; b += 1) {
    if (!seenBins.has(b)) {
      errors.push(`Bin ${binName(b)} is unreachable`);
    }
  }
  if (errors.length > 0) {
    return { errors, index: null };
  }

  return {
    errors,
    index: {
      id: pack.id,
      label: pack.label ?? pack.id,
      pods: pack.pods,
      gateCount,
      binCount,
      left,
      right,
      targetBins: pack.targetBins.slice(),
      targetArrows: pack.targetArrows.slice(),
      targetBits: arrowBits,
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

function binName(b) {
  return String.fromCharCode(65 + b);
}

/**
 * Sends `count` pods through the chutes from `setup` (array of 0/1, 0 = Left).
 * Every pod that passes a flipper switches it the other way (L <-> R).
 */
function simulateRun(index, setup, count) {
  const current = setup.slice();
  const bins = new Array(index.binCount).fill(0);
  const visits = new Array(index.gateCount).fill(0);
  const trace = [];
  for (let p = 0; p < count; p += 1) {
    let node = 0;
    const steps = [];
    let guard = 0;
    while (guard++ < 64) {
      const dir = current[node];
      visits[node] += 1;
      steps.push({ gate: node, dir });
      current[node] = 1 - dir;
      const nx = dir === 0 ? index.left[node] : index.right[node];
      if (nx.b !== undefined) {
        bins[nx.b] += 1;
        trace.push({ steps, bin: nx.b });
        break;
      }
      node = nx.f;
    }
  }
  return { bins, current, visits, trace };
}

function setupFromString(raw, gateCount) {
  if (typeof raw !== 'string' || raw.length !== gateCount) return null;
  const out = [];
  for (const ch of raw) {
    if (!SETUP_CHARS.has(ch)) return null;
    out.push(dirToBit(ch));
  }
  return out;
}

function outcomeError(index, setup) {
  const sim = simulateRun(index, setup, index.pods);
  let error = 0;
  for (let b = 0; b < index.binCount; b += 1) {
    error += Math.abs(sim.bins[b] - index.targetBins[b]);
  }
  for (let g = 0; g < index.gateCount; g += 1) {
    if (index.targetBits[g] !== null && sim.current[g] !== index.targetBits[g]) error += 1;
  }
  return { error, bins: sim.bins, final: sim.current };
}

/** Enumerates every one of the 2^N setups: { setup, bins, final }. */
function enumerateOutcomes(index) {
  const outs = [];
  for (let s = 0; s < (1 << index.gateCount); s += 1) {
    const setup = [];
    for (let g = 0; g < index.gateCount; g += 1) setup.push((s >> g) & 1);
    const sim = simulateRun(index, setup, index.pods);
    outs.push({ setup, bins: sim.bins, final: sim.current });
  }
  return outs;
}

function sanitizeSavedState(pack, savedState) {
  const index = cachePackConfig(pack);
  if (savedState === null || savedState === undefined) {
    return {
      v: 1,
      packId: index.id,
      packHash: index.packHash,
      s: 'L'.repeat(index.gateCount),
      p: 0,
      l: 0,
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
  const setup = setupFromString(savedState.s, index.gateCount);
  if (!setup) {
    throw new TypeError('savedState.s must be one L/R letter per flipper');
  }
  const p = savedState.p ?? 0;
  const l = savedState.l ?? 0;
  if (!Number.isInteger(p) || p < 0 || p > index.pods) {
    throw new TypeError(`savedState.p must be an integer between 0 and ${index.pods}`);
  }
  if (!Number.isInteger(l) || l < 0 || l > 99) {
    throw new TypeError('savedState.l must be a nonnegative integer');
  }
  return {
    v: 1,
    packId: index.id,
    packHash: index.packHash,
    s: savedState.s,
    p,
    l,
  };
}

function matchesVisiblePhoto(index, finalBits) {
  for (let g = 0; g < index.gateCount; g += 1) {
    if (index.targetBits[g] !== null && finalBits[g] !== index.targetBits[g]) return false;
  }
  return true;
}

function describeRun(index, setupArr, delivered) {
  const sim = simulateRun(index, setupArr, delivered);
  let binsMatch = true;
  let arrowsMatch = true;
  if (delivered === index.pods) {
    for (let b = 0; b < index.binCount; b += 1) {
      if (sim.bins[b] !== index.targetBins[b]) binsMatch = false;
    }
    arrowsMatch = matchesVisiblePhoto(index, sim.current);
  } else {
    binsMatch = false;
    arrowsMatch = false;
  }
  return { ...sim, binsMatch, arrowsMatch, solved: delivered === index.pods && binsMatch && arrowsMatch };
}

function formatStatusMessage(index, state, run) {
  if (state.p === 0) {
    const rights = [...state.s].filter((ch) => ch === 'R').length;
    const prefix = state.l > 0 ? `Attempt ${state.l + 1}: ` : '';
    if (rights === 0) {
      return `${prefix}All ${index.gateCount} flippers point Left. Set each flipper, then send the ${index.pods} pods down the chutes.`;
    }
    return `${prefix}${rights} of ${index.gateCount} flippers point Right. Send the ${index.pods} pods when the lineup looks right.`;
  }
  if (state.p < index.pods) {
    return `${state.p} of ${index.pods} pods delivered. Send the rest to see the full photo.`;
  }
  if (run.solved) {
    return 'Delivered! Every bin count and every photo arrow matches.';
  }
  const parts = [];
  for (let b = 0; b < index.binCount; b += 1) {
    if (run.bins[b] !== index.targetBins[b]) {
      parts.push(`Bin ${binName(b)} holds ${run.bins[b]} but bin targets call for ${index.targetBins[b]}`);
    }
  }
  for (let g = 0; g < index.gateCount; g += 1) {
    if (index.targetBits[g] !== null && run.current[g] !== index.targetBits[g]) {
      parts.push(`Gate ${g + 1} ends ${bitToDir(run.current[g])} but the photo shows ${index.targetArrows[g]}`);
    }
  }
  return `${parts.join('. ')}. Use Undo to tweak your lineup or Reset to start fresh.`;
}

function findGatesFeedingBin(index, targetBin) {
  const feeders = [];
  for (let g = 0; g < index.gateCount; g += 1) {
    if (index.left[g].b === targetBin || index.right[g].b === targetBin) {
      feeders.push(g);
    }
  }
  return feeders;
}

function buildHintInfo(state, hintIndex, index) {
  if (hintIndex < 0 || hintIndex > 2) return null;
  const setupArr = setupFromString(state.s, index.gateCount);
  if (state.p === 0) {
    if (hintIndex === 0) {
      return {
        text: 'Tap each flipper to aim it Left or Right, then send the pods. Watch which way every pod turns each gate it passes.',
        targetIds: [],
      };
    }
    if (hintIndex === 1) {
      return {
        text: `Bin targets call for ${index.targetBins.map((n, b) => `${n} in Bin ${binName(b)}`).join(', ')}. Match both the bin targets and the visible photo arrows.`,
        targetIds: [],
      };
    }
    return {
      text: 'A flipper ends where it started when pods cross it an even number of times, and opposite when crossed an odd number of times.',
      targetIds: [],
    };
  }
  if (state.p < index.pods) {
    return {
      text: `${index.pods - state.p} of ${index.pods} pods are still in the chutes. Send the rest to compare bins and photo.`,
      targetIds: ['ppp-run-btn'],
    };
  }
  const run = describeRun(index, setupArr, state.p);
  if (run.solved) return null;
  const binMismatch = [];
  for (let b = 0; b < index.binCount; b += 1) {
    if (run.bins[b] !== index.targetBins[b]) binMismatch.push(b);
  }
  const arrowMismatch = [];
  for (let g = 0; g < index.gateCount; g += 1) {
    if (index.targetBits[g] !== null && run.current[g] !== index.targetBits[g]) arrowMismatch.push(g);
  }
  if (binMismatch.length > 0 && (hintIndex === 0 || arrowMismatch.length === 0)) {
    const b = binMismatch[0];
    if (arrowMismatch.length === 0 && hintIndex > 0) {
      const feeders = findGatesFeedingBin(index, b);
      const feeder = feeders[Math.min(hintIndex - 1, Math.max(0, feeders.length - 1))];
      if (feeder !== undefined) {
        return {
          text: `Visible photo arrows already match, but Bin ${binName(b)} holds ${run.bins[b]} instead of ${index.targetBins[b]}. Adjust Gate ${feeder + 1} or an earlier gate to shift pod traffic.`,
          targetIds: [`ppp-flipper-${feeder}`],
        };
      }
    }
    return {
      text: `Bin ${binName(b)} holds ${run.bins[b]} pods, but bin targets call for ${index.targetBins[b]}. Shift a flipper feeding Bin ${binName(b)}.`,
      targetIds: [`ppp-bin-${b}`],
    };
  }
  const g = arrowMismatch[Math.min(hintIndex, arrowMismatch.length - 1)];
  const crossings = run.visits[g];
  const parityWord = crossings % 2 === 1 ? 'an odd number of' : 'an even number of';
  const endWord = crossings % 2 === 1 ? 'the opposite way from how it started' : 'the same way it started';
  return {
    text: `Gate ${g + 1} ends ${bitToDir(run.current[g])} but the photo shows ${index.targetArrows[g]}. It was crossed ${crossings} ${crossings === 1 ? 'time' : 'times'} - ${parityWord} crossings leaves it pointing ${endWord}.`,
    targetIds: [`ppp-flipper-${g}`],
  };
}

export const engine = {
  init(pack, savedState = null) {
    return sanitizeSavedState(pack, savedState);
  },

  mergeUndoState(current, prev) {
    if (!isPlainObject(prev)) return current;
    if (!isPlainObject(current) || current.packHash !== prev.packHash) return prev;
    const maxL = Math.max(
      Number.isInteger(current.l) ? current.l : 0,
      Number.isInteger(prev.l) ? prev.l : 0,
    );
    if (maxL === prev.l) return prev;
    return { ...prev, l: maxL };
  },

  applyAction(state, action, packContext = null) {
    if (!isPlainObject(state) || !isPlainObject(action)) {
      return { state, accepted: false, effects: ['invalid-action'], telemetryEvent: null };
    }
    const index = resolvePackConfig(state, packContext, this._packById);
    if (!index) {
      throw new Error(`Pack "${state.packId}" not found for applyAction`);
    }
    const setupArr = setupFromString(state.s, index.gateCount);
    if (!setupArr) {
      throw new Error(`State setup "${state.s}" does not match pack "${index.id}"`);
    }
    const gatesLocked = state.p > 0;

    if (action.type === 'RESET') {
      const abortedStepAttempt = state.p > 0 && state.p < index.pods ? 1 : 0;
      const nextLaunches = Math.min(99, state.l + abortedStepAttempt);
      return {
        state: {
          v: 1,
          packId: index.id,
          packHash: index.packHash,
          s: 'L'.repeat(index.gateCount),
          p: 0,
          l: nextLaunches,
        },
        accepted: true,
        undoable: false,
        effects: ['reset'],
        telemetryEvent: null,
      };
    }

    if (action.type === 'TOGGLE_FLIPPER') {
      const f = action.flipper ?? action.gate;
      if (!Number.isInteger(f) || f < 0 || f >= index.gateCount) {
        return { state, accepted: false, effects: ['unknown-flipper'], telemetryEvent: null };
      }
      if (gatesLocked) {
        return {
          state,
          accepted: false,
          reason: 'Flippers lock once pods are moving. Use Undo or Reset to try a new lineup.',
          effects: ['locked'],
          telemetryEvent: null,
        };
      }
      const next = setupArr.slice();
      next[f] = 1 - next[f];
      return {
        state: { ...state, s: next.map(bitToDir).join('') },
        accepted: true,
        undoable: true,
        effects: ['toggle-flipper'],
        telemetryEvent: {
          event: 'action',
          detail: { type: 'TOGGLE_FLIPPER', flipper: f, setting: bitToDir(next[f]) },
        },
      };
    }

    if (action.type === 'STEP_POD' || action.type === 'RUN_PODS') {
      if (action.type === 'STEP_POD' && state.l < 1) {
        return {
          state,
          accepted: false,
          reason: 'Send all pods once first to unlock single-pod stepping.',
          effects: ['step-locked'],
          telemetryEvent: null,
        };
      }
      if (state.p >= index.pods) {
        return {
          state,
          accepted: false,
          reason: 'Every pod is already delivered. Reset to run a new lineup.',
          effects: ['already-delivered'],
          telemetryEvent: null,
        };
      }
      const deliver = action.type === 'RUN_PODS' ? index.pods - state.p : 1;
      const nextP = state.p + deliver;
      const completes = nextP >= index.pods;
      const nextState = { ...state, p: nextP, l: completes ? state.l + 1 : state.l };
      const run = describeRun(index, setupArr, nextP);
      const effects = action.type === 'RUN_PODS' ? ['run-pods'] : ['step-pod'];
      if (completes) {
        effects.push('run-complete', run.solved ? 'solved' : 'missed');
      }
      return {
        state: nextState,
        accepted: true,
        undoable: true,
        effects,
        telemetryEvent: {
          event: action.type === 'RUN_PODS' ? 'sim_run' : 'action',
          detail: {
            type: action.type,
            delivered: nextP,
            launches: nextState.l,
            ...(completes ? { solved: run.solved } : {}),
          },
        },
      };
    }

    return { state, accepted: false, effects: ['unknown-action'], telemetryEvent: null };
  },

  getView(state, packContext = null) {
    const index = resolvePackConfig(state, packContext, this._packById);
    if (!index) {
      throw new Error(`Pack "${state.packId}" not found for getView`);
    }
    const setupArr = setupFromString(state.s, index.gateCount);
    if (!setupArr) {
      throw new Error(`State setup "${state.s}" does not match pack "${index.id}"`);
    }
    const run = describeRun(index, setupArr, state.p);
    const setupDirs = [...state.s];
    const currentDirs = run.current.map(bitToDir);
    const trace = run.trace.map((pod) => ({
      steps: pod.steps.map((step) => ({ gate: step.gate, dir: bitToDir(step.dir) })),
      bin: pod.bin,
    }));
    return {
      packId: index.id,
      label: index.label,
      pods: index.pods,
      gateCount: index.gateCount,
      binCount: index.binCount,
      gates: index.left.map((l, g) => ({
        index: g,
        setting: setupDirs[g],
        current: currentDirs[g],
        crossings: run.visits[g],
        left: l.f !== undefined ? { gate: l.f } : { bin: l.b },
        right: index.right[g].f !== undefined ? { gate: index.right[g].f } : { bin: index.right[g].b },
      })),
      setup: setupDirs,
      currentArrows: currentDirs,
      bins: run.bins,
      visits: run.visits,
      trace,
      targetBins: index.targetBins.slice(),
      targetArrows: index.targetArrows.slice(),
      podsDelivered: state.p,
      podsRemaining: index.pods - state.p,
      launches: state.l,
      runComplete: state.p === index.pods,
      binsMatch: run.binsMatch,
      arrowsMatch: run.arrowsMatch,
      solved: run.solved,
      complete: run.solved,
      canToggle: state.p === 0,
      canStep: state.l >= 1 && state.p < index.pods,
      statusMessage: formatStatusMessage(index, state, run),
    };
  },

  getResult(state, packContext = null) {
    const index = resolvePackConfig(state, packContext, this._packById);
    if (!index) {
      throw new Error(`Pack "${state.packId}" not found for getResult`);
    }
    const setupArr = setupFromString(state.s, index.gateCount) ?? new Array(index.gateCount).fill(0);
    const run = describeRun(index, setupArr, state.p);
    const unit = state.l === 1 ? 'launch' : 'launches';
    return {
      complete: run.solved,
      solved: run.solved,
      score: state.l,
      par: index.par,
      metricLabel: 'launches',
      shareStrip: `Pneumatic Pod Post - ${index.label ?? index.id} - ${state.l} ${unit} - Par ${index.par}`,
      takeaway: index.takeaway ?? '',
      apConnection: index.apConnection ?? '',
    };
  },

  getProgress(state, packContext = null) {
    const index = resolvePackConfig(state, packContext, this._packById);
    const setupArr = setupFromString(state.s, index?.gateCount ?? 0) ?? [];
    const run = index ? describeRun(index, setupArr, state.p) : { solved: false };
    return {
      value: run.solved ? 1 : 0,
      max: 1,
      moves: state.l,
      delivered: state.p,
      solved: run.solved,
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

    const outs = enumerateOutcomes(index);
    const binKey = (o) => o.bins.join(',');
    const targetBin = index.targetBins.join(',');
    const binOnlySolutions = outs.filter((o) => binKey(o) === targetBin);
    const photoOnlySolutions = outs.filter((o) => matchesVisiblePhoto(index, o.final));
    const fullSolutions = outs.filter(
      (o) => binKey(o) === targetBin && matchesVisiblePhoto(index, o.final),
    );

    if (fullSolutions.length === 0) {
      errors.push('No flipper lineup reaches both the bin counts and the photo arrows');
    } else if (fullSolutions.length > 1) {
      errors.push(`Multiple lineups solve the pack (${fullSolutions.length}); expected a unique solution`);
    }

    const diff = Number.isInteger(pack.difficulty) ? pack.difficulty : 1;
    let nonTrivialDecoys = binOnlySolutions.length >= 2;
    if (diff >= 2) {
      if (binOnlySolutions.length < 2) {
        errors.push('No bin-matching decoy lineup exists; the photo is not load-bearing');
      }
      if (photoOnlySolutions.length < 2) {
        errors.push('Visible photo arrows alone determine the lineup; mask 1-2 gates so bin targets are load-bearing');
      }
      nonTrivialDecoys = binOnlySolutions.length >= 2 && photoOnlySolutions.length >= 2;
    } else if (!nonTrivialDecoys) {
      errors.push('No bin-matching decoy lineup exists; the photo is not load-bearing');
    }

    // Single-flip greedy check from all-Left on difficulty >= 3; null when difficulty <= 2.
    let greedyFail = null;
    if (diff >= 3) {
      greedyFail = true;
      const allLeft = new Array(index.gateCount).fill(0);
      const base = outcomeError(index, allLeft);
      if (base.error === 0) {
        errors.push('All-Left already solves the pack');
        greedyFail = false;
      } else {
        for (let g = 0; g < index.gateCount; g += 1) {
          const neighbor = allLeft.slice();
          neighbor[g] = 1;
          const sim = simulateRun(index, neighbor, index.pods);
          const isFull = sim.bins.join(',') === targetBin && matchesVisiblePhoto(index, sim.current);
          if (isFull) {
            errors.push(`Single flip of Gate ${g + 1} from all-Left solves the pack`);
            greedyFail = false;
          }
          const e = outcomeError(index, neighbor).error;
          if (e < base.error) {
            errors.push(`Single flip of Gate ${g + 1} from all-Left reduces the error (${base.error} -> ${e})`);
            greedyFail = false;
          }
        }
      }
    }

    if (!Number.isInteger(pack.difficulty) || pack.difficulty < 1 || pack.difficulty > 5) {
      errors.push(`pack.difficulty must be an integer between 1 and 5, got ${pack.difficulty}`);
    }

    // solve() must replay through legal actions to score === par.
    try {
      const actions = solve(pack);
      let replayState = sanitizeSavedState(pack, null);
      for (const action of actions) {
        const outcome = engine.applyAction(replayState, action, pack);
        if (!outcome.accepted) {
          errors.push(`solve() replay rejected ${action.type}`);
          break;
        }
        replayState = outcome.state;
      }
      const finalResult = engine.getResult(replayState, pack);
      if (!finalResult.complete || !finalResult.solved) {
        errors.push('solve() replay did not reach the solved photo');
      }
      if (finalResult.score !== pack.par) {
        errors.push(`solve() replay score (${finalResult.score}) !== par (${pack.par})`);
      }
    } catch (err) {
      errors.push(`solve() failed: ${err.message}`);
    }

    return {
      valid: errors.length === 0,
      unique: fullSolutions.length === 1,
      solutionMode: 'unique-solution',
      optimalCount: fullSolutions.length,
      par: index.par,
      nonTrivialDecoys,
      fullSolutions: fullSolutions.length,
      binOnlySolutions: binOnlySolutions.length,
      photoOnlySolutions: photoOnlySolutions.length,
      greedyFail,
      errors,
    };
  },

  
};



export function registerPackLookup(packs) {
  engine._packById = new Map(packs.map((p) => [p.id, p]));
}
