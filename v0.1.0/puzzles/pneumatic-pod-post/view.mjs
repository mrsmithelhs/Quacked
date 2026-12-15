import { iconSvg } from './icon.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';
const UI_STATE_BY_CONTAINER = new WeakMap();
let podDotCounter = 0;

function getUiState(container) {
  let ui = UI_STATE_BY_CONTAINER.get(container);
  if (!ui) {
    ui = { lastPackId: null, lastDims: '', animating: false, localWarning: '' };
    UI_STATE_BY_CONTAINER.set(container, ui);
  }
  return ui;
}

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function gateLabel(g) {
  return `Gate ${g + 1}`;
}

function binHeightForTarget(targetCount, slotH, slotGap) {
  const slots = Math.max(1, targetCount);
  return slots * slotH + (slots - 1) * slotGap + 12 + 26;
}

/** Compact lateral branching layout in a 1000 x H virtual space shared by DOM + SVG overlay. */
export function computeLayout(view) {
  const gates = view.gates;
  const n = gates.length;
  const depth = new Array(n).fill(0);
  const parents = Array.from({ length: n }, () => []);
  for (let g = 0; g < n; g += 1) {
    for (const [side, d] of [['L', gates[g].left], ['R', gates[g].right]]) {
      if (d.gate !== undefined) {
        depth[d.gate] = Math.max(depth[d.gate], depth[g] + 1);
        parents[d.gate].push({ from: g, side });
      }
    }
  }
  const maxDepth = Math.max(...depth);
  const layers = new Map();
  for (let g = 0; g < n; g += 1) {
    if (!layers.has(depth[g])) layers.set(depth[g], []);
    layers.get(depth[g]).push(g);
  }

  const gateY = (d) => 50 + d * 52;
  const lastGateBottom = gateY(maxDepth) + 27;
  const targetBins = Array.isArray(view.targetBins)
    ? view.targetBins
    : new Array(view.binCount).fill(1);
  const maxTarget = Math.max(1, ...targetBins);
  const slotH = maxTarget > 3 ? 9 : 11;
  const slotGap = 3;
  const maxBinH = binHeightForTarget(maxTarget, slotH, slotGap);
  const binFloorY = lastGateBottom + 24 + maxBinH;
  const H = binFloorY + 6;

  const binPos = [];
  for (let b = 0; b < view.binCount; b += 1) {
    const bh = binHeightForTarget(targetBins[b] ?? 1, slotH, slotGap);
    binPos.push({
      x: (1000 * (b + 0.5)) / view.binCount,
      y: binFloorY - bh,
      bottomY: binFloorY,
      height: bh,
      slots: targetBins[b] ?? 0,
      slotH,
      slotGap,
    });
  }

  // Bottom-up destination barycenter so gates sit over their outgoing branches.
  const idealX = new Array(n).fill(500);
  for (let g = n - 1; g >= 0; g -= 1) {
    const lx = gates[g].left.gate !== undefined ? idealX[gates[g].left.gate] : binPos[gates[g].left.bin].x;
    const rx = gates[g].right.gate !== undefined ? idealX[gates[g].right.gate] : binPos[gates[g].right.bin].x;
    idealX[g] = (lx + rx) / 2;
  }

  const gatePos = new Map();
  const clampX = (x) => Math.max(150, Math.min(850, x));
  const sortedDepths = [...layers.keys()].sort((a, b) => a - b);
  for (const d of sortedDepths) {
    const list = layers.get(d).slice().sort((a, b) => (idealX[a] - idealX[b]) || (a - b));
    if (list.length === 1) {
      const g = list[0];
      let x = idealX[g];
      if (d > 0 && parents[g].length === 1) {
        const pPos = gatePos.get(parents[g][0].from);
        if (pPos && Math.abs(x - pPos.x) < 42) {
          x = pPos.x + (parents[g][0].side === 'L' ? -95 : 95);
        }
      }
      gatePos.set(g, { x: clampX(x), y: gateY(d) });
    } else {
      const minSep = 230;
      const avg = list.reduce((sum, g) => sum + idealX[g], 0) / list.length;
      const totalSpan = (list.length - 1) * minSep;
      let leftStart = avg - totalSpan / 2;
      if (leftStart < 150) leftStart = 150;
      if (leftStart + totalSpan > 850) leftStart = 850 - totalSpan;
      list.forEach((g, idx) => {
        const blended = idealX[g] * 0.35 + (leftStart + idx * minSep) * 0.65;
        gatePos.set(g, { x: clampX(blended), y: gateY(d) });
      });
      // Enforce minimum separation after blending.
      for (let i = 1; i < list.length; i += 1) {
        const prev = gatePos.get(list[i - 1]);
        const cur = gatePos.get(list[i]);
        if (cur.x - prev.x < minSep) {
          cur.x = clampX(prev.x + minSep);
        }
      }
    }
  }

  const entryX = gatePos.get(0)?.x ?? 500;
  return { gatePos, binPos, H, maxDepth, slotH, slotGap, entry: { x: entryX, y: 11 } };
}

