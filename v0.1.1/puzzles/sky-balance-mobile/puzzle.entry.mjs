import { engine } from './engine.mjs';
import { iconSvg } from './icon.mjs';
import { opener } from './opener.mjs';
import { renderPlayfield, unmountPlayfield, updatePlayfield } from './view.mjs';

export { engine, iconSvg, opener, renderPlayfield, unmountPlayfield, updatePlayfield };

export const styleUrls = Object.freeze(['./v0.1.1/puzzles/sky-balance-mobile/styles.css']);

export const puzzleDefinition = Object.freeze({
  slug: 'sky-balance-mobile',
  id: 'sky-balance-mobile',
  catalogNo: 36,
  status: 'live',
  title: 'Sky-Balance Mobile',
  rolePrompt:
    'Hang weights from the tray onto the mobile hooks so every crossbar balances level by leverage. Watch how lower sub-beams pull the bar above them.',
  supportsHint: true,
  requireDurableSave: false,
  undoPolicy: 'shell',
  resetPolicy: 'preserve-irreversible',
  hintPlacement: 'inline',
  solutionMode: 'unique-solution',
  layout: Object.freeze({ maxWidthPx: 900 }),
  iconSvg,
  theme: 'light',
  backdrop: 'sbm-sky',
  cssPrefix: 'sbm-',
  opener,
  artUrl: '/puzzles/sky-balance-mobile/art.mjs',
  moduleUrl: '/puzzles/sky-balance-mobile/index.mjs',
  styleUrls,
  engine,
  packs: Object.freeze([]),
  renderPlayfield,
  updatePlayfield,
  unmountPlayfield,
});

export default engine;
