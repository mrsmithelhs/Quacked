import {
  assertEngineContract,
  assertActionOutcome,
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
  GasTransportAdapter,
  generateSessionId,
  getSerializedByteLength,
  LocalStorageAdapter,
  pickNextAssignment,
  SNAPSHOT_MAX_BYTES,
} from './transport.mjs';
import {
  computeViewFingerprint,
  createTelemetryRing,
  isReviewMode,
  sanitizeProgress,
} from './telemetry-ring.mjs';
import { parseDateKey, resolvePuzzleDailyWindow, selectDailyMix } from './rotation.mjs';
import { renderDailyHome } from './home.mjs';
import { installHubOpener } from './hub-opener.mjs';
import { installLab } from './signal-lab.mjs';
import { makeCartridgeFlights } from './cartridge-flight.mjs';
import { celebrate, cue, decorateReport, lightSockets } from './lab-rewards.mjs';
import { TRUSTED_BOOT_KEYS } from '../integration/trustedKeys.mjs';
import { verifyBootToken } from '../integration/verifyToken.mjs';
import { createParentChannel } from '../integration/channel.mjs';
import { createHostBridgeTransport } from '../integration/hostBridge.mjs';

const HUB_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
  <rect x="4" y="4" width="40" height="40" rx="10" fill="#1e3a8a" />
  <rect x="11" y="11" width="11" height="11" rx="2.5" fill="#93c5fd" />
  <rect x="26" y="11" width="11" height="11" rx="2.5" fill="#38bdf8" />
  <rect x="11" y="26" width="11" height="11" rx="2.5" fill="#38bdf8" />
  <path d="M31.5 25 L36.5 27.5 V32.2 C36.5 35.1 34.4 37.5 31.5 38.4 C28.6 37.5 26.5 35.1 26.5 32.2 V27.5 Z" fill="#f8fafc" />
