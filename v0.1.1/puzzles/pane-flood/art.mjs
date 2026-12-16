const GOLD = '#ffcf41';
const ICE = '#7cfbff';
const MINT = '#52ffc0';
const WHITE = '#f6ffff';
const INK = '#071629';

const wave = (x) => Math.sin(Math.PI * x);

const CARTRIDGE_SHARDS = [
  { pts: [[18, 12], [112, 12], [96, 68], [18, 62]], fill: '#11b5a4', hi: '#85fff1', pat: 'hatch' },
  { pts: [[112, 12], [218, 12], [198, 64], [96, 68]], fill: '#f5a623', hi: '#fff0a8', pat: 'dots' },
  { pts: [[218, 12], [342, 12], [342, 74], [198, 64]], fill: '#f4436c', hi: '#ffb3c7', pat: 'rings' },
  { pts: [[18, 62], [96, 68], [114, 132], [18, 132]], fill: '#3b82f6', hi: '#bae0ff', pat: 'cross' },
  { pts: [[96, 68], [198, 64], [228, 132], [114, 132]], fill: '#11b5a4', hi: '#85fff1', pat: 'hatch' },
  { pts: [[198, 64], [342, 74], [342, 132], [228, 132]], fill: '#8b5cf6', hi: '#e2d4ff', pat: 'rays' },
];

function drawPolyPath(c, pts) {
  c.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? c.moveTo(x, y) : c.lineTo(x, y)));
  c.closePath();
}

