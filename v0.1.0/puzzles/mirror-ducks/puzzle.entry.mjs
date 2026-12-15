import { engine } from './engine.mjs';
import { iconSvg } from './icon.mjs';
import { opener } from './opener.mjs';
import { renderPlayfield, updatePlayfield } from './view.mjs';

export { engine, iconSvg, opener, renderPlayfield, updatePlayfield };

export const styleUrls = Object.freeze(['./v0.1.0/puzzles/mirror-ducks/styles.css']);

export const puzzleDefinition = Object.freeze({
  slug: 'mirror-ducks',
  id: 'mirror-ducks',
  catalogNo: 29,
  status: 'live',
  title: 'Mirror Ducks',
  rolePrompt:
    'Both ducks paddle in the same direction on every move. Bump one against a lily-rock wall to stall it so both land on their golden stars together.',
  supportsHint: true,
  requireDurableSave: false,
  undoPolicy: 'shell',
  resetPolicy: 'free',
  hintPlacement: 'inline',
  solutionMode: 'unique-optimum',
  layout: Object.freeze({ maxWidthPx: 980 }),
  iconSvg,
  theme: 'light',
  backdrop: 'md-ripples',
  cssPrefix: 'md-',
  opener,
  moduleUrl: '/puzzles/mirror-ducks/index.mjs',
  styleUrls,
  engine,
  packs: Object.freeze([]),
  renderPlayfield,
  updatePlayfield,
});

export default engine;
