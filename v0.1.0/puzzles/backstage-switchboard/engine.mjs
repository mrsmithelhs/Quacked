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
  return `bs-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function popcount(mask) {
  let n = mask >>> 0;
  let count = 0;
  while (n !== 0) {
    count += n & 1;
    n >>>= 1;
  }
  return count;
}

function normalizeDoorList(rawDoors, doorCount, label) {
  if (!Array.isArray(rawDoors) || rawDoors.length === 0) {
    throw new TypeError(`${label} must be a non-empty array of door numbers`);
  }
  const seen = new Set();
  const sorted = [];
  for (let i = 0; i < rawDoors.length; i += 1) {
    const d = rawDoors[i];
    if (!Number.isInteger(d) || d < 1 || d > doorCount) {
      throw new RangeError(`${label}[${i}] (${String(d)}) must be an integer in 1..${doorCount}`);
    }
    if (seen.has(d)) {
      throw new Error(`${label} contains duplicate door ${d}`);
    }
    seen.add(d);
    sorted.push(d);
  }
  sorted.sort((a, b) => a - b);
  let doorMask = 0;
  for (const d of sorted) {
    doorMask |= 1 << (d - 1);
  }
  return { doors: Object.freeze(sorted), doorSet: seen, doorMask };
}

function normalizePackConfig(pack) {
  if (!isPlainObject(pack)) {
    throw new TypeError('Backstage Switchboard pack must be a plain object');
  }
  if (typeof pack.id !== 'string' || !DAILY_ID_PATTERN.test(pack.id)) {
    throw new TypeError(`pack.id must match ${DAILY_ID_PATTERN.toString()}`);
  }
  if (typeof pack.par !== 'number' || !Number.isInteger(pack.par) || pack.par < 2) {
    throw new TypeError('pack.par must be an integer >= 2');
  }
  const doorCount = Number(pack.doors);
  if (!Number.isInteger(doorCount) || doorCount < 3 || doorCount > 12) {
    throw new RangeError('pack.doors must be an integer between 3 and 12');
  }
  if (!Array.isArray(pack.switches) || pack.switches.length < 3 || pack.switches.length > 8) {
    throw new RangeError('pack.switches must contain 3 to 8 switches');
  }
  if (!Array.isArray(pack.routes) || pack.routes.length < 2) {
    throw new TypeError('pack.routes must contain at least 2 candidate routes');
  }

  const seenSwitchIds = new Set();
  const seenSwitchMasks = new Set();
  const switches = [];

  for (let i = 0; i < pack.switches.length; i += 1) {
    const raw = pack.switches[i];
    if (!isPlainObject(raw)) {
      throw new TypeError(`pack.switches[${i}] must be a plain object`);
    }
    const id = typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim()
      : String.fromCharCode(65 + i);
    if (!/^[A-Z0-9]+$/.test(id)) {
      throw new TypeError(`pack.switches[${i}].id must be uppercase alphanumeric`);
    }
    if (seenSwitchIds.has(id)) {
      throw new Error(`Duplicate switch id "${id}"`);
    }
    seenSwitchIds.add(id);

    const { doors, doorSet, doorMask } = normalizeDoorList(
      raw.doors,
      doorCount,
      `pack.switches[${i}].doors`,
    );
    if (seenSwitchMasks.has(doorMask)) {
      throw new Error(`Switch "${id}" duplicates another switch's door wiring`);
    }
    seenSwitchMasks.add(doorMask);

    switches.push(
      Object.freeze({
        index: i,
        id,
        label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : `Switch ${id}`,
        doors,
        doorSet,
        doorMask,
      }),
    );
  }

  const seenRouteIds = new Set();
  const seenRouteMasks = new Set();
  const routes = [];

  for (let i = 0; i < pack.routes.length; i += 1) {
    const raw = pack.routes[i];
    if (!isPlainObject(raw)) {
      throw new TypeError(`pack.routes[${i}] must be a plain object`);
    }
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    if (!id || !DAILY_ID_PATTERN.test(id)) {
      throw new TypeError(`pack.routes[${i}].id must match ${DAILY_ID_PATTERN.toString()}`);
    }
    if (seenRouteIds.has(id)) {
      throw new Error(`Duplicate route id "${id}"`);
    }
    seenRouteIds.add(id);

    const label = typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : id;
    const { doors, doorSet, doorMask } = normalizeDoorList(
      raw.doors,
      doorCount,
      `pack.routes[${i}].doors`,
    );
    if (seenRouteMasks.has(doorMask)) {
      throw new Error(`Route "${id}" duplicates another route's door set`);
    }
    seenRouteMasks.add(doorMask);

    routes.push(
      Object.freeze({
        index: i,
        id,
        label,
        doors,
        doorSet,
        doorMask,
      }),
    );
  }

  const doorWiring = [];
  for (let d = 1; d <= doorCount; d += 1) {
    const wiredSwitchIds = switches.filter((sw) => sw.doorSet.has(d)).map((sw) => sw.id);
    doorWiring.push(Object.freeze({ number: d, wiredSwitchIds: Object.freeze(wiredSwitchIds) }));
  }

  const structuralGeometry = {
    id: pack.id,
    doors: doorCount,
    switches: switches.map((sw) => ({ id: sw.id, doors: sw.doors })),
    routes: routes.map((rt) => ({ id: rt.id, doors: rt.doors })),
  };
  const packHash = hashString(JSON.stringify(structuralGeometry));

  const config = Object.freeze({
    id: pack.id,
    label: String(pack.label ?? pack.id),
    date: pack.date ?? null,
    par: pack.par,
    doorCount,
    switches: Object.freeze(switches),
    routes: Object.freeze(routes),
    doorWiring: Object.freeze(doorWiring),
    takeaway: String(pack.takeaway ?? ''),
    apConnection: String(pack.apConnection ?? ''),
    packHash,
  });

  return { packHash, config };
}