</svg>`;

function formatMetricLabel(label, count) {
  const clean = String(label || 'moves').trim();
  if (count === 1) {
    if (/^(turns|swaps|moves|flips|steps|probes|checks|inspects)$/i.test(clean)) {
      return clean.slice(0, -1);
    }
    if (/(?:x|ch|sh|ss)es$/i.test(clean)) {
      return clean.slice(0, -2);
    }
    return clean.endsWith('s') && !clean.endsWith('ss') && clean.length > 2 ? clean.slice(0, -1) : clean;
  }
  if (/^(turn|swap|move|flip|step|probe|check|inspect)$/i.test(clean)) {
    return `${clean}s`;
  }
  if (/^(fix|patch|match)$/i.test(clean)) {
    return `${clean}es`;
  }
  return clean;
}

export function formatParComparison(result, { hintsUsed = 0 } = {}) {
  const diff = result.score - result.par;
  const unit = formatMetricLabel(result.metricLabel, result.score);
  const base = `Score: ${result.score} ${unit} · Par: ${result.par}`;
  let summary;
  if (!result.solved) {
    summary = `${base} · Incomplete`;
  } else if (diff === 0) {
    summary = `${base} · On Par`;
  } else if (diff < 0) {
    summary = `${base} · ${Math.abs(diff)} under Par`;
  } else {
    summary = `${base} · ${diff} over Par`;
  }
  const safeHints = Number.isFinite(hintsUsed) && hintsUsed > 0
    ? Math.floor(hintsUsed)
    : (Number.isFinite(result?.hintsUsed) && result.hintsUsed > 0 ? Math.floor(result.hintsUsed) : 0);
  if (safeHints > 0) {
    return `${summary} \u00b7 ${safeHints} ${safeHints === 1 ? 'hint' : 'hints'}`;
  }
  return summary;
}

export function formatShareStrip(shareStrip, { hintsUsed = 0 } = {}) {
  const text = typeof shareStrip === 'string' ? shareStrip.trim() : '';
  const safeHints = Number.isFinite(hintsUsed) && hintsUsed > 0 ? Math.floor(hintsUsed) : 0;
  if (!text || safeHints <= 0) return text;
  if (/\b\d+\s+hints?\b/i.test(text)) return text;
  return `${text} \u00b7 ${safeHints} ${safeHints === 1 ? 'hint' : 'hints'}`;
}

function getLocalTodayKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getViewportSize() {
  if (typeof window === 'undefined') return null;
  return {
    width: Math.round(window.innerWidth || 0),
    height: Math.round(window.innerHeight || 0),
  };
}

const ALLOWED_SVG_ELEMENTS = new Set([
  'svg',
  'g',
  'path',
  'rect',
  'circle',
  'ellipse',
  'polygon',
  'polyline',
  'line',
  'defs',
  'lineargradient',
  'stop',
  'clippath',
]);

const ALLOWED_SVG_ATTRS = new Set([
  'viewbox',
  'width',
  'height',
  'd',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'points',
  'fill',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'opacity',
  'fill-opacity',
  'stroke-opacity',
  'transform',
  'offset',
  'stop-color',
  'stop-opacity',
  'id',
  'class',
  'clip-path',
  'aria-hidden',
  'focusable',
  'xmlns',
]);

function hasUnsafeSvgAttrValue(rawValue, attrName = '') {
  const raw = String(rawValue ?? '');
  if (raw.includes('\\') || raw.includes('/*') || /[\u0000-\u001f\u007f]/.test(raw)) {
    return true;
  }
  if (attrName === 'class') {
    return !/^[a-zA-Z0-9_-]+(\s+[a-zA-Z0-9_-]+)*$/.test(raw.trim());
  }
  const collapsed = raw.replace(/\s+/g, '').toLowerCase();
  if (
    collapsed.includes('javascript:') ||
    collapsed.includes('vbscript:') ||
    collapsed.includes('data:')
  ) {
    return true;
  }
  if (/\burl\s*\(/i.test(raw) || collapsed.includes('url(')) {
    return !/^url\(\s*['"]?#[a-zA-Z0-9_-]+['"]?\s*\)$/i.test(raw.trim());
  }
  return false;
}

let svgInstanceCounter = 0;

export function sanitizeSvgIntoSlot(slot, svgMarkup) {
  slot.innerHTML = '';
  if (typeof svgMarkup !== 'string' || !svgMarkup.trim() || typeof DOMParser === 'undefined') {
    slot.hidden = true;
    return false;
  }
  try {
    let markup = svgMarkup.trim();
    if (/^<svg\b(?![^>]*\bxmlns\s*=)/i.test(markup)) {
      markup = markup.replace(/^<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    const parser = new DOMParser();
    const doc = parser.parseFromString(markup, 'image/svg+xml');
    const svgEl = doc?.documentElement;
    if (
      !svgEl ||
      svgEl.tagName.toLowerCase() !== 'svg' ||
      svgEl.namespaceURI !== 'http://www.w3.org/2000/svg' ||
      doc.querySelector('parsererror') ||
      doc.getElementsByTagName('parsererror').length > 0
    ) {
      slot.hidden = true;
      return false;
    }
    for (const el of [...svgEl.querySelectorAll('*')]) {
      if (!el.isConnected) continue;
      if (!ALLOWED_SVG_ELEMENTS.has(el.tagName.toLowerCase())) {
        el.remove();
      }
    }
    for (const el of [svgEl, ...svgEl.querySelectorAll('*')]) {
      for (const attr of [...el.attributes]) {
        const name = attr.name.toLowerCase();
        if (!ALLOWED_SVG_ATTRS.has(name) || hasUnsafeSvgAttrValue(attr.value, name)) {
          el.removeAttribute(attr.name);
        }
      }
    }
    const idMap = new Map();
    const suffix = `-i${++svgInstanceCounter}`;
    for (const el of svgEl.querySelectorAll('[id]')) {
      const oldId = el.getAttribute('id');
      if (!oldId) continue;
      const newId = `${oldId}${suffix}`;
      idMap.set(oldId, newId);
      el.setAttribute('id', newId);
    }
    if (idMap.size > 0) {
      for (const el of [svgEl, ...svgEl.querySelectorAll('*')]) {
        for (const attrName of ['fill', 'stroke', 'clip-path']) {
          const val = el.getAttribute(attrName);
          if (!val) continue;
          const m = /^url\(\s*(['"]?)#([a-zA-Z0-9_-]+)\1\s*\)$/i.exec(val.trim());
          if (m && idMap.has(m[2])) {
            el.setAttribute(attrName, `url(#${idMap.get(m[2])})`);
          }
        }
      }
    }
    slot.append(document.importNode(svgEl, true));
    slot.hidden = false;
    return true;
  } catch {
    slot.hidden = true;
    return false;
  }
}