function edgePath(x1, y1, x2, y2) {
  const my = (y1 + y2) / 2;
  return `M${x1} ${y1} C${x1} ${my} ${x2} ${my} ${x2} ${y2}`;
}

/** Replays the setup + delivered-pod trace into per-pod arrow snapshots. */
export function replayArrowStates(setupDirs, trace) {
  const toBit = (d) => (d === 'R' ? 1 : 0);
  const toDir = (b) => (b === 1 ? 'R' : 'L');
  const cur = setupDirs.map(toBit);
  const states = [];
  for (const pod of trace) {
    for (const step of pod.steps) {
      cur[step.gate] = 1 - toBit(step.dir);
    }
    states.push(cur.map(toDir));
  }
  return states;
}

function buildGateMechSvg() {
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '0 0 68 42',
    class: 'ppp-gate-mech-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  // Y-junction tracks inside the gate frame.
  svg.append(
    svgEl('path', {
      d: 'M34 0 V11',
      class: 'ppp-mech-throat',
      fill: 'none',
    }),
    svgEl('path', {
      d: 'M34 11 Q26 24 14 40',
      class: 'ppp-mech-track ppp-mech-track-l',
      fill: 'none',
    }),
    svgEl('path', {
      d: 'M34 11 Q42 24 54 40',
      class: 'ppp-mech-track ppp-mech-track-r',
      fill: 'none',
    }),
    svgEl('circle', { cx: 17, cy: 31, r: 2.3, class: 'ppp-mech-stop' }),
    svgEl('circle', { cx: 51, cy: 31, r: 2.3, class: 'ppp-mech-stop' }),
  );
  // Swinging diverter bar around the top-center brass hinge at (34, 10).
  const arm = svgEl('g', { class: 'ppp-diverter-arm' });
  arm.append(
    svgEl('polygon', {
      points: '30.5,10 37.5,10 36.2,34 31.8,34',
      class: 'ppp-diverter-blade',
    }),
    svgEl('line', {
      x1: 34,
      y1: 12,
      x2: 34,
      y2: 31,
      class: 'ppp-diverter-spine',
    }),
    svgEl('circle', { cx: 34, cy: 33, r: 2.6, class: 'ppp-diverter-tip' }),
  );
  svg.append(arm);
  // Top-center brass pivot hinge pin rendered above the blade root.
  svg.append(
    svgEl('circle', { cx: 34, cy: 10, r: 5.2, class: 'ppp-hinge-outer' }),
    svgEl('circle', { cx: 34, cy: 10, r: 2.1, class: 'ppp-hinge-pin' }),
  );
  return svg;
}