function resolveConfig(packOrConfig) {
  if (
    isPlainObject(packOrConfig) &&
    Array.isArray(packOrConfig.switches) &&
    Array.isArray(packOrConfig.routes) &&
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
    throw new Error('Backstage Switchboard state references an uninitialized pack');
  }
  return cached;
}

function computeDoorEvaluation(config, switchStates) {
  const flipCounts = new Array(config.doorCount).fill(0);
  let activeSwitchCount = 0;

  for (let i = 0; i < config.switches.length; i += 1) {
    if (!switchStates[i]) continue;
    activeSwitchCount += 1;
    for (const d of config.switches[i].doors) {
      flipCounts[d - 1] += 1;
    }
  }

  const openDoorSet = new Set();
  const openDoorNumbers = [];
  for (let d = 1; d <= config.doorCount; d += 1) {
    if (flipCounts[d - 1] % 2 === 1) {
      openDoorSet.add(d);
      openDoorNumbers.push(d);
    }
  }

  let matchedRoute = null;
  const routeStatuses = config.routes.map((route) => {
    const missingDoors = route.doors.filter((d) => !openDoorSet.has(d));
    const strayDoors = openDoorNumbers.filter((d) => !route.doorSet.has(d));
    const openRouteDoors = route.doors.filter((d) => openDoorSet.has(d));
    const isCleanMatch = missingDoors.length === 0 && strayDoors.length === 0;
    if (isCleanMatch && !matchedRoute) {
      matchedRoute = route;
    }
    return {
      id: route.id,
      label: route.label,
      doors: [...route.doors],
      isCleanMatch,
      missingDoors,
      strayDoors,
      openRouteDoors,
    };
  });

  return {
    flipCounts,
    activeSwitchCount,
    openDoorSet,
    openDoorNumbers,
    routeStatuses,
    matchedRoute,
  };
}

/**
 * Private exhaustive 2^S toggle-cancellation analyzer.
 * Kept private (not exported) so export-daily-pages.mjs stripping solve()
 * leaves validatePack() 100% functional without exposing solver helpers.
 */
