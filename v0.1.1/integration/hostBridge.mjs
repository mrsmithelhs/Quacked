import {
  applyCompletionToProfile,
  applySeenToProfile,
  assignmentKey,
  buildSnapshotEntry,
  clearSnapshotFromProfile,
  createEmptyProfile,
  getSerializedByteLength,
  normalizeProfile,
  sanitizeSessionId,
  SNAPSHOT_MAX_BYTES,
  TRANSPORT_SCHEMA_VERSION,
} from '../core/transport.mjs';

function makeOpId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID().replace(/-/g, '');
  }
  return `op-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createHostBridgeTransport({
  channel,
  sessionId = 'gas-user',
  storage = typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null,
} = {}) {
  if (!channel || typeof channel.call !== 'function') {
    throw new TypeError('createHostBridgeTransport requires an open parent channel');
  }

  const localSessionId = sanitizeSessionId(sessionId);
  const localMidRunStorageKey = `daily-puzzles:gas-midrun:v1:${localSessionId}`;
  const fallbackLocalSnapshots = new Map();
  const remoteSnapshotKeys = new Set();

  let cachedWindowPacks = null;
  let cachedDateKey = null;
  let lastProfile = null;
  let bootstrapPromise = null;
  let rpcQueue = Promise.resolve();

  function readLocalSnapshots() {
    if (storage && typeof storage.getItem === 'function') {
      try {
        const raw = storage.getItem(localMidRunStorageKey);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
      } catch {
        // Fall through to in-memory map
      }
    }
    return Object.fromEntries(fallbackLocalSnapshots.entries());
  }

  function writeLocalSnapshots(nextMap) {
    if (storage && typeof storage.setItem === 'function') {
      try {
        if (Object.keys(nextMap).length === 0 && typeof storage.removeItem === 'function') {
          storage.removeItem(localMidRunStorageKey);
        } else {
          storage.setItem(localMidRunStorageKey, JSON.stringify(nextMap));
        }
        return;
      } catch {
        // Fall through to in-memory map
      }
    }
    fallbackLocalSnapshots.clear();
    for (const [k, v] of Object.entries(nextMap)) {
      fallbackLocalSnapshots.set(k, v);
    }
  }

  function setLocalSnapshot(key, snapEntry) {
    const current = readLocalSnapshots();
    current[key] = snapEntry;
    writeLocalSnapshots(current);
  }

  function deleteLocalSnapshot(key) {
    const current = readLocalSnapshots();
    if (!Object.hasOwn(current, key)) return false;
    delete current[key];
    writeLocalSnapshots(current);
    return true;
  }

  function mergeMidRunSnapshots(rawProfile) {
    const clean = normalizeProfile(rawProfile, localSessionId);
    const localSnaps = readLocalSnapshots();
    const mergedSnaps = { ...clean.snapshotsByKey };
    let changed = false;
    for (const [k, entry] of Object.entries(localSnaps)) {
      if (Object.hasOwn(clean.completedById, k)) {
        deleteLocalSnapshot(k);
        continue;
      }
      if (!Object.hasOwn(mergedSnaps, k) && entry && typeof entry === 'object') {
        mergedSnaps[k] = entry;
        changed = true;
      }
    }
    if (!changed) return clean;
    return normalizeProfile({ ...clean, snapshotsByKey: mergedSnaps }, localSessionId);
  }

  function enqueueRpc(fn) {
    const next = rpcQueue.then(fn, fn);
    rpcQueue = next.catch(() => {});
    return next;
  }

  async function performBootstrap() {
    const res = await channel.call('bootstrap', {});
    if (!res || res.ok !== true) {
      throw new Error(res?.error || 'GAS bootstrap failed');
    }
    cachedDateKey = typeof res.dateKey === 'string' ? res.dateKey : null;
    cachedWindowPacks = Array.isArray(res.windowPacks) ? res.windowPacks : [];
    const normalizedRemote = normalizeProfile(res.profile, localSessionId);
    remoteSnapshotKeys.clear();
    for (const k of Object.keys(normalizedRemote.snapshotsByKey ?? {})) {
      remoteSnapshotKeys.add(k);
    }
    lastProfile = mergeMidRunSnapshots(normalizedRemote);
    return lastProfile;
  }

  function applyLocalBootstrapOptions({
    puzzleId = null,
    packId = null,
    markSeen = false,
    clearSnapshot = false,
  } = {}) {
    let next = lastProfile ?? createEmptyProfile(localSessionId);
    if (clearSnapshot && puzzleId && packId) {
      const k = assignmentKey(puzzleId, packId);
      deleteLocalSnapshot(k);
      next = clearSnapshotFromProfile(next, puzzleId, packId);
    }
    if (markSeen && puzzleId && packId) {
      next = applySeenToProfile(next, puzzleId, packId);
    }
    lastProfile = mergeMidRunSnapshots(next);
    return lastProfile;
  }

  return {
    kind: 'gas-bridge',
    schemaVersion: TRANSPORT_SCHEMA_VERSION,
    get sessionId() {
      return lastProfile?.sessionId || localSessionId;
    },
    isUsingFallback() {
      return false;
    },
    async bootstrap(options = {}) {
      const {
        puzzleId = null,
        packId = null,
        markSeen = false,
        clearSnapshot = false,
        force = false,
        resetProfile = false,
      } = options ?? {};

      if (lastProfile !== null && !force && !resetProfile) {
        if (clearSnapshot && puzzleId && packId && remoteSnapshotKeys.has(assignmentKey(puzzleId, packId))) {
          await this.clearSnapshot(puzzleId, packId, { requireDurable: true });
        }
        return applyLocalBootstrapOptions({ puzzleId, packId, markSeen, clearSnapshot });
      }

      if (force || resetProfile || !bootstrapPromise) {
        bootstrapPromise = enqueueRpc(() => performBootstrap()).finally(() => {
          bootstrapPromise = null;
        });
      }
      await bootstrapPromise;
      return applyLocalBootstrapOptions({ puzzleId, packId, markSeen, clearSnapshot });
    },
    async loadManifest({ force = false } = {}) {
      if (force || cachedWindowPacks === null) {
        await this.bootstrap({ force: force || lastProfile === null });
      }
      return {
        dateKey: cachedDateKey,
        puzzles: cachedWindowPacks ?? [],
      };
    },
    async loadProfile({ force = false } = {}) {
      if (!force && lastProfile !== null) {
        lastProfile = mergeMidRunSnapshots(lastProfile);
        return lastProfile;
      }
      return this.bootstrap({ force: force || lastProfile === null });
    },
    async markSeen(puzzleId, packId) {
      const base = lastProfile ?? createEmptyProfile(localSessionId);
      lastProfile = applySeenToProfile(base, puzzleId, packId);
      return lastProfile;
    },
    async saveSnapshot(puzzleId, packId, payload, saveOptions = {}) {
      const candidate = buildSnapshotEntry(puzzleId, packId, payload);
      if (getSerializedByteLength(candidate) > SNAPSHOT_MAX_BYTES) {
        const err = new Error(`Snapshot exceeds ${SNAPSHOT_MAX_BYTES} byte limit`);
        err.code = 'SNAPSHOT_TOO_LARGE';
        throw err;
      }

      const key = assignmentKey(puzzleId, packId);
      const requireDurable = saveOptions?.requireDurable === true;

      if (!requireDurable) {
        setLocalSnapshot(key, candidate);
        const base = lastProfile ?? createEmptyProfile(localSessionId);
        let next = applySeenToProfile(base, puzzleId, packId);
        next = {
          ...next,
          snapshotsByKey: {
            ...(next.snapshotsByKey ?? {}),
            [key]: candidate,
          },
        };
        lastProfile = normalizeProfile(next, localSessionId);
        return lastProfile;
      }

      const opId = makeOpId();
      return enqueueRpc(async () => {
        const res = await channel.call('saveSnapshot', {
          opId,
          puzzleId,
          packId,
          snapshot: payload,
        });
        if (!res || res.ok !== true) {
          throw new Error(res?.error || 'GAS saveSnapshot failed');
        }
        remoteSnapshotKeys.add(key);
        deleteLocalSnapshot(key);
        lastProfile = mergeMidRunSnapshots(res.profile);
        return lastProfile;
      });
    },
    async saveMidRunSnapshot(puzzleId, packId, payload, saveOptions = {}) {
      return this.saveSnapshot(puzzleId, packId, payload, saveOptions);
    },
    async clearSnapshot(puzzleId, packId, clearOptions = {}) {
      const key = assignmentKey(puzzleId, packId);
      deleteLocalSnapshot(key);
      if (lastProfile) {
        lastProfile = clearSnapshotFromProfile(lastProfile, puzzleId, packId);
      }
      const needsRemoteClear = clearOptions?.requireDurable === true || remoteSnapshotKeys.has(key);
      if (!needsRemoteClear) {
        return lastProfile ?? createEmptyProfile(localSessionId);
      }

      const opId = makeOpId();
      return enqueueRpc(async () => {
        const res = await channel.call('clearSnapshot', {
          opId,
          puzzleId,
          packId,
        });
        if (!res || res.ok !== true) {
          throw new Error(res?.error || 'GAS clearSnapshot failed');
        }
        remoteSnapshotKeys.delete(key);
        lastProfile = mergeMidRunSnapshots(res.profile);
        return lastProfile;
      });
    },
    async recordCompletion(entry) {
      const opId = makeOpId();
      const { finalState: _ignoredFinalState, ...clean } = entry ?? {};
      const key = assignmentKey(clean.puzzleId, clean.packId);
      deleteLocalSnapshot(key);

      return enqueueRpc(async () => {
        const res = await channel.call('recordCompletion', {
          opId,
          ...clean,
        });
        if (!res || res.ok !== true) {
          throw new Error(res?.error || 'GAS recordCompletion failed');
        }
        remoteSnapshotKeys.delete(key);
        lastProfile = mergeMidRunSnapshots(res.profile);
        return {
          profile: lastProfile,
          completion: res.profile?.completedById?.[key] ?? null,
          deduplicated: Boolean(res.deduplicated),
        };
      });
    },
    async ping() {
      const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const res = await channel.call('ping', {});
      if (!res || res.ok !== true) {
        throw new Error(res?.error || 'GAS ping failed');
      }
      const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
      return {
        ok: true,
        serverTs: res.serverTs ?? null,
        dateKey: res.dateKey ?? null,
        latencyMs: Math.max(0, Math.round(endedAt - startedAt)),
      };
    },
    async flush() {
      await rpcQueue;
      return lastProfile;
    },
    async resetProfile() {
      writeLocalSnapshots({});
      remoteSnapshotKeys.clear();
      cachedWindowPacks = null;
      cachedDateKey = null;
      lastProfile = null;
      return createEmptyProfile(localSessionId);
    },
    destroy() {
      channel.destroy?.();
    },
  };
}
