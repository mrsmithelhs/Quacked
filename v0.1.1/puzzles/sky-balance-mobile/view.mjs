import { setDailyStatus } from '../../core/view-kit.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';
const UI_STATE = new WeakMap();

const SHAPE_STYLE = Object.freeze({
  circle: Object.freeze({ fill: '#f59e0b', stroke: '#78350f', text: '#1f1300', hi: '#fef3c7' }),
  diamond: Object.freeze({ fill: '#e12d58', stroke: '#881337', text: '#ffffff', hi: '#ffe4e6' }),
  triangle: Object.freeze({ fill: '#1e3a6d', stroke: '#0f172a', text: '#ffffff', hi: '#bfdbfe' }),
  hexagon: Object.freeze({ fill: '#0d9488', stroke: '#115e59', text: '#ffffff', hi: '#ccfbf1' }),
  pentagon: Object.freeze({ fill: '#f1f5f9', stroke: '#334155', text: '#0f172a', hi: '#ffffff' }),
});

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function getUiState(container) {
  let state = UI_STATE.get(container);
  if (!state) {
    state = {
      lastPackId: null,
      selectedTokenId: null,
      selectedHookId: null,
      ctx: null,
      view: null,
      keyHandler: null,
      liveToggle: false,
      lastChecks: 0,
      checkPulseTimer: null,
    };
    UI_STATE.set(container, state);
  }
  return state;
}

function appendOrnamentShape(parent, shape, weight, { radius = 19, className = '' } = {}) {
  const st = SHAPE_STYLE[shape] ?? SHAPE_STYLE.circle;
  const g = svgEl('g', { class: className });
  const r = radius;

  if (shape === 'diamond') {
    g.append(
      svgEl('polygon', {
        points: `0,${-r * 1.1} ${r * 1.06},0 0,${r * 1.1} ${-r * 1.06},0`,
        fill: st.fill,
        stroke: st.stroke,
        'stroke-width': '2.4',
        'stroke-linejoin': 'round',
      }),
      svgEl('polygon', {
        points: `0,${-r * 0.72} ${r * 0.42},${-r * 0.22} 0,${-r * 0.05} ${-r * 0.42},${-r * 0.22}`,
        fill: st.hi,
        opacity: '0.35',
      }),
    );
  } else if (shape === 'triangle') {
    g.append(
      svgEl('polygon', {
        points: `0,${-r * 1.08} ${r * 1.12},${r * 0.9} ${-r * 1.12},${r * 0.9}`,
        fill: st.fill,
        stroke: st.stroke,
        'stroke-width': '2.4',
        'stroke-linejoin': 'round',
      }),
      svgEl('polygon', {
        points: `0,${-r * 0.65} ${r * 0.45},${r * 0.1} ${-r * 0.45},${r * 0.1}`,
        fill: st.hi,
        opacity: '0.28',
      }),
    );
  } else if (shape === 'hexagon') {
    const pts = [];
    for (let i = 0; i < 6; i += 1) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      pts.push(`${(Math.cos(a) * r * 1.06).toFixed(1)},${(Math.sin(a) * r * 1.06).toFixed(1)}`);
    }
    g.append(
      svgEl('polygon', {
        points: pts.join(' '),
        fill: st.fill,
        stroke: st.stroke,
        'stroke-width': '2.4',
        'stroke-linejoin': 'round',
      }),
      svgEl('circle', { cx: -r * 0.26, cy: -r * 0.34, r: r * 0.22, fill: st.hi, opacity: '0.34' }),
    );
  } else if (shape === 'pentagon') {
    const pts = [];
    for (let i = 0; i < 5; i += 1) {
      const a = ((Math.PI * 2) / 5) * i - Math.PI / 2;
      pts.push(`${(Math.cos(a) * r * 1.08).toFixed(1)},${(Math.sin(a) * r * 1.08).toFixed(1)}`);
    }
    g.append(
      svgEl('polygon', {
        points: pts.join(' '),
        fill: st.fill,
        stroke: st.stroke,
        'stroke-width': '2.4',
        'stroke-linejoin': 'round',
      }),
      svgEl('circle', { cx: -r * 0.2, cy: -r * 0.36, r: r * 0.2, fill: st.hi, opacity: '0.5' }),
    );
  } else {
    g.append(
      svgEl('circle', {
        r: String(r),
        fill: st.fill,
        stroke: st.stroke,
        'stroke-width': '2.4',
      }),
      svgEl('ellipse', {
        cx: String(-r * 0.28),
        cy: String(-r * 0.34),
        rx: String(r * 0.36),
        ry: String(r * 0.2),
        transform: 'rotate(-26)',
        fill: st.hi,
        opacity: '0.45',
      }),
    );
  }

  const label = svgEl('text', {
    x: '0',
    y: shape === 'triangle' ? String(r * 0.44) : '5',
    'text-anchor': 'middle',
    fill: st.text,
    'font-size': r >= 18 ? '14' : '12',
    'font-weight': '850',
    'font-family': 'system-ui, -apple-system, sans-serif',
    'pointer-events': 'none',
  });
  label.textContent = String(weight);
  g.append(label);
  parent.append(g);
  return g;
}

