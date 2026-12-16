import {
  assignmentKey,
  createEmptyProfile,
  GasTransportAdapter,
  generateSessionId,
  LocalStorageAdapter,
  pickNextAssignment,
} from './transport.mjs';
import { createTelemetryRing, isReviewMode } from './telemetry-ring.mjs';
import { parseDateKey, resolvePuzzleDailyWindow } from './rotation.mjs';
import { makeCartridgeFlights } from './cartridge-flight.mjs';
import { loadPuzzleArt } from './lab-art.mjs';
import { lightSockets } from './lab-rewards.mjs';
import { formatParComparison, formatShareStrip } from './shell-format.mjs';
import { sanitizeSvgIntoSlot } from './svg-sanitize.mjs';
import { filterAssignmentsToDailyWindow, getLocalTodayKey } from './daily-window.mjs';
import { getViewportSize, isSafeLocalModuleUrl, safeReadOpenerSeen } from './shell-chrome.mjs';
import { mountDailyShell } from './match-runner.mjs';
import { TRUSTED_BOOT_KEYS } from '../integration/trustedKeys.mjs';
import { verifyBootToken } from '../integration/verifyToken.mjs';
import { createParentChannel } from '../integration/channel.mjs';
import { createHostBridgeTransport } from '../integration/hostBridge.mjs';

export {
  filterAssignmentsToDailyWindow,
  formatParComparison,
  formatShareStrip,
  mountDailyShell,
  sanitizeSvgIntoSlot,
};

function safeReplaceUrlParams(nextParams) {
  if (typeof window === 'undefined' || typeof window.history?.replaceState !== 'function') return;
  try {
    const qs = nextParams.toString();
    const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash || ''}`;
    window.history.replaceState(null, '', nextUrl);
  } catch {
    // Sandboxed GAS iframes (HtmlService) and restricted origins may disallow replaceState
  }
}

function buildCanonicalSearchParams({ review, puzzleSlug = null, packId = null, preserveOpener = false } = {}) {
  const baseSearch = typeof window !== 'undefined' ? window.location.search : '';
  const canonical = new URLSearchParams(baseSearch);
  canonical.delete('fresh');
  canonical.delete('reset');
  if (!preserveOpener) {
    canonical.delete('opener');
  }
  if (!review) {
    canonical.delete('review');
    canonical.delete('date');
    canonical.delete('transport');
    canonical.delete('session');
  } else if (canonical.has('date') && parseDateKey(canonical.get('date')) === null) {
    canonical.delete('date');
  }
  if (puzzleSlug && packId) {
    canonical.set('puzzle', puzzleSlug);
    canonical.set('pack', packId);
  } else {
    canonical.delete('puzzle');
    canonical.delete('pack');
  }
  return canonical;
}

function resolvePuzzleModule(selected, inlineBundle) {
  if (inlineBundle?.modules && typeof inlineBundle.modules === 'object') {
    const mod = inlineBundle.modules[selected.puzzleSlug] ?? inlineBundle.modules[selected.puzzleId] ?? null;
    if (!mod) {
      throw new Error(`Missing inline bundle module for puzzle "${selected.puzzleSlug}"`);
    }
    return mod;
  }
  const moduleUrl = selected.item?.moduleUrl;
  if (!isSafeLocalModuleUrl(moduleUrl)) {
    throw new Error(`Invalid moduleUrl for puzzle "${selected.puzzleSlug}"`);
  }
  return import(moduleUrl);
}

function extractBootTokenFromHash(hashText) {
  if (typeof hashText !== 'string' || !hashText) return null;
  const clean = hashText.startsWith('#') ? hashText.slice(1) : hashText;
  if (!clean) return null;
  for (const part of clean.split('&')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key === 'acr-boot') {
      const val = part.slice(eqIdx + 1).trim();
      if (!val) return null;
      try {
        return decodeURIComponent(val);
      } catch {
        return val;
      }
    }
  }
  return null;
}

function scrubBootTokenFromLocation() {
  if (typeof window === 'undefined' || typeof window.history?.replaceState !== 'function') return;
  try {
    const rawHash = window.location.hash || '';
    if (!rawHash.includes('acr-boot=')) return;
    const cleanParts = rawHash
      .replace(/^#/, '')
      .split('&')
      .filter((part) => part && !part.startsWith('acr-boot='));
    const nextHash = cleanParts.length > 0 ? `#${cleanParts.join('&')}` : '';
    const nextUrl = `${window.location.pathname}${window.location.search}${nextHash}`;
    window.history.replaceState(null, '', nextUrl);
  } catch {
    // Ignore restricted history APIs
  }
}

