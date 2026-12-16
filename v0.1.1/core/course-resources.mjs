import { disc, duck, gradient, local, shape } from './signal-art.mjs';
import { glow } from './lab-art.mjs';

const CONTACT_EMAIL_CIPHER = Object.freeze({
  seed: 43,
  bytes: Object.freeze([68, 64, 80, 47, 41, 96, 38, 49, 10, 30, 25, 56, 26, 106, 125, 103, 53, 87, 90]),
});

const CONTACT_ROOM_CIPHER = Object.freeze({
  seed: 71,
  bytes: Object.freeze([21, 33, 58, 49, 67, 93, 64, 77, 95, 103, 107, 96, 126, 80, 9, 67, 84, 86, 42, 35, 63]),
});

const SCRAMBLE_GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#@$%&*';

function decodeObfuscatedContact({ seed, bytes }) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += String.fromCharCode(bytes[i] ^ ((seed + i * 7) & 0x7f));
  }
  return out;
}

function makeShuffledIndices(text) {
  const indices = [];
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] !== ' ') indices.push(i);
  }
  for (let i = indices.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  return indices;
}

/**
 * Central ELHS AP Cybersecurity course resources configuration.
 * Contact details are decoded at runtime inside the browser modal so no
 * plaintext address or room number appears in static published sources.
 */
export const COURSE_RESOURCES_CONFIG = Object.freeze({
  schoolName: 'ELHS',
  courseTitle: 'AP Cybersecurity',
  teacherName: 'Mr.\u00a0Smith',
  buttonLabel: 'AP Cyber at ELHS',
  buttonShortLabel: 'AP Cyber',
  heroEyebrow: 'NEXT YEAR AT ELHS · WITH\u00a0MR.\u00a0SMITH',
  heroTitle: 'Real Systems, Real Defense',
  heroSubtitle:
    'No prerequisites or coding required. Turn the instincts from these puzzles into analyzing risk, layering defenses, and detecting attacks.',
  cedSummary:
    'Units explore security foundations & AI, physical spaces, networks & firewalls, device hardening, and cryptography & application defense through real-world scenarios and hands-on lab environments.',
  connections: Object.freeze([
    Object.freeze({
      id: 'analyze',
      accent: 'cyan',
      title: 'Analyze Risk',
      examples: 'Spoofed Radar · Breach Quarantine',
      detail: 'Evaluate threats, spot spoofed signals, and trace how compromises propagate.',
    }),
    Object.freeze({
      id: 'mitigate',
      accent: 'gold',
      title: 'Mitigate Risk',
      examples: 'Slidewall · Priority Rule Gate',
      detail: 'Order security controls, design resilient routes, and limit blast radius.',
    }),
    Object.freeze({
      id: 'detect',
      accent: 'pink',
      title: 'Detect Attacks',
      examples: 'Bouncer Bot · Cipher Trays',
      detail: 'Inspect logs, uncover access rules, and decode hidden protocol clues.',
    }),
  ]),
  officialResources: Object.freeze([
    Object.freeze({
      id: 'short',
      badge: '1-Min Video',
      title: 'Why Take AP Cybersecurity?',
      description: 'Quick official AP Central Short introducing the course and why students choose it.',
      href: 'https://www.youtube.com/shorts/GbQuGBNC3Ec',
      actionLabel: 'Watch Short',
    }),
    Object.freeze({
      id: 'overview',
      badge: '1-Page PDF',
      title: 'Course Overview',
      description: 'Official AP Central one-page breakdown of the 5 units, core skills, and structure.',
      href: 'https://apcentral.collegeboard.org/media/pdf/ap-cybersecurity-course-overview.pdf',
      actionLabel: 'Open PDF',
    }),
    Object.freeze({
      id: 'course',
      badge: 'Official Guide',
      title: 'AP Cybersecurity Course Page',
      description: 'Explore official AP Central course goals, lab emphasis, and credit details.',
      href: 'https://apcentral.collegeboard.org/courses/ap-cybersecurity',
      actionLabel: 'Open Guide',
    }),
  ]),
  resources: Object.freeze([
    Object.freeze({
      id: 'short',
      badge: '1-Min Video',
      title: 'Why Take AP Cybersecurity?',
      description: 'Quick official AP Central Short introducing the course and why students choose it.',
      href: 'https://www.youtube.com/shorts/GbQuGBNC3Ec',
      actionLabel: 'Watch Short',
    }),
    Object.freeze({
      id: 'overview',
      badge: '1-Page PDF',
      title: 'Course Overview',
      description: 'Official AP Central one-page breakdown of the 5 units, core skills, and structure.',
      href: 'https://apcentral.collegeboard.org/media/pdf/ap-cybersecurity-course-overview.pdf',
      actionLabel: 'Open PDF',
    }),
    Object.freeze({
      id: 'course',
      badge: 'Official Guide',
      title: 'AP Cybersecurity Course Page',
      description: 'Explore official AP Central course goals, lab emphasis, and credit details.',
      href: 'https://apcentral.collegeboard.org/courses/ap-cybersecurity',
      actionLabel: 'Open Guide',
    }),
    Object.freeze({
      id: 'counseling',
      badge: 'Course Selection',
      title: 'Schedule with ELHS Counseling',
      description: 'Ready to add AP Cybersecurity for next year or check how it fits your schedule? Request a counseling appointment.',
      href: 'https://elps.us/our-schools/east-lansing-high-school/student-services/elhs-student-services-request-an-appointment/',
      actionLabel: 'Request Appointment',
    }),
  ]),
  rotatingHubNudges: Object.freeze([
    'Enjoying Quacked? Sign up for AP Cybersecurity at ELHS with Mr.\u00a0Smith next year — no coding required.',
    'These daily puzzles are mini versions of real security thinking taught in AP Cybersecurity at ELHS with Mr.\u00a0Smith.',
    'Curious about real-world cyber scenarios and hands-on labs? Check out AP Cybersecurity at ELHS with Mr.\u00a0Smith.',
  ]),
});

