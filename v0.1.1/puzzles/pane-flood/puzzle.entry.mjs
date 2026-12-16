import { engine } from './engine.mjs';
import { iconSvg } from './icon.mjs';
import { opener } from './opener.mjs';
import { renderPlayfield, unmountPlayfield, updatePlayfield } from './view.mjs';

export { engine, iconSvg, opener, renderPlayfield, unmountPlayfield, updatePlayfield };

export const styleUrls = Object.freeze(['./v0.1.1/puzzles/pane-flood/styles.css']);

export const puzzleDefinition = Object.freeze({
  slug: 'pane-flood',
  id: 'pane-flood',
  catalogNo: 35,
  status: 'live',
  title: 'Pane Flood',
  rolePrompt:
    'Flood your stained-glass island outward from the star medallion by choosing a bordering pattern. Bridge distant wings in the fewest floods to match Par.',
  supportsHint: true,
  requireDurableSave: false,
  undoPolicy: 'shell',
  resetPolicy: 'free',
  hintPlacement: 'inline',
  solutionMode: 'unique-optimum',
  layout: Object.freeze({ maxWidthPx: 860 }),
  iconSvg,
  theme: 'light',
  backdrop: 'pf-atelier',
  cssPrefix: 'pf-',
  opener,
  artUrl: '/puzzles/pane-flood/art.mjs',
  moduleUrl: '/puzzles/pane-flood/index.mjs',
  styleUrls,
  engine,
  packs: Object.freeze([]),
  renderPlayfield,
  updatePlayfield,
  unmountPlayfield,
});

export default engine;