export const puzzleArt = Object.freeze({
  boardSelector: '.pf-stage-svg',

  cartridgeScene(c, t, kit) {
    const { box, ray, glow, star, disc, local, shape, gradient, ease } = kit;
    c.fillStyle = gradient(c, 0, 144, '#0e223d', '#1c3b5e');
    c.fillRect(0, 0, 360, 144);

    // Outer heavy architectural stained-glass frame
    box(c, 14, 8, 332, 128, 8, '#162436', '#4a7091', 2);

    const pulse = ease(t * 1.4);
    const waveX = 24 + pulse * 310;

    for (let i = 0; i < CARTRIDGE_SHARDS.length; i += 1) {
      const shard = CARTRIDGE_SHARDS[i];
      const cx = shard.pts.reduce((a, p) => a + p[0], 0) / shard.pts.length;
      const cy = shard.pts.reduce((a, p) => a + p[1], 0) / shard.pts.length;
      const lit = Math.max(0, 1 - Math.abs(cx - waveX) / 86) * wave(t);

      c.save();
      drawPolyPath(c, shard.pts);
      c.fillStyle = shard.fill;
      c.fill();
      c.clip();

      // Pattern texture inside each stained-glass shard
      c.strokeStyle = shard.hi;
      c.fillStyle = shard.hi;
      c.globalAlpha = 0.42 + lit * 0.35;
      c.lineWidth = 2;
      if (shard.pat === 'hatch') {
        for (let k = -120; k < 240; k += 14) ray(c, cx - 80 + k, cy + 60, cx - 20 + k, cy - 60, shard.hi, 2);
      } else if (shard.pat === 'dots') {
        for (let dx = -56; dx <= 56; dx += 18) {
          for (let dy = -34; dy <= 34; dy += 18) disc(c, cx + dx, cy + dy, 2.7, shard.hi);
        }
      } else if (shard.pat === 'rings') {
        for (const r of [12, 24, 36]) disc(c, cx, cy, r, null, shard.hi, 1.8);
      } else if (shard.pat === 'cross') {
        for (let dx = -42; dx <= 42; dx += 21) {
          for (let dy = -26; dy <= 26; dy += 21) {
            ray(c, cx + dx - 5, cy + dy, cx + dx + 5, cy + dy, shard.hi, 1.8);
            ray(c, cx + dx, cy + dy - 5, cx + dx, cy + dy + 5, shard.hi, 1.8);
          }
        }
      } else {
        for (let a = 0; a < 8; a += 1) {
          const ang = (a * Math.PI) / 4;
          ray(c, cx, cy, cx + Math.cos(ang) * 65, cy + Math.sin(ang) * 65, shard.hi, 1.8);
        }
      }

      // Sunlit cathedral glass specular sheen sweep
      if (lit > 0.04) {
        c.globalAlpha = lit * 0.55;
        c.fillStyle = WHITE;
        c.fillRect(0, 0, 360, 144);
      }
      c.restore();

      // Thick charcoal iron leading
      drawPolyPath(c, shard.pts);
      c.strokeStyle = '#142030';
      c.lineWidth = 4.5;
      c.stroke();
    }

    // Sweeping diagonal sunlight caustic on hover
    if (t > 0.01) {
      c.save();
      c.globalAlpha = 0.28 * wave(t);
      shape(c, `M${waveX - 24} 8 L${waveX + 18} 8 L${waveX - 18} 136 L${waveX - 60} 136 Z`, '#fff9d6');
      c.restore();
    }

    // Luminous brass compass-rose origin medallion
    const ox = 152;
    const oy = 96;
    glow(c, ox, oy, 30 + wave(t) * 14, GOLD);
    disc(c, ox, oy, 15, INK, GOLD, 3);
    local(c, ox, oy, 11 + wave(t) * 2.5, t * 1.1, () => {
      shape(c, 'M0 -1 L.22 -.22 1 0 .22 .22 0 1 -.22 .22 -1 0 -.22 -.22 Z', '#fff29c');
    });
    star(c, 265, 42, 6 + wave(t) * 5, ICE);
  },

  measureVictory(board, { center }) {
    const originEl = board.querySelector('.pf-origin-medallion');
    const origin = originEl ? center(originEl) : center(board);
    const paneEls = [...board.querySelectorAll('.pf-pane-poly')].slice(0, 16);
    const panes = paneEls.map((el) => center(el)).filter(Boolean);
    return { origin, panes };
  },

  victoryScene(c, s, t, kit) {
    const { glow, star, ray, disc, alpha, sparks, step, arc } = kit;
    const origin = s.origin ?? s.customData?.origin ?? s.board;
    const panes = s.panes ?? s.customData?.panes ?? [];

    // Cathedral rose-window sunbeams radiating outward from the solved origin medallion
    alpha(c, arc(t), () => {
      const beamCount = 12;
      const reach = Math.max(s.board.width, s.board.height) * (0.35 + 0.45 * step(t, 0, 0.72));
      for (let i = 0; i < beamCount; i += 1) {
        const angle = (i * Math.PI * 2) / beamCount + t * 0.42;
        const x2 = origin.x + Math.cos(angle) * reach;
        const y2 = origin.y + Math.sin(angle) * reach;
        ray(c, origin.x, origin.y, x2, y2, i % 2 === 0 ? '#ffe88566' : '#7cfbff55', i % 2 === 0 ? 10 : 6);
      }
      glow(c, origin.x, origin.y, 88 * step(t, 0, 0.5), GOLD);
    });

    // Sequential jewel glint across every Voronoi pane centroid outward from origin
    panes.forEach((pt, idx) => {
      const dist = Math.hypot(pt.x - origin.x, pt.y - origin.y);
      const delay = Math.min(0.45, dist / 520);
      const u = step(t, delay, delay + 0.36);
      if (u <= 0 || u >= 1) return;
      const glint = arc(u);
      disc(c, pt.x, pt.y, 16 * glint, '#fff7cc55', idx % 2 ? ICE : GOLD, 2);
      star(c, pt.x, pt.y, 13 * glint, WHITE);
    });

    sparks(c, origin.x, origin.y, t * 1.4, 92, MINT);
    sparks(c, origin.x, origin.y, (t - 0.14) * 1.5, 72, GOLD);
  },

  victorySound(note) {
    // Cathedral bell chime arpeggio: note(t, hz, len, end, type, gain)
    [523, 659, 784, 1046, 1318].forEach((freq, i) => {
      note(i * 0.072, freq, 0.38, freq * 1.004, 'triangle', 0.055);
    });
  },
});

export default puzzleArt;
