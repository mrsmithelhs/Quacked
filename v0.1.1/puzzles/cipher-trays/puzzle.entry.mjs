import { engine } from './engine.mjs';
import { iconSvg } from './icon.mjs';
import { opener } from './opener.mjs';
import { renderPlayfield, updatePlayfield } from './view.mjs';

export { engine, iconSvg, opener, renderPlayfield, updatePlayfield };

export const styleUrls = Object.freeze(['./v0.1.1/puzzles/cipher-trays/styles.css']);

export const puzzleDefinition = Object.freeze({
  slug: 'cipher-trays',
  id: 'cipher-trays',
  catalogNo: 19,
  status: 'live',
  title: 'Cipher Trays',
  rolePrompt:
    'Spin or drag the cipher wheel freely to live-decode word badges, sort each theme into its tray, and lock all categories in as few checks as possible.',
  supportsHint: true,
  requireDurableSave: false,
  undoPolicy: 'shell',
  resetPolicy: 'free',
  hintPlacement: 'inline',
  solutionMode: 'unique-solution',
  layout: Object.freeze({ maxWidthPx: 980 }),
  iconSvg,
  theme: 'light',
  backdrop: 'ct-dials',
  cssPrefix: 'ct-',
  opener,
  moduleUrl: '/puzzles/cipher-trays/index.mjs',
  styleUrls,
  engine,
  packs: Object.freeze([]),
  renderPlayfield,
  updatePlayfield,
});

export default engine;
