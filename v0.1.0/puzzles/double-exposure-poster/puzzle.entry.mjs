import { engine } from './engine.mjs';
import { iconSvg } from './icon.mjs';
import { opener } from './opener.mjs';
import { renderPlayfield, updatePlayfield } from './view.mjs';

export { engine, iconSvg, opener, renderPlayfield, updatePlayfield };

export const styleUrls = Object.freeze(['./v0.1.0/puzzles/double-exposure-poster/styles.css']);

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
});

export default engine;
