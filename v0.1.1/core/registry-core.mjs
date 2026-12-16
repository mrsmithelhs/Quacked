import {
  assertEngineContract,
  DAILY_ID_PATTERN,
  HINT_PLACEMENTS,
  PUZZLE_STATUSES,
  PUZZLE_THEMES,
  RESET_POLICIES,
  SOLUTION_MODES,
  UNDO_POLICIES,
} from './engine-contract.mjs';

function normalizeOpener(rawOpener, slug) {
  if (rawOpener === undefined || rawOpener === null) return null;
  if (typeof rawOpener !== 'object' || Array.isArray(rawOpener)) {
    throw new TypeError(`Registry entry "${slug}" opener must be a plain object or null`);
  }
  const title = rawOpener.title === undefined || rawOpener.title === null
    ? null
    : (typeof rawOpener.title === 'string' && rawOpener.title.trim() ? rawOpener.title.trim() : null);
  if (!Array.isArray(rawOpener.scenes) || rawOpener.scenes.length === 0) {
    throw new TypeError(`Registry entry "${slug}" opener.scenes must be a non-empty array`);
  }
  const scenes = rawOpener.scenes.map((scene, sIdx) => {
    if (!scene || typeof scene !== 'object' || Array.isArray(scene)) {
      throw new TypeError(`Registry entry "${slug}" opener.scenes[${sIdx}] must be an object`);
    }
    const id = typeof scene.id === 'string' ? scene.id.trim() : '';
    const caption = typeof scene.caption === 'string' ? scene.caption.trim() : '';
    if (!id) {
      throw new TypeError(`Registry entry "${slug}" opener.scenes[${sIdx}].id must be a non-empty string`);
    }
    if (!caption) {
      throw new TypeError(`Registry entry "${slug}" opener.scenes[${sIdx}].caption must be a non-empty string`);
    }
    const svgMarkup = typeof scene.svgMarkup === 'string' ? scene.svgMarkup.trim() || null : null;
    const render = typeof scene.render === 'function' ? scene.render : null;
    return Object.freeze({ id, caption, svgMarkup, render });
  });
  return Object.freeze({
    title,
    scenes: Object.freeze(scenes),
  });
}