function buildHomeHref(reviewActive) {
  if (!reviewActive) {
    return typeof window !== 'undefined' && window.location?.pathname
      ? window.location.pathname
      : '/';
  }
  const params = new URLSearchParams();
  params.set('review', '1');
  if (typeof window !== 'undefined') {
    const current = new URLSearchParams(window.location.search);
    for (const paramKey of ['date', 'transport', 'session']) {
      const val = current.get(paramKey);
      if (val && (paramKey !== 'date' || parseDateKey(val) !== null)) {
        params.set(paramKey, val);
      }
    }
  }
  return `?${params.toString()}`;
}

function createShellDom(root) {
  root.innerHTML = '';

  const switcher = document.createElement('nav');
  switcher.id = 'daily-switcher';
  switcher.className = 'daily-switcher';
  switcher.setAttribute('aria-label', 'Daily puzzles');
  switcher.hidden = true;

  const header = document.createElement('header');
  header.className = 'daily-header';

  const headerTop = document.createElement('div');
  headerTop.className = 'daily-header-top';

  const homeBtn = document.createElement('a');
  homeBtn.id = 'daily-home-btn';
  homeBtn.className = 'daily-btn daily-home-btn';
  homeBtn.textContent = '← Home';
  homeBtn.hidden = true;

  const titleGroup = document.createElement('div');
  titleGroup.className = 'daily-title-group';

  const titleRow = document.createElement('div');
  titleRow.className = 'daily-title-row';

  const iconSlot = document.createElement('span');
  iconSlot.id = 'daily-icon-slot';
  iconSlot.className = 'daily-icon-slot';
  iconSlot.setAttribute('aria-hidden', 'true');
  iconSlot.hidden = true;

  const titleEl = document.createElement('h1');
  titleEl.id = 'daily-title';
  titleEl.className = 'daily-title';

  const packBadge = document.createElement('span');
  packBadge.id = 'daily-pack-badge';
  packBadge.className = 'daily-pack-badge';

  titleRow.append(iconSlot, titleEl, packBadge);

  const rolePromptEl = document.createElement('p');
  rolePromptEl.id = 'daily-role-prompt';
  rolePromptEl.className = 'daily-role-prompt';

  titleGroup.append(titleRow, rolePromptEl);
  headerTop.append(homeBtn, titleGroup);

  const controls = document.createElement('div');
  controls.className = 'daily-controls';
  controls.setAttribute('role', 'toolbar');
  controls.setAttribute('aria-label', 'Puzzle controls');

  const resetBtn = makeButton('daily-reset-btn', 'Reset');
  const undoBtn = makeButton('daily-undo-btn', 'Undo');
  const hintBtn = makeButton('daily-hint-btn', 'Hint');
  const helpBtn = makeButton('daily-help-btn', '?');
  helpBtn.className = 'daily-btn daily-help-btn';
  helpBtn.setAttribute('aria-label', 'How to play');
  helpBtn.title = 'How to play';
  helpBtn.hidden = true;
  helpBtn.disabled = true;

  controls.append(resetBtn, undoBtn, hintBtn, helpBtn);
  header.append(headerTop, controls);

  const playfield = document.createElement('main');
  playfield.id = 'daily-playfield';
  playfield.className = 'daily-playfield';
  playfield.tabIndex = -1;

  // Persistent non-shifting status regions placed below <main>
  const hintBanner = document.createElement('p');
  hintBanner.id = 'daily-hint-banner';
  hintBanner.className = 'daily-hint-banner';
  hintBanner.setAttribute('role', 'status');
  hintBanner.setAttribute('aria-live', 'polite');
  hintBanner.dataset.empty = 'true';

  const saveStatusEl = document.createElement('div');
  saveStatusEl.id = 'daily-save-status';
  saveStatusEl.className = 'daily-save-status';
  saveStatusEl.setAttribute('role', 'status');
  saveStatusEl.setAttribute('aria-live', 'polite');
  saveStatusEl.dataset.empty = 'true';

  const postSolve = document.createElement('section');
  postSolve.id = 'daily-post-solve';
  postSolve.className = 'daily-post-solve';
  postSolve.setAttribute('aria-labelledby', 'daily-solve-title');
  postSolve.setAttribute('aria-live', 'polite');
  postSolve.hidden = true;

  const solveHeader = document.createElement('div');
  solveHeader.className = 'daily-solve-header';
  const solveTitleWrap = document.createElement('div');
  solveTitleWrap.className = 'daily-solve-title-wrap';
  const solveTitle = document.createElement('h2');
  solveTitle.id = 'daily-solve-title';
  solveTitle.className = 'daily-solve-title';
  const practiceBadge = document.createElement('span');
  practiceBadge.id = 'daily-practice-badge';
  practiceBadge.className = 'daily-practice-badge';
  practiceBadge.textContent = 'Practice Replay';
  practiceBadge.hidden = true;
  solveTitleWrap.append(solveTitle, practiceBadge);

  const parEl = document.createElement('p');
  parEl.id = 'daily-par-comparison';
  parEl.className = 'daily-par-comparison';
  solveHeader.append(solveTitleWrap, parEl);

  const takeawayEl = document.createElement('p');
  takeawayEl.id = 'daily-takeaway';
  takeawayEl.className = 'daily-takeaway';

  const shareRow = document.createElement('div');
  shareRow.className = 'daily-share-row';
  const shareStripEl = document.createElement('pre');
  shareStripEl.id = 'daily-share-strip';
  shareStripEl.className = 'daily-share-strip';
  const copyBtn = makeButton('daily-copy-btn', 'Copy Result');
  const copyStatusEl = document.createElement('span');
  copyStatusEl.id = 'daily-copy-status';
  copyStatusEl.className = 'daily-copy-status';
  copyStatusEl.setAttribute('aria-live', 'polite');
  shareRow.append(shareStripEl, copyBtn, copyStatusEl);

  const apCard = document.createElement('details');
  apCard.id = 'daily-ap-card';
  apCard.className = 'daily-ap-card';
  const apSummary = document.createElement('summary');
  apSummary.className = 'daily-ap-summary';
  apSummary.textContent = 'Why this matters';
  const apBody = document.createElement('div');
  apBody.className = 'daily-ap-body';
  const apText = document.createElement('p');
  apText.id = 'daily-ap-text';
  apBody.append(apText);
  apCard.append(apSummary, apBody);

  const solveActions = document.createElement('div');
  solveActions.className = 'daily-solve-actions';
  const nextBtn = makeButton('daily-next-btn', 'Next Daily', true);
  const moreSameBtn = makeButton('daily-more-same-btn', 'More rounds of this game', false);
  moreSameBtn.hidden = true;
  const solveHomeBtn = makeButton('daily-solve-home-btn', '← Home', false);
  solveHomeBtn.className = 'daily-btn daily-solve-home-btn';
  solveActions.append(nextBtn, moreSameBtn, solveHomeBtn);

  postSolve.append(solveHeader, takeawayEl, shareRow, apCard, solveActions);

  const reviewFooter = document.createElement('footer');
  reviewFooter.id = 'daily-review-footer';
  reviewFooter.className = 'daily-review-footer';
  reviewFooter.hidden = true;

  const reviewBar = document.createElement('div');
  reviewBar.className = 'daily-review-footer-bar';
  const reviewLabel = document.createElement('span');
  reviewLabel.className = 'daily-review-label';
  reviewLabel.textContent = 'Review Telemetry Active (no PII)';
  const exportTraceBtn = makeButton('daily-export-trace-btn', 'Export Review Trace (JSON)');
  reviewBar.append(reviewLabel, exportTraceBtn);

  const traceOutput = document.createElement('pre');
  traceOutput.id = 'daily-trace-output';
  traceOutput.className = 'daily-trace-output';
  traceOutput.hidden = true;

  reviewFooter.append(reviewBar, traceOutput);

  const openerModal = document.createElement('div');
  openerModal.id = 'daily-opener-modal';
  openerModal.className = 'daily-opener-backdrop';
  openerModal.hidden = true;

  const openerDialog = document.createElement('div');
  openerDialog.className = 'daily-opener-dialog';
  openerDialog.setAttribute('role', 'dialog');
  openerDialog.setAttribute('aria-modal', 'true');
  openerDialog.setAttribute('aria-labelledby', 'daily-opener-title');
  openerDialog.tabIndex = -1;

  const openerHeader = document.createElement('div');
  openerHeader.className = 'daily-opener-header';

  const openerHeaderLeft = document.createElement('div');
  openerHeaderLeft.className = 'daily-opener-header-left';

  const openerIcon = document.createElement('span');
  openerIcon.className = 'daily-opener-icon';
  openerIcon.setAttribute('aria-hidden', 'true');
  openerIcon.hidden = true;

  const openerTitle = document.createElement('h2');
  openerTitle.id = 'daily-opener-title';
  openerTitle.className = 'daily-opener-title';

  openerHeaderLeft.append(openerIcon, openerTitle);

  const openerCloseBtn = makeButton('daily-opener-close-btn', '×');
  openerCloseBtn.className = 'daily-btn daily-opener-close-btn';
  openerCloseBtn.setAttribute('aria-label', 'Close how to play');

  openerHeader.append(openerHeaderLeft, openerCloseBtn);

  const openerScenes = document.createElement('div');
  openerScenes.className = 'daily-opener-scenes';

  const openerFooter = document.createElement('div');
  openerFooter.className = 'daily-opener-footer';

  const openerPlayBtn = makeButton('daily-opener-play-btn', 'Play', true);
  openerPlayBtn.className = 'daily-btn daily-btn-primary daily-opener-play-btn';
  openerFooter.append(openerPlayBtn);

  openerDialog.append(openerHeader, openerScenes, openerFooter);
  openerModal.append(openerDialog);

  root.append(switcher, header, playfield, hintBanner, saveStatusEl, postSolve, reviewFooter, openerModal);

  return {
    switcher,
    homeBtn,
    iconSlot,
    titleEl,
    packBadge,
    rolePromptEl,
    resetBtn,
    undoBtn,
    hintBtn,
    helpBtn,
    hintBanner,
    saveStatusEl,
    playfield,
    postSolve,
    solveTitle,
    practiceBadge,
    parEl,
    takeawayEl,
    shareStripEl,
    copyBtn,
    copyStatusEl,
    apCard,
    apText,
    nextBtn,
    moreSameBtn,
    solveHomeBtn,
    reviewFooter,
    exportTraceBtn,
    traceOutput,
    openerModal,
    openerDialog,
    openerIcon,
    openerTitle,
    openerCloseBtn,
    openerScenes,
    openerPlayBtn,
  };
}