function buildSkeleton(container, view) {
  container.innerHTML = '';
  const layout = computeLayout(view);

  const root = document.createElement('div');
  root.className = 'ppp-root';
  root.dataset.solved = String(Boolean(view.solved));

  const live = document.createElement('div');
  live.id = 'ppp-aria-live';
  live.className = 'ppp-sr-only';
  live.setAttribute('aria-live', 'polite');
  live.setAttribute('aria-atomic', 'true');

  const topBar = document.createElement('div');
  topBar.className = 'ppp-top-bar';

  const meters = document.createElement('div');
  meters.className = 'ppp-meters';
  const podsMeter = document.createElement('span');
  podsMeter.id = 'ppp-pods-meter';
  podsMeter.className = 'ppp-meter';
  const launchMeter = document.createElement('span');
  launchMeter.id = 'ppp-launch-meter';
  launchMeter.className = 'ppp-meter';
  meters.append(podsMeter, launchMeter);

  const status = document.createElement('p');
  status.id = 'ppp-status';
  status.className = 'ppp-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  topBar.append(meters, status);

  const hint = document.createElement('p');
  hint.id = 'ppp-inline-hint';
  hint.className = 'ppp-inline-hint';
  hint.setAttribute('role', 'status');
  hint.setAttribute('aria-live', 'polite');
  hint.hidden = true;

  const stage = document.createElement('div');
  stage.className = 'ppp-stage';

  const map = document.createElement('div');
  map.className = 'ppp-map';
  map.style.height = `${layout.H}px`;

  const edges = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: `0 0 1000 ${layout.H}`,
    class: 'ppp-edges',
    preserveAspectRatio: 'none',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  map.append(edges);

  // Entry funnel.
  const entry = document.createElement('div');
  entry.className = 'ppp-entry';
  entry.style.left = `${layout.entry.x / 10}%`;
  entry.style.top = `${(layout.entry.y / layout.H) * 100}%`;
  entry.setAttribute('aria-hidden', 'true');
  entry.innerHTML = '<span class="ppp-entry-dot"></span><span class="ppp-entry-label">pods in</span>';
  map.append(entry);

  // Flipper units (top-hinged Y-junction diverter) + L/R exit stubs.
  for (let g = 0; g < view.gateCount; g += 1) {
    const pos = layout.gatePos.get(g);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = `ppp-flipper-${g}`;
    btn.className = 'ppp-flipper';
    btn.dataset.action = 'toggle-flipper';
    btn.dataset.flipper = String(g);
    btn.dataset.focusKey = `ppp-flipper-${g}`;
    btn.style.left = `${pos.x / 10}%`;
    btn.style.top = `${(pos.y / layout.H) * 100}%`;

    const head = document.createElement('span');
    head.className = 'ppp-flipper-head';
    const name = document.createElement('span');
    name.className = 'ppp-flipper-name';
    name.textContent = gateLabel(g);
    const arrow = document.createElement('span');
    arrow.className = 'ppp-flipper-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    head.append(name, arrow);

    const mech = buildGateMechSvg();
    btn.append(head, mech);
    map.append(btn);

    for (const [side, dx] of [['L', -34], ['R', 34]]) {
      const stub = document.createElement('span');
      stub.className = `ppp-exit-stub ppp-exit-stub-${side.toLowerCase()}`;
      stub.dataset.gate = String(g);
      stub.dataset.side = side;
      stub.setAttribute('aria-hidden', 'true');
      stub.style.left = `${(pos.x + dx) / 10}%`;
      stub.style.top = `${((pos.y + 26) / layout.H) * 100}%`;
      stub.textContent = side;
      map.append(stub);
    }
  }

  // Non-visual routing summary so screen-reader users can inspect the full tube map.
  const netSummary = document.createElement('div');
  netSummary.id = 'ppp-network-summary';
  netSummary.className = 'ppp-sr-only';
  netSummary.setAttribute('aria-label', 'Chute network connections');
  const netList = document.createElement('ul');
  const destLabel = (dest) => (dest.gate !== undefined ? gateLabel(dest.gate) : `Bin ${String.fromCharCode(65 + dest.bin)}`);
  for (let g = 0; g < view.gateCount; g += 1) {
    const li = document.createElement('li');
    li.textContent = `${gateLabel(g)}: Left goes to ${destLabel(view.gates[g].left)}; Right goes to ${destLabel(view.gates[g].right)}.`;
    netList.append(li);
  }
  netSummary.append(netList);
  map.append(netSummary);

  // Proportionally sized slotted bins anchored to the mailroom floor.
  for (let b = 0; b < view.binCount; b += 1) {
    const pos = layout.binPos[b];
    const targetCount = view.targetBins[b] ?? 0;
    const bin = document.createElement('div');
    bin.id = `ppp-bin-${b}`;
    bin.className = 'ppp-bin';
    bin.dataset.target = String(targetCount);
    bin.style.left = `${pos.x / 10}%`;
    bin.style.top = `${(pos.bottomY / layout.H) * 100}%`;

    const overflow = document.createElement('span');
    overflow.className = 'ppp-bin-overflow';
    overflow.hidden = true;

    const slotsWrap = document.createElement('div');
    slotsWrap.className = 'ppp-bin-slots';
    slotsWrap.style.setProperty('--ppp-slot-h', `${layout.slotH}px`);
    slotsWrap.style.setProperty('--ppp-slot-gap', `${layout.slotGap}px`);
    slotsWrap.setAttribute('aria-hidden', 'true');
    const slotCount = Math.max(1, targetCount);
    for (let s = 0; s < slotCount; s += 1) {
      const slot = document.createElement('span');
      slot.className = targetCount === 0 ? 'ppp-bin-slot ppp-bin-slot-zero' : 'ppp-bin-slot';
      slotsWrap.append(slot);
    }

    const footer = document.createElement('div');
    footer.className = 'ppp-bin-footer';
    const name = document.createElement('span');
    name.className = 'ppp-bin-name';
    name.textContent = `Bin ${String.fromCharCode(65 + b)}`;
    const pill = document.createElement('span');
    pill.className = 'ppp-bin-pill';
    footer.append(name, pill);

    bin.append(overflow, slotsWrap, footer);
    map.append(bin);
  }

  const podsLayer = document.createElement('div');
  podsLayer.className = 'ppp-pods-layer';
  podsLayer.setAttribute('aria-hidden', 'true');
  map.append(podsLayer);

  // Side column: photo card, controls, trace.
  const side = document.createElement('div');
  side.className = 'ppp-side';

  const photo = document.createElement('section');
  photo.className = 'ppp-photo';
  photo.setAttribute('aria-label', 'Final flipper photo target');
  const photoTitle = document.createElement('h3');
  photoTitle.className = 'ppp-photo-title';
  photoTitle.textContent = 'Final photo - gates must end like this';
  const photoRow = document.createElement('div');
  photoRow.className = 'ppp-photo-row';
  photo.append(photoTitle, photoRow);

  const controls = document.createElement('div');
  controls.className = 'ppp-controls';
  const runBtn = document.createElement('button');
  runBtn.type = 'button';
  runBtn.id = 'ppp-run-btn';
  runBtn.className = 'ppp-btn ppp-run-btn';
  runBtn.dataset.action = 'run-pods';
  runBtn.dataset.focusKey = 'ppp-run-btn';
  runBtn.textContent = 'Send all pods';
  const stepBtn = document.createElement('button');
  stepBtn.type = 'button';
  stepBtn.id = 'ppp-step-btn';
  stepBtn.className = 'ppp-btn ppp-step-btn';
  stepBtn.dataset.action = 'step-pod';
  stepBtn.dataset.focusKey = 'ppp-step-btn';
  stepBtn.textContent = 'Step one pod';
  controls.append(runBtn, stepBtn);

  const traceWrap = document.createElement('section');
  traceWrap.className = 'ppp-trace-wrap';
  traceWrap.setAttribute('aria-label', 'Pod path trace');
  const traceTitle = document.createElement('h3');
  traceTitle.className = 'ppp-trace-title';
  traceTitle.textContent = 'Pod path';
  const traceList = document.createElement('ol');
  traceList.id = 'ppp-trace';
  traceList.className = 'ppp-trace';
  traceWrap.append(traceTitle, traceList);

  side.append(photo, traceWrap);
  stage.append(map, side);
  root.append(live, topBar, hint, stage, controls);
  container.append(root);

  drawEdges(map, view, layout);
  wireEvents(container);
}