const RIBBON_DISMISS_PREFIX = 'daily-puzzles:course-ribbon-dismissed:v1:';
const SVG_NS = 'http://www.w3.org/2000/svg';

let activeDialogEl = null;
let lastTriggerEl = null;
let fallbackKeyHandler = null;
let activeDecodeStop = null;

function isSafeExternalHref(href) {
  if (typeof href !== 'string') return false;
  const trimmed = href.trim();
  if (!trimmed) return false;
  return /^https:\/\/[^\s]+$/i.test(trimmed) || /^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(trimmed);
}

function hashDateKey(dateKey) {
  const text = String(dateKey ?? 'today');
  let h = 0;
  for (let i = 0; i < text.length; i += 1) {
    h = (h * 31 + text.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function getRotatingHubNudge(dateKey) {
  const list = COURSE_RESOURCES_CONFIG.rotatingHubNudges;
  return list[hashDateKey(dateKey) % list.length];
}

export function getPostSolveNudge(puzzleTitle) {
  const name = typeof puzzleTitle === 'string' && puzzleTitle.trim() ? puzzleTitle.trim() : 'this puzzle';
  return `Liked cracking ${name}? Sign up for ${COURSE_RESOURCES_CONFIG.courseTitle} at ${COURSE_RESOURCES_CONFIG.schoolName} with ${COURSE_RESOURCES_CONFIG.teacherName} next year.`;
}

export function createShieldBadgeSvg(className = 'course-shield-svg') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('xmlns', SVG_NS);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');

  const shield = document.createElementNS(SVG_NS, 'path');
  shield.setAttribute('d', 'M12 2.2 L20 5.4 V11.6 C20 16.4 16.7 20.3 12 21.8 C7.3 20.3 4 16.4 4 11.6 V5.4 Z');
  shield.setAttribute('fill', '#0d2645');
  shield.setAttribute('stroke', '#67f1ff');
  shield.setAttribute('stroke-width', '1.8');
  shield.setAttribute('stroke-linejoin', 'round');

  const spark = document.createElementNS(SVG_NS, 'path');
  spark.setAttribute('d', 'M12 6.6 L13.4 10.2 L17 11.6 L13.4 13 L12 16.6 L10.6 13 L7 11.6 L10.6 10.2 Z');
  spark.setAttribute('fill', '#ffd754');

  svg.append(shield, spark);
  return svg;
}

function drawCourseEmblem(canvas) {
  const c = canvas?.getContext?.('2d');
  if (!c) return;
  c.setTransform(canvas.width / 120, 0, 0, canvas.height / 120, 0, 0);
  c.clearRect(0, 0, 120, 120);
  c.lineJoin = 'round';
  c.lineCap = 'round';

  glow(c, 60, 62, 54, '#56f3ff');
  shape(
    c,
    'M60 8 L104 24 V58 C104 86 86 104 60 113 C34 104 16 86 16 58 V24 Z',
    gradient(c, 12, 112, '#174873', '#091f3b', '#071426'),
    '#7cfbff',
    3.5,
  );
  shape(
    c,
    'M60 16 L96 29 V57 C96 80 81 95 60 103 C39 95 24 80 24 57 V29 Z',
    null,
    '#ffcf41',
    1.8,
  );
  local(c, 60, 68, 0.72, -0.04, () => {
    duck(c, { turn: 0.75, flap: 0.35, tilt: 0.04 });
  });
  local(c, 92, 24, 9, 0, () => {
    shape(c, 'M0 -1 L.22 -.22 1 0 .22 .22 0 1 -.22 .22 -1 0 -.22 -.22 Z', '#ffe885');
  });
  disc(c, 30, 88, 3, '#52ffc0');
}

function resolveDialogTheme() {
  if (typeof document === 'undefined') return 'dark';
  const labEl = document.querySelector('.daily-shell[data-lab]');
  if (labEl) {
    return labEl.dataset.lab === 'day' ? 'light' : 'dark';
  }
  const pageTheme = document.documentElement?.dataset?.dailyTheme;
  return pageTheme === 'light' ? 'light' : 'dark';
}

function buildResourceCard(item) {
  const safeHref = isSafeExternalHref(item.href) ? item.href.trim() : null;
  const card = document.createElement(safeHref ? 'a' : 'article');
  card.className = safeHref ? 'course-res-card course-res-card--link' : 'course-res-card';
  card.dataset.resourceId = item.id;

  if (safeHref) {
    card.href = safeHref;
    if (safeHref.toLowerCase().startsWith('https://')) {
      card.target = '_blank';
      card.rel = 'noopener noreferrer';
    }
  }

  const top = document.createElement('div');
  top.className = 'course-res-top';

  const badge = document.createElement('span');
  badge.className = 'course-res-badge';
  badge.textContent = item.badge;

  const status = document.createElement('span');
  status.className = safeHref ? 'course-res-action' : 'course-res-note-pill';
  status.textContent = safeHref ? `${item.actionLabel} ↗` : (item.statusLabel ?? `Ask ${COURSE_RESOURCES_CONFIG.teacherName}`);

  top.append(badge, status);

  const title = document.createElement('h4');
  title.className = 'course-res-title';
  title.textContent = item.title;

  const desc = document.createElement('p');
  desc.className = 'course-res-desc';
  desc.textContent = item.description;

  card.append(top, title, desc);
  return card;
}

function applyDecodedState(el, targetText, { isEmail = false } = {}) {
  if (!el) return;
  el.textContent = targetText;
  el.dataset.decoded = 'true';
  el.classList.remove('course-decode-line--scrambling');
  el.classList.add('course-decode-line--settled');
  if (isEmail) {
    el.href = `mailto:${targetText}`;
    el.setAttribute('aria-label', `Email ${COURSE_RESOURCES_CONFIG.teacherName} at ${targetText}`);
  }
}

function prepareScrambledNodes(el, targetText) {
  const spans = [];
  el.textContent = '';
  el.dataset.decoded = 'false';
  el.classList.add('course-decode-line--scrambling');
  el.classList.remove('course-decode-line--settled');
  for (let i = 0; i < targetText.length; i += 1) {
    const ch = targetText[i];
    const span = document.createElement('span');
    if (ch === ' ') {
      span.className = 'course-decode-space';
      span.textContent = ' ';
    } else {
      span.className = 'course-decode-glyph course-decode-glyph--cipher';
      span.textContent = SCRAMBLE_GLYPHS[(i * 7 + targetText.length) % SCRAMBLE_GLYPHS.length];
    }
    spans.push(span);
    el.append(span);
  }
  return spans;
}

function startLiveContactDecode(dialog) {
  activeDecodeStop?.();
  activeDecodeStop = null;

  const emailEl = dialog.querySelector('#course-contact-email');
  const roomEl = dialog.querySelector('#course-contact-room');
  if (!emailEl || !roomEl) return;

  const emailText = decodeObfuscatedContact(CONTACT_EMAIL_CIPHER);
  const roomText = decodeObfuscatedContact(CONTACT_ROOM_CIPHER);
  const reducedMotion = typeof window !== 'undefined'
    && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  if (reducedMotion || typeof window === 'undefined' || typeof setInterval !== 'function') {
    applyDecodedState(emailEl, emailText, { isEmail: true });
    applyDecodedState(roomEl, roomText, { isEmail: false });
    return;
  }

  let emailResolved = false;
  let roomResolved = false;
  let timerId = null;
  const startMs = performance.now();

  const stages = [
    {
      el: emailEl,
      text: emailText,
      isEmail: true,
      delayMs: 180,
      durationMs: 4000,
      order: makeShuffledIndices(emailText),
      spans: prepareScrambledNodes(emailEl, emailText),
      done: false,
      locked: new Set(),
    },
    {
      el: roomEl,
      text: roomText,
      isEmail: false,
      delayMs: 3180,
      durationMs: 4000,
      order: makeShuffledIndices(roomText),
      spans: prepareScrambledNodes(roomEl, roomText),
      done: false,
      locked: new Set(),
    },
  ];

  emailEl.removeAttribute('href');
  emailEl.setAttribute('aria-label', `Email ${COURSE_RESOURCES_CONFIG.teacherName} (decoding)`);
  emailEl.onclick = (event) => {
    if (!emailResolved) {
      event.preventDefault();
      resolveAll();
    }
  };

  function stopTimer() {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function resolveAll() {
    stopTimer();
    emailResolved = true;
    roomResolved = true;
    applyDecodedState(emailEl, emailText, { isEmail: true });
    applyDecodedState(roomEl, roomText, { isEmail: false });
  }

  function tick() {
    if (!dialog.isConnected || !dialog.open) {
      stopTimer();
      activeDecodeStop = null;
      return;
    }
    const elapsedSinceStart = performance.now() - startMs;

    for (const stage of stages) {
      if (stage.done) continue;
      const localElapsed = elapsedSinceStart - stage.delayMs;
      if (localElapsed >= stage.durationMs) {
        stage.done = true;
        applyDecodedState(stage.el, stage.text, { isEmail: stage.isEmail });
        if (stage.isEmail) emailResolved = true;
        else roomResolved = true;
        continue;
      }

      const totalIndices = stage.order.length;
      const lockCount = localElapsed <= 0
        ? 0
        : Math.min(totalIndices, Math.floor((localElapsed / stage.durationMs) * totalIndices));

      for (let k = 0; k < lockCount; k += 1) {
        const idx = stage.order[k];
        if (!stage.locked.has(idx)) {
          stage.locked.add(idx);
          const span = stage.spans[idx];
          span.textContent = stage.text[idx];
          span.className = 'course-decode-glyph course-decode-glyph--locked';
        }
      }

      for (let k = lockCount; k < totalIndices; k += 1) {
        const idx = stage.order[k];
        const span = stage.spans[idx];
        const randGlyph = SCRAMBLE_GLYPHS[Math.floor(Math.random() * SCRAMBLE_GLYPHS.length)];
        span.textContent = randGlyph;
      }
    }

    if (emailResolved && roomResolved) {
      stopTimer();
      activeDecodeStop = null;
    }
  }

  activeDecodeStop = () => {
    stopTimer();
  };
  timerId = setInterval(tick, 75);
}

function buildTalkToSmithCard() {
  const card = document.createElement('article');
  card.className = 'course-res-card course-res-card--contact';
  card.dataset.resourceId = 'contact';

  const top = document.createElement('div');
  top.className = 'course-res-top';

  const badge = document.createElement('span');
  badge.className = 'course-res-badge';
  badge.textContent = 'Say Hello';

  const status = document.createElement('span');
  status.className = 'course-res-note-pill';
  status.textContent = `Ask ${COURSE_RESOURCES_CONFIG.teacherName}`;
  top.append(badge, status);

  const title = document.createElement('h4');
  title.className = 'course-res-title';
  title.textContent = `Talk with ${COURSE_RESOURCES_CONFIG.teacherName}`;

  const desc = document.createElement('p');
  desc.className = 'course-res-desc';
  desc.textContent = 'Wondering if AP Cybersecurity fits your interests or schedule? Send an email or stop by after school:';

  const lines = document.createElement('div');
  lines.className = 'course-contact-lines';

  const emailRow = document.createElement('div');
  emailRow.className = 'course-contact-row';
  const emailLabel = document.createElement('span');
  emailLabel.className = 'course-contact-kicker';
  emailLabel.textContent = 'Email';
  const emailLink = document.createElement('a');
  emailLink.id = 'course-contact-email';
  emailLink.className = 'course-decode-line course-decode-link';
  emailRow.append(emailLabel, emailLink);

  const roomRow = document.createElement('div');
  roomRow.className = 'course-contact-row';
  const roomLabel = document.createElement('span');
  roomLabel.className = 'course-contact-kicker';
  roomLabel.textContent = 'In Person';
  const roomVal = document.createElement('span');
  roomVal.id = 'course-contact-room';
  roomVal.className = 'course-decode-line';
  roomRow.append(roomLabel, roomVal);

  lines.append(emailRow, roomRow);
  card.append(top, title, desc, lines);
  return card;
}

function ensureCourseDialog() {
  if (typeof document === 'undefined') return null;
  if (activeDialogEl && activeDialogEl.isConnected) return activeDialogEl;

  const existing = document.getElementById('daily-course-dialog');
  if (existing) {
    activeDialogEl = existing;
    return existing;
  }

  const dialog = document.createElement('dialog');
  dialog.id = 'daily-course-dialog';
  dialog.className = 'course-dialog';
  dialog.setAttribute('aria-labelledby', 'daily-course-dialog-title');
  dialog.setAttribute('aria-describedby', 'daily-course-dialog-sub');

  const frame = document.createElement('div');
  frame.className = 'course-dialog-frame';

  const header = document.createElement('div');
  header.className = 'course-dialog-header';

  const emblemCanvas = document.createElement('canvas');
  emblemCanvas.className = 'course-dialog-emblem';
  emblemCanvas.width = 120;
  emblemCanvas.height = 120;
  emblemCanvas.setAttribute('aria-hidden', 'true');
  drawCourseEmblem(emblemCanvas);

  const heroText = document.createElement('div');
  heroText.className = 'course-dialog-hero';

  const eyebrow = document.createElement('p');
  eyebrow.className = 'course-dialog-eyebrow';
  eyebrow.textContent = COURSE_RESOURCES_CONFIG.heroEyebrow;

  const title = document.createElement('h2');
  title.id = 'daily-course-dialog-title';
  title.className = 'course-dialog-title';
  title.textContent = `${COURSE_RESOURCES_CONFIG.courseTitle} at ${COURSE_RESOURCES_CONFIG.schoolName}`;

  const sub = document.createElement('p');
  sub.id = 'daily-course-dialog-sub';
  sub.className = 'course-dialog-sub';
  sub.textContent = COURSE_RESOURCES_CONFIG.heroSubtitle;

  heroText.append(eyebrow, title, sub);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.id = 'daily-course-close-btn';
  closeBtn.className = 'daily-btn course-dialog-close';
  closeBtn.setAttribute('aria-label', 'Close course info');
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', () => closeCourseResourcesDialog());

  header.append(emblemCanvas, heroText, closeBtn);

  // Section 1 (Collapsible, shown by default): How Quacked connects to real AP Cybersecurity skills
  const moreDetails = document.createElement('details');
  moreDetails.id = 'course-more-details';
  moreDetails.className = 'course-more-details';
  moreDetails.open = true;

  const moreSummary = document.createElement('summary');
  moreSummary.className = 'course-more-summary';
  moreSummary.textContent = 'How Quacked puzzles connect to the class';

  const moreBody = document.createElement('div');
  moreBody.className = 'course-more-body';

  const connectGrid = document.createElement('div');
  connectGrid.className = 'course-connect-grid';
  for (const item of COURSE_RESOURCES_CONFIG.connections) {
    const pill = document.createElement('article');
    pill.className = 'course-connect-card';
    pill.dataset.accent = item.accent;

    const pillTitle = document.createElement('h4');
    pillTitle.className = 'course-connect-title';
    pillTitle.textContent = item.title;

    const pillExamples = document.createElement('p');
    pillExamples.className = 'course-connect-examples';
    pillExamples.textContent = item.examples;

    const pillDetail = document.createElement('p');
    pillDetail.className = 'course-connect-detail';
    pillDetail.textContent = item.detail;

    pill.append(pillTitle, pillExamples, pillDetail);
    connectGrid.append(pill);
  }

  const cedNote = document.createElement('p');
  cedNote.className = 'course-ced-note';
  cedNote.textContent = COURSE_RESOURCES_CONFIG.cedSummary;

  moreBody.append(connectGrid, cedNote);
  moreDetails.append(moreSummary, moreBody);

  // Section 2: Official course links (3 cards)
  const officialSec = document.createElement('section');
  officialSec.className = 'course-section';
  const officialHeading = document.createElement('h3');
  officialHeading.className = 'course-section-title';
  officialHeading.textContent = 'Official Course Resources';

  const officialGrid = document.createElement('div');
  officialGrid.className = 'course-official-grid';
  for (const item of COURSE_RESOURCES_CONFIG.officialResources) {
    officialGrid.append(buildResourceCard(item));
  }
  officialSec.append(officialHeading, officialGrid);

  // Section 3: Next Steps at ELHS (2 cards: Talk with Mr. Smith + Counseling)
  const elhsSec = document.createElement('section');
  elhsSec.className = 'course-section';
  const elhsHeading = document.createElement('h3');
  elhsHeading.className = 'course-section-title';
  elhsHeading.textContent = `Next Steps at ${COURSE_RESOURCES_CONFIG.schoolName}`;

  const elhsGrid = document.createElement('div');
  elhsGrid.className = 'course-res-grid';
  const counseling = COURSE_RESOURCES_CONFIG.resources.find((r) => r.id === 'counseling');
  elhsGrid.append(buildTalkToSmithCard());
  if (counseling) elhsGrid.append(buildResourceCard(counseling));
  elhsSec.append(elhsHeading, elhsGrid);

  // Footer
  const footer = document.createElement('div');
  footer.className = 'course-dialog-footer';

  const footerTag = document.createElement('span');
  footerTag.className = 'course-footer-tag';
  footerTag.textContent = 'QUACKED · ELHS AP CYBERSECURITY';

  const doneBtn = document.createElement('button');
  doneBtn.type = 'button';
  doneBtn.id = 'daily-course-done-btn';
  doneBtn.className = 'daily-btn daily-btn-primary course-dialog-done';
  doneBtn.textContent = 'Back to Puzzles';
  doneBtn.addEventListener('click', () => closeCourseResourcesDialog());

  footer.append(footerTag, doneBtn);

  frame.append(header, officialSec, elhsSec, moreDetails, footer);
  dialog.append(frame);

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) {
      closeCourseResourcesDialog();
    }
  });

  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    activeDecodeStop?.();
    activeDecodeStop = null;
    if (fallbackKeyHandler) {
      document.removeEventListener('keydown', fallbackKeyHandler);
      fallbackKeyHandler = null;
    }
    const target = lastTriggerEl;
    lastTriggerEl = null;
    if (target && target.isConnected && typeof target.focus === 'function') {
      try {
        target.focus({ preventScroll: true });
      } catch {
        target.focus();
      }
    }
  });

  document.body.append(dialog);
  activeDialogEl = dialog;
  return dialog;
}