function createTrayTokenSvg(token) {
  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: '-24 -24 48 48',
    class: 'sbm-tray-svg',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  appendOrnamentShape(svg, token.shape, token.weight, { radius: 17 });
  return svg;
}

/**
 * Computes collision-free proportional geometry for any 2-tier or 3-tier mobile tree.
 */
function computeMobileLayout(beams) {
  const byId = new Map(beams.map((b) => [b.id, b]));
  const maxDepth = Math.max(0, ...beams.map((b) => b.depth ?? 0));

  // Measure horizontal extents left & right of each beam fulcrum
  const unitByBeam = new Map();
  const extentByBeam = new Map();

  function measure(beamId) {
    const b = byId.get(beamId);
    const depth = b.depth ?? 0;
    const baseUnit = depth === 0 ? 48 : depth === 1 ? 36 : 27;

    // First measure children
    const childExtents = new Map();
    for (const sl of b.slots) {
      if (sl.beamId) {
        childExtents.set(sl.beamId, measure(sl.beamId));
      }
    }

    // Ensure adjacent slots on this beam never collide horizontally
    const sorted = [...b.slots].sort((a, c) => a.arm - c.arm);
    let unit = baseUnit;
    for (let i = 0; i < sorted.length - 1; i += 1) {
      const s1 = sorted[i];
      const s2 = sorted[i + 1];
      const r1 = s1.beamId ? childExtents.get(s1.beamId).right : 26;
      const l2 = s2.beamId ? childExtents.get(s2.beamId).left : 26;
      const gapArms = s2.arm - s1.arm;
      const needed = (r1 + l2 + 16) / gapArms;
      if (needed > unit) unit = needed;
    }

    unitByBeam.set(beamId, unit);

    let left = 0;
    let right = 0;
    for (const sl of b.slots) {
      const sx = sl.arm * unit;
      const padL = sl.beamId ? childExtents.get(sl.beamId).left : 28;
      const padR = sl.beamId ? childExtents.get(sl.beamId).right : 28;
      left = Math.max(left, -sx + padL);
      right = Math.max(right, sx + padR);
    }
    const ext = { left, right, unit };
    extentByBeam.set(beamId, ext);
    return ext;
  }

  const rootExt = measure('root');
  const padX = 32;
  const totalW = Math.max(460, Math.ceil(rootExt.left + rootExt.right + padX * 2));
  const rootX = Math.round(padX + rootExt.left + (totalW - (rootExt.left + rootExt.right + padX * 2)) / 2);
  const tierDrop = maxDepth >= 2 ? 96 : 112;
  const hookWire = maxDepth >= 2 ? 46 : 54;
  const rootY = 60;
  const totalH = rootY + maxDepth * tierDrop + hookWire + 88;

  return {
    width: totalW,
    height: totalH,
    rootX,
    rootY,
    tierDrop,
    hookWire,
    unitByBeam,
  };
}

function announceLive(root, ui, message) {
  const region = root.querySelector('#sbm-aria-live');
  if (!region) return;
  ui.liveToggle = !ui.liveToggle;
  region.textContent = ui.liveToggle ? `${message}\u00a0` : message;
}

