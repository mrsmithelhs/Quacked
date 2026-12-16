import { iconSvg } from './icon.mjs';

const UI_STATE_BY_CONTAINER = new WeakMap();
const SVG_NS = 'http://www.w3.org/2000/svg';
let emblemInstanceCounter = 0;

function getUiState(container) {
  let state = UI_STATE_BY_CONTAINER.get(container);
  if (!state) {
    state = {
      isAnimating: false,
      lastPackId: null,
      lastSignature: '',
      liveToggle: false,
      pulseTimer: null,
      pulsingSwitchIndex: null,
      lastSwitchIndex: null,
      lastSwitchAt: 0,
      keyHandler: null,
    };
    UI_STATE_BY_CONTAINER.set(container, state);
  }
  return state;
}

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getLatestCtx(container, fallbackCtx) {
  return container.__bsCtx ?? fallbackCtx;
}

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function createEmblemSpan(svgMarkup, className) {
  const span = document.createElement('span');
  span.className = className;
  span.setAttribute('aria-hidden', 'true');
  if (typeof DOMParser !== 'undefined' && typeof svgMarkup === 'string') {
    const doc = new DOMParser().parseFromString(svgMarkup.trim(), 'image/svg+xml');
    const svgRoot = doc?.documentElement;
    if (
      svgRoot &&
      svgRoot.tagName.toLowerCase() === 'svg' &&
      !doc.querySelector('parsererror')
    ) {
      const idMap = new Map();
      const suffix = `-bs-i${++emblemInstanceCounter}`;
      for (const el of svgRoot.querySelectorAll('[id]')) {
        const oldId = el.getAttribute('id');
        if (!oldId) continue;
        const newId = `${oldId}${suffix}`;
        idMap.set(oldId, newId);
        el.setAttribute('id', newId);
      }
      if (idMap.size > 0) {
        for (const el of [svgRoot, ...svgRoot.querySelectorAll('*')]) {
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
      span.append(document.importNode(svgRoot, true));
    }
  }
  return span;
}

function createDoorArchSvg() {
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 44 46',
    class: 'bs-door-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  svg.append(
    svgEl('polygon', {
      points: '10,8 34,8 41,44 3,44',
      class: 'bs-door-beam',
    }),
    svgEl('path', {
      d: 'M7 42 V18 A15 15 0 0 1 37 18 V42 Z',
      class: 'bs-door-arch-frame',
    }),
    svgEl('path', {
      d: 'M10 42 V19 A12 12 0 0 1 34 19 V42 Z',
      class: 'bs-door-leaf-shut',
    }),
    svgEl('circle', {
      cx: '29',
      cy: '28',
      r: '2.1',
      class: 'bs-door-knob',
    }),
    svgEl('polygon', {
      points: '10,16 17,19 17,42 10,42',
      class: 'bs-door-wing-left',
    }),
    svgEl('polygon', {
      points: '34,16 27,19 27,42 34,42',
      class: 'bs-door-wing-right',
    }),
  );
  return svg;
}

function announceLive(root, ui, message) {
  const region = root.querySelector('#bs-aria-live');
  if (!region) return;
  ui.liveToggle = !ui.liveToggle;
  region.textContent = ui.liveToggle ? `${message}\u00A0` : message;
}

function buildSwitchBank(view) {
  const bank = document.createElement('div');
  bank.className = 'bs-switch-bank';
  bank.setAttribute('role', 'group');
  bank.setAttribute('aria-label', 'Backstage toggle switches');
  bank.style.setProperty('--bs-switch-count', String(view.switches.length));

  for (const sw of view.switches) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = `bs-switch-${sw.index}`;
    btn.className = 'bs-switch-btn';
    btn.dataset.switchIndex = String(sw.index);
    btn.dataset.switchId = sw.id;
    btn.dataset.active = String(sw.active);
    btn.dataset.focusKey = btn.id;
    btn.setAttribute('aria-pressed', String(sw.active));

    const headRow = document.createElement('span');
    headRow.className = 'bs-switch-head';

    const idEl = document.createElement('span');
    idEl.className = 'bs-switch-id';
    idEl.textContent = sw.id;

    const keyTag = document.createElement('span');
    keyTag.className = 'bs-switch-key';
    keyTag.setAttribute('aria-hidden', 'true');
    keyTag.textContent = String(sw.index + 1);

    headRow.append(idEl, keyTag);

    const rocker = document.createElement('span');
    rocker.className = 'bs-switch-rocker';
    rocker.setAttribute('aria-hidden', 'true');

    const thumb = document.createElement('span');
    thumb.className = 'bs-switch-thumb';
    const stateTxt = document.createElement('span');
    stateTxt.className = 'bs-switch-state';
    stateTxt.textContent = sw.active ? 'ON' : 'OFF';
    rocker.append(thumb, stateTxt);

    const doorsRow = document.createElement('span');
    doorsRow.className = 'bs-switch-doors';
    doorsRow.textContent = sw.doors.join(',');

    btn.append(headRow, rocker, doorsRow);
    bank.append(btn);
  }

  return bank;
}

