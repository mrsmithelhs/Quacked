import { engine } from './engine.mjs';
import { iconSvg } from './icon.mjs';
import { opener } from './opener.mjs';
import { renderPlayfield, updatePlayfield } from './view.mjs';

export { engine, iconSvg, opener, renderPlayfield, updatePlayfield };

export const styleUrls = Object.freeze(['./v0.1.1/puzzles/priority-rule-gate/styles.css']);

export const puzzleDefinition = Object.freeze({
  slug: 'priority-rule-gate',
  id: 'priority-rule-gate',
  catalogNo: 3,
  status: 'live',
  title: 'Priority Rule Gate',
  rolePrompt:
    "You're running the festival entry gate — reorder the rule cards so every lane hits capacity without one broad rule blocking the rest.",
  supportsHint: true,
  hintPlacement: 'inline',
  layout: Object.freeze({ maxWidthPx: 1020 }),
  iconSvg,
  theme: 'light',
  backdrop: null,
  opener,
  undoPolicy: 'shell',
  resetPolicy: 'free',
  moduleUrl: '/puzzles/priority-rule-gate/index.mjs',
  styleUrls,
  engine,
  packs: Object.freeze([]),
  renderPlayfield,
  updatePlayfield,
});

export default engine;