function buildBeamSubtree(beamId, byId, layout, rootEl, ui) {
  const beam = byId.get(beamId);
  const unit = layout.unitByBeam.get(beamId);
  const arms = beam.slots.map((s) => s.arm);
  const minX = Math.min(...arms) * unit - 10;
  const maxX = Math.max(...arms) * unit + 10;

  const beamGroup = svgEl('g', {
    id: `sbm-beam-${beam.id}`,
    class: 'sbm-beam-group',
    'data-beam-id': beam.id,
  });

  // Rotating crossbar + tick marks + plumb children
  const pivotGroup = svgEl('g', {
    class: 'sbm-beam-pivot',
    'data-beam-id': beam.id,
  });

  // Crossbar drop-shadow + metallic slate rod + top specular rim
  pivotGroup.append(
    svgEl('line', {
      x1: String(minX),
      y1: '2',
      x2: String(maxX),
      y2: '2',
      stroke: 'rgba(15, 23, 42, 0.25)',
      'stroke-width': '7.5',
      'stroke-linecap': 'round',
    }),
    svgEl('line', {
      class: 'sbm-crossbar',
      x1: String(minX),
      y1: '0',
      x2: String(maxX),
      y2: '0',
      stroke: '#1e334d',
      'stroke-width': '6.5',
      'stroke-linecap': 'round',
    }),
    svgEl('line', {
      x1: String(minX + 3),
      y1: '-1.8',
      x2: String(maxX - 3),
      y2: '-1.8',
      stroke: '#94c5e8',
      'stroke-opacity': '0.6',
      'stroke-width': '1.6',
      'stroke-linecap': 'round',
    }),
  );

  // Brass leverage ticks at every integer step from minArm to maxArm
  const minArm = Math.min(...arms);
  const maxArm = Math.max(...arms);
  for (let step = minArm; step <= maxArm; step += 1) {
    if (step === 0) continue;
    const tx = step * unit;
    pivotGroup.append(
      svgEl('line', {
        x1: String(tx),
        y1: '-5',
        x2: String(tx),
        y2: '5',
        stroke: '#f59e0b',
        'stroke-width': '1.8',
        'stroke-linecap': 'round',
      }),
    );
  }

  // Slots along the crossbar
  for (const slot of beam.slots) {
    const sx = slot.arm * unit;
    const absArm = Math.abs(slot.arm);

    // Engraved leverage label above the bar (x1, x2, x3, x4)
    const tickLabel = svgEl('text', {
      x: String(sx),
      y: '-10',
      'text-anchor': 'middle',
      class: 'sbm-arm-label',
      'pointer-events': 'none',
    });
    tickLabel.textContent = `×${absArm}`;
    pivotGroup.append(tickLabel);

    // Attachment eyelet ring
    pivotGroup.append(
      svgEl('circle', {
        cx: String(sx),
        cy: '0',
        r: '3.4',
        fill: '#fde68a',
        stroke: '#1e293b',
        'stroke-width': '1.4',
      }),
    );

    // Plumb-hanging container (counter-rotated by JS so child wires/weights hang vertically!)
    const hangAnchor = svgEl('g', {
      class: 'sbm-hang-anchor',
      transform: `translate(${sx} 0)`,
    });
    const plumb = svgEl('g', {
      class: 'sbm-plumb-hang',
      'data-parent-beam': beam.id,
    });

    if (slot.beamId) {
      // Wire down to child beam
      plumb.append(
        svgEl('line', {
          x1: '0',
          y1: '3',
          x2: '0',
          y2: String(layout.tierDrop),
          stroke: '#334155',
          'stroke-width': '2',
        }),
      );
      // Subtree total badge perched neatly on wire
      const sumBadge = svgEl('g', {
        class: 'sbm-subsum-badge',
        'data-sum-beam': slot.beamId,
        transform: `translate(0 ${Math.round(layout.tierDrop * 0.45)})`,
      });
      sumBadge.append(
        svgEl('rect', {
          x: '-18',
          y: '-9',
          width: '36',
          height: '18',
          rx: '9',
          fill: '#0f2238',
          stroke: '#648db3',
          'stroke-width': '1.2',
        }),
      );
      const sumText = svgEl('text', {
        class: 'sbm-subsum-text',
        x: '0',
        y: '3.5',
        'text-anchor': 'middle',
        fill: '#e2f4ff',
        'font-size': '10',
        'font-weight': '800',
        'font-family': 'ui-monospace, monospace',
      });
      sumText.textContent = '0';
      sumBadge.append(sumText);
      plumb.append(sumBadge);

      const childWrap = svgEl('g', { transform: `translate(0 ${layout.tierDrop})` });
      childWrap.append(buildBeamSubtree(slot.beamId, byId, layout, rootEl, ui));
      plumb.append(childWrap);
    } else if (slot.fixedWeight !== undefined) {
      // Fixed brass anchor weight (cannot be moved)
      const wy = layout.hookWire;
      plumb.append(
        svgEl('line', {
          x1: '0',
          y1: '3',
          x2: '0',
          y2: String(wy - 18),
          stroke: '#475569',
          'stroke-width': '2',
        }),
      );
      const anchorG = svgEl('g', {
        class: 'sbm-fixed-anchor',
        transform: `translate(0 ${wy})`,
      });
      anchorG.append(
        svgEl('rect', {
          x: '-19',
          y: '-18',
          width: '38',
          height: '36',
          rx: '8',
          fill: '#334155',
          stroke: '#0f172a',
          'stroke-width': '2.4',
        }),
        svgEl('rect', {
          x: '-14',
          y: '-13',
          width: '28',
          height: '26',
          rx: '5',
          fill: 'none',
          stroke: '#cbd5e1',
          'stroke-width': '1',
          'stroke-dasharray': '3 2',
        }),
      );
      const fixNum = svgEl('text', {
        x: '0',
        y: '4',
        'text-anchor': 'middle',
        fill: '#f8fafc',
        'font-size': '13.5',
        'font-weight': '850',
        'font-family': 'system-ui, sans-serif',
      });
      fixNum.textContent = String(slot.fixedWeight);
      const fixSub = svgEl('text', {
        x: '0',
        y: '29',
        'text-anchor': 'middle',
        fill: '#334155',
        'font-size': '9',
        'font-weight': '800',
        'font-family': 'ui-monospace, monospace',
      });
      fixSub.textContent = 'FIXED';
      anchorG.append(fixNum, fixSub);
      plumb.append(anchorG);
    } else if (slot.hookId) {
      // Interactive Hook Slot (>= 44x44 accessible SVG hit zone)
      const wy = layout.hookWire;
      plumb.append(
        svgEl('line', {
          x1: '0',
          y1: '3',
          x2: '0',
          y2: String(wy - 20),
          stroke: '#334155',
          'stroke-width': '2',
        }),
      );

      const hookG = svgEl('g', {
        id: `sbm-hook-${slot.hookId}`,
        class: 'sbm-hook-slot',
        'data-hook-id': slot.hookId,
        'data-focus-key': `sbm-hook-${slot.hookId}`,
        transform: `translate(0 ${wy})`,
        role: 'button',
        tabindex: '0',
      });

      // Invisible generous hit target (48x48)
      hookG.append(
        svgEl('circle', {
          r: '24',
          fill: 'transparent',
          class: 'sbm-hook-hit',
        }),
      );

      // Empty brass hook cradle (clean centered J-hook + subtle ring + hook ID tag)
      const emptyCradle = svgEl('g', { class: 'sbm-hook-empty' });
      emptyCradle.append(
        svgEl('circle', {
          r: '18',
          fill: 'rgba(255, 255, 255, 0.78)',
          stroke: '#475569',
          'stroke-width': '2.2',
          'stroke-dasharray': '4 3',
        }),
        svgEl('path', {
          d: 'M0 -10 V2 C0 7 6 7 6 2.5',
          fill: 'none',
          stroke: '#1e334d',
          'stroke-width': '2.4',
          'stroke-linecap': 'round',
        }),
        svgEl('circle', { cx: '0', cy: '-10', r: '2.2', fill: '#f59e0b' }),
      );
      const hookTag = svgEl('text', {
        x: '0',
        y: '29',
        'text-anchor': 'middle',
        class: 'sbm-hook-tag',
        'pointer-events': 'none',
      });
      hookTag.textContent = slot.hookId.toUpperCase();
      hookG.append(hookTag);

      // Container for placed weight ornament
      const ornamentSlot = svgEl('g', { class: 'sbm-hook-ornament-slot' });

      // Selection / hint ring
      const ring = svgEl('circle', {
        r: '23',
        fill: 'none',
        class: 'sbm-hook-ring',
      });

      hookG.append(emptyCradle, ornamentSlot, ring);

      const activateHook = () => {
        const liveView = ui.view;
        if (!liveView || liveView.solved) return;
        const hookId = slot.hookId;
        const currentTok = liveView.placed?.[hookId] ?? null;

        // Case 1: a tray token is currently selected -> place it here
        if (ui.selectedTokenId) {
          const tokId = ui.selectedTokenId;
          ui.selectedTokenId = null;
          ui.selectedHookId = null;
          if (currentTok === tokId) {
            syncDom(rootEl.parentElement, liveView, ui.ctx, ui);
            return;
          }
          ui.ctx?.dispatch?.({ type: 'PLACE_WEIGHT', tokenId: tokId, hookId });
          return;
        }

        // Case 2: another hook is already selected
        if (ui.selectedHookId) {
          if (ui.selectedHookId === hookId) {
            // Second click on same occupied hook -> remove back to tray!
            ui.selectedHookId = null;
            if (currentTok) {
              ui.ctx?.dispatch?.({ type: 'REMOVE_WEIGHT', hookId });
            } else {
              syncDom(rootEl.parentElement, liveView, ui.ctx, ui);
            }
            return;
          }
          const prevHook = ui.selectedHookId;
          const prevTok = liveView.placed?.[prevHook] ?? null;
          ui.selectedHookId = null;
          if (prevTok || currentTok) {
            ui.ctx?.dispatch?.({ type: 'SWAP_WEIGHTS', hookA: prevHook, hookB: hookId });
            return;
          }
        }

        // Case 3: select this hook (if occupied, player can swap or click again/Remove; if empty, pick a tray weight!)
        ui.selectedHookId = hookId;
        syncDom(rootEl.parentElement, liveView, ui.ctx, ui);
      };

      hookG.addEventListener('click', activateHook);
      hookG.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          activateHook();
        } else if (event.key === 'Backspace' || event.key === 'Delete') {
          if (ui.view?.placed?.[slot.hookId] && !ui.view.solved) {
            event.preventDefault();
            ui.selectedHookId = null;
            ui.ctx?.dispatch?.({ type: 'REMOVE_WEIGHT', hookId: slot.hookId });
          }
        }
      });

      plumb.append(hookG);
    }

    hangAnchor.append(plumb);
    pivotGroup.append(hangAnchor);
  }

  // Central precision brass spirit-level fulcrum pivot bead
  const fulcrum = svgEl('g', {
    class: 'sbm-fulcrum',
    'data-fulcrum-beam': beam.id,
  });
  fulcrum.append(
    svgEl('circle', { r: '10', class: 'sbm-fulcrum-outer', fill: '#0f2238', stroke: '#f59e0b', 'stroke-width': '2.4' }),
    svgEl('circle', { r: '4.4', class: 'sbm-fulcrum-core', fill: '#fde047' }),
  );
  pivotGroup.append(fulcrum);

  beamGroup.append(pivotGroup);
  return beamGroup;
}

