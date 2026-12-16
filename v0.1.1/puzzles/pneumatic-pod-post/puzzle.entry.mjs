import { engine } from './engine.mjs';
import { iconSvg } from './icon.mjs';
import { opener } from './opener.mjs';
import { renderPlayfield, updatePlayfield } from './view.mjs';

export { engine, iconSvg, opener, renderPlayfield, updatePlayfield };

export const styleUrls = Object.freeze(['./v0.1.1/puzzles/pneumatic-pod-post/styles.css']);

export const puzzleDefinition = Object.freeze({
  slug: 'pneumatic-pod-post',
  id: 'pneumatic-pod-post',
  catalogNo: 32,
  status: 'live',
  title: 'Pneumatic Pod Post',
  rolePrompt:
    'Set each tube flipper to Left or Right before sending the mail pods down the chutes. Every pod that passes a flipper switches it the other way - match both the bin counts and the final flipper photo.',
  supportsHint: true,
  requireDurableSave: false,
  undoPolicy: 'shell',
  resetPolicy: 'free',
  hintPlacement: 'inline',
  solutionMode: 'unique-solution',
  layout: Object.freeze({ maxWidthPx: 980 }),
  iconSvg,
  theme: 'light',
  backdrop: 'ppp-tubes',
  cssPrefix: 'ppp-',
  opener,
  moduleUrl: '/puzzles/pneumatic-pod-post/index.mjs',
  styleUrls,
  engine,
  packs: Object.freeze([]),
  renderPlayfield,
  updatePlayfield,
});

export default engine;
