// ============================================================ render: the city drawn from City.buildCity's description
// Art direction: a dense, layered, lived-in metropolis in a soft, rounded, slightly toy-like look. Rounded corners and
// bevelled edges, smooth plastic-like surfaces with panel lines and rivets, a warm and slightly muted palette (creamy
// off-whites, soft blues, warm oranges, dusty yellows, muted reds, gentle greens) with brighter accents on signs and
// vehicles, soft friendly light, a hazy horizon.
// Merged geometry per material, instancing for everything repeated, procedural canvas textures: no art files.
// Shares the game's scope: THREE, scene, city, S.

const PAL = {
  cream: 0xf1e7d0,
  cream2: 0xe9dcc0,
  blue: 0x9fb8c9,
  blue2: 0x7fa3bd,
  orange: 0xe0a070,
  orange2: 0xd98e5a,
  yellow: 0xe3c878,
  red: 0xc47a6a,
  red2: 0xb8685a,
  green: 0xa9c4a0,
  green2: 0x8fb388,
  metal: 0x9aa4a8,
  dark: 0x4a4f55,
  accents: [0xff7a59, 0x46b8c9, 0xffc94d, 0xf06292, 0x6fcf7f, 0x7a8cff]
};
function cnv(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}
let texRnd = (() => {
  let s = 11;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
})();
// a second seeded stream for placing things (so textures and layout don't disturb each other)
let lay = (() => {
  let s = 2027;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
})();
const layF = (a, b) => a + lay() * (b - a),
  layI = (a, b) => a + Math.floor(lay() * (b - a + 1)),
  pick = arr => arr[Math.floor(lay() * arr.length)];
