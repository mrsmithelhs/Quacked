import { engine } from './engine.mjs';
import { iconSvg } from './icon.mjs';
import { opener } from './opener.mjs';
import { renderPlayfield, updatePlayfield } from './view.mjs';

export { engine, iconSvg, opener, renderPlayfield, updatePlayfield };

export const styleUrls = Object.freeze(['./v0.1.0/puzzles/cipher-trays/styles.css']);

export const puzzleDefinition = Object.freeze({
  slug: 'cipher-trays',
  id: 'cipher-trays',
  catalogNo: 19,
  status: 'live',
  title: 'Cipher Trays',
  rolePrompt:
    'Place the Key badges on the Inner Ring and turn its A-Z wheel to unlock the key rule. Use that rule to set the Outer Ring, sort theme badges into sectors, and beat the spin budget.',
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