function drawEdges(map, view, layout) {
  const svg = map.querySelector('.ppp-edges');
  if (!svg) return;
  svg.innerHTML = '';
  const g0 = layout.gatePos.get(0);
  if (g0) {
    svg.append(
      svgEl('path', {
        d: edgePath(layout.entry.x, layout.entry.y + 8, g0.x, g0.y - 25),
        class: 'ppp-edge ppp-edge-entry',
        fill: 'none',
        'aria-hidden': 'true',
      }),
    );
  }
  for (let g = 0; g < view.gateCount; g += 1) {
    const pos = layout.gatePos.get(g);
    for (const [side, dest] of [['L', view.gates[g].left], ['R', view.gates[g].right]]) {
      const dx = side === 'L' ? -22 : 22;
      let end;
      if (dest.gate !== undefined) {
        const dp = layout.gatePos.get(dest.gate);
        end = { x: dp.x, y: dp.y - 25 };
      } else {
        const bp = layout.binPos[dest.bin];
        end = { x: bp.x, y: bp.y + 2 };
      }
      const path = svgEl('path', {
        d: edgePath(pos.x + dx, pos.y + 20, end.x, end.y),
        class: `ppp-edge ppp-edge-${side.toLowerCase()} ppp-edge-from-${g}`,
        fill: 'none',
        'aria-hidden': 'true',
      });
      path.dataset.gate = String(g);
      path.dataset.side = side;
      svg.append(path);
    }
  }
}

function sideWord(dir) {
  return dir === 'R' ? 'Right' : 'Left';
}

function destText(dest) {
  return dest.gate !== undefined ? gateLabel(dest.gate) : `Bin ${String.fromCharCode(65 + dest.bin)}`;
}

function setGateDirectionDom(container, g, dir) {
  const btn = container.querySelector(`#ppp-flipper-${g}`);
  if (btn) {
    btn.dataset.dir = dir;
    const arrow = btn.querySelector('.ppp-flipper-arrow');
    if (arrow) arrow.textContent = dir;
  }
  for (const path of container.querySelectorAll(`.ppp-edge[data-gate="${g}"]`)) {
    path.classList.toggle('ppp-edge-active', path.dataset.side === dir);
  }
  for (const stub of container.querySelectorAll(`.ppp-exit-stub[data-gate="${g}"]`)) {
    stub.classList.toggle('ppp-exit-stub-active', stub.dataset.side === dir);
  }
}