function normalizeEntry(raw, index) {
  if (!raw || typeof raw !== 'object') {
    throw new TypeError(`Registry entry at index ${index} must be an object`);
  }
  const slug = typeof raw.slug === 'string' ? raw.slug.trim() : '';
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : slug;
  if (!slug || !DAILY_ID_PATTERN.test(slug)) {
    throw new TypeError(`Registry entry at index ${index} requires a lowercase kebab-case slug`);
  }
  if (!id || !DAILY_ID_PATTERN.test(id)) {
    throw new TypeError(`Registry entry "${slug}" requires a lowercase kebab-case id`);
  }
  if (typeof raw.title !== 'string' || !raw.title.trim()) {
    throw new TypeError(`Registry entry "${slug}" requires a non-empty title`);
  }
  if (typeof raw.rolePrompt !== 'string' || !raw.rolePrompt.trim()) {
    throw new TypeError(`Registry entry "${slug}" requires a non-empty rolePrompt`);
  }
  const status = raw.status ?? 'live';
  if (!PUZZLE_STATUSES.includes(status)) {
    throw new TypeError(`Registry entry "${slug}" has invalid status "${status}"`);
  }
  const catalogNo = raw.catalogNo ?? null;
  if (catalogNo !== null && (!Number.isInteger(catalogNo) || catalogNo < 0)) {
    throw new TypeError(`Registry entry "${slug}" catalogNo must be a nonnegative integer or null`);
  }
  const undoPolicy = raw.undoPolicy ?? 'shell';
  if (!UNDO_POLICIES.includes(undoPolicy)) {
    throw new TypeError(`Registry entry "${slug}" has invalid undoPolicy "${undoPolicy}"`);
  }
  const resetPolicy = raw.resetPolicy ?? 'free';
  if (!RESET_POLICIES.includes(resetPolicy)) {
    throw new TypeError(`Registry entry "${slug}" has invalid resetPolicy "${resetPolicy}"`);
  }
  const hintPlacement = raw.hintPlacement ?? 'shell';
  if (!HINT_PLACEMENTS.includes(hintPlacement)) {
    throw new TypeError(`Registry entry "${slug}" has invalid hintPlacement "${hintPlacement}"`);
  }
  const solutionMode = raw.solutionMode ?? 'unique-solution';
  if (!SOLUTION_MODES.includes(solutionMode)) {
    throw new TypeError(`Registry entry "${slug}" has invalid solutionMode "${solutionMode}"`);
  }
  assertEngineContract(raw.engine, `puzzle "${slug}"`);
  if (!Array.isArray(raw.packs)) {
    throw new TypeError(`Registry entry "${slug}" requires a packs array`);
  }
  let styleUrls = [];
  if (raw.styleUrls !== undefined) {
    if (!Array.isArray(raw.styleUrls) || raw.styleUrls.some((u) => typeof u !== 'string' || !u.trim())) {
      throw new TypeError(`Registry entry "${slug}" styleUrls must be an array of non-empty strings`);
    }
    styleUrls = raw.styleUrls.map((u) => u.trim());
  }

  let layout = null;
  if (raw.layout !== undefined && raw.layout !== null) {
    if (typeof raw.layout !== 'object' || Array.isArray(raw.layout)) {
      throw new TypeError(`Registry entry "${slug}" layout must be a plain object or null`);
    }
    const maxWidthPx = raw.layout.maxWidthPx ?? null;
    if (maxWidthPx !== null && (typeof maxWidthPx !== 'number' || !Number.isFinite(maxWidthPx) || maxWidthPx <= 0)) {
      throw new TypeError(`Registry entry "${slug}" layout.maxWidthPx must be a positive finite number`);
    }
    layout = Object.freeze({ maxWidthPx });
  }

  let iconSvg = null;
  if (raw.iconSvg !== undefined && raw.iconSvg !== null) {
    if (typeof raw.iconSvg !== 'string') {
      throw new TypeError(`Registry entry "${slug}" iconSvg must be a string or null`);
    }
    iconSvg = raw.iconSvg.trim() || null;
  }

  const theme = raw.theme ?? 'light';
  if (!PUZZLE_THEMES.includes(theme)) {
    throw new TypeError(`Registry entry "${slug}" has invalid theme "${theme}"`);
  }

  let backdrop = null;
  if (raw.backdrop !== undefined && raw.backdrop !== null) {
    if (typeof raw.backdrop !== 'string') {
      throw new TypeError(`Registry entry "${slug}" backdrop must be a string or null`);
    }
    backdrop = raw.backdrop.trim() || null;
  }

  const opener = normalizeOpener(raw.opener, slug);
  const artUrl = typeof raw.artUrl === 'string' && raw.artUrl.trim() ? raw.artUrl.trim() : null;
  const cssPrefix = typeof raw.cssPrefix === 'string' && raw.cssPrefix.trim() ? raw.cssPrefix.trim() : null;

  return Object.freeze({
    slug,
    id,
    catalogNo,
    status,
    title: raw.title.trim(),
    rolePrompt: raw.rolePrompt.trim(),
    supportsHint: raw.supportsHint !== false,
    hintPlacement,
    solutionMode,
    layout,
    iconSvg,
    theme,
    backdrop,
    cssPrefix,
    opener,
    requireDurableSave: raw.requireDurableSave === true,
    undoPolicy,
    resetPolicy,
    moduleUrl: typeof raw.moduleUrl === 'string' ? raw.moduleUrl : null,
    artUrl,
    styleUrls: Object.freeze(styleUrls),
    renderPlayfield: typeof raw.renderPlayfield === 'function' ? raw.renderPlayfield : null,
    updatePlayfield: typeof raw.updatePlayfield === 'function' ? raw.updatePlayfield : null,
    unmountPlayfield: typeof raw.unmountPlayfield === 'function' ? raw.unmountPlayfield : null,
    renderResult: typeof raw.renderResult === 'function' ? raw.renderResult : null,
    mountBackdrop: typeof raw.mountBackdrop === 'function' ? raw.mountBackdrop : null,
    onReducedMotionChange: typeof raw.onReducedMotionChange === 'function' ? raw.onReducedMotionChange : null,
    engine: raw.engine,
    packs: Object.freeze([...raw.packs]),
  });
}

/**
 * Serializes a normalized or raw puzzle entry for manifest responses and exports.
 */