function makeButton(id, label, primary = false) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = id;
  btn.className = primary ? 'daily-btn daily-btn-primary' : 'daily-btn';
  btn.textContent = label;
  return btn;
}

async function copyTextSafely(text, shareStripEl = null) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  let copied = false;
  if (typeof document !== 'undefined') {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    try {
      copied = Boolean(document.execCommand?.('copy'));
    } catch {
      copied = false;
    } finally {
      area.remove();
    }
  }
  if (!copied && shareStripEl && typeof window !== 'undefined' && typeof document !== 'undefined') {
    try {
      if (shareStripEl.tabIndex < 0) shareStripEl.tabIndex = 0;
      shareStripEl.focus();
      const selection = window.getSelection?.();
      if (selection && typeof document.createRange === 'function') {
        const range = document.createRange();
        range.selectNodeContents(shareStripEl);
        selection.removeAllRanges();
        selection.addRange(range);
      }
    } catch {
      // Best-effort selection
    }
  }
  return copied;
}

function triggerJsonDownload(filename, jsonText) {
  if (typeof Blob === 'undefined' || typeof URL?.createObjectURL !== 'function') return;
  const blob = new Blob([jsonText], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeAttributeValue(value) {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return String(value).replace(/["\\]/g, '\\$&');
}

function capturePlayfieldFocus(playfield) {
  if (typeof document === 'undefined') return null;
  const active = document.activeElement;
  if (!active || !playfield.contains(active)) return null;
  if (active.dataset?.focusKey) return { kind: 'focusKey', value: active.dataset.focusKey };
  if (active.id) return { kind: 'id', value: active.id };
  return null;
}

function restorePlayfieldFocus(playfield, captured) {
  if (!captured || typeof document === 'undefined') return;
  const current = document.activeElement;
  if (current && playfield.contains(current)) return;

  const selector = captured.kind === 'focusKey'
    ? `[data-focus-key="${escapeAttributeValue(captured.value)}"]`
    : `#${escapeAttributeValue(captured.value)}`;
  const target = playfield.querySelector(selector);
  if (target && typeof target.focus === 'function') {
    target.focus({ preventScroll: true });
  }
}

function scheduleAfterFirstPaint(fn) {
  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(fn);
    });
    return;
  }
  setTimeout(fn, 0);
}

function isSafeLocalModuleUrl(url) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('//') || trimmed.includes('\\')) return false;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return false;
  if (/^\.\.\/puzzles\/[a-z0-9-]+(?:\/[a-zA-Z0-9._-]+)+$/.test(trimmed)) return true;
  if (trimmed.split('/').some((seg) => seg === '..')) return false;
  return trimmed.startsWith('/') || trimmed.startsWith('./') || /^[a-zA-Z0-9_-]/.test(trimmed);
}