function renderBinContents(binEl, count, target, runComplete) {
  if (!binEl) return;
  const pill = binEl.querySelector('.ppp-bin-pill');
  if (pill) pill.textContent = `${count}/${target}`;
  const slots = [...binEl.querySelectorAll('.ppp-bin-slot')];
  const fillCount = Math.min(count, target);
  slots.forEach((slot, idx) => {
    const filled = target > 0 && idx < fillCount;
    slot.classList.toggle('ppp-bin-slot-filled', filled);
  });
  const extra = Math.max(0, count - target);
  const overflow = binEl.querySelector('.ppp-bin-overflow');
  if (overflow) {
    if (extra > 0) {
      overflow.hidden = false;
      overflow.textContent = `+${extra} overflow`;
    } else {
      overflow.hidden = true;
      overflow.textContent = '';
    }
  }
  binEl.classList.toggle('ppp-bin-has-overflow', extra > 0);
  const hit = runComplete && count === target;
  binEl.classList.toggle('ppp-bin-hit', runComplete && hit);
  binEl.classList.toggle('ppp-bin-miss', runComplete && !hit);
}

function appendTraceLine(traceList, pod, index) {
  const empty = traceList.querySelector('.ppp-trace-empty');
  if (empty) empty.remove();
  const li = document.createElement('li');
  li.className = 'ppp-trace-item';
  const hops = pod.steps.map((s) => `${gateLabel(s.gate)} ${s.dir}`).join(' to ');
  li.textContent = `Pod ${index + 1}: ${hops} to Bin ${String.fromCharCode(65 + pod.bin)}`;
  traceList.append(li);
}

function syncFromView(container, view, layout, ctx, traceCount = null) {
  const root = container.querySelector('.ppp-root');
  if (!root) return;
  root.dataset.solved = String(Boolean(view.solved));

  const podsMeter = container.querySelector('#ppp-pods-meter');
  if (podsMeter) podsMeter.textContent = `Pods ${view.podsDelivered}/${view.pods}`;
  const launchMeter = container.querySelector('#ppp-launch-meter');
  if (launchMeter) {
    const par = ctx?.pack?.par ?? 1;
    launchMeter.textContent = `Launches: ${view.launches} · Par: ${par}`;
  }
  const status = container.querySelector('#ppp-status');
  if (status) status.textContent = view.statusMessage;

  for (let g = 0; g < view.gateCount; g += 1) {
    const btn = container.querySelector(`#ppp-flipper-${g}`);
    if (!btn) continue;
    setGateDirectionDom(container, g, view.currentArrows[g]);
    btn.disabled = !view.canToggle;
    const routeDesc = `Left goes to ${destText(view.gates[g].left)}, Right goes to ${destText(view.gates[g].right)}.`;
    btn.setAttribute(
      'aria-label',
      `${gateLabel(g)} flipper, now pointing ${sideWord(view.currentArrows[g])}. ${routeDesc} ${
        view.canToggle ? `Activate to aim ${sideWord(view.currentArrows[g] === 'R' ? 'L' : 'R')}.` : 'Locked while pods move.'
      }`,
    );
  }

  for (let b = 0; b < view.binCount; b += 1) {
    const bin = container.querySelector(`#ppp-bin-${b}`);
    renderBinContents(bin, view.bins[b], view.targetBins[b], view.runComplete);
  }

  // Photo card.
  const photoRow = container.querySelector('.ppp-photo-row');
  if (photoRow) {
    photoRow.innerHTML = '';
    for (let g = 0; g < view.gateCount; g += 1) {
      const targetDir = view.targetArrows[g];
      const chip = document.createElement('span');
      const num = document.createElement('span');
      num.className = 'ppp-photo-num';
      num.textContent = `${g + 1}:`;
      const dirSpan = document.createElement('span');
      dirSpan.className = 'ppp-photo-dir';

      if (targetDir === null) {
        chip.className = 'ppp-photo-chip ppp-photo-masked';
        dirSpan.textContent = '?';
        chip.append(num, dirSpan);
        chip.setAttribute('aria-label', `Gate ${g + 1} not shown in photo`);
      } else {
        const endOk = !view.runComplete || view.currentArrows[g] === targetDir;
        chip.className = `ppp-photo-chip${view.runComplete && endOk ? ' ppp-photo-hit' : ''}${
          view.runComplete && !endOk ? ' ppp-photo-miss' : ''
        }`;
        chip.dataset.dir = targetDir;
        dirSpan.textContent = targetDir;
        const tri = document.createElement('span');
        tri.className = 'ppp-photo-tri';
        tri.setAttribute('aria-hidden', 'true');
        chip.append(num, dirSpan, tri);
        chip.setAttribute('aria-label', `Gate ${g + 1} photo target ${sideWord(targetDir)}`);
      }
      photoRow.append(chip);
    }
  }

  // Controls.
  const runBtn = container.querySelector('#ppp-run-btn');
  if (runBtn) runBtn.disabled = view.runComplete;
  const stepBtn = container.querySelector('#ppp-step-btn');
  if (stepBtn) {
    const stepReady = view.canStep !== undefined ? Boolean(view.canStep) : !view.runComplete;
    stepBtn.disabled = !stepReady || view.runComplete;
    stepBtn.title = view.launches < 1 && !view.runComplete
      ? 'Send all pods once first to unlock single-pod stepping'
      : '';
  }

  // Trace list.
  const traceList = container.querySelector('#ppp-trace');
  if (traceList) {
    traceList.innerHTML = '';
    const shown = traceCount === null ? view.trace : view.trace.slice(0, traceCount);
    if (shown.length === 0) {
      const li = document.createElement('li');
      li.className = 'ppp-trace-empty';
      li.textContent = view.canToggle
        ? 'No pods sent yet - the path of each pod appears here.'
        : 'Pods are moving - paths appear here as each pod lands.';
      traceList.append(li);
    }
    shown.forEach((pod, i) => appendTraceLine(traceList, pod, i));
  }

  applyActiveHint(container, ctx);
}