function canvasTex(c, rep = true, aniso = 8) {
  const t = new THREE.CanvasTexture(c);
  if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function noiseFill(g, w, h, base, vary, n = 4000, s = 2) {
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    const v = (texRnd() - 0.5) * vary;
    g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
    g.fillRect(texRnd() * w, texRnd() * h, s * (0.5 + texRnd()), s * (0.5 + texRnd()));
  }
}
function rrect(g, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
// facades: 4 bays x 4 floors per tile. A light, smooth wall (tinted per building by vertex colour) with panel lines and
// rivets; rounded windows, some lit warm from inside. Returns the colour map and an emissive map of the lit windows.
function facadeTex(style) {
  const [c, g] = cnv(256, 256),
    [ce, ge] = cnv(256, 256);
  noiseFill(g, 256, 256, '#f4f1ea', 0.05, 1200, 3);
  ge.fillStyle = '#000';
  ge.fillRect(0, 0, 256, 256);
  const glassCols = ['#7d9cb0', '#8aa9bb', '#6f90a6', '#95b1c1'],
    warm = ['#ffd98a', '#ffcf7a', '#ffe2a6'];
  const pane = (x, y, w, h, r, litP = 0.22) => {
    const lit = texRnd() < litP * 0.65;
    rrect(g, x - 2, y - 2, w + 4, h + 4, r + 2);
    g.fillStyle = 'rgba(70,60,50,0.35)';
    g.fill();
    rrect(g, x, y, w, h, r);
    g.fillStyle = lit ? warm[(texRnd() * 3) | 0] : glassCols[(texRnd() * 4) | 0];
    g.fill();
    // a soft diagonal sheen
    g.save();
    rrect(g, x, y, w, h, r);
    g.clip();
    g.fillStyle = lit ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.22)';
    g.beginPath();
    g.moveTo(x, y + h * 0.75);
    g.lineTo(x + w * 0.55, y);
    g.lineTo(x + w * 0.8, y);
    g.lineTo(x, y + h);
    g.fill();
    g.restore();
    if (lit) {
      rrect(ge, x, y, w, h, r);
      ge.fillStyle = '#fff';
      ge.fill();
    }
  };
  const seam = (x0, y0, x1, y1) => {
    g.strokeStyle = 'rgba(90,80,70,0.28)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x0 + 0.5, y0 + 0.5);
    g.lineTo(x1 + 0.5, y1 + 0.5);
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.beginPath();
    g.moveTo(x0 + 1.5, y0 + 1.5);
    g.lineTo(x1 + 1.5, y1 + 1.5);
    g.stroke();
  };
  const rivet = (x, y) => {
    g.fillStyle = 'rgba(80,70,60,0.4)';
    g.beginPath();
    g.arc(x, y, 1.3, 0, 7);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.6)';
    g.beginPath();
    g.arc(x - 0.4, y - 0.4, 0.6, 0, 7);
    g.fill();
  };
  for (let fy = 0; fy < 4; fy++) {
    seam(0, fy * 64, 256, fy * 64); // floor seams
    for (let bx = 0; bx < 4; bx++) {
      const x = bx * 64,
        y = fy * 64;
      if (style !== 'glass') {
        if (bx % 2 === 0) seam(x, y, x, y + 64);
        rivet(x + 5, y + 5);
        rivet(x + 59, y + 5);
      }
      switch (style) {
        case 'glass':
          pane(x + 4, y + 6, 56, 50, 9, 0.25);
          rivet(x + 2, y + 2);
          break;
        case 'office':
          pane(x + 7, y + 16, 50, 30, 8, 0.25);
          g.fillStyle = 'rgba(90,80,70,0.18)';
          rrect(g, x + 10, y + 52, 44, 5, 2);
          g.fill();
          break;
        case 'brick':
          g.fillStyle = 'rgba(80,50,40,0.1)';
          for (let k = 4; k < 64; k += 8) g.fillRect(x, y + k, 64, 1);
          pane(x + 17, y + 12, 30, 38, 14, 0.2);
          g.fillStyle = 'rgba(255,255,255,0.55)';
          rrect(g, x + 13, y + 51, 38, 5, 2);
          g.fill();
          break;
        case 'resi':
          if (bx % 2 === 0) {
            pane(x + 8, y + 10, 48, 34, 7, 0.32);
            // a balcony with a rounded rail
            g.fillStyle = 'rgba(255,255,255,0.75)';
            rrect(g, x + 4, y + 40, 56, 18, 5);
            g.fill();
            g.strokeStyle = 'rgba(90,80,70,0.35)';
            g.lineWidth = 1;
            for (let k = x + 10; k < x + 58; k += 6) {
              g.beginPath();
              g.moveTo(k, y + 44);
              g.lineTo(k, y + 56);
              g.stroke();
            }
          } else pane(x + 16, y + 14, 32, 30, 7, 0.3);
          break;
        case 'shop':
          pane(x + 12, y + 14, 40, 34, 6, 0.25);
          g.fillStyle = 'rgba(70,90,80,0.45)'; // shutters
          rrect(g, x + 5, y + 14, 7, 34, 2);
          g.fill();
          rrect(g, x + 52, y + 14, 7, 34, 2);
          g.fill();
          break;
        case 'house':
          if (fy === 3 && bx === 1) {
            rrect(g, x + 20, y + 20, 24, 44, 8);
            g.fillStyle = '#b9785a';
            g.fill();
            g.fillStyle = '#ffe2a6';
            g.beginPath();
            g.arc(x + 32, y + 32, 5, 0, 7);
            g.fill();
          } else pane(x + 18, y + 16, 28, 30, 7, 0.2);
          break;
        case 'warehouse':
          g.fillStyle = 'rgba(80,80,80,0.08)';
          for (let k = 0; k < 64; k += 8) g.fillRect(x + k, y, 3, 64);
          if (fy === 0) {
            g.fillStyle = 'rgba(60,60,60,0.3)';
            g.beginPath();
            g.arc(x + 32, y + 26, 13, 0, 7);
            g.fill();
            g.fillStyle = '#7d9cb0';
            g.beginPath();
            g.arc(x + 32, y + 26, 10, 0, 7);
            g.fill();
          }
          break;
      }
    }
  }
  return { map: canvasTex(c), emissive: canvasTex(ce) };
}
// ground-floor shopfronts: four bays of rounded glass, warm inside, a door, a kick panel
function shopfrontTex() {
  const [c, g] = cnv(512, 128),
    [ce, ge] = cnv(512, 128);
  noiseFill(g, 512, 128, '#efe9dc', 0.05, 800, 3);
  ge.fillStyle = '#000';
  ge.fillRect(0, 0, 512, 128);
  for (let k = 0; k < 4; k++) {
    const x = k * 128;
    const door = k % 2 === 1;
    const inside = ['#ffdf9e', '#ffd28a', '#ffe9bd', '#f9d7a0'][k];
    for (const [G2, fill] of [[g, inside], [ge, '#ddd']]) {
      rrect(G2, x + 8, 22, door ? 70 : 112, 82, 12);
      G2.fillStyle = fill;
      G2.fill();
      if (door) {
        rrect(G2, x + 86, 22, 34, 100, 10);
        G2.fill();
      }
    }
    // shelves and silhouettes inside, a frame, a kick plate
    g.fillStyle = 'rgba(150,90,50,0.35)';
    for (let s2 = 0; s2 < 3; s2++) g.fillRect(x + 14, 44 + s2 * 20, door ? 58 : 100, 3);
    for (let s2 = 0; s2 < 9; s2++) {
      g.fillStyle = ['rgba(200,90,70,0.6)', 'rgba(80,140,160,0.6)', 'rgba(230,180,70,0.7)', 'rgba(120,170,110,0.6)'][s2 % 4];
      rrect(g, x + 16 + ((s2 * 23) % (door ? 50 : 92)), 32 + (s2 % 3) * 20, 9, 11, 3);
      g.fill();
    }
    g.strokeStyle = 'rgba(80,70,60,0.5)';
    g.lineWidth = 3;
    rrect(g, x + 8, 22, door ? 70 : 112, 82, 12);
    g.stroke();
    if (door) {
      rrect(g, x + 86, 22, 34, 100, 10);
      g.stroke();
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(x + 92, 76, 2.5, 0, 7);
      g.fill();
    }
    g.fillStyle = 'rgba(80,70,60,0.2)';
    g.fillRect(x, 110, 128, 18);
  }
  g.fillStyle = 'rgba(80,70,60,0.35)';
  g.fillRect(0, 0, 512, 6);
  return { map: canvasTex(c), emissive: canvasTex(ce) };
}
// awnings: four striped colour pairs stacked in one atlas (v picks the pair)
function awningTex() {
  const [c, g] = cnv(64, 64);
  const pairs = [['#d9705a', '#f6efdf'], ['#5f9fb8', '#f6efdf'], ['#7fb07a', '#f6efdf'], ['#e8a53f', '#f6efdf']];
  pairs.forEach(([a, b], r) => {
    for (let k = 0; k < 8; k++) {
      g.fillStyle = k % 2 ? a : b;
      g.fillRect(k * 8, r * 16, 8, 16);
    }
    g.fillStyle = 'rgba(0,0,0,0.12)';
    g.fillRect(0, r * 16 + 13, 64, 3);
  });
  const t = canvasTex(c);
  t.magFilter = THREE.LinearFilter;
  return t;
}
// signs: one atlas of invented shop names, English and Japanese, on rounded pastel plates
const SIGN_NAMES = [
  'SUNNY MART', 'ラーメン 月', 'TANUKI TEA', 'PIXEL PARTS', 'ロボ修理', 'MOON BAKERY', '空 AIR TAXI', 'ゆ',
  'BOLT & NUT', 'CLOUD 9 CAFÉ', 'HIKARI 電気', 'おにぎり屋', 'DRONE DEPOT', 'SODA POP!', '本 BOOKS', 'MISO HAPPY',
  'カフェ ひだまり', 'GEAR WORKS', 'やきとり', 'STAR ARCADE', '花 FLOWERS', 'NOODLE HOUSE', 'たこ焼き', 'MELON BREAD',
  'PARTS & JUNK', '喫茶 そら', 'BIG FISH SUSHI', '薬 PHARMACY', 'HOTEL KOI', 'ねこ CAFÉ', '24h コンビニ', 'KUMO AIR'
];
function signAtlas() {
  const [c, g] = cnv(2048, 1024);
  const bgs = ['#ff8a6b', '#4fb7c7', '#ffd166', '#f48fb1', '#8fd19e', '#8c9eff', '#fff3d6', '#ffb74d', '#b39ddb', '#80cbc4'];
  SIGN_NAMES.forEach((name, i) => {
    const x = (i % 8) * 256,
      y = Math.floor(i / 8) * 256,
      bg = bgs[i % bgs.length],
      light = bg === '#fff3d6' || bg === '#ffd166';
    rrect(g, x + 8, y + 40, 240, 176, 44);
    g.fillStyle = '#3d3a40';
    g.fill();
    rrect(g, x + 16, y + 48, 224, 160, 36);
    g.fillStyle = bg;
    g.fill();
    rrect(g, x + 24, y + 56, 208, 144, 30);
    g.strokeStyle = 'rgba(255,255,255,0.75)';
    g.lineWidth = 4;
    g.stroke();
    g.fillStyle = light ? '#5a3d35' : '#ffffff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const words = name.split(' '),
      lines = words.length > 1 && name.length > 9 ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : [name];
    let fs = lines.length > 1 ? 50 : 76;
    const font = s2 => `900 ${s2}px "Arial Rounded MT Bold", "Hiragino Maru Gothic ProN", "Yu Gothic", "Noto Sans JP", system-ui, sans-serif`;
    g.font = font(fs);
    while (Math.max(...lines.map(l => g.measureText(l).width)) > 190 && fs > 18) g.font = font((fs -= 3));
    lines.forEach((l, k) => g.fillText(l, x + 128, y + 128 + (k - (lines.length - 1) / 2) * fs * 1.1));
    if (i === 31) {
      // the airline's cloud mark
      g.fillStyle = '#ffffff';
      for (const [dx, dy, r] of [[-38, -52, 15], [-16, -62, 20], [10, -56, 17], [30, -50, 12]]) {
        g.beginPath();
        g.arc(x + 128 + dx, y + 128 + dy + 8, r, 0, 7);
        g.fill();
      }
    }
  });
  const t = canvasTex(c, true, 8);
  return t;
}
function roofTex() {
  const [c, g] = cnv(256, 256);
  noiseFill(g, 256, 256, '#e9e4d8', 0.08, 3000, 2);
  g.strokeStyle = 'rgba(90,80,70,0.16)';
  g.lineWidth = 2;
  for (let k = 0; k < 256; k += 64) {
    g.beginPath();
    g.moveTo(k, 0);
    g.lineTo(k, 256);
    g.moveTo(0, k);
    g.lineTo(256, k);
    g.stroke();
  }
  return canvasTex(c);
}
function asphaltTex() {
  const [c, g] = cnv(128, 512);
  noiseFill(g, 128, 512, '#7c7f86', 0.06, 2500, 2);
  g.fillStyle = '#f3ecd9'; // soft edge lines
  g.fillRect(8, 0, 3, 512);
  g.fillRect(117, 0, 3, 512);
  g.fillStyle = '#f6dc8a'; // rounded centre dashes
  for (let y = 0; y < 512; y += 128) {
    rrect(g, 61, y + 10, 6, 64, 3);
    g.fill();
  }
  g.fillStyle = '#d8d1c0'; // the kerb
  g.fillRect(0, 0, 6, 512);
  g.fillRect(122, 0, 6, 512);
  return canvasTex(c);
}
function paverTex() {
  const [c, g] = cnv(128, 128);
  noiseFill(g, 128, 128, '#e6dcc8', 0.06, 800, 3);
  g.strokeStyle = 'rgba(120,100,80,0.22)';
  g.lineWidth = 1.5;
  for (let k = 0; k <= 128; k += 32) {
    g.beginPath();
    g.moveTo(k, 0);
    g.lineTo(k, 128);
    g.moveTo(0, k);
    g.lineTo(128, k);
    g.stroke();
  }
  return canvasTex(c);
}
function plainTex(base, vary, n, s) {
  const [c, g] = cnv(256, 256);
  noiseFill(g, 256, 256, base, vary, n, s);
  return canvasTex(c);
}
function padTex(letter, ring = '#ffd23f') {
  const [c, g] = cnv(256, 256);
  g.fillStyle = '#6d7178';
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = ring;
  g.lineWidth = 14;
  g.beginPath();
  g.arc(128, 128, 102, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#fbf6e9';
  g.font = '900 150px "Arial Rounded MT Bold", system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(letter, 128, 136);
  return canvasTex(c, false);
}
function grilleTex() {
  const [c, g] = cnv(128, 128);
  g.fillStyle = '#e4e2da';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#4a4f55';
  g.beginPath();
  g.arc(64, 64, 50, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#9aa4a8';
  g.lineWidth = 3;
  for (let r = 12; r < 50; r += 9) {
    g.beginPath();
    g.arc(64, 64, r, 0, Math.PI * 2);
    g.stroke();
  }
  return canvasTex(c, false);
}
function boxTex() {
  const [c, g] = cnv(128, 128);
  noiseFill(g, 128, 128, '#d2a878', 0.06, 400, 3);
  g.fillStyle = '#ead9b8';
  g.fillRect(56, 0, 16, 128);
  g.fillStyle = '#6a4a35';
  g.font = '900 19px "Arial Rounded MT Bold", system-ui, sans-serif';
  g.fillText('SIM QUAD', 12, 40);
  return canvasTex(c, false);
}
function glowTex() {
  if (glowTex.t) return glowTex.t;
  const [c, g] = cnv(64, 64);
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.25, 'rgba(255,255,255,0.6)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return (glowTex.t = canvasTex(c, false));
}

// ---- a geometry accumulator: quads, boxes and rounded towers into one BufferGeometry
class Geo {
  constructor() {
    this.p = [];
    this.n = [];
    this.uv = [];
    this.c = [];
    this.i = [];
  }
  quad(a, b, c, d, n, uvs, col) {
    this.quadN(a, b, c, d, [n, n, n, n], uvs, col);
  }
  quadN(a, b, c, d, ns, uvs, col) {
    const k = this.p.length / 3;
    for (const v of [a, b, c, d]) this.p.push(v[0], v[1], v[2]);
    for (const n of ns) this.n.push(n[0], n[1], n[2]);
    for (const u of uvs) this.uv.push(u[0], u[1]);
    for (let j = 0; j < 4; j++) this.c.push(col.r, col.g, col.b);
    this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  tri(a, b, c, n, uvs, col) {
    const k = this.p.length / 3;
    for (const v of [a, b, c]) this.p.push(v[0], v[1], v[2]);
    for (let j = 0; j < 3; j++) this.n.push(n[0], n[1], n[2]);
    for (const u of uvs) this.uv.push(u[0], u[1]);
    for (let j = 0; j < 3; j++) this.c.push(col.r, col.g, col.b);
    this.i.push(k, k + 1, k + 2);
  }
  // an axis-aligned box, walls UV-tiled by (us, vs) metres per tile
  box(x0, y0, z0, x1, y1, z1, col, us = 1, vs = 1, top = true, bottom = false) {
    const W = x1 - x0,
      D = z1 - z0,
      H = y1 - y0,
      v1 = H / vs;
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], [[0, 0], [W / us, 0], [W / us, v1], [0, v1]], col);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], [[0, 0], [W / us, 0], [W / us, v1], [0, v1]], col);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], [[0, 0], [D / us, 0], [D / us, v1], [0, v1]], col);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], [[0, 0], [D / us, 0], [D / us, v1], [0, v1]], col);
    if (top) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], [[x0 / us, z1 / us], [x1 / us, z1 / us], [x1 / us, z0 / us], [x0 / us, z0 / us]], col);
    if (bottom) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], col);
  }
  // a box turned by ry about its centre (signs, arms, carts)
  rbox(cx, cy, cz, hx, hy, hz, ry, col) {
    const c = Math.cos(ry),
      s = Math.sin(ry);
    const P = (x, y, z) => [cx + x * c + z * s, cy + y, cz - x * s + z * c],
      N = (x, z) => [x * c + z * s, 0, -x * s + z * c];
    const u = [[0, 0], [1, 0], [1, 1], [0, 1]];
    this.quad(P(-hx, -hy, hz), P(hx, -hy, hz), P(hx, hy, hz), P(-hx, hy, hz), N(0, 1), u, col);
    this.quad(P(hx, -hy, -hz), P(-hx, -hy, -hz), P(-hx, hy, -hz), P(hx, hy, -hz), N(0, -1), u, col);
    this.quad(P(hx, -hy, hz), P(hx, -hy, -hz), P(hx, hy, -hz), P(hx, hy, hz), N(1, 0), u, col);
    this.quad(P(-hx, -hy, -hz), P(-hx, -hy, hz), P(-hx, hy, hz), P(-hx, hy, -hz), N(-1, 0), u, col);
    this.quad(P(-hx, hy, hz), P(hx, hy, hz), P(hx, hy, -hz), P(-hx, hy, -hz), [0, 1, 0], u, col);
  }
  mesh(mat, shadows = true) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.castShadow = m.receiveShadow = shadows;
    return m;
  }
}
const col = hex => new THREE.Color(hex);
const colJ = (hex, j) => {
  const c = new THREE.Color(hex);
  c.offsetHSL(0, 0, (texRnd() - 0.5) * j);
  return c;
};
// the outline of a rounded rectangle, anticlockwise from +x toward +z, with outward normals and distance along it
function ringPts(w, d, r, n = 4) {
  r = Math.max(0.05, Math.min(r, w / 2 - 0.01, d / 2 - 0.01));
  const pts = [],
    hw = w / 2 - r,
    hd = d / 2 - r;
  for (const [cx, cz, a0] of [[hw, hd, 0], [-hw, hd, Math.PI / 2], [-hw, -hd, Math.PI], [hw, -hd, Math.PI * 1.5]])
    for (let k = 0; k <= n; k++) {
      const a = a0 + ((k / n) * Math.PI) / 2;
      pts.push({ x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, nx: Math.cos(a), nz: Math.sin(a) });
    }
  let u = 0;
  for (let i = 0; i < pts.length; i++) {
    pts[i].u = u;
    const q = pts[(i + 1) % pts.length];
    u += Math.hypot(q.x - pts[i].x, q.z - pts[i].z);
  }
  pts.per = u;
  return pts;
}
// a rounded tier of a building: smooth-cornered walls (facade tiled by bay and floor), a bevelled top edge and a cap
function tierMesh(wallG, roofG, t, o) {
  const P = ringPts(t.w, t.d, o.r),
    N = P.length,
    bev = Math.min(o.bevel ?? 0.6, (t.y1 - t.y0) * 0.3),
    yb = t.y1 - bev,
    s = o.taper || 1,
    us = o.bay * 4,
    vs = o.fl * 4;
  for (let i = 0; i < N; i++) {
    const a = P[i],
      b = P[(i + 1) % N],
      ub = i === N - 1 ? P.per : b.u;
    const A0 = [t.x + a.x, t.y0, t.z + a.z],
      B0 = [t.x + b.x, t.y0, t.z + b.z],
      A1 = [t.x + a.x * s, yb, t.z + a.z * s],
      B1 = [t.x + b.x * s, yb, t.z + b.z * s];
    const v0 = (t.y0 - o.vy0) / vs,
      v1 = (yb - o.vy0) / vs;
    if (wallG) wallG.quadN(B0, A0, A1, B1, [[b.nx, 0, b.nz], [a.nx, 0, a.nz], [a.nx, 0, a.nz], [b.nx, 0, b.nz]], [[ub / us, v0], [a.u / us, v0], [a.u / us, v1], [ub / us, v1]], o.col);
    if (!roofG) continue;
    // the bevel, then the cap
    const A2 = [t.x + a.x * s - a.nx * bev, t.y1, t.z + a.z * s - a.nz * bev],
      B2 = [t.x + b.x * s - b.nx * bev, t.y1, t.z + b.z * s - b.nz * bev],
      k = Math.SQRT1_2;
    roofG.quadN(B1, A1, A2, B2, [[b.nx * k, k, b.nz * k], [a.nx * k, k, a.nz * k], [a.nx * k, k, a.nz * k], [b.nx * k, k, b.nz * k]], [[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1]], o.trim);
    roofG.tri([t.x, t.y1, t.z], B2, A2, [0, 1, 0], [[t.x / 8, t.z / 8], [B2[0] / 8, B2[2] / 8], [A2[0] / 8, A2[2] / 8]], o.roofCol);
  }
}
// a unit box with rounded edges (cars, the monorail, kiosks): a subdivided cube pulled onto a rounded shell
function roundedBoxGeo(w = 1, h = 1, d = 1, r = 0.2, seg = 4) {
  const g = new THREE.BoxGeometry(w, h, d, seg, seg, seg),
    P = g.attributes.position,
    Nn = g.attributes.normal,
    v = new THREE.Vector3(),
    q = new THREE.Vector3();
  const hx = w / 2 - r,
    hy = h / 2 - r,
    hz = d / 2 - r;
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i);
    q.set(Math.max(-hx, Math.min(hx, v.x)), Math.max(-hy, Math.min(hy, v.y)), Math.max(-hz, Math.min(hz, v.z)));
    v.sub(q);
    if (v.lengthSq() > 1e-9) {
      v.normalize();
      Nn.setXYZ(i, v.x, v.y, v.z);
      P.setXYZ(i, q.x + v.x * r, q.y + v.y * r, q.z + v.z * r);
    }
  }
  return g;
}