function buildSkeleton(container, view, ui) {
  container.innerHTML = '';

  const root = document.createElement('div');
  root.className = 'sbm-root';
  root.dataset.solved = String(Boolean(view.solved));

  // Top compact HUD
  const hud = document.createElement('div');
  hud.className = 'sbm-hud';

  const stats = document.createElement('div');
  stats.className = 'sbm-stats';

  const hooksPill = document.createElement('span');
  hooksPill.id = 'sbm-hooks-pill';
  hooksPill.className = 'sbm-pill';

  const beamsPill = document.createElement('span');
  beamsPill.id = 'sbm-beams-pill';
  beamsPill.className = 'sbm-pill sbm-pill--beams';

  const checksPill = document.createElement('span');
  checksPill.id = 'sbm-checks-pill';
  checksPill.className = 'sbm-pill sbm-pill--checks';

  stats.append(hooksPill, beamsPill, checksPill);

  const statusEl = document.createElement('p');
  statusEl.id = 'sbm-status';
  statusEl.className = 'sbm-status';
  statusEl.dataset.dailyStatus = 'true';

  hud.append(stats, statusEl);

  const hintBox = document.createElement('div');
  hintBox.id = 'sbm-hint-box';
  hintBox.className = 'sbm-hint-box';
  hintBox.setAttribute('role', 'status');
  hintBox.setAttribute('aria-live', 'polite');
  hintBox.hidden = true;

  // Main Sculptural Mobile Studio Frame
  const stageWrap = document.createElement('div');
  stageWrap.className = 'sbm-stage-wrap';

  const layout = computeMobileLayout(view.beams);
  const byId = new Map(view.beams.map((b) => [b.id, b]));

  const svg = svgEl('svg', {
    xmlns: SVG_NS,
    viewBox: `0 0 ${layout.width} ${layout.height}`,
    class: 'sbm-mobile-svg',
    role: 'group',
    'aria-label': `Hanging mobile with ${view.totalBeams} beams and ${view.totalHooksCount} hooks`,
  });

  // Soft studio sky & minimalist paper-cut clouds
  const defs = svgEl('defs');
  const skyGrad = svgEl('linearGradient', { id: 'sbm-sky-grad', x1: '0%', y1: '0%', x2: '0%', y2: '100%' });
  skyGrad.append(
    svgEl('stop', { offset: '0%', 'stop-color': '#9dbcd4' }),
    svgEl('stop', { offset: '55%', 'stop-color': '#c8dfee' }),
    svgEl('stop', { offset: '100%', 'stop-color': '#e7f2f9' }),
  );
  defs.append(skyGrad);
  svg.append(defs);

  svg.append(
    svgEl('rect', { x: '0', y: '0', width: String(layout.width), height: String(layout.height), rx: '14', fill: 'url(#sbm-sky-grad)' }),
    svgEl('path', {
      d: `M0 ${layout.height - 46} Q${Math.round(layout.width * 0.2)} ${layout.height - 86} ${Math.round(layout.width * 0.44)} ${layout.height - 58} Q${Math.round(layout.width * 0.72)} ${layout.height - 92} ${layout.width} ${layout.height - 52} V${layout.height} H0 Z`,
      fill: '#ffffff',
      opacity: '0.46',
    }),
    // Ceiling anchor plate & top suspension wire
    svgEl('rect', {
      x: String(layout.rootX - 24),
      y: '0',
      width: '48',
      height: '10',
      rx: '4',
      fill: '#1e334d',
    }),
    svgEl('line', {
      x1: String(layout.rootX),
      y1: '10',
      x2: String(layout.rootX),
      y2: String(layout.rootY),
      stroke: '#1e334d',
      'stroke-width': '2.6',
    }),
  );

  const treeAnchor = svgEl('g', { transform: `translate(${layout.rootX} ${layout.rootY})` });
  treeAnchor.append(buildBeamSubtree('root', byId, layout, root, ui));
  svg.append(treeAnchor);
  stageWrap.append(svg);

  // Tactile >=44x44 Hook Selector Bar (ensures crisp mobile & keyboard hook access on 3-tier trees)
  const hookBar = document.createElement('div');
  hookBar.id = 'sbm-hook-bar';
  hookBar.className = 'sbm-hook-bar';
  hookBar.setAttribute('role', 'group');
  hookBar.setAttribute('aria-label', 'Mobile hooks');

  for (const hookId of view.openHooks) {
    const hBtn = document.createElement('button');
    hBtn.type = 'button';
    hBtn.id = `sbm-hook-btn-${hookId}`;
    hBtn.className = 'sbm-hook-chip';
    hBtn.dataset.hookId = hookId;
    hBtn.dataset.focusKey = `sbm-hook-btn-${hookId}`;

    const hName = document.createElement('span');
    hName.className = 'sbm-hook-chip-id';
    hName.textContent = hookId.toUpperCase();

    const hVal = document.createElement('span');
    hVal.className = 'sbm-hook-chip-val';
    hVal.textContent = 'Empty';

    hBtn.append(hName, hVal);
    hBtn.addEventListener('click', () => {
      const liveView = ui.view;
      if (!liveView || liveView.solved) return;
      const curTok = liveView.placed?.[hookId] ?? null;
      if (ui.selectedTokenId) {
        const tokId = ui.selectedTokenId;
        ui.selectedTokenId = null;
        ui.selectedHookId = null;
        if (curTok === tokId) {
          syncDom(container, liveView, ui.ctx, ui);
          return;
        }
        ui.ctx?.dispatch?.({ type: 'PLACE_WEIGHT', tokenId: tokId, hookId });
        return;
      }
      if (ui.selectedHookId) {
        if (ui.selectedHookId === hookId) {
          ui.selectedHookId = null;
          if (curTok) {
            ui.ctx?.dispatch?.({ type: 'REMOVE_WEIGHT', hookId });
          } else {
            syncDom(container, liveView, ui.ctx, ui);
          }
          return;
        }
        const prevHook = ui.selectedHookId;
        const prevTok = liveView.placed?.[prevHook] ?? null;
        ui.selectedHookId = null;
        if (prevTok || curTok) {
          ui.ctx?.dispatch?.({ type: 'SWAP_WEIGHTS', hookA: prevHook, hookB: hookId });
          return;
        }
      }
      ui.selectedHookId = hookId;
      syncDom(container, liveView, ui.ctx, ui);
    });
    hookBar.append(hBtn);
  }

  // Weight Tray + Check Balance Action Bar
  const dock = document.createElement('div');
  dock.className = 'sbm-dock';

  const trayHeader = document.createElement('div');
  trayHeader.className = 'sbm-tray-header';

  const trayLabel = document.createElement('span');
  trayLabel.className = 'sbm-tray-label';
  trayLabel.textContent = 'Weight Tray (spares stay in tray)';

  const unhangBtn = document.createElement('button');
  unhangBtn.type = 'button';
  unhangBtn.id = 'sbm-unhang-btn';
  unhangBtn.className = 'daily-btn sbm-unhang-btn';
  unhangBtn.textContent = 'Return Selected to Tray';
  unhangBtn.hidden = true;
  unhangBtn.addEventListener('click', () => {
    if (ui.selectedHookId && ui.view?.placed?.[ui.selectedHookId] && !ui.view.solved) {
      const targetHook = ui.selectedHookId;
      ui.selectedHookId = null;
      ui.ctx?.dispatch?.({ type: 'REMOVE_WEIGHT', hookId: targetHook });
    }
  });

  trayHeader.append(trayLabel, unhangBtn);

  const trayRow = document.createElement('div');
  trayRow.className = 'sbm-tray-row';
  trayRow.setAttribute('role', 'group');
  trayRow.setAttribute('aria-label', 'Available weights');

  for (const tok of view.tray) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = `sbm-token-${tok.id}`;
    btn.className = 'sbm-tray-btn';
    btn.dataset.tokenId = tok.id;
    btn.dataset.focusKey = `sbm-token-${tok.id}`;

    btn.append(createTrayTokenSvg(tok));
    const sub = document.createElement('span');
    sub.className = 'sbm-tray-sub';
    sub.textContent = `wt ${tok.weight}`;
    btn.append(sub);

    btn.addEventListener('click', () => {
      const liveView = ui.view;
      if (!liveView || liveView.solved) return;

      // If an empty/occupied hook was selected first -> place directly on it!
      if (ui.selectedHookId) {
        const hookId = ui.selectedHookId;
        ui.selectedHookId = null;
        ui.selectedTokenId = null;
        ui.ctx?.dispatch?.({ type: 'PLACE_WEIGHT', tokenId: tok.id, hookId });
        return;
      }

      // Toggle token selection
      ui.selectedTokenId = ui.selectedTokenId === tok.id ? null : tok.id;
      syncDom(container, liveView, ui.ctx, ui);
    });

    trayRow.append(btn);
  }

  const actionsBar = document.createElement('div');
  actionsBar.className = 'sbm-actions';

  const checkBtn = document.createElement('button');
  checkBtn.type = 'button';
  checkBtn.id = 'sbm-check-btn';
  checkBtn.className = 'daily-btn daily-btn-primary sbm-check-btn';
  checkBtn.textContent = 'Check Balance';
  checkBtn.addEventListener('click', () => {
    if (!ui.view || ui.view.solved) return;
    ui.selectedTokenId = null;
    ui.selectedHookId = null;
    ui.ctx?.dispatch?.({ type: 'CHECK_BALANCE' });
  });

  const helperText = document.createElement('span');
  helperText.className = 'sbm-helper-text';
  helperText.textContent = 'Click a weight then a hook (or click two hooks to swap). Click a placed hook twice to unhang.';

  actionsBar.append(checkBtn, helperText);
  dock.append(hookBar, trayHeader, trayRow, actionsBar);

  const liveRegion = document.createElement('div');
  liveRegion.id = 'sbm-aria-live';
  liveRegion.className = 'sbm-sr-only';
  liveRegion.setAttribute('aria-live', 'polite');

  root.append(hud, hintBox, stageWrap, dock, liveRegion);
  container.append(root);

  if (ui.keyHandler) {
    document.removeEventListener('keydown', ui.keyHandler);
  }
  ui.keyHandler = (event) => {
    if (!root.isConnected || !ui.view || ui.view.solved) return;
    if (event.key === 'Escape' && (ui.selectedTokenId || ui.selectedHookId)) {
      ui.selectedTokenId = null;
      ui.selectedHookId = null;
      syncDom(container, ui.view, ui.ctx, ui);
    }
  };
  document.addEventListener('keydown', ui.keyHandler);
}