export function closeCourseResourcesDialog() {
  activeDecodeStop?.();
  activeDecodeStop = null;
  if (!activeDialogEl) return;
  if (typeof activeDialogEl.close === 'function' && activeDialogEl.open) {
    activeDialogEl.close();
  } else {
    activeDialogEl.removeAttribute('open');
    activeDialogEl.hidden = true;
    activeDialogEl.dispatchEvent(new Event('close'));
  }
}

export function openCourseResourcesDialog({ triggerEl = null, theme = null } = {}) {
  const dialog = ensureCourseDialog();
  if (!dialog) return null;
  lastTriggerEl = triggerEl ?? (typeof document !== 'undefined' ? document.activeElement : null);
  dialog.dataset.courseTheme = theme ?? resolveDialogTheme();
  dialog.hidden = false;

  if (typeof dialog.showModal === 'function') {
    if (!dialog.open) {
      dialog.showModal();
    }
  } else {
    dialog.setAttribute('open', '');
    fallbackKeyHandler = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeCourseResourcesDialog();
        return;
      }
      if (event.key === 'Tab') {
        const focusable = [...dialog.querySelectorAll('button:not([disabled]), a[href], summary, [tabindex]:not([tabindex="-1"])')];
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', fallbackKeyHandler);
  }

  startLiveContactDecode(dialog);

  const closeBtn = dialog.querySelector('#daily-course-close-btn');
  if (closeBtn && typeof closeBtn.focus === 'function') {
    closeBtn.focus({ preventScroll: true });
  }
  return dialog;
}

