import { assertValidDailyId, DAILY_ID_PATTERN } from './engine-contract.mjs';

/**
 * Dual-backend transport and daily puzzle rotation layer.
 * Provides identical async interfaces for LocalStorageAdapter (offline/GitHub Pages)
 * and GasTransportAdapter (single-endpoint POST /api/gas-mock and future Apps Script).
 * Strictly zero real student PII is stored or transmitted.
 */

export const TRANSPORT_SCHEMA_VERSION = 1;
export const SNAPSHOT_MAX_BYTES = 8 * 1024;
export const MAX_METRIC_LABEL_LEN = 48;
export const MAX_SHARE_STRIP_LEN = 512;

export function generateSessionId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return `anon-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
}

export function sanitizeSessionId(sessionId, fallback = null) {
  if (typeof sessionId === 'string') {
    const cleaned = sessionId.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
    if (cleaned) return cleaned;
  }
  if (typeof fallback === 'string' && fallback) {
    const cleanedFallback = fallback.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
    if (cleanedFallback) return cleanedFallback;
  }
  return generateSessionId();
}

export function assignmentKey(puzzleId, packId) {
  assertValidDailyId(puzzleId, 'puzzleId');
  assertValidDailyId(packId, 'packId');
  return `${puzzleId}:${packId}`;
}

function normalizeAssignment(item) {
  if (!item || typeof item !== 'object') {
    throw new TypeError('Pack assignment must be an object');
  }
  const puzzleId = item.puzzleId ?? item.puzzleSlug ?? 'daily';
  const packId = item.packId ?? item.pack?.id ?? item.id;
  const date = item.date ?? item.pack?.date ?? null;
  if (typeof packId !== 'string' || !packId) {
    throw new TypeError('Pack assignment requires packId or id');
  }
  return {
    key: assignmentKey(puzzleId, packId),
    puzzleId,
    packId,
    date,
    raw: item,
  };
}

/**
 * Selects the next puzzle/pack assignment according to the canonical rotation policy:
 *  1) todayKey's date-assigned pack if present and not yet completed;
 *  2) otherwise the next unseen pack in catalog order;
 *  3) once all packs have been seen, cycles through seen packs in the exact order
 *     first encountered (profile.seenOrder[]).
 */
export function pickNextAssignment(packs, profile = {}, todayKey = null, options = {}) {
  if (!Array.isArray(packs) || packs.length === 0) return null;

  const normalized = packs.map(normalizeAssignment);
  const byKey = new Map();
  for (const entry of normalized) {
    if (!byKey.has(entry.key)) byKey.set(entry.key, entry);
  }

  const seenOrder = Array.isArray(profile?.seenOrder) ? profile.seenOrder : [];
  const completedById = profile?.completedById && typeof profile.completedById === 'object'
    ? profile.completedById
    : {};
  const seenSet = new Set(seenOrder);

  // 1) Today's date-assigned pack if uncompleted
  if (typeof todayKey === 'string' && todayKey) {
    const todayMatch = normalized.find(
      (entry) => entry.date === todayKey && !Object.hasOwn(completedById, entry.key),
    );
    if (todayMatch) return todayMatch.raw;
  }

  // 2) Next unseen pack in order
  const unseen = normalized.find(
    (entry) => !seenSet.has(entry.key) && !Object.hasOwn(completedById, entry.key),
  );
  if (unseen) return unseen.raw;

  // 3) Cycle through seen packs in exact first-encountered order (seenOrder[])
  const orderedKeys = [];
  const pushed = new Set();
  for (const key of seenOrder) {
    if (byKey.has(key) && !pushed.has(key)) {
      pushed.add(key);
      orderedKeys.push(key);
    }
  }
  for (const entry of normalized) {
    if (!pushed.has(entry.key)) {
      pushed.add(entry.key);
      orderedKeys.push(entry.key);
    }
  }

  if (orderedKeys.length === 0) return normalized[0].raw;

  const anchorKey = options.currentKey ?? profile?.lastCompletedKey ?? null;
  if (anchorKey) {
    const idx = orderedKeys.indexOf(anchorKey);
    if (idx >= 0) {
      const nextKey = orderedKeys[(idx + 1) % orderedKeys.length];
      return byKey.get(nextKey).raw;
    }
  }
  return byKey.get(orderedKeys[0]).raw;
}

export function createEmptyProfile(sessionId = null) {
  return {
    v: TRANSPORT_SCHEMA_VERSION,
    rev: 0,
    sessionId: sanitizeSessionId(sessionId),
    seenOrder: [],
    completedById: {},
    snapshotsByKey: {},
    leaderboardEntries: [],
    lastCompletedKey: null,
  };
}

function cloneJsonSafe(value) {
  if (value === undefined) return null;
  return JSON.parse(JSON.stringify(value));
}

export function normalizeProfile(raw, fallbackSessionId = null) {
  const cleanFallback = sanitizeSessionId(fallbackSessionId);
  const base = createEmptyProfile(cleanFallback);
  if (!raw || typeof raw !== 'object') return base;

  const seenOrder = [];
  const seenSet = new Set();
  if (Array.isArray(raw.seenOrder)) {
    for (const key of raw.seenOrder) {
      if (typeof key === 'string' && key && !seenSet.has(key)) {
        seenSet.add(key);
        seenOrder.push(key);
      }
    }
  }

  const rev = Number.isInteger(raw.rev) && raw.rev >= 0 ? raw.rev : 0;

  return {
    v: TRANSPORT_SCHEMA_VERSION,
    rev,
    sessionId: sanitizeSessionId(raw.sessionId, cleanFallback),
    seenOrder,
    completedById: raw.completedById && typeof raw.completedById === 'object' && !Array.isArray(raw.completedById)
      ? cloneJsonSafe(raw.completedById)
      : {},
    snapshotsByKey: raw.snapshotsByKey && typeof raw.snapshotsByKey === 'object' && !Array.isArray(raw.snapshotsByKey)
      ? cloneJsonSafe(raw.snapshotsByKey)
      : {},
    leaderboardEntries: Array.isArray(raw.leaderboardEntries)
      ? cloneJsonSafe(raw.leaderboardEntries)
      : [],
    lastCompletedKey: typeof raw.lastCompletedKey === 'string' && raw.lastCompletedKey ? raw.lastCompletedKey : null,
  };
}

function validateNonNegativeInt(value, fieldName, defaultValue = 0) {
  if (value === undefined) return defaultValue;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new TypeError(`Completion payload.${fieldName} must be a finite nonnegative number`);
  }
  return Math.round(value);
}

function sanitizeOptionalScalarId(value, maxLen = 64) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw new TypeError('Identifier field must be a string or number when provided');
  }
  const cleaned = String(value).trim().replace(/[^a-zA-Z0-9._-]/g, '').slice(0, maxLen);
  return cleaned || null;
}

function sanitizeOptionalDateKey(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return trimmed;
}

export function normalizeCompletionPayload(entry) {
  if (!entry || typeof entry !== 'object') {
    throw new TypeError('Completion payload must be an object');
  }
  if ('v' in entry && entry.v !== undefined && entry.v !== TRANSPORT_SCHEMA_VERSION) {
    throw new TypeError(`Unsupported payload version: ${entry.v}`);
  }
  const puzzleId = typeof entry.puzzleId === 'string' ? entry.puzzleId.trim() : '';
  const packId = typeof entry.packId === 'string' ? entry.packId.trim() : '';
  if (!DAILY_ID_PATTERN.test(puzzleId) || !DAILY_ID_PATTERN.test(packId)) {
    throw new TypeError('Completion payload puzzleId and packId must match /^[a-z0-9-]+$/');
  }
  if (typeof entry.par !== 'number' || !Number.isFinite(entry.par) || entry.par <= 0) {
    throw new TypeError('Completion payload requires positive finite par');
  }
  if (typeof entry.score !== 'number' || !Number.isFinite(entry.score) || entry.score < 0) {
    throw new TypeError('Completion payload requires finite nonnegative score');
  }

  const rawMetricLabel = typeof entry.metricLabel === 'string' ? entry.metricLabel.trim() : '';
  const metricLabel = (rawMetricLabel || 'moves').slice(0, MAX_METRIC_LABEL_LEN);
  const shareStrip = typeof entry.shareStrip === 'string'
    ? entry.shareStrip.slice(0, MAX_SHARE_STRIP_LEN)
    : '';

  const normalized = {
    puzzleId,
    packId,
    solved: Boolean(entry.solved),
    par: entry.par,
    score: entry.score,
    metricLabel,
    durationMs: validateNonNegativeInt(entry.durationMs, 'durationMs', 0),
    actionCount: validateNonNegativeInt(entry.actionCount, 'actionCount', 0),
    undoCount: validateNonNegativeInt(entry.undoCount, 'undoCount', 0),
    hintCount: validateNonNegativeInt(entry.hintCount, 'hintCount', 0),
    resetCount: validateNonNegativeInt(entry.resetCount, 'resetCount', 0),
    packRev: sanitizeOptionalScalarId(entry.packRev, 48),
    runId: sanitizeOptionalScalarId(entry.runId, 64),
    shareStrip,
  };

  const completedDate = sanitizeOptionalDateKey(entry.completedDate ?? entry.dateKey);
  if (completedDate) {
    normalized.completedDate = completedDate;
  }
  if (typeof entry.takeaway === 'string') {
    normalized.takeaway = entry.takeaway.slice(0, 512);
  }
  if (typeof entry.apConnection === 'string') {
    normalized.apConnection = entry.apConnection.slice(0, 512);
  }
  if (entry.finalState !== undefined && entry.finalState !== null) {
    normalized.finalState = cloneJsonSafe(entry.finalState);
  }

  return normalized;
}

export function buildSnapshotEntry(puzzleId, packId, payload, nowIso = new Date().toISOString()) {
  assignmentKey(puzzleId, packId);
  const isEnvelope =
    payload !== null &&
    typeof payload === 'object' &&
    !Array.isArray(payload) &&
    'state' in payload &&
    'shell' in payload;

  if (isEnvelope) {
    return {
      puzzleId,
      packId,
      updatedAt: nowIso,
      packRev: sanitizeOptionalScalarId(payload.packRev, 48),
      state: cloneJsonSafe(payload.state),
      shell: cloneJsonSafe(payload.shell),
    };
  }
  return {
    puzzleId,
    packId,
    updatedAt: nowIso,
    state: cloneJsonSafe(payload),
  };
}

export function getSerializedByteLength(value) {
  const json = JSON.stringify(value);
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(json).length;
  }
  return Buffer.byteLength(json, 'utf8');
}

export function applySeenToProfile(profile, puzzleId, packId) {
  const next = normalizeProfile(profile);
  const key = assignmentKey(puzzleId, packId);
  if (!next.seenOrder.includes(key)) {
    next.seenOrder.push(key);
    next.rev += 1;
  }
  return next;
}

export function applySnapshotToProfile(profile, puzzleId, packId, payload, nowIso = new Date().toISOString()) {
  const next = normalizeProfile(profile);
  const key = assignmentKey(puzzleId, packId);
  if (!next.seenOrder.includes(key)) {
    next.seenOrder.push(key);
  }
  next.snapshotsByKey[key] = buildSnapshotEntry(puzzleId, packId, payload, nowIso);
  next.rev += 1;
  return next;
}

export function clearSnapshotFromProfile(profile, puzzleId, packId) {
  const next = normalizeProfile(profile);
  const key = assignmentKey(puzzleId, packId);
  if (Object.hasOwn(next.snapshotsByKey, key)) {
    delete next.snapshotsByKey[key];
    next.rev += 1;
  }
  return next;
}

function computeBestScore(existing, clean) {
  if (!existing) return clean.score;
  const prevBest = typeof existing.bestScore === 'number' ? existing.bestScore : existing.score;
  if (clean.solved && !existing.solved) return clean.score;
  if (!clean.solved && existing.solved) return prevBest;
  return Math.min(prevBest, clean.score);
}

export function applyCompletionToProfile(profile, entry, nowIso = new Date().toISOString()) {
  const clean = normalizeCompletionPayload(entry);
  const next = normalizeProfile(profile);
  const key = assignmentKey(clean.puzzleId, clean.packId);
  if (!next.seenOrder.includes(key)) {
    next.seenOrder.push(key);
  }

  delete next.snapshotsByKey[key];

  const existing = next.completedById[key];
  if (existing && clean.runId && existing.lastRunId === clean.runId) {
    return { profile: next, completion: existing, deduplicated: true };
  }

  const firstScore = existing ? (existing.firstScore ?? existing.score ?? clean.score) : clean.score;
  const bestScore = computeBestScore(existing, clean);
  const lastScore = clean.score;
  const attempts = (existing?.attempts ?? 0) + 1;

  const completedDate = clean.completedDate ?? existing?.completedDate ?? null;
  const record = {
    ...clean,
    ...(completedDate ? { completedDate } : {}),
    key,
    firstScore,
    bestScore,
    lastScore,
    attempts,
    lastRunId: clean.runId,
    firstCompletedAt: existing?.firstCompletedAt ?? nowIso,
    lastCompletedAt: nowIso,
  };
  next.completedById[key] = record;
  next.lastCompletedKey = key;
  next.rev += 1;

  const leaderboardRecord = {
    sessionId: next.sessionId,
    key,
    puzzleId: clean.puzzleId,
    packId: clean.packId,
    solved: clean.solved,
    par: clean.par,
    score: clean.score,
    firstScore,
    bestScore,
    lastScore,
    metricLabel: clean.metricLabel,
    durationMs: clean.durationMs,
    actionCount: clean.actionCount,
    undoCount: clean.undoCount,
    hintCount: clean.hintCount,
    resetCount: clean.resetCount,
    packRev: clean.packRev,
    lastRunId: clean.runId,
    shareStrip: clean.shareStrip,
    completedAt: record.firstCompletedAt,
    lastCompletedAt: nowIso,
    attempts: record.attempts,
  };
  const existingIdx = next.leaderboardEntries.findIndex(
    (item) => item && item.key === key && item.sessionId === next.sessionId,
  );
  if (existingIdx >= 0) {
    next.leaderboardEntries[existingIdx] = leaderboardRecord;
  } else {
    next.leaderboardEntries.push(leaderboardRecord);
  }

  return { profile: next, completion: record, deduplicated: false };
}

function resolveSafeStorage(candidate) {
  if (candidate !== undefined && candidate !== null) {
    if (typeof candidate.getItem !== 'function' || typeof candidate.setItem !== 'function') {
      throw new TypeError('LocalStorageAdapter requires a storage implementation with getItem/setItem');
    }
    return candidate;
  }
  try {
    const ls = globalThis.localStorage;
    if (ls && typeof ls.getItem === 'function' && typeof ls.setItem === 'function') {
      return ls;
    }
  } catch {
    // SecurityError in restricted contexts
  }
  return null;
}

/**
 * LocalStorage-backed transport adapter with automatic in-memory fallback
 * on SecurityError / QuotaExceededError and identical async surface to GasTransportAdapter.
 */
export function LocalStorageAdapter(
  storageArg = undefined,
  namespace = 'daily-puzzles:v1',
  options = {},
) {
  const storage = resolveSafeStorage(storageArg);
  const memoryFallback = new Map();
  let usingFallback = !storage;
  let lastError = null;

  function safeGet(key) {
    if (storage && !usingFallback) {
      try {
        const val = storage.getItem(key);
        if (val !== null) {
          memoryFallback.set(key, val);
          return val;
        }
      } catch (err) {
        usingFallback = true;
        lastError = err;
      }
    }
    return memoryFallback.has(key) ? memoryFallback.get(key) : null;
  }

  function safeSet(key, value, { requireDurable = false } = {}) {
    const serialized = String(value);
    if (storage) {
      try {
        storage.setItem(key, serialized);
        memoryFallback.set(key, serialized);
        usingFallback = false;
        lastError = null;
        return;
      } catch (err) {
        usingFallback = true;
        lastError = err;
        if (requireDurable) {
          const durableErr = new Error(`Durable storage write failed: ${err?.message ?? String(err)}`);
          durableErr.code = 'DURABLE_SAVE_FAILED';
          durableErr.cause = err;
          throw durableErr;
        }
        memoryFallback.set(key, serialized);
        return;
      }
    }
    if (requireDurable) {
      const durableErr = new Error('Durable storage unavailable; save rejected');
      durableErr.code = 'DURABLE_SAVE_FAILED';
      if (lastError) durableErr.cause = lastError;
      throw durableErr;
    }
    memoryFallback.set(key, serialized);
  }

  function safeRemove(key) {
    memoryFallback.delete(key);
    if (storage) {
      try {
        if (typeof storage.removeItem === 'function') {
          storage.removeItem(key);
        } else {
          storage.setItem(key, '');
        }
        usingFallback = false;
        lastError = null;
      } catch (err) {
        usingFallback = true;
        lastError = err;
      }
    }
  }

  function resolveSessionId() {
    if (typeof options.sessionId === 'string' && options.sessionId.trim()) {
      return sanitizeSessionId(options.sessionId);
    }
    const sidKey = `${namespace}:session-id`;
    const existingSid = safeGet(sidKey);
    if (existingSid) {
      return sanitizeSessionId(existingSid);
    }
    const existingProfileRaw = safeGet(namespace);
    if (existingProfileRaw) {
      try {
        const parsed = JSON.parse(existingProfileRaw);
        if (parsed && typeof parsed.sessionId === 'string' && parsed.sessionId) {
          const clean = sanitizeSessionId(parsed.sessionId);
          safeSet(sidKey, clean);
          return clean;
        }
      } catch {
        // Ignore corrupt profile
      }
    }
    const fresh = generateSessionId();
    safeSet(sidKey, fresh);
    return fresh;
  }

  const sessionId = resolveSessionId();

  function readRaw() {
    const raw = safeGet(namespace);
    if (!raw) return createEmptyProfile(sessionId);
    try {
      return normalizeProfile(JSON.parse(raw), sessionId);
    } catch {
      return createEmptyProfile(sessionId);
    }
  }

  function writeRaw(profile, { requireDurable = false } = {}) {
    const normalized = normalizeProfile(profile, sessionId);
    safeSet(namespace, JSON.stringify(normalized), { requireDurable });
    return normalized;
  }

  return {
    kind: 'local',
    namespace,
    sessionId,
    isUsingFallback: () => usingFallback,
    getLastError: () => lastError,
    async bootstrap({ puzzleId = null, packId = null, markSeen = true, clearSnapshot = false, resetProfile = false } = {}) {
      let profile = resetProfile ? createEmptyProfile(sessionId) : readRaw();
      let dirty = Boolean(resetProfile);
      if (resetProfile) {
        safeRemove(namespace);
      }
      if (!resetProfile && clearSnapshot && puzzleId && packId) {
        profile = clearSnapshotFromProfile(profile, puzzleId, packId);
        dirty = true;
      }
      if (markSeen && puzzleId && packId) {
        const before = profile.rev;
        profile = applySeenToProfile(profile, puzzleId, packId);
        if (profile.rev !== before) dirty = true;
      }
      return dirty ? writeRaw(profile) : profile;
    },
    async loadProfile() {
      return readRaw();
    },
    async markSeen(puzzleId, packId) {
      return writeRaw(applySeenToProfile(readRaw(), puzzleId, packId));
    },
    async saveSnapshot(puzzleId, packId, payload, saveOptions = {}) {
      const requireDurable = Boolean(saveOptions?.requireDurable);
      assignmentKey(puzzleId, packId);
      const candidate = buildSnapshotEntry(puzzleId, packId, payload);
      if (getSerializedByteLength(candidate) > SNAPSHOT_MAX_BYTES) {
        const err = new Error(`Snapshot exceeds ${SNAPSHOT_MAX_BYTES} byte limit`);
        err.code = 'SNAPSHOT_TOO_LARGE';
        throw err;
      }
      return writeRaw(applySnapshotToProfile(readRaw(), puzzleId, packId, payload), { requireDurable });
    },
    async saveMidRunSnapshot(puzzleId, packId, payload, saveOptions = {}) {
      return this.saveSnapshot(puzzleId, packId, payload, saveOptions);
    },
    async clearSnapshot(puzzleId, packId) {
      return writeRaw(clearSnapshotFromProfile(readRaw(), puzzleId, packId));
    },
    async recordCompletion(entry, saveOptions = {}) {
      const requireDurable = Boolean(saveOptions?.requireDurable);
      const { profile } = applyCompletionToProfile(readRaw(), entry);
      return writeRaw(profile, { requireDurable });
    },
    async flush() {
      return readRaw();
    },
    async resetProfile() {
      safeRemove(namespace);
      return createEmptyProfile(sessionId);
    },
  };
}

/**
 * Single-endpoint HTTP JSON-over-text/plain transport adapter targeting POST /api/gas-mock
 * (matching Google Apps Script CORS simple-request behavior without preflight).
 */
export function GasTransportAdapter(baseUrl = '', fetchImpl = globalThis.fetch, options = {}) {
  if (typeof fetchImpl !== 'function') {
    throw new TypeError('GasTransportAdapter requires a fetch implementation');
  }
  const root = String(baseUrl ?? '').replace(/\/+$/, '');
  const sessionId = sanitizeSessionId(options.sessionId);
  let currentRev = null;
  let hasRevConflict = false;

  let pendingSnapshot = null;
  let inFlightSave = null;

  async function postGas(op, payload = {}, { keepalive = false } = {}) {
    if (hasRevConflict && op !== 'bootstrap' && op !== 'reset') {
      const conflictErr = new Error(
        `GAS transport conflict (${op}): revision conflict requires reload/reconcile before saving`,
      );
      conflictErr.code = 'REV_CONFLICT';
      conflictErr.conflict = true;
      if (currentRev !== null) conflictErr.rev = currentRev;
      throw conflictErr;
    }
    const body = JSON.stringify({
      v: TRANSPORT_SCHEMA_VERSION,
      sessionId,
      op,
      ...payload,
    });
    const response = await fetchImpl(`${root}/api/gas-mock`, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body,
      ...(keepalive ? { keepalive: true } : {}),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data || data.ok !== true || data.v !== TRANSPORT_SCHEMA_VERSION) {
      const reason = data?.error ?? `HTTP ${response.status}`;
      const error = new Error(`GAS transport request failed (${op}): ${reason}`);
      if (data?.code) error.code = data.code;
      if (data?.rev !== undefined) error.rev = data.rev;
      if (data?.code === 'REV_CONFLICT') {
        hasRevConflict = true;
        error.conflict = true;
      }
      throw error;
    }
    const profile = normalizeProfile(data.profile, sessionId);
    currentRev = profile.rev;
    hasRevConflict = false;
    return profile;
  }

  async function sendSnapshotNow(item, { keepalive = false } = {}) {
    const entry = buildSnapshotEntry(item.puzzleId, item.packId, item.payload);
    if (getSerializedByteLength(entry) > SNAPSHOT_MAX_BYTES) {
      const err = new Error(`Snapshot exceeds ${SNAPSHOT_MAX_BYTES} byte limit`);
      err.code = 'SNAPSHOT_TOO_LARGE';
      throw err;
    }
    return postGas(
      'snapshot',
      {
        puzzleId: item.puzzleId,
        packId: item.packId,
        snapshot: item.payload,
        ...(currentRev !== null ? { baseRev: currentRev } : {}),
      },
      { keepalive },
    );
  }

  function startSnapshotSave(item) {
    const promise = sendSnapshotNow(item);
    const settle = () => {
      if (pendingSnapshot) {
        const next = pendingSnapshot;
        pendingSnapshot = null;
        const nextPromise = startSnapshotSave(next);
        nextPromise.then(
          (profile) => next.waiters.forEach((w) => w.resolve(profile)),
          (err) => next.waiters.forEach((w) => w.reject(err)),
        );
      } else {
        inFlightSave = null;
      }
    };
    inFlightSave = promise.then(settle, settle);
    return promise;
  }

  return {
    kind: 'gas',
    baseUrl: root,
    sessionId,
    getRev: () => currentRev,
    isConflicted: () => hasRevConflict,
    async bootstrap({ puzzleId = null, packId = null, markSeen = true, clearSnapshot = false, resetProfile = false } = {}) {
      const payload = {};
      if (resetProfile) {
        payload.resetProfile = true;
      }
      if (puzzleId && packId) {
        assignmentKey(puzzleId, packId);
        payload.puzzleId = puzzleId;
        payload.packId = packId;
        payload.markSeen = Boolean(markSeen);
        payload.clearSnapshot = Boolean(clearSnapshot);
      }
      return postGas('bootstrap', payload);
    },
    async loadProfile() {
      return postGas('bootstrap', {});
    },
    async markSeen(puzzleId, packId) {
      assignmentKey(puzzleId, packId);
      return postGas('seen', {
        puzzleId,
        packId,
        ...(currentRev !== null ? { baseRev: currentRev } : {}),
      });
    },
    async saveSnapshot(puzzleId, packId, payload) {
      assignmentKey(puzzleId, packId);
      // Pre-validate size synchronously so oversized payloads fail fast
      const candidate = buildSnapshotEntry(puzzleId, packId, payload);
      if (getSerializedByteLength(candidate) > SNAPSHOT_MAX_BYTES) {
        const err = new Error(`Snapshot exceeds ${SNAPSHOT_MAX_BYTES} byte limit`);
        err.code = 'SNAPSHOT_TOO_LARGE';
        throw err;
      }

      if (!inFlightSave) {
        return startSnapshotSave({ puzzleId, packId, payload });
      }

      return new Promise((resolve, reject) => {
        if (pendingSnapshot) {
          const prevWaiters = pendingSnapshot.waiters;
          pendingSnapshot = {
            puzzleId,
            packId,
            payload,
            waiters: [...prevWaiters, { resolve, reject }],
          };
        } else {
          pendingSnapshot = {
            puzzleId,
            packId,
            payload,
            waiters: [{ resolve, reject }],
          };
        }
      });
    },
    async saveMidRunSnapshot(puzzleId, packId, payload) {
      return this.saveSnapshot(puzzleId, packId, payload);
    },
    async flush({ keepalive = false } = {}) {
      if (pendingSnapshot) {
        const next = pendingSnapshot;
        pendingSnapshot = null;
        try {
          const profile = await sendSnapshotNow(next, { keepalive });
          next.waiters.forEach((w) => w.resolve(profile));
          return profile;
        } catch (error) {
          next.waiters.forEach((w) => w.reject(error));
          throw error;
        }
      }
      return null;
    },
    async clearSnapshot(puzzleId, packId) {
      const key = assignmentKey(puzzleId, packId);
      if (pendingSnapshot && assignmentKey(pendingSnapshot.puzzleId, pendingSnapshot.packId) === key) {
        const dropped = pendingSnapshot;
        pendingSnapshot = null;
        dropped.waiters.forEach((w) => w.resolve(null));
      }
      if (inFlightSave) {
        await inFlightSave.catch(() => {});
      }
      return postGas('clearSnapshot', {
        puzzleId,
        packId,
        ...(currentRev !== null ? { baseRev: currentRev } : {}),
      });
    },
    async recordCompletion(entry) {
      const clean = normalizeCompletionPayload(entry);
      const key = assignmentKey(clean.puzzleId, clean.packId);
      if (pendingSnapshot && assignmentKey(pendingSnapshot.puzzleId, pendingSnapshot.packId) === key) {
        const dropped = pendingSnapshot;
        pendingSnapshot = null;
        dropped.waiters.forEach((w) => w.resolve(null));
      }
      if (inFlightSave) {
        await inFlightSave.catch(() => {});
      }
      return postGas('completion', {
        ...clean,
        ...(currentRev !== null ? { baseRev: currentRev } : {}),
      });
    },
    async resetProfile() {
      pendingSnapshot = null;
      return postGas('reset', {});
    },
  };
}