async function ensurePuzzleStylesheets(styleUrls) {
  if (!Array.isArray(styleUrls) || styleUrls.length === 0) return;
  if (typeof document === 'undefined' || !document.head) return;

  for (const rawUrl of styleUrls) {
    const href = typeof rawUrl === 'string' ? rawUrl.trim() : '';
    if (!isSafeLocalModuleUrl(href)) {
      throw new Error(`Invalid puzzle stylesheet URL: "${String(rawUrl)}"`);
    }

    const existing = [...document.head.querySelectorAll('link[rel="stylesheet"]')].find(
      (el) => el.dataset.dailyStyleUrl === href || el.getAttribute('href') === href,
    );

    if (existing) {
      if (existing.dataset.loadError === 'true') {
        throw new Error(`Failed to load puzzle stylesheet: ${href}`);
      }
      if (existing.sheet || existing.dataset.loaded === 'true') {
        continue;
      }
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          if (existing.sheet || existing.dataset.loaded === 'true') {
            resolve();
          } else {
            existing.dataset.loadError = 'true';
            reject(new Error(`Timed out loading puzzle stylesheet: ${href}`));
          }
        }, 5000);
        existing.addEventListener('load', () => {
          existing.dataset.loaded = 'true';
          clearTimeout(timer);
          resolve();
        }, { once: true });
        existing.addEventListener('error', () => {
          existing.dataset.loadError = 'true';
          clearTimeout(timer);
          reject(new Error(`Failed to load puzzle stylesheet: ${href}`));
        }, { once: true });
      });
      continue;
    }

    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.dataset.dailyStyleUrl = href;

    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (link.sheet || link.dataset.loaded === 'true') {
          resolve();
        } else {
          link.dataset.loadError = 'true';
          reject(new Error(`Timed out loading puzzle stylesheet: ${href}`));
        }
      }, 5000);
      link.addEventListener('load', () => {
        link.dataset.loaded = 'true';
        clearTimeout(timer);
        resolve();
      }, { once: true });
      link.addEventListener('error', () => {
        link.dataset.loadError = 'true';
        clearTimeout(timer);
        reject(new Error(`Failed to load puzzle stylesheet: ${href}`));
      }, { once: true });
      document.head.append(link);
    });
  }
}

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