function applyActiveHint(container, ctx) {
  const hint = container.querySelector('#ppp-inline-hint');
  const activeHint = !ctx?.complete ? ctx?.activeHint : null;
  for (const el of container.querySelectorAll('.ppp-hint-mark')) {
    el.classList.remove('ppp-hint-mark');
  }
  if (!hint) return;
  if (activeHint?.text) {
    hint.textContent = activeHint.text;
    hint.hidden = false;
  } else {
    hint.textContent = '';
    hint.hidden = true;
    return;
  }
  const ids = Array.isArray(activeHint?.target?.targetIds) ? activeHint.target.targetIds : [];
  for (const id of ids) {
    const el = container.querySelector(`#${CSS.escape(id)}`);
    if (el) el.classList.add('ppp-hint-mark');
  }
}

function announce(container, message) {
  const region = container.querySelector('#ppp-aria-live');
  if (region) region.textContent = message;
}

function wireEvents(container) {
  if (container.dataset.pppWired === 'true') return;
  container.dataset.pppWired = 'true';
  container.addEventListener('click', async (event) => {
    const btn = event.target.closest?.('button[data-action]');
    if (!btn || !container.contains(btn) || btn.disabled) return;
    const ctx = container.__pppCtx;
    if (!ctx || typeof ctx.dispatch !== 'function' || container.__pppBusy) return;
    container.__pppBusy = true;
    try {
      if (btn.dataset.action === 'toggle-flipper') {
        await ctx.dispatch({ type: 'TOGGLE_FLIPPER', flipper: Number(btn.dataset.flipper) });
      } else if (btn.dataset.action === 'run-pods') {
        await ctx.dispatch({ type: 'RUN_PODS' });
      } else if (btn.dataset.action === 'step-pod') {
        await ctx.dispatch({ type: 'STEP_POD' });
      }
    } finally {
      container.__pppBusy = false;
    }
  });
}

function mapPointToPixels(map, layout, pt) {
  return {
    x: (pt.x / 1000) * map.clientWidth,
    y: (pt.y / layout.H) * map.clientHeight,
  };
}

function sampleCubicBezier(x1, y1, x2, y2, steps = 16) {
  const my = (y1 + y2) / 2;
  const pts = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const mt = 1 - t;
    const x = mt * mt * mt * x1 + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * x2;
    const y = mt * mt * mt * y1 + 3 * mt * mt * t * my + 3 * mt * t * t * my + t * t * t * y2;
    pts.push({ x, y });
  }
  return pts;
}

function samplePathPoints(map, selector, fallbackStart, fallbackEnd, steps = 16) {
  const pathEl = map.querySelector(selector);
  if (pathEl && typeof pathEl.getTotalLength === 'function' && typeof pathEl.getPointAtLength === 'function') {
    const total = pathEl.getTotalLength();
    if (Number.isFinite(total) && total > 0) {
      const pts = [];
      for (let i = 0; i <= steps; i += 1) {
        const pt = pathEl.getPointAtLength((i / steps) * total);
        pts.push({ x: pt.x, y: pt.y });
      }
      return pts;
    }
  }
  return sampleCubicBezier(fallbackStart.x, fallbackStart.y, fallbackEnd.x, fallbackEnd.y, steps);
}