function analyzeSwitchboard(packOrConfig) {
  const config = resolveConfig(packOrConfig);
  const sCount = config.switches.length;
  const totalMasks = 1 << sCount;
  const routeMaskMap = new Map();
  for (const rt of config.routes) {
    routeMaskMap.set(rt.doorMask, rt);
  }

  let zeroMatchesRoute = false;
  if (routeMaskMap.has(0)) {
    zeroMatchesRoute = true;
  }

  const cleanSolutions = [];
  const openMasks = new Array(totalMasks).fill(0);

  for (let mask = 1; mask < totalMasks; mask += 1) {
    let openMask = 0;
    for (let i = 0; i < sCount; i += 1) {
      if ((mask & (1 << i)) !== 0) {
        openMask ^= config.switches[i].doorMask;
      }
    }
    openMasks[mask] = openMask;
    const matched = routeMaskMap.get(openMask);
    if (matched) {
      cleanSolutions.push({
        mask,
        flips: popcount(mask),
        route: matched,
      });
    }
  }

  const singleSwitchSolved = cleanSolutions.some((sol) => sol.flips === 1);
  const optimalCount = cleanSolutions.length;
  const unique = !zeroMatchesRoute && optimalCount === 1;

  let winningMask = null;
  let winningSwitchIndices = [];
  let winningRouteIndex = -1;
  let cancelledDoorCount = 0;
  let par = null;
  let nonTrivialDecoys = false;

  if (unique) {
    const win = cleanSolutions[0];
    winningMask = win.mask;
    winningRouteIndex = win.route.index;
    par = win.flips;
    for (let i = 0; i < sCount; i += 1) {
      if ((winningMask & (1 << i)) !== 0) {
        winningSwitchIndices.push(i);
      }
    }

    for (let d = 1; d <= config.doorCount; d += 1) {
      let count = 0;
      for (const idx of winningSwitchIndices) {
        if (config.switches[idx].doorSet.has(d)) count += 1;
      }
      if (count >= 2 && count % 2 === 0) {
        cancelledDoorCount += 1;
      }
    }

    const everyRouteSharesSwitches = config.routes.every((rt) => {
      let sharingCount = 0;
      for (const sw of config.switches) {
        if ((sw.doorMask & rt.doorMask) !== 0) sharingCount += 1;
      }
      return sharingCount >= 2;
    });

    const decoys = config.routes.filter((rt) => rt.index !== winningRouteIndex);
    const allDecoysAttractedBySingleSwitch = decoys.length >= 1 && decoys.every((rt) =>
      config.switches.some((sw) => (sw.doorMask & rt.doorMask) !== 0 && sw.doorMask !== rt.doorMask),
    );
    const zeroMasksSolveDecoys = decoys.every((rt) => {
      for (let mask = 1; mask < totalMasks; mask += 1) {
        if (openMasks[mask] === rt.doorMask) return false;
      }
      return true;
    });
    const allDecoysCoveredWithStrays = decoys.length >= 1 && decoys.every((rt) => {
      for (let mask = 1; mask < totalMasks; mask += 1) {
        const openMask = openMasks[mask];
        if (openMask !== rt.doorMask && (openMask & rt.doorMask) === rt.doorMask) {
          return true;
        }
      }
      return false;
    });

    nonTrivialDecoys =
      config.routes.length >= 2 &&
      !singleSwitchSolved &&
      par >= 2 &&
      everyRouteSharesSwitches &&
      allDecoysAttractedBySingleSwitch &&
      zeroMasksSolveDecoys &&
      allDecoysCoveredWithStrays;
  }

  return {
    zeroMatchesRoute,
    optimalCount,
    unique,
    singleSwitchSolved,
    winningMask,
    winningSwitchIndices,
    winningRouteIndex,
    cancelledDoorCount,
    par,
    nonTrivialDecoys,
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
      cancelledDoorCount: 0,
      errors: [error.message],
    };
  }

  for (const doorInfo of config.doorWiring) {
    if (doorInfo.wiredSwitchIds.length === 0) {
      errors.push(`Door ${doorInfo.number} is not wired to any switch`);
    }
  }

  const analysis = analyzeSwitchboard(config);
  if (analysis.zeroMatchesRoute) {
    errors.push('Initial all-off switchboard already solves a route');
  }
  if (analysis.optimalCount === 0) {
    errors.push('No switch combination across 2^S opens any candidate route cleanly');
  } else if (analysis.optimalCount > 1) {
    errors.push(
      `Multiple (${analysis.optimalCount}) switch combinations open a candidate route cleanly`,
    );
  }
  if (analysis.singleSwitchSolved) {
    errors.push('A single switch flip solves a route without pairing');
  }
  if (analysis.unique) {
    if (analysis.par < 2) {
      errors.push(`Unique solution requires only ${analysis.par} switch; must be >= 2`);
    }
    if (analysis.par !== config.par) {
      errors.push(`pack.par (${config.par}) does not match unique solution flips (${analysis.par})`);
    }
    if (analysis.cancelledDoorCount < 1) {
      errors.push('Unique solution does not cancel any shared door back closed');
    }
    if (!analysis.nonTrivialDecoys) {
      errors.push('Candidate decoy routes do not attract partial/stray-door overlaps');
    }
  }

  return {
    valid: errors.length === 0,
    unique: analysis.unique,
    optimalCount: analysis.optimalCount,
    par: analysis.par,
    nonTrivialDecoys: analysis.nonTrivialDecoys,
    cancelledDoorCount: analysis.cancelledDoorCount,
    winningRouteIndex: analysis.winningRouteIndex,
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
    if (!Array.isArray(savedState.switches) || savedState.switches.length !== config.switches.length) {
      throw new TypeError('Snapshot switches array length mismatch');
    }
    const switches = savedState.switches.map((val, idx) => {
      if (typeof val !== 'boolean') {
        throw new TypeError(`Snapshot switches[${idx}] must be a boolean`);
      }
      return val;
    });

    const activeCount = switches.filter(Boolean).length;
    const flips = savedState.flips;
    if (!Number.isInteger(flips) || flips < activeCount || (flips - activeCount) % 2 !== 0) {
      throw new Error('Snapshot flips count is inconsistent with active switches');
    }

    const evalRes = computeDoorEvaluation(config, switches);
    const solved = Boolean(evalRes.matchedRoute);
    if (Boolean(savedState.solved) !== solved) {
      throw new Error('Snapshot solved flag does not match computed door state');
    }
    const matchedRouteId = evalRes.matchedRoute ? evalRes.matchedRoute.id : null;
    if ((savedState.matchedRouteId ?? null) !== matchedRouteId) {
      throw new Error('Snapshot matchedRouteId does not match computed route');
    }

    return {
      v: 1,
      packId: config.id,
      packHash,
      switches,
      flips,
      solved,
      matchedRouteId,
    };
  }

  return {
    v: 1,
    packId: config.id,
    packHash,
    switches: new Array(config.switches.length).fill(false),
    flips: 0,
    solved: false,
    matchedRouteId: null,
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

  if (action.type !== 'TOGGLE_SWITCH') {
    return { state, accepted: false, effects: ['unknown-action'], telemetryEvent: null };
  }

  const index = action.index;
  if (!Number.isInteger(index) || index < 0 || index >= config.switches.length) {
    return {
      state,
      accepted: false,
      reason: 'Switch index is out of range.',
      effects: ['invalid-switch'],
      telemetryEvent: null,
    };
  }

  const nextSwitches = state.switches.slice();
  nextSwitches[index] = !nextSwitches[index];
  const nextFlips = state.flips + 1;

  const evalRes = computeDoorEvaluation(config, nextSwitches);
  const solved = Boolean(evalRes.matchedRoute);
  const matchedRouteId = evalRes.matchedRoute ? evalRes.matchedRoute.id : null;
  const sw = config.switches[index];

  const nextState = {
    v: 1,
    packId: config.id,
    packHash: state.packHash,
    switches: nextSwitches,
    flips: nextFlips,
    solved,
    matchedRouteId,
  };

  const effects = ['toggle'];
  if (solved) effects.push('solved');

  return {
    state: nextState,
    accepted: true,
    undoable: true,
    effects,
    telemetryEvent: {
      event: 'action',
      detail: {
        type: 'TOGGLE_SWITCH',
        switchId: sw.id,
        active: nextSwitches[index],
        flips: nextFlips,
        openDoors: evalRes.openDoorNumbers.length,
        solved,
      },
    },
  };
}

