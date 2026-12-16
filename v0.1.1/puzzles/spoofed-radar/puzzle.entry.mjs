import { engine } from './engine.mjs';
import { iconSvg } from './icon.mjs';
import { opener } from './opener.mjs';
import { renderPlayfield, updatePlayfield } from './view.mjs';

export { engine, iconSvg, opener, renderPlayfield, updatePlayfield };

export const styleUrls = Object.freeze(['./v0.1.1/puzzles/spoofed-radar/styles.css']);

export const puzzleDefinition = Object.freeze({
  slug: 'spoofed-radar',
  id: 'spoofed-radar',
  catalogNo: 9,
  status: 'live',
  title: 'Spoofed Radar',
  rolePrompt:
    'Each sensor scans a group of squares, except some sensors lie. Find the 1 square covered by all honest sensors and flag the liar(s).',
  supportsHint: true,
  requireDurableSave: false,
  undoPolicy: 'shell',
  resetPolicy: 'free',
  hintPlacement: 'inline',
  solutionMode: 'unique-solution',
  layout: Object.freeze({ maxWidthPx: 980 }),
  iconSvg,
  theme: 'dark',
  backdrop: 'sr-radar',
  cssPrefix: 'sr-',
  opener,
  moduleUrl: '/puzzles/spoofed-radar/index.mjs',
  artUrl: '/puzzles/spoofed-radar/art.mjs',
  styleUrls,
  engine,
  packs: Object.freeze([]),
  renderPlayfield,
  updatePlayfield,
});

export default engine;
