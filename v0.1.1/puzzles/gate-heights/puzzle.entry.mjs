import { engine } from './engine.mjs';
import { iconSvg } from './icon.mjs';
import { opener } from './opener.mjs';
import { renderPlayfield, unmountPlayfield, updatePlayfield } from './view.mjs';

export { engine, iconSvg, opener, renderPlayfield, unmountPlayfield, updatePlayfield };

export const styleUrls = Object.freeze(['./v0.1.1/puzzles/gate-heights/styles.css']);

export const puzzleDefinition = Object.freeze({
  slug: 'gate-heights',
  id: 'gate-heights',
  catalogNo: 33,
  status: 'live',
  title: 'Gate Heights',
  rolePrompt:
    "Pick each building's floor height so every row and column uses each height once, and the wide side of < or > always opens toward the taller building.",
  supportsHint: true,
  requireDurableSave: false,
  undoPolicy: 'shell',
  resetPolicy: 'free',
  hintPlacement: 'inline',
  solutionMode: 'unique-solution',
  layout: Object.freeze({ maxWidthPx: 980 }),
  iconSvg,
  theme: 'light',
  backdrop: 'gh-skyline',
  cssPrefix: 'gh-',
  opener,
  moduleUrl: '/puzzles/gate-heights/index.mjs',
  artUrl: '/puzzles/gate-heights/art.mjs',
  styleUrls,
  engine,
  packs: Object.freeze([]),
  renderPlayfield,
  unmountPlayfield,
  updatePlayfield,
});

export default engine;
