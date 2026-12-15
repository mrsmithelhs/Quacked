/**
 * Local/review-only structured telemetry ring buffer.
 * Inactive (no-op) unless ?review=1 or explicit test/review mode is enabled.
 * Strictly zero real student PII is recorded or exported.
 */

export const TELEMETRY_EVENTS = Object.freeze([
  'loaded',
  'first_action_ms',
  'action',
  'action_rejected',
  'undo',
  'reset',
  'hint',
  'sim_run',
  'probe_result',
  'reload_restored',
  'restore_failed',
  'reduced_motion_toggle', // deprecated: OS prefers-reduced-motion drives reducedMotion
  'visibilitychange',
  'opener_open',
  'opener_close',
  'solved_ms',
  'loss',
  'abandon',
  'save_failed',
]);

const COMMON_DETAIL_KEYS = new Set([
  'puzzleId',
  'packId',
  'viewport',
  'reducedMotion',
  'viewFingerprint',
  'progress',
  'practiceReplay',
]);

export const EVENT_DETAIL_ALLOWLIST = Object.freeze({
  loaded: new Set(['empty', 'resetOnLoad', 'restoredFromCompletion', 'practiceReplay']),
  first_action_ms: new Set(['ms', 'type']),
  action: new Set([
    'type',
    'kind',
    'solved',
    'probesUsed',
    'gateIndex',
    'active',
    'accepted',
    'stencilId',
    'edgeId',
    'placed',
    'columnId',
    'level',
    'blurCost',
    'matchedCount',
    'exposedCount',
    'dir',
    'moves',
    'desyncCount',
    'stalledA',
    'stalledB',
    'nodeId',
    'ingredientId',
    'inspectionsUsed',
    'sensorId',
    'cellId',
    'wrongAttempts',
    'rings',
    'matchedMics',
    'totalMics',
    'pushed',
    'pushes',
    'litReceivers',
    'totalReceivers',
    'openGates',
    'totalGates',
    'cablesPlaced',
    'cableBudget',
    'tokenId',
    'trayIndex',
    'shift',
    'checks',
    'trayOkCount',
    'totalTrays',
    'row',
    'pinsUsed',
    'cleanCols',
    'switchId',
    'flips',
    'openDoors',
    'flipper',
    'setting',
    'delivered',
    'launches',
    'value',
    'filled',
  ]),
  action_rejected: new Set(['type', 'reason', 'accepted']),
  undo: new Set(['actionCount', 'undoCount', 'delegated']),
  reset: new Set(['preservedIrreversible', 'practiceReplay', 'resetCount']),
  hint: new Set(['hintIndex', 'targetIds']),
  sim_run: new Set([
    'type',
    'testRuns',
    'delivered',
    'launches',
    'solved',
    'full',
    'missing',
    'checkRuns',
    'dupCount',
    'brokenGateCount',
    'swaps',
    'allValid',
    'satisfiedLanes',
    'totalLanes',
    'shadowedRulesCount',
    'failReason',
    'weakLinkCount',
    'poweredBooths',
    'totalBooths',
  ]),
  probe_result: new Set([
    'type',
    'probeIndex',
    'pass',
    'eliminatedNow',
    'remainingCards',
    'probeBudgetLeft',
    'matched',
    'probeCount',
    'edgeKey',
  ]),
  swap_rules: new Set(['type', 'swaps', 'fromIndex', 'toIndex', 'fromRuleId', 'toRuleId', 'swapCost']),
  reload_restored: new Set(['elapsedMs', 'actionCount']),
  restore_failed: new Set(['reason', 'tamperedBlocked']),
  reduced_motion_toggle: new Set(['reducedMotion']),
  visibilitychange: new Set(['visible', 'elapsedMs']),
  opener_open: new Set(['source', 'trigger']),
  opener_close: new Set(['source', 'trigger']),
  solved_ms: new Set(['ms', 'score', 'par']),
  loss: new Set(['ms', 'score', 'par', 'probesUsed']),
  abandon: new Set(['elapsedMs', 'actionCount', 'reason']),
  save_failed: new Set(['op', 'errorCode', 'type']),
});

const FORBIDDEN_PII_KEYS = new Set([
  'email',
  'studentName',
  'studentId',
  'realName',
  'fullName',
  'phone',
  'address',
  'userName',
  'username',
  'displayName',
  'freeText',
  'rawInput',
  'promptInput',
  'comment',
  'note',
  'password',
  'token',
  'secret',
  'solution',
  'answer',
  'code',
]);

const MAX_SCALAR_STRING_LEN = 64;
const MAX_OBJECT_KEYS = 16;
const MAX_ARRAY_ITEMS = 16;
const MAX_FINGERPRINT_KEYS = 24;
const MAX_FINGERPRINT_ARRAY_ITEMS = 32;

const FORBIDDEN_FINGERPRINT_KEYS = new Set([
  ...FORBIDDEN_PII_KEYS,
  'solutions',
  'answers',
  'secrets',
  'correctAnswer',
  'correctAnswers',
  'hiddenSolution',
  'winningCode',
]);

