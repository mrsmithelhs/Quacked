import { engine } from './engine.mjs';
import { iconSvg } from './icon.mjs';
import { opener } from './opener.mjs';
import { renderPlayfield, updatePlayfield } from './view.mjs';

export { engine, iconSvg, opener, renderPlayfield, updatePlayfield };

export const styleUrls = Object.freeze(['./v0.1.1/puzzles/double-exposure-poster/styles.css']);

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

export function mountBackdrop(backdropEl) {
  if (!backdropEl || typeof document === 'undefined') return;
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

export const puzzleDefinition = Object.freeze({
  slug: 'double-exposure-poster',
  id: 'double-exposure-poster',
  catalogNo: 24,
  status: 'live',
  title: 'Double-Exposure Poster',
  rolePrompt:
    'Rotate the translucent print stencils on the light table until their stacked ink matches the recovered poster — wherever two ink shapes overlap, they cancel each other clear.',
  supportsHint: true,
  requireDurableSave: false,
  undoPolicy: 'shell',
  resetPolicy: 'free',
  hintPlacement: 'inline',
  solutionMode: 'unique-solution',
  layout: Object.freeze({ maxWidthPx: 980 }),
  iconSvg,
  theme: 'light',
  backdrop: 'dep-squares',
  opener,
  moduleUrl: '/puzzles/double-exposure-poster/index.mjs',
  styleUrls,
  engine,
  packs: Object.freeze([]),
  renderPlayfield,
  updatePlayfield,
  mountBackdrop,
});

export default engine;
