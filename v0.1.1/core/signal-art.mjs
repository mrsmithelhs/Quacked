// Break the Signal. Artwork is in local coordinates, with the pivot at (0,0).
// SVG path data stays vector until painted. The busy machined parts are stamps.
export const inks = ['#44f5ff', '#ff579f', '#ffca38'];
export const tau = Math.PI * 2;
export const clamp = x => Math.max(0, Math.min(1, x));
export function ease(x) {
  const u = clamp(x);
  return u * u * (3 - 2 * u);
}
export const out = x => 1 - (1 - clamp(x)) ** 3;
export const mix = (a, b, x) => a + (b - a) * x;

const paths = new Map();
export function shape(c, d, fill, edge, width = 1) {
  if (!paths.has(d)) paths.set(d, new Path2D(d));
  const path = paths.get(d);
  if (fill) {
    c.fillStyle = fill;
    c.fill(path, 'evenodd');
  }
  if (edge) {
    c.strokeStyle = edge;
    c.lineWidth = width;
    c.stroke(path);
  }
}
export function disc(c, x, y, r, fill, edge, width = 1) {
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (edge) {
    c.strokeStyle = edge;
    c.lineWidth = width;
    c.stroke();
  }
}
export function gradient(c, y, end, ...stops) {
  const g = c.createLinearGradient(0, y, 0, end);
  stops.forEach((col, i) => g.addColorStop(i / (stops.length - 1), col));
  return g;
}
export function local(c, x, y, size, angle, paint) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(size, size);
  paint();
  c.restore();
}
export function label(c, text, x, y, size, color, maxWidth = 2000) {
  c.fillStyle = color;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = '900 ' + size + 'px "Segoe UI", system-ui, sans-serif';
  c.fillText(text, x, y, maxWidth);
}
export function stamp(w, h, paint) {
  const tile = document.createElement('canvas');
  tile.width = w;
  tile.height = h;
  const g = tile.getContext('2d');
  g.translate(w / 2, h / 2);
  g.lineJoin = 'round';
  paint(g);
  return tile;
}
export function metalRing(layer) {
  return stamp(800, 800, c => {
    c.scale(2, 2);
    const color = inks[layer];
    const steel = gradient(c, -190, 190, '#9abfd4', '#234567', '#0b172f', '#5083a7', '#0a1b39');
    const arc = (radius, width, ink, length = tau, start = 0) => {
      c.beginPath();
      c.arc(0, 0, radius, start, start + length);
      c.lineWidth = width;
      c.strokeStyle = ink;
      c.stroke();
    };
    arc(152, 71, '#020917');
    arc(153, 61, steel);
    arc(152, 57, '#0c1d38');
    arc(150, 47, '#050d20');
    arc(120, 4, '#538aa6');
    arc(116, 2, color);
    for (let i = 0; i < 96; i++) {
      c.rotate(tau / 96);
      arc(190, i % 4 ? 3 : 10, i % 4 ? '#467696' : '#bfefff', .012);
      arc(128, 5, i % 8 ? '#2e516e' : color, .039);
      if (i % 8 === 0) {
        const plate = gradient(c, -180, -133, '#6289af', '#294767', '#152946', '#0a142b');
        shape(c, 'M-42 -169 L-36 -175 Q0 -183 36 -175 L42 -169 34 -140 24 -135 H-24 L-34 -140Z', plate, '#7592aa');
        shape(c, 'M-30 -166 L-24 -173 H24 L30 -166 26 -151 H-26Z', '#050f23', '#1a324a', 2);
        for (let j = -3; j <= 3; j++) {
          c.fillStyle = i % 24 ? '#284767' : color;
          c.fillRect(j * 7 - 2, -167, 4, 11);
        }
        for (const sign of [-1, 1]) {
          disc(c, sign * 31, -146, 3, '#061124', '#6687a0');
          disc(c, sign * 31, -147, 1, '#a4c1cf');
        }
        arc(179, 2, color, .28, -1.71);
        arc(137, 3, i % 24 ? '#4b728e' : '#fff', .15, -1.646);
      }
    }
    for (let i = 0; i < 4; i++) {
      c.rotate(Math.PI / 2);
      shape(c, 'M-19 -190 H19 L11 -175 H-11Z', '#091628', '#7c9ebb');
      shape(c, 'M-10 -186 H10 L0 -178Z', color);
    }
  });
}