const FORBIDDEN_KEY_PATTERN =
  /(guardian|mobile|phone|email|address|student|realName|fullName|userName|displayName|freeText|rawInput|promptInput|password|secret|solution|answer|correct|winning|hidden|^token$|authToken|bootToken|csrfToken|sessionToken)/i;

function isForbiddenTelemetryKey(key) {
  return FORBIDDEN_PII_KEYS.has(key) || FORBIDDEN_FINGERPRINT_KEYS.has(key) || FORBIDDEN_KEY_PATTERN.test(key);
}

const PROGRESS_ALLOWED_KEYS = new Set([
  'value',
  'aligned',
  'total',
  'current',
  'max',
  'solved',
  'pct',
  'moves',
  'steps',
  'checks',
  'cost',
  'par',
  'probes',
  'flips',
  'pushes',
  'gates',
  'pins',
  'tested',
  'openDoors',
  'blurCost',
  'matchedRows',
  'totalRows',
  'uniqueRowsRemaining',
  'runCount',
  'filled',
  'litReceivers',
  'openGates',
  'desyncCount',
  'delivered',
  'cleanCols',
  'exposedCount',
  'pinsUsed',
  'wrongAttempts',
  'spoofCount',
  'rings',
  'matchedMics',
  'totalMics',
]);

const EXPORT_META_ALLOWLIST = new Set([
  'puzzleId',
  'puzzleSlug',
  'packId',
  'theme',
  'backdrop',
  'viewport',
  'reducedMotion',
  'practiceReplay',
  'empty',
  'host',
  'mode',
  'source',
  'label',
]);

export function isReviewMode(search = typeof location !== 'undefined' ? location.search : '') {
  if (typeof search !== 'string' || !search) return false;
  const params = new URLSearchParams(search);
  return params.get('review') === '1';
}

function generateId(prefix = 'run') {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}-${globalThis.crypto.randomUUID()}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
}

function generateRunId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return generateId('run');
}

function normalizePointTuple(pt) {
  if (Array.isArray(pt) && pt.length === 2 && Number.isInteger(pt[0]) && Number.isInteger(pt[1])) {
    return [pt[0], pt[1]];
  }
  if (pt && typeof pt === 'object' && Number.isInteger(pt.r) && Number.isInteger(pt.c)) {
    return [pt.r, pt.c];
  }
  return null;
}

