import { engine } from './engine.mjs';
import { iconSvg } from './icon.mjs';
import { opener } from './opener.mjs';
import { renderPlayfield, updatePlayfield } from './view.mjs';

export { engine, iconSvg, opener, renderPlayfield, updatePlayfield };

export const styleUrls = Object.freeze(['./v0.1.1/puzzles/backup-loop/styles.css']);

export const puzzleDefinition = Object.freeze({
  slug: 'backup-loop',
  id: 'backup-loop',
  catalogNo: 8,
  status: 'live',
  title: 'Backup Loop',
  rolePrompt:
    'Every festival booth needs two ways to reach the main hub so one snipped cable cannot cut the power. Add up to your cable budget so the network forms one resilient closed loop with zero weak links.',
  supportsHint: true,
  requireDurableSave: false,
  undoPolicy: 'shell',
  resetPolicy: 'free',
  hintPlacement: 'inline',
  solutionMode: 'unique-solution',
  layout: Object.freeze({ maxWidthPx: 980 }),
  iconSvg,
  theme: 'light',
  backdrop: 'bl-grid',
  cssPrefix: 'bl-',
  opener,
  moduleUrl: '/puzzles/backup-loop/index.mjs',
  artUrl: '/puzzles/backup-loop/art.mjs',
  styleUrls,
  engine,
  packs: Object.freeze([]),
  renderPlayfield,
  updatePlayfield,
});

export default engine;
