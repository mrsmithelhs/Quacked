/**
 * Shared headless engine and pack-validation contract for Daily Puzzles.
 *
 * Required engine methods:
 *   init(pack, savedState)
 *   applyAction(state, action)
 *   getView(state)
 *   getResult(state)
 *   validatePack(pack)
 *
 * Optional engine hooks:
 *   solve(pack)                       -> Action[] solving the pack at score === pack.par
 *   getHint(state, hintIndex)         -> string | { text, target? } | null (must be solution-blind)
 *   getHintTarget(state, hintIndex)   -> { ruleId?, blockerRuleId?, guestId?, laneId?, hintCardIds?, targetIds? } | null
 *   getProgress(state)                -> { value, max, ... } scalar progress summary for telemetry
 *   getFingerprintView(view)          -> privacy-safe plain-object projection of getView() for computeViewFingerprint(view, engine)
 *   mergeUndoState(current, prev)     -> merged state preserving monotonic irreversible counters across shell undo
 *
 * Optional puzzle entry / definition metadata & UI hooks:
 *   catalogNo                         -> integer catalog number for ascending sort order
 *   status                            -> 'live' | 'draft' (default 'live'; drafts hidden from default student manifest)
 *   solutionMode                      -> 'unique-solution' | 'unique-optimum' (default 'unique-solution')
 *   hintPlacement                     -> 'inline' | 'shell' (when 'inline', shell keeps #daily-hint-banner hidden)
 *   layout                            -> { maxWidthPx?: number } (constrains .daily-shell max-width)
 *   iconSvg                           -> sanitized inline <svg> markup string or null
 *   theme                             -> 'light' | 'dark' (default 'light')
 *   backdrop                          -> string | null (optional ambient viewport backdrop token)
 *   opener                            -> { title?: string, scenes: [{ id, caption, svgMarkup? | render? }] } | null
 *   renderResult(container, result, ctx) -> optional post-solve extension slot inside #daily-post-solve
 *
 * Snapshot envelope budget:
 *   Complete persisted snapshot envelope must remain <= 8 KB (SNAPSHOT_MAX_BYTES = 8192).
 *   When undoPolicy === 'shell', keep serialized engine state <= ~300 B so undoStack fits comfortably.
 */

export const DAILY_ID_PATTERN = /^[a-z0-9-]+$/;

export const UNDO_POLICIES = Object.freeze(['shell', 'engine', 'none']);
export const RESET_POLICIES = Object.freeze(['free', 'preserve-irreversible', 'none']);
export const SOLUTION_MODES = Object.freeze(['unique-solution', 'unique-optimum']);
export const HINT_PLACEMENTS = Object.freeze(['inline', 'shell']);
export const PUZZLE_STATUSES = Object.freeze(['live', 'draft']);
export const PUZZLE_THEMES = Object.freeze(['light', 'dark']);
export const DIFFICULTY_RANGE = Object.freeze({ min: 1, max: 5 });
export const DIFFICULTY_LABELS = Object.freeze({
  1: 'Easy',
  2: 'Gentle',
  3: 'Standard',
  4: 'Tricky',
  5: 'Hard',
});

export const REQUIRED_ENGINE_METHODS = Object.freeze([
  'init',
  'applyAction',
  'getView',
  'getResult',
  'validatePack',
]);

export const FORBIDDEN_VIEW_KEYS = Object.freeze([
  'solution',
  'solutions',
  'answer',
  'answers',
  'secret',
  'secrets',
  'correctAnswer',
  'correctAnswers',
  'hiddenSolution',
  'winningCode',
]);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Validates that a puzzle or pack identifier uses lowercase kebab-case/digits only
 * so composite keys (e.g. `${puzzleId}:${packId}`) can never collide.
 */
export function assertValidDailyId(id, label = 'id') {
  if (typeof id !== 'string' || !DAILY_ID_PATTERN.test(id)) {
    throw new TypeError(`${label} must match ${DAILY_ID_PATTERN.toString()}`);
  }
  return id;
}

/**
 * Validates that a pack's difficulty rating is an integer in 1..5.
 */