function projectFingerprintView(view) {
  const out = {};

  if (typeof view.packId === 'string') out.packId = view.packId;
  for (const numKey of [
    'remainingProbes',
    'probeBudget',
    'candidatePoolSize',
    'swaps',
    'testRuns',
    'moves',
    'par',
    'matchingCount',
    'gridSize',
    'matchedCount',
    'totalCells',
    'cancelledCount',
    'wallsPlaced',
    'wallBudget',
    'runCount',
    'totalGates',
    'probeCount',
    'wrongAttempts',
    'inspectionsUsed',
    'rings',
    'matchedMics',
    'totalMics',
    'pushes',
    'litReceivers',
    'openGates',
    'cablesPlaced',
    'cableBudget',
    'poweredBooths',
    'totalBooths',
    'weakLinkCount',
    'checks',
    'assignedCount',
    'totalTokens',
    'matchedTraysOnLastCheck',
    'cleanCount',
    'pinsUsed',
    'pinsRemaining',
    'requiredCleanCols',
    'maxPins',
    'flips',
    'doorCount',
    'activeSwitchCount',
  ]) {
    if (typeof view[numKey] === 'number' && Number.isFinite(view[numKey])) {
      out[numKey] = view[numKey];
    }
  }
  for (const boolKey of ['solved', 'failed', 'tested', 'canUndo', 'complete', 'committed']) {
    if (typeof view[boolKey] === 'boolean') {
      out[boolKey] = view[boolKey];
    }
  }
  for (const idKey of ['guessedCardId', 'revealedCardId', 'candidate', 'selectedCell', 'chosenId', 'matchedRouteId', 'lastProbeEdge']) {
    if (typeof view[idKey] === 'string' || view[idKey] === null) {
      out[idKey] = view[idKey];
    }
  }
  const posA = normalizePointTuple(view.posA ?? view.pondA?.pos);
  if (posA) out.posA = posA;
  const posB = normalizePointTuple(view.posB ?? view.pondB?.pos);
  if (posB) out.posB = posB;
  const bell = normalizePointTuple(view.bell);
  if (bell) out.bell = bell;
  const lastBell = normalizePointTuple(view.lastBell);
  if (lastBell) out.lastBell = lastBell;
  const drone = normalizePointTuple(view.drone);
  if (drone) out.drone = drone;
  if (Array.isArray(view.pins)) {
    out.pins = view.pins
      .map((p) => {
        const pt = normalizePointTuple(p);
        return pt ? `${pt[0]},${pt[1]}` : (typeof p === 'string' ? p : null);
      })
      .filter(Boolean)
      .sort();
  }
  if (Array.isArray(view.mirrors)) {
    out.mirrors = view.mirrors.map((m) => ({
      id: typeof m?.id === 'string' ? m.id : '',
      r: Number.isInteger(m?.r) ? m.r : 0,
      c: Number.isInteger(m?.c) ? m.c : 0,
    }));
  }
  if (view.levelsByColumnId && typeof view.levelsByColumnId === 'object' && !Array.isArray(view.levelsByColumnId)) {
    const entries = Object.entries(view.levelsByColumnId)
      .filter(([colId, lvl]) => typeof colId === 'string' && Number.isInteger(lvl))
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    if (entries.length > 0) {
      out.levelsByColumnId = entries;
    }
  } else if (Array.isArray(view.columns)) {
    const entries = view.columns
      .filter((c) => c && typeof c.id === 'string' && Number.isInteger(c.level))
      .map((c) => [c.id, c.level])
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    if (entries.length > 0) {
      out.levelsByColumnId = entries;
    }
  }
  if (Array.isArray(view.switches)) {
    out.switches = view.switches.map((s) => (s && typeof s === 'object' ? Boolean(s.active) : Boolean(s)));
  }
  if (Array.isArray(view.switchStates)) {
    out.switchStates = view.switchStates.map(Boolean);
  }
  if (Array.isArray(view.openDoorNumbers)) {
    out.openDoorNumbers = view.openDoorNumbers.filter((n) => Number.isInteger(n));
  }
  // Batch 6A: Pneumatic Pod Post — aggregate run-outcome signals only. Explicitly
  // excludes setup/currentArrows/trace/gates/targets (answer-attempt revealing).
  if (Number.isInteger(view.podsDelivered)) {
    out.podsDelivered = view.podsDelivered;
  }
  if (Number.isInteger(view.podsRemaining)) {
    out.podsRemaining = view.podsRemaining;
  }
  if (Number.isInteger(view.launches)) {
    out.launches = view.launches;
  }
  if (typeof view.runComplete === 'boolean') {
    out.runComplete = view.runComplete;
  }
  if (typeof view.binsMatch === 'boolean') {
    out.binsMatch = view.binsMatch;
  }
  if (typeof view.arrowsMatch === 'boolean') {
    out.arrowsMatch = view.arrowsMatch;
  }
  if (Array.isArray(view.bins)) {
    out.bins = view.bins.filter((n) => Number.isInteger(n));
  }
  if (Array.isArray(view.visits)) {
    out.visits = view.visits.filter((n) => Number.isInteger(n));
  }
  // Batch 6A: Gate Heights — visible board cells (player entries + givens only,
  // never hidden answers); domIds omitted. The `size` view key is unique to
  // Gate Heights, so this branch cannot collide with other puzzles' `cells`.
  if (Array.isArray(view.cells) && Number.isInteger(view.size) && (view.size === 3 || view.size === 4 || view.size === 5)) {
    out.ghCells = view.cells
      .filter((c) => c && Number.isInteger(c.r) && Number.isInteger(c.c))
      .map((c) => ({
        r: c.r,
        c: c.c,
        value: Number.isInteger(c.value) ? c.value : 0,
        given: Boolean(c.given),
        duplicate: Boolean(c.duplicate),
        inBrokenGate: Boolean(c.inBrokenGate),
      }));
  }
  if (Array.isArray(view.cables)) {
    out.cables = view.cables.filter((c) => typeof c === 'string').slice().sort();
  }
  if (Array.isArray(view.trays) && view.trays.some((t) => t && typeof t === 'object' && !Array.isArray(t))) {
    out.trayDials = view.trays.map((t) => ({
      id: typeof t?.id === 'string' ? t.id : '',
      shift: Number.isInteger(t?.shift) ? t.shift : 0,
      count: Number.isInteger(t?.count) ? t.count : 0,
      ...(Array.isArray(t?.tokens)
        ? {
            tokenIds: t.tokens
              .filter((tok) => tok && typeof tok.id === 'string')
              .map((tok) => tok.id)
              .sort(),
          }
        : {}),
    }));
  }
  if (Array.isArray(view.tokens)) {
    out.tokenTrays = view.tokens
      .filter((tok) => tok && typeof tok.id === 'string')
      .map((tok) => [tok.id, Number.isInteger(tok.trayIndex) ? tok.trayIndex : -1])
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  }
  if (Array.isArray(view.shifts)) {
    out.shifts = view.shifts.filter((n) => Number.isInteger(n));
  }
  if (Array.isArray(view.cleanCols)) {
    out.cleanCols = view.cleanCols.filter((n) => Number.isInteger(n));
  }
  if (Array.isArray(view.rotations)) {
    out.rotations = view.rotations.map((n) => (Number.isInteger(n) ? ((n % 4) + 4) % 4 : 0));
  }
  if (Array.isArray(view.stencils)) {
    out.stencilRotations = view.stencils.map((s) => ({
      id: typeof s?.id === 'string' ? s.id : '',
      rotation: Number.isInteger(s?.rotation) ? ((s.rotation % 4) + 4) % 4 : 0,
    }));
  }
  if (Array.isArray(view.walls)) {
    out.walls = view.walls.filter((w) => typeof w === 'string').slice().sort();
  }
  if (Array.isArray(view.edgeIndices)) {
    out.edgeIndices = view.edgeIndices.filter((n) => Number.isInteger(n)).slice().sort((a, b) => a - b);
  }
  if (Array.isArray(view.ruleIndices)) {
    out.ruleIndices = view.ruleIndices.filter((n) => Number.isInteger(n)).slice().sort((a, b) => a - b);
  }
  if (Array.isArray(view.selectedLiars)) {
    out.selectedLiars = view.selectedLiars.filter((id) => typeof id === 'string').slice().sort();
  }
  if (view.visibleSensors && typeof view.visibleSensors === 'object' && !Array.isArray(view.visibleSensors)) {
    const entries = Object.entries(view.visibleSensors)
      .filter(([sensorId, visible]) => typeof sensorId === 'string' && typeof visible === 'boolean')
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    if (entries.length > 0) {
      out.visibleSensors = entries;
    }
  }
  if (Array.isArray(view.nodes)) {
    out.inspectedNodes = view.nodes
      .filter((n) => n && n.inspected && typeof n.id === 'string')
      .map((n) => n.id)
      .sort();
  }
  for (const arrKey of ['eliminatedCardIds', 'survivingCardIds', 'ruleOrder']) {
    if (Array.isArray(view[arrKey])) {
      out[arrKey] = view[arrKey].filter((item) => typeof item === 'string');
    }
  }
  if (Array.isArray(view.probes)) {
    // Explicitly omit probes[].code so zero user-entered text is hashed
    out.probes = view.probes.map((p, idx) => ({
      index: Number.isFinite(p?.index) ? p.index : idx + 1,
      pass: Boolean(p?.pass),
    }));
  }
  if (Array.isArray(view.cards)) {
    out.cards = view.cards.map((c) => ({
      id: typeof c?.id === 'string' ? c.id : '',
      eliminated: Boolean(c?.eliminated),
    }));
  }
  if (view.evaluation && typeof view.evaluation === 'object') {
    const ev = view.evaluation;
    out.evaluation = {
      allValid: Boolean(ev.allValid),
      allLanesBalanced: Boolean(ev.allLanesBalanced),
      allConstraintsSatisfied: Boolean(ev.allConstraintsSatisfied),
      laneStats: Array.isArray(ev.laneStats)
        ? ev.laneStats.map((l) => ({ id: l?.id ?? '', count: Number(l?.count ?? 0), status: l?.status ?? '' }))
        : [],
      constraintStats: Array.isArray(ev.constraintStats)
        ? ev.constraintStats.map((c) => ({ id: c?.id ?? '', satisfied: Boolean(c?.satisfied) }))
        : [],
      ruleStats: Array.isArray(ev.ruleStats)
        ? ev.ruleStats.map((r) => ({
            ruleId: r?.ruleId ?? '',
            hits: Number(r?.hits ?? 0),
            shadowedCount: Number(r?.shadowedCount ?? 0),
          }))
        : [],
    };
  }

  return out;
}

