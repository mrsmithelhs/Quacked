import {
  buildPreviewLeaderboard,
  resolvePuzzleDailyWindow,
  selectDailyMix,
  shiftDateKey,
} from './rotation.mjs';
import { assignmentKey } from './transport.mjs';
import { instrumentCards } from './signal-lab.mjs';
import { buildHubDispatchRibbon, buildHubQuietPrompt } from './course-resources.mjs';

export function describePackStatus(puzzle, pack, profile) {
  if (!puzzle || !pack) {
    return { label: 'Ready', tone: 'ready' };
  }
  const puzzleId = puzzle.id ?? puzzle.slug;
  const key = puzzleId && pack.id ? assignmentKey(puzzleId, pack.id) : null;
  if (!key) {
    return { label: 'Ready', tone: 'ready' };
  }

  const completed = profile?.completedById?.[key];
  if (completed && typeof completed === 'object') {
    if (completed.solved === true) {
      const usedHints = Number(completed.hintCount) > 0;
      if (usedHints) {
        return { label: 'Solved', tone: 'solved' };
      }
      const best = typeof completed.bestScore === 'number'
        ? completed.bestScore
        : (typeof completed.firstScore === 'number' ? completed.firstScore : completed.score);
      const par = typeof completed.par === 'number' ? completed.par : pack.par;
      if (typeof par === 'number' && typeof best === 'number') {
        if (best < par) return { label: 'Solved · Under Par', tone: 'solved' };
        if (best === par) return { label: 'Solved · On Par', tone: 'solved' };
      }
      return { label: 'Solved', tone: 'solved' };
    }
    return { label: 'Attempted', tone: 'attempted' };
  }

  const snapshot = profile?.snapshotsByKey?.[key];
  if (snapshot && typeof snapshot === 'object') {
    return { label: 'In Progress', tone: 'progress' };
  }

  return { label: 'Ready', tone: 'ready' };
}