export function assertValidDifficulty(value, label = 'difficulty') {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new TypeError(
      `${label} must be an integer between ${DIFFICULTY_RANGE.min} and ${DIFFICULTY_RANGE.max}`,
    );
  }
  if (value < DIFFICULTY_RANGE.min || value > DIFFICULTY_RANGE.max) {
    throw new RangeError(
      `${label} must be between ${DIFFICULTY_RANGE.min} and ${DIFFICULTY_RANGE.max}, got ${value}`,
    );
  }
  return value;
}

/**
 * Recursively freezes plain objects and arrays so accidental in-place state
 * mutation fails fast in review/test mode.
 */
export function deepFreeze(value, seen = new WeakSet()) {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value) || Object.isFrozen(value)) return value;
  if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) {
    return value;
  }
  seen.add(value);
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      deepFreeze(value[i], seen);
    }
  } else {
    for (const child of Object.values(value)) {
      deepFreeze(child, seen);
    }
  }
  return Object.freeze(value);
}

/**
 * Verifies that a puzzle module exposes all required pure contract methods.
 */
export function assertEngineContract(engine, label = 'puzzle engine') {
  if (!engine || (typeof engine !== 'object' && typeof engine !== 'function')) {
    throw new TypeError(`${label} must be a non-null module or object`);
  }
  const missing = REQUIRED_ENGINE_METHODS.filter((method) => typeof engine[method] !== 'function');
  if (missing.length > 0) {
    throw new TypeError(`${label} is missing required contract methods: ${missing.join(', ')}`);
  }
  return engine;
}

/**
 * Verifies the shape (and optionally passing invariants) of a validatePack() result.
 * Under `solutionMode: 'unique-optimum'`, `result.unique` may be `true` or `false`
 * (and optional `optimalCount >= 1`), while still requiring `valid === true`,
 * positive `par`, `nonTrivialDecoys === true`, and `errors.length === 0`.
 */
export function assertPackValidation(
  result,
  { requirePassing = true, solutionMode = 'unique-solution', label = 'pack' } = {},
) {
  if (!SOLUTION_MODES.includes(solutionMode)) {
    throw new TypeError(`${label}: unsupported solutionMode "${String(solutionMode)}"`);
  }
  if (!isPlainObject(result)) {
    throw new TypeError(`${label}: validatePack() must return a plain object`);
  }
  if (typeof result.valid !== 'boolean') {
    throw new TypeError(`${label}: validatePack().valid must be a boolean`);
  }
  if (typeof result.unique !== 'boolean') {
    throw new TypeError(`${label}: validatePack().unique must be a boolean`);
  }
  if (
    'optimalCount' in result &&
    result.optimalCount !== undefined &&
    (!Number.isInteger(result.optimalCount) || result.optimalCount < 0)
  ) {
    throw new TypeError(`${label}: validatePack().optimalCount must be a nonnegative integer when present`);
  }
  if (result.par !== null && (typeof result.par !== 'number' || !Number.isFinite(result.par) || result.par <= 0)) {
    throw new TypeError(`${label}: validatePack().par must be a positive finite number or null`);
  }
  if (typeof result.nonTrivialDecoys !== 'boolean') {
    throw new TypeError(`${label}: validatePack().nonTrivialDecoys must be a boolean`);
  }
  if (!Array.isArray(result.errors) || result.errors.some((entry) => typeof entry !== 'string')) {
    throw new TypeError(`${label}: validatePack().errors must be an array of strings`);
  }

  if (requirePassing) {
    if (!result.valid) {
      throw new Error(`${label}: validation failed (${result.errors.join('; ') || 'valid=false'})`);
    }
    if (solutionMode === 'unique-solution') {
      if (!result.unique) {
        throw new Error(`${label}: pack does not have a unique solution (unique=false)`);
      }
    } else if (
      'optimalCount' in result &&
      result.optimalCount !== undefined &&
      result.optimalCount < 1
    ) {
      throw new Error(`${label}: pack has no optimal solutions (optimalCount=${result.optimalCount})`);
    }
    if (typeof result.par !== 'number' || !Number.isFinite(result.par) || result.par <= 0) {
      throw new Error(`${label}: pack is missing a valid positive par`);
    }
    if (!result.nonTrivialDecoys) {
      throw new Error(`${label}: pack decoys are trivial (nonTrivialDecoys=false)`);
    }
    if (result.errors.length > 0) {
      throw new Error(`${label}: validation reported errors (${result.errors.join('; ')})`);
    }
  }

  return result;
}

