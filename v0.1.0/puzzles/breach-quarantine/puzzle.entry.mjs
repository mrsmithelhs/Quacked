import { engine } from './engine.mjs';
import { iconSvg } from './icon.mjs';
import { opener } from './opener.mjs';import { renderPlayfield, updatePlayfield } from './view.mjs';

export { engine, iconSvg, opener, renderPlayfield, updatePlayfield };

export const styleUrls = Object.freeze(['./v0.1.0/puzzles/breach-quarantine/styles.css']);

export const puzzleDefinition = Object.freeze({
  slug: 'breach-quarantine',
  id: 'breach-quarantine',
  catalogNo: 11,
  status: 'live',
  title: 'Breach Quarantine',
  rolePrompt:
    'A worm is spreading across unpatched servers while your recovery server floods out a security patch. Patched tiles stay immune — tap glowing gaps between tiles to snap walls so the patch reaches Relay (⚡) and unlocks Safe (★).',
  supportsHint: true,
  requireDurableSave: false,
  undoPolicy: 'shell',
  resetPolicy: 'free',
  hintPlacement: 'inline',
  solutionMode: 'unique-optimum',
  layout: Object.freeze({ maxWidthPx: 980 }),
  iconSvg,
  theme: 'dark',
  backdrop: 'bq-blueprint',
  opener,
  moduleUrl: '/puzzles/breach-quarantine/index.mjs',
  styleUrls,
  engine,
  packs: Object.freeze([]),
  renderPlayfield,
  updatePlayfield,
});

export default engine;