function isRibbonDismissed(activeDateKey) {
  try {
    return typeof sessionStorage !== 'undefined'
      && sessionStorage.getItem(`${RIBBON_DISMISS_PREFIX}${activeDateKey ?? 'today'}`) === '1';
  } catch {
    return false;
  }
}

function markRibbonDismissed(activeDateKey) {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(`${RIBBON_DISMISS_PREFIX}${activeDateKey ?? 'today'}`, '1');
    }
  } catch {
    // Non-fatal in private browsing
  }
}

export function buildHubDispatchRibbon({ activeDateKey, solvedCount = 3, totalCount = 3 } = {}) {
  if (isRibbonDismissed(activeDateKey)) return null;

  const ribbon = document.createElement('aside');
  ribbon.id = 'daily-course-dispatch';
  ribbon.className = 'daily-course-dispatch';
  ribbon.setAttribute('aria-label', 'AP Cybersecurity at ELHS');

  const lead = document.createElement('div');
  lead.className = 'daily-course-dispatch-lead';

  const iconWrap = document.createElement('span');
  iconWrap.className = 'daily-course-dispatch-badge';
  iconWrap.append(createShieldBadgeSvg('course-shield-svg course-shield-svg--lg'));

  const copy = document.createElement('div');
  copy.className = 'daily-course-dispatch-copy';

  const kicker = document.createElement('span');
  kicker.className = 'daily-course-dispatch-kicker';
  kicker.textContent = `${solvedCount}/${totalCount} DAILY SET CLEARED · ELHS AP CYBERSECURITY`;

  const headline = document.createElement('p');
  headline.className = 'daily-course-dispatch-text';
  headline.textContent =
    `You've got the instincts for ${COURSE_RESOURCES_CONFIG.courseTitle} at ${COURSE_RESOURCES_CONFIG.schoolName} with ${COURSE_RESOURCES_CONFIG.teacherName} next year!`;

  copy.append(kicker, headline);
  lead.append(iconWrap, copy);

  const actions = document.createElement('div');
  actions.className = 'daily-course-dispatch-actions';

  const ctaBtn = document.createElement('button');
  ctaBtn.type = 'button';
  ctaBtn.id = 'daily-course-dispatch-cta';
  ctaBtn.className = 'daily-btn daily-btn-primary daily-course-dispatch-cta';
  ctaBtn.textContent = 'See Course Info & Sign Up';
  ctaBtn.addEventListener('click', () => {
    openCourseResourcesDialog({ triggerEl: ctaBtn });
  });

  const dismissBtn = document.createElement('button');
  dismissBtn.type = 'button';
  dismissBtn.id = 'daily-course-dispatch-dismiss';
  dismissBtn.className = 'daily-btn daily-course-dispatch-dismiss';
  dismissBtn.setAttribute('aria-label', 'Dismiss course banner');
  dismissBtn.textContent = '×';
  dismissBtn.addEventListener('click', () => {
    markRibbonDismissed(activeDateKey);
    ribbon.remove();
  });

  actions.append(ctaBtn, dismissBtn);
  ribbon.append(lead, actions);
  return ribbon;
}

export function buildHubQuietPrompt({ activeDateKey } = {}) {
  const bar = document.createElement('aside');
  bar.id = 'daily-course-quiet';
  bar.className = 'daily-course-quiet';
  bar.setAttribute('aria-label', 'AP Cybersecurity at ELHS');

  const lead = document.createElement('div');
  lead.className = 'daily-course-quiet-lead';
  lead.append(createShieldBadgeSvg('course-shield-svg'));

  const text = document.createElement('p');
  text.className = 'daily-course-quiet-text';
  text.textContent = getRotatingHubNudge(activeDateKey);
  lead.append(text);

  const linkBtn = document.createElement('button');
  linkBtn.type = 'button';
  linkBtn.id = 'daily-course-quiet-btn';
  linkBtn.className = 'daily-btn daily-course-quiet-btn';
  linkBtn.textContent = `${COURSE_RESOURCES_CONFIG.buttonLabel} →`;
  linkBtn.addEventListener('click', () => {
    openCourseResourcesDialog({ triggerEl: linkBtn });
  });

  bar.append(lead, linkBtn);
  return bar;
}