function buildStatusMessage(state, evalRes, config) {
  if (state.solved && evalRes.matchedRoute) {
    return `Clean backstage pass! ${evalRes.matchedRoute.label} opened with zero stray doors.`;
  }
  if (evalRes.activeSwitchCount === 0) {
    return 'All doors shut. Flip switches to open one route with zero stray doors.';
  }
  const cancelledDoors = config.doorWiring
    .filter((_, idx) => evalRes.flipCounts[idx] >= 2 && evalRes.flipCounts[idx] % 2 === 0)
    .map((d) => d.number);
  const openText = evalRes.openDoorNumbers.length > 0
    ? `Open: ${evalRes.openDoorNumbers.join(', ')}`
    : 'No doors open';
  if (cancelledDoors.length > 0) {
    return `${openText} · Cancelled shut: ${cancelledDoors.join(', ')}`;
  }
  return `${openText} · Keep tuning to clear a single route.`;
}

function getView(state) {
  const config = getCachedPack(state);
  const evalRes = computeDoorEvaluation(config, state.switches);

  return {
    packId: config.id,
    label: config.label,
    date: config.date,
    par: config.par,
    doorCount: config.doorCount,
    flips: state.flips,
    activeSwitchCount: evalRes.activeSwitchCount,
    switchStates: [...state.switches],
    switches: config.switches.map((sw, idx) => ({
      index: idx,
      id: sw.id,
      label: sw.label,
      doors: [...sw.doors],
      active: Boolean(state.switches[idx]),
    })),
    doors: config.doorWiring.map((wire, idx) => {
      const flipCount = evalRes.flipCounts[idx];
      const open = flipCount % 2 === 1;
      const cancelled = flipCount >= 2 && flipCount % 2 === 0;
      return {
        number: wire.number,
        open,
        flipCount,
        cancelled,
        wiredSwitchIds: [...wire.wiredSwitchIds],
      };
    }),
    openDoorNumbers: [...evalRes.openDoorNumbers],
    routes: evalRes.routeStatuses,
    matchedRouteId: state.matchedRouteId ?? null,
    solved: Boolean(state.solved),
    complete: Boolean(state.solved),
    statusMessage: buildStatusMessage(state, evalRes, config),
  };
}

