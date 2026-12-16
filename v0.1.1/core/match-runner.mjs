import {
  assertActionOutcome,
  assertEngineContract,
  assertResultShape,
  assertViewProjection,
  deepFreeze,
  HINT_PLACEMENTS,
  RESET_POLICIES,
  UNDO_POLICIES,
} from './engine-contract.mjs';
import {
  assignmentKey,
  buildSnapshotEntry,
  createEmptyProfile,
  generateSessionId,
  getSerializedByteLength,
  LocalStorageAdapter,
  SNAPSHOT_MAX_BYTES,
} from './transport.mjs';
import {
  computeViewFingerprint,
  createTelemetryRing,
  isReviewMode,
  sanitizeProgress,
} from './telemetry-ring.mjs';
import { parseDateKey } from './rotation.mjs';
import { renderDailyHome } from './home.mjs';
import { installHubOpener } from './hub-opener.mjs';
import { installLab } from './signal-lab.mjs';
import { getPuzzleArt, loadPuzzleArt } from './lab-art.mjs';
import { getPostSolveNudge } from './course-resources.mjs';
import { celebrate, cue, decorateReport } from './lab-rewards.mjs';
import { formatParComparison, formatShareStrip } from './shell-format.mjs';
import { sanitizeSvgIntoSlot } from './svg-sanitize.mjs';
import {
  filterAssignmentsToDailyWindow,
  getLocalTodayKey,
  pickMoreSameGame,
  pickNextDailyOptionB,
} from './daily-window.mjs';
import {
  buildHomeHref,
  capturePlayfieldFocus,
  copyTextSafely,
  createShellDom,
  ensurePuzzleStylesheets,
  getViewportSize,
  HUB_ICON_SVG,
  makeButton,
  mountThemeAndBackdrop,
  restorePlayfieldFocus,
  safeMarkOpenerSeen,
  safeReadOpenerSeen,
  scheduleAfterFirstPaint,
  triggerJsonDownload,
  updateOpenerScenesDom,
} from './shell-chrome.mjs';

function collectGenericTargetIds(target) {
  if (!target || typeof target !== 'object') return [];
  if (Array.isArray(target.targetIds)) {
    return [...new Set(target.targetIds.filter((id) => typeof id === 'string' && id.trim()))];
  }
  const out = [];
  for (const key of ['ruleId', 'blockerRuleId', 'guestId', 'laneId']) {
    if (typeof target[key] === 'string' && target[key].trim()) {
      out.push(target[key].trim());
    }
  }
  if (Array.isArray(target.hintCardIds)) {
    for (const id of target.hintCardIds) {
      if (typeof id === 'string' && id.trim()) out.push(id.trim());
    }
  }
  return [...new Set(out)];
}

function yieldMacrotask() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Mounts the shared daily puzzle chrome around a puzzle engine and playfield renderer.
 */
