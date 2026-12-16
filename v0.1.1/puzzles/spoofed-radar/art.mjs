const ICE = '#7cfbff';
const GOLD = '#ffcf41';
const PINK = '#ff638f';
const MINT = '#52ffc0';
const INK = '#071629';
const WHITE = '#f6ffff';
const wave = (x) => Math.sin(Math.PI * x);

export const puzzleArt = Object.freeze({
  boardSelector: '.sr-scope-frame',

  cartridgeScene(c, t, kit) {
    const { box, ray, glow, star, disc, local, gradient, label, tau } = kit;
    c.fillStyle = gradient(c, 0, 144, '#03151c', '#072b36', '#0a3a46');
    c.fillRect(0, 0, 360, 144);

    // Tactical phosphor scope rings + crosshair axes
    const cx = 180;
    const cy = 72;
    glow(c, cx, cy, 74, '#0d9488');
    [56, 38, 20].forEach((r) => disc(c, cx, cy, r, null, '#22d3ee44', 1.2));
    ray(c, cx - 64, cy, cx + 64, cy, '#22d3ee38', 1);
    ray(c, cx, cy - 64, cx, cy + 64, '#22d3ee38', 1);

    // Honest converging triangulation rays from 3 perimeter stations (neutral numerals)
    const target = [cx + 14, cy - 10];
    const honest = [
      [82, 34, ICE, '1'],
      [278, 34, MINT, '2'],
      [86, 112, GOLD, '3'],
    ];
    for (const [sx, sy, col, id] of honest) {
      ray(c, sx, sy, target[0], target[1], `${col}88`, 2.2);
      disc(c, sx, sy, 9, '#072230', col, 2);
      label(c, id, sx, sy + 1, 10, col);
    }

    // Spoofed outlier station emitting a glitchy fractured echo to the wrong corner
    const liar = [278, 112];
    const ghost = [cx - 32, cy + 20];
    c.save();
    c.setLineDash([4, 4]);
    ray(c, liar[0], liar[1], ghost[0], ghost[1], `${PINK}aa`, 2);
    c.restore();
    disc(c, liar[0], liar[1], 9, '#330c1a', PINK, 2);
    label(c, '?', liar[0], liar[1] + 1, 10, PINK);
    const jitter = Math.sin(t * tau * 3) * 2.5;
    ray(c, ghost[0] - 8 + jitter, ghost[1] - 5, ghost[0] + 8 + jitter, ghost[1] + 5, PINK, 2);
    ray(c, ghost[0] + 8 - jitter, ghost[1] - 5, ghost[0] - 8 - jitter, ghost[1] + 5, PINK, 2);

    // Sweeping phosphor wedge + glowing converged beacon lock
    const ang = -0.6 + t * tau;
    c.save();
    c.translate(cx, cy);
    c.beginPath();
    c.moveTo(0, 0);
    c.arc(0, 0, 56, ang - 0.35, ang);
    c.closePath();
    c.fillStyle = 'rgba(82, 255, 192, 0.16)';
    c.fill();
    c.restore();

    local(c, target[0], target[1], 1, 0, () => {
      const p = 1 + wave(t * 2) * 0.25;
      glow(c, 0, 0, 22 * p, MINT);
      disc(c, 0, 0, 8 * p, null, MINT, 2);
      disc(c, 0, 0, 4, WHITE, MINT, 1.5);
    });

    box(c, 16, 16, 42, 16, 5, '#071b26', '#22d3ee55', 1);
    label(c, '3 OK', 37, 24, 9, MINT);
    box(c, 302, 16, 42, 16, 5, '#2b0d17', '#ff638f66', 1);
    label(c, '1 LIE', 323, 24, 9, PINK);
    star(c, target[0] + 10, target[1] - 12, 5 + wave(t) * 3, GOLD);
  },

  measureVictory(board, { center }) {
    const lockedEl = board.querySelector('.sr-cell[data-selected="true"], .sr-cell.is-selected');
    const locked = lockedEl ? center(lockedEl) : null;
    const frame = center(board);
    return { locked, frame };
  },

  victoryScene(c, s, t, kit) {
    const { glow, star, ray, disc, alpha, sparks, step, arc, mix } = kit;
    const b = s.board;
    const lock = s.locked ?? { x: b.x, y: b.y };

    // Honest station triangulation beams converging brightly onto the pinpointed sector
    const corners = [
      [b.x - b.width * 0.44, b.y - b.height * 0.42, ICE],
      [b.x + b.width * 0.44, b.y - b.height * 0.42, MINT],
      [b.x - b.width * 0.44, b.y + b.height * 0.42, GOLD],
    ];
    const uBeam = step(t, 0, 0.72);
    if (uBeam > 0 && uBeam < 1) {
      alpha(c, arc(uBeam) * 0.88, () => {
        for (const [sx, sy, col] of corners) {
          const ex = mix(sx, lock.x, Math.min(1, uBeam * 1.45));
          const ey = mix(sy, lock.y, Math.min(1, uBeam * 1.45));
          ray(c, sx, sy, ex, ey, col, 3.2);
          glow(c, sx, sy, 18, col);
        }
      });
    }

    // Dissolving spoofed liar echo fracture ring off to perimeter
    const uLiar = step(t, 0.08, 0.65);
    if (uLiar > 0 && uLiar < 1) {
      alpha(c, (1 - uLiar) * 0.75, () => {
        const lx = b.x + b.width * 0.36;
        const ly = b.y + b.height * 0.36;
        const spread = uLiar * 26;
        ray(c, lx - 10 - spread, ly - 8 - spread, lx + 4 - spread, ly + 4 - spread, PINK, 2.5);
        ray(c, lx + 10 + spread, ly - 8 - spread, lx - 4 + spread, ly + 4 - spread, PINK, 2.5);
        ray(c, lx - 8 - spread, ly + 10 + spread, lx + 6 - spread, ly - 2 + spread, PINK, 2.5);
      });
    }

    // Locked sector radar ping rings + star flash
    const uRing = step(t, 0.14, 0.82);
    if (uRing > 0 && uRing < 1) {
      glow(c, lock.x, lock.y, 42 * arc(uRing), MINT);
      disc(c, lock.x, lock.y, mix(10, 64, uRing), null, MINT, 3);
      star(c, lock.x, lock.y, 16 * arc(uRing), WHITE);
    }

    sparks(c, lock.x, lock.y, (t - 0.16) * 1.4, 86, ICE);
  },

  victorySound(note) {
    // Crisp sonar triangulation lock + confirmation triad
    note(0.0, 587, 0.14, 880, 'sine', 0.065);
    note(0.08, 784, 0.16, 784, 'triangle', 0.055);
    note(0.16, 1175, 0.38, 1175, 'sine', 0.06);
  },
});

export default puzzleArt;