function getLiveAssignments(assignments) {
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

function pickNextDailyOptionB(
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

function pickMoreSameGame(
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

const FALLBACK_OPENER_SEEN = new Set();

function safeReadOpenerSeen(key) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const value = window.localStorage.getItem(key);
      if (value !== null) return value === '1';
      return FALLBACK_OPENER_SEEN.has(key);
    }
  } catch {
    // Fall through to in-memory session Set
  }
  return FALLBACK_OPENER_SEEN.has(key);
}

function safeMarkOpenerSeen(key) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, '1');
      FALLBACK_OPENER_SEEN.delete(key);
      return;
    }
  } catch {
    // Fall through to in-memory session Set
  }
  FALLBACK_OPENER_SEEN.add(key);
}

const DEP_SQUARES_CONFIG = Object.freeze([
  { size: 196, left: '-3%', top: '6%', tone: 'cyan', dur: 48, delay: -8, reverse: false },
  { size: 112, left: '8%', top: '68%', tone: 'amber', dur: 36, delay: -14, reverse: true },
  { size: 74, left: '16%', top: '24%', tone: 'magenta', dur: 30, delay: -4, reverse: false },
  { size: 216, left: '84%', top: '10%', tone: 'amber', dur: 54, delay: -22, reverse: true },
  { size: 136, left: '78%', top: '62%', tone: 'cyan', dur: 42, delay: -11, reverse: false },
  { size: 64, left: '88%', top: '44%', tone: 'magenta', dur: 29, delay: -17, reverse: true },
  { size: 92, left: '46%', top: '-4%', tone: 'cyan', dur: 39, delay: -6, reverse: false },
  { size: 124, left: '48%', top: '84%', tone: 'magenta', dur: 45, delay: -19, reverse: true },
]);