function sanitizeFingerprintArray(arr) {
  const out = [];
  for (let i = 0; i < arr.length && out.length < MAX_FINGERPRINT_ARRAY_ITEMS; i += 1) {
    const item = arr[i];
    if (typeof item === 'number' && Number.isInteger(item)) {
      out.push(item);
    } else if (typeof item === 'string') {
      const clean = sanitizeScalar(item);
      if (clean !== undefined) out.push(clean);
    }
  }
  return out;
}

function sanitizeFingerprintProjection(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const keys = Object.keys(raw).sort();
  const clean = {};
  let count = 0;
  for (const key of keys) {
    if (count >= MAX_FINGERPRINT_KEYS) break;
    if (isForbiddenTelemetryKey(key)) continue;
    const val = raw[key];
    if (val === null) {
      clean[key] = null;
      count += 1;
      continue;
    }
    if (typeof val === 'boolean') {
      clean[key] = val;
      count += 1;
      continue;
    }
    if (typeof val === 'number') {
      if (Number.isFinite(val)) {
        clean[key] = val;
        count += 1;
      }
      continue;
    }
    if (typeof val === 'string') {
      const scalar = sanitizeScalar(val);
      if (scalar !== undefined) {
        clean[key] = scalar;
        count += 1;
      }
      continue;
    }
    if (Array.isArray(val)) {
      clean[key] = sanitizeFingerprintArray(val);
      count += 1;
    }
  }
  return clean;
}

function resolveFingerprintHook(engineOrEntry) {
  if (typeof engineOrEntry === 'function') return engineOrEntry;
  if (engineOrEntry && typeof engineOrEntry === 'object') {
    if (typeof engineOrEntry.getFingerprintView === 'function') {
      return (v) => engineOrEntry.getFingerprintView(v);
    }
    if (engineOrEntry.engine && typeof engineOrEntry.engine.getFingerprintView === 'function') {
      return (v) => engineOrEntry.engine.getFingerprintView(v);
    }
  }
  return null;
}

/**
 * Computes a deterministic structural hash from an input/secret-free projection of getView().
 * When `engineOrEntry` supplies `getFingerprintView(view)`, that pure hook is invoked and
 * sanitized (`FORBIDDEN_PII_KEYS` and solution keys stripped, finite scalars / short strings /
 * small integer or string arrays only) before hashing. Falls back to `projectFingerprintView`.
 */