function buildPodPolyline(map, layout, view, pod, stateAfter) {
  const pts = [];
  const triggers = [];
  const pushPts = (arr) => {
    for (const p of arr) {
      const prev = pts[pts.length - 1];
      if (prev && Math.hypot(p.x - prev.x, p.y - prev.y) < 0.01) continue;
      pts.push(p);
    }
  };

  const g0 = layout.gatePos.get(0);
  if (g0) {
    pushPts(
      samplePathPoints(
        map,
        '.ppp-edge-entry',
        { x: layout.entry.x, y: layout.entry.y + 8 },
        { x: g0.x, y: g0.y - 25 },
        14,
      ),
    );
  }

  for (let s = 0; s < pod.steps.length; s += 1) {
    const step = pod.steps[s];
    const gp = layout.gatePos.get(step.gate);
    const dx = step.dir === 'L' ? -22 : 22;
    // Slide down into the top-hinged diverter, trigger flip right as pod strikes pivot, exit chosen side.
    pushPts([{ x: gp.x, y: gp.y - 25 }, { x: gp.x, y: gp.y - 8 }]);
    const pivotIdx = pts.length - 1;
    triggers.push({
      pointIdx: pivotIdx,
      gate: step.gate,
      nextDir: stateAfter ? stateAfter[step.gate] : (step.dir === 'L' ? 'R' : 'L'),
      fired: false,
    });
    pushPts([{ x: gp.x + dx * 0.5, y: gp.y + 6 }, { x: gp.x + dx, y: gp.y + 20 }]);

    const dest = step.dir === 'L' ? view.gates[step.gate].left : view.gates[step.gate].right;
    const end = dest.gate !== undefined
      ? { x: layout.gatePos.get(dest.gate).x, y: layout.gatePos.get(dest.gate).y - 25 }
      : { x: layout.binPos[dest.bin].x, y: layout.binPos[dest.bin].y + 2 };
    pushPts(
      samplePathPoints(
        map,
        `.ppp-edge[data-gate="${step.gate}"][data-side="${step.dir}"]`,
        { x: gp.x + dx, y: gp.y + 20 },
        end,
        16,
      ),
    );
  }

  // Drop slightly into the bin mouth before landing.
  const bp = layout.binPos[pod.bin];
  pushPts([{ x: bp.x, y: bp.y + 14 }]);

  // Compute cumulative arc length for uniform-speed sampling.
  const cumLen = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i += 1) {
    total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    cumLen.push(total);
  }
  for (const tr of triggers) {
    tr.u = total > 0 ? cumLen[tr.pointIdx] / total : 0;
  }
  return { pts, cumLen, total, triggers };
}

function samplePolylineAt(poly, u) {
  const clamped = Math.max(0, Math.min(1, u));
  const targetLen = clamped * poly.total;
  const { pts, cumLen } = poly;
  let idx = 1;
  while (idx < cumLen.length - 1 && cumLen[idx] < targetLen) {
    idx += 1;
  }
  const prevLen = cumLen[idx - 1];
  const segLen = Math.max(0.0001, cumLen[idx] - prevLen);
  const alpha = Math.max(0, Math.min(1, (targetLen - prevLen) / segLen));
  const p0 = pts[idx - 1];
  const p1 = pts[idx];
  return {
    x: p0.x + (p1.x - p0.x) * alpha,
    y: p0.y + (p1.y - p0.y) * alpha,
    dx: p1.x - p0.x,
    dy: p1.y - p0.y,
  };
}

