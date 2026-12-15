import { engine } from './engine.mjs';
import { iconSvg } from './icon.mjs';
import { opener } from './opener.mjs';
import { renderPlayfield, updatePlayfield } from './view.mjs';

export { engine, iconSvg, opener, renderPlayfield, updatePlayfield };

export const styleUrls = Object.freeze(['./v0.1.0/puzzles/who-rang-the-gym-bell/styles.css']);

export const puzzleDefinition = Object.freeze({
  slug: 'who-rang-the-gym-bell',
  id: 'who-rang-the-gym-bell',
  catalogNo: 12,
  status: 'live',
  title: 'Who Rang the Gym Bell?',
  rolePrompt:
    'An unknown chime sounded inside a darkened hall with hidden barriers. Send sonar pings to reveal walls and compare mic ticks, then lock the source.',
  supportsHint: true,
  requireDurableSave: false,
  undoPolicy: 'shell',
  resetPolicy: 'free',
  hintPlacement: 'inline',
  solutionMode: 'unique-solution',
  layout: Object.freeze({ maxWidthPx: 980 }),
  iconSvg,
  theme: 'light',
  backdrop: 'wrgb-court',
  cssPrefix: 'wrgb-',
  opener,
  moduleUrl: '/puzzles/who-rang-the-gym-bell/index.mjs',
  styleUrls,
  engine,
  packs: Object.freeze([]),
  renderPlayfield,
  updatePlayfield,
});

export default engine;
