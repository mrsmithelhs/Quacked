const GOLD = '#ffcf41';
const ICE = '#7cfbff';
const PINK = '#ff638f';
const MINT = '#52ffc0';
const INK = '#071629';
const WHITE = '#f6ffff';
const wave = (x) => Math.sin(Math.PI * x);

export const puzzleArt = Object.freeze({
  boardSelector: '.sbm-mobile-svg',

  cartridgeScene(c, t, kit) {
    const { ray, glow, star, disc, local, shape, label, gradient } = kit;
    c.fillStyle = gradient(c, 0, 144, '#16355c', '#578fb8');
    c.fillRect(0, 0, 360, 144);

    // Drifting paper-cut observatory clouds
    const drift = wave(t) * 14;
    shape(c, `M${-10 + drift} 116 Q42 86 98 102 Q150 78 214 100 Q276 82 370 112 V148 H-10 Z`, '#c9e4f533');
    shape(c, `M${16 - drift * 0.7} 130 Q90 104 166 118 Q242 98 360 124 V148 H0 Z`, '#e8f6ff28');

    // Ceiling suspension wire
    ray(c, 180, 0, 180, 26, '#e2f4ff', 2.4);

    const swayRoot = Math.sin(t * Math.PI * 2) * 0.14;
    const swayChild = -Math.sin(t * Math.PI * 2 + 0.6) * 0.18;

    local(c, 180, 28, 1, swayRoot, () => {
      // Main crossbar
      ray(c, -108, 0, 108, 0, INK, 7);
      ray(c, -108, 0, 108, 0, '#7cb2d6', 3.5);
      // Leverage notches
      for (const nx of [-84, -42, 42, 84]) {
        ray(c, nx, -5, nx, 5, GOLD, 2);
      }
      glow(c, 0, 0, 18, GOLD);
      disc(c, 0, 0, 7, GOLD, INK, 2.5);

      // Left weight (counter-rotated plumb golden orb)
      local(c, -84, 0, 1, -swayRoot, () => {
        ray(c, 0, 0, 0, 42, '#d6eeff', 2);
        glow(c, 0, 56, 22, GOLD);
        disc(c, 0, 56, 17, GOLD, INK, 3);
        label(c, '6', 0, 56, 15, INK);
      });

      // Right nested sub-beam
      local(c, 84, 0, 1, -swayRoot, () => {
        ray(c, 0, 0, 0, 30, '#d6eeff', 2);
        local(c, 0, 32, 1, swayChild, () => {
          ray(c, -52, 0, 52, 0, INK, 5.5);
          ray(c, -52, 0, 52, 0, ICE, 2.5);
          disc(c, 0, 0, 5.5, MINT, INK, 2);

          local(c, -40, 0, 1, -swayChild, () => {
            ray(c, 0, 0, 0, 28, '#d6eeff', 1.8);
            shape(c, 'M0 24 L15 39 L0 54 L-15 39 Z', PINK, INK, 2.6);
            label(c, '4', 0, 39, 13, WHITE);
          });

          local(c, 40, 0, 1, -swayChild, () => {
            ray(c, 0, 0, 0, 26, '#d6eeff', 1.8);
            shape(c, 'M0 24 L15 50 L-15 50 Z', '#1a3a66', ICE, 2.4);
            label(c, '2', 0, 42, 12, WHITE);
          });
        });
      });
    });

    star(c, 58, 28, 6 + wave(t) * 4, '#fff4b3');
    star(c, 308, 34, 5 + wave(t + 0.3) * 4, ICE);
  },

  measureVictory(board, { center }) {
    const fulcrums = [...board.querySelectorAll('.sbm-fulcrum')].map((el) => center(el));
    const weights = [...board.querySelectorAll('.sbm-placed-ornament')].map((el) => center(el));
    return { fulcrums, weights };
  },

  victoryScene(c, s, t, kit) {
    const { glow, star, disc, alpha, sparks, step, arc } = kit;
    const fulcrums = s.customData?.fulcrums ?? [s.board];
    const weights = s.customData?.weights ?? [];

    // Top-down equilibrium ripple rings cascading down every fulcrum
    fulcrums.forEach((pt, idx) => {
      const start = idx * 0.12;
      const u = step(t, start, start + 0.45);
      if (u <= 0 || u >= 1) return;
      const r = 12 + u * 54;
      alpha(c, 1 - u, () => {
        disc(c, pt.x, pt.y, r, null, idx === 0 ? GOLD : MINT, 3.5);
        glow(c, pt.x, pt.y, 34 * arc(u), GOLD);
      });
      star(c, pt.x, pt.y, 16 * arc(u), WHITE);
    });

    // Specular glints catching each suspended enameled ornament
    weights.forEach((pt, idx) => {
      const u = step(t, 0.2 + idx * 0.05, 0.62 + idx * 0.05);
      if (u <= 0 || u >= 1) return;
      star(c, pt.x, pt.y - 10, 12 * arc(u), idx % 2 === 0 ? GOLD : ICE);
    });

    if (fulcrums[0]) {
      sparks(c, fulcrums[0].x, fulcrums[0].y, (t - 0.1) * 1.4, 88, GOLD);
    }
  },

  victorySound(note) {
    // Crisp brass glockenspiel harmonic lock
    [587, 740, 880, 1175].forEach((freq, i) => {
      note(i * 0.08, freq, 0.42, freq, 'sine', 0.06);
    });
  },
});

export default puzzleArt;