function buildWiringSvg(view) {
  const svgW = 700;
  const svgH = 76;
  const sCount = view.switches.length;
  const dCount = view.doorCount;

  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: `0 0 ${svgW} ${svgH}`,
    preserveAspectRatio: 'none',
    class: 'bs-wiring-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });

  for (const sw of view.switches) {
    const sx = ((sw.index + 0.5) / sCount) * svgW;
    const laneY = 10 + Math.round((sw.index / Math.max(1, sCount - 1)) * 40);
    const group = svgEl('g', {
      class: 'bs-wire-group',
      'data-switch-index': String(sw.index),
      'data-active': String(sw.active),
      'data-pulsing': 'false',
    });

    for (const doorNum of sw.doors) {
      const dx = ((doorNum - 0.5) / dCount) * svgW;
      const d = `M ${sx.toFixed(1)} 0 V ${laneY} L ${dx.toFixed(1)} ${laneY + 14} V ${svgH}`;
      group.append(
        svgEl('path', {
          d,
          class: 'bs-wire-glow',
          'vector-effect': 'non-scaling-stroke',
        }),
        svgEl('path', {
          d,
          class: 'bs-wire-path',
          'vector-effect': 'non-scaling-stroke',
        }),
      );
    }

    svg.append(group);
  }

  return svg;
}

function buildDoorsRow(view) {
  const row = document.createElement('div');
  row.className = 'bs-doors-row';
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', 'Backstage stage doors');
  row.style.setProperty('--bs-door-count', String(view.doorCount));

  for (const door of view.doors) {
    const card = document.createElement('div');
    card.id = `bs-door-${door.number}`;
    card.className = 'bs-door-card';
    card.dataset.doorNumber = String(door.number);
    card.dataset.open = String(door.open);
    card.dataset.cancelled = String(door.cancelled);
    card.dataset.stray = 'false';

    const numEl = document.createElement('span');
    numEl.className = 'bs-door-num';
    numEl.textContent = `#${door.number}`;

    const hintBadge = document.createElement('span');
    hintBadge.className = 'bs-hint-badge bs-door-hint-badge';
    hintBadge.textContent = 'HINT';
    hintBadge.hidden = true;

    const strayBadge = document.createElement('span');
    strayBadge.className = 'bs-door-stray-badge';
    strayBadge.textContent = 'STRAY';
    strayBadge.hidden = true;

    const svg = createDoorArchSvg();

    const statusBadge = document.createElement('span');
    statusBadge.className = 'bs-door-badge';

    card.append(hintBadge, strayBadge, numEl, svg, statusBadge);
    row.append(card);
  }

  return row;
}

function buildRoutesPanel(view) {
  const panel = document.createElement('div');
  panel.className = 'bs-routes-panel';
  panel.setAttribute('role', 'region');
  panel.setAttribute('aria-labelledby', 'bs-routes-heading');

  const heading = document.createElement('h2');
  heading.id = 'bs-routes-heading';
  heading.className = 'bs-routes-heading';
  heading.textContent = 'Choose 1 Clean Route - all other doors must stay SHUT';
  panel.append(heading);

  for (const route of view.routes) {
    const strip = document.createElement('div');
    strip.id = `bs-route-${route.id}`;
    strip.className = 'bs-route-strip';
    strip.dataset.routeId = route.id;
    strip.dataset.clean = String(route.isCleanMatch);

    const left = document.createElement('div');
    left.className = 'bs-route-left';

    const nameEl = document.createElement('span');
    nameEl.className = 'bs-route-name';
    nameEl.textContent = route.label;

    const hintBadge = document.createElement('span');
    hintBadge.className = 'bs-hint-badge bs-route-hint-badge';
    hintBadge.textContent = 'HINT';
    hintBadge.hidden = true;

    const pills = document.createElement('div');
    pills.className = 'bs-route-doors';
    for (const doorNum of route.doors) {
      const pill = document.createElement('span');
      pill.className = 'bs-route-door-pill';
      pill.dataset.doorNumber = String(doorNum);
      pill.textContent = `D${doorNum}`;
      pills.append(pill);
    }

    left.append(nameEl, hintBadge, pills);

    const verdict = document.createElement('span');
    verdict.className = 'bs-route-verdict';

    strip.append(left, verdict);
    panel.append(strip);
  }

  return panel;
}

