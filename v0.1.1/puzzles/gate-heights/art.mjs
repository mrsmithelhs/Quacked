const ICE = '#7cfbff';
const GOLD = '#ffcf41';
const PINK = '#ff638f';
const MINT = '#52ffc0';
const INK = '#071629';
const WHITE = '#f6ffff';
const wave = (x) => Math.sin(Math.PI * x);

export const puzzleArt = Object.freeze({
  boardSelector: '.gh-board',

  cartridgeScene(c, t, kit) {
    const { box, ray, glow, star, disc, local, gradient, shape, label, duck, tau } = kit;
    c.fillStyle = gradient(c, 0, 144, '#0f1640', '#48358a', '#9c4e97');
    c.fillRect(0, 0, 360, 144);
    glow(c, 198, 94, 118, '#ff7da1');

    // Sunset synth disc + horizon scanlines
    disc(c, 198, 90, 50, gradient(c, 40, 138, '#ffe79e', '#ff707e', '#df4f98'));
    for (let i = 0; i < 7; i += 1) {
      const y = 73 + i * 7;
      const half = Math.sqrt(Math.max(0, 50 ** 2 - (y - 90) ** 2));
      ray(c, 198 - half, y, 198 + half, y, '#8f3f88', 1 + i * 0.4);
    }

    // Background distant skyline silhouette
    for (let i = 0; i < 24; i += 1) {
      const x = i * 15;
      const y = 66 + ((i * 37) % 44);
      box(c, x, y, 16, 86, 1, '#2a2a61');
    }

    // 4 illuminated telescoping hero towers (2F, 4F, 1F, 3F)
    const palette = [ICE, PINK, GOLD, MINT];
    [2, 4, 1, 3].forEach((floors, i) => {
      const col = palette[i];
      const x = 86 + i * 58;
      const lift = wave(t) * Math.sin(t * tau - i * 0.9) * 10;
      const y = 124 - floors * 22 - lift;
      local(c, x, y, 1, 0, () => {
        shape(c, 'M-2 4 L9 -4 H41 L32 4 Z', WHITE, col, 2);
        shape(c, 'M32 4 L41 -4 V120 L32 128 Z', '#0f1d3e', col, 1.4);
        box(c, 0, 4, 32, 126, 0, '#102854', col, 1.5);
        for (let k = 0; k < floors; k += 1) {
          for (let j = 0; j < 3; j += 1) {
            box(c, 5 + j * 8.5, 10 + k * 21, 5.5, 11, 1, j === 1 && k % 2 ? '#ffe58f' : col);
          }
        }
        glow(c, 16, 2, 22, col);
      });
    });

    // Skyline ledge + perched Rooftop Surveyor Duck on left edge
    box(c, 0, 126, 360, 18, 0, '#071732');
    ray(c, 0, 126, 360, 126, ICE, 2);
    local(c, 48, 108, 0.56, 0, () => {
      duck(c, { turn: 0.9, flap: wave(t * 2) * 0.6, tilt: -0.08 * wave(t) });
    });

    label(c, '<', 137, 72, 21, WHITE);
    label(c, '>', 195, 92, 21, WHITE);
    label(c, '<', 253, 92, 21, WHITE);
    star(c, 52, 28, 6 + wave(t) * 4, '#fff4b3');
    star(c, 316, 24, 5 + wave(t + 0.3) * 4, ICE);
  },

  measureVictory(board, { center }) {
    const towers = [...board.querySelectorAll('.gh-cell')].map((el) => {
      const pos = center(el);
      const level = Number(el.querySelector('.gh-bar')?.dataset?.level ?? 1) || 1;
      return { ...pos, level };
    });
    const maxLevel = Math.max(1, ...towers.map((item) => item.level));
    return { towers, maxLevel };
  },

  victoryScene(c, s, t, kit) {
    const { glow, star, ray, disc, alpha, sparks, step, arc, mix } = kit;
    const towers = s.towers ?? [];
    const maxLevel = s.maxLevel ?? 4;
    const b = s.board;

    // Sweeping twilight rooftop searchlights across the solved skyline
    alpha(c, arc(t) * 0.65, () => {
      const sweep = mix(-0.45, 0.45, step(t, 0, 0.85));
      for (const side of [-1, 1]) {
        const bx = b.x + side * b.width * 0.44;
        const by = b.y + b.height * 0.48;
        const angle = -Math.PI / 2 + side * 0.22 + sweep * side;
        const tx = bx + Math.cos(angle) * b.height * 1.15;
        const ty = by + Math.sin(angle) * b.height * 1.15;
        ray(c, bx, by, tx, ty, side < 0 ? '#7cfbff55' : '#ffcf4155', 22);
        ray(c, bx, by, tx, ty, '#ffffff88', 4);
      }
    });

    // Cascading 1F -> NF tower illumination wave strictly from visible heights
    const tierColors = [ICE, MINT, '#60a5fa', PINK, GOLD];
    for (const tw of towers) {
      const start = ((tw.level - 1) / Math.max(1, maxLevel)) * 0.48;
      const u = step(t, start, start + 0.38);
      if (u <= 0 || u >= 1) continue;
      const col = tierColors[(tw.level - 1) % tierColors.length];
      const pulse = arc(u);
      glow(c, tw.x, tw.y - tw.level * 3, 28 * pulse, col);
      disc(c, tw.x, tw.y - tw.level * 3, 8 + u * 18, null, col, 2.4);
      star(c, tw.x, tw.y - tw.level * 4 - 6, 11 * pulse, WHITE);
    }

    sparks(c, b.x, b.y - b.height * 0.12, (t - 0.12) * 1.4, 88, GOLD);
  },

  victorySound(note) {
    // Ascending synth skyline chord (1F -> 5F)
    [440, 554, 659, 880, 1109].forEach((freq, i) => {
      note(i * 0.065, freq, 0.36, freq, 'triangle', 0.06);
    });
  },
});

export default puzzleArt;