export async function mountDailyShell({
  root,
  puzzle = null,
  pack = null,
  assignments = [],
  hubPuzzles = [],
  transport = null,
  telemetry = null,
  todayKey = getLocalTodayKey(),
  activeDateKey = todayKey,
  actualTodayKey = todayKey,
  resetOnLoad = false,
  startFresh = false,
  initialProfile: providedProfile = null,
  alreadyBootstrappedKey = null,
  freezeState = null,
  review = null,
  openOpener = null,
  stylesInlined = false,
  onNextDaily = null,
  onNavigateHome = null,
  onLaunchPuzzle = null,
  onBriefingPlay = null,
  onNewSolve = null,
  onSelectDate = null,
  onRetry = null,
  onDestroy = null,
  zeroRounds = false,
  bridgeFailureReason = null,
  isCancelled = null,
} = {}) {
  if (!root) throw new TypeError('mountDailyShell requires a root DOM element');

  let destroyed = false;
  const isAborted = () => destroyed || (typeof isCancelled === 'function' && Boolean(isCancelled()));

  const restoreBackdrop = mountThemeAndBackdrop(puzzle);
  const activeTransport = transport ?? LocalStorageAdapter();
  const reviewActive = review !== null ? Boolean(review) : isReviewMode();
  const activeTelemetry = telemetry ?? createTelemetryRing({ enabled: reviewActive });
  const shouldFreezeState = freezeState !== null
    ? Boolean(freezeState)
    : (activeTelemetry.isEnabled() || reviewActive || (typeof process !== 'undefined' && Boolean(process.env?.NODE_TEST_CONTEXT)));

  const dom = createShellDom(root);
  dom.switcher.hidden = true;
  dom.switcher.innerHTML = '';

  function setSaveStatus(message = '', { tone = 'error', actionButton = null } = {}) {
    const clean = String(message || '').trim();
    dom.saveStatusEl.innerHTML = '';
    if (!clean) {
      dom.saveStatusEl.dataset.empty = 'true';
      delete dom.saveStatusEl.dataset.tone;
      return;
    }
    dom.saveStatusEl.dataset.tone = tone;
    dom.saveStatusEl.dataset.empty = 'false';
    if (actionButton) {
      const msgSpan = document.createElement('span');
      msgSpan.textContent = clean;
      dom.saveStatusEl.append(msgSpan, actionButton);
    } else {
      dom.saveStatusEl.textContent = clean;
    }
  }

  function syncFallbackStatus() {
    if (typeof activeTransport.isUsingFallback === 'function' && activeTransport.isUsingFallback()) {
      setSaveStatus('Browser storage unavailable; progress is saved for this tab only.');
    }
  }

  const motionQuery =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
  let reducedMotion = Boolean(motionQuery?.matches);

  function applyReducedMotion(nextValue) {
    reducedMotion = Boolean(nextValue);
    root.dataset.reducedMotion = String(reducedMotion);
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.dataset.reducedMotion = String(reducedMotion);
    }
    activeTelemetry.setContext({
      viewport: getViewportSize(),
      reducedMotion,
    });
  }

  applyReducedMotion(reducedMotion);

  if (activeTelemetry.isEnabled()) {
    dom.reviewFooter.hidden = false;
  }

  function resetHomeTelemetry() {
    activeTelemetry.resetRunClock(generateSessionId());
    activeTelemetry.setRunState({
      elapsedOffsetMs: 0,
      elapsedProvider: () => 0,
      practiceReplay: false,
    });
    activeTelemetry.setContext({
      puzzleId: null,
      puzzleSlug: null,
      packId: null,
      theme: 'light',
      backdrop: null,
      solutionMode: null,
      undoPolicy: null,
      resetPolicy: null,
      requireDurableSave: false,
      getElapsedMs: () => 0,
      viewport: getViewportSize(),
      reducedMotion,
    });
  }

  if (!puzzle || !pack) {
    root.style.removeProperty('max-width');
    dom.homeBtn.hidden = true;
    dom.resetBtn.hidden = true;
    dom.resetBtn.disabled = true;
    dom.undoBtn.hidden = true;
    dom.undoBtn.disabled = true;
    dom.hintBtn.hidden = true;
    dom.hintBtn.disabled = true;
    dom.helpBtn.hidden = true;
    dom.helpBtn.disabled = true;

    const onEmptyMotionChange = (event) => {
      if (isAborted()) return;
      applyReducedMotion(event.matches);
    };
    let removeHubOpener;
    let removeLab;
    const cleanupHome = ({ restoreThemeBackdrop = true } = {}) => {
      removeHubOpener?.();
      removeLab?.();
      if (restoreThemeBackdrop) restoreBackdrop();
      if (motionQuery) {
        if (typeof motionQuery.removeEventListener === 'function') {
          motionQuery.removeEventListener('change', onEmptyMotionChange);
        } else if (typeof motionQuery.removeListener === 'function') {
          motionQuery.removeListener(onEmptyMotionChange);
        }
      }
      if (typeof onDestroy === 'function') {
        try {
          onDestroy();
        } catch {
          // Ignore teardown errors
        }
      }
    };

    const hasAssignments = Array.isArray(assignments) && assignments.length > 0;
    if (!hasAssignments) {
      const isPortalError = Boolean(bridgeFailureReason);
      const isZeroRoundsStandalone = !isPortalError && (
        zeroRounds === true || (Array.isArray(hubPuzzles) && hubPuzzles.length > 0)
      );
      dom.titleEl.textContent = 'Daily Cyber Puzzles';
      if (isPortalError) {
        dom.packBadge.textContent = 'Portal unreachable';
        dom.rolePromptEl.textContent =
          "Couldn't reach your class portal. Check your connection and try again.";
      } else {
        dom.packBadge.textContent = isZeroRoundsStandalone ? 'Portal launch required' : 'No puzzles active';
        dom.rolePromptEl.textContent = isZeroRoundsStandalone
          ? 'Open via your class portal link to load today\'s puzzles and save progress.'
          : 'Short daily security challenges will appear here once published.';
      }

      const emptyBox = document.createElement('div');
      emptyBox.className = 'daily-empty-state';
      if (isPortalError) {
        emptyBox.dataset.portalError = String(bridgeFailureReason);
      }
      const p = document.createElement('p');
      if (isPortalError) {
        p.textContent =
          "Couldn't reach your class portal to load today's puzzles. Try again or reload your class portal page.";
      } else {
        p.textContent = isZeroRoundsStandalone
          ? 'Open via your class portal link to load today\'s daily puzzles.'
          : 'No daily puzzles are currently registered in this hub. Add a puzzle to the registry or open a review fixture URL.';
      }
      emptyBox.append(p);
      if (isPortalError) {
        const retryBtn = document.createElement('button');
        retryBtn.type = 'button';
        retryBtn.className = 'daily-btn daily-btn-primary daily-portal-retry-btn';
        retryBtn.textContent = 'Reload / Try again';
        retryBtn.addEventListener('click', () => {
          if (typeof onRetry === 'function') {
            void onRetry();
          } else if (typeof window !== 'undefined' && typeof window.location?.reload === 'function') {
            window.location.reload();
          }
        });
        emptyBox.append(retryBtn);
      }
      dom.playfield.append(emptyBox);
      resetHomeTelemetry();
      activeTelemetry.record('loaded', {
        empty: true,
        bridgeFailureReason: bridgeFailureReason || null,
      });
    } else {
      sanitizeSvgIntoSlot(dom.iconSlot, HUB_ICON_SVG);
      dom.titleEl.textContent = 'Daily Cyber Puzzles';
      dom.rolePromptEl.textContent =
        'Three short cybersecurity challenges each day — play today’s mix or preview upcoming days.';

      let homeProfile = providedProfile;
      if (!homeProfile) {
        try {
          if (typeof activeTransport.bootstrap === 'function') {
            homeProfile = await activeTransport.bootstrap({ resetProfile: Boolean(resetOnLoad) });
          } else {
            homeProfile = await activeTransport.loadProfile();
          }
          if (isAborted()) {
            cleanupHome({ restoreThemeBackdrop: !isCancelled?.() });
            return {
              getState: () => null,
              dispatch: async () => null,
              flushPendingSaves: async () => null,
              isReducedMotion: () => reducedMotion,
              destroy() {},
            };
          }
          syncFallbackStatus();
        } catch {
          if (isAborted()) {
            cleanupHome({ restoreThemeBackdrop: !isCancelled?.() });
            return {
              getState: () => null,
              dispatch: async () => null,
              flushPendingSaves: async () => null,
              isReducedMotion: () => reducedMotion,
              destroy() {},
            };
          }
          homeProfile = createEmptyProfile(activeTransport.sessionId);
        }
      }
      if (isAborted()) {
        cleanupHome({ restoreThemeBackdrop: !isCancelled?.() });
        return {
          getState: () => null,
          dispatch: async () => null,
          flushPendingSaves: async () => null,
          isReducedMotion: () => reducedMotion,
          destroy() {},
        };
      }

      const puzzlesList = Array.isArray(hubPuzzles) && hubPuzzles.length > 0
        ? hubPuzzles
        : [...new Map(assignments.map((a) => [a.puzzleSlug ?? a.puzzleId, a.item]).filter(([k, v]) => k && v)).values()];

      let currentActiveDateKey = activeDateKey || actualTodayKey || todayKey;
      const syncHomeView = (dateKey) => {
        currentActiveDateKey = dateKey;
        const simulated = Boolean(actualTodayKey && dateKey !== actualTodayKey);
        dom.packBadge.textContent = simulated ? `Pretend Day · ${dateKey}` : `Active Date · ${dateKey}`;
        renderDailyHome({
          container: dom.playfield,
          puzzles: puzzlesList,
          assignments,
          profile: homeProfile,
          activeDateKey: dateKey,
          actualTodayKey: actualTodayKey || todayKey,
          review: reviewActive,
          sanitizeSvgIntoSlot,
          onSelectDate: (nextDateKey) => {
            if (typeof onSelectDate === 'function') onSelectDate(nextDateKey);
            syncHomeView(nextDateKey);
          },
          onLaunchPuzzle: (slug, packId) => {
            if (typeof onLaunchPuzzle === 'function') {
              onLaunchPuzzle(slug, packId);
            } else if (typeof window !== 'undefined') {
              const nextParams = new URLSearchParams();
              nextParams.set('puzzle', slug);
              if (packId) nextParams.set('pack', packId);
              if (reviewActive) {
                const current = new URLSearchParams(window.location.search);
                nextParams.set('review', '1');
                for (const paramKey of ['date', 'transport', 'session']) {
                  const val = current.get(paramKey);
                  if (val && (paramKey !== 'date' || parseDateKey(val) !== null)) {
                    nextParams.set(paramKey, val);
                  }
                }
              }
              window.location.search = nextParams.toString();
            }
          },
        });
      };

      syncHomeView(currentActiveDateKey);
      removeLab = installLab(root, motionQuery, { transport: activeTransport });
      removeHubOpener = installHubOpener(root, reviewActive, motionQuery);
      resetHomeTelemetry();
      activeTelemetry.record('loaded', { empty: false });
    }

    dom.exportTraceBtn.addEventListener('click', () => {
      const json = activeTelemetry.toJSON({ empty: !hasAssignments });
      dom.traceOutput.textContent = json;
      dom.traceOutput.hidden = false;
      triggerJsonDownload(hasAssignments ? 'daily-trace-home.json' : 'daily-trace-empty.json', json);
    });

    if (motionQuery) {
      if (typeof motionQuery.addEventListener === 'function') {
        motionQuery.addEventListener('change', onEmptyMotionChange);
      } else if (typeof motionQuery.addListener === 'function') {
        motionQuery.addListener(onEmptyMotionChange);
      }
    }

    return {
      getState: () => null,
      dispatch: async () => null,
      flushPendingSaves: async () => null,
      isReducedMotion: () => reducedMotion,
      destroy() {
        destroyed = true;
        cleanupHome({ restoreThemeBackdrop: true });
      },
    };
  }

  dom.homeBtn.hidden = false;
  dom.homeBtn.closest('.daily-header').classList.add('workbench');
  dom.homeBtn.href = buildHomeHref(reviewActive);
  dom.homeBtn.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    void goHome();
  });
  dom.solveHomeBtn.addEventListener('click', () => {
    void goHome();
  });

  const engine = assertEngineContract(puzzle.engine, puzzle.slug);
  const renderPlayfield = puzzle.renderPlayfield;
  const updatePlayfield = typeof puzzle.updatePlayfield === 'function'
    ? puzzle.updatePlayfield
    : (typeof renderPlayfield?.update === 'function' ? renderPlayfield.update : null);
  const unmountPlayfield = typeof puzzle.unmountPlayfield === 'function'
    ? puzzle.unmountPlayfield
    : (typeof renderPlayfield?.unmount === 'function' ? renderPlayfield.unmount : null);

  if (typeof renderPlayfield !== 'function') {
    throw new TypeError(`Puzzle "${puzzle.slug}" requires a renderPlayfield(container, view, ctx) function`);
  }

  const artLoadPromise = puzzle.artUrl ? loadPuzzleArt(puzzle.slug, puzzle.artUrl) : null;

  const undoPolicy = puzzle.undoPolicy ?? 'shell';
  if (!UNDO_POLICIES.includes(undoPolicy)) {
    throw new TypeError(`Puzzle "${puzzle.slug}" has invalid undoPolicy "${undoPolicy}"`);
  }
  const resetPolicy = puzzle.resetPolicy ?? 'free';
  if (!RESET_POLICIES.includes(resetPolicy)) {
    throw new TypeError(`Puzzle "${puzzle.slug}" has invalid resetPolicy "${resetPolicy}"`);
  }
  const hintPlacement = puzzle.hintPlacement ?? 'shell';
  if (!HINT_PLACEMENTS.includes(hintPlacement)) {
    throw new TypeError(`Puzzle "${puzzle.slug}" has invalid hintPlacement "${hintPlacement}"`);
  }

  if (Number.isFinite(puzzle.layout?.maxWidthPx) && puzzle.layout.maxWidthPx > 0) {
    root.style.maxWidth = `${puzzle.layout.maxWidthPx}px`;
  } else {
    root.style.removeProperty('max-width');
  }

  sanitizeSvgIntoSlot(dom.iconSlot, puzzle.iconSvg ?? null);

  function maybeFreeze(nextState) {
    return shouldFreezeState ? deepFreeze(nextState) : nextState;
  }

  dom.titleEl.textContent = puzzle.title;
  dom.rolePromptEl.textContent = puzzle.rolePrompt;
  dom.packBadge.textContent = pack.date ? `${pack.label ?? pack.id} · ${pack.date}` : (pack.label ?? pack.id);
  if (puzzle.supportsHint === false) {
    dom.hintBtn.hidden = true;
  }
  if (undoPolicy === 'none') {
    dom.undoBtn.hidden = true;
    dom.undoBtn.disabled = true;
  }
  if (resetPolicy === 'none') {
    dom.resetBtn.hidden = true;
    dom.resetBtn.disabled = true;
  }

  const key = assignmentKey(puzzle.id, pack.id);
  const packRev = pack.rev ?? pack.packRev ?? null;

  if (resetOnLoad && activeTelemetry.isEnabled()) {
    activeTelemetry.clear();
    activeTelemetry.setContext({
      viewport: getViewportSize(),
      reducedMotion,
    });
  }

  let initialProfile = providedProfile;
  try {
    if (initialProfile && alreadyBootstrappedKey === key) {
      // Already bootstrapped in a single call by bootDailyHub
    } else if (typeof activeTransport.bootstrap === 'function') {
      initialProfile = await activeTransport.bootstrap({
        puzzleId: puzzle.id,
        packId: pack.id,
        markSeen: true,
        clearSnapshot: Boolean(resetOnLoad),
        resetProfile: Boolean(resetOnLoad),
      });
    } else {
      if (resetOnLoad && typeof activeTransport.resetProfile === 'function') {
        await activeTransport.resetProfile();
      } else if (resetOnLoad) {
        await activeTransport.clearSnapshot(puzzle.id, pack.id);
      }
      initialProfile = await activeTransport.loadProfile();
      await activeTransport.markSeen(puzzle.id, pack.id);
    }
    syncFallbackStatus();
  } catch {
    initialProfile = initialProfile ?? createEmptyProfile(activeTransport.sessionId);
    setSaveStatus('Offline or storage error — playing locally without saved sync.');
  }
  if (isAborted()) {
    if (!isCancelled?.()) restoreBackdrop();
    return {
      getState: () => null,
      getResult: () => null,
      dispatch: async () => null,
      retrySave: async () => false,
      flushPendingSaves: async () => null,
      isReducedMotion: () => reducedMotion,
      isPracticeReplay: () => false,
      isTamperedBlocked: () => false,
      isCompletionRecorded: () => false,
      destroy() {},
    };
  }

  const rawExistingSnapshot = resetOnLoad ? null : (initialProfile?.snapshotsByKey?.[key] ?? null);
  const rawCompletedEntry = resetOnLoad ? null : (initialProfile?.completedById?.[key] ?? null);

  let isPracticeReplay = false;
  let tamperedSnapshotBlocked = false;

  let existingSnapshot = null;
  let completedEntry = null;
  if (!resetOnLoad) {
    const hasExistingSnapshot = rawExistingSnapshot !== null && rawExistingSnapshot !== undefined;
    if (!reviewActive && startFresh && puzzle.requireDurableSave === true && (hasExistingSnapshot || rawCompletedEntry)) {
      isPracticeReplay = true;
      setSaveStatus('Practice mode — original saved progress is preserved.', { tone: 'info' });
    } else if (!startFresh) {
      existingSnapshot = rawExistingSnapshot;
      completedEntry = rawCompletedEntry;
    }
  }

  const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  let state;
  let undoStack = [];
  let actionCount = 0;
  let undoCount = 0;
  let hintCount = 0;
  let resetCount = 0;
  let runId = generateSessionId();
  let accumulatedElapsedMs = 0;
  let activeSegmentStartMs = nowMs();
  let isPageHidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
  let isOpenerOpen = false;
  let openerClosedDuringSession = false;
  let completionRecorded = false;
  let lossRecorded = false;
  let abandonRecorded = false;
  let restoredFromSnapshot = false;
  let restoredFromCompletion = false;
  let completedResultOverride = null;
  let hasInteracted = false;
  let firstActionLogged = false;
  let hasMountedInitialView = false;
  let prevView = null;
  let activeHint = null;
  let stopVictory;
  let inFlightCompletionSave = null;
  let inFlightSnapshotSave = null;

  let isInFlight = false;
  function isClockPaused() {
    return isPageHidden || isOpenerOpen || isInFlight;
  }

  function currentElapsedMs() {
    const activeDelta = isClockPaused() ? 0 : Math.max(0, nowMs() - activeSegmentStartMs);
    return Math.max(0, Math.round(accumulatedElapsedMs + activeDelta));
  }

  function pauseActiveClock() {
    if (!isClockPaused()) {
      const now = nowMs();
      accumulatedElapsedMs = Math.max(0, Math.round(accumulatedElapsedMs + Math.max(0, now - activeSegmentStartMs)));
      activeSegmentStartMs = now;
    }
  }

  function resumeActiveClockIfUnpaused() {
    if (!isClockPaused()) {
      activeSegmentStartMs = nowMs();
    }
  }

  function syncTelemetryRunState() {
    if (typeof activeTelemetry.setRunState === 'function') {
      activeTelemetry.setRunState({
        runId,
        firstActionRecorded: firstActionLogged,
        elapsedOffsetMs: accumulatedElapsedMs,
        elapsedProvider: currentElapsedMs,
        practiceReplay: Boolean(isPracticeReplay),
      });
    }
  }

  function syncAccumulatedElapsedFloorFromTelemetry(targetRunId) {
    if (typeof activeTelemetry.getEvents !== 'function' || !targetRunId) return;
    let maxPriorMs = 0;
    for (const ev of activeTelemetry.getEvents()) {
      if (ev && ev.runId === targetRunId && Number.isFinite(ev.elapsedMs)) {
        maxPriorMs = Math.max(maxPriorMs, Math.round(ev.elapsedMs));
      }
    }
    if (maxPriorMs > accumulatedElapsedMs) {
      accumulatedElapsedMs = maxPriorMs;
    }
  }

  function setHintText(text = '') {
    if (hintPlacement === 'inline') {
      dom.hintBanner.textContent = '';
      dom.hintBanner.dataset.empty = 'true';
      return;
    }
    const clean = String(text || '').trim();
    dom.hintBanner.textContent = clean;
    dom.hintBanner.dataset.empty = clean ? 'false' : 'true';
  }

  function availableHints() {
    if (Array.isArray(pack.hints)) return pack.hints;
    return [];
  }

  function getHintEntry(targetState, index) {
    if (index < 0) return null;
    let rawHint = null;
    if (typeof engine.getHint === 'function') {
      rawHint = engine.getHint(targetState, index);
    } else {
      const hints = availableHints();
      if (index < hints.length) {
        rawHint = hints[index];
      } else {
        const view = assertViewProjection(engine.getView(targetState));
        if (typeof view.nextHint === 'string') {
          rawHint = view.nextHint;
        }
      }
    }
    if (!rawHint) return null;
    if (typeof rawHint === 'object' && typeof rawHint.text === 'string') {
      const clean = rawHint.text.trim();
      return clean ? { text: clean, target: rawHint.target ?? null } : null;
    }
    const clean = String(rawHint).trim();
    if (!clean) return null;
    const target = typeof engine.getHintTarget === 'function' ? engine.getHintTarget(targetState, index) : null;
    return { text: clean, target: target ?? null };
  }

  async function clearSnapshotSafe({ requireDurable = Boolean(puzzle.requireDurableSave) } = {}) {
    if (isPracticeReplay) return true;
    try {
      await activeTransport.clearSnapshot(puzzle.id, pack.id, { requireDurable });
      setSaveStatus('');
      syncFallbackStatus();
      return true;
    } catch {
      setSaveStatus('Could not clear remote snapshot; continuing locally.');
      return false;
    }
  }

  function handleRestoreFailure(reason) {
    activeTelemetry.record('restore_failed', {
      puzzleId: puzzle.id,
      packId: pack.id,
      reason,
      tamperedBlocked: puzzle.requireDurableSave === true,
    });
    state = maybeFreeze(engine.init(pack, null));
    if (puzzle.requireDurableSave === true) {
      tamperedSnapshotBlocked = true;
      const practiceBtn = makeButton('daily-tampered-practice-btn', 'Replay (Practice)', false);
      practiceBtn.addEventListener('click', () => {
        void enqueue(async () => {
          tamperedSnapshotBlocked = false;
          startFreshPracticeReplay();
          setSaveStatus('Practice Replay — original saved run preserved.', { tone: 'info' });
          await refreshChrome({ effects: ['reset'] });
        });
      });
      setSaveStatus(
        'Saved run could not be verified — use Replay (Practice) to play unranked.',
        { tone: 'error', actionButton: practiceBtn },
      );
    } else {
      clearSnapshotSafe().catch(() => {});
    }
  }

  // Restore snapshot or completed state safely
  if (existingSnapshot !== null && existingSnapshot !== undefined) {
    const validEnvelope =
      typeof existingSnapshot === 'object' &&
      !Array.isArray(existingSnapshot) &&
      Boolean(existingSnapshot.state) &&
      typeof existingSnapshot.state === 'object';
    if (!validEnvelope) {
      handleRestoreFailure('malformed_snapshot');
    } else {
      const snapshotPackRev = existingSnapshot.packRev ?? null;
      const revMismatch = snapshotPackRev !== null && packRev !== null && String(snapshotPackRev) !== String(packRev);
      if (revMismatch) {
        handleRestoreFailure('pack_rev_mismatch');
      } else {
        try {
          state = maybeFreeze(engine.init(pack, existingSnapshot.state));
          assertResultShape(engine.getResult(state));
          assertViewProjection(engine.getView(state));
          restoredFromSnapshot = true;
          const shellMeta = existingSnapshot.shell;
          if (shellMeta && typeof shellMeta === 'object') {
            if (typeof shellMeta.runId === 'string' && shellMeta.runId.trim()) {
              runId = shellMeta.runId.trim();
            }
            if (typeof shellMeta.firstActionLogged === 'boolean') {
              firstActionLogged = shellMeta.firstActionLogged;
            }
            if (Number.isFinite(shellMeta.actionCount)) actionCount = Math.max(0, Math.round(shellMeta.actionCount));
            if (Number.isFinite(shellMeta.undoCount)) undoCount = Math.max(0, Math.round(shellMeta.undoCount));
            if (Number.isFinite(shellMeta.hintCount)) hintCount = Math.max(0, Math.round(shellMeta.hintCount));
            if (Number.isFinite(shellMeta.resetCount)) resetCount = Math.max(0, Math.round(shellMeta.resetCount));
            if (Number.isFinite(shellMeta.elapsedMs)) accumulatedElapsedMs = Math.max(0, Math.round(shellMeta.elapsedMs));
            if (undoPolicy === 'shell' && Array.isArray(shellMeta.undoStack)) {
              undoStack = shellMeta.undoStack.map((item) => maybeFreeze(item));
            }
          }
          if (actionCount > 0) {
            firstActionLogged = true;
            hasInteracted = true;
          } else if (hintCount > 0 || undoCount > 0) {
            hasInteracted = true;
          }
          syncTelemetryRunState();
          if (hintCount > 0) {
            const lastHint = getHintEntry(state, hintCount - 1);
            if (lastHint) {
              setHintText(lastHint.text);
              activeHint = lastHint;
            }
          }
        } catch (error) {
          handleRestoreFailure(error?.message ? String(error.message).slice(0, 60) : 'init_error');
        }
      }
    }
  } else if (completedEntry) {
    restoredFromCompletion = true;
    completionRecorded = true;
    if (typeof completedEntry.lastRunId === 'string' && completedEntry.lastRunId.trim()) {
      runId = completedEntry.lastRunId.trim();
    }
    actionCount = Number.isFinite(completedEntry.actionCount) ? completedEntry.actionCount : 0;
    undoCount = Number.isFinite(completedEntry.undoCount) ? completedEntry.undoCount : 0;
    hintCount = Number.isFinite(completedEntry.hintCount) ? completedEntry.hintCount : 0;
    resetCount = Number.isFinite(completedEntry.resetCount) ? completedEntry.resetCount : 0;
    accumulatedElapsedMs = Number.isFinite(completedEntry.durationMs) ? completedEntry.durationMs : 0;
    firstActionLogged = actionCount > 0;
    syncTelemetryRunState();

    let restoredSolvedState = null;
    if (completedEntry.finalState) {
      try {
        const candidate = maybeFreeze(engine.init(pack, completedEntry.finalState));
        const res = assertResultShape(engine.getResult(candidate));
        assertViewProjection(engine.getView(candidate));
        if (res.complete) restoredSolvedState = candidate;
      } catch {
        restoredSolvedState = null;
      }
    }
    if (restoredSolvedState) {
      state = restoredSolvedState;
    } else {
      state = maybeFreeze(engine.init(pack, null));
      completedResultOverride = {
        complete: true,
        solved: Boolean(completedEntry.solved),
        score: Number.isFinite(completedEntry.lastScore) ? completedEntry.lastScore : completedEntry.score,
        par: completedEntry.par ?? pack.par,
        metricLabel: completedEntry.metricLabel ?? 'moves',
        shareStrip: completedEntry.shareStrip ?? '',
        takeaway: completedEntry.takeaway ?? pack.takeaway ?? '',
        apConnection: completedEntry.apConnection ?? pack.apConnection ?? '',
      };
    }
  } else {
    state = maybeFreeze(engine.init(pack, null));
  }

  let currentResult = completedResultOverride ?? assertResultShape(engine.getResult(state));
  if (restoredFromSnapshot || restoredFromCompletion) {
    syncAccumulatedElapsedFloorFromTelemetry(runId);
    activeSegmentStartMs = nowMs();
  }
  activeTelemetry.resetRunClock(runId);
  syncTelemetryRunState();

  const SNAPSHOT_BUDGET_BYTES = SNAPSHOT_MAX_BYTES - 64;

  function buildSnapshotEnvelope(targetState = state, targetUndoStack = undoStack, targetActionCount = actionCount) {
    return {
      state: targetState,
      shell: {
        runId,
        firstActionLogged,
        actionCount: targetActionCount,
        undoCount,
        hintCount,
        resetCount,
        elapsedMs: currentElapsedMs(),
        undoStack: undoPolicy === 'shell' ? targetUndoStack : [],
      },
      packRev,
    };
  }

  function trimUndoStackToFit(targetState = state, targetUndoStack = undoStack, targetActionCount = actionCount) {
    const workingStack = undoPolicy === 'shell' ? [...targetUndoStack] : [];
    let envelope = buildSnapshotEnvelope(targetState, workingStack, targetActionCount);
    while (
      workingStack.length > 0 &&
      getSerializedByteLength(buildSnapshotEntry(puzzle.id, pack.id, envelope)) > SNAPSHOT_BUDGET_BYTES
    ) {
      workingStack.shift();
      envelope = buildSnapshotEnvelope(targetState, workingStack, targetActionCount);
    }
    return { envelope, trimmedStack: workingStack };
  }

  // Serialized async operation queue for dispatch / undo / reset / save / motion
  let opQueue = Promise.resolve();
  function enqueue(fn) {
    const run = opQueue.then(fn, fn);
    opQueue = run.catch(() => {});
    return run;
  }

  function recordTelemetryWithState(event, detail = {}, targetState = state) {
    const view = assertViewProjection(engine.getView(targetState));
    const progress = typeof engine.getProgress === 'function'
      ? sanitizeProgress(engine.getProgress(targetState))
      : null;
    return activeTelemetry.record(event, {
      ...detail,
      viewFingerprint: computeViewFingerprint(view, engine),
      ...(progress ? { progress } : {}),
    });
  }

  async function saveRunSnapshotSafe({ requireDurable = Boolean(puzzle.requireDurableSave) } = {}) {
    if (isPracticeReplay || tamperedSnapshotBlocked) return true;
    try {
      const { envelope, trimmedStack } = trimUndoStackToFit(state, undoStack, actionCount);
      undoStack = trimmedStack;
      await activeTransport.saveSnapshot(puzzle.id, pack.id, envelope, { requireDurable });
      if (!isAborted()) cue(dom.homeBtn.closest('.daily-header'), 'save');
      setSaveStatus('');
      syncFallbackStatus();
      return true;
    } catch (error) {
      recordTelemetryWithState('save_failed', {
        op: 'snapshot',
        errorCode: error?.code ?? 'SAVE_FAILED',
      });
      setSaveStatus('Save failed; keeping local progress and retrying on next move.');
      return false;
    }
  }

  function emitCompletionTelemetry(result, targetState = state, elapsedMs = currentElapsedMs()) {
    if (result.solved) {
      activeTelemetry.markSolved({
        puzzleId: puzzle.id,
        packId: pack.id,
        score: result.score,
        par: result.par,
      }, elapsedMs);
    } else if (result.complete && !lossRecorded) {
      lossRecorded = true;
      recordTelemetryWithState('loss', {
        ms: elapsedMs,
        score: result.score,
        par: result.par,
      }, targetState);
    }
  }

  async function finalizeCompletion(result, {
    targetState = state,
    targetActionCount = actionCount,
    throwOnError = false,
    requireDurable = Boolean(puzzle.requireDurableSave),
    emitTelemetry = true,
  } = {}) {
    if (completionRecorded) return true;
    if (isPracticeReplay) {
      if (emitTelemetry) {
        emitCompletionTelemetry(result, targetState);
      }
      completionRecorded = true;
      return true;
    }
    try {
      await activeTransport.recordCompletion({
        runId,
        puzzleId: puzzle.id,
        packId: pack.id,
        completedDate: activeDateKey,
        solved: result.solved,
        par: result.par,
        score: result.score,
        metricLabel: result.metricLabel,
        durationMs: currentElapsedMs(),
        actionCount: targetActionCount,
        undoCount,
        hintCount,
        resetCount,
        packRev,
        shareStrip: formatShareStrip(result.shareStrip, { hintsUsed: hintCount }),
        takeaway: result.takeaway,
        apConnection: result.apConnection,
        finalState: targetState,
      }, { requireDurable });
      if (emitTelemetry) {
        emitCompletionTelemetry(result, targetState);
      }
      completionRecorded = true;
      setSaveStatus('');
      syncFallbackStatus();
      return true;
    } catch (error) {
      completionRecorded = false;
      recordTelemetryWithState('save_failed', {
        op: 'completion',
        errorCode: error?.code ?? 'SAVE_FAILED',
      }, targetState);
      if (throwOnError) {
        throw error;
      }
      if (emitTelemetry) {
        emitCompletionTelemetry(result, targetState);
      }
      setSaveStatus('Completion save failed; tap Next Daily or Retry to resend.');
      return false;
    }
  }

  function trackBackgroundSnapshotSave(promise) {
    inFlightSnapshotSave = promise;
    promise.finally(() => {
      if (inFlightSnapshotSave === promise) {
        inFlightSnapshotSave = null;
      }
    });
    return Promise.race([promise, yieldMacrotask()]);
  }

  function trackBackgroundCompletionSave(promise) {
    inFlightCompletionSave = promise;
    promise.finally(() => {
      if (inFlightCompletionSave === promise) {
        inFlightCompletionSave = null;
      }
    });
    return Promise.race([promise, yieldMacrotask()]);
  }

  activeTelemetry.setContext({
    puzzleId: puzzle.id,
    puzzleSlug: puzzle.slug,
    packId: pack.id,
    theme: puzzle.theme ?? 'light',
    backdrop: puzzle.backdrop ?? null,
    solutionMode: puzzle.solutionMode ?? 'unique-solution',
    undoPolicy,
    resetPolicy,
    requireDurableSave: Boolean(puzzle.requireDurableSave),
    viewport: getViewportSize(),
    reducedMotion,
  });

  recordTelemetryWithState('loaded', {
    puzzleId: puzzle.id,
    packId: pack.id,
    resetOnLoad: Boolean(resetOnLoad),
    restoredFromCompletion,
    ...(isPracticeReplay ? { practiceReplay: true } : {}),
  });
  if (restoredFromSnapshot) {
    recordTelemetryWithState('reload_restored', {
      puzzleId: puzzle.id,
      packId: pack.id,
      elapsedMs: accumulatedElapsedMs,
      actionCount,
    });
  }

  function computeCanUndo(view) {
    if (tamperedSnapshotBlocked || currentResult.complete) return false;
    if (undoPolicy === 'none' || view.canUndo === false) return false;
    if (undoPolicy === 'engine') return view.canUndo === true;
    return undoStack.length > 0 || view.canUndo === true;
  }

  function trackFromPlayfield(event, detail = {}) {
    return recordTelemetryWithState(event, detail);
  }

  function requestSave() {
    return enqueue(async () => {
      if (isPracticeReplay || tamperedSnapshotBlocked) return true;
      if (currentResult.complete) {
        return finalizeCompletion(currentResult);
      }
      return saveRunSnapshotSafe();
    });
  }

  function syncResetButtonChrome() {
    if (resetPolicy === 'none') {
      dom.resetBtn.hidden = true;
      dom.resetBtn.disabled = true;
      return;
    }
    if (resetPolicy === 'preserve-irreversible') {
      if (!currentResult.complete) {
        dom.resetBtn.hidden = true;
        dom.resetBtn.disabled = true;
        dom.resetBtn.title = 'Probes locked for this run';
      } else {
        dom.resetBtn.hidden = false;
        dom.resetBtn.disabled = tamperedSnapshotBlocked;
        dom.resetBtn.textContent = 'Replay (Practice)';
        dom.resetBtn.title = '';
      }
      return;
    }
    dom.resetBtn.hidden = false;
    dom.resetBtn.disabled = tamperedSnapshotBlocked;
    dom.resetBtn.textContent = 'Reset';
    dom.resetBtn.title = '';
  }

  function updateOpener(spec) {
    return updateOpenerScenesDom(dom, spec, { reducedMotion });
  }

  async function refreshChrome(outcome = null, { moveFocusOnComplete = false } = {}) {
    if (isAborted()) return null;
    currentResult = completedResultOverride ?? assertResultShape(engine.getResult(state));
    const view = assertViewProjection(engine.getView(state));

    syncResetButtonChrome();
    if (undoPolicy === 'none') {
      dom.undoBtn.hidden = true;
      dom.undoBtn.disabled = true;
    } else {
      dom.undoBtn.hidden = false;
      dom.undoBtn.disabled = !computeCanUndo(view);
    }

    const hints = availableHints();
    const hasEngineHint = typeof engine.getHint === 'function';
    const hasMoreHints = hasEngineHint || hintCount < hints.length || typeof view.nextHint === 'string';
    dom.hintBtn.disabled = tamperedSnapshotBlocked || currentResult.complete || !hasMoreHints;

    const capturedFocus = capturePlayfieldFocus(dom.playfield);
    const ctx = {
      dispatch,
      reducedMotion,
      puzzle,
      pack,
      complete: currentResult.complete || tamperedSnapshotBlocked,
      tamperedBlocked: tamperedSnapshotBlocked,
      isPracticeReplay,
      effects: Array.isArray(outcome?.effects) ? outcome.effects : [],
      prevView,
      activeHint,
      track: trackFromPlayfield,
      requestSave,
      updateOpener,
    };

    if (hasMountedInitialView && typeof updatePlayfield === 'function') {
      await updatePlayfield(dom.playfield, view, ctx);
    } else {
      await renderPlayfield(dom.playfield, view, ctx);
      hasMountedInitialView = true;
    }
    if (isAborted()) return null;

    prevView = view;

    if (currentResult.complete) {
      const wasPostSolveHidden = dom.postSolve.hidden;
      decorateReport(dom, puzzle, currentResult, { hintsUsed: hintCount });
      dom.postSolve.dataset.solved = String(Boolean(currentResult.solved));
      dom.postSolve.dataset.practice = String(Boolean(isPracticeReplay));
      dom.practiceBadge.hidden = !isPracticeReplay;
      dom.solveTitle.textContent = currentResult.solved ? 'Puzzle Solved' : 'Run Complete';
      dom.parEl.textContent = formatParComparison(currentResult, { hintsUsed: hintCount });
      dom.takeawayEl.textContent = currentResult.takeaway;
      dom.shareStripEl.textContent = formatShareStrip(currentResult.shareStrip, { hintsUsed: hintCount });

      if (currentResult.apConnection && currentResult.apConnection.trim()) {
        dom.apCard.hidden = false;
        dom.apText.textContent = currentResult.apConnection;
        if (dom.apMission && dom.apMissionText) {
          if (currentResult.solved) {
            dom.apMissionText.textContent = getPostSolveNudge(puzzle.title);
            dom.apMission.hidden = false;
          } else {
            dom.apMission.hidden = true;
          }
        }
        if (wasPostSolveHidden) {
          dom.apCard.open = true;
        }
      } else {
        dom.apCard.hidden = true;
        dom.apCard.open = false;
        if (dom.apMission) dom.apMission.hidden = true;
      }

      const samePuzzleAll = (Array.isArray(assignments) ? assignments : []).filter(
        (a) => a.puzzleId === puzzle.id || a.puzzleSlug === puzzle.slug,
      );
      const samePuzzleRounds = filterAssignmentsToDailyWindow(
        samePuzzleAll,
        hubPuzzles,
        todayKey,
        initialProfile,
        { review: reviewActive },
      );
      dom.moreSameBtn.hidden = samePuzzleRounds.length <= 1;
      dom.nextBtn.disabled = assignments.length === 0 && typeof onNextDaily !== 'function';

      for (const extra of dom.postSolve.querySelectorAll('[data-puzzle-result-extra="true"]')) {
        extra.remove();
      }
      if (typeof puzzle.renderResult === 'function') {
        puzzle.renderResult(dom.postSolve, currentResult, ctx);
      }

      dom.postSolve.hidden = false;

      if (moveFocusOnComplete) {
        const scroll = () => {
          dom.postSolve.scrollIntoView?.({
            behavior: reducedMotion ? 'auto' : 'smooth',
            block: 'nearest',
          });
        };
        if (currentResult.solved && !reviewActive && !isPracticeReplay) {
          if (!rawCompletedEntry?.solved) onNewSolve?.(puzzle.slug, pack.id);
          if (!reducedMotion) {
            if (artLoadPromise && !getPuzzleArt(puzzle.slug)) {
              await artLoadPromise;
              if (isAborted()) return null;
            }
            stopVictory = celebrate(dom, puzzle.slug, scroll);
          }
        } else if (!currentResult.solved) {
          cue(dom.postSolve, 'reject');
        }
        if (!stopVictory) scroll();
        if (typeof dom.nextBtn.focus === 'function') {
          dom.nextBtn.focus({ preventScroll: true });
        }
      }
    } else {
      stopVictory?.();
      stopVictory = null;
      dom.postSolve.hidden = true;
      dom.apCard.open = false;
      delete dom.postSolve.dataset.solved;
      delete dom.postSolve.dataset.practice;
      dom.practiceBadge.hidden = true;
      restorePlayfieldFocus(dom.playfield, capturedFocus);
    }

    return view;
  }

  function dispatch(action) {
    return enqueue(async () => {
      if (isAborted()) {
        return { state, accepted: false, effects: ['aborted'], telemetryEvent: null };
      }
      if (tamperedSnapshotBlocked) {
        const blocked = { state, accepted: false, effects: ['tampered-blocked'], telemetryEvent: null };
        cue(dom.playfield, 'reject');
        recordTelemetryWithState('action_rejected', {
          type: action?.type ?? 'action',
          reason: 'tampered_snapshot_blocked',
        });
        return blocked;
      }

      const wasComplete = currentResult.complete;
      const outcome = assertActionOutcome(engine.applyAction(state, action));
      const accepted = outcome.accepted !== undefined ? outcome.accepted : outcome.state !== state;

      if (accepted) {
        const isUndoableAction =
          outcome.undoable !== false &&
          action?.irreversible !== true &&
          outcome.irreversible !== true;
        const isDurableAction = !isPracticeReplay && Boolean(
          puzzle.requireDurableSave === true ||
          action?.irreversible === true ||
          outcome.irreversible === true,
        );
        const nextState = maybeFreeze(outcome.state);
        const rawNextUndoStack = undoPolicy === 'shell' && isUndoableAction
          ? [...undoStack, state]
          : [...undoStack];
        const nextActionCount = actionCount + 1;
        const nextResult = assertResultShape(engine.getResult(nextState));

        if (isDurableAction) {
          const { envelope, trimmedStack } = trimUndoStackToFit(nextState, rawNextUndoStack, nextActionCount);
          try {
            if (nextResult.complete) {
              await finalizeCompletion(nextResult, {
                targetState: nextState,
                targetActionCount: nextActionCount,
                throwOnError: true,
                requireDurable: isDurableAction,
                emitTelemetry: false,
              });
            } else {
              await activeTransport.saveSnapshot(puzzle.id, pack.id, envelope, {
                requireDurable: isDurableAction,
              });
              setSaveStatus('');
              syncFallbackStatus();
            }
          } catch (error) {
            recordTelemetryWithState('save_failed', {
              op: nextResult.complete ? 'completion' : 'snapshot',
              errorCode: error?.code ?? 'SAVE_FAILED',
              type: action?.type ?? 'action',
            });
            setSaveStatus('Save failed — action was not recorded. Check connection and try again.');
            const failOutcome = {
              ...outcome,
              state,
              accepted: false,
              saveFailed: true,
              effects: ['save-failed'],
            };
            await refreshChrome(failOutcome, { moveFocusOnComplete: false });
            return failOutcome;
          }
          undoStack = trimmedStack;
          state = nextState;
          completedResultOverride = null;
          actionCount = nextActionCount;
          hasInteracted = true;
          activeHint = null;
          setHintText('');
        } else {
          undoStack = rawNextUndoStack;
          state = nextState;
          completedResultOverride = null;
          actionCount = nextActionCount;
          hasInteracted = true;
          activeHint = null;
          setHintText('');
        }

        const nextView = assertViewProjection(engine.getView(state));
        if (!firstActionLogged) {
          const entry = activeTelemetry.markFirstAction({
            type: action?.type ?? 'action',
            viewFingerprint: computeViewFingerprint(nextView, engine),
          }, currentElapsedMs());
          if (entry || activeTelemetry.isEnabled() === false) {
            firstActionLogged = true;
          }
        }

        if (typeof outcome.telemetryEvent === 'string' && outcome.telemetryEvent) {
          recordTelemetryWithState(outcome.telemetryEvent, { type: action?.type ?? 'action' });
        } else if (outcome.telemetryEvent && typeof outcome.telemetryEvent === 'object') {
          recordTelemetryWithState(
            outcome.telemetryEvent.event || 'action',
            outcome.telemetryEvent.detail ?? { type: action?.type ?? 'action' },
          );
        } else {
          recordTelemetryWithState('action', { type: action?.type ?? 'action' });
        }

        // Render UI and start victory celebrations IMMEDIATELY before non-durable network saves
        await refreshChrome(outcome, { moveFocusOnComplete: !wasComplete && nextResult.complete });

        if (isDurableAction) {
          if (nextResult.complete) {
            emitCompletionTelemetry(nextResult, state);
          }
        } else if (nextResult.complete) {
          await trackBackgroundCompletionSave(
            finalizeCompletion(nextResult, { requireDurable: false }),
          );
        } else {
          await trackBackgroundSnapshotSave(
            saveRunSnapshotSafe({ requireDurable: false }),
          );
        }
      } else {
        cue(dom.playfield, 'reject');
        recordTelemetryWithState('action_rejected', {
          type: action?.type ?? 'action',
          reason: outcome.effects?.[0] ?? 'rejected',
        });
        await refreshChrome(outcome, { moveFocusOnComplete: false });
      }

      return { ...outcome, accepted };
    });
  }

  function onMotionMediaChange(event) {
    if (isAborted()) return;
    applyReducedMotion(event.matches);
    if (typeof puzzle.onReducedMotionChange === 'function') {
      puzzle.onReducedMotionChange(reducedMotion);
    }
    void enqueue(() => refreshChrome({ effects: ['reduced-motion-changed'] }));
  }

  if (motionQuery) {
    if (typeof motionQuery.addEventListener === 'function') {
      motionQuery.addEventListener('change', onMotionMediaChange);
    } else if (typeof motionQuery.addListener === 'function') {
      motionQuery.addListener(onMotionMediaChange);
    }
  }

  dom.undoBtn.addEventListener('click', () => {
    void enqueue(async () => {
      if (isAborted() || tamperedSnapshotBlocked || currentResult.complete || undoPolicy === 'none') return;
      const view = assertViewProjection(engine.getView(state));
      if (view.canUndo === false) return;
      cue(dom.undoBtn, 'undo');

      if (undoPolicy === 'shell' && undoStack.length > 0) {
        const popped = undoStack.pop();
        state = typeof engine.mergeUndoState === 'function'
          ? maybeFreeze(engine.mergeUndoState(state, popped))
          : popped;
        undoCount += 1;
        hasInteracted = true;
        activeHint = null;
        setHintText('');
        recordTelemetryWithState('undo', { actionCount, undoCount });
        await refreshChrome({ effects: ['undo'] });
        await trackBackgroundSnapshotSave(saveRunSnapshotSafe());
        return;
      }

      if (view.canUndo === true) {
        const outcome = assertActionOutcome(engine.applyAction(state, { type: 'UNDO' }));
        const accepted = outcome.accepted !== undefined ? outcome.accepted : outcome.state !== state;
        if (!accepted) {
          recordTelemetryWithState('action_rejected', { type: 'UNDO', reason: 'rejected' });
          await refreshChrome(outcome);
          return;
        }
        state = maybeFreeze(outcome.state);
        undoCount += 1;
        hasInteracted = true;
        activeHint = null;
        setHintText('');
        recordTelemetryWithState('undo', { actionCount, undoCount, delegated: true });
        await refreshChrome(outcome);
        await trackBackgroundSnapshotSave(saveRunSnapshotSafe());
      }
    });
  });

  function startFreshPracticeReplay() {
    isPracticeReplay = true;
    undoStack = [];
    actionCount = 0;
    undoCount = 0;
    hintCount = 0;
    resetCount += 1;
    completionRecorded = false;
    lossRecorded = false;
    abandonRecorded = false;
    completedResultOverride = null;
    firstActionLogged = false;
    hasInteracted = false;
    runId = generateSessionId();
    accumulatedElapsedMs = 0;
    activeSegmentStartMs = nowMs();
    isPageHidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
    setHintText('');
    activeHint = null;
    dom.copyStatusEl.textContent = '';
    setSaveStatus('Practice Replay — original saved score is preserved.', { tone: 'info' });
    state = maybeFreeze(engine.init(pack, null));
    activeTelemetry.resetRunClock(runId);
    syncTelemetryRunState();
    recordTelemetryWithState('reset', {
      puzzleId: puzzle.id,
      packId: pack.id,
      practiceReplay: true,
      resetCount,
    });
  }

  dom.resetBtn.addEventListener('click', () => {
    void enqueue(async () => {
      if (isAborted() || tamperedSnapshotBlocked || resetPolicy === 'none') return;
      cue(dom.playfield, 'reset');

      if (resetPolicy === 'preserve-irreversible') {
        if (!currentResult.complete) {
          return;
        }
        startFreshPracticeReplay();
        await refreshChrome({ effects: ['reset'] });
        return;
      }

      const resetOutcome = assertActionOutcome(engine.applyAction(state, { type: 'RESET' }));
      const engineHandledReset = resetOutcome.accepted !== undefined
        ? resetOutcome.accepted
        : resetOutcome.state !== state;

      if (engineHandledReset) {
        state = maybeFreeze(resetOutcome.state);
        undoStack = [];
        resetCount += 1;
        completedResultOverride = null;
        setHintText('');
        activeHint = null;
        dom.copyStatusEl.textContent = '';
        hasInteracted = true;
        recordTelemetryWithState('reset', {
          puzzleId: puzzle.id,
          packId: pack.id,
          preservedIrreversible: true,
          resetCount,
        });
        await refreshChrome(resetOutcome);
        await trackBackgroundSnapshotSave(saveRunSnapshotSafe());
        return;
      }

      undoStack = [];
      actionCount = 0;
      undoCount = 0;
      hintCount = 0;
      resetCount += 1;
      completionRecorded = false;
      lossRecorded = false;
      abandonRecorded = false;
      completedResultOverride = null;
      firstActionLogged = false;
      hasInteracted = false;
      runId = generateSessionId();
      accumulatedElapsedMs = 0;
      activeSegmentStartMs = nowMs();
      isPageHidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
      setHintText('');
      activeHint = null;
      dom.copyStatusEl.textContent = '';
      state = maybeFreeze(engine.init(pack, null));
      activeTelemetry.resetRunClock(runId);
      syncTelemetryRunState();
      recordTelemetryWithState('reset', { puzzleId: puzzle.id, packId: pack.id, resetCount });
      await refreshChrome({ effects: ['reset'] });
      await trackBackgroundSnapshotSave(clearSnapshotSafe());
    });
  });

  dom.hintBtn.addEventListener('click', () => {
    void enqueue(async () => {
      if (isAborted() || tamperedSnapshotBlocked || currentResult.complete) return;
      const hintEntry = getHintEntry(state, hintCount);
      if (!hintEntry) {
        dom.hintBtn.disabled = true;
        return;
      }
      hintCount += 1;
      activeHint = hintEntry;
      hasInteracted = true;
      setHintText(hintEntry.text);
      cue(dom.hintBanner.hidden ? dom.hintBtn : dom.hintBanner, 'hint');
      const targetIds = collectGenericTargetIds(hintEntry.target);
      recordTelemetryWithState('hint', {
        hintIndex: hintCount,
        targetIds,
      });
      await refreshChrome({ effects: ['hint'] });
      await trackBackgroundSnapshotSave(saveRunSnapshotSafe());
    });
  });

  dom.copyBtn.addEventListener('click', async () => {
    const shareText = formatShareStrip(currentResult.shareStrip, { hintsUsed: hintCount });
    const copied = await copyTextSafely(shareText, dom.shareStripEl);
    if (copied) cue(dom.shareStripEl, 'copy');
    dom.copyStatusEl.textContent = copied ? 'Copied!' : 'Select and press Ctrl+C';
  });

  async function navigateToAssignment(next, latestProfile) {
    if (typeof onNextDaily === 'function') {
      onNextDaily(next, latestProfile);
      return;
    }
    if (next && typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      params.set('puzzle', next.puzzleSlug ?? next.puzzleId);
      params.set('pack', next.packId);
      params.delete('reset');
      const nextKey = assignmentKey(next.puzzleId ?? next.puzzleSlug, next.packId);
      if (latestProfile?.completedById && Object.hasOwn(latestProfile.completedById, nextKey)) {
        params.set('fresh', '1');
      } else {
        params.delete('fresh');
      }
      window.location.search = params.toString();
    }
  }

  async function loadLatestProfileForNavigation() {
    await opQueue;
    if (inFlightSnapshotSave) {
      await inFlightSnapshotSave.catch(() => {});
    }
    if (inFlightCompletionSave) {
      await inFlightCompletionSave.catch(() => {});
    }
    if (currentResult.complete && !completionRecorded) {
      await finalizeCompletion(currentResult);
    }
    if (typeof activeTransport.flush === 'function') {
      await activeTransport.flush().catch(() => {});
    }
    let latestProfile = initialProfile;
    try {
      latestProfile = await activeTransport.loadProfile();
    } catch {
      // Fall back to cached profile
    }
    return latestProfile;
  }

  let navigatingHome = false;
  async function goHome() {
    if (navigatingHome || isAborted()) return;
    navigatingHome = true;
    try {
      const latestProfile = await loadLatestProfileForNavigation();
      if (isAborted()) return;
      if (typeof onNavigateHome === 'function') {
        onNavigateHome(latestProfile);
      } else if (typeof window !== 'undefined') {
        window.location.href = buildHomeHref(reviewActive);
      }
    } finally {
      navigatingHome = false;
    }
  }

  dom.nextBtn.addEventListener('click', async () => {
    if (isAborted()) return;
    const latestProfile = await loadLatestProfileForNavigation();
    if (isAborted()) return;
    const next = pickNextDailyOptionB(
      assignments,
      latestProfile,
      todayKey,
      puzzle,
      key,
      hubPuzzles,
      { review: reviewActive },
    );
    await navigateToAssignment(next, latestProfile);
  });

  dom.moreSameBtn.addEventListener('click', async () => {
    if (isAborted()) return;
    const latestProfile = await loadLatestProfileForNavigation();
    if (isAborted()) return;
    const next = pickMoreSameGame(
      assignments,
      latestProfile,
      todayKey,
      puzzle,
      key,
      hubPuzzles,
      { review: reviewActive },
    );
    await navigateToAssignment(next, latestProfile);
  });

  dom.exportTraceBtn.addEventListener('click', () => {
    const json = activeTelemetry.toJSON({ puzzleId: puzzle.id, packId: pack.id });
    dom.traceOutput.textContent = json;
    dom.traceOutput.hidden = false;
    triggerJsonDownload(`daily-trace-${puzzle.slug}-${pack.id}.json`, json);
  });

  function onVisibilityChange() {
    if (isAborted()) return;
    const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
    if (hidden && !isPageHidden) {
      pauseActiveClock();
      isPageHidden = true;
      recordTelemetryWithState('visibilitychange', { visible: false, elapsedMs: accumulatedElapsedMs });
      if (hasInteracted && !currentResult.complete && !isPracticeReplay && !tamperedSnapshotBlocked) {
        void enqueue(() => saveRunSnapshotSafe()).finally(() => {
          if (typeof activeTransport.flush === 'function') {
            void activeTransport.flush({ keepalive: true }).catch(() => {});
          }
        });
      } else if (!currentResult.complete && !isPracticeReplay && typeof activeTransport.flush === 'function') {
        void activeTransport.flush({ keepalive: true }).catch(() => {});
      }
    } else if (!hidden && isPageHidden) {
      isPageHidden = false;
      resumeActiveClockIfUnpaused();
      recordTelemetryWithState('visibilitychange', { visible: true, elapsedMs: accumulatedElapsedMs });
    }
  }

  function onPageHide() {
    if (isAborted()) return;
    if (!isPageHidden) {
      pauseActiveClock();
      isPageHidden = true;
    }
    if (!currentResult.complete) {
      const firstAbandon = hasInteracted && !abandonRecorded;
      if (firstAbandon) {
        abandonRecorded = true;
        recordTelemetryWithState('abandon', {
          elapsedMs: accumulatedElapsedMs,
          actionCount,
        });
      }
      if (
        firstAbandon &&
        !isPracticeReplay &&
        !tamperedSnapshotBlocked &&
        typeof activeTransport.saveSnapshot === 'function' &&
        (activeTransport.kind === 'local' || activeTransport.kind === 'gas-bridge')
      ) {
        const { envelope } = trimUndoStackToFit(state, undoStack, actionCount);
        void Promise.resolve(
          activeTransport.saveSnapshot(puzzle.id, pack.id, envelope, { requireDurable: false }),
        )
          .catch(() => {})
          .finally(() => {
            if (typeof activeTransport.flush === 'function') {
              void activeTransport.flush({ keepalive: true }).catch(() => {});
            }
          });
      } else if (!isPracticeReplay && typeof activeTransport.flush === 'function') {
        void activeTransport.flush({ keepalive: true }).catch(() => {});
      }
    }
  }

  function onWindowResize() {
    if (isAborted()) return;
    activeTelemetry.setContext({
      viewport: getViewportSize(),
      reducedMotion,
    });
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('resize', onWindowResize);
  }

  // First-entrance animated opener modal + ? replay trigger
  const openerScenesList = Array.isArray(puzzle.opener?.scenes) ? puzzle.opener.scenes : [];
  const openerStorageKey = `daily-puzzles:opener-seen:v1:${puzzle.slug}`;
  let openerTriggerSource = 'auto';
  const modalBackgroundSnapshots = [];

  function setModalBackgroundInert(makeInert) {
    if (makeInert) {
      modalBackgroundSnapshots.length = 0;
      for (const child of root.children) {
        if (child === dom.openerModal) continue;
        modalBackgroundSnapshots.push({
          el: child,
          inert: Boolean(child.inert),
          ariaHidden: child.getAttribute('aria-hidden'),
        });
        child.inert = true;
        child.setAttribute('aria-hidden', 'true');
      }
      return;
    }
    while (modalBackgroundSnapshots.length > 0) {
      const snap = modalBackgroundSnapshots.pop();
      snap.el.inert = snap.inert;
      if (snap.ariaHidden === null) {
        snap.el.removeAttribute('aria-hidden');
      } else {
        snap.el.setAttribute('aria-hidden', snap.ariaHidden);
      }
    }
  }

  function getOpenerFocusableElements() {
    const candidates = dom.openerDialog.querySelectorAll(
      'button:not([disabled]):not([hidden]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    return [...candidates].filter((el) => {
      if (el.hidden || el.closest('[hidden]')) return false;
      if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
      }
      return true;
    });
  }

  function openOpenerModal(source = 'auto') {
    if (openerScenesList.length === 0 || !dom.openerModal.hidden) return;
    openerTriggerSource = source;
    pauseActiveClock();
    isOpenerOpen = true;
    setModalBackgroundInert(true);
    dom.openerModal.hidden = false;
    recordTelemetryWithState('opener_open', { source });
    if (typeof dom.openerPlayBtn.focus === 'function') {
      dom.openerPlayBtn.focus({ preventScroll: true });
    }
  }

  function closeOpenerModal(trigger = 'button') {
    if (dom.openerModal.hidden) return;
    safeMarkOpenerSeen(openerStorageKey);
    dom.openerModal.hidden = true;
    setModalBackgroundInert(false);
    isOpenerOpen = false;
    openerClosedDuringSession = true;
    resumeActiveClockIfUnpaused();
    recordTelemetryWithState('opener_close', { source: openerTriggerSource, trigger });
    const focusTarget = openerTriggerSource === 'help' ? dom.helpBtn : dom.playfield;
    if (focusTarget && typeof focusTarget.focus === 'function') {
      focusTarget.focus({ preventScroll: true });
    }
    if (trigger === 'play' && openerTriggerSource === 'auto') onBriefingPlay?.(pauseForFlight);
  }

  function onOpenerKeyDown(event) {
    if (dom.openerModal.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeOpenerModal('escape');
      return;
    }
    if (event.key === 'Tab') {
      const focusables = getOpenerFocusableElements();
      if (focusables.length === 0) {
        event.preventDefault();
        dom.openerDialog.focus({ preventScroll: true });
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = typeof document !== 'undefined' ? document.activeElement : null;
      if (event.shiftKey) {
        if (!dom.openerDialog.contains(active) || active === first || active === dom.openerDialog) {
          event.preventDefault();
          last.focus({ preventScroll: true });
        }
      } else if (!dom.openerDialog.contains(active) || active === last) {
        event.preventDefault();
        first.focus({ preventScroll: true });
      }
    }
  }

  if (openerScenesList.length > 0) {
    dom.helpBtn.hidden = false;
    dom.helpBtn.disabled = false;
    dom.openerTitle.textContent = puzzle.opener?.title?.trim() || `How to play ${puzzle.title}`;
    sanitizeSvgIntoSlot(dom.openerIcon, puzzle.iconSvg ?? null);

    dom.openerScenes.innerHTML = '';
    dom.openerScenes.dataset.count = String(openerScenesList.length);
    for (const scene of openerScenesList) {
      const card = document.createElement('article');
      card.className = 'daily-opener-scene';
      card.dataset.sceneId = scene.id;

      const stage = document.createElement('div');
      stage.className = 'daily-opener-stage';
      if (typeof scene.render === 'function') {
        scene.render(stage, { reducedMotion });
      } else {
        sanitizeSvgIntoSlot(stage, scene.svgMarkup ?? null);
      }

      const caption = document.createElement('p');
      caption.className = 'daily-opener-caption';
      caption.textContent = scene.caption;

      card.append(stage, caption);
      dom.openerScenes.append(card);
    }

    dom.helpBtn.addEventListener('click', () => openOpenerModal('help'));
    dom.openerPlayBtn.addEventListener('click', () => closeOpenerModal('play'));
    dom.openerCloseBtn.addEventListener('click', () => closeOpenerModal('close_btn'));
    dom.openerModal.addEventListener('click', (event) => {
      if (event.target === dom.openerModal) closeOpenerModal('backdrop');
    });
    if (typeof document !== 'undefined') {
      document.addEventListener('keydown', onOpenerKeyDown, true);
    }
  } else {
    dom.helpBtn.hidden = true;
    dom.helpBtn.disabled = true;
  }

  function cleanupPuzzleShell({ restoreThemeBackdrop = true } = {}) {
    stopVictory?.();
    setModalBackgroundInert(false);
    isOpenerOpen = false;
    if (typeof unmountPlayfield === 'function') {
      try {
        unmountPlayfield(dom.playfield);
      } catch {
        // Ignore view teardown errors
      }
    }
    if (restoreThemeBackdrop) restoreBackdrop();
    if (motionQuery) {
      if (typeof motionQuery.removeEventListener === 'function') {
        motionQuery.removeEventListener('change', onMotionMediaChange);
      } else if (typeof motionQuery.removeListener === 'function') {
        motionQuery.removeListener(onMotionMediaChange);
      }
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.removeEventListener('keydown', onOpenerKeyDown, true);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('resize', onWindowResize);
    }
  }

  function makeAbortedPuzzleStub() {
    cleanupPuzzleShell({ restoreThemeBackdrop: !isCancelled?.() });
    return {
      getState: () => null,
      getResult: () => null,
      dispatch: async () => null,
      retrySave: async () => false,
      flushPendingSaves: async () => null,
      isReducedMotion: () => reducedMotion,
      isPracticeReplay: () => false,
      isTamperedBlocked: () => false,
      isCompletionRecorded: () => false,
      destroy() {},
    };
  }

  if (!stylesInlined) {
    try {
      await ensurePuzzleStylesheets(puzzle.styleUrls);
    } catch (error) {
      if (isAborted()) return makeAbortedPuzzleStub();
      setSaveStatus(error.message);
      throw error;
    }
  }
  if (isAborted()) return makeAbortedPuzzleStub();

  await refreshChrome();
  if (isAborted()) return makeAbortedPuzzleStub();

  const urlForceOpener = openOpener !== null
    ? Boolean(openOpener)
    : (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('opener') === '1');
  const hasSeenOpener = safeReadOpenerSeen(openerStorageKey);
  const isFreshVisit = !restoredFromSnapshot && !restoredFromCompletion && !tamperedSnapshotBlocked;
  if (openerScenesList.length > 0 && (urlForceOpener || (!reviewActive && !hasSeenOpener && isFreshVisit))) {
    openOpenerModal('auto');
  } else if (typeof dom.playfield.focus === 'function') {
    dom.playfield.focus({ preventScroll: true });
  }

  if (currentResult.complete && !completionRecorded) {
    await finalizeCompletion(currentResult);
    if (isAborted()) return makeAbortedPuzzleStub();
  }

  scheduleAfterFirstPaint(() => {
    if (isAborted()) return;
    if (!hasInteracted && !openerClosedDuringSession && !restoredFromSnapshot && !restoredFromCompletion) {
      accumulatedElapsedMs = 0;
      activeSegmentStartMs = nowMs();
      activeTelemetry.resetRunClock(runId);
      syncTelemetryRunState();
    }
  });

  function pauseForFlight() {
    pauseActiveClock();
    isInFlight = true;
    return () => {
      isInFlight = false;
      resumeActiveClockIfUnpaused();
    };
  }

  return {
    getState: () => state,
    pauseForFlight,
    getResult: () => currentResult,
    dispatch,
    retrySave: requestSave,
    flushPendingSaves: loadLatestProfileForNavigation,
    isReducedMotion: () => reducedMotion,
    isPracticeReplay: () => isPracticeReplay,
    isTamperedBlocked: () => tamperedSnapshotBlocked,
    isCompletionRecorded: () => completionRecorded,
    destroy() {
      destroyed = true;
      cleanupPuzzleShell({ restoreThemeBackdrop: true });
    },
  };
}
