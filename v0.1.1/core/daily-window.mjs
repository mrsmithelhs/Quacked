import { resolvePuzzleDailyWindow, selectDailyMix } from './rotation.mjs';
import { assignmentKey, pickNextAssignment } from './transport.mjs';

export function getLocalTodayKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLiveAssignments(assignments) {
  return (Array.isArray(assignments) ? assignments : []).filter((a) => {
    const status = a?.status ?? a?.item?.status ?? 'live';
    return status !== 'draft';
  });
}

export function filterAssignmentsToDailyWindow(assignmentsList, hubPuzzles, todayKey, profile, { review = false } = {}) {
  if (review || !Array.isArray(hubPuzzles) || hubPuzzles.length === 0) {
    return assignmentsList;
  }
  const allowedByPuzzle = new Map();
  for (const entry of hubPuzzles) {
    if (!entry || !Array.isArray(entry.packs) || entry.packs.length === 0) continue;
    const win = resolvePuzzleDailyWindow(hubPuzzles, entry, todayKey, profile, { maxPerDay: 3 });
    const ids = new Set(win.windowPacks.map((p) => p?.id).filter(Boolean));
    if (entry.id) allowedByPuzzle.set(entry.id, ids);
    if (entry.slug) allowedByPuzzle.set(entry.slug, ids);
  }
  return assignmentsList.filter((a) => {
    const pid = a.puzzleSlug ?? a.puzzleId;
    const allowed = allowedByPuzzle.get(pid);
    if (!allowed) return true;
    return allowed.has(a.packId ?? a.pack?.id ?? a.id);
  });
}

export function pickNextDailyOptionB(
  assignments,
  profile,
  todayKey,
  currentPuzzle,
  currentKey,
  hubPuzzles = [],
  { review = false } = {},
) {
  const live = filterAssignmentsToDailyWindow(
    getLiveAssignments(assignments),
    hubPuzzles,
    todayKey,
    profile,
    { review },
  );
  if (live.length === 0) return null;

  const completedById = profile?.completedById && typeof profile.completedById === 'object'
    ? profile.completedById
    : {};

  const isCompleted = (a) => {
    const k = assignmentKey(a.puzzleId ?? a.puzzleSlug, a.packId ?? a.pack?.id ?? a.id);
    return Object.hasOwn(completedById, k);
  };

  const mixSlugs = new Set(
    selectDailyMix(hubPuzzles, todayKey, { mixSize: 3 })
      .map((entry) => entry?.slug ?? entry?.id)
      .filter(Boolean),
  );
  if (mixSlugs.size > 0) {
    const diffMixUnfinished = live.filter(
      (a) =>
        mixSlugs.has(a.puzzleSlug ?? a.puzzleId) &&
        a.puzzleId !== currentPuzzle.id &&
        a.puzzleSlug !== currentPuzzle.slug &&
        !isCompleted(a),
    );
    if (diffMixUnfinished.length > 0) {
      return pickNextAssignment(diffMixUnfinished, profile, todayKey, { currentKey });
    }
  }

  const diffPuzzleUnfinished = live.filter(
    (a) => a.puzzleId !== currentPuzzle.id && a.puzzleSlug !== currentPuzzle.slug && !isCompleted(a),
  );
  if (diffPuzzleUnfinished.length > 0) {
    return pickNextAssignment(diffPuzzleUnfinished, profile, todayKey, { currentKey });
  }

  const anyUnfinished = live.filter((a) => {
    const k = assignmentKey(a.puzzleId ?? a.puzzleSlug, a.packId ?? a.pack?.id ?? a.id);
    return k !== currentKey && !isCompleted(a);
  });
  if (anyUnfinished.length > 0) {
    return pickNextAssignment(anyUnfinished, profile, todayKey, { currentKey });
  }

  return pickNextAssignment(live, profile, todayKey, { currentKey });
}

export function pickMoreSameGame(
  assignments,
  profile,
  todayKey,
  currentPuzzle,
  currentKey,
  hubPuzzles = [],
  { review = false } = {},
) {
  const samePuzzleAll = (Array.isArray(assignments) ? assignments : []).filter(
    (a) => a.puzzleId === currentPuzzle.id || a.puzzleSlug === currentPuzzle.slug,
  );
  const samePuzzle = filterAssignmentsToDailyWindow(
    samePuzzleAll,
    hubPuzzles,
    todayKey,
    profile,
    { review },
  );
  if (samePuzzle.length <= 1) return null;

  const completedById = profile?.completedById && typeof profile.completedById === 'object'
    ? profile.completedById
    : {};
  const unfinished = samePuzzle.filter((a) => {
    const k = assignmentKey(a.puzzleId ?? a.puzzleSlug, a.packId ?? a.pack?.id ?? a.id);
    return k !== currentKey && !Object.hasOwn(completedById, k);
  });
  if (unfinished.length > 0) {
    return pickNextAssignment(unfinished, profile, todayKey, { currentKey });
  }
  return pickNextAssignment(samePuzzle, profile, todayKey, { currentKey });
}