function syncDom(container, view, ctx, ui) {
  const root = container.querySelector('.sbm-root');
  if (!root) return;

  root.dataset.solved = String(Boolean(view.solved));
  const placedSig = JSON.stringify(view.placed ?? {});
  if (ui.lastPlacedSig !== undefined && ui.lastPlacedSig !== placedSig) {
    ui.selectedTokenId = null;
    ui.selectedHookId = null;
  }
  ui.lastPlacedSig = placedSig;
  const checkIncreased = view.checks > ui.lastChecks;
  ui.lastChecks = view.checks;
  const revealVerdict = Boolean(view.solved || view.checks > 0);

  // HUD
  const hooksPill = root.querySelector('#sbm-hooks-pill');
  const beamsPill = root.querySelector('#sbm-beams-pill');
  const checksPill = root.querySelector('#sbm-checks-pill');
  const statusEl = root.querySelector('#sbm-status');

  if (hooksPill) hooksPill.textContent = `Hooks: ${view.filledHooksCount}/${view.totalHooksCount}`;
  if (beamsPill) {
    if (revealVerdict) {
      beamsPill.textContent = `Checked: ${view.balancedBeamCount}/${view.totalBeams} level`;
      beamsPill.dataset.allLevel = String(view.balancedBeamCount === view.totalBeams && view.allHooksFilled);
    } else {
      beamsPill.textContent = `${view.totalBeams} crossbars`;
      beamsPill.dataset.allLevel = 'false';
    }
  }
  if (checksPill) {
    checksPill.textContent = `Checks: ${view.checks} · Par ${view.par}`;
    checksPill.dataset.overPar = String(view.checks > view.par);
  }
  if (statusEl) {
    if (ui.selectedTokenId) {
      const tok = view.tray.find((t) => t.id === ui.selectedTokenId);
      setDailyStatus(statusEl, tok ? `Weight ${tok.weight} selected — click any hook on the mobile to hang it.` : view.statusMessage);
    } else if (ui.selectedHookId) {
      const tokId = view.placed?.[ui.selectedHookId];
      const tok = tokId ? view.tray.find((t) => t.id === tokId) : null;
      setDailyStatus(
        statusEl,
        tok
          ? `Hook ${ui.selectedHookId.toUpperCase()} (wt ${tok.weight}) selected — click another hook to swap, or click again to return to tray.`
          : `Hook ${ui.selectedHookId.toUpperCase()} selected — click a weight in the tray to hang it here.`,
      );
    } else if (view.statusMessage) {
      setDailyStatus(statusEl, view.statusMessage);
    }
  }

  // Inline hint
  const activeHint = !ctx?.complete && !ctx?.tamperedBlocked ? ctx?.activeHint : null;
  const hintText = typeof activeHint?.text === 'string' ? activeHint.text.trim() : '';
  const hintBox = root.querySelector('#sbm-hint-box');
  if (hintBox) {
    if (hintText) {
      hintBox.hidden = false;
      hintBox.textContent = hintText;
    } else {
      hintBox.hidden = true;
      hintBox.textContent = '';
    }
  }

  const hintIds = new Set(Array.isArray(activeHint?.target?.targetIds) ? activeHint.target.targetIds : []);
  const trayById = new Map(view.tray.map((t) => [t.id, t]));
  const imbalancedSet = new Set(view.lastCheck?.imbalancedIds ?? []);

  // Update each beam tilt, counter-rotated plumb hangs, subtree sum badges, and fulcrum level beads
  for (const beam of view.beams) {
    const beamGroup = root.querySelector(`#sbm-beam-${CSS.escape(beam.id)}`);
    if (!beamGroup) continue;
    const pivot = beamGroup.querySelector(':scope > .sbm-beam-pivot');
    const tilt = Number.isFinite(beam.tiltDeg) ? beam.tiltDeg : 0;

    beamGroup.dataset.balanced = String(Boolean(beam.balanced && beam.allFilled));
    beamGroup.dataset.tilted = String(beam.torque !== 0);
    beamGroup.dataset.imbalancedCheck = String(imbalancedSet.has(beam.id));
    beamGroup.dataset.hintTarget = String(hintIds.has(`sbm-beam-${beam.id}`));

    if (pivot) {
      pivot.style.transform = `rotate(${tilt}deg)`;
      for (const plumb of pivot.querySelectorAll(`:scope > .sbm-hang-anchor > .sbm-plumb-hang[data-parent-beam="${CSS.escape(beam.id)}"]`)) {
        plumb.style.transform = `rotate(${-tilt}deg)`;
      }
    }

    const fulcrum = root.querySelector(`.sbm-fulcrum[data-fulcrum-beam="${CSS.escape(beam.id)}"]`);
    if (fulcrum) {
      fulcrum.dataset.level = String(Boolean(revealVerdict && beam.balanced && beam.allFilled));
      fulcrum.dataset.tiltDir = beam.torque < 0 ? 'left' : beam.torque > 0 ? 'right' : 'flat';
    }

    const sumBadge = root.querySelector(`.sbm-subsum-badge[data-sum-beam="${CSS.escape(beam.id)}"] .sbm-subsum-text`);
    if (sumBadge) {
      sumBadge.textContent = `${beam.totalWeight}`;
    }
  }

  // Update hook ornaments
  for (const hookId of view.openHooks) {
    const hookEl = root.querySelector(`#sbm-hook-${CSS.escape(hookId)}`);
    if (!hookEl) continue;
    const tokId = view.placed?.[hookId] ?? null;
    const tok = tokId ? trayById.get(tokId) : null;
    const emptyEl = hookEl.querySelector('.sbm-hook-empty');
    const slotEl = hookEl.querySelector('.sbm-hook-ornament-slot');

    hookEl.dataset.filled = String(Boolean(tok));
    hookEl.dataset.selected = String(ui.selectedHookId === hookId);
    hookEl.dataset.readyTarget = String(Boolean(ui.selectedTokenId && !view.solved));
    hookEl.dataset.hintTarget = String(hintIds.has(`sbm-hook-${hookId}`));

    if (emptyEl) emptyEl.style.display = tok ? 'none' : '';
    if (slotEl) {
      const prevTokId = slotEl.dataset.renderedToken ?? '';
      if (prevTokId !== (tokId ?? '')) {
        slotEl.innerHTML = '';
        slotEl.dataset.renderedToken = tokId ?? '';
        if (tok) {
          appendOrnamentShape(slotEl, tok.shape, tok.weight, {
            radius: 19,
            className: 'sbm-placed-ornament',
          });
        }
      }
    }

    hookEl.setAttribute(
      'aria-label',
      tok
        ? `Hook ${hookId.toUpperCase()} holding weight ${tok.weight} (${tok.shape}). Activate to swap or return.`
        : `Empty hook ${hookId.toUpperCase()}. Activate to hang a selected weight.`,
    );

    const chipBtn = root.querySelector(`#sbm-hook-btn-${CSS.escape(hookId)}`);
    if (chipBtn) {
      chipBtn.disabled = Boolean(view.solved);
      chipBtn.dataset.filled = String(Boolean(tok));
      chipBtn.dataset.selected = String(ui.selectedHookId === hookId);
      chipBtn.dataset.readyTarget = String(Boolean(ui.selectedTokenId && !view.solved));
      chipBtn.dataset.hintTarget = String(hintIds.has(`sbm-hook-${hookId}`));
      const valEl = chipBtn.querySelector('.sbm-hook-chip-val');
      if (valEl) valEl.textContent = tok ? `wt ${tok.weight}` : 'Empty';
      chipBtn.setAttribute('aria-pressed', String(ui.selectedHookId === hookId));
    }
  }

  // Update tray buttons
  for (const tok of view.tray) {
    const btn = root.querySelector(`#sbm-token-${CSS.escape(tok.id)}`);
    if (!btn) continue;
    const placed = Boolean(tok.placedOn);
    const selected = ui.selectedTokenId === tok.id;
    btn.disabled = Boolean(view.solved);
    btn.dataset.placed = String(placed);
    btn.dataset.selected = String(selected);
    btn.setAttribute('aria-pressed', String(selected));

    const sub = btn.querySelector('.sbm-tray-sub');
    if (sub) {
      sub.textContent = placed ? `on ${tok.placedOn.toUpperCase()}` : `wt ${tok.weight}`;
    }
    btn.setAttribute(
      'aria-label',
      placed
        ? `Weight ${tok.weight} (${tok.shape}), currently hung on ${tok.placedOn.toUpperCase()}`
        : `Weight ${tok.weight} (${tok.shape}), available in tray`,
    );
  }

  const unhangBtn = root.querySelector('#sbm-unhang-btn');
  if (unhangBtn) {
    unhangBtn.hidden = !(ui.selectedHookId && view.placed?.[ui.selectedHookId] && !view.solved);
  }

  const checkBtn = root.querySelector('#sbm-check-btn');
  if (checkBtn) {
    checkBtn.disabled = Boolean(view.solved || !view.allHooksFilled);
    checkBtn.textContent = view.solved
      ? 'Balanced!'
      : view.allHooksFilled
        ? 'Check Balance'
        : `Fill ${view.totalHooksCount - view.filledHooksCount} More Hook${view.totalHooksCount - view.filledHooksCount === 1 ? '' : 's'}`;
  }

  if (checkIncreased) {
    if (ui.checkPulseTimer) clearTimeout(ui.checkPulseTimer);
    root.classList.remove('sbm-check-pulse');
    void root.getBoundingClientRect();
    root.classList.add('sbm-check-pulse');
    ui.checkPulseTimer = setTimeout(() => root.classList.remove('sbm-check-pulse'), 620);
    announceLive(
      root,
      ui,
      view.solved
        ? `Every crossbar balanced level on check ${view.checks}!`
        : `Check ${view.checks}: ${view.lastCheck?.imbalancedIds?.length ?? 1} bar still tilted.`,
    );
  }
}

export function renderPlayfield(container, view, ctx) {
  const ui = getUiState(container);
  ui.ctx = ctx;
  ui.view = view;
  ui.lastPackId = view.packId;
  ui.lastChecks = view.checks;
  ui.selectedTokenId = null;
  ui.selectedHookId = null;
  buildSkeleton(container, view, ui);
  syncDom(container, view, ctx, ui);
}

export function updatePlayfield(container, view, ctx) {
  const ui = getUiState(container);
  ui.ctx = ctx;
  ui.view = view;
  if (ui.lastPackId !== view.packId || !container.querySelector('.sbm-root')) {
    renderPlayfield(container, view, ctx);
    return;
  }
  syncDom(container, view, ctx, ui);
}

export function unmountPlayfield(container) {
  const ui = UI_STATE.get(container);
  if (!ui) return;
  if (ui.keyHandler) {
    document.removeEventListener('keydown', ui.keyHandler);
    ui.keyHandler = null;
  }
  if (ui.checkPulseTimer) {
    clearTimeout(ui.checkPulseTimer);
    ui.checkPulseTimer = null;
  }
  ui.ctx = null;
  ui.view = null;
}
