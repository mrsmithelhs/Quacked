const MS_PER_DAY = 86_400_000;
const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export const PREVIEW_COHORT_SEED = Object.freeze([
  Object.freeze({ handle: 'CipherFox', solvedCount: 6, onParCount: 5, points: 850 }),
  Object.freeze({ handle: 'PacketOwl', solvedCount: 5, onParCount: 4, points: 700 }),
  Object.freeze({ handle: 'Duckling-04', solvedCount: 3, onParCount: 2, points: 400 }),
  Object.freeze({ handle: 'ByteLynx', solvedCount: 2, onParCount: 1, points: 250 }),
  Object.freeze({ handle: 'QuackStack', solvedCount: 1, onParCount: 0, points: 100 }),
]);

function mod(value, divisor) {
  return ((value % divisor) + divisor) % divisor;
}

function gcd(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

/**
 * Parses a strict YYYY-MM-DD calendar key into UTC midnight epoch milliseconds,
 * or returns null if invalid. Uses UTC exclusively to avoid local DST drift.
 */
export function parseDateKey(dateKey) {
  if (typeof dateKey !== 'string') return null;
  const match = DATE_KEY_PATTERN.exec(dateKey.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const ms = Date.UTC(year, month - 1, day);
  const dt = new Date(ms);
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return ms;
}

/**
 * Converts a valid YYYY-MM-DD date key into an integer UTC epoch day index, or null.
 */
export function dateKeyToDayIndex(dateKey) {
  const ms = parseDateKey(dateKey);
  if (ms === null) return null;
  return Math.round(ms / MS_PER_DAY);
}

/**
 * Shifts a valid YYYY-MM-DD date key by deltaDays in UTC calendar days.
 */
export function shiftDateKey(dateKey, deltaDays) {
  const ms = parseDateKey(dateKey);
  if (ms === null) {
    throw new TypeError(`Invalid YYYY-MM-DD dateKey: "${String(dateKey)}"`);
  }
  if (typeof deltaDays !== 'number' || !Number.isFinite(deltaDays)) {
    throw new TypeError(`deltaDays must be a finite number, got ${String(deltaDays)}`);
  }
  const shiftedMs = ms + Math.trunc(deltaDays) * MS_PER_DAY;
  return new Date(shiftedMs).toISOString().slice(0, 10);
}

function compareLivePuzzles(a, b) {
  const catA = typeof a?.catalogNo === 'number' && Number.isFinite(a.catalogNo)
    ? a.catalogNo
    : Number.MAX_SAFE_INTEGER;
  const catB = typeof b?.catalogNo === 'number' && Number.isFinite(b.catalogNo)
    ? b.catalogNo
    : Number.MAX_SAFE_INTEGER;
  if (catA !== catB) return catA - catB;

  const slugA = String(a?.slug ?? a?.id ?? '');
  const slugB = String(b?.slug ?? b?.id ?? '');
  if (slugA < slugB) return -1;
  if (slugA > slugB) return 1;
  return 0;
}

/**
 * Deterministically selects up to `mixSize` live puzzles for a UTC calendar date.
 * - Filters `status === 'live'` (defaulting missing status to `'live'`)
 * - Sorts by `(catalogNo ?? Number.MAX_SAFE_INTEGER, slug)`
 * - Advances by `step = N <= K ? 1 : K` per UTC day, or smallest `s` in `K + 1 .. N - K`
 *   with `gcd(s, N) === 1` when `N > K && N < 21 && N % K === 0`
 *   so multiples of K below 21 (e.g. N = 9, 12, 15) do not lock into fixed trios:
 *   - At N = 4, K = 3: lead slot never repeats on consecutive days
 *   - At N = 6, K = 3: pigeonhole pairing into two complementary non-overlapping trios
 *   - At N >= 6, K = 3: consecutive days have zero puzzle overlap
 *   - At N >= 21, K = 3: strict >= 7-day cooldown between appearances
 */
export function selectDailyMix(puzzles, dateKey, { mixSize = 3 } = {}) {
  if (!Array.isArray(puzzles) || puzzles.length === 0) return [];
  const requested = Number.isFinite(mixSize) ? Math.max(0, Math.floor(mixSize)) : 3;
  if (requested === 0) return [];

  const live = puzzles
    .filter((entry) => entry && typeof entry === 'object' && (entry.status ?? 'live') === 'live')
    .slice()
    .sort(compareLivePuzzles);

  const count = live.length;
  if (count === 0) return [];

  const k = Math.min(requested, count);
  const dayIndex = dateKeyToDayIndex(dateKey) ?? 0;
  let step = count <= k ? 1 : k;
  if (count > k && count < 21 && count % k === 0) {
    for (let s = k + 1; s <= count - k; s += 1) {
      if (gcd(s, count) === 1) {
        step = s;
        break;
      }
    }
  }
  const start = mod(dayIndex * step, count);

  const mix = [];
  for (let i = 0; i < k; i += 1) {
    mix.push(live[(start + i) % count]);
  }
  return mix;
}

function computePuzzleOffset(puzzle) {
  const cat = typeof puzzle?.catalogNo === 'number' && Number.isFinite(puzzle.catalogNo)
    ? Math.trunc(puzzle.catalogNo)
    : 0;
  const slug = String(puzzle?.slug ?? puzzle?.id ?? '');
  let salt = 0x811c9dc5;
  for (let i = 0; i < slug.length; i += 1) {
    salt = Math.imul(salt ^ slug.charCodeAt(i), 0x01000193) >>> 0;
  }
  return (salt + Math.abs(cat)) >>> 0;
}

const BAND_PALETTES = Object.freeze([
  [1, 3, 4],
  [2, 3, 5],
  [1, 3, 5],
  [2, 3, 4],
]);

/**
 * Returns deterministic target difficulty tiers (1..5) for `mixSize` Daily Mix slots
 * on `dateKey`, balancing approachable (1-2), standard (3), and stretch (4-5) rounds
 * and rotating slot assignments by UTC dayIndex.
 */
export function computeMixTargetDifficulties(dateKey, mixSize = 3) {
  const size = Number.isFinite(mixSize) ? Math.max(0, Math.floor(mixSize)) : 3;
  if (size === 0) return [];
  const dayIndex = dateKeyToDayIndex(dateKey) ?? 0;
  const palette = BAND_PALETTES[mod(dayIndex, BAND_PALETTES.length)];
  const shift = mod(dayIndex, size);
  const targets = [];
  for (let i = 0; i < size; i += 1) {
    if (size <= palette.length) {
      targets.push(palette[(i + shift) % palette.length]);
    } else {
      targets.push(1 + mod(i + shift, 5));
    }
  }
  return targets;
}

/**
 * Selects today's capped round window (`featuredPack` + up to `maxPerDay - 1` distinct `extraPacks`)
 * for a puzzle on `dateKey`.
 *
 * Intra-day completions (`completedDate === dateKey`, or entries lacking a valid date) stay pinned
 * inside today's `<= maxPerDay` window so solving rounds today never pulls extra rounds in;
 * prior-day completions (`completedDate !== dateKey`) are skipped so tomorrow rotates fresh rounds.
 */
export function pickDailyWindow(
  puzzle,
  dateKey,
  profile = {},
  { maxPerDay = 3, targetDifficulty = null } = {},
) {
  const packs = Array.isArray(puzzle?.packs) ? puzzle.packs : [];
  if (packs.length === 0) {
    return {
      featuredPack: null,
      featuredIndex: -1,
      extraPacks: [],
      windowPacks: [],
      totalAvailable: 0,
      hiddenCount: 0,
    };
  }

  const puzzleId = puzzle?.id ?? puzzle?.slug ?? null;
  const completedById = profile?.completedById && typeof profile.completedById === 'object'
    ? profile.completedById
    : {};
  const isPriorCompleted = (candidate) => {
    const key = puzzleId && candidate?.id ? `${puzzleId}:${candidate.id}` : null;
    if (!key || !Object.hasOwn(completedById, key)) return false;
    const entry = completedById[key];
    const entryDate = typeof entry?.completedDate === 'string'
      ? entry.completedDate
      : (typeof entry?.dateKey === 'string' ? entry.dateKey : null);
    return parseDateKey(entryDate) !== null && entryDate !== dateKey;
  };

  const dayIndex = dateKeyToDayIndex(dateKey) ?? 0;
  const puzzleOffset = computePuzzleOffset(puzzle);
  const baseIndex = mod(dayIndex + puzzleOffset, packs.length);

  let featuredIndex = -1;
  const exactIndex = packs.findIndex((pack) => pack && pack.date === dateKey);
  if (exactIndex >= 0) {
    featuredIndex = exactIndex;
  } else {
    const hasTarget = typeof targetDifficulty === 'number' && Number.isFinite(targetDifficulty);
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let offset = 0; offset < packs.length; offset += 1) {
      const idx = (baseIndex + offset) % packs.length;
      const candidate = packs[idx];
      if (!candidate || isPriorCompleted(candidate)) continue;
      if (!hasTarget) {
        featuredIndex = idx;
        break;
      }
      const diff = Number.isInteger(candidate.difficulty) ? candidate.difficulty : targetDifficulty;
      const dist = Math.abs(diff - targetDifficulty);
      if (dist < bestDistance) {
        bestDistance = dist;
        featuredIndex = idx;
        if (dist === 0) break;
      }
    }
    if (featuredIndex < 0) {
      featuredIndex = baseIndex;
    }
  }

  const featuredPack = packs[featuredIndex] ?? null;
  const cap = Number.isFinite(maxPerDay) ? Math.max(1, Math.floor(maxPerDay)) : 3;
  const extraLimit = Math.max(0, cap - 1);

  const rotatedOthers = [];
  for (let offset = 0; offset < packs.length; offset += 1) {
    const idx = (baseIndex + offset) % packs.length;
    if (idx === featuredIndex) continue;
    const candidate = packs[idx];
    if (!candidate) continue;
    rotatedOthers.push({
      pack: candidate,
      idx,
      priorCompleted: isPriorCompleted(candidate),
      diff: Number.isInteger(candidate.difficulty) ? candidate.difficulty : null,
    });
  }

  const extraPacks = [];
  const chosenIndices = new Set();
  const usedDiffs = new Set();
  if (Number.isInteger(featuredPack?.difficulty)) {
    usedDiffs.add(featuredPack.difficulty);
  }

  const pickFromTier = (requireNotPriorCompleted, requireDistinctDiff) => {
    for (const item of rotatedOthers) {
      if (extraPacks.length >= extraLimit) break;
      if (chosenIndices.has(item.idx)) continue;
      if (requireNotPriorCompleted && item.priorCompleted) continue;
      if (requireDistinctDiff && item.diff !== null && usedDiffs.has(item.diff)) continue;
      chosenIndices.add(item.idx);
      extraPacks.push(item.pack);
      if (item.diff !== null) usedDiffs.add(item.diff);
    }
  };

  // Prefer not-prior-completed + distinct difficulty -> not-prior-completed + any -> remaining + distinct -> remaining + any
  pickFromTier(true, true);
  pickFromTier(true, false);
  pickFromTier(false, true);
  pickFromTier(false, false);

  const windowPacks = featuredPack ? [featuredPack, ...extraPacks] : [];
  const totalAvailable = packs.length;
  const hiddenCount = Math.max(0, totalAvailable - windowPacks.length);

  return {
    featuredPack,
    featuredIndex,
    extraPacks,
    windowPacks,
    totalAvailable,
    hiddenCount,
  };
}

/**
 * Resolves the canonical `<= maxPerDay` daily round window for `targetPuzzle` using
 * the full `allPuzzles` mix slot assignment so Home and in-puzzle navigation always agree.
 */
export function resolvePuzzleDailyWindow(
  allPuzzles,
  targetPuzzle,
  dateKey,
  profile = {},
  { maxPerDay = 3 } = {},
) {
  const puzzlesList = Array.isArray(allPuzzles) ? allPuzzles : [];
  const livePuzzles = puzzlesList.filter(
    (p) => p && typeof p === 'object' && (p.status ?? 'live') === 'live',
  );
  const mix = selectDailyMix(livePuzzles, dateKey, { mixSize: 3 });
  const targets = computeMixTargetDifficulties(dateKey, mix.length);

  const targetSlug = targetPuzzle?.slug ?? targetPuzzle?.id ?? null;
  const targetId = targetPuzzle?.id ?? targetPuzzle?.slug ?? null;
  const mixIdx = targetSlug || targetId
    ? mix.findIndex((p) => {
      const pSlug = p?.slug ?? p?.id ?? null;
      const pId = p?.id ?? p?.slug ?? null;
      return (targetSlug && pSlug === targetSlug) || (targetId && pId === targetId);
    })
    : -1;

  const targetDifficulty = mixIdx >= 0 ? (targets[mixIdx] ?? null) : null;
  return pickDailyWindow(targetPuzzle, dateKey, profile, {
    maxPerDay,
    targetDifficulty,
  });
}

/**
 * Picks the active pack for a puzzle on `dateKey`:
 *  1) Exact `pack.date === dateKey` match if present
 *  2) Unfinished pack starting at `mod(dayIndex + puzzleOffset, packs.length)`
 *     (or nearest to `options.targetDifficulty` when specified)
 *  3) Deterministic fallback `packs[mod(dayIndex + puzzleOffset, packs.length)]`
 */
export function pickPackForDate(puzzle, dateKey, profile = {}, options = {}) {
  const targetDifficulty = options?.targetDifficulty ?? null;
  if (typeof targetDifficulty === 'number' && Number.isFinite(targetDifficulty)) {
    const win = pickDailyWindow(puzzle, dateKey, profile, { targetDifficulty });
    return { pack: win.featuredPack, packIndex: win.featuredIndex };
  }

  const packs = Array.isArray(puzzle?.packs) ? puzzle.packs : [];
  if (packs.length === 0) return { pack: null, packIndex: -1 };

  const exactIndex = packs.findIndex((pack) => pack && pack.date === dateKey);
  if (exactIndex >= 0) {
    return { pack: packs[exactIndex], packIndex: exactIndex };
  }

  const puzzleId = puzzle?.id ?? puzzle?.slug ?? null;
  const completedById = profile?.completedById && typeof profile.completedById === 'object'
    ? profile.completedById
    : {};
  const dayIndex = dateKeyToDayIndex(dateKey) ?? 0;
  const puzzleOffset = computePuzzleOffset(puzzle);
  const baseIndex = mod(dayIndex + puzzleOffset, packs.length);

  for (let offset = 0; offset < packs.length; offset += 1) {
    const idx = (baseIndex + offset) % packs.length;
    const candidate = packs[idx];
    const key = puzzleId && candidate?.id ? `${puzzleId}:${candidate.id}` : null;
    if (!key || !Object.hasOwn(completedById, key)) {
      return { pack: candidate, packIndex: idx };
    }
  }

  return { pack: packs[baseIndex], packIndex: baseIndex };
}

function summarizeSelfStats(profile, puzzles = [], assignments = []) {
  const completedById = profile?.completedById && typeof profile.completedById === 'object'
    ? profile.completedById
    : {};

  const draftPuzzleIds = new Set();
  if (Array.isArray(puzzles)) {
    for (const p of puzzles) {
      if (p && typeof p === 'object' && p.status === 'draft') {
        if (p.id) draftPuzzleIds.add(p.id);
        if (p.slug) draftPuzzleIds.add(p.slug);
      }
    }
  }
  const liveAssignmentKeys = new Set();
  if (Array.isArray(assignments) && assignments.length > 0) {
    for (const a of assignments) {
      if (!a || typeof a !== 'object') continue;
      if ((a.status ?? a.item?.status ?? 'live') === 'draft') continue;
      const pid = a.puzzleId ?? a.puzzleSlug;
      const packId = a.packId ?? a.pack?.id ?? a.id;
      if (pid && packId) liveAssignmentKeys.add(`${pid}:${packId}`);
    }
  }

  let solvedCount = 0;
  let onParCount = 0;
  let points = 0;

  for (const [key, entry] of Object.entries(completedById)) {
    if (!entry || typeof entry !== 'object' || entry.solved !== true) continue;
    const puzzleId = entry.puzzleId ?? key.split(':')[0];
    if (draftPuzzleIds.has(puzzleId)) continue;
    if (liveAssignmentKeys.size > 0 && !liveAssignmentKeys.has(key)) continue;

    solvedCount += 1;
    const best = typeof entry.bestScore === 'number'
      ? entry.bestScore
      : (typeof entry.firstScore === 'number' ? entry.firstScore : entry.score);
    const par = typeof entry.par === 'number' ? entry.par : null;
    const usedHints = Number(entry.hintCount) > 0;
    const onPar = !usedHints && par !== null && typeof best === 'number' && best <= par;
    if (onPar) {
      onParCount += 1;
      points += 150;
    } else {
      points += 100;
    }
  }

  return { solvedCount, onParCount, points };
}

/**
 * Merges synthetic non-PII cohort entries with the player's local device stats
 * and returns a sorted leaderboard array with 1-based `rank`.
 */
export function buildPreviewLeaderboard(profile = {}, puzzles = [], assignments = []) {
  const selfStats = summarizeSelfStats(profile, puzzles, assignments);
  const rows = [
    ...PREVIEW_COHORT_SEED.map((entry) => ({
      handle: entry.handle,
      isSelf: false,
      solvedCount: entry.solvedCount,
      onParCount: entry.onParCount,
      points: entry.points,
    })),
    {
      handle: 'You (This Device)',
      isSelf: true,
      solvedCount: selfStats.solvedCount,
      onParCount: selfStats.onParCount,
      points: selfStats.points,
    },
  ];

  rows.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.onParCount !== a.onParCount) return b.onParCount - a.onParCount;
    if (b.solvedCount !== a.solvedCount) return b.solvedCount - a.solvedCount;
    if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1;
    return a.handle.localeCompare(b.handle);
  });

  return rows.map((row, index) => ({
    rank: index + 1,
    ...row,
  }));
}