function getResult(state) {
  const config = getCachedPack(state);
  const solved = Boolean(state.solved);
  const badge = solved ? (state.flips <= config.par ? '🎭' : '🟡') : '⬜';
  const matchedRoute = config.routes.find((r) => r.id === state.matchedRouteId) ?? null;
  const routeNote = matchedRoute ? ` · ${matchedRoute.label}` : '';

  return {
    complete: solved,
    solved,
    score: state.flips,
    par: config.par,
    metricLabel: 'flips',
    shareStrip: `🎭 Backstage Switchboard · ${config.label}${routeNote} · ${state.flips}/${config.par} flips ${badge}`,
    takeaway: config.takeaway,
    apConnection: config.apConnection,
  };
}

function getProgress(state) {
  const config = getCachedPack(state);
  const evalRes = computeDoorEvaluation(config, state.switches);
  const solved = Boolean(state.solved);
  return {
    value: solved ? 1 : 0,
    max: 1,
    flips: state.flips,
    par: config.par,
    openDoors: evalRes.openDoorNumbers.length,
    solved,
  };
}

/**
 * Strictly solution-blind live hint derived exclusively from observable
 * switch wiring, open/cancelled door counts, and candidate route alignment.
 * Never evaluates 2^S combinations, never reads hidden solution fields,
 * and never names the winning switch combination.
 */
function getHint(state, hintIndex = 0) {
  if (!Number.isInteger(hintIndex) || hintIndex < 0) return null;
  const config = getCachedPack(state);
  if (state.solved) return null;

  const evalRes = computeDoorEvaluation(config, state.switches);

  if (evalRes.activeSwitchCount === 0) {
    if (hintIndex % 2 === 0) {
      const sharedDoor = config.doorWiring
        .slice()
        .sort((a, b) => (b.wiredSwitchIds.length - a.wiredSwitchIds.length) || (a.number - b.number))[0];
      return {
        text: `Door ${sharedDoor.number} has ${sharedDoor.wiredSwitchIds.length} switch wires attached—flipping two switches wired to the same door cancels it shut. Compare routes below and try a flip!`,
        target: {
          targetIds: [`bs-door-${sharedDoor.number}`],
          badge: 'HINT · CANCEL',
        },
      };
    }
    return {
      text: `Compare all ${config.routes.length} candidate routes below—flip switches whose extra doors can be cancelled shut by a partner switch.`,
      target: {
        targetIds: config.routes.map((rt) => `bs-route-${rt.id}`),
        badge: 'HINT · ROUTE',
      },
    };
  }

  // Choose the closest candidate route using only observable missing + stray counts
  let bestRoute = evalRes.routeStatuses[0];
  let bestDistance = Infinity;
  for (const rt of evalRes.routeStatuses) {
    const dist = rt.missingDoors.length + rt.strayDoors.length;
    if (
      dist < bestDistance ||
      (dist === bestDistance && rt.strayDoors.length < bestRoute.strayDoors.length)
    ) {
      bestDistance = dist;
      bestRoute = rt;
    }
  }

  if (bestRoute.strayDoors.length > 0) {
    const strayDoor = bestRoute.strayDoors[0];
    const hasOffSwitchOnStray = config.switches.some(
      (sw, idx) => !state.switches[idx] && sw.doorSet.has(strayDoor),
    );
    const actionNote = hasOffSwitchOnStray
      ? `Try flipping another switch wired to Door ${strayDoor} to cancel that stray door shut.`
      : `Flip back an active switch wired to Door ${strayDoor} to close it.`;
    return {
      text: `Door ${strayDoor} is a stray open door for ${bestRoute.label}. ${actionNote}`,
      target: {
        targetIds: [`bs-door-${strayDoor}`, `bs-route-${bestRoute.id}`],
        badge: 'HINT · STRAY',
      },
    };
  }

  const missingDoor = bestRoute.missingDoors[0];
  const extraCount = bestRoute.missingDoors.length - 1;
  return {
    text: `${bestRoute.label} has zero stray doors open and still needs Door ${missingDoor}${extraCount > 0 ? ` (plus ${extraCount} more)` : ''} opened cleanly.`,
    target: {
      targetIds: [`bs-door-${missingDoor}`, `bs-route-${bestRoute.id}`],
      badge: 'HINT · DOOR',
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
});