/**
 * Boots the daily puzzle hub in a browser page using URL parameters and /api/daily/manifest
 * (or an inlined static bundle for offline/test modes).
 */
export async function bootDailyHub({
  root = typeof document !== 'undefined' ? document.getElementById('daily-root') : null,
  search = typeof window !== 'undefined' ? window.location.search : '',
  hash = typeof window !== 'undefined' ? window.location.hash : '',
  fetchImpl = typeof fetch === 'function' ? fetch.bind(window) : null,
  inlineBundle = null,
  manifestUrl = null,
} = {}) {
  const activeBundle =
    inlineBundle ??
    (typeof globalThis !== 'undefined' ? globalThis.__DAILY_INLINE_BUNDLE__ : null) ??
    null;

  if (!root || (!activeBundle && !fetchImpl)) return null;

  const params = new URLSearchParams(search);
  const review = isReviewMode(search);

  // Gate review/debug query parameters behind ?review=1
  const resetOnLoad = review && params.get('reset') === '1';
  const startFreshInitial = params.get('fresh') === '1';
  const rawReviewDate = review ? params.get('date') : null;
  let actualTodayKey = (rawReviewDate && parseDateKey(rawReviewDate) !== null)
    ? rawReviewDate.trim()
    : getLocalTodayKey();
  const requestedSession = review ? params.get('session') : null;
  const transportKind = review && params.get('transport') === 'gas' ? 'gas' : 'local';
  const storageNamespace = review ? 'daily-puzzles:review:v1' : 'daily-puzzles:v1';
  const stylesInlined = Boolean(activeBundle?.stylesInlined);

  const transportOptions = requestedSession ? { sessionId: requestedSession } : {};
  const hasGasHostParam = !activeBundle && params.get('host') === 'gas';

  let bridgeTransport = null;
  let preBootstrappedProfile = null;
  let bridgeFailureReason = null;
  if (hasGasHostParam) {
    const bootToken = extractBootTokenFromHash(hash);
    if (bootToken) {
      scrubBootTokenFromLocation();
      let verified = null;
      try {
        verified = await verifyBootToken(bootToken, {
          trustedKeys: TRUSTED_BOOT_KEYS,
        });
      } catch {
        verified = null;
      }
      if (verified) {
        let openedChannel = null;
        try {
          openedChannel = createParentChannel({
            allowedOrigins: verified.allowedOrigins,
          });
          await openedChannel.open();
          bridgeTransport = createHostBridgeTransport({
            channel: openedChannel,
            ...transportOptions,
          });
        } catch {
          openedChannel?.destroy?.();
          bridgeTransport = null;
          bridgeFailureReason = 'handshake-failed';
        }
      }
    }
  }

  const telemetry = createTelemetryRing({ enabled: review });

  let manifest;
  try {
    if (activeBundle?.manifest) {
      manifest = activeBundle.manifest;
    } else {
      const datasetUrl = typeof document !== 'undefined'
        ? document.body?.dataset?.dailyManifestUrl
        : null;
      const resolvedUrl = manifestUrl || datasetUrl || (review ? '/api/daily/manifest?review=1' : '/api/daily/manifest');
      const response = await fetchImpl(resolvedUrl);
      if (response && 'ok' in response && !response.ok) {
        throw new Error(`Manifest request failed (${response.status})`);
      }
      manifest = await response.json();
    }
  } catch (err) {
    bridgeTransport?.destroy?.();
    bridgeTransport = null;
    if (hasGasHostParam || bridgeFailureReason) {
      manifest = { zeroRounds: true, puzzles: [] };
      bridgeFailureReason = bridgeFailureReason || 'manifest-failed';
    } else {
      throw err;
    }
  }
  let entries = Array.isArray(manifest?.puzzles) ? manifest.puzzles : [];

  if (bridgeTransport) {
    try {
      preBootstrappedProfile = await bridgeTransport.bootstrap({ resetProfile: resetOnLoad });
      const gasManifest = await bridgeTransport.loadManifest();
      if (gasManifest?.dateKey && !rawReviewDate && parseDateKey(gasManifest.dateKey) !== null) {
        actualTodayKey = gasManifest.dateKey;
      }
      const gasPuzzles = Array.isArray(gasManifest?.puzzles) ? gasManifest.puzzles : [];
      const gasByKey = new Map();
      for (const gp of gasPuzzles) {
        if (!gp || typeof gp !== 'object') continue;
        if (gp.slug) gasByKey.set(gp.slug, gp);
        if (gp.id) gasByKey.set(gp.id, gp);
      }
      const merged = [];
      for (const item of entries) {
        const match = gasByKey.get(item.slug) ?? gasByKey.get(item.id) ?? null;
        if (!match) continue;
        merged.push({
          ...item,
          packs: Array.isArray(match.packs) ? match.packs : [],
        });
      }
      entries = merged;
      if (entries.length === 0) {
        bridgeFailureReason = 'empty-packs';
      }
    } catch {
      bridgeTransport.destroy?.();
      bridgeTransport = null;
      preBootstrappedProfile = null;
      entries = [];
      bridgeFailureReason = 'bootstrap-failed';
    }
  }

  const assignments = [];
  for (const item of entries) {
    for (const pack of item.packs ?? []) {
      assignments.push({
        puzzleId: item.id,
        puzzleSlug: item.slug,
        status: item.status ?? 'live',
        catalogNo: item.catalogNo ?? null,
        packId: pack.id,
        date: pack.date ?? null,
        item,
        pack,
      });
    }
  }

  if (assignments.length === 0 && bridgeTransport) {
    if (!bridgeFailureReason && manifest?.zeroRounds === true) {
      bridgeFailureReason = 'empty-packs';
    }
    bridgeTransport.destroy?.();
    bridgeTransport = null;
  }

  const transport = bridgeTransport
    ? bridgeTransport
    : (transportKind === 'gas'
      ? GasTransportAdapter('', fetchImpl, transportOptions)
      : LocalStorageAdapter(undefined, storageNamespace, transportOptions));

  if (assignments.length === 0) {
    let emptyMount = null;
    emptyMount = await mountDailyShell({
      root,
      hubPuzzles: entries,
      zeroRounds: Boolean(manifest?.zeroRounds),
      bridgeFailureReason,
      transport,
      telemetry,
      todayKey: actualTodayKey,
      resetOnLoad,
      startFresh: startFreshInitial,
      review,
      stylesInlined,
      onDestroy: () => bridgeTransport?.destroy?.(),
      onRetry: () => {
        emptyMount?.destroy?.();
        return bootDailyHub({
          root,
          search,
          hash,
          fetchImpl,
          inlineBundle,
          manifestUrl,
        });
      },
    });
    return emptyMount;
  }

  let activeMount = null;
  let navigationSeq = 0;
  let destroyed = false;
  let simulatedDateKey = actualTodayKey;
  let sessionProfile = null;
  const flights = makeCartridgeFlights(root, review);
  const newSolves = new Set();
  let stopHomeReward;

  async function mountPuzzleAssignment(selected, {
    initialProfile = null,
    bootstrappedKey = null,
    startFresh = false,
    resetFlag = false,
    preserveOpener = false,
    fromHome = false,
    exchange = false,
  } = {}) {
    navigationSeq += 1;
    const seq = navigationSeq;
    stopHomeReward?.();
    flights.cancel();
    const flight = fromHome ? flights.load(selected.puzzleSlug, selected.packId,
      safeReadOpenerSeen(`daily-puzzles:opener-seen:v1:${selected.puzzleSlug}`))
      : exchange ? flights.exchange(selected.puzzleSlug) : null;
    if (flight?.detached) {
      await flight.detached;
      if (destroyed || seq !== navigationSeq) return null;
    }
    const prevMount = activeMount;
    activeMount = null;
    prevMount?.destroy?.();

    safeReplaceUrlParams(
      buildCanonicalSearchParams({
        review,
        puzzleSlug: selected.puzzleSlug ?? selected.puzzleId,
        packId: selected.packId,
        preserveOpener,
      }),
    );

    const prePaintTheme = selected.item.theme === 'dark' ? 'dark' : 'light';
    if (typeof document !== 'undefined') {
      if (document.documentElement) {
        document.documentElement.dataset.dailyTheme = prePaintTheme;
      }
      if (document.body) {
        document.body.dataset.dailyTheme = prePaintTheme;
      }
    }

    const rawArtUrl = selected.item.artUrl ?? null;
    const artUrl = rawArtUrl && isSafeLocalModuleUrl(rawArtUrl) ? rawArtUrl : null;
    const [mod] = await Promise.all([
      resolvePuzzleModule(selected, activeBundle),
      artUrl ? loadPuzzleArt(selected.puzzleSlug, artUrl) : Promise.resolve(null),
    ]);
    if (destroyed || seq !== navigationSeq) return null;

    const engine = mod.engine ?? mod.puzzleDefinition?.engine ?? mod;
    const renderPlayfield = mod.renderPlayfield ?? mod.puzzleDefinition?.renderPlayfield;
    const updatePlayfield = mod.updatePlayfield ?? mod.puzzleDefinition?.updatePlayfield ?? renderPlayfield?.update ?? null;
    const unmountPlayfield = mod.unmountPlayfield ?? mod.puzzleDefinition?.unmountPlayfield ?? renderPlayfield?.unmount ?? null;
    const renderResult = mod.renderResult ?? mod.puzzleDefinition?.renderResult ?? null;
    const mountBackdrop = mod.mountBackdrop ?? mod.puzzleDefinition?.mountBackdrop ?? null;
    const styleUrls = Array.isArray(mod.styleUrls)
      ? mod.styleUrls
      : Array.isArray(mod.puzzleDefinition?.styleUrls)
        ? mod.puzzleDefinition.styleUrls
        : Array.isArray(selected.item.styleUrls)
          ? selected.item.styleUrls
          : [];
    const requireDurableSave = Boolean(
      mod.requireDurableSave ?? mod.puzzleDefinition?.requireDurableSave ?? selected.item.requireDurableSave,
    );
    const hintPlacement = mod.hintPlacement ?? mod.puzzleDefinition?.hintPlacement ?? selected.item.hintPlacement ?? 'shell';
    const layout = mod.layout ?? mod.puzzleDefinition?.layout ?? selected.item.layout ?? null;
    const iconSvg = mod.iconSvg ?? mod.puzzleDefinition?.iconSvg ?? selected.item.iconSvg ?? null;
    const theme = mod.theme ?? mod.puzzleDefinition?.theme ?? selected.item.theme ?? 'light';
    const backdrop = mod.backdrop ?? mod.puzzleDefinition?.backdrop ?? selected.item.backdrop ?? null;
    const opener = mod.opener ?? mod.puzzleDefinition?.opener ?? selected.item.opener ?? null;
    const solutionMode = mod.solutionMode ?? mod.puzzleDefinition?.solutionMode ?? selected.item.solutionMode ?? 'unique-solution';

    const resolvedProfile = initialProfile ?? sessionProfile ?? null;
    const targetKey = assignmentKey(selected.item.id, selected.pack.id);
    const resolvedBootstrappedKey = bootstrappedKey ?? (resolvedProfile && transport.kind === 'gas-bridge' ? targetKey : null);

    const modArtUrl = mod.puzzleDefinition?.artUrl ?? null;
    const safeModArtUrl = modArtUrl && isSafeLocalModuleUrl(modArtUrl) ? modArtUrl : null;

    const mounted = await mountDailyShell({
      root,
      puzzle: {
        id: selected.item.id,
        slug: selected.item.slug,
        catalogNo: selected.item.catalogNo ?? null,
        status: selected.item.status ?? 'live',
        title: selected.item.title,
        rolePrompt: selected.item.rolePrompt,
        supportsHint: selected.item.supportsHint,
        hintPlacement,
        solutionMode,
        layout,
        iconSvg,
        theme,
        backdrop,
        opener,
        artUrl: artUrl ?? safeModArtUrl ?? null,
        requireDurableSave,
        undoPolicy: mod.undoPolicy ?? mod.puzzleDefinition?.undoPolicy ?? selected.item.undoPolicy ?? 'shell',
        resetPolicy: mod.resetPolicy ?? mod.puzzleDefinition?.resetPolicy ?? selected.item.resetPolicy ?? 'free',
        styleUrls,
        engine,
        packs: selected.item.packs,
        renderPlayfield,
        updatePlayfield,
        unmountPlayfield,
        renderResult,
        mountBackdrop,
        onReducedMotionChange: mod.onReducedMotionChange ?? mod.puzzleDefinition?.onReducedMotionChange ?? null,
      },
      pack: selected.pack,
      assignments,
      hubPuzzles: entries,
      transport,
      telemetry,
      todayKey: simulatedDateKey,
      activeDateKey: simulatedDateKey,
      actualTodayKey,
      resetOnLoad: resetFlag,
      startFresh,
      initialProfile: resolvedProfile,
      alreadyBootstrappedKey: resolvedBootstrappedKey,
      review,
      openOpener: preserveOpener ? undefined : false,
      stylesInlined,
      isCancelled: () => destroyed || seq !== navigationSeq,
      onNavigateHome: (latestProfile) => {
        sessionProfile = latestProfile ?? sessionProfile;
        void mountHomeView({ initialProfile: latestProfile ?? null, returning: selected.puzzleSlug });
      },
      onNewSolve: (slug, id) => newSolves.add(`${slug}:${id}`),
      onBriefingPlay: fromHome || exchange ? (pause) => flights.start(selected.puzzleSlug, pause) : null,
      onNextDaily: (nextAssignment, latestProfile) => {
        sessionProfile = latestProfile ?? sessionProfile;
        if (!nextAssignment) return;
        const nextKey = assignmentKey(nextAssignment.puzzleId ?? nextAssignment.puzzleSlug, nextAssignment.packId);
        const alreadyDone = Boolean(
          latestProfile?.completedById && Object.hasOwn(latestProfile.completedById, nextKey),
        );
        void mountPuzzleAssignment(nextAssignment, {
          initialProfile: latestProfile,
          bootstrappedKey: nextKey,
          startFresh: alreadyDone,
          exchange: true,
        });
      },
    });
    if (destroyed || seq !== navigationSeq) {
      mounted?.destroy?.();
      return null;
    }
    activeMount = mounted;
    if (fromHome || exchange) window.scrollTo(0, 0);
    flight?.arrive(mounted);
    return activeMount;
  }

  async function mountHomeView({ initialProfile = null, returning = null } = {}) {
    stopHomeReward?.();
    navigationSeq += 1;
    const seq = navigationSeq;
    flights.cancel();
    const dock = returning ? flights.back(returning) : null;
    const prevMount = activeMount;
    activeMount = null;
    prevMount?.destroy?.();
    if (!initialProfile && typeof prevMount?.flushPendingSaves === 'function') {
      await prevMount.flushPendingSaves();
    }
    if (destroyed || seq !== navigationSeq) return null;

    safeReplaceUrlParams(
      buildCanonicalSearchParams({ review, puzzleSlug: null, packId: null, preserveOpener: false }),
    );

    telemetry.resetRunClock(generateSessionId());
    telemetry.setRunState({
      elapsedOffsetMs: 0,
      elapsedProvider: () => 0,
      practiceReplay: false,
    });
    telemetry.setContext({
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
    });

    let homeProfile = initialProfile;
    if (!homeProfile) {
      try {
        homeProfile = await transport.loadProfile();
      } catch {
        homeProfile = sessionProfile ?? createEmptyProfile(transport.sessionId);
      }
    }
    sessionProfile = homeProfile ?? sessionProfile;
    if (destroyed || seq !== navigationSeq) return null;

    const mounted = await mountDailyShell({
      root,
      puzzle: null,
      pack: null,
      assignments,
      hubPuzzles: entries,
      transport,
      telemetry,
      todayKey: simulatedDateKey,
      activeDateKey: simulatedDateKey,
      actualTodayKey,
      initialProfile: homeProfile,
      review,
      stylesInlined,
      isCancelled: () => destroyed || seq !== navigationSeq,
      onSelectDate: (nextDateKey) => {
        stopHomeReward?.();
        newSolves.clear();
        simulatedDateKey = nextDateKey;
      },
      onLaunchPuzzle: (slug, packId) => {
        const matches = assignments.filter(
          (a) => a.puzzleSlug === slug || a.puzzleId === slug,
        );
        if (matches.length === 0) return;
        let chosen = packId ? matches.find((a) => a.packId === packId) ?? null : null;
        if (!chosen) {
          const entry = entries.find((e) => e.slug === slug || e.id === slug);
          const win = resolvePuzzleDailyWindow(entries, entry, simulatedDateKey, homeProfile, { maxPerDay: 3 });
          chosen = (win.featuredPack && matches.find((a) => a.packId === win.featuredPack.id)) ?? matches[0];
        }
        const chosenKey = chosen ? assignmentKey(chosen.puzzleId ?? chosen.puzzleSlug, chosen.packId) : null;
        void mountPuzzleAssignment(chosen, {
          initialProfile: homeProfile,
          bootstrappedKey: chosenKey,
          fromHome: true,
        });
      },
    });
    if (destroyed || seq !== navigationSeq) {
      mounted?.destroy?.();
      return null;
    }
    activeMount = mounted;
    dock?.();
    if (!review && newSolves.size) stopHomeReward = lightSockets(root, newSolves, dock ? 555 : 0);
    return activeMount;
  }

  const requestedPuzzle = params.get('puzzle');
  const requestedPack = params.get('pack');

  let preMatched = null;
  if (requestedPuzzle && requestedPack) {
    preMatched = assignments.find(
      (a) => (a.puzzleSlug === requestedPuzzle || a.puzzleId === requestedPuzzle) && a.packId === requestedPack,
    ) ?? null;
  }

  let profile;
  let bootstrappedKey = null;
  try {
    if (preMatched && !preBootstrappedProfile) {
      profile = await transport.bootstrap({
        puzzleId: preMatched.puzzleId,
        packId: preMatched.packId,
        markSeen: true,
        clearSnapshot: resetOnLoad,
        resetProfile: resetOnLoad,
      });
      bootstrappedKey = assignmentKey(preMatched.puzzleId, preMatched.packId);
    } else if (preBootstrappedProfile) {
      profile = preBootstrappedProfile;
      if (preMatched) {
        profile = await transport.bootstrap({
          puzzleId: preMatched.puzzleId,
          packId: preMatched.packId,
          markSeen: true,
          clearSnapshot: resetOnLoad,
        });
        bootstrappedKey = assignmentKey(preMatched.puzzleId, preMatched.packId);
      }
    } else {
      profile = await transport.bootstrap({
        resetProfile: resetOnLoad,
      });
    }
  } catch {
    profile = createEmptyProfile(transport.sessionId);
  }
  sessionProfile = profile;

  let selected = preMatched;
  if (!selected && requestedPuzzle) {
    const matches = assignments.filter(
      (a) => a.puzzleSlug === requestedPuzzle || a.puzzleId === requestedPuzzle,
    );
    if (matches.length > 0) {
      const entry = entries.find((e) => e.slug === requestedPuzzle || e.id === requestedPuzzle);
      const scopedMatches = filterAssignmentsToDailyWindow(
        matches,
        entries,
        actualTodayKey,
        profile,
        { review },
      );
      const candidateMatches = scopedMatches.length > 0 ? scopedMatches : matches;
      selected = requestedPack
        ? matches.find((a) => a.packId === requestedPack) ?? candidateMatches[0]
        : pickNextAssignment(candidateMatches, profile, actualTodayKey) ?? candidateMatches[0];
    }
  }

  if (selected) {
    await mountPuzzleAssignment(selected, {
      initialProfile: profile,
      bootstrappedKey: bootstrappedKey ?? assignmentKey(selected.puzzleId, selected.packId),
      startFresh: startFreshInitial,
      resetFlag: resetOnLoad,
      preserveOpener: true,
    });
  } else {
    await mountHomeView({ initialProfile: profile });
  }

  return {
    getActiveMount: () => activeMount,
    navigateHome: () => mountHomeView(),
    destroy: () => {
      destroyed = true;
      stopHomeReward?.();
      flights.cancel();
      navigationSeq += 1;
      const prev = activeMount;
      activeMount = null;
      prev?.destroy?.();
      bridgeTransport?.destroy?.();
    },
  };
}

if (typeof document !== 'undefined' && document.body?.dataset?.dailyHubBoot === 'true') {
  bootDailyHub().catch((error) => {
    const root = document.getElementById('daily-root');
    if (root) {
      root.textContent = `Unable to load Daily Hub: ${error.message}`;
    }
  });
}
