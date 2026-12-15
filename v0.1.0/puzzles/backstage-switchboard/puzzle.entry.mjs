import { engine } from './engine.mjs';
import { iconSvg } from './icon.mjs';
import { opener } from './opener.mjs';
import { renderPlayfield, updatePlayfield } from './view.mjs';

export {
  engine,
  iconSvg,
  opener,
  renderPlayfield,
  updatePlayfield,
};

export const styleUrls = Object.freeze(['./v0.1.0/puzzles/backstage-switchboard/styles.css']);

export const puzzleDefinition = Object.freeze({
  slug: 'backstage-switchboard',
  id: 'backstage-switchboard',
  catalogNo: 13,
  status: 'live',
  title: 'Backstage Switchboard',
  rolePrompt:
    'Every switch flips a group of doors open or shut, and flipping a door twice shuts it again. Choose just 1 route and toggle switches until only that route\'s doors are open with zero stray doors left ajar.',
  supportsHint: true,
  requireDurableSave: false,
  undoPolicy: 'shell',
  resetPolicy: 'free',
  hintPlacement: 'inline',
  solutionMode: 'unique-solution',
  layout: Object.freeze({ maxWidthPx: 980 }),
  iconSvg,
  theme: 'dark',
  backdrop: 'bs-stage',
  cssPrefix: 'bs-',
  opener,
  moduleUrl: '/puzzles/backstage-switchboard/index.mjs',
  styleUrls,
  engine,
  packs: Object.freeze([]),
  renderPlayfield,
  updatePlayfield,
});

export default engine;