function findForbiddenKeys(value, forbiddenSet, path = '', visited = new Set()) {
  if (value === null || typeof value !== 'object') return [];
  if (visited.has(value)) return [];
  visited.add(value);

  const hits = [];
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      hits.push(...findForbiddenKeys(value[i], forbiddenSet, `${path}[${i}]`, visited));
    }
    return hits;
  }

  for (const [key, child] of Object.entries(value)) {
    const childPath = path ? `${path}.${key}` : key;
    if (forbiddenSet.has(key)) {
      hits.push(childPath);
    }
    hits.push(...findForbiddenKeys(child, forbiddenSet, childPath, visited));
  }
  return hits;
}

/**
 * Verifies that getView(state) returns a JSON-serializable projection
 * without leaking hidden solution fields.
 */
export function assertViewProjection(view, { forbiddenKeys = FORBIDDEN_VIEW_KEYS, label = 'getView()' } = {}) {
  if (view === null || typeof view !== 'object') {
    throw new TypeError(`${label} must return a serializable object`);
  }
  let roundTripped;
  try {
    roundTripped = JSON.parse(JSON.stringify(view));
  } catch (error) {
    throw new TypeError(`${label} must be JSON-serializable: ${error.message}`);
  }
  const forbiddenSet = new Set(forbiddenKeys);
  const leaked = findForbiddenKeys(roundTripped, forbiddenSet);
  if (leaked.length > 0) {
    throw new Error(`${label} leaked forbidden solution field(s): ${leaked.join(', ')}`);
  }
  return roundTripped;
}

/**
 * Verifies that applyAction(state, action) returns { state, effects, telemetryEvent, accepted?, undoable?, irreversible? }.
 */
export function assertActionOutcome(outcome, label = 'applyAction()') {
  if (!isPlainObject(outcome)) {
    throw new TypeError(`${label} must return a plain object`);
  }
  if (!('state' in outcome) || outcome.state === undefined) {
    throw new TypeError(`${label} must return a defined state`);
  }
  if ('accepted' in outcome && outcome.accepted !== undefined && typeof outcome.accepted !== 'boolean') {
    throw new TypeError(`${label}.accepted must be a boolean when present`);
  }
  if ('undoable' in outcome && outcome.undoable !== undefined && typeof outcome.undoable !== 'boolean') {
    throw new TypeError(`${label}.undoable must be a boolean when present`);
  }
  if ('irreversible' in outcome && outcome.irreversible !== undefined && typeof outcome.irreversible !== 'boolean') {
    throw new TypeError(`${label}.irreversible must be a boolean when present`);
  }
  if (outcome.effects !== undefined && outcome.effects !== null && !Array.isArray(outcome.effects)) {
    throw new TypeError(`${label}.effects must be an array when present`);
  }
  if (
    outcome.telemetryEvent !== undefined &&
    outcome.telemetryEvent !== null &&
    typeof outcome.telemetryEvent !== 'string' &&
    !isPlainObject(outcome.telemetryEvent)
  ) {
    throw new TypeError(`${label}.telemetryEvent must be a string, plain object, or null`);
  }
  return outcome;
}

/**
 * Verifies that getResult(state) returns the standardized completion payload.
 */
export function assertResultShape(result, label = 'getResult()') {
  if (!isPlainObject(result)) {
    throw new TypeError(`${label} must return a plain object`);
  }
  for (const flag of ['complete', 'solved']) {
    if (typeof result[flag] !== 'boolean') {
      throw new TypeError(`${label}.${flag} must be a boolean`);
    }
  }
  if (typeof result.score !== 'number' || !Number.isFinite(result.score) || result.score < 0) {
    throw new TypeError(`${label}.score must be a finite nonnegative number`);
  }
  if (typeof result.par !== 'number' || !Number.isFinite(result.par) || result.par <= 0) {
    throw new TypeError(`${label}.par must be a positive finite number`);
  }
  if (typeof result.metricLabel !== 'string' || result.metricLabel.trim() === '') {
    throw new TypeError(`${label}.metricLabel must be a non-empty string`);
  }
  for (const textField of ['shareStrip', 'takeaway', 'apConnection']) {
    if (typeof result[textField] !== 'string') {
      throw new TypeError(`${label}.${textField} must be a string`);
    }
  }
  return result;
}
