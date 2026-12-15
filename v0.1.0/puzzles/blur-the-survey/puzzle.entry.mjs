import { engine } from './engine.mjs';
import { iconSvg } from './icon.mjs';
import { opener } from './opener.mjs';
import { renderPlayfield, updatePlayfield } from './view.mjs';

export { engine, iconSvg, opener, renderPlayfield, updatePlayfield };

export const styleUrls = Object.freeze(['./v0.1.0/puzzles/blur-the-survey/styles.css']);

export const puzzleDefinition = Object.freeze({
  slug: 'blur-the-survey',
  id: 'blur-the-survey',
  catalogNo: 1,
  status: 'live',
  title: 'Blur the Survey',
  rolePrompt:
    'Tap survey columns to blur specific answers into broader groups until every student row looks identical to at least one other row — using the fewest blur points.',
  supportsHint: true,
  requireDurableSave: false,
  undoPolicy: 'shell',
  resetPolicy: 'free',
  hintPlacement: 'inline',
  solutionMode: 'unique-solution',
  layout: Object.freeze({ maxWidthPx: 980 }),
  iconSvg,
  theme: 'light',
  backdrop: 'bts-frost',
  cssPrefix: 'bts-',
  opener,
  moduleUrl: '/puzzles/blur-the-survey/index.mjs',
  styleUrls,
  engine,
  packs: Object.freeze([]),
  renderPlayfield,
  updatePlayfield,
});

export default engine;
