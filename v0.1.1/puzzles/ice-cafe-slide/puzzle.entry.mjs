import { engine } from './engine.mjs';
import { iconSvg } from './icon.mjs';
import { opener } from './opener.mjs';
import { renderPlayfield, unmountPlayfield, updatePlayfield } from './view.mjs';

export { engine, iconSvg, opener, renderPlayfield, unmountPlayfield, updatePlayfield };

export const styleUrls = Object.freeze(['./v0.1.1/puzzles/ice-cafe-slide/styles.css']);

export const puzzleDefinition = Object.freeze({
  slug: 'ice-cafe-slide',
  id: 'ice-cafe-slide',
  catalogNo: 34,
  status: 'live',
  title: 'Ice Café Slide',
  rolePrompt:
    'Drop coral bumper pegs onto open ice, then tilt the tray so the cocoa mug stops cleanly on every star coaster before docking on the serving mat.',
  supportsHint: true,
  requireDurableSave: false,
  undoPolicy: 'shell',
  resetPolicy: 'free',
  hintPlacement: 'inline',
  solutionMode: 'unique-solution',
  layout: Object.freeze({ maxWidthPx: 900 }),
  iconSvg,
  theme: 'light',
  backdrop: 'ic-cafe',
  cssPrefix: 'ic-',
  opener,
  artUrl: '/puzzles/ice-cafe-slide/art.mjs',
  moduleUrl: '/puzzles/ice-cafe-slide/index.mjs',
  styleUrls,
  engine,
  packs: Object.freeze([]),
  renderPlayfield,
  updatePlayfield,
  unmountPlayfield,
});

export default engine;
