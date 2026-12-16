import { parseDateKey } from './rotation.mjs';
import { sanitizeSvgIntoSlot } from './svg-sanitize.mjs';
import { COURSE_RESOURCES_CONFIG, openCourseResourcesDialog } from './course-resources.mjs';

export const HUB_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
  <rect x="4" y="4" width="40" height="40" rx="10" fill="#1e3a8a" />
  <rect x="11" y="11" width="11" height="11" rx="2.5" fill="#93c5fd" />
  <rect x="26" y="11" width="11" height="11" rx="2.5" fill="#38bdf8" />
  <rect x="11" y="26" width="11" height="11" rx="2.5" fill="#38bdf8" />
  <path d="M31.5 25 L36.5 27.5 V32.2 C36.5 35.1 34.4 37.5 31.5 38.4 C28.6 37.5 26.5 35.1 26.5 32.2 V27.5 Z" fill="#f8fafc" />
</svg>`;

export function getViewportSize() {
  if (typeof window === 'undefined') return null;
  return {
    width: Math.round(window.innerWidth || 0),
    height: Math.round(window.innerHeight || 0),
  };
}

export function buildHomeHref(reviewActive) {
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

export function makeButton(id, label, primary = false) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = id;
  btn.className = primary ? 'daily-btn daily-btn-primary' : 'daily-btn';
  btn.textContent = label;
  return btn;
}

export function createShellDom(root) {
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
  const apMission = document.createElement('div');
  apMission.id = 'daily-ap-mission';
  apMission.className = 'daily-ap-mission';
  apMission.hidden = true;
  const apMissionText = document.createElement('p');
  apMissionText.id = 'daily-ap-mission-text';
  apMissionText.className = 'daily-ap-mission-text';
  const apCourseBtn = makeButton('daily-ap-course-btn', `Explore ${COURSE_RESOURCES_CONFIG.buttonLabel} ↗`);
  apCourseBtn.className = 'daily-btn daily-ap-course-btn';
  apCourseBtn.setAttribute('aria-haspopup', 'dialog');
  apCourseBtn.addEventListener('click', () => {
    openCourseResourcesDialog({ triggerEl: apCourseBtn });
  });
  apMission.append(apMissionText, apCourseBtn);
  apBody.append(apText, apMission);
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
    apMission,
    apMissionText,
    apCourseBtn,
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

export async function copyTextSafely(text, shareStripEl = null) {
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

export function triggerJsonDownload(filename, jsonText) {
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

export function capturePlayfieldFocus(playfield) {
  if (typeof document === 'undefined') return null;
  const active = document.activeElement;
  if (!active || !playfield.contains(active)) return null;
  if (active.dataset?.focusKey) return { kind: 'focusKey', value: active.dataset.focusKey };
  if (active.id) return { kind: 'id', value: active.id };
  return null;
}

export function restorePlayfieldFocus(playfield, captured) {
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

export function scheduleAfterFirstPaint(fn) {
  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(fn);
    });
    return;
  }
  setTimeout(fn, 0);
}

export function isSafeLocalModuleUrl(url) {
  if (typeof url !== 'string' || !url || /[\x00-\x20\x7f]/.test(url)) return false;
  if (url.startsWith('//') || url.includes('\\')) return false;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(url)) return false;
  const segments = url.split('/');
  if (/^\.\.\/puzzles\/[a-z0-9-]+(?:\/[a-zA-Z0-9._-]+)+$/.test(url)) {
    if (segments.slice(1).some((seg) => seg === '.' || seg === '..')) return false;
  } else {
    if (segments.some((seg) => seg === '..')) return false;
    if (!(url.startsWith('/') || url.startsWith('./') || /^[a-zA-Z0-9_-]/.test(url))) return false;
  }
  try {
    const probeOrigin = 'https://daily.local';
    const resolved = new URL(url, `${probeOrigin}/core/shell-chrome.mjs`);
    if (resolved.origin !== probeOrigin) return false;
  } catch {
    return false;
  }
  return true;
}

export async function ensurePuzzleStylesheets(styleUrls) {
  if (!Array.isArray(styleUrls) || styleUrls.length === 0) return;
  if (typeof document === 'undefined' || !document.head) return;

  for (const rawUrl of styleUrls) {
    if (!isSafeLocalModuleUrl(rawUrl)) {
      throw new Error(`Invalid puzzle stylesheet URL: "${String(rawUrl)}"`);
    }
    const href = rawUrl;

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

export function mountThemeAndBackdrop(puzzle) {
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

  if (typeof puzzle?.mountBackdrop === 'function') {
    puzzle.mountBackdrop(backdropEl);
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

export function updateOpenerScenesDom(dom, spec, { reducedMotion = false } = {}) {
  if (!dom?.openerScenes || !spec || typeof spec !== 'object') return false;
  if (typeof spec.title === 'string' && spec.title.trim() && dom.openerTitle) {
    dom.openerTitle.textContent = spec.title.trim();
  }
  if (!Array.isArray(spec.scenes) || spec.scenes.length === 0) return true;

  for (const sceneData of spec.scenes) {
    if (!sceneData || typeof sceneData !== 'object' || !sceneData.id) continue;
    let sceneEl = dom.openerScenes.querySelector(
      `.daily-opener-scene[data-scene-id="${escapeAttributeValue(sceneData.id)}"]`,
    );
    if (!sceneEl) {
      sceneEl = document.createElement('article');
      sceneEl.className = 'daily-opener-scene';
      sceneEl.dataset.sceneId = sceneData.id;
      const stage = document.createElement('div');
      stage.className = 'daily-opener-stage';
      const caption = document.createElement('p');
      caption.className = 'daily-opener-caption';
      sceneEl.append(stage, caption);
      dom.openerScenes.append(sceneEl);
    }
    const captionEl = sceneEl.querySelector('.daily-opener-caption');
    if (captionEl && typeof sceneData.caption === 'string' && sceneData.caption) {
      captionEl.textContent = sceneData.caption;
    }
    const stageEl = sceneEl.querySelector('.daily-opener-stage');
    if (stageEl) {
      if (typeof sceneData.render === 'function') {
        sceneData.render(stageEl, { reducedMotion });
      } else if (typeof sceneData.svgMarkup === 'string' && sceneData.svgMarkup) {
        sanitizeSvgIntoSlot(stageEl, sceneData.svgMarkup);
      }
    }
  }
  dom.openerScenes.dataset.count = String(dom.openerScenes.children.length);
  return true;
}

const FALLBACK_OPENER_SEEN = new Set();

export function safeReadOpenerSeen(key) {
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

export function safeMarkOpenerSeen(key) {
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
