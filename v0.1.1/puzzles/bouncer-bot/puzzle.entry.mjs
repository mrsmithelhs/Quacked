import { engine } from './engine.mjs';
import { iconSvg } from './icon.mjs';
import { opener } from './opener.mjs';
import { renderPlayfield, updatePlayfield } from './view.mjs';

export { engine, iconSvg, opener, renderPlayfield, updatePlayfield };

export const styleUrls = Object.freeze(['./v0.1.1/puzzles/bouncer-bot/styles.css']);
export const requireDurableSave = true;
export const undoPolicy = 'none';
export const resetPolicy = 'preserve-irreversible';

export const puzzleDefinition = Object.freeze({
  slug: 'bouncer-bot',
  id: 'bouncer-bot',
  catalogNo: 14,
  status: 'live',
  title: 'Bouncer Bot',
  rolePrompt:
    "Bouncer Bot lets anyone through with the right kind of password, but doesn't accept the same password twice. Suggest passwords to eliminate as many rules as possible until you find the right rule.",
  supportsHint: true,
  hintPlacement: 'inline',
  layout: Object.freeze({ maxWidthPx: 1020 }),
  iconSvg,
  theme: 'light',
  backdrop: null,
  opener,
  requireDurableSave,
  undoPolicy,
  resetPolicy,
  moduleUrl: '/puzzles/bouncer-bot/index.mjs',
  styleUrls,
  engine,
  packs: Object.freeze([]),
  renderPlayfield,
  updatePlayfield,
});

export default engine;