export function serializePuzzleEntry(
  entry,
  {
    includePacks = true,
    moduleUrl = undefined,
    styleUrls = undefined,
    artUrl = undefined,
    status = undefined,
  } = {},
) {
  const resolvedArtUrl = artUrl !== undefined ? artUrl : (entry.artUrl ?? null);
  const out = {
    id: entry.id,
    slug: entry.slug,
    catalogNo: entry.catalogNo ?? null,
    status: status ?? entry.status ?? 'live',
    title: entry.title,
    rolePrompt: entry.rolePrompt,
    supportsHint: entry.supportsHint !== false,
    hintPlacement: entry.hintPlacement ?? 'shell',
    solutionMode: entry.solutionMode ?? 'unique-solution',
    layout: entry.layout ?? null,
    iconSvg: entry.iconSvg ?? null,
    theme: entry.theme ?? 'light',
    backdrop: entry.backdrop ?? null,
    requireDurableSave: entry.requireDurableSave === true,
    undoPolicy: entry.undoPolicy ?? 'shell',
    resetPolicy: entry.resetPolicy ?? 'free',
    moduleUrl: moduleUrl !== undefined ? moduleUrl : (entry.moduleUrl ?? `/puzzles/${entry.slug}/index.mjs`),
    styleUrls: styleUrls !== undefined ? styleUrls : (Array.isArray(entry.styleUrls) ? entry.styleUrls : []),
    packs: includePacks ? entry.packs : [],
  };
  if (resolvedArtUrl) {
    out.artUrl = resolvedArtUrl;
  }
  return out;
}

/**
 * Creates an immutable puzzle registry enforcing unique slugs and IDs,
 * separating live vs draft puzzles via `{ includeDrafts }`.
 */
export function createRegistry(entries = []) {
  if (!Array.isArray(entries)) {
    throw new TypeError('createRegistry(entries) requires an array');
  }

  const normalized = [];
  const bySlug = new Map();
  const byId = new Map();

  for (let i = 0; i < entries.length; i += 1) {
    const entry = normalizeEntry(entries[i], i);
    if (bySlug.has(entry.slug)) {
      throw new Error(`Duplicate puzzle slug in registry: "${entry.slug}"`);
    }
    if (byId.has(entry.id)) {
      throw new Error(`Duplicate puzzle id in registry: "${entry.id}"`);
    }
    bySlug.set(entry.slug, entry);
    byId.set(entry.id, entry);
    normalized.push(entry);
  }

  const frozenList = Object.freeze(normalized);
  const liveList = Object.freeze(normalized.filter((entry) => entry.status === 'live'));

  return Object.freeze({
    get size() {
      return frozenList.length;
    },
    list({ includeDrafts = false } = {}) {
      return includeDrafts ? frozenList : liveList;
    },
    get(slugOrId, { includeDrafts = true } = {}) {
      if (typeof slugOrId !== 'string') return null;
      const found = bySlug.get(slugOrId) ?? byId.get(slugOrId) ?? null;
      if (!found) return null;
      if (!includeDrafts && found.status !== 'live') return null;
      return found;
    },
    getPack(slugOrId, packId, { includeDrafts = true } = {}) {
      const entry = this.get(slugOrId, { includeDrafts });
      if (!entry) return null;
      return entry.packs.find((pack) => pack && pack.id === packId) ?? null;
    },
    allAssignments({ includeDrafts = false } = {}) {
      const targetEntries = this.list({ includeDrafts });
      const assignments = [];
      for (const entry of targetEntries) {
        for (const pack of entry.packs) {
          assignments.push({
            puzzleId: entry.id,
            puzzleSlug: entry.slug,
            catalogNo: entry.catalogNo,
            status: entry.status,
            title: entry.title,
            rolePrompt: entry.rolePrompt,
            hintPlacement: entry.hintPlacement,
            solutionMode: entry.solutionMode,
            layout: entry.layout,
            iconSvg: entry.iconSvg,
            theme: entry.theme,
            backdrop: entry.backdrop,
            undoPolicy: entry.undoPolicy,
            resetPolicy: entry.resetPolicy,
            packId: pack?.id ?? '',
            date: pack?.date ?? null,
            pack,
            entry,
          });
        }
      }
      return assignments;
    },
  });
}
