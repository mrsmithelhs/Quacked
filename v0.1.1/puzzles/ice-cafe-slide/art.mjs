const GOLD = '#ffcf41';
const ICE = '#7cfbff';
const PINK = '#ff638f';
const MINT = '#52ffc0';
const INK = '#071629';
const WHITE = '#f6ffff';
const wave = (x) => Math.sin(Math.PI * x);

export const puzzleArt = Object.freeze({
  boardSelector: '.ic-rink',

  cartridgeScene(c, t, kit) {
    const { box, ray, glow, star, disc, local, shape, gradient, ease } = kit;
    c.fillStyle = gradient(c, 0, 144, '#0c233f', '#1a496e');
    c.fillRect(0, 0, 360, 144);

    // Espresso-walnut counter frame & beveled glacial ice slab
    box(c, 22, 12, 316, 120, 14, '#472a1c', '#8f5d3e', 2.4);
    box(c, 32, 20, 296, 104, 9, '#b5e3f7', '#e6f9ff', 2);

    // Ice tile bevel grid lines
    for (let x = 76; x < 316; x += 48) ray(c, x, 22, x, 122, '#ffffff7a', 1.2);
    for (let y = 52; y < 120; y += 34) ray(c, 34, y, 326, y, '#ffffff7a', 1.2);

    // S-curve ice-skate ribbon
    const u = ease(t * 1.25);
    c.save();
    c.strokeStyle = '#ffffff';
    c.lineWidth = 6;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.globalAlpha = 0.78;
    c.beginPath();
    c.moveTo(64, 98);
    c.lineTo(156, 98);
    c.lineTo(156, 46);
    c.lineTo(278, 46);
    c.stroke();
    c.strokeStyle = ICE;
    c.lineWidth = 2.4;
    c.stroke();
    c.restore();

    // Coral rubber stopper pawns
    for (const [px, py] of [[186, 98], [156, 28]]) {
      const bump = Math.max(0, wave(t * 2)) * 2.5;
      glow(c, px, py, 18, PINK);
      disc(c, px + bump, py, 12, '#ef4444', '#6b1224', 2.6);
      disc(c, px - 3 + bump, py - 3, 3.4, '#ffcdd6');
    }

    // Golden shortbread star coaster & serving mat
    glow(c, 156, 46, 22 + wave(t) * 8, GOLD);
    star(c, 156, 46, 14 + wave(t) * 3, GOLD);
    disc(c, 286, 46, 16, '#633c24', MINT, 2.5);
    disc(c, 286, 46, 10, null, GOLD, 1.4);

    // Sliding slate-navy cocoa mug following the S-track on hover
    let mx = 64;
    let my = 98;
    if (u < 0.36) {
      mx = 64 + (156 - 64) * (u / 0.36);
    } else if (u < 0.62) {
      mx = 156;
      my = 98 - (98 - 46) * ((u - 0.36) / 0.26);
    } else {
      mx = 156 + (286 - 156) * ((u - 0.62) / 0.38);
      my = 46;
    }

    local(c, mx, my, 1, 0, () => {
      glow(c, 0, 0, 22, ICE);
      box(c, -15, -13, 28, 25, 6, '#1a3860', INK, 2.6);
      shape(c, 'M13 -6 C21 -6 21 6 13 6', null, '#1a3860', 4);
      disc(c, -1, -9, 9, '#d9a16c', '#7c4c27', 1.4);
      // Rising cocoa steam
      shape(c, `M-5 -15 Q${-3 + wave(t) * 4} -23 -6 -28 M3 -15 Q${5 - wave(t) * 4} -23 2 -28`, null, WHITE, 2);
    });
  },

  measureVictory(board, { center }) {
    const mugEl = board.querySelector('.ic-mug-token');
    const mug = mugEl ? center(mugEl) : center(board);
    const stars = [...board.querySelectorAll('.ic-star-coaster')].map((el) => center(el));
    const pegs = [...board.querySelectorAll('.ic-peg-pawn')].map((el) => center(el));
    return { mug, stars, pegs };
  },

  victoryScene(c, s, t, kit) {
    const { glow, star, disc, shape, alpha, sparks, step, arc } = kit;
    const mug = s.mug ?? s.customData?.mug ?? s.board;
    const stars = s.stars ?? s.customData?.stars ?? [];

    // Sequential golden glow pulses on every collected star coaster
    stars.forEach((pt, idx) => {
      const start = idx * 0.12;
      const u = step(t, start, start + 0.45);
      if (u <= 0 || u >= 1) return;
      glow(c, pt.x, pt.y, 44 * arc(u), GOLD);
      disc(c, pt.x, pt.y, 12 + u * 34, null, GOLD, 3);
      star(c, pt.x, pt.y, 16 * arc(u), WHITE);
    });

    // Warm rising cocoa steam spirals + serving-mat lock ring from docked mug
    alpha(c, arc(t), () => {
      glow(c, mug.x, mug.y, 64 * step(t, 0, 0.5), MINT);
      disc(c, mug.x, mug.y, 18 + step(t, 0, 0.7) * 42, null, ICE, 3);
      for (const offset of [-14, 0, 14]) {
        const rise = step(t, 0.05, 0.85) * 68;
        const sway = Math.sin(t * 14 + offset) * 9;
        shape(
          c,
          `M${mug.x + offset} ${mug.y - 12} Q${mug.x + offset + sway} ${mug.y - 12 - rise * 0.5} ${mug.x + offset - sway * 0.6} ${mug.y - 12 - rise}`,
          null,
          '#fff6d1cc',
          3.4,
        );
      }
    });

    sparks(c, mug.x, mug.y, t * 1.4, 86, GOLD);
    sparks(c, mug.x, mug.y, (t - 0.16) * 1.45, 70, ICE);
  },

  victorySound(note) {
    // Crisp ceramic clink + warm cafe chord (note signature: t, hz, len, end, type, gain)
    note(0, 1180, 0.09, 1420, 'sine', 0.07);
    [523, 659, 784, 1046].forEach((freq, i) => {
      note(0.06 + i * 0.065, freq, 0.36, freq, 'triangle', 0.08);
    });
  },
});

export default puzzleArt;