// Seven individually cut letters. The counter of the Q doubles as a porthole.
const letters = [
  'M16 0H64L78 14V66L64 80H16L2 66V14Z M27 19L23 24V56L28 61H52L57 56V24L52 19Z',
  'M2 0H24V55L29 60H50L55 55V0H77V65L62 80H17L2 65Z',
  'M0 80L22 0H59L81 80H57L54 66H27L24 80Z M32 48H49L41 15Z',
  'M17 0H64L77 13V29H54V23L50 19H29L24 24V56L29 61H50L54 57V51H77V67L64 80H17L2 65V15Z',
  'M2 0H24V31H33L52 0H78L51 39L80 80H53L33 50H24V80H2Z',
  'M2 0H73V19H24V31H64V48H24V61H73V80H2Z',
  'M2 0H58L77 19V61L58 80H2Z M24 19V61H48L55 54V26L48 19Z',
];
export function wordmark(c, progress = 1, tail = true) {
  c.save();
  c.transform(1, 0, -.12, 1, -286, -40);
  c.lineJoin = 'round';
  for (let i = 0; i < letters.length; i++) {
    const p = clamp(progress * 2.3 - i * .21);
    if (p > 0) {
      const d = letters[i];
      c.save();
      c.translate(0, -26 * (1 - out(p * 2)) + Math.sin(p * Math.PI) * 5);
      c.setLineDash([620 * p, 800]);
      shape(c, d, null, inks[i % 3], 3);
      c.setLineDash([]);
      c.globalAlpha *= ease((p - .45) * 2);
      c.translate(0, 8);
      shape(c, d, '#087799', '#050c22', 9);
      shape(c, d, null, '#42e9ff', 2);
      c.translate(0, -8);
      const face = i ? gradient(c, 0, 80, '#ffffff','#efffff','#9de9ff','#f4ffff')
        : gradient(c, 0, 80, '#fff68c','#ffd338','#ff9718');
      shape(c, d, face, '#071835', 5);
      shape(c, d, null, '#fff', 1.6);
      if (!i && tail) shape(c, 'M43 50H66L89 84H65Z', '#ffac16','#091938',4);
      c.restore();
    }
    c.translate(i === 5 ? 79 : 84, 0);
  }
  c.restore();
}

// The feet pivot independently of the body. The head turns by shifting the
// facial features across the cheek, keeping the highlights in world light.
export function duck(c, { blink = 0, turn = 1, flap = 0, foot = 0, tilt = 0, headOnly = false, teal = false } = {}) {
  const outline = '#291931';
  const gold = teal ? gradient(c,-68,46,'#cffff5','#38e3c8','#008dad')
    : gradient(c, -68, 46, '#fff488','#ffde28','#ffa21b');
  c.lineJoin = 'round';
  if (!headOnly) {
    for (const side of [-1, 1]) {
      local(c, side * 18, 39 - (side > 0 ? foot * 26 : 0), 1, side > 0 ? -foot * .7 : 0, () => {
        shape(c, 'M-9 0Q-9 -8 2 -7L8 0Q26 -1 23 9Q22 14 -5 12Q-13 10 -9 0Z','#ff8524',outline,4);
      });
    }
    shape(c, 'M-30 -18Q-40 9 -57 -1Q-52 40 -10 42Q40 48 39 14Q36 -21 10 -22Z',gold,outline,4);
    shape(c, 'M-9 36Q-5 7 31 6Q44 39 -9 36','#fff4a5');
    local(c, -18, 4, 1, flap, () => {
      shape(c, 'M7 4Q-9 -9 -36 -6Q-41 2 -32 6Q-38 13 -26 15Q-22 25 -6 17Q7 11 7 4Z',teal?'#28c6bf':'#ffca22',outline,3);
      shape(c, 'M-30 0Q-10 -3 1 7Q-14 2 -30 4Z','#fff381');
    });
  }
  local(c, 0, -28, 1, tilt, () => {
    shape(c, 'M-42 0Q-42 -25 -19 -34Q-33 -47 -21 -46L-6 -41Q-12 -57 0 -50L12 -36Q40 -31 42 -2Q52 29 12 33Q-39 38 -42 0Z',gold,outline,4);
    shape(c, 'M-35 -6Q-32 -25 -16 -27Q-13 -22 -22 -18L-30 -5Z','#fff99c');
    c.translate(13 * turn, 0);
    for (const s of [-1, 1]) {
      const x = s * (18 - turn * 4);
      local(c, x, -1, s === 1 ? 1 - .24 * turn : 1, 0, () => {
        c.scale(1, Math.max(.09, 1 - blink));
        disc(c,0,0,7.4,outline);
        disc(c,1,-2.8,2.6,'white');
      });
    }
    disc(c, -27, 10, 5, '#ff9161');
    if (turn < .6) disc(c, 27, 10, 5, '#ff9161');
    local(c, turn * 7, 11, 1, -.1 * turn, () => {
      shape(c,'M-16 0Q-12 -6 -3 -6Q4 -6 9 -3L20 -3Q25 1 17 6Q6 16 -10 9Q-18 5 -16 0Z','#ff8224',outline,3);
      shape(c,'M-13 1Q0 6 18 2',null,'#ab451f',2);
      shape(c,'M-9 -2L0 -3',null,'#ffdf68',2);
    });
  });
}