function buildPuzzleCard(
  puzzle,
  {
    allPuzzles = [],
    activeDateKey,
    profile,
    isMixCard,
    review = false,
    sanitizeSvgIntoSlot,
    onLaunchPuzzle,
  },
) {
  const card = document.createElement('article');
  card.className = isMixCard ? 'daily-home-card daily-home-card--mix' : 'daily-home-card daily-home-card--lab';
  card.dataset.puzzleSlug = puzzle.slug;
  if (typeof puzzle.artUrl === 'string' && puzzle.artUrl.trim()) {
    card.dataset.artUrl = puzzle.artUrl.trim();
  }

  const dailyWindow = resolvePuzzleDailyWindow(allPuzzles, puzzle, activeDateKey, profile, {
    maxPerDay: 3,
  });
  const pack = dailyWindow.featuredPack;
  const status = describePackStatus(puzzle, pack, profile);
  card.dataset.state = status.tone;
  if (status.label.endsWith('Under Par')) card.dataset.medal = 'gold';
  if (status.label.endsWith('On Par')) card.dataset.medal = 'silver';

  const topRow = document.createElement('div');
  topRow.className = 'daily-home-card-top';

  const iconBox = document.createElement('span');
  iconBox.className = 'daily-home-card-icon';
  iconBox.setAttribute('aria-hidden', 'true');
  if (typeof sanitizeSvgIntoSlot === 'function') {
    sanitizeSvgIntoSlot(iconBox, puzzle.iconSvg ?? null);
  } else {
    iconBox.hidden = true;
  }

  const headingWrap = document.createElement('div');
  headingWrap.className = 'daily-home-card-heading';

  const titleRow = document.createElement('div');
  titleRow.className = 'daily-home-card-title-row';

  const titleEl = document.createElement('h3');
  titleEl.className = 'daily-home-card-title';
  titleEl.textContent = puzzle.title ?? puzzle.slug;

  const statusPill = document.createElement('span');
  statusPill.className = 'daily-home-status';
  statusPill.dataset.tone = status.tone;
  statusPill.textContent = status.label;

  titleRow.append(titleEl, statusPill);

  const roundMeta = document.createElement('p');
  roundMeta.className = 'daily-home-card-round';
  if (pack) {
    const metaParts = [pack.label ?? pack.id];
    if (Number.isInteger(pack.difficulty)) {
      metaParts.push(`Difficulty ${pack.difficulty}/5`);
    }
    roundMeta.textContent = metaParts.join(' · ');
  } else {
    roundMeta.textContent = 'No rounds available';
  }

  headingWrap.append(titleRow, roundMeta);
  topRow.append(iconBox, headingWrap);

  const promptEl = document.createElement('p');
  promptEl.className = 'daily-home-card-prompt';
  promptEl.textContent = puzzle.rolePrompt ?? '';

  const actionsEl = document.createElement('div');
  actionsEl.className = 'daily-home-card-actions';

  const playBtn = document.createElement('button');
  playBtn.type = 'button';
  playBtn.className = isMixCard
    ? 'daily-btn daily-btn-primary daily-home-play-btn'
    : 'daily-btn daily-home-play-btn';
  playBtn.textContent = isMixCard ? "Play Today's Round" : 'Play Round';
  if (status.tone === 'progress') playBtn.textContent = 'Resume Round';
  if (status.tone === 'attempted') playBtn.textContent = 'Try Again';
  if (status.tone === 'solved') playBtn.textContent = 'View Round';
  playBtn.dataset.puzzleSlug = puzzle.slug;
  if (pack?.id) {
    playBtn.dataset.packId = pack.id;
  } else {
    playBtn.disabled = true;
  }
  playBtn.addEventListener('click', () => {
    if (pack?.id && typeof onLaunchPuzzle === 'function') {
      onLaunchPuzzle(puzzle.slug, pack.id);
    }
  });
  actionsEl.append(playBtn);

  const packs = Array.isArray(puzzle.packs) ? puzzle.packs.filter((p) => p && p.id) : [];
  const displayedPacks = review ? packs : dailyWindow.extraPacks;
  if (packs.length > 1 && displayedPacks.length > 0) {
    const moreDetails = document.createElement('details');
    moreDetails.className = 'daily-home-more-rounds';

    const moreSummary = document.createElement('summary');
    moreSummary.className = 'daily-home-more-summary';
    if (review) {
      moreSummary.textContent = `All Rounds · Review (${displayedPacks.length})`;
    } else if (dailyWindow.hiddenCount > 0) {
      moreSummary.textContent = `More Rounds Today (${displayedPacks.length + 1} of ${dailyWindow.totalAvailable})`;
    } else {
      moreSummary.textContent = `More Rounds (${dailyWindow.totalAvailable})`;
    }

    const roundsList = document.createElement('div');
    roundsList.className = 'daily-home-rounds-list';

    for (const candidatePack of displayedPacks) {
      const roundBtn = document.createElement('button');
      roundBtn.type = 'button';
      roundBtn.className = 'daily-btn daily-home-round-btn';
      roundBtn.dataset.puzzleSlug = puzzle.slug;
      roundBtn.dataset.packId = candidatePack.id;
      const roundStatus = describePackStatus(puzzle, candidatePack, profile);
      const labelSpan = document.createElement('span');
      labelSpan.className = 'daily-home-round-label';
      labelSpan.textContent = candidatePack.label ?? candidatePack.id;
      const metaSpan = document.createElement('span');
      metaSpan.className = 'daily-home-round-status';
      metaSpan.textContent = Number.isInteger(candidatePack.difficulty)
        ? `Diff ${candidatePack.difficulty}/5 · ${roundStatus.label}`
        : roundStatus.label;
      roundBtn.append(labelSpan, metaSpan);
      roundBtn.addEventListener('click', () => {
        if (typeof onLaunchPuzzle === 'function') {
          onLaunchPuzzle(puzzle.slug, candidatePack.id);
        }
      });
      roundsList.append(roundBtn);
    }

    moreDetails.append(moreSummary, roundsList);
    if (!review && dailyWindow.hiddenCount > 0) {
      const unlockNote = document.createElement('p');
      unlockNote.className = 'daily-home-rounds-note';
      unlockNote.textContent = 'Fresh rounds unlock tomorrow.';
      moreDetails.append(unlockNote);
    }
    actionsEl.append(moreDetails);
  }

  card.append(topRow, promptEl, actionsEl);
  return card;
}

/**
 * Renders the shared Daily Cyber Puzzles Home Page into `container` (#daily-playfield).
 */