function syncConsoleState(root, view, ui, ctx, { revealing = false } = {}) {
  const flipsEl = root.querySelector('#bs-flips-summary');
  if (flipsEl) {
    flipsEl.textContent = `Flips: ${view.flips} · Par: ${view.par}`;
    flipsEl.dataset.overPar = String(view.flips > view.par);
  }

  const doorsSummary = root.querySelector('#bs-doors-summary');
  if (doorsSummary) {
    doorsSummary.textContent = `Open: ${view.openDoorNumbers.length}/${view.doorCount}`;
    doorsSummary.dataset.hasOpen = String(view.openDoorNumbers.length > 0);
  }

  const statusLine = root.querySelector('#bs-status-line');
  if (statusLine) {
    statusLine.dataset.tone = (revealing || view.solved) ? 'solved' : 'idle';
    statusLine.textContent = view.statusMessage;
  }

  const revealBanner = root.querySelector('#bs-reveal-banner');
  if (revealBanner) {
    if (revealing) {
      if (revealBanner.hidden) {
        revealBanner.dataset.visible = 'false';
        revealBanner.hidden = false;
        void revealBanner.offsetWidth;
      }
      revealBanner.dataset.visible = 'true';
    } else {
      revealBanner.dataset.visible = 'false';
      revealBanner.hidden = true;
    }
  }

  const locked = Boolean(ctx?.complete || ui.isAnimating || revealing);
  for (const sw of view.switches) {
    const btn = root.querySelector(`#bs-switch-${sw.index}`);
    if (btn) {
      btn.dataset.active = String(sw.active);
      btn.setAttribute('aria-pressed', String(sw.active));
      btn.disabled = locked;
      btn.setAttribute('aria-disabled', String(locked));
      btn.setAttribute(
        'aria-label',
        `${sw.label} (Key ${sw.index + 1}), ${sw.active ? 'on' : 'off'}, flips doors ${sw.doors.join(', ')}`,
      );
      const stateEl = btn.querySelector('.bs-switch-state');
      if (stateEl) stateEl.textContent = sw.active ? 'ON' : 'OFF';
    }

    const wireGroup = root.querySelector(`.bs-wire-group[data-switch-index="${sw.index}"]`);
    if (wireGroup) {
      wireGroup.setAttribute('data-active', String(sw.active));
      wireGroup.setAttribute('data-pulsing', String(ui.pulsingSwitchIndex === sw.index));
    }
  }

  const wiringSvg = root.querySelector('.bs-wiring-svg');
  if (wiringSvg) {
    wiringSvg.dataset.hasActive = String(view.activeSwitchCount > 0);
    const activeGroups = [];
    for (const sw of view.switches) {
      const wireGroup = wiringSvg.querySelector(`.bs-wire-group[data-switch-index="${sw.index}"]`);
      if (wireGroup && sw.active) activeGroups.push(wireGroup);
    }
    for (const g of activeGroups) {
      wiringSvg.append(g);
    }
  }

  const openSet = new Set(view.openDoorNumbers);
  const strayDoorSet = new Set();
  if (!view.solved) {
    for (const route of view.routes) {
      if (route.missingDoors.length === 0 && route.strayDoors.length > 0 && view.openDoorNumbers.length > route.doors.length) {
        for (const dNum of route.strayDoors) {
          strayDoorSet.add(dNum);
        }
      }
    }
  }

  for (const door of view.doors) {
    const card = root.querySelector(`#bs-door-${door.number}`);
    if (!card) continue;
    const isStray = door.open && strayDoorSet.has(door.number);
    card.dataset.open = String(door.open);
    card.dataset.cancelled = String(door.cancelled);
    card.dataset.flipCount = String(door.flipCount);
    card.dataset.stray = String(isStray);

    const strayBadge = card.querySelector('.bs-door-stray-badge');
    if (strayBadge) {
      strayBadge.hidden = !isStray;
    }

    const badge = card.querySelector('.bs-door-badge');
    if (badge) {
      if (door.open) {
        badge.textContent = door.flipCount >= 3 ? `${door.flipCount}x OPEN` : 'OPEN';
      } else if (door.cancelled) {
        badge.textContent = `${door.flipCount}x SHUT`;
      } else {
        badge.textContent = 'SHUT';
      }
    }
  }

  for (const route of view.routes) {
    const strip = root.querySelector(`#bs-route-${route.id}`);
    if (!strip) continue;
    strip.dataset.clean = String(route.isCleanMatch);
    strip.dataset.hasStray = String(route.strayDoors.length > 0);
    strip.dataset.winning = String(view.matchedRouteId === route.id);

    for (const pill of strip.querySelectorAll('.bs-route-door-pill')) {
      const dNum = Number(pill.dataset.doorNumber);
      pill.dataset.open = String(openSet.has(dNum));
    }

    const verdict = strip.querySelector('.bs-route-verdict');
    if (verdict) {
      if (route.isCleanMatch) {
        verdict.textContent = '★ CLEAN ROUTE';
      } else if (route.missingDoors.length === 0 && route.strayDoors.length > 0) {
        verdict.textContent = `Stray open: #${route.strayDoors.join(', #')}`;
      } else if (route.strayDoors.length > 0) {
        verdict.textContent = `Need #${route.missingDoors.join(', #')} · Stray #${route.strayDoors.join(', #')}`;
      } else {
        verdict.textContent = `Need #${route.missingDoors.join(', #')}`;
      }
    }
  }
}