// ---- the sky: a gentle blue with soft drifting clouds, a hazy horizon, a soft sun
function makeSky(sunDir) {
  const g = new THREE.SphereGeometry(4500, 32, 16);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { sun: { value: sunDir.clone().normalize() }, time: { value: 0 } },
    vertexShader: 'varying vec3 vd; void main(){ vd = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 sun; uniform float time; varying vec3 vd;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float a = 0.0, w = 0.5; for (int k = 0; k < 4; k++){ a += w*noise(p); p *= 2.03; w *= 0.5; } return a; }
      void main(){ float h = max(vd.y, 0.0);
        vec3 col = mix(vec3(0.83,0.90,0.94), vec3(0.45,0.68,0.90), pow(h, 0.55));
        col = mix(col, vec3(0.80,0.86,0.88), smoothstep(0.02, -0.08, vd.y));
        float s = max(dot(vd, sun), 0.0);
        col += vec3(1.0,0.95,0.82) * (pow(s, 350.0) * 0.9 + pow(s, 10.0) * 0.14);
        // soft white clouds on a high flat layer, thinning toward the horizon
        vec2 uv = vd.xz / (vd.y + 0.22) * 1.6 + vec2(time * 0.004, time * 0.0015);
        float c = smoothstep(0.50, 0.78, fbm(uv) + 0.25 * fbm(uv * 3.1 + 7.0));
        float shade = smoothstep(0.50, 0.95, fbm(uv + vec2(0.06, 0.03)));
        vec3 cc = mix(vec3(1.0,0.99,0.96), vec3(0.86,0.89,0.93), shade * 0.6);
        col = mix(col, cc, c * smoothstep(0.03, 0.22, vd.y) * 0.92);
        gl_FragColor = vec4(col, 1.0); }`
  });
  const s = new THREE.Mesh(g, m);
  s.renderOrder = -1;
  s.frustumCulled = false;
  return s;
}

// instanced helper: list of { x, y, z, sx, sy, sz, ry?, rx?, rz?, c }
function instMesh(geo, list, mat, shadows = true, jitter = 0.04) {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length)),
    o = new THREE.Object3D();
  m.count = list.length;
  list.forEach((q, k) => {
    o.position.set(q.x, q.y, q.z);
    o.rotation.set(q.rx || 0, q.ry || 0, q.rz || 0);
    o.scale.set(q.sx ?? 1, q.sy ?? 1, q.sz ?? 1);
    o.updateMatrix();
    m.setMatrixAt(k, o.matrix);
    m.setColorAt(k, colJ(q.c ?? 0xffffff, jitter));
  });
  m.castShadow = m.receiveShadow = shadows;
  m.frustumCulled = false;
  return m;
}

function buildCityMeshes(C, root) {
  const G = new THREE.Group();
  const TR = C.terrain;
  const plastic = (o = {}) => new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 22, specular: 0x2a2a2a, ...o });
  const HB = (C.block - C.roadW) / 2; // half a block (to the kerb)
  const footprint = (x, z, m) => C.buildings.some(b => Math.abs(x - b.x) < b.w / 2 + m && Math.abs(z - b.z) < b.d / 2 + m);
  const urban = c => c.city && (c.district === 'downtown' || c.district === 'midtown' || c.district === 'harbour') && !c.special;
  const cellOf = (x, z) => C.cells.find(c => c.i === Math.round(x / C.block) && c.j === Math.round(z / C.block));
  // things gathered while building, drawn at the end
  const I = { cyl: [], cone: [], ball: [], rbox: [], dish: [], lamp: [], bulb: [], cloth: [], panel: [] };
  const propG = new Geo(),
    craneG = new Geo(),
    signG = new Geo(),
    screenG = new Geo(),
    awnG = new Geo();
  root.vents = [];
  // ---- terrain
  {
    const N = 280,
      geo = new THREE.PlaneGeometry(C.size, C.size, N, N);
    geo.rotateX(-Math.PI / 2);
    const P = geo.attributes.position,
      cols = new Float32Array(P.count * 3);
    const cellCache = new Map();
    for (let k = 0; k < P.count; k++) {
      const x = P.getX(k),
        z = P.getZ(k),
        h = TR.h(x, z);
      P.setY(k, h);
      const n = TR.n(x, z),
        f = City.fbm(x / 60, z / 60);
      let c;
      if (h < 0.4) c = col(0xb9b08f);
      else if (h < 1.7) c = col(0xe6d7ac);
      else {
        c = new THREE.Color().setHSL(0.25 + f * 0.025, 0.36 + f * 0.06, 0.52 + f * 0.04);
        const forest = City.sstep(150, 700, -x - z * 0.9 + 80);
        c.lerp(col(0x6f9a68), forest * 0.5);
        if (n.y < 0.82) c.lerp(col(0xbfb39a), City.sstep(0.82, 0.62, n.y));
        if (h > 70) c.lerp(col(0xc9c0aa), City.sstep(70, 95, h) * 0.6);
        const key = Math.round(x / C.block) + ',' + Math.round(z / C.block);
        let cell = cellCache.get(key);
        if (cell === undefined) cellCache.set(key, (cell = cellOf(x, z) || null));
        if (cell && cell.city && Math.abs(x - cell.cx) < HB - 1 && Math.abs(z - cell.cz) < HB - 1 && (urban(cell) || cell.special === 'depot' || cell.special === 'yard' || cell.special === 'demo'))
          c = colJ(cell.special ? 0xcfc7b4 : 0xe2d9c6, 0.03);
        // paved blocks: the mesh sits a little low under the paving slab drawn over it
        if (cell && Math.abs(x - cell.cx) <= HB && Math.abs(z - cell.cz) <= HB && (urban(cell) || cell.special === 'park')) P.setY(k, h - 0.6);
      }
      cols[k * 3] = c.r;
      cols[k * 3 + 1] = c.g;
      cols[k * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    geo.computeVertexNormals();
    const uv = geo.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * N * 0.6, uv.getY(k) * N * 0.6);
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, map: plainTex('#f0f0f0', 0.1, 5000, 3) }));
    m.receiveShadow = true;
    G.add(m);
    // the land beyond the map: a wide skirt out to the far city, the sea to the south
    {
      const sk = new Geo(),
        segs = 96,
        ringsR = [0, 420, 1300, 3600];
      const edge = a => {
        // a point on the map's square border in direction a
        const cx = Math.cos(a),
          cz = Math.sin(a),
          k = C.half / Math.max(Math.abs(cx), Math.abs(cz));
        return [cx * k, cz * k];
      };
      const hAt = (a, ri) => {
        const [ex, ez] = edge(a),
          eh = TR.h(ex * 0.999, ez * 0.999),
          sea = eh < 0.5;
        if (ri === 0) return eh;
        if (sea) return ri < 2 ? -9 : ri === 2 ? -9 : 26;
        return ri === 1 ? eh * 0.45 + 14 : 26;
      };
      for (let s2 = 0; s2 < segs; s2++)
        for (let ri = 0; ri < ringsR.length - 1; ri++) {
          const a0 = (s2 / segs) * Math.PI * 2,
            a1 = ((s2 + 1) / segs) * Math.PI * 2;
          const P2 = (a, r2) => {
            const [ex, ez] = edge(a),
              l = Math.hypot(ex, ez),
              rr = l + ringsR[r2];
            return [(ex / l) * rr, hAt(a, r2), (ez / l) * rr];
          };
          const c2 = col(0x9dba8e).lerp(col(0xc4d3cf), ri / 2.2);
          sk.quad(P2(a1, ri), P2(a0, ri), P2(a0, ri + 1), P2(a1, ri + 1), [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], c2);
        }
      const sm = sk.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), false);
      sm.geometry.computeVertexNormals();
      sm.receiveShadow = false;
      G.add(sm);
    }
    // the sea and the river
    const wg = new THREE.PlaneGeometry(12000, 12000);
    wg.rotateX(-Math.PI / 2);
    const water = new THREE.Mesh(wg, new THREE.MeshPhongMaterial({ color: 0x6fa9c6, shininess: 70, specular: 0xbfd8e6, transparent: true, opacity: 0.9 }));
    water.position.y = 0.05;
    water.receiveShadow = true;
    G.add(water);
    root.water = water;
  }
  // ---- streets: ribbons on the ground (or the bridge deck), plain squares at the crossings, pavers on city blocks
  {
    const geoR = new Geo(),
      geoX = new Geo(),
      geoP = new Geo(),
      W = C.roadW,
      white = col(0xffffff);
    const crossings = new Map();
    for (const r of C.roads) {
      const dx = r.b.x - r.a.x,
        dz = r.b.z - r.a.z,
        L = Math.hypot(dx, dz),
        ux = dx / L,
        uz = dz / L,
        px = -uz * (W / 2),
        pz = ux * (W / 2);
      const cut = r.deck ? 0 : W / 2;
      const n = Math.max(1, Math.ceil((L - 2 * cut) / 6));
      for (let k = 0; k < n; k++) {
        const t0 = cut + ((L - 2 * cut) * k) / n,
          t1 = cut + ((L - 2 * cut) * (k + 1)) / n;
        const P = t => [r.a.x + ux * t, r.a.z + uz * t];
        const [x0, z0] = P(t0),
          [x1, z1] = P(t1);
        const y = (x, z) => (r.deck ? r.deckY : TR.h(x, z)) + 0.07;
        geoR.quad([x0 - px, y(x0 - px, z0 - pz), z0 - pz], [x0 + px, y(x0 + px, z0 + pz), z0 + pz], [x1 + px, y(x1 + px, z1 + pz), z1 + pz], [x1 - px, y(x1 - px, z1 - pz), z1 - pz], [0, 1, 0], [[0, t0 / 16], [1, t0 / 16], [1, t1 / 16], [0, t1 / 16]], white);
      }
      if (!r.deck)
        for (const e of [r.a, r.b]) {
          const key = Math.round(e.x) + ',' + Math.round(e.z);
          if (!crossings.has(key)) crossings.set(key, e);
        }
    }
    for (const e of crossings.values()) {
      const h = W / 2,
        y = TR.h(e.x, e.z) + 0.075;
      geoX.quad([e.x - h, y, e.z + h], [e.x + h, y, e.z + h], [e.x + h, y, e.z - h], [e.x - h, y, e.z - h], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], white);
    }
    // pavers: each urban block is a raised, tiled slab that follows the ground
    for (const c of C.cells) {
      if (!urban(c) && c.special !== 'park') continue;
      // a 3 m grid over the whole block (the terrain mesh is sunk a little under paved blocks, so it never pokes through)
      const tint = colJ(c.special === 'park' ? 0xd9e2c4 : 0xffffff, 0.03),
        n = 26,
        s = (HB * 2) / n;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          const x0 = c.cx - HB + i * s,
            z0 = c.cz - HB + j * s,
            x1 = x0 + s,
            z1 = z0 + s,
            y = (x, z) => TR.h(x, z) + 0.1;
          geoP.quad([x0, y(x0, z1), z1], [x1, y(x1, z1), z1], [x1, y(x1, z0), z0], [x0, y(x0, z0), z0], [0, 1, 0], [[x0 / 4, z1 / 4], [x1 / 4, z1 / 4], [x1 / 4, z0 / 4], [x0 / 4, z0 / 4]], tint);
        }
    }
    const off = f => ({ polygonOffset: true, polygonOffsetFactor: f, polygonOffsetUnits: f });
    G.add(geoR.mesh(new THREE.MeshLambertMaterial({ map: asphaltTex(), vertexColors: true, ...off(-2) }), false));
    G.add(geoX.mesh(new THREE.MeshLambertMaterial({ map: plainTex('#7c7f86', 0.06, 2500, 2), vertexColors: true, ...off(-3) }), false));
    const pm = geoP.mesh(new THREE.MeshLambertMaterial({ map: paverTex(), vertexColors: true, ...off(-1) }), false);
    pm.receiveShadow = true;
    G.add(pm);
    for (const m of G.children.slice(-3)) m.receiveShadow = true;
  }
  // ---- buildings: rounded tiers per style, bevelled roofs, shopfronts and awnings, signs, rooftop life
  const STY = { glass: [3.2, 3.8, 5.5], office: [3.4, 3.6, 3.6], brick: [3.0, 3.2, 1.3], resi: [3.4, 3.2, 4.6], shop: [4.0, 3.4, 1.1], house: [3.0, 3.0, 0.7], warehouse: [6, 9, 2.2] };
  const walls = {},
    roofG = new Geo(),
    pitchG = new Geo(),
    concG = new Geo(),
    shopG = new Geo();
  const signCell = i => {
    const cx = i % 8,
      cy = Math.floor(i / 8);
    return [cx / 8, 1 - (cy + 1) / 4, (cx + 1) / 8, 1 - cy / 4];
  };
  // a sign plate: centre, half width / height, facing angle ry (its normal), which atlas cell
  const sign = (Gs, x, y, z, hw, hh, ry, cell, both = true) => {
    const [u0, v0, u1, v1] = signCell(cell),
      c = Math.cos(ry),
      s = Math.sin(ry),
      w = col(0xffffff);
    // the plate's width runs along (c, 0, -s); its normal is (s, 0, c)
    Gs.quad([x - c * hw, y - hh, z + s * hw], [x + c * hw, y - hh, z - s * hw], [x + c * hw, y + hh, z - s * hw], [x - c * hw, y + hh, z + s * hw], [s, 0, c], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], w);
    // and its back, reading the right way round from the other side
    if (both) Gs.quad([x + c * hw - s * 0.06, y - hh, z - s * hw - c * 0.06], [x - c * hw - s * 0.06, y - hh, z + s * hw - c * 0.06], [x - c * hw - s * 0.06, y + hh, z + s * hw - c * 0.06], [x + c * hw - s * 0.06, y + hh, z - s * hw - c * 0.06], [-s, 0, -c], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], w);
  };
  for (const b of C.buildings) {
    const [bay, fl, rad] = STY[b.style];
    const g = walls[b.style] || (walls[b.style] = new Geo());
    // walls: the building's colour softened toward cream (glass towers stay light so their panes read as glass)
    const c = col(b.color).lerp(col(b.style === 'glass' ? 0xf4f7f8 : 0xf6efe0), b.style === 'glass' ? 0.72 : 0.3).offsetHSL(0, 0, (texRnd() - 0.5) * 0.04),
      trim = col(b.color).lerp(col(0xffffff), 0.55),
      roofC = colJ(b.style === 'house' ? b.color : 0xf2ede2, 0.04);
    const cell = cellOf(b.x, b.z),
      street = cell && urban(cell) && b.style !== 'warehouse' && b.style !== 'house' && !b.site;
    b.tiers.forEach((t, ti) => {
      const last = ti === b.tiers.length - 1;
      tierMesh(g, b.pitched ? null : roofG, t, { r: rad * (ti ? 0.85 : 1), bay, fl, vy0: b.groundY, col: c, trim, roofCol: roofC, taper: b.style === 'resi' && ti === 1 ? 0.95 : 1, bevel: b.style === 'house' ? 0.2 : 0.7 });
      // terraces: the ledge around the next tier gets a garden, seats, laundry
      if (!last) {
        const nx = b.tiers[ti + 1],
          y = t.y1;
        for (let k = 0; k < 7; k++) {
          const side = layI(0, 3),
            along = layF(-0.42, 0.42),
            inX = (t.w + nx.w) / 4,
            inZ = (t.d + nx.d) / 4;
          const x = b.x + (side < 2 ? along * t.w : (side === 2 ? -1 : 1) * inX),
            z = b.z + (side < 2 ? (side === 0 ? -1 : 1) * inZ : along * t.d);
          const kind = lay();
          if (kind < 0.4) {
            // a planter with a round bush or a little tree
            propG.rbox(x, y + 0.3, z, 0.8, 0.3, 0.8, 0, col(PAL.cream2));
            I.ball.push({ x, y: y + 1.1, z, sx: 0.9, sy: 0.8, sz: 0.9, c: pick([0x8fbf7f, 0x7fb07a, 0xa9c98f]) });
          } else if (kind < 0.65) {
            // a table under a parasol
            I.cyl.push({ x, y: y + 0.4, z, sx: 0.5, sy: 0.8, sz: 0.5, c: 0xf6efdf });
            I.cyl.push({ x, y: y + 1.2, z, sx: 0.04, sy: 2.4, sz: 0.04, c: 0x8a7f72 });
            I.cone.push({ x, y: y + 2.3, z, sx: 1.4, sy: 0.6, sz: 1.4, c: pick([0xd9705a, 0x5f9fb8, 0xe8a53f, 0x7fb07a]) });
          } else if (kind < 0.85 && (b.style === 'resi' || b.style === 'brick')) {
            // a laundry line
            const ry = side < 2 ? 0 : Math.PI / 2;
            for (let q = 0; q < 4; q++) I.cloth.push({ x: x + (side < 2 ? (q - 1.5) * 0.8 : 0), y: y + 1.5, z: z + (side < 2 ? 0 : (q - 1.5) * 0.8), ry, c: pick([0xffffff, 0xf48fb1, 0x8ec5e8, 0xffd166, 0xb5e0a8, 0xf6efdf]) });
            for (const e of [-2, 2]) I.cyl.push({ x: x + (side < 2 ? e : 0), y: y + 1.0, z: z + (side < 2 ? 0 : e), sx: 0.04, sy: 2.0, sz: 0.04, c: 0x8a7f72 });
          } else I.panel.push({ x, y: y + 0.5, z, ry: layI(0, 3) * (Math.PI / 2), c: 0x3d5f8a });
        }
      }
    });
    const tt = b.tiers[b.tiers.length - 1],
      hgt = b.top - b.groundY;
    // the renovation's top floor is bare concrete
    if (b.site) concG.box(b.x - b.w / 2 - 0.05, b.top - 3.6, b.z - b.d / 2 - 0.05, b.x + b.w / 2 + 0.05, b.top - 0.7, b.z + b.d / 2 + 0.05, col(0xd6cfc2), 4, 4, false);
    // street level: a band of shopfronts, striped awnings, a hanging sign or two
    if (street) {
      const t0 = b.tiers[0],
        awn = layI(0, 3),
        aw = col(0xffffff);
      tierMesh(shopG, null, { x: b.x, z: b.z, w: t0.w + 0.12, d: t0.d + 0.12, y0: b.groundY, y1: b.groundY + 4.4 }, { r: rad, bay: 4, fl: 1.1, vy0: b.groundY, col: colJ(0xffffff, 0.04), bevel: 0 });
      for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const len = (sx ? t0.d : t0.w) - 2 * rad - 1,
          n = Math.floor(len / 6.5);
        if (lay() < 0.25) continue;
        for (let k = 0; k < n; k++) {
          if (lay() < 0.3) continue;
          const u = (k + 0.5 - n / 2) * 6.5,
            hw = 2.6,
            y = b.groundY + 3.7,
            out = 1.7;
          const wx = b.x + (sx ? (sx * t0.w) / 2 : u),
            wz = b.z + (sz ? (sz * t0.d) / 2 : u);
          // a sloped striped sheet from the wall out over the pavement
          const ax = sx ? 0 : 1,
            az = sx ? 1 : 0;
          const p0 = [wx - ax * hw, y, wz - az * hw],
            p1 = [wx + ax * hw, y, wz + az * hw],
            p2 = [wx + ax * hw + sx * out, y - 0.75, wz + az * hw + sz * out],
            p3 = [wx - ax * hw + sx * out, y - 0.75, wz - az * hw + sz * out];
          const v0 = awn / 4 + 0.02,
            v1 = awn / 4 + 0.23;
          const flip = sx > 0 || sz < 0;
          const q = flip ? [p1, p0, p3, p2] : [p0, p1, p2, p3];
          awnG.quad(q[0], q[1], q[2], q[3], [sx * 0.4, 0.92, sz * 0.4], [[0, v1], [1.3, v1], [1.3, v0], [0, v0]], aw);
        }
        // a hanging sign sticking out from the wall
        if (lay() < 0.75) {
          const u = layF(-0.3, 0.3) * len,
            y = b.groundY + layF(6, Math.min(13, hgt - 1.5)),
            wx = b.x + (sx ? sx * (t0.w / 2 + 1.25) : u),
            wz = b.z + (sz ? sz * (t0.d / 2 + 1.25) : u);
          sign(signG, wx, y, wz, 1.15, 1.15, sx ? 0 : Math.PI / 2, layI(0, 30));
          propG.rbox(b.x + (sx ? sx * (t0.w / 2 + 0.1) : u), y + 1.0, b.z + (sz ? sz * (t0.d / 2 + 0.1) : u), sx ? 0.12 : 0.06, 0.06, sx ? 0.06 : 0.12, 0, col(PAL.dark));
        }
        // a big sign or a screen flat on the wall higher up
        if (hgt > 22 && lay() < 0.45) {
          const tw = sx ? t0.d : t0.w,
            hw = Math.min(5, tw * 0.3),
            y = b.groundY + layF(9, Math.min(b.tiers[0].y1 - b.groundY - hw * 0.6, 17)),
            u = layF(-0.2, 0.2) * len;
          if (y - b.groundY > 7) sign(lay() < 0.3 ? screenG : signG, b.x + (sx ? sx * (t0.w / 2 + 0.25) : u), y, b.z + (sz ? sz * (t0.d / 2 + 0.25) : u), hw, hw, sx ? (sx > 0 ? Math.PI / 2 : -Math.PI / 2) : sz > 0 ? 0 : Math.PI, layI(0, 30));
        }
      }
    }
    // rooftops: lived-in clutter on flat roofs
    if (!b.pitched && b.style !== 'house' && !b.landmark && !b.site) {
      const y = b.top,
        rx = () => b.x + layF(-0.36, 0.36) * tt.w,
        rz = () => b.z + layF(-0.36, 0.36) * tt.d;
      const n = Math.min(7, Math.floor((tt.w * tt.d) / 90) + 1);
      for (let k = 0; k < n; k++) {
        const x = rx(),
          z = rz(),
          kind = lay();
        if (kind < 0.22) {
          // a satellite dish
          I.cyl.push({ x, y: y + 0.5, z, sx: 0.07, sy: 1.0, sz: 0.07, c: PAL.metal });
          I.dish.push({ x, y: y + 1.2, z, sx: 1.1, sy: 1.1, sz: 1.1, ry: layF(0, 6.3), rx: -0.9, c: 0xf2efe6 });
        } else if (kind < 0.4) {
          // an antenna mast with cross arms
          const h = layF(4, 9);
          I.cyl.push({ x, y: y + h / 2, z, sx: 0.06, sy: h, sz: 0.06, c: PAL.metal });
          for (let q = 1; q <= 3; q++) propG.rbox(x, y + h * (0.5 + q * 0.15), z, 0.7 - q * 0.12, 0.03, 0.03, q, col(PAL.metal));
          I.bulb.push({ x, y: y + h + 0.1, z, sx: 0.14, sy: 0.14, sz: 0.14, c: 0xff5040 });
        } else if (kind < 0.62) I.panel.push({ x, y: y + 0.5, z, ry: Math.PI, c: 0x3d5f8a });
        else if (kind < 0.8) {
          // a roof garden bed
          propG.rbox(x, y + 0.25, z, 1.6, 0.25, 1.0, 0, col(0xcdb892));
          for (let q = -1; q <= 1; q++) I.ball.push({ x: x + q * 0.95, y: y + 0.8, z, sx: 0.6, sy: 0.55, sz: 0.6, c: pick([0x8fbf7f, 0x7fb07a, 0xa9c98f, 0xf2a0a0]) });
        } else if (b.style === 'resi' || b.style === 'brick' || b.style === 'shop') {
          for (let q = 0; q < 5; q++) I.cloth.push({ x: x + (q - 2) * 0.8, y: y + 1.5, z, ry: 0, c: pick([0xffffff, 0xf48fb1, 0x8ec5e8, 0xffd166, 0xb5e0a8]) });
          for (const e of [-2.3, 2.3]) I.cyl.push({ x: x + e, y: y + 1.0, z, sx: 0.04, sy: 2.0, sz: 0.04, c: 0x8a7f72 });
        } else {
          // a steam vent
          I.cyl.push({ x, y: y + 0.5, z, sx: 0.45, sy: 1.0, sz: 0.45, c: PAL.metal });
          I.cone.push({ x, y: y + 1.2, z, sx: 0.6, sy: 0.4, sz: 0.6, c: PAL.dark });
          root.vents.push({ x, y: y + 1.5, z });
        }
      }
      // a rooftop billboard on some commercial roofs
      if ((b.style === 'office' || b.style === 'glass' || b.style === 'shop') && hgt > 8 && hgt < 80 && lay() < 0.3) {
        const hw = Math.min(6, tt.w * 0.3),
          ry = layI(0, 3) * (Math.PI / 2),
          bx = b.x + Math.sin(ry) * (tt.d * 0.3),
          bz = b.z + Math.cos(ry) * (tt.d * 0.3);
        sign(lay() < 0.4 ? screenG : signG, bx + Math.sin(ry) * 0.2, b.top + 1.2 + hw, bz + Math.cos(ry) * 0.2, hw, hw, ry, layI(0, 30));
        for (const e of [-0.6, 0.6]) I.cyl.push({ x: bx + Math.cos(ry) * hw * e, y: b.top + 1.2, z: bz - Math.sin(ry) * hw * e, sx: 0.12, sy: 2.6, sz: 0.12, c: PAL.dark });
        C.prims.push(Object.assign(S.makeBox(v3(bx, b.top + 1.2 + hw, bz), v3(Math.abs(Math.cos(ry)) * hw + 0.2, hw * 0.75, Math.abs(Math.sin(ry)) * hw + 0.2)), { owner: b.id, kind: 'billboard', noLand: true }));
      }
      // a mechanical arm on some skyscrapers: a mast and a long jib with a counterweight
      if (hgt > 85 && lay() < 0.45) {
        const ry = layF(0, 6.3),
          mh = 9,
          jl = layF(14, 22),
          mx = b.x + layF(-0.2, 0.2) * tt.w,
          mz = b.z + layF(-0.2, 0.2) * tt.d,
          cc = col(pick([0xe8a53f, 0xd9705a, 0x5f9fb8]));
        propG.rbox(mx, b.top + mh / 2, mz, 0.5, mh / 2, 0.5, ry, cc);
        propG.rbox(mx + Math.cos(ry) * (jl / 2 - 3), b.top + mh, mz - Math.sin(ry) * (jl / 2 - 3), jl / 2 + 3, 0.4, 0.45, ry, cc);
        propG.rbox(mx - Math.cos(ry) * 5, b.top + mh - 1, mz + Math.sin(ry) * 5, 1.2, 0.9, 0.8, ry, col(PAL.dark));
        I.cyl.push({ x: mx + Math.cos(ry) * (jl - 4), y: b.top + mh - 2.5, z: mz - Math.sin(ry) * (jl - 4), sx: 0.05, sy: 5, sz: 0.05, c: PAL.dark });
        I.bulb.push({ x: mx, y: b.top + mh + 0.7, z: mz, sx: 0.2, sy: 0.2, sz: 0.2, c: 0xff5040 });
        C.prims.push(Object.assign(S.makeCapsule(v3(mx, b.top, mz), v3(mx, b.top + mh, mz), 0.7), { owner: b.id, kind: 'arm' }));
        C.prims.push(Object.assign(S.makeCapsule(v3(mx - Math.cos(ry) * 6, b.top + mh, mz + Math.sin(ry) * 6), v3(mx + Math.cos(ry) * (jl - 3), b.top + mh, mz - Math.sin(ry) * (jl - 3)), 0.6), { owner: b.id, kind: 'arm' }));
      }
    }
    // the landmarks
    if (b.landmark === 'dome') {
      const r = b.dome.r;
      I.ball.push({ x: b.x, y: b.top + r * 0.15, z: b.z, sx: r, sy: r, sz: r, c: PAL.orange });
      I.cyl.push({ x: b.x, y: b.top + 0.4, z: b.z, sx: r * 1.12, sy: 0.9, sz: r * 1.12, c: PAL.cream });
      I.cyl.push({ x: b.x, y: b.top + r + b.dome.spire / 2, z: b.z, sx: 0.5, sy: b.dome.spire, sz: 0.5, c: 0xf2efe6 });
      for (let q = 1; q <= 3; q++) I.cyl.push({ x: b.x, y: b.top + r + q * 9, z: b.z, sx: 2.2 - q * 0.5, sy: 0.3, sz: 2.2 - q * 0.5, c: PAL.red });
    }
    if (b.landmark === 'logo') {
      const hw = Math.min(tt.w, tt.d) * 0.42;
      for (const [ry, dx, dz] of [[0, 0, tt.d / 2 + 0.3], [Math.PI, 0, -tt.d / 2 - 0.3], [Math.PI / 2, tt.w / 2 + 0.3, 0], [-Math.PI / 2, -tt.w / 2 - 0.3, 0]])
        sign(screenG.logo || (screenG.logo = new Geo()), b.x + dx, b.top - hw - 2, b.z + dz, hw, hw, ry, 31);
    }
  }
  const fmat = s2 => {
    const t = facadeTex(s2);
    return plastic({ map: t.map, emissiveMap: t.emissive, emissive: 0xffd9a0, emissiveIntensity: 0.45, shininess: s2 === 'glass' ? 60 : 20, specular: s2 === 'glass' ? 0x556677 : 0x222222 });
  };
  root.buildingMeshes = {};
  for (const s2 in walls) G.add((root.buildingMeshes[s2] = walls[s2].mesh(fmat(s2))));
  G.add(roofG.mesh(plastic({ map: roofTex() })));
  if (concG.p.length) G.add((root.bareMesh = concG.mesh(new THREE.MeshLambertMaterial({ map: plainTex('#d9d3c6', 0.12, 3000, 2), vertexColors: true }))));
  if (shopG.p.length) {
    const t = shopfrontTex();
    G.add(shopG.mesh(plastic({ map: t.map, emissiveMap: t.emissive, emissive: 0xffe0b0, emissiveIntensity: 0.5, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })));
  }
  if (awnG.p.length) G.add(awnG.mesh(new THREE.MeshLambertMaterial({ map: awningTex(), vertexColors: true, side: THREE.DoubleSide })));
  // signs: unlit so they read as glowing; screens cycle through adverts
  {
    const atlas = signAtlas();
    const sm = new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true, alphaTest: 0.5, transparent: false });
    if (signG.p.length) G.add(signG.mesh(sm, false));
    const st = atlas.clone();
    st.needsUpdate = true;
    root.screenTex = st;
    if (screenG.p.length) G.add(screenG.mesh(new THREE.MeshBasicMaterial({ map: st, vertexColors: true, alphaTest: 0.5 }), false));
    if (screenG.logo) {
      root.logoMat = new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true, alphaTest: 0.5 });
      G.add(screenG.logo.mesh(root.logoMat, false));
    }
  }
  // pitched house roofs (gable along the long side), soft rounded colours
  for (const p of C.props.filter(q => q.kind === 'roof')) {
    const c = colJ(pick([0xc47a6a, 0x8aa9c0, 0xd98e5a, 0x94b58c, 0xb8685a]), 0.05),
      x0 = p.x - p.w / 2,
      x1 = p.x + p.w / 2,
      z0 = p.z - p.d / 2,
      z1 = p.z + p.d / 2,
      y = p.y - 0.2,
      top = y + p.h;
    if (p.w >= p.d) {
      const n1 = new THREE.Vector3(0, p.d / 2, p.h).normalize(),
        n2 = new THREE.Vector3(0, p.d / 2, -p.h).normalize();
      pitchG.quad([x0, y, z1], [x1, y, z1], [x1, top, p.z], [x0, top, p.z], n1.toArray(), [[0, 0], [p.w / 3, 0], [p.w / 3, 1], [0, 1]], c);
      pitchG.quad([x1, y, z0], [x0, y, z0], [x0, top, p.z], [x1, top, p.z], n2.toArray(), [[0, 0], [p.w / 3, 0], [p.w / 3, 1], [0, 1]], c);
      pitchG.tri([x1, y, z1], [x1, y, z0], [x1, top, p.z], [1, 0, 0], [[0, 0], [1, 0], [0.5, 1]], c);
      pitchG.tri([x0, y, z0], [x0, y, z1], [x0, top, p.z], [-1, 0, 0], [[0, 0], [1, 0], [0.5, 1]], c);
    } else {
      const n1 = new THREE.Vector3(p.w / 2, p.h, 0).normalize(),
        n2 = new THREE.Vector3(-p.w / 2, p.h, 0).normalize();
      pitchG.quad([x1, y, z1], [x1, y, z0], [p.x, top, z0], [p.x, top, z1], n1.toArray(), [[0, 0], [p.d / 3, 0], [p.d / 3, 1], [0, 1]], c);
      pitchG.quad([x0, y, z0], [x0, y, z1], [p.x, top, z1], [p.x, top, z0], n2.toArray(), [[0, 0], [p.d / 3, 0], [p.d / 3, 1], [0, 1]], c);
      pitchG.tri([x0, y, z1], [x1, y, z1], [p.x, top, z1], [0, 0, 1], [[0, 0], [1, 0], [0.5, 1]], c);
      pitchG.tri([x1, y, z0], [x0, y, z0], [p.x, top, z0], [0, 0, -1], [[0, 0], [1, 0], [0.5, 1]], c);
    }
  }
  if (pitchG.p.length) {
    const [c, g] = cnv(64, 64);
    noiseFill(g, 64, 64, '#f2f2f2', 0.08, 200, 3);
    g.fillStyle = 'rgba(0,0,0,0.14)';
    for (let y = 0; y < 64; y += 8) g.fillRect(0, y, 64, 2);
    G.add(pitchG.mesh(new THREE.MeshLambertMaterial({ map: canvasTex(c), vertexColors: true, side: THREE.DoubleSide })));
  }
  // ---- props from the city description
  for (const p of C.props) {
    switch (p.kind) {
      case 'ac':
        I.rbox.push({ x: p.x, y: p.y, z: p.z, sx: 1.4, sy: 1.2, sz: 1.0, c: 0xe9e6dc });
        I.cyl.push({ x: p.x, y: p.y + 0.62, z: p.z, sx: 0.42, sy: 0.06, sz: 0.42, c: PAL.dark });
        break;
      case 'stair':
        I.rbox.push({ x: p.x, y: p.y, z: p.z, sx: 4, sy: 3.2, sz: 3, c: PAL.cream2 });
        break;
      case 'tank':
        // a little water tower: a round tank on legs with a cap
        I.cyl.push({ x: p.x, y: p.y + 2.7, z: p.z, sx: p.r, sy: 3.0, sz: p.r, c: pick([0xd9a066, 0xc98a5a, 0xb9cbd8]) });
        I.ball.push({ x: p.x, y: p.y + 4.2, z: p.z, sx: p.r, sy: p.r * 0.45, sz: p.r, c: 0xc47a6a });
        for (const [ex, ez] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) I.cyl.push({ x: p.x + ex * p.r * 0.6, y: p.y + 0.6, z: p.z + ez * p.r * 0.6, sx: 0.09, sy: 1.3, sz: 0.09, c: PAL.dark });
        for (const q of [1.6, 3.6]) I.cyl.push({ x: p.x, y: p.y + q, z: p.z, sx: p.r * 1.03, sy: 0.12, sz: p.r * 1.03, c: PAL.dark });
        break;
      case 'crane': {
        const y = p.y,
          H = p.h,
          yc = col(0xe8a53f);
        craneG.box(p.x - 1.2, y, p.z - 1.2, p.x + 1.2, y + H, p.z + 1.2, yc, 2.4, 2.4);
        craneG.box(p.x - 12, y + H - 1, p.z - 0.8, p.x + p.jib, y + H + 0.6, p.z + 0.8, yc, 2, 2);
        craneG.box(p.x - 12, y + H - 4, p.z - 1.4, p.x - 6, y + H - 1, p.z + 1.4, col(PAL.dark));
        craneG.box(p.x - 1.6, y + H - 3.6, p.z - 1.6, p.x + 1.6, y + H - 1, p.z + 1.6, col(PAL.cream));
        break;
      }
      case 'mast':
        I.cyl.push({ x: p.x, y: p.y + p.h / 2, z: p.z, sx: 1.4, sy: p.h, sz: 1.4, c: 0xf2efe6 });
        for (let k = 0; k < 6; k++) I.cyl.push({ x: p.x, y: p.y + (k + 0.5) * (p.h / 6), z: p.z, sx: 1.46, sy: p.h / 12, sz: 1.46, c: PAL.red });
        I.cyl.push({ x: p.x, y: p.y + 2, z: p.z, sx: 4, sy: 4, sz: 4, c: PAL.cream2 });
        I.ball.push({ x: p.x, y: p.y + p.h * 0.72, z: p.z, sx: 4, sy: 2.4, sz: 4, c: PAL.cream });
        break;
      case 'lighthouse':
        I.cyl.push({ x: p.x, y: p.y + p.h / 2, z: p.z, sx: 3, sy: p.h, sz: 3, c: 0xfbf6e9 });
        I.cyl.push({ x: p.x, y: p.y + p.h * 0.55, z: p.z, sx: 3.06, sy: 3, sz: 3.06, c: PAL.red });
        I.cyl.push({ x: p.x, y: p.y + p.h + 1.5, z: p.z, sx: 2, sy: 3, sz: 2, c: 0xffe9a8 });
        I.ball.push({ x: p.x, y: p.y + p.h + 3.2, z: p.z, sx: 2.5, sy: 1.6, sz: 2.5, c: PAL.red });
        break;
      case 'mole':
      case 'pier':
        propG.box(p.x - p.w / 2, -3, p.z - p.d / 2, p.x + p.w / 2, p.y + p.h / 2, p.z + p.d / 2, colJ(0xd9d2c2, 0.03), 6, 6);
        break;
      case 'containers':
        for (let k = 0; k < 3; k++) I.rbox.push({ x: p.x - 12 + k * 7, y: p.y + 1.3, z: p.z, sx: 2.5, sy: 2.6, sz: 12, c: [PAL.red, PAL.blue2, PAL.green2][k] });
        break;
      case 'fountain':
        I.cyl.push({ x: p.x, y: p.y + 0.3, z: p.z, sx: p.r, sy: 0.6, sz: p.r, c: PAL.cream });
        I.cyl.push({ x: p.x, y: p.y + 0.62, z: p.z, sx: p.r - 0.5, sy: 0.05, sz: p.r - 0.5, c: 0x8ec5e8 });
        I.cyl.push({ x: p.x, y: p.y + 1.5, z: p.z, sx: 0.5, sy: 3, sz: 0.5, c: PAL.cream });
        I.ball.push({ x: p.x, y: p.y + 3.2, z: p.z, sx: 0.9, sy: 0.9, sz: 0.9, c: 0x8ec5e8 });
        break;
      case 'van':
        I.rbox.push({ x: p.x, y: p.y + 1.35, z: p.z, sx: 2.2, sy: 2.1, sz: 5.2, ry: p.ry, c: 0xfbf6e9 });
        I.rbox.push({ x: p.x, y: p.y + 1.7, z: p.z, sx: 2.24, sy: 0.5, sz: 3.6, ry: p.ry, c: PAL.blue2 });
        break;
      case 'truck':
        I.rbox.push({ x: p.x, y: p.y + 0.95, z: p.z, sx: 2.6, sy: 0.9, sz: 9, c: 0x7a7f86 });
        I.rbox.push({ x: p.x, y: p.y + 1.75, z: p.z - 5.6, sx: 2.6, sy: 2.5, sz: 2.4, c: PAL.orange2 });
        I.rbox.push({ x: p.x, y: p.y + 2.3, z: p.z - 6.4, sx: 2.3, sy: 0.9, sz: 1.0, c: 0x4a6478 });
        break;
      case 'pallet':
        propG.box(p.x - 0.6, p.y, p.z - 0.6, p.x + 0.6, p.y + 0.15, p.z + 0.6, col(0xb99468));
        I.rbox.push({ x: p.x, y: p.y + 0.6, z: p.z, sx: 1.0, sy: 0.9, sz: 1.0, c: 0xdcc39a });
        break;
    }
  }
  if (craneG.p.length) G.add((root.craneMesh = craneG.mesh(plastic({ map: plainTex('#f0f0f0', 0.1, 1500, 3) }))));
  // ---- skybridges: rounded glass tubes between towers
  {
    const bg = new Geo();
    for (const sb of C.skybridges) {
      const cx = (sb.x0 + sb.x1) / 2,
        cz = (sb.z0 + sb.z1) / 2,
        w = sb.x1 - sb.x0,
        d = sb.z1 - sb.z0;
      tierMesh(bg, roofG2(), { x: cx, z: cz, w: w + (sb.axis === 'x' ? 0.6 : 0), d: d + (sb.axis === 'z' ? 0.6 : 0), y0: sb.y, y1: sb.y + 3 }, { r: 0.6, bay: 2.4, fl: 0.78, vy0: sb.y - 0.2, col: colJ(pick([PAL.cream, PAL.orange, PAL.blue, PAL.yellow]), 0.04), trim: col(0xffffff), roofCol: col(0xf2ede2), bevel: 0.5 });
      // the underside, so it reads as solid from below
      bg.quad([sb.x0, sb.y, sb.z0], [sb.x1, sb.y, sb.z0], [sb.x1, sb.y, sb.z1], [sb.x0, sb.y, sb.z1], [0, -1, 0], [[0, 0], [0.01, 0], [0.01, 0.01], [0, 0.01]], col(0xd9d2c2));
    }
    function roofG2() {
      return roofG2.g || (roofG2.g = new Geo());
    }
    if (bg.p.length) {
      const t = facadeTex('glass');
      G.add(bg.mesh(plastic({ map: t.map, emissiveMap: t.emissive, emissive: 0xffd9a0, emissiveIntensity: 0.6 })));
      G.add(roofG2().mesh(plastic({ map: roofTex() })));
    }
  }
  // ---- the monorail: a cream beam on round pylons, stations with orange canopies
  {
    const M = C.monorail;
    for (let k = 0; k < 4; k++) {
      const a = M.pts[k],
        b = M.pts[(k + 1) % 4],
        ax = a.z === b.z;
      propG.box(Math.min(a.x, b.x) - 0.8, M.y - 1.2, Math.min(a.z, b.z) - 0.8, Math.max(a.x, b.x) + 0.8, M.y, Math.max(a.z, b.z) + 0.8, col(PAL.cream), 6, 6);
      propG.box(Math.min(a.x, b.x) - (ax ? 0 : 0.25), M.y, Math.min(a.z, b.z) - (ax ? 0.25 : 0), Math.max(a.x, b.x) + (ax ? 0 : 0.25), M.y + 0.35, Math.max(a.z, b.z) + (ax ? 0.25 : 0), col(PAL.orange2));
    }
    for (const p of M.pylons) {
      I.cyl.push({ x: p.x, y: (p.y0 + p.y1) / 2, z: p.z, sx: 0.75, sy: p.y1 - p.y0, sz: 0.75, c: PAL.cream });
      I.cyl.push({ x: p.x, y: p.y1 - 0.3, z: p.z, sx: 1.3, sy: 0.7, sz: 1.3, c: PAL.cream2 });
      I.cyl.push({ x: p.x, y: p.y0 + 0.5, z: p.z, sx: 1.1, sy: 1.0, sz: 1.1, c: PAL.blue });
    }
    for (const st of M.stations) {
      const hx = st.alongX ? 16 : 2.4,
        hz = st.alongX ? 2.4 : 16;
      propG.box(st.px - hx, M.y - 1.0, st.pz - hz, st.px + hx, M.y - 0.4, st.pz + hz, col(PAL.cream), 4, 4);
      I.rbox.push({ x: st.px, y: M.y + 3.4, z: st.pz, sx: hx * 2 + 1, sy: 0.5, sz: hz * 2 + 1.2, c: PAL.orange });
      for (const e of [-0.8, 0, 0.8]) I.cyl.push({ x: st.px + (st.alongX ? e * hx : 0), y: M.y + 1.5, z: st.pz + (st.alongX ? 0 : e * hz), sx: 0.12, sy: 3.8, sz: 0.12, c: 0xf2efe6 });
      sign(signG, st.px, M.y + 4.6, st.pz, 2.2, 0.9, st.alongX ? 0 : Math.PI / 2, 6);
    }
  }
  // ---- bridges over the river: deck, pillars and rails from the collision boxes
  {
    const bg = new Geo();
    for (const pr of C.prims) {
      if (pr.kind !== 'bridge' && pr.kind !== 'pillar' && pr.kind !== 'rail') continue;
      if (pr.owner && C.objs.find(o => o.id === pr.owner && o.kind === 'monorail')) continue;
      const a = pr.aabb;
      bg.box(a.min.x, a.min.y, a.min.z, a.max.x, a.max.y - (pr.kind === 'bridge' ? 0.02 : 0), a.max.z, colJ(pr.kind === 'rail' ? PAL.orange2 : 0xe2dccd, 0.03), 4, 4);
    }
    G.add(bg.mesh(plastic({ map: plainTex('#f0f0f0', 0.1, 2000, 3) })));
  }
  // ---- street furniture: lamps along every street, café tables, vendor carts, vending machines, planters
  {
    for (const r of C.roads) {
      if (r.deck) continue;
      const dx = r.b.x - r.a.x,
        dz = r.b.z - r.a.z,
        L = Math.hypot(dx, dz),
        ux = dx / L,
        uz = dz / L;
      for (let t = 12; t < L - 8; t += 34)
        for (const sd of [-1, 1]) {
          const x = r.a.x + ux * t - uz * sd * (C.roadW / 2 + 0.6),
            z = r.a.z + uz * t + ux * sd * (C.roadW / 2 + 0.6),
            y = TR.h(x, z);
          I.lamp.push({ x, y: y + 2.6, z, sx: 0.09, sy: 5.2, sz: 0.09, c: 0x6f8f9a });
          I.bulb.push({ x: x + uz * sd * 0.5, y: y + 5.3, z: z - ux * sd * 0.5, sx: 0.34, sy: 0.34, sz: 0.34, c: 0xfff0c0 });
        }
    }
    for (const c of C.cells) {
      if (!urban(c)) continue;
      const dense = c.district === 'downtown' ? 9 : 6;
      for (let k = 0; k < dense; k++) {
        // along the pavement on one side of the block
        const side = layI(0, 3),
          u = layF(-HB + 6, HB - 6),
          off = HB - 1.9;
        const x = c.cx + (side < 2 ? u : (side === 2 ? -off : off)),
          z = c.cz + (side < 2 ? (side === 0 ? -off : off) : u),
          y = TR.h(x, z) + 0.13,
          ry = side < 2 ? 0 : Math.PI / 2;
        if (footprint(x, z, 0.4)) continue;
        const kind = lay();
        if (kind < 0.3) {
          // a vendor cart: a rounded box on wheels under a striped canopy
          I.rbox.push({ x, y: y + 0.75, z, sx: 2.0, sy: 1.0, sz: 1.1, ry, c: pick([PAL.red, PAL.yellow, PAL.blue, PAL.green]) });
          I.rbox.push({ x, y: y + 2.3, z, sx: 2.5, sy: 0.22, sz: 1.6, ry, c: pick([0xd9705a, 0x5f9fb8, 0xe8a53f]) });
          for (const e of [-0.9, 0.9]) I.cyl.push({ x: x + (side < 2 ? e : 0), y: y + 1.6, z: z + (side < 2 ? 0 : e), sx: 0.04, sy: 1.5, sz: 0.04, c: 0xf2efe6 });
          root.vents.push({ x, y: y + 2.6, z, small: true });
        } else if (kind < 0.5) I.rbox.push({ x, y: y + 0.95, z, sx: 1.0, sy: 1.9, sz: 0.8, ry, c: pick(PAL.accents) });
        else if (kind < 0.7) {
          // a planter with a round bush
          I.rbox.push({ x, y: y + 0.3, z, sx: 1.3, sy: 0.6, sz: 1.3, c: PAL.cream2 });
          I.ball.push({ x, y: y + 1.05, z, sx: 0.75, sy: 0.7, sz: 0.75, c: pick([0x8fbf7f, 0x7fb07a, 0xa9c98f]) });
        } else if (kind < 0.85) I.rbox.push({ x, y: y + 0.3, z, sx: 1.8, sy: 0.35, sz: 0.5, ry, c: 0xc9a06a });
        else I.rbox.push({ x, y: y + 0.6, z, sx: 0.6, sy: 1.2, sz: 0.6, c: pick([PAL.red, PAL.blue2]) }); // a post box
      }
      // an open-air café in any gap big enough: tables under parasols
      for (let k = 0; k < 14; k++) {
        const x = c.cx + layF(-HB + 5, HB - 5),
          z = c.cz + layF(-HB + 5, HB - 5);
        if (footprint(x, z, 2.2)) continue;
        const y = TR.h(x, z) + 0.13,
          cc = pick([0xd9705a, 0x5f9fb8, 0xe8a53f, 0x7fb07a, 0xf6efdf]);
        for (const [ox, oz] of [[0, 0], [2.6, 0.4], [0.5, 2.7]]) {
          if (footprint(x + ox, z + oz, 1.2)) continue;
          I.cyl.push({ x: x + ox, y: y + 0.38, z: z + oz, sx: 0.5, sy: 0.76, sz: 0.5, c: 0xfbf6e9 });
          I.cyl.push({ x: x + ox, y: y + 1.2, z: z + oz, sx: 0.04, sy: 2.4, sz: 0.04, c: 0x8a7f72 });
          I.cone.push({ x: x + ox, y: y + 2.35, z: z + oz, sx: 1.35, sy: 0.6, sz: 1.35, c: cc });
          for (const a of [0.6, 3.6]) I.cyl.push({ x: x + ox + Math.cos(a) * 0.85, y: y + 0.24, z: z + oz + Math.sin(a) * 0.85, sx: 0.22, sy: 0.48, sz: 0.22, c: cc });
        }
        break;
      }
    }
  }
  // ---- the far city: towers beyond the map fading into the haze, and airship masts on the horizon
  {
    const far = [];
    for (let k = 0; k < 900; k++) {
      const a = lay() * Math.PI * 2,
        cx = Math.cos(a),
        cz = Math.sin(a),
        edgeR = C.half / Math.max(Math.abs(cx), Math.abs(cz)),
        ex = cx * edgeR * 0.999,
        ez = cz * edgeR * 0.999,
        sea = TR.h(ex, ez) < 0.5;
      const r = edgeR + (sea ? layF(1350, 3300) : layF(230, 3200));
      const x = cx * r,
        z = cz * r;
      // clustered: taller toward a few far centres
      const cl = 0.5 + 0.5 * City.fbm(x / 600, z / 600),
        h = 30 + Math.pow(lay(), 2.2) * 260 * cl + (lay() < 0.03 ? 180 : 0),
        w = layF(22, 60);
      far.push({ x, y: (h + 16) / 2, z, sx: w, sy: h + 36, sz: w * layF(0.7, 1.3), ry: layF(0, 1.6), c: pick([PAL.cream, PAL.blue, PAL.orange, PAL.yellow, PAL.cream2, PAL.green, 0xd9c7c0]) });
    }
    const [c, g] = cnv(64, 128);
    noiseFill(g, 64, 128, '#f2efe8', 0.03, 100, 3);
    for (let y = 4; y < 128; y += 12)
      for (let x = 5; x < 64; x += 15) {
        rrect(g, x, y, 9, 7, 2);
        g.fillStyle = texRnd() < 0.25 ? '#ffdf9e' : '#8fa9b8';
        g.fill();
      }
    const ft = canvasTex(c);
    ft.repeat.set(2, 3);
    G.add(instMesh(roundedBoxGeo(1, 1, 1, 0.12, 3), far, new THREE.MeshLambertMaterial({ map: ft }), false, 0.06));
  }
  // ---- trees: round, soft canopies on short trunks
  {
    const leaf = C.trees.filter(t => t.kind === 'leaf'),
      pine = C.trees.filter(t => t.kind === 'pine');
    G.add(instMesh(new THREE.CylinderGeometry(1, 1.25, 1, 8), C.trees.map(t => ({ x: t.x, y: t.y + t.h * 0.3, z: t.z, sx: 0.26 * (t.r / 2.5), sy: t.h * 0.6, sz: 0.26 * (t.r / 2.5), c: 0x9a7556 })), new THREE.MeshLambertMaterial()));
    const ball = new THREE.SphereGeometry(1, 14, 10);
    const greens = [0x8fbf7f, 0x7fb07a, 0xa3c98a, 0x94c08a, 0x86b884];
    const puffs = [];
    for (const t of leaf) {
      puffs.push({ x: t.x, y: t.y + t.h * 0.72, z: t.z, sx: t.r, sy: t.r * 0.88, sz: t.r, c: greens[(t.x * 7 + t.z) & 3] });
      puffs.push({ x: t.x + t.r * 0.45, y: t.y + t.h * 0.6, z: t.z + t.r * 0.2, sx: t.r * 0.62, sy: t.r * 0.55, sz: t.r * 0.62, c: greens[(t.x * 3 + t.z) & 3] });
      puffs.push({ x: t.x - t.r * 0.4, y: t.y + t.h * 0.64, z: t.z - t.r * 0.3, sx: t.r * 0.58, sy: t.r * 0.5, sz: t.r * 0.58, c: greens[4] });
    }
    G.add(instMesh(ball, puffs, new THREE.MeshLambertMaterial(), true, 0.05));
    const pg = new THREE.SphereGeometry(1, 10, 8);
    pg.translate(0, 0.35, 0);
    const pines = [];
    for (const t of pine) for (let k = 0; k < 3; k++) pines.push({ x: t.x, y: t.y + t.h * (0.35 + k * 0.24), z: t.z, sx: t.r * (0.85 - k * 0.22), sy: t.h * 0.3, sz: t.r * (0.85 - k * 0.22), c: [0x5f9a6a, 0x6aa374, 0x74ad7e][k] });
    G.add(instMesh(pg, pines, new THREE.MeshLambertMaterial(), true, 0.05));
  }
  // ---- everything gathered: draw the instanced sets
  const lam = () => new THREE.MeshPhongMaterial({ shininess: 22, specular: 0x2a2a2a });
  G.add(propG.mesh(plastic({ map: plainTex('#f4f4f4', 0.08, 1500, 3) })));
  G.add(instMesh(new THREE.CylinderGeometry(1, 1, 1, 16), I.cyl.map(q => ({ ...q })), lam()));
  G.add(instMesh(new THREE.ConeGeometry(1, 1, 16), I.cone, lam()));
  G.add(instMesh(new THREE.SphereGeometry(1, 16, 12), I.ball, lam(), true, 0.05));
  G.add(instMesh(roundedBoxGeo(1, 1, 1, 0.16, 4), I.rbox, lam()));
  G.add(instMesh(new THREE.CylinderGeometry(1, 1, 1, 6), I.lamp, lam(), false));
  G.add(instMesh(new THREE.SphereGeometry(1, 10, 8), I.bulb, new THREE.MeshBasicMaterial(), false, 0));
  {
    // dishes: a shallow bowl
    const dg = new THREE.SphereGeometry(1, 14, 6, 0, Math.PI * 2, 0, Math.PI * 0.42);
    dg.scale(1, 0.45, 1);
    dg.rotateX(Math.PI);
    G.add(instMesh(dg, I.dish, new THREE.MeshPhongMaterial({ shininess: 30, side: THREE.DoubleSide })));
    // solar panels: a tilted dark-blue sheet with a grid
    const [c, g] = cnv(64, 64);
    g.fillStyle = '#35557c';
    g.fillRect(0, 0, 64, 64);
    g.strokeStyle = '#9fc0e0';
    g.lineWidth = 2;
    for (let k = 0; k <= 64; k += 16) {
      g.beginPath();
      g.moveTo(k, 0);
      g.lineTo(k, 64);
      g.moveTo(0, k);
      g.lineTo(64, k);
      g.stroke();
    }
    const pgeo = new THREE.BoxGeometry(3.2, 0.08, 1.8);
    pgeo.rotateX(-0.45);
    G.add(instMesh(pgeo, I.panel.map(q => ({ ...q, c: 0xffffff })), new THREE.MeshPhongMaterial({ map: canvasTex(c), shininess: 80, specular: 0x8899aa }), true, 0));
    // laundry: cloth that sways from its top edge (a little vertex shader nudge)
    const cg = new THREE.PlaneGeometry(0.62, 0.85, 1, 4);
    cg.translate(0, -0.42, 0);
    const cm = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    root.clothTime = { value: 0 };
    cm.onBeforeCompile = sh => {
      sh.uniforms.uTime = root.clothTime;
      sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n float ph = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.3;\n transformed.z += sin(uTime * 2.6 + ph) * 0.22 * (-position.y) + sin(uTime * 5.1 + ph * 1.3) * 0.05 * (-position.y);');
    };
    G.add(instMesh(cg, I.cloth, cm, false, 0.02));
  }
  // pads at the depot
  for (const [k, p] of C.depot.pads.entries()) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), new THREE.MeshLambertMaterial({ map: padTex(k ? 'H' : 'C', k ? '#ffa45c' : '#ffd166') }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(p.x, p.y + 0.01, p.z);
    m.receiveShadow = true;
    G.add(m);
  }
  // beacons: the mast's and the spire's red lights, the lighthouse lamp
  root.blinkers = [];
  for (const L of C.lights) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ color: L.color, map: glowTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    s.position.set(L.x, L.y, L.z);
    s.scale.setScalar(L.blink ? 6 : 9);
    s.userData = L;
    G.add(s);
    if (L.blink) root.blinkers.push(s);
  }
  return G;
}

// ---- the craft: a body, arms, motors and spinning props, scaled to the frame; a camera pod
function buildCraftMesh(kind, params) {
  const G = new THREE.Group();
  const arm = params.arm,
    D = params.D,
    heavy = kind !== 'courier';
  const dark = new THREE.MeshLambertMaterial({ color: heavy ? 0x2b2f33 : 0x1d1f22 }),
    accent = new THREE.MeshLambertMaterial({ color: heavy ? 0xff8a3d : 0xffd23f }),
    motorM = new THREE.MeshLambertMaterial({ color: 0x8a8f95 });
  const bodyW = heavy ? 0.36 : 0.06,
    bodyH = heavy ? 0.16 : 0.035,
    bodyL = heavy ? 0.5 : 0.14;
  const body = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, bodyL), dark);
  G.add(body);
  const top = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.8, bodyH * 0.5, bodyL * 0.6), accent);
  top.position.y = bodyH * 0.6;
  G.add(top);
  G.userData.props = [];
  for (const m of params.motors) {
    const a = new THREE.Mesh(new THREE.BoxGeometry(heavy ? 0.06 : 0.016, heavy ? 0.04 : 0.006, Math.hypot(m.pos.x, m.pos.z)), dark);
    a.position.set(m.pos.x / 2, 0, m.pos.z / 2);
    a.lookAt(m.pos.x, 0, m.pos.z);
    G.add(a);
    const mo = new THREE.Mesh(new THREE.CylinderGeometry(D * 0.06, D * 0.06, D * 0.07, 12), motorM);
    mo.position.set(m.pos.x, D * 0.03, m.pos.z);
    G.add(mo);
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(D / 2, 24),
      new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false })
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(m.pos.x, D * 0.075, m.pos.z);
    G.add(disc);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(D, D * 0.012, D * 0.07), new THREE.MeshLambertMaterial({ color: heavy ? 0x111111 : 0xff4a4a }));
    blade.position.copy(disc.position);
    G.add(blade);
    G.userData.props.push({ blade, spin: m.spin, disc });
  }
  // landing gear for the heavy lifter, a camera pod at the front
  if (heavy) {
    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.4, 0.03), dark);
      leg.position.set(sx * 0.2, -0.24, 0);
      G.add(leg);
      const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.7, 8), dark);
      skid.rotation.x = Math.PI / 2;
      skid.position.set(sx * 0.22, -0.44, 0);
      G.add(skid);
    }
    const pod = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), new THREE.MeshLambertMaterial({ color: 0x111111 }));
    pod.position.set(0, -0.1, -0.26);
    G.add(pod);
  } else {
    const cam = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.02), accent);
    cam.position.set(0, 0.02, -0.07);
    G.add(cam);
  }
  G.traverse(o => {
    if (o.isMesh) o.castShadow = true;
  });
  return G;
}

function buildLoadMesh(ld) {
  const h = ld.half;
  if (ld.kind === 'ball') {
    // a steel wrecking ball on a short chain
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.SphereGeometry(ld.radius || h.x, 24, 16), new THREE.MeshPhongMaterial({ color: 0x3a3d40, shininess: 50, specular: 0x666666 }));
    m.castShadow = true;
    g.add(m);
    const lug = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.025, 6, 12), new THREE.MeshLambertMaterial({ color: 0x555555 }));
    lug.position.y = h.y + 0.05;
    g.add(lug);
    const chain = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, h.y + 0.05, 0), new THREE.Vector3(0, h.y + (ld.strap || 0), 0)]), new THREE.LineBasicMaterial({ color: 0x222222 }));
    g.add(chain);
    return g;
  }
  if (ld.kind === 'ac') {
    const g = new THREE.Group();
    const side = new THREE.MeshLambertMaterial({ color: 0xd2d5d7 }),
      grille = new THREE.MeshLambertMaterial({ map: grilleTex() });
    const m = new THREE.Mesh(new THREE.BoxGeometry(h.x * 2, h.y * 2, h.z * 2), [side, side, grille, side, side, side]);
    g.add(m);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(h.x * 2 + 0.06, 0.06, h.z * 2 + 0.06), new THREE.MeshLambertMaterial({ color: 0x555555 }));
    frame.position.y = -h.y;
    g.add(frame);
    // lifting straps up to the hook ring
    const strap = new THREE.LineBasicMaterial({ color: 0x222222 });
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(sx * h.x, h.y, sz * h.z), new THREE.Vector3(0, h.y + 0.7, 0)]);
      g.add(new THREE.Line(geo, strap));
    }
    g.userData.liftTop = h.y + 0.7;
    g.traverse(o => o.isMesh && (o.castShadow = o.receiveShadow = true));
    return g;
  }
  const m = new THREE.Mesh(new THREE.BoxGeometry(h.x * 2, h.y * 2, h.z * 2), new THREE.MeshLambertMaterial({ map: boxTex() }));
  m.castShadow = true;
  const g = new THREE.Group();
  g.add(m);
  g.userData.liftTop = h.y;
  return g;
}

// ---- demolition: chunks drawn as instanced boxes per material (moved each frame once loose), dust puffs
function brickTex(base, mortar) {
  const [c, g] = cnv(128, 128);
  g.fillStyle = mortar;
  g.fillRect(0, 0, 128, 128);
  for (let r = 0; r < 8; r++)
    for (let k = -1; k < 5; k++) {
      g.fillStyle = base;
      g.globalAlpha = 0.8 + texRnd() * 0.2;
      g.fillRect(k * 32 + (r % 2) * 16 + 1, r * 16 + 1, 30, 14);
    }
  g.globalAlpha = 1;
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(0,0,0,${texRnd() * 0.15})`;
    g.fillRect(texRnd() * 128, texRnd() * 128, 2, 2);
  }
  return canvasTex(c);
}
const CHUNK_LOOK = {
  brick: () => new THREE.MeshLambertMaterial({ map: brickTex('#9a4e38', '#c9bfae') }),
  brick2: () => new THREE.MeshLambertMaterial({ map: brickTex('#7e3b2c', '#a89a88') }),
  slab: () => new THREE.MeshLambertMaterial({ map: plainTex('#a9a59c', 0.25, 3000, 2) }),
  steel: () => new THREE.MeshLambertMaterial({ color: 0x5d646b }),
  tank: () => new THREE.MeshLambertMaterial({ map: plainTex('#8c7a5e', 0.25, 2500, 3) })
};
class ChunkView {
  constructor(scene) {
    this.scene = scene;
    this.meshes = [];
    this.o = new THREE.Object3D();
  }
  build(chunks) {
    this.clear();
    const by = {};
    for (const c of chunks) (by[c.mat] = by[c.mat] || []).push(c);
    for (const mat in by) {
      const list = by[mat],
        m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), (CHUNK_LOOK[mat] || CHUNK_LOOK.slab)(), list.length);
      m.castShadow = m.receiveShadow = true;
      m.userData.list = list;
      m.frustumCulled = false;
      this.scene.add(m);
      this.meshes.push(m);
    }
    this.update(true);
  }
  update(all) {
    const o = this.o;
    for (const m of this.meshes) {
      let dirty = false;
      m.userData.list.forEach((c, k) => {
        if (!all && c.state !== 'free') return;
        o.position.set(c.pos.x, c.pos.y, c.pos.z);
        o.quaternion.set(c.q.x, c.q.y, c.q.z, c.q.w);
        o.scale.set(c.h.x * 2, c.h.y * 2, c.h.z * 2);
        o.updateMatrix();
        m.setMatrixAt(k, o.matrix);
        dirty = true;
      });
      if (dirty) m.instanceMatrix.needsUpdate = true;
    }
  }
  clear() {
    for (const m of this.meshes) {
      this.scene.remove(m);
      m.geometry.dispose();
    }
    this.meshes = [];
  }
}
// dust: a pool of soft sprites that puff out, rise a little and fade
class Dust {
  constructor(scene, n = 160) {
    this.p = [];
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xb8ab98, transparent: true, opacity: 0, depthWrite: false }));
      s.visible = false;
      scene.add(s);
      this.p.push({ s, t: 1, life: 1, v: new THREE.Vector3() });
    }
    this.i = 0;
  }
  puff(x, y, z, n = 8, size = 3) {
    for (let k = 0; k < n; k++) {
      const q = this.p[this.i++ % this.p.length];
      q.s.position.set(x + (Math.random() - 0.5) * 2, y + (Math.random() - 0.5) * 2, z + (Math.random() - 0.5) * 2);
      q.v.set((Math.random() - 0.5) * 3, Math.random() * 1.5, (Math.random() - 0.5) * 3);
      q.t = 0;
      q.life = 2 + Math.random() * 2;
      q.size = size * (0.6 + Math.random() * 0.8);
      q.s.visible = true;
    }
  }
  update(dt) {
    for (const q of this.p) {
      if (!q.s.visible) continue;
      q.t += dt;
      const f = q.t / q.life;
      if (f >= 1) {
        q.s.visible = false;
        continue;
      }
      q.s.position.addScaledVector(q.v, dt);
      q.v.multiplyScalar(1 - dt * 0.8);
      q.s.scale.setScalar(q.size * (1 + f * 2));
      q.s.material.opacity = 0.55 * (1 - f);
    }
  }
}