async function animatePods(container, layout, view, prevView, newPods, arrowStates, perPodMs, staggerMs, reducedMotion) {
  const map = container.querySelector('.ppp-map');
  const layer = container.querySelector('.ppp-pods-layer');
  const traceList = container.querySelector('#ppp-trace');
  const podsMeter = container.querySelector('#ppp-pods-meter');
  const statusEl = container.querySelector('#ppp-status');
  if (!map || !layer) return;
  layer.innerHTML = '';

  const liveBins = prevView.bins.slice();
  let deliveredCount = prevView.podsDelivered;
  if (statusEl) {
    statusEl.textContent = newPods.length === 1
      ? `Stepping pod ${deliveredCount + 1} of ${view.pods}...`
      : `Sending pods... ${deliveredCount} of ${view.pods} delivered`;
  }

  if (reducedMotion) {
    const root = container.querySelector('.ppp-root');
    if (root) root.classList.add('ppp-settled');
    await waitMs(280);
    if (root) root.classList.remove('ppp-settled');
    return;
  }

  const baseTraceIndex = prevView.trace.length;

  const jobs = newPods.map((pod, idx) => {
    const stateAfter = arrowStates[baseTraceIndex + idx];
    const poly = buildPodPolyline(map, layout, view, pod, stateAfter);
    return {
      idx,
      pod,
      poly,
      startOffset: idx * staggerMs,
      dot: null,
      done: false,
    };
  });

  const totalDuration = (newPods.length - 1) * staggerMs + perPodMs;
  const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();

  await new Promise((resolve) => {
    const raf = typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame
      : (cb) => setTimeout(() => cb(Date.now()), 16);

    const tick = (now) => {
      if (!map.isConnected) {
        layer.innerHTML = '';
        resolve();
        return;
      }
      const elapsed = Math.max(0, now - startTime);
      let allDone = true;

      for (const job of jobs) {
        if (job.done) continue;
        const localElapsed = elapsed - job.startOffset;
        if (localElapsed < 0) {
          allDone = false;
          continue;
        }
        const u = Math.min(1, localElapsed / perPodMs);
        if (!job.dot) {
          const dot = document.createElement('span');
          dot.className = 'ppp-pod-dot';
          dot.id = `ppp-pod-dot-${++podDotCounter}`;
          layer.append(dot);
          job.dot = dot;
        }

        for (const tr of job.poly.triggers) {
          if (!tr.fired && u >= tr.u) {
            tr.fired = true;
            setGateDirectionDom(container, tr.gate, tr.nextDir);
            const btn = container.querySelector(`#ppp-flipper-${tr.gate}`);
            if (btn) {
              btn.classList.add('ppp-flip-pulse');
              setTimeout(() => btn.classList.remove('ppp-flip-pulse'), 240);
            }
          }
        }

        const sample = samplePolylineAt(job.poly, u);
        const px = mapPointToPixels(map, layout, sample);
        const angle = (Math.atan2(sample.dy, sample.dx) * 180) / Math.PI;
        job.dot.style.left = `${px.x}px`;
        job.dot.style.top = `${px.y}px`;
        job.dot.style.transform = `translate(-50%, -50%) rotate(${angle.toFixed(1)}deg)`;

        if (u >= 1) {
          job.done = true;
          job.dot.remove();
          job.dot = null;
          liveBins[job.pod.bin] += 1;
          deliveredCount += 1;
          const binEl = container.querySelector(`#ppp-bin-${job.pod.bin}`);
          renderBinContents(binEl, liveBins[job.pod.bin], view.targetBins[job.pod.bin], false);
          if (binEl) {
            binEl.classList.add('ppp-bin-bump');
            setTimeout(() => binEl.classList.remove('ppp-bin-bump'), 260);
          }
          if (podsMeter) podsMeter.textContent = `Pods ${deliveredCount}/${view.pods}`;
          if (statusEl) statusEl.textContent = `Sending pods... ${deliveredCount} of ${view.pods} delivered`;
          if (traceList) appendTraceLine(traceList, job.pod, baseTraceIndex + job.idx);
        } else {
          allDone = false;
        }
      }

      if (allDone || elapsed >= totalDuration + 80) {
        for (const job of jobs) {
          if (job.dot) {
            job.dot.remove();
            job.dot = null;
          }
        }
        resolve();
        return;
      }
      raf(tick);
    };

    raf(tick);
  });
}

export async function renderPlayfield(container, view, ctx) {
  const ui = getUiState(container);
  container.__pppCtx = ctx;
  buildSkeleton(container, view, ctx);
  ui.lastPackId = view.packId;
  ui.lastDims = `${view.gateCount}x${view.binCount}`;
  const layout = computeLayout(view);
  syncFromView(container, view, layout, ctx);
}

export async function updatePlayfield(container, view, ctx) {
  container.__pppCtx = ctx;
  const ui = getUiState(container);
  let root = container.querySelector('.ppp-root');
  const dimsKey = `${view.gateCount}x${view.binCount}`;
  const prevView = ctx?.prevView ?? null;

  if (!root || ui.lastPackId !== view.packId || ui.lastDims !== dimsKey) {
    buildSkeleton(container, view, ctx);
    root = container.querySelector('.ppp-root');
    ui.lastPackId = view.packId;
    ui.lastDims = dimsKey;
    const layout = computeLayout(view);
    syncFromView(container, view, layout, ctx);
    return;
  }

  const effects = Array.isArray(ctx?.effects) ? ctx.effects : [];
  const reducedMotion = Boolean(ctx?.reducedMotion);
  const layout = computeLayout(view);

  const wantsAnimation =
    (effects.includes('run-pods') || effects.includes('step-pod')) &&
    prevView &&
    prevView.packId === view.packId &&
    Array.isArray(prevView.trace) &&
    prevView.trace.length < view.trace.length;

  if (wantsAnimation && !ui.animating) {
    ui.animating = true;
    try {
      // Show the pre-action board, then sweep the new pods along the tube curves.
      syncFromView(container, prevView, layout, ctx, prevView.trace.length);
      const newPods = view.trace.slice(prevView.trace.length);
      const arrowStates = replayArrowStates(view.setup, view.trace);
      const isBatch = effects.includes('run-pods') && newPods.length > 1;
      const perPodMs = isBatch ? 460 : 540;
      const staggerMs = isBatch
        ? Math.min(180, Math.max(110, Math.floor(950 / newPods.length)))
        : 0;
      await animatePods(
        container,
        layout,
        view,
        prevView,
        newPods,
        arrowStates,
        perPodMs,
        staggerMs,
        reducedMotion,
      );
    } finally {
      ui.animating = false;
    }
  }

  syncFromView(container, view, layout, ctx);
  if (effects.includes('run-complete')) {
    announce(container, view.statusMessage);
  }
  applyActiveHint(container, ctx);
}