function applyActiveHint(root, ctx) {
  const inlineHint = root.querySelector('#bs-inline-hint');
  const activeHint = !ctx?.complete ? ctx?.activeHint : null;

  if (inlineHint) {
    if (activeHint?.text) {
      inlineHint.textContent = activeHint.text;
      inlineHint.hidden = false;
    } else {
      inlineHint.textContent = '';
      inlineHint.hidden = true;
    }
  }

  const targetIds = new Set(
    Array.isArray(activeHint?.target?.targetIds) ? activeHint.target.targetIds : [],
  );

  for (const el of root.querySelectorAll('.bs-door-card, .bs-route-strip')) {
    const isTarget = targetIds.has(el.id);
    el.dataset.hintTarget = String(isTarget);
    const badge = el.querySelector('.bs-hint-badge');
    if (badge) {
      badge.hidden = !isTarget;
      if (isTarget && activeHint?.target?.badge) {
        badge.textContent = activeHint.target.badge;
      }
    }
  }
}

function wireEvents(container, root, ui, initialCtx) {
  container.__bsCtx = initialCtx;

  root.addEventListener('click', (event) => {
    const curUi = getUiState(container);
    const ctx = getLatestCtx(container, initialCtx);
    if (curUi.isAnimating || ctx.complete) return;

    const swBtn = event.target.closest('.bs-switch-btn');
    if (swBtn && swBtn.dataset.switchIndex !== undefined && !swBtn.disabled) {
      const idx = Number(swBtn.dataset.switchIndex);
      if (Number.isInteger(idx)) {
        const nowMs = Date.now();
        if (curUi.lastSwitchIndex === idx && nowMs - curUi.lastSwitchAt < 220) return;
        curUi.lastSwitchIndex = idx;
        curUi.lastSwitchAt = nowMs;
        ctx.dispatch({ type: 'TOGGLE_SWITCH', index: idx });
      }
    }
  });

  if (ui.keyHandler && typeof document !== 'undefined') {
    document.removeEventListener('keydown', ui.keyHandler);
    ui.keyHandler = null;
  }

  if (typeof document !== 'undefined') {
    const onKeyDown = (event) => {
      if (!root.isConnected) {
        document.removeEventListener('keydown', onKeyDown);
        if (ui.keyHandler === onKeyDown) ui.keyHandler = null;
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const openerModal = document.getElementById('daily-opener-modal');
      if (openerModal && !openerModal.hidden) return;
      if (event.target?.closest?.('#daily-opener-modal, input, textarea, select, [contenteditable="true"]')) {
        return;
      }
      if (!/^[1-8]$/.test(event.key)) return;

      const idx = Number(event.key) - 1;
      const curUi = getUiState(container);
      const ctx = getLatestCtx(container, initialCtx);
      if (curUi.isAnimating || ctx.complete) return;

      const targetBtn = root.querySelector(`#bs-switch-${idx}`);
      if (!targetBtn || targetBtn.disabled) return;

      event.preventDefault();
      const nowMs = Date.now();
      if (curUi.lastSwitchIndex === idx && nowMs - curUi.lastSwitchAt < 220) return;
      curUi.lastSwitchIndex = idx;
      curUi.lastSwitchAt = nowMs;
      ctx.dispatch({ type: 'TOGGLE_SWITCH', index: idx });
    };

    ui.keyHandler = onKeyDown;
    document.addEventListener('keydown', onKeyDown);
  }
}

function buildSkeleton(container, view, ctx) {
  container.innerHTML = '';
  const ui = getUiState(container);
  if (ui.pulseTimer) {
    clearTimeout(ui.pulseTimer);
    ui.pulseTimer = null;
  }
  ui.isAnimating = false;
  ui.pulsingSwitchIndex = null;
  ui.lastSwitchIndex = null;
  ui.lastSwitchAt = 0;
  ui.lastPackId = view.packId;
  ui.lastSignature = `${view.switches.length}x${view.doorCount}x${view.routes.length}`;

  const root = document.createElement('div');
  root.className = 'bs-root';
  root.dataset.bsRevealing = 'false';
  root.dataset.solved = String(Boolean(view.solved));

  const liveRegion = document.createElement('div');
  liveRegion.id = 'bs-aria-live';
  liveRegion.className = 'bs-sr-only';
  liveRegion.setAttribute('aria-live', 'polite');
  liveRegion.setAttribute('aria-atomic', 'true');

  const topBar = document.createElement('div');
  topBar.className = 'bs-top-bar';

  const brandCluster = document.createElement('div');
  brandCluster.className = 'bs-brand-cluster';

  const emblem = createEmblemSpan(iconSvg, 'bs-header-emblem');
  const meters = document.createElement('div');
  meters.className = 'bs-meters';

  const flipsSummary = document.createElement('span');
  flipsSummary.id = 'bs-flips-summary';
  flipsSummary.className = 'bs-meter-flips';

  const doorsSummary = document.createElement('span');
  doorsSummary.id = 'bs-doors-summary';
  doorsSummary.className = 'bs-meter-doors';

  meters.append(flipsSummary, doorsSummary);
  brandCluster.append(emblem, meters);

  const statusLine = document.createElement('p');
  statusLine.id = 'bs-status-line';
  statusLine.className = 'bs-status-line';
  statusLine.setAttribute('role', 'status');
  statusLine.setAttribute('aria-live', 'polite');

  topBar.append(brandCluster, statusLine);

  const revealBanner = document.createElement('div');
  revealBanner.id = 'bs-reveal-banner';
  revealBanner.className = 'bs-reveal-banner';
  revealBanner.setAttribute('role', 'status');
  revealBanner.dataset.visible = 'false';
  revealBanner.hidden = true;
  revealBanner.textContent = 'STAGE PASS LIT ★ — Clean backstage route open!';

  const inlineHint = document.createElement('p');
  inlineHint.id = 'bs-inline-hint';
  inlineHint.className = 'bs-inline-hint';
  inlineHint.setAttribute('role', 'status');
  inlineHint.setAttribute('aria-live', 'polite');
  inlineHint.hidden = true;

  const consoleFrame = document.createElement('div');
  consoleFrame.className = 'bs-console';
  consoleFrame.append(buildSwitchBank(view), buildWiringSvg(view), buildDoorsRow(view));

  const routesPanel = buildRoutesPanel(view);

  root.append(liveRegion, topBar, revealBanner, inlineHint, consoleFrame, routesPanel);
  container.append(root);

  wireEvents(container, root, ui, ctx);
}

async function runSpotlightReveal(root, view, ui, ctx, reducedMotion) {
  ui.isAnimating = true;
  root.dataset.bsRevealing = 'true';
  syncConsoleState(root, view, ui, ctx, { revealing: true });
  const matched = view.routes.find((r) => r.id === view.matchedRouteId);
  announceLive(
    root,
    ui,
    `Clean backstage route open! ${matched ? matched.label : 'Route'} lit in ${view.flips} flips.`,
  );

  const routeDoors = matched?.doors?.length ? matched.doors : view.openDoorNumbers;
  const routeStrip = matched ? root.querySelector(`#bs-route-${matched.id}`) : null;

  if (reducedMotion) {
    for (const dNum of routeDoors) {
      const card = root.querySelector(`#bs-door-${dNum}`);
      if (card) card.dataset.spotlight = 'true';
    }
    if (routeStrip) routeStrip.dataset.spotlight = 'true';
    await waitMs(240);
  } else {
    const sweepBudget = 380;
    const stepMs = routeDoors.length > 0 ? Math.max(55, Math.floor(sweepBudget / routeDoors.length)) : 120;
    for (const dNum of routeDoors) {
      if (!root.isConnected) {
        ui.isAnimating = false;
        return;
      }
      const card = root.querySelector(`#bs-door-${dNum}`);
      if (card) card.dataset.spotlight = 'true';
      await waitMs(stepMs);
    }
    if (!root.isConnected) {
      ui.isAnimating = false;
      return;
    }
    if (routeStrip) routeStrip.dataset.spotlight = 'true';
    await waitMs(240);
  }

  if (!root.isConnected) {
    ui.isAnimating = false;
    return;
  }

  for (const el of root.querySelectorAll('[data-spotlight="true"]')) {
    delete el.dataset.spotlight;
  }
  ui.isAnimating = false;
  ui.pulsingSwitchIndex = null;
  ui.lastSwitchIndex = null;
  ui.lastSwitchAt = 0;
  root.dataset.bsRevealing = 'false';
  root.dataset.solved = 'true';
  syncConsoleState(root, view, ui, ctx, { revealing: false });
}

export async function renderPlayfield(container, view, ctx) {
  buildSkeleton(container, view, ctx);
  const ui = getUiState(container);
  const root = container.querySelector('.bs-root');
  syncConsoleState(root, view, ui, ctx);
  applyActiveHint(root, ctx);
}

export async function updatePlayfield(container, view, ctx) {
  container.__bsCtx = ctx;
  const ui = getUiState(container);
  let root = container.querySelector('.bs-root');
  const sig = `${view.switches.length}x${view.doorCount}x${view.routes.length}`;

  if (!root || ui.lastPackId !== view.packId || ui.lastSignature !== sig) {
    buildSkeleton(container, view, ctx);
    root = container.querySelector('.bs-root');
  }

  const effects = Array.isArray(ctx?.effects) ? ctx.effects : [];
  const reducedMotion = Boolean(ctx?.reducedMotion);
  if (effects.includes('undo') || effects.includes('reset')) {
    ui.lastSwitchIndex = null;
    ui.lastSwitchAt = 0;
  }

  let toggledIdx = null;
  if (effects.includes('toggle') && Array.isArray(ctx?.prevView?.switchStates)) {
    for (let i = 0; i < view.switchStates.length; i += 1) {
      if (view.switchStates[i] !== ctx.prevView.switchStates[i]) {
        toggledIdx = i;
        break;
      }
    }
  }

  if (ui.pulseTimer) {
    clearTimeout(ui.pulseTimer);
    ui.pulseTimer = null;
  }
  ui.pulsingSwitchIndex = toggledIdx;

  applyActiveHint(root, ctx);

  if (effects.includes('solved') && view.solved) {
    await runSpotlightReveal(root, view, ui, ctx, reducedMotion);
    return;
  }

  root.dataset.bsRevealing = 'false';
  root.dataset.solved = String(Boolean(view.solved));
  syncConsoleState(root, view, ui, ctx);

  if (toggledIdx !== null) {
    const sw = view.switches[toggledIdx];
    announceLive(
      root,
      ui,
      `${sw.label} flipped ${sw.active ? 'ON' : 'OFF'}. ${view.statusMessage}`,
    );
    ui.pulseTimer = setTimeout(() => {
      ui.pulsingSwitchIndex = null;
      ui.pulseTimer = null;
      const wg = root.querySelector(`.bs-wire-group[data-switch-index="${toggledIdx}"]`);
      if (wg) wg.setAttribute('data-pulsing', 'false');
    }, reducedMotion ? 160 : 260);
  }
}
