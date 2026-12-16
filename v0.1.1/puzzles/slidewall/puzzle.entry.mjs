import { engine } from './engine.mjs';
import { iconSvg } from './icon.mjs';
import { opener } from './opener.mjs';
import { renderPlayfield, unmountPlayfield, updatePlayfield } from './view.mjs';

export { engine, iconSvg, opener, renderPlayfield, unmountPlayfield, updatePlayfield };

export const styleUrls = Object.freeze(['./v0.1.1/puzzles/slidewall/styles.css']);

export const puzzleDefinition = Object.freeze({
  slug: 'slidewall',
  id: 'slidewall',
  catalogNo: 23,
  status: 'live',
  title: 'Slidewall',
  rolePrompt:
    'Slide trays side to side so lasers go through all trays, and click shield pins on hazard locations to prevent lasers from going through them.',
  supportsHint: true,
  requireDurableSave: false,
  undoPolicy: 'shell',
  resetPolicy: 'free',
  hintPlacement: 'inline',
  solutionMode: 'unique-solution',
  layout: Object.freeze({ maxWidthPx: 980 }),
  iconSvg,
  theme: 'dark',
  backdrop: 'sw-rails',
  cssPrefix: 'sw-',
  opener,
  moduleUrl: '/puzzles/slidewall/index.mjs',
  styleUrls,
  engine,
  packs: Object.freeze([]),
  renderPlayfield,
  unmountPlayfield,
  updatePlayfield,
});

export default engine;