export function computeViewFingerprint(view, engineOrEntry = null) {
  if (view === null || typeof view !== 'object') return 'fp-empty';
  const hook = resolveFingerprintHook(engineOrEntry);
  let projection = null;
  if (hook) {
    try {
      projection = sanitizeFingerprintProjection(hook(view));
    } catch {
      projection = null;
    }
  }
  if (!projection) {
    projection = projectFingerprintView(view);
  }
  let serialized = '';
  try {
    serialized = JSON.stringify(projection);
  } catch {
    return 'fp-unserializable';
  }
  let hash = 0x811c9dc5;
  for (let i = 0; i < serialized.length; i += 1) {
    hash ^= serialized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `fp-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function sanitizeScalar(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return '';
    if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(trimmed)) return '[redacted]';
    return trimmed.slice(0, MAX_SCALAR_STRING_LEN);
  }
  return undefined;
}

function sanitizeDetail(detail, depth = 0) {
  if (detail === null || detail === undefined) return {};
  if (typeof detail !== 'object') {
    const scalar = sanitizeScalar(detail);
    return scalar === undefined ? {} : { value: scalar };
  }
  if (depth > 2) return {};
  if (Array.isArray(detail)) {
    const out = [];
    for (let i = 0; i < Math.min(detail.length, MAX_ARRAY_ITEMS); i += 1) {
      const item = detail[i];
      if (item !== null && typeof item === 'object') {
        out.push(sanitizeDetail(item, depth + 1));
      } else {
        const scalar = sanitizeScalar(item);
        if (scalar !== undefined) out.push(scalar);
      }
    }
    return out;
  }
  const clean = {};
  let count = 0;
  for (const [key, value] of Object.entries(detail)) {
    if (count >= MAX_OBJECT_KEYS) break;
    if (isForbiddenTelemetryKey(key)) continue;
    if (value === null || value === undefined || typeof value === 'function' || typeof value === 'symbol') continue;
    if (typeof value === 'object') {
      clean[key] = sanitizeDetail(value, depth + 1);
      count += 1;
    } else {
      const scalar = sanitizeScalar(value);
      if (scalar !== undefined) {
        clean[key] = scalar;
        count += 1;
      }
    }
  }
  return clean;
}

const BOOLEAN_DETAIL_KEYS = new Set([
  'empty',
  'resetOnLoad',
  'restoredFromCompletion',
  'practiceReplay',
  'reducedMotion',
  'solved',
  'active',
  'accepted',
  'placed',
  'stalledA',
  'stalledB',
  'pushed',
  'full',
  'allValid',
  'pass',
  'matched',
  'tamperedBlocked',
  'visible',
  'delegated',
  'preservedIrreversible',
]);

const NONNEG_INT_DETAIL_KEYS = new Set([
  'ms',
  'probesUsed',
  'gateIndex',
  'level',
  'blurCost',
  'matchedCount',
  'exposedCount',
  'moves',
  'desyncCount',
  'inspectionsUsed',
  'wrongAttempts',
  'rings',
  'matchedMics',
  'totalMics',
  'pushes',
  'litReceivers',
  'totalReceivers',
  'openGates',
  'totalGates',
  'cablesPlaced',
  'cableBudget',
  'trayIndex',
  'checks',
  'trayOkCount',
  'totalTrays',
  'row',
  'pinsUsed',
  'cleanCols',
  'flips',
  'openDoors',
  'flipper',
  'delivered',
  'launches',
  'filled',
  'actionCount',
  'undoCount',
  'resetCount',
  'hintIndex',
  'testRuns',
  'missing',
  'checkRuns',
  'dupCount',
  'brokenGateCount',
  'swaps',
  'satisfiedLanes',
  'totalLanes',
  'shadowedRulesCount',
  'weakLinkCount',
  'poweredBooths',
  'totalBooths',
  'probeIndex',
  'eliminatedNow',
  'remainingCards',
  'probeBudgetLeft',
  'probeCount',
  'fromIndex',
  'toIndex',
  'swapCost',
  'elapsedMs',
  'score',
  'par',
]);

const BOUNDED_SIGNED_INT_KEYS = new Set(['shift']);
const SAFE_ACTION_VALUE_ENUMS = new Set([
  'L',
  'R',
  'U',
  'D',
  'N',
  'S',
  'E',
  'W',
  'cw',
  'ccw',
  'on',
  'off',
  'up',
  'down',
  'left',
  'right',
]);
const SAFE_DIR_ENUMS = new Set(['L', 'R', 'U', 'D', 'N', 'S', 'E', 'W', 'up', 'down', 'left', 'right']);
const SAFE_SETTING_ENUMS = new Set(['L', 'R', 'on', 'off']);
const SAFE_SOURCE_ENUMS = new Set(['auto', 'help', 'manual', 'button']);
const SAFE_TRIGGER_ENUMS = new Set(['play', 'close', 'escape', 'backdrop', 'button', 'auto']);
const SAFE_ENTITY_ID_KEYS = new Set([
  'stencilId',
  'edgeId',
  'columnId',
  'nodeId',
  'ingredientId',
  'sensorId',
  'cellId',
  'tokenId',
  'switchId',
  'edgeKey',
  'fromRuleId',
  'toRuleId',
]);

function normalizeAllowedDetailValue(key, val) {
  if (BOOLEAN_DETAIL_KEYS.has(key)) {
    return typeof val === 'boolean' ? val : undefined;
  }
  if (NONNEG_INT_DETAIL_KEYS.has(key)) {
    return Number.isInteger(val) && val >= 0 && val <= 10_000_000 ? val : undefined;
  }
  if (BOUNDED_SIGNED_INT_KEYS.has(key)) {
    return Number.isInteger(val) && val >= -1000 && val <= 1000 ? val : undefined;
  }
  if (key === 'value') {
    if (typeof val === 'boolean') return val;
    if (Number.isInteger(val) && val >= -1000 && val <= 1000) return val;
    if (typeof val === 'string' && SAFE_ACTION_VALUE_ENUMS.has(val)) return val;
    return undefined;
  }
  if (key === 'dir') {
    return typeof val === 'string' && SAFE_DIR_ENUMS.has(val) ? val : undefined;
  }
  if (key === 'setting') {
    return typeof val === 'string' && SAFE_SETTING_ENUMS.has(val) ? val : undefined;
  }
  if (key === 'kind') {
    return typeof val === 'string' && /^[a-zA-Z0-9_-]{1,24}$/.test(val) ? val : undefined;
  }
  if (key === 'source') {
    return typeof val === 'string' && SAFE_SOURCE_ENUMS.has(val) ? val : undefined;
  }
  if (key === 'trigger') {
    return typeof val === 'string' && SAFE_TRIGGER_ENUMS.has(val) ? val : undefined;
  }
  if (key === 'type' || key === 'op' || key === 'errorCode') {
    return typeof val === 'string' && /^[A-Za-z0-9_:-]{1,32}$/.test(val) ? val : undefined;
  }
  if (key === 'puzzleId' || key === 'packId') {
    return typeof val === 'string' && /^[a-z0-9-]{1,64}$/.test(val) ? val : undefined;
  }
  if (key === 'viewFingerprint') {
    return typeof val === 'string' && /^fp-([0-9a-f]{8}|empty|unserializable)$/.test(val) ? val : undefined;
  }
  if (SAFE_ENTITY_ID_KEYS.has(key)) {
    return typeof val === 'string' && /^[a-zA-Z0-9_,.-]{1,32}$/.test(val) ? val : undefined;
  }
  if (key === 'targetIds') {
    if (!Array.isArray(val)) return undefined;
    return val
      .filter((item) => typeof item === 'string' && /^[a-zA-Z0-9_,:-]{1,48}$/.test(item))
      .slice(0, MAX_ARRAY_ITEMS);
  }
  if (key === 'viewport') {
    if (
      val &&
      typeof val === 'object' &&
      !Array.isArray(val) &&
      Number.isFinite(val.width) &&
      Number.isFinite(val.height) &&
      val.width >= 0 &&
      val.height >= 0
    ) {
      return { width: Math.round(val.width), height: Math.round(val.height) };
    }
    return undefined;
  }
  if (key === 'progress') {
    const cleanProgress = sanitizeProgress(val);
    return cleanProgress ?? undefined;
  }
  if (key === 'reason' || key === 'failReason') {
    return typeof val === 'string' && val.length > 0 && val.length <= MAX_SCALAR_STRING_LEN && !/[\r\n]/.test(val)
      ? val
      : undefined;
  }
  return undefined;
}

function filterAllowedDetail(eventName, detailObj) {
  const allowedEventKeys = Object.hasOwn(EVENT_DETAIL_ALLOWLIST, eventName)
    ? EVENT_DETAIL_ALLOWLIST[eventName]
    : null;
  if (!allowedEventKeys || !detailObj || typeof detailObj !== 'object' || Array.isArray(detailObj)) {
    return {};
  }
  const filtered = {};
  for (const [key, val] of Object.entries(detailObj)) {
    if (COMMON_DETAIL_KEYS.has(key) || allowedEventKeys.has(key)) {
      const normalized = normalizeAllowedDetailValue(key, val);
      if (normalized !== undefined) {
        filtered[key] = normalized;
      }
    }
  }
  return filtered;
}

export function sanitizeProgress(progress) {
  if (!progress || typeof progress !== 'object' || Array.isArray(progress)) return null;
  const clean = {};
  let count = 0;
  for (const [key, value] of Object.entries(progress)) {
    if (count >= 12) break;
    if (!PROGRESS_ALLOWED_KEYS.has(key) || isForbiddenTelemetryKey(key)) continue;
    if (typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) {
      clean[key] = value;
      count += 1;
    }
  }
  return count > 0 ? clean : null;
}

function resolveSessionStorage(override) {
  if (override !== undefined) return override;
  try {
    return typeof globalThis.sessionStorage !== 'undefined' ? globalThis.sessionStorage : null;
  } catch {
    return null;
  }
}

export function createTelemetryRing({
  enabled = false,
  maxEvents = 500,
  runId: initialRunId = null,
  segmentId: initialSegmentId = null,
  persistKey = 'daily-puzzles:review:telemetry:v1',
  sessionStorage: storageOverride = undefined,
  now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
  wallNow = () => Date.now(),
  getElapsedMs = null,
  globalTarget = typeof window !== 'undefined' ? window : null,
} = {}) {
  const parsedLimit = Number(maxEvents);
  const limit = Number.isFinite(parsedLimit) && parsedLimit >= 1 ? Math.floor(parsedLimit) : 500;
  const storage = enabled ? resolveSessionStorage(storageOverride) : null;

  let runId = typeof initialRunId === 'string' && initialRunId.trim() ? initialRunId.trim() : generateRunId();
  const segmentId = typeof initialSegmentId === 'string' && initialSegmentId.trim()
    ? initialSegmentId.trim()
    : generateId('seg');
  let seq = 0;
  let droppedCount = 0;
  const buffer = [];
  let context = {};
  let runStartMs = now();
  let elapsedOffsetMs = 0;
  let elapsedProvider = typeof getElapsedMs === 'function' ? getElapsedMs : null;
  let lastEventNow = null;
  let firstActionRecorded = false;
  let solvedRecorded = false;
  let practiceReplay = false;

  function hydrateFromStorage() {
    if (!enabled || !storage || !persistKey) return;
    try {
      const raw = storage.getItem(persistKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;
      if (Number.isInteger(parsed.seq) && parsed.seq >= 0) seq = parsed.seq;
      if (Number.isInteger(parsed.droppedCount) && parsed.droppedCount >= 0) {
        droppedCount = parsed.droppedCount;
      }
      if (Array.isArray(parsed.events)) {
        const sliced = parsed.events.slice(-limit);
        for (const item of sliced) {
          if (item && typeof item === 'object' && typeof item.event === 'string') {
            buffer.push(Object.freeze({
              runId: typeof item.runId === 'string' ? item.runId : runId,
              segmentId: typeof item.segmentId === 'string' ? item.segmentId : segmentId,
              seq: Number.isInteger(item.seq) ? item.seq : (seq += 1),
              ts: typeof item.ts === 'string' ? item.ts : new Date(wallNow()).toISOString(),
              elapsedMs: Number.isFinite(item.elapsedMs) ? Math.max(0, Math.round(item.elapsedMs)) : 0,
              sinceLastMs: Number.isFinite(item.sinceLastMs) ? Math.max(0, Math.round(item.sinceLastMs)) : 0,
              event: item.event,
              detail: filterAllowedDetail(item.event, sanitizeDetail(item.detail)),
            }));
          }
        }
      }
    } catch {
      // Ignore corrupt sessionStorage telemetry
    }
  }

  function persistToStorage() {
    if (!enabled || !storage || !persistKey) return;
    try {
      storage.setItem(
        persistKey,
        JSON.stringify({
          v: 1,
          seq,
          droppedCount,
          events: buffer,
        }),
      );
    } catch {
      // Non-fatal in restricted storage environments
    }
  }

  hydrateFromStorage();

  function elapsed(currentNow = now(), overrideElapsedMs = null) {
    if (typeof overrideElapsedMs === 'number' && Number.isFinite(overrideElapsedMs) && overrideElapsedMs >= 0) {
      return Math.max(0, Math.round(overrideElapsedMs));
    }
    if (typeof elapsedProvider === 'function') {
      const provided = elapsedProvider();
      if (typeof provided === 'number' && Number.isFinite(provided) && provided >= 0) {
        return Math.max(0, Math.round(provided));
      }
    }
    return Math.max(0, Math.round(elapsedOffsetMs + Math.max(0, currentNow - runStartMs)));
  }

  function push(event, detail = {}, customElapsedMs = null, currentNow = now()) {
    if (!enabled) return null;
    if (typeof event !== 'string' || !event.trim()) {
      throw new TypeError('Telemetry event name must be a non-empty string');
    }
    const cleanEvent = event.trim();
    seq += 1;
    const sinceLastMs = lastEventNow === null ? 0 : Math.max(0, Math.round(currentNow - lastEventNow));
    lastEventNow = currentNow;

    const mergedDetail = filterAllowedDetail(
      cleanEvent,
      sanitizeDetail({
        ...(context.puzzleId ? { puzzleId: context.puzzleId } : {}),
        ...(context.packId ? { packId: context.packId } : {}),
        ...(context.viewport ? { viewport: context.viewport } : {}),
        ...(typeof context.reducedMotion === 'boolean' ? { reducedMotion: context.reducedMotion } : {}),
        ...(practiceReplay ? { practiceReplay: true } : {}),
        ...detail,
      }),
    );

    const entry = Object.freeze({
      runId,
      segmentId,
      seq,
      ts: new Date(wallNow()).toISOString(),
      elapsedMs: customElapsedMs === null ? elapsed(currentNow) : Math.max(0, Math.round(customElapsedMs)),
      sinceLastMs,
      event: cleanEvent,
      detail: mergedDetail,
    });
    if (buffer.length >= limit) {
      buffer.shift();
      droppedCount += 1;
    }
    buffer.push(entry);
    persistToStorage();
    return entry;
  }

  const api = {
    isEnabled() {
      return Boolean(enabled);
    },
    getRunId() {
      return runId;
    },
    getSegmentId() {
      return segmentId;
    },
    getDroppedCount() {
      return droppedCount;
    },
    setContext(nextContext = {}) {
      if (!enabled || !nextContext || typeof nextContext !== 'object') return;
      context = sanitizeDetail({ ...context, ...nextContext });
    },
    setRunState({
      runId: nextRunId = null,
      firstActionRecorded: nextFirstAction = null,
      elapsedOffsetMs: nextOffset = null,
      elapsedProvider: nextProvider = undefined,
      practiceReplay: nextPracticeReplay = null,
    } = {}) {
      if (typeof nextRunId === 'string' && nextRunId.trim()) {
        runId = nextRunId.trim();
      }
      if (typeof nextFirstAction === 'boolean') {
        firstActionRecorded = nextFirstAction;
      }
      if (typeof nextOffset === 'number' && Number.isFinite(nextOffset) && nextOffset >= 0) {
        elapsedOffsetMs = Math.round(nextOffset);
        runStartMs = now();
      }
      if (typeof nextProvider === 'function' || nextProvider === null) {
        elapsedProvider = nextProvider;
      }
      if (typeof nextPracticeReplay === 'boolean') {
        practiceReplay = nextPracticeReplay;
      }
    },
    record(event, detail = {}) {
      return push(event, detail);
    },
    markFirstAction(detail = {}, activeElapsedMs = null) {
      if (!enabled || firstActionRecorded) return null;
      firstActionRecorded = true;
      const currentNow = now();
      const ms = elapsed(currentNow, activeElapsedMs);
      return push('first_action_ms', { ms, ...detail }, ms, currentNow);
    },
    markSolved(detail = {}, activeElapsedMs = null) {
      if (!enabled || solvedRecorded) return null;
      solvedRecorded = true;
      const currentNow = now();
      const ms = elapsed(currentNow, activeElapsedMs);
      return push('solved_ms', { ms, ...detail }, ms, currentNow);
    },
    resetRunClock(nextRunId = null) {
      if (typeof nextRunId === 'string' && nextRunId.trim()) {
        runId = nextRunId.trim();
      }
      runStartMs = now();
      elapsedOffsetMs = 0;
      lastEventNow = runStartMs;
      firstActionRecorded = false;
      solvedRecorded = false;
      practiceReplay = false;
    },
    getEvents() {
      return enabled ? buffer.slice() : [];
    },
    exportTrace(meta = {}) {
      const events = this.getEvents();
      const runsById = new Map();
      for (const ev of events) {
        const id = ev.runId || runId;
        let summary = runsById.get(id);
        if (!summary) {
          summary = {
            runId: id,
            puzzleId: ev.detail?.puzzleId ?? null,
            packId: ev.detail?.packId ?? null,
            eventCount: 0,
            firstSeq: ev.seq,
            lastSeq: ev.seq,
            minElapsedMs: ev.elapsedMs,
            maxElapsedMs: ev.elapsedMs,
            solved: false,
            segments: [],
          };
          runsById.set(id, summary);
        }
        summary.eventCount += 1;
        summary.lastSeq = ev.seq;
        summary.minElapsedMs = Math.min(summary.minElapsedMs, ev.elapsedMs);
        summary.maxElapsedMs = Math.max(summary.maxElapsedMs, ev.elapsedMs);
        if (!summary.puzzleId && ev.detail?.puzzleId) summary.puzzleId = ev.detail.puzzleId;
        if (!summary.packId && ev.detail?.packId) summary.packId = ev.detail.packId;
        if (ev.segmentId && !summary.segments.includes(ev.segmentId)) summary.segments.push(ev.segmentId);
        if (ev.event === 'solved_ms') summary.solved = true;
      }
      const runs = Array.from(runsById.values());
      const runIds = runs.length > 0 ? runs.map((r) => r.runId) : [runId];
      const mergedMeta = { ...context, ...meta };
      const allowedMeta = {};
      for (const [key, value] of Object.entries(mergedMeta)) {
        if (EXPORT_META_ALLOWLIST.has(key) && !isForbiddenTelemetryKey(key)) {
          allowedMeta[key] = value;
        }
      }
      return {
        v: 1,
        runId,
        segmentId,
        runIds,
        runs,
        droppedCount,
        exportedAt: new Date(wallNow()).toISOString(),
        meta: sanitizeDetail(allowedMeta),
        events,
      };
    },
    toJSON(meta = {}) {
      return JSON.stringify(this.exportTrace(meta), null, 2);
    },
    clear() {
      buffer.length = 0;
      seq = 0;
      droppedCount = 0;
      runId = generateRunId();
      this.resetRunClock(runId);
      lastEventNow = null;
      if (enabled && storage && persistKey) {
        try {
          storage.removeItem?.(persistKey);
        } catch {
          // Ignore
        }
      }
    },
  };

  if (enabled && globalTarget && typeof globalTarget === 'object') {
    globalTarget.__DAILY_TELEMETRY__ = {
      enabled: true,
      get runId() {
        return api.getRunId();
      },
      get segmentId() {
        return api.getSegmentId();
      },
      get droppedCount() {
        return api.getDroppedCount();
      },
      get events() {
        return api.getEvents();
      },
      exportTrace: (meta) => api.exportTrace(meta),
      toJSON: (meta) => api.toJSON(meta),
    };
  }

  return api;
}
