import { engine } from './engine.mjs';
import { iconSvg } from './icon.mjs';
import { opener } from './opener.mjs';
import { renderPlayfield, updatePlayfield } from './view.mjs';

export { engine, iconSvg, opener, renderPlayfield, updatePlayfield };

export const styleUrls = Object.freeze(['./v0.1.0/puzzles/laser-push/styles.css']);

export const puzzleDefinition = Object.freeze({
  slug: 'laser-push',
  id: 'laser-push',
  catalogNo: 31,
  status: 'live',
  title: 'Laser Push',
  rolePrompt:
    'Guide the drone to the exit by pushing angled glass mirrors into live laser beams. Redirect beams onto power receivers to unlock energy gates—and stay out of active beams.',
  supportsHint: true,
  requireDurableSave: false,
  undoPolicy: 'shell',
  resetPolicy: 'free',
  hintPlacement: 'inline',
  solutionMode: 'unique-optimum',
  layout: Object.freeze({ maxWidthPx: 980 }),
  iconSvg,
  theme: 'dark',
  backdrop: 'lp-optics',
  cssPrefix: 'lp-',
  opener,
  moduleUrl: '/puzzles/laser-push/index.mjs',
  styleUrls,
  engine,
  packs: Object.freeze([]),
  renderPlayfield,
  updatePlayfield,
});

export default engine;
