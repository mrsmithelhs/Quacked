import {
  applySeenToProfile,
  assignmentKey,
  buildSnapshotEntry,
  createEmptyProfile,
  getSerializedByteLength,
  normalizeCompletionPayload,
  normalizeProfile,
  sanitizeSessionId,
  SNAPSHOT_MAX_BYTES,
  TRANSPORT_SCHEMA_VERSION,
} from '../core/transport.mjs';

const OP_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;

function makeRandomOpId(prefix = 'op') {
  const cleanPrefix = String(prefix || 'op').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) || 'op';
  let rand = '';
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    rand = globalThis.crypto.randomUUID().replace(/-/g, '');
  } else {
    rand = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  }
  const combined = `${cleanPrefix}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return combined.length >= 8 ? combined : combined.padEnd(8, '0');
}

function makeCompletionOpId(cleanEntry) {
  const seed = cleanEntry.runId
    ? `cmp-${cleanEntry.puzzleId}-${cleanEntry.packId}-${cleanEntry.runId}`
    : `cmp-${cleanEntry.puzzleId}-${cleanEntry.packId}-${makeRandomOpId('run')}`;
  const cleaned = seed.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (OP_ID_PATTERN.test(cleaned)) return cleaned;
  return makeRandomOpId('cmp');
}

export function createHostBridgeTransport({ channel, sessionId = null } = {}) {
  if (!channel || typeof channel.call !== 'function') {
    throw new TypeError('createHostBridgeTransport requires an open parent channel');
  }

  const localSessionId = sanitizeSessionId(sessionId);
  let cachedWindowPacks = null;
  let cachedDateKey = null;
  let lastProfile = null;
  let rpcQueue = Promise.resolve();

  function enqueueRpc(fn) {
    const run = rpcQueue.then(fn, fn);
    rpcQueue = run.catch(() => {});
    return run;
  }

  async function performBootstrap({
    puzzleId = null,
    packId = null,
    markSeen = true,
    clearSnapshot = false,
  } = {}) {
    const res = await channel.call('bootstrap', {});
    if (!res || res.ok !== true) {
      throw new Error(res?.error || 'GAS bootstrap failed');
    }
    cachedDateKey = typeof res.dateKey === 'string' ? res.dateKey : null;
    cachedWindowPacks = Array.isArray(res.windowPacks) ? res.windowPacks : [];
    let profile = normalizeProfile(res.profile, localSessionId);

    if (clearSnapshot && puzzleId && packId) {
      const opId = makeRandomOpId('clr');
      const clrRes = await channel.call('clearSnapshot', { opId, puzzleId, packId });
      if (clrRes?.profile) {
        profile = normalizeProfile(clrRes.profile, localSessionId);
      }
    }

    if (markSeen && puzzleId && packId) {
      profile = applySeenToProfile(profile, puzzleId, packId);
    }

    lastProfile = profile;
    return profile;
  }

  return {
    kind: 'gas-bridge',
    sessionId: localSessionId,
    async bootstrap(opts = {}) {
      return enqueueRpc(() => performBootstrap(opts));
    },
    async loadManifest() {
      if (cachedWindowPacks === null) {
        await enqueueRpc(() => performBootstrap({}));
      }
      return {
        v: TRANSPORT_SCHEMA_VERSION,
        ok: true,
        dateKey: cachedDateKey,
        puzzles: cachedWindowPacks ?? [],
      };
    },
    async loadProfile() {
      return enqueueRpc(() => performBootstrap({}));
    },
    async markSeen(puzzleId, packId) {
      const base = lastProfile ?? createEmptyProfile(localSessionId);
      lastProfile = applySeenToProfile(base, puzzleId, packId);
      return lastProfile;
    },
    async saveSnapshot(puzzleId, packId, payload) {
      assignmentKey(puzzleId, packId);
      const candidate = buildSnapshotEntry(puzzleId, packId, payload);
      if (getSerializedByteLength(candidate) > SNAPSHOT_MAX_BYTES) {
        const err = new Error(`Snapshot exceeds ${SNAPSHOT_MAX_BYTES} byte limit`);
        err.code = 'SNAPSHOT_TOO_LARGE';
        throw err;
      }
      const opId = makeRandomOpId('snap');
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
        lastProfile = normalizeProfile(res.profile, localSessionId);
        return lastProfile;
      });
    },
    async saveMidRunSnapshot(puzzleId, packId, payload) {
      return this.saveSnapshot(puzzleId, packId, payload);
    },
    async clearSnapshot(puzzleId, packId) {
      assignmentKey(puzzleId, packId);
      const opId = makeRandomOpId('clr');
      return enqueueRpc(async () => {
        const res = await channel.call('clearSnapshot', {
          opId,
          puzzleId,
          packId,
        });
        if (!res || res.ok !== true) {
          throw new Error(res?.error || 'GAS clearSnapshot failed');
        }
        lastProfile = normalizeProfile(res.profile, localSessionId);
        return lastProfile;
      });
    },
    async recordCompletion(entry) {
      const clean = normalizeCompletionPayload(entry);
      assignmentKey(clean.puzzleId, clean.packId);
      const opId = makeCompletionOpId(clean);
      return enqueueRpc(async () => {
        const res = await channel.call('recordCompletion', {
          opId,
          ...clean,
        });
        if (!res || res.ok !== true) {
          throw new Error(res?.error || 'GAS recordCompletion failed');
        }
        lastProfile = normalizeProfile(res.profile, localSessionId);
        return lastProfile;
      });
    },
    async flush() {
      await rpcQueue;
      return lastProfile;
    },
    destroy() {
      channel.destroy?.();
    },
  };
}
