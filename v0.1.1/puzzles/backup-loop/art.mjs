const ICE = '#7cfbff';
const GOLD = '#ffcf41';
const PINK = '#ff638f';
const MINT = '#52ffc0';
const INK = '#071629';
const WHITE = '#f6ffff';
const wave = (x) => Math.sin(Math.PI * x);

export const puzzleArt = Object.freeze({
  boardSelector: '.bl-board',

  cartridgeScene(c, t, kit) {
    const { box, ray, glow, star, disc, local, gradient, shape, tau } = kit;
    c.fillStyle = gradient(c, 0, 144, '#081b2e', '#11304f', '#1c4660');
    c.fillRect(0, 0, 360, 144);

    // Festival dusk lawn grid
    for (let x = 20; x < 360; x += 28) ray(c, x, 0, x, 144, '#21547844', 1);
    for (let y = 16; y < 144; y += 26) ray(c, 0, y, 360, y, '#21547844', 1);

    // Closed festival backup ring loop (rounded loop path)
    const pts = [
      [78, 34], [180, 26], [282, 34], [304, 74], [282, 114], [180, 120], [78, 114], [56, 74],
    ];
    c.save();
    c.beginPath();
    pts.forEach(([px, py], i) => (i === 0 ? c.moveTo(px, py) : c.lineTo(px, py)));
    c.closePath();
    c.strokeStyle = '#0d9488';
    c.lineWidth = 7;
    c.lineJoin = 'round';
    c.stroke();
    c.strokeStyle = MINT;
    c.lineWidth = 2.4;
    c.stroke();
    c.restore();

    // Warm string-light bulbs around the loop
    for (let i = 0; i < pts.length; i += 1) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const mx = (a[0] + b[0]) * 0.5;
      const my = (a[1] + b[1]) * 0.5;
      glow(c, mx, my, 12, GOLD);
      disc(c, mx, my, 3.2, '#fef08a', '#92400e', 0.9);
    }

    // Dual counter-propagating current pulses (cyan CW + gold CCW)
    const sampleRing = (u) => {
      const idx = ((u % 1) + 1) % 1 * pts.length;
      const i0 = Math.floor(idx);
      const frac = idx - i0;
      const p0 = pts[i0];
      const p1 = pts[(i0 + 1) % pts.length];
      return [p0[0] + (p1[0] - p0[0]) * frac, p0[1] + (p1[1] - p0[1]) * frac];
    };
    for (let k = 0; k < 2; k += 1) {
      const [cx, cy] = sampleRing(t + k * 0.5);
      glow(c, cx, cy, 18, ICE);
      disc(c, cx, cy, 4.8, WHITE, ICE, 1.8);
      const [gx, gy] = sampleRing(1 - t + k * 0.5 + 0.15);
      glow(c, gx, gy, 18, GOLD);
      disc(c, gx, gy, 4.6, '#fffbeb', GOLD, 1.8);
    }

    // Central Power Hub & 3 illuminated festival booths
    local(c, 180, 72, 1, 0, () => {
      glow(c, 0, 0, 34, GOLD);
      box(c, -22, -18, 44, 36, 9, '#fef3c7', '#b45309', 2.4);
      shape(c, 'M2 -11 L-9 2 H-1 L-3 12 L9 -2 H1 Z', '#f59e0b', INK, 1.5);
    });
    [[78, 34, '#e11d48'], [282, 34, '#0284c7'], [282, 114, '#7c3aed'], [78, 114, '#059669']].forEach(([bx, by, col]) => {
      local(c, bx, by, 1, 0, () => {
        glow(c, 0, 0, 18, MINT);
        box(c, -15, -12, 30, 24, 6, '#f8fafc', '#0f172a', 1.8);
        box(c, -16, -13, 32, 9, 4, col, '#0f172a', 1.2);
        disc(c, -6, 4, 2.4, GOLD);
        disc(c, 6, 4, 2.4, GOLD);
      });
    });

    star(c, 34, 26, 5 + wave(t * tau * 0.25) * 3, GOLD);
    star(c, 330, 118, 5 + wave(t + 0.4) * 3, ICE);
  },

  measureVictory(board, { center }) {
    const hubEl = board.querySelector('.bl-tile--hub');
    const hub = hubEl ? center(hubEl) : null;
    const booths = [...board.querySelectorAll('.bl-tile--booth')].map((el) => center(el));
    const cables = [...board.querySelectorAll('.bl-cable-edge')].map((el) => center(el));
    return { hub, booths, cables };
  },

  victoryScene(c, s, t, kit) {
    const { glow, star, disc, alpha, sparks, step, arc, mix } = kit;
    const hub = s.hub ?? { x: s.board.x, y: s.board.y };
    const booths = s.booths ?? [];
    const cables = s.cables ?? [];

    // Dual counter-propagating neon surges racing across confirmed loop cables
    if (cables.length > 0) {
      const idxCw = Math.floor(step(t, 0, 0.85) * cables.length * 2) % cables.length;
      const idxCcw = (cables.length - 1 - (Math.floor(step(t, 0, 0.85) * cables.length * 2) % cables.length));
      alpha(c, arc(t), () => {
        const cw = cables[idxCw];
        const ccw = cables[idxCcw];
        if (cw) {
          glow(c, cw.x, cw.y, 26, ICE);
          disc(c, cw.x, cw.y, 7, WHITE, ICE, 2);
        }
        if (ccw) {
          glow(c, ccw.x, ccw.y, 26, GOLD);
          disc(c, ccw.x, ccw.y, 7, '#fffbeb', GOLD, 2);
        }
      });
    }

    // Power hub surge ring
    const uHub = step(t, 0, 0.55);
    if (uHub > 0 && uHub < 1) {
      glow(c, hub.x, hub.y, 44 * arc(uHub), GOLD);
      disc(c, hub.x, hub.y, mix(12, 68, uHub), null, MINT, 3);
    }

    // Festival booth awning marquee illumination bursts
    booths.forEach((b, i) => {
      const start = 0.08 + i * 0.08;
      const u = step(t, start, start + 0.42);
      if (u <= 0 || u >= 1) return;
      const p = arc(u);
      glow(c, b.x, b.y, 32 * p, GOLD);
      star(c, b.x, b.y - 10, 12 * p, '#fef08a');
    });

    sparks(c, hub.x, hub.y, (t - 0.14) * 1.4, 92, MINT);
  },

  victorySound(note) {
    // Festival backup loop power-up + bright chime
    [330, 440, 554, 659, 880].forEach((freq, i) => {
      note(i * 0.055, freq, 0.34, freq * 1.01, 'triangle', 0.06);
    });
  },
});

export default puzzleArt;