function mountThemeAndBackdrop(puzzle) {
  if (typeof document === 'undefined' || !document.body) {
    return () => {};
  }
  const rootEl = document.documentElement;
  const prevRootTheme = rootEl ? rootEl.dataset.dailyTheme : undefined;
  const prevTheme = document.body.dataset.dailyTheme;
  const prevPuzzle = document.body.dataset.dailyPuzzle;
  const prevBackdrop = document.body.dataset.dailyBackdrop;

  const existingBackdrop = document.getElementById('daily-backdrop');
  const createdHere = !existingBackdrop;
  const prevBackdropData = existingBackdrop?.dataset.backdrop;
  const prevBackdropHtml = existingBackdrop ? existingBackdrop.innerHTML : '';

  const theme = puzzle?.theme === 'dark' ? 'dark' : 'light';
  const backdrop = typeof puzzle?.backdrop === 'string' && puzzle.backdrop.trim()
    ? puzzle.backdrop.trim()
    : 'none';

  if (rootEl) rootEl.dataset.dailyTheme = theme;
  document.body.dataset.dailyTheme = theme;
  document.body.dataset.dailyPuzzle = puzzle?.slug ?? 'hub';
  document.body.dataset.dailyBackdrop = backdrop;

  const backdropEl = existingBackdrop ?? document.createElement('div');
  backdropEl.id = 'daily-backdrop';
  backdropEl.className = 'daily-backdrop';
  backdropEl.setAttribute('aria-hidden', 'true');
  if (createdHere) {
    document.body.prepend(backdropEl);
  }
  backdropEl.innerHTML = '';
  backdropEl.dataset.backdrop = backdrop;

  if (backdrop === 'dep-squares') {
    for (const sq of DEP_SQUARES_CONFIG) {
      const node = document.createElement('span');
      node.className = `daily-backdrop-square daily-backdrop-square--${sq.tone}`;
      node.style.width = `${sq.size}px`;
      node.style.height = `${sq.size}px`;
      node.style.left = sq.left;
      node.style.top = sq.top;
      node.style.setProperty('--daily-sq-dur', `${sq.dur}s`);
      node.style.setProperty('--daily-sq-delay', `${sq.delay}s`);
      node.style.setProperty('--daily-sq-dir', sq.reverse ? 'reverse' : 'normal');
      backdropEl.append(node);
    }
  }

  return () => {
    if (rootEl) {
      if (prevRootTheme === undefined) delete rootEl.dataset.dailyTheme;
      else rootEl.dataset.dailyTheme = prevRootTheme;
    }
    if (prevTheme === undefined) delete document.body.dataset.dailyTheme;
    else document.body.dataset.dailyTheme = prevTheme;
    if (prevPuzzle === undefined) delete document.body.dataset.dailyPuzzle;
    else document.body.dataset.dailyPuzzle = prevPuzzle;
    if (prevBackdrop === undefined) delete document.body.dataset.dailyBackdrop;
    else document.body.dataset.dailyBackdrop = prevBackdrop;

    if (createdHere) {
      backdropEl.remove();
    } else {
      backdropEl.innerHTML = prevBackdropHtml;
      if (prevBackdropData === undefined) delete backdropEl.dataset.backdrop;
      else backdropEl.dataset.backdrop = prevBackdropData;
    }
  };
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
      removeLab = installLab(root, motionQuery);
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

  if (typeof renderPlayfield !== 'function') {
    throw new TypeError(`Puzzle "${puzzle.slug}" requires a renderPlayfield(container, view, ctx) function`);
  }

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

  async function clearSnapshotSafe() {
    if (isPracticeReplay) return true;
    try {
      await activeTransport.clearSnapshot(puzzle.id, pack.id);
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
      viewFingerprint: computeViewFingerprint(view),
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
        if (wasPostSolveHidden) {
          dom.apCard.open = true;
        }
      } else {
        dom.apCard.hidden = true;
        dom.apCard.open = false;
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
          if (!rawCompletedEntry?.solved) onNewSolve?.(puzzle.slug,pack.id);
          if (!reducedMotion) stopVictory = celebrate(dom,puzzle.slug,scroll);
        } else if (!currentResult.solved) {
          cue(dom.postSolve,'reject');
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
        cue(dom.playfield,'reject');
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
            viewFingerprint: computeViewFingerprint(nextView),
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

        if (isDurableAction) {
          if (nextResult.complete) {
            emitCompletionTelemetry(nextResult, state);
          }
        } else {
          if (nextResult.complete) {
            await finalizeCompletion(nextResult);
          } else {
            await saveRunSnapshotSafe();
          }
        }

        await refreshChrome(outcome, { moveFocusOnComplete: !wasComplete && nextResult.complete });
      } else {
        cue(dom.playfield,'reject');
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
      cue(dom.undoBtn,'undo');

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
        await saveRunSnapshotSafe();
        await refreshChrome({ effects: ['undo'] });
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
        await saveRunSnapshotSafe();
        await refreshChrome(outcome);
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
      cue(dom.playfield,'reset');

      if (resetPolicy === 'preserve-irreversible') {
        if (!currentResult.complete) {
          // Option A: hidden & disabled mid-run; never emit bogus no-op reset snapshots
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
        await saveRunSnapshotSafe();
        await refreshChrome(resetOutcome);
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
      await clearSnapshotSafe();
      await refreshChrome({ effects: ['reset'] });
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
      cue(dom.hintBanner.hidden ? dom.hintBtn : dom.hintBanner,'hint');
      const targetIds = collectGenericTargetIds(hintEntry.target);
      recordTelemetryWithState('hint', {
        hintIndex: hintCount,
        targetIds,
      });
      await saveRunSnapshotSafe();
      await refreshChrome({ effects: ['hint'] });
    });
  });

  dom.copyBtn.addEventListener('click', async () => {
    const shareText = formatShareStrip(currentResult.shareStrip, { hintsUsed: hintCount });
    const copied = await copyTextSafely(shareText, dom.shareStripEl);
    if (copied) cue(dom.shareStripEl,'copy');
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
      if (hasInteracted && !abandonRecorded) {
        abandonRecorded = true;
        recordTelemetryWithState('abandon', {
          elapsedMs: accumulatedElapsedMs,
          actionCount,
        });
      }
      if (!isPracticeReplay && typeof activeTransport.flush === 'function') {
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
  if (!isSafeLocalModuleUrl(selected.item.moduleUrl)) {
    throw new Error(`Invalid moduleUrl for puzzle "${selected.puzzleSlug}"`);
  }
  return import(selected.item.moduleUrl);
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
 * (or an inlined static bundle for single-file GAS/offline mode).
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

    const mod = await resolvePuzzleModule(selected, activeBundle);
    if (destroyed || seq !== navigationSeq) return null;

    const engine = mod.engine ?? mod;
    const renderPlayfield = mod.renderPlayfield;
    const updatePlayfield = mod.updatePlayfield ?? renderPlayfield?.update ?? null;
    const renderResult = mod.renderResult ?? mod.puzzleDefinition?.renderResult ?? null;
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
        requireDurableSave,
        undoPolicy: mod.undoPolicy ?? mod.puzzleDefinition?.undoPolicy ?? selected.item.undoPolicy ?? 'shell',
        resetPolicy: mod.resetPolicy ?? mod.puzzleDefinition?.resetPolicy ?? selected.item.resetPolicy ?? 'free',
        styleUrls,
        engine,
        packs: selected.item.packs,
        renderPlayfield,
        updatePlayfield,
        renderResult,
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
      initialProfile,
      alreadyBootstrappedKey: bootstrappedKey,
      review,
      openOpener: preserveOpener ? undefined : false,
      stylesInlined,
      isCancelled: () => destroyed || seq !== navigationSeq,
      onNavigateHome: (latestProfile) => {
        void mountHomeView({ initialProfile: latestProfile ?? null, returning: selected.puzzleSlug });
      },
      onNewSolve: (slug,id) => newSolves.add(slug+':'+id),
      onBriefingPlay: fromHome || exchange ? pause => flights.start(selected.puzzleSlug, pause) : null,
      onNextDaily: (nextAssignment, latestProfile) => {
        if (!nextAssignment) return;
        const nextKey = assignmentKey(nextAssignment.puzzleId ?? nextAssignment.puzzleSlug, nextAssignment.packId);
        const alreadyDone = Boolean(
          latestProfile?.completedById && Object.hasOwn(latestProfile.completedById, nextKey),
        );
        void mountPuzzleAssignment(nextAssignment, {
          initialProfile: latestProfile,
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
        homeProfile = createEmptyProfile(transport.sessionId);
      }
    }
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
        void mountPuzzleAssignment(chosen, { fromHome: true });
      },
    });
    if (destroyed || seq !== navigationSeq) {
      mounted?.destroy?.();
      return null;
    }
    activeMount = mounted;
    dock?.();
    if (!review && newSolves.size) stopHomeReward = lightSockets(root,newSolves,dock ? 555 : 0);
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
    if (preMatched) {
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
    } else {
      profile = await transport.bootstrap({
        resetProfile: resetOnLoad,
      });
    }
  } catch {
    profile = createEmptyProfile(transport.sessionId);
  }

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
      bootstrappedKey,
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