export function renderDailyHome({
  container,
  puzzles = [],
  assignments = [],
  profile = {},
  activeDateKey,
  actualTodayKey,
  review = false,
  sanitizeSvgIntoSlot = null,
  onSelectDate = null,
  onLaunchPuzzle = null,
} = {}) {
  if (!container) throw new TypeError('renderDailyHome requires a container element');

  container.innerHTML = '';

  const home = document.createElement('div');
  home.id = 'daily-home';
  home.className = 'daily-home';

  const isSimulated = Boolean(activeDateKey && actualTodayKey && activeDateKey !== actualTodayKey);

  // 1. Pretend-Day Preview Stepper
  const stepper = document.createElement('section');
  stepper.id = 'daily-day-stepper';
  stepper.className = 'daily-day-stepper';
  stepper.setAttribute('aria-label', 'Preview date rotation');

  const stepperInfo = document.createElement('div');
  stepperInfo.className = 'daily-day-info';

  const dayLabel = document.createElement('div');
  dayLabel.id = 'daily-day-label';
  dayLabel.className = 'daily-day-label';

  const dateText = document.createElement('span');
  dateText.className = 'daily-day-date';
  dateText.textContent = activeDateKey;
  dayLabel.append(dateText);

  if (isSimulated) {
    const simBadge = document.createElement('span');
    simBadge.className = 'daily-day-sim-badge';
    simBadge.textContent = 'Simulated';
    dayLabel.append(simBadge);
  }

  const stepperCaption = document.createElement('p');
  stepperCaption.className = 'daily-day-caption';
  stepperCaption.textContent = 'Preview another day';

  stepperInfo.append(dayLabel, stepperCaption);

  const stepperControls = document.createElement('div');
  stepperControls.className = 'daily-day-controls';

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.id = 'daily-day-prev';
  prevBtn.className = 'daily-btn daily-day-btn';
  prevBtn.textContent = '← Prev Day';
  prevBtn.addEventListener('click', () => {
    if (typeof onSelectDate === 'function') {
      onSelectDate(shiftDateKey(activeDateKey, -1));
    }
  });

  const todayBtn = document.createElement('button');
  todayBtn.type = 'button';
  todayBtn.id = 'daily-day-today';
  todayBtn.className = 'daily-btn daily-day-btn';
  todayBtn.textContent = 'Today';
  todayBtn.setAttribute('aria-pressed', String(!isSimulated));
  todayBtn.addEventListener('click', () => {
    if (typeof onSelectDate === 'function') {
      onSelectDate(actualTodayKey);
    }
  });

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.id = 'daily-day-next';
  nextBtn.className = 'daily-btn daily-day-btn';
  nextBtn.textContent = 'Next Day →';
  nextBtn.addEventListener('click', () => {
    if (typeof onSelectDate === 'function') {
      onSelectDate(shiftDateKey(activeDateKey, 1));
    }
  });

  stepperControls.append(prevBtn, todayBtn, nextBtn);
  stepper.append(stepperInfo, stepperControls);

  // 2. Today's Daily Mix (<= 3 live puzzles)
  const allPuzzles = Array.isArray(puzzles) ? puzzles : [];
  const livePuzzles = allPuzzles.filter((p) => p && (p.status ?? 'live') === 'live');
  const mix = selectDailyMix(livePuzzles, activeDateKey, { mixSize: 3 });
  const mixSlugSet = new Set(mix.map((p) => p.slug));

  const mixSection = document.createElement('section');
  mixSection.id = 'daily-home-mix';
  mixSection.className = 'daily-home-section';
  mixSection.setAttribute('aria-labelledby', 'daily-home-mix-heading');

  const mixHeader = document.createElement('div');
  mixHeader.className = 'daily-home-section-head';

  const mixHeading = document.createElement('h2');
  mixHeading.id = 'daily-home-mix-heading';
  mixHeading.className = 'daily-home-section-title';
  mixHeading.textContent = isSimulated ? `Daily Mix for ${activeDateKey}` : "Today's Daily Mix";

  const mixSub = document.createElement('p');
  mixSub.className = 'daily-home-section-sub';
  mixSub.textContent = 'Pick any challenge. Each round takes a few minutes.';

  mixHeader.append(mixHeading, mixSub);

  const mixGrid = document.createElement('div');
  mixGrid.className = 'daily-home-grid';
  let solvedMixCount = 0;
  for (const puzzle of mix) {
    const card = buildPuzzleCard(puzzle, {
      allPuzzles,
      activeDateKey,
      profile,
      isMixCard: true,
      review: Boolean(review),
      sanitizeSvgIntoSlot,
      onLaunchPuzzle,
    });
    if (card.dataset.state === 'solved') solvedMixCount += 1;
    mixGrid.append(card);
  }
  mixSection.append(mixHeader, stepper, mixGrid);
  if (mix.length > 0) {
    home.append(mixSection);
    if (solvedMixCount === mix.length) {
      const dispatchRibbon = buildHubDispatchRibbon({
        activeDateKey,
        solvedCount: solvedMixCount,
        totalCount: mix.length,
      });
      if (dispatchRibbon) home.append(dispatchRibbon);
    }
  } else {
    home.append(stepper);
  }

  // 3. More Puzzles in the Lab (resting live puzzles, or drafts in review-only fixtures)
  const restingLive = livePuzzles.filter((p) => !mixSlugSet.has(p.slug));
  const labPuzzles = restingLive.length > 0
    ? restingLive
    : (mix.length === 0 ? allPuzzles : []);

  if (labPuzzles.length > 0) {
    const labSection = document.createElement('section');
    labSection.id = 'daily-home-lab';
    labSection.className = 'daily-home-section';
    labSection.setAttribute('aria-labelledby', 'daily-home-lab-heading');

    const labHeader = document.createElement('div');
    labHeader.className = 'daily-home-section-head';

    const labHeading = document.createElement('h2');
    labHeading.id = 'daily-home-lab-heading';
    labHeading.className = 'daily-home-section-title';
    labHeading.textContent = restingLive.length > 0 ? 'More Puzzles in the Lab' : 'Draft Puzzles (Review)';

    const labSub = document.createElement('p');
    labSub.className = 'daily-home-section-sub';
    labSub.textContent = restingLive.length > 0
      ? "Resting from today's mix — still open to play anytime."
      : 'Previewing draft entries available in review mode.';

    labHeader.append(labHeading, labSub);

    const labGrid = document.createElement('div');
    labGrid.className = 'daily-home-grid';
    for (const puzzle of labPuzzles) {
      labGrid.append(
        buildPuzzleCard(puzzle, {
          allPuzzles,
          activeDateKey,
          profile,
          isMixCard: false,
          review: Boolean(review),
          sanitizeSvgIntoSlot,
          onLaunchPuzzle,
        }),
      );
    }

    labSection.append(labHeader, labGrid);
    home.append(labSection);
  }

  if (mix.length > 0 && solvedMixCount < mix.length) {
    home.append(buildHubQuietPrompt({ activeDateKey }));
  }

  // 4. Preview Leaderboard
  const lbSection = document.createElement('section');
  lbSection.id = 'daily-home-leaderboard';
  lbSection.className = 'daily-home-section daily-home-leaderboard';
  lbSection.setAttribute('aria-labelledby', 'daily-home-leaderboard-heading');

  const lbHeader = document.createElement('div');
  lbHeader.className = 'daily-home-section-head';

  const lbHeading = document.createElement('h2');
  lbHeading.id = 'daily-home-leaderboard-heading';
  lbHeading.className = 'daily-home-section-title';
  lbHeading.textContent = 'Preview Leaderboard';

  const lbCaption = document.createElement('p');
  lbCaption.className = 'daily-home-leaderboard-caption';
  lbCaption.textContent =
    'Preview Leaderboard (Sample Cohort + Your Device Scores) — scores stay on this device until the shared sheet backend connects.';

  lbHeader.append(lbHeading, lbCaption);

  const rows = buildPreviewLeaderboard(profile, allPuzzles, assignments);
  const list = document.createElement('ol');
  list.className = 'daily-leaderboard-list';

  for (const row of rows) {
    const item = document.createElement('li');
    item.className = row.isSelf ? 'daily-leaderboard-row daily-leaderboard-row--self' : 'daily-leaderboard-row';
    if (row.isSelf) {
      item.dataset.self = 'true';
    }

    const rankEl = document.createElement('span');
    rankEl.className = 'daily-lb-rank';
    rankEl.textContent = `#${row.rank}`;

    const handleWrap = document.createElement('span');
    handleWrap.className = 'daily-lb-handle';
    const handleText = document.createElement('span');
    handleText.textContent = row.handle;
    handleWrap.append(handleText);
    if (row.isSelf) {
      const youBadge = document.createElement('span');
      youBadge.className = 'daily-lb-you-badge';
      youBadge.textContent = '(You)';
      handleWrap.append(youBadge);
    }

    const solvedEl = document.createElement('span');
    solvedEl.className = 'daily-lb-stat';
    solvedEl.textContent = `${row.solvedCount} solved`;

    const parEl = document.createElement('span');
    parEl.className = 'daily-lb-stat';
    parEl.textContent = `${row.onParCount} on par`;

    const pointsEl = document.createElement('span');
    pointsEl.className = 'daily-lb-points';
    pointsEl.textContent = `${row.points} pts`;

    item.append(rankEl, handleWrap, solvedEl, parEl, pointsEl);
    list.append(item);
  }

  lbSection.append(lbHeader, list);
  home.append(lbSection);

  instrumentCards(home);
  container.append(home);
  return home;
}
