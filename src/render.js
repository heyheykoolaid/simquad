// ============================================================ render: the city drawn from City.buildCity's description
// Merged geometry per material (a few dozen draw calls for the whole city), instanced trees, props and cars,
// procedural canvas textures. Shares the game's scope: THREE, scene, city.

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
// facades: 4 bays x 4 floors per tile; light wall (tinted per building by vertex colour), windows drawn dark/blue
function facadeTex(style) {
  const [c, g] = cnv(256, 256);
  const glass = style === 'glass',
    ware = style === 'warehouse';
  noiseFill(g, 256, 256, glass ? '#d8dde2' : '#eeeeee', 0.12, 2500, 2);
  for (let fy = 0; fy < 4; fy++)
    for (let bx = 0; bx < 4; bx++) {
      const x = bx * 64,
        y = fy * 64;
      if (ware) {
        // corrugated metal with a band of high windows
        g.fillStyle = 'rgba(0,0,0,0.08)';
        for (let k = 0; k < 64; k += 6) g.fillRect(x + k, y, 2, 64);
        if (fy === 0) {
          g.fillStyle = '#5f6d77';
          g.fillRect(x + 6, y + 14, 52, 14);
        }
        continue;
      }
      if (glass) {
        const lit = texRnd() < 0.25;
        g.fillStyle = lit ? '#7fa3bd' : ['#3c5568', '#456275', '#35505f'][(texRnd() * 3) | 0];
        g.fillRect(x + 2, y + 3, 60, 56);
        g.fillStyle = 'rgba(255,255,255,0.18)';
        g.beginPath();
        g.moveTo(x + 2, y + 59);
        g.lineTo(x + 40, y + 3);
        g.lineTo(x + 52, y + 3);
        g.lineTo(x + 14, y + 59);
        g.fill();
        g.fillStyle = '#c9d2da';
        g.fillRect(x, y + 58, 64, 6);
      } else {
        const house = style === 'house';
        const ww = house ? 26 : 34,
          wh = house ? 30 : 34;
        const wx = x + (64 - ww) / 2,
          wy = y + 16;
        if (house && fy === 3 && bx === 1) {
          g.fillStyle = '#5a3a28';
          g.fillRect(x + 20, y + 22, 24, 42); // a door on the ground floor (v runs up, so row 3 is the bottom)
          continue;
        }
        g.fillStyle = 'rgba(0,0,0,0.25)';
        g.fillRect(wx - 2, wy - 2, ww + 4, wh + 5);
        g.fillStyle = texRnd() < 0.15 ? '#c8b98a' : ['#2c3a44', '#334450', '#3b4a55'][(texRnd() * 3) | 0];
        g.fillRect(wx, wy, ww, wh);
        g.fillStyle = 'rgba(255,255,255,0.16)';
        g.fillRect(wx + 2, wy + 2, ww * 0.35, wh - 4);
        g.fillStyle = '#d9d9d9';
        g.fillRect(wx, wy + wh / 2 - 1, ww, 2);
        g.fillRect(wx + ww / 2 - 1, wy, 2, wh);
        if (style === 'brick') {
          g.fillStyle = 'rgba(0,0,0,0.09)';
          for (let k = 0; k < 64; k += 5) g.fillRect(x, y + k, 64, 1);
        }
      }
    }
  return canvasTex(c);
}
function roofTex() {
  const [c, g] = cnv(256, 256);
  noiseFill(g, 256, 256, '#9c9a95', 0.18, 6000, 2);
  g.strokeStyle = 'rgba(0,0,0,0.12)';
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
  noiseFill(g, 128, 512, '#45474a', 0.14, 5000, 1.5);
  g.fillStyle = '#d9d2b8'; // edge lines
  g.fillRect(6, 0, 3, 512);
  g.fillRect(119, 0, 3, 512);
  g.fillStyle = '#e8c44a'; // centre dashes
  for (let y = 0; y < 512; y += 128) g.fillRect(62, y, 4, 70);
  // the sidewalk kerb
  g.fillStyle = '#a8a59d';
  g.fillRect(0, 0, 5, 512);
  g.fillRect(123, 0, 5, 512);
  return canvasTex(c);
}
function plainTex(base, vary, n, s) {
  const [c, g] = cnv(256, 256);
  noiseFill(g, 256, 256, base, vary, n, s);
  return canvasTex(c);
}
function padTex(letter, ring = '#ffd23f') {
  const [c, g] = cnv(256, 256);
  g.fillStyle = '#3a3d40';
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = ring;
  g.lineWidth = 12;
  g.beginPath();
  g.arc(128, 128, 104, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#f2f2f2';
  g.font = 'bold 150px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(letter, 128, 136);
  return canvasTex(c, false);
}
function grilleTex() {
  const [c, g] = cnv(128, 128);
  g.fillStyle = '#c9ccce';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#2a2d30';
  g.beginPath();
  g.arc(64, 64, 50, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#8a8f93';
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
  noiseFill(g, 128, 128, '#b8885a', 0.1, 600, 2);
  g.fillStyle = '#c9b48a';
  g.fillRect(56, 0, 16, 128);
  g.fillStyle = '#3a2a1a';
  g.font = 'bold 20px sans-serif';
  g.fillText('SIM QUAD', 14, 40);
  return canvasTex(c, false);
}

// ---- a geometry accumulator: quads and boxes into one BufferGeometry
class Geo {
  constructor() {
    this.p = [];
    this.n = [];
    this.uv = [];
    this.c = [];
    this.i = [];
  }
  quad(a, b, c, d, n, uvs, col) {
    // a b c d counter-clockwise seen from the front
    const k = this.p.length / 3;
    for (const v of [a, b, c, d]) this.p.push(v[0], v[1], v[2]);
    for (let j = 0; j < 4; j++) this.n.push(n[0], n[1], n[2]);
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
  // an axis-aligned box, walls UV-tiled by (uScale, vScale) metres per tile
  box(x0, y0, z0, x1, y1, z1, col, us = 1, vs = 1, top = true, bottom = false) {
    const W = x1 - x0,
      D = z1 - z0,
      H = y1 - y0,
      v0 = 0,
      v1 = H / vs;
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], [[0, v0], [W / us, v0], [W / us, v1], [0, v1]], col);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], [[0, v0], [W / us, v0], [W / us, v1], [0, v1]], col);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], [[0, v0], [D / us, v0], [D / us, v1], [0, v1]], col);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], [[0, v0], [D / us, v0], [D / us, v1], [0, v1]], col);
    if (top) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], [[x0 / us, z1 / us], [x1 / us, z1 / us], [x1 / us, z0 / us], [x0 / us, z0 / us]], col);
    if (bottom) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], col);
  }
  mesh(mat) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.castShadow = m.receiveShadow = true;
    return m;
  }
}
const col = hex => new THREE.Color(hex);
const colJ = (hex, j) => {
  const c = new THREE.Color(hex);
  c.offsetHSL(0, 0, (texRnd() - 0.5) * j);
  return c;
};

// ---- the sky: a big sphere, horizon haze to a deep blue, a soft sun
function makeSky(sunDir) {
  const g = new THREE.SphereGeometry(4000, 32, 16);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { sun: { value: sunDir.clone().normalize() } },
    vertexShader: 'varying vec3 vd; void main(){ vd = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 sun; varying vec3 vd;
      void main(){ float h = max(vd.y, 0.0);
        vec3 col = mix(vec3(0.78,0.85,0.92), vec3(0.32,0.53,0.82), pow(h, 0.6));
        col = mix(col, vec3(0.62,0.66,0.64), smoothstep(0.0, -0.08, vd.y));
        float s = max(dot(vd, sun), 0.0);
        col += vec3(1.0,0.92,0.75) * (pow(s, 400.0) * 1.2 + pow(s, 12.0) * 0.18);
        gl_FragColor = vec4(col, 1.0); }`
  });
  const s = new THREE.Mesh(g, m);
  s.renderOrder = -1;
  s.frustumCulled = false;
  return s;
}

function buildCityMeshes(C, root) {
  const G = new THREE.Group();
  const TR = C.terrain;
  // ---- terrain
  {
    const N = 280,
      geo = new THREE.PlaneGeometry(C.size, C.size, N, N);
    geo.rotateX(-Math.PI / 2);
    const P = geo.attributes.position,
      cols = new Float32Array(P.count * 3);
    const cellOf = (x, z) => {
      const i = Math.round(x / 92),
        j = Math.round(z / 92);
      return C.cells.find(c => c.i === i && c.j === j);
    };
    const cellCache = new Map();
    for (let k = 0; k < P.count; k++) {
      const x = P.getX(k),
        z = P.getZ(k),
        h = TR.h(x, z);
      P.setY(k, h);
      const n = TR.n(x, z),
        f = City.fbm(x / 60, z / 60);
      let c;
      if (h < 0.4) c = col(0x6b6a55);
      else if (h < 1.7) c = col(0xc8b98a);
      else {
        c = new THREE.Color().setHSL(0.24 + f * 0.03, 0.38 + f * 0.1, 0.33 + f * 0.05);
        const forest = City.sstep(150, 700, -x - z * 0.9 + 80);
        c.lerp(col(0x2f4a2a), forest * 0.55);
        if (n.y < 0.82) c.lerp(col(0x7b7466), City.sstep(0.82, 0.62, n.y));
        if (h > 70) c.lerp(col(0x8a8577), City.sstep(70, 95, h) * 0.6);
        const key = Math.round(x / 92) + ',' + Math.round(z / 92);
        let cell = cellCache.get(key);
        if (cell === undefined) cellCache.set(key, (cell = cellOf(x, z) || null));
        if (cell && cell.city && Math.abs(x - cell.cx) < 37 && Math.abs(z - cell.cz) < 37) {
          if (cell.district === 'downtown' || cell.district === 'midtown' || cell.district === 'harbour' || cell.special === 'depot' || cell.special === 'yard')
            c = colJ(cell.special ? 0x8f8c86 : 0xa9a59c, 0.04);
        }
      }
      cols[k * 3] = c.r;
      cols[k * 3 + 1] = c.g;
      cols[k * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    geo.computeVertexNormals();
    const uv = geo.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * N * 0.6, uv.getY(k) * N * 0.6);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: plainTex('#b8b8b8', 0.35, 9000, 2) });
    const m = new THREE.Mesh(geo, mat);
    m.receiveShadow = true;
    G.add(m);
    // the sea and the river
    const wg = new THREE.PlaneGeometry(6000, 6000);
    wg.rotateX(-Math.PI / 2);
    const water = new THREE.Mesh(wg, new THREE.MeshPhongMaterial({ color: 0x2f5f7a, shininess: 90, specular: 0x88aacc, transparent: true, opacity: 0.88 }));
    water.position.y = 0.05;
    water.receiveShadow = true;
    G.add(water);
    root.water = water;
  }
  // ---- streets: ribbons on the ground (or the bridge deck), plain squares at the crossings
  {
    const geoR = new Geo(),
      geoX = new Geo(),
      W = 14,
      grey = col(0xffffff);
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
        const a = [x0 - px, y(x0 - px, z0 - pz), z0 - pz],
          b = [x0 + px, y(x0 + px, z0 + pz), z0 + pz],
          c = [x1 + px, y(x1 + px, z1 + pz), z1 + pz],
          d = [x1 - px, y(x1 - px, z1 - pz), z1 - pz];
        geoR.quad(a, b, c, d, [0, 1, 0], [[0, t0 / 16], [1, t0 / 16], [1, t1 / 16], [0, t1 / 16]], grey);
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
      geoX.quad([e.x - h, y, e.z + h], [e.x + h, y, e.z + h], [e.x + h, y, e.z - h], [e.x - h, y, e.z - h], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], grey);
    }
    const mr = geoR.mesh(new THREE.MeshLambertMaterial({ map: asphaltTex(), vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    mr.castShadow = false;
    G.add(mr);
    const mx = geoX.mesh(new THREE.MeshLambertMaterial({ map: plainTex('#45474a', 0.14, 3000, 1.5), vertexColors: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    mx.castShadow = false;
    G.add(mx);
  }
  // ---- buildings: walls per style (facade texture), roofs, pitched roofs
  const STY = { glass: [3.2, 3.8], office: [3.4, 3.6], brick: [3.0, 3.2], house: [3.0, 3.0], warehouse: [6, 9] };
  const walls = {},
    roofG = new Geo(),
    pitchG = new Geo(),
    concG = new Geo();
  root.buildingMeshes = {};
  for (const b of C.buildings) {
    const [bay, fl] = STY[b.style];
    const g = walls[b.style] || (walls[b.style] = new Geo());
    const x0 = b.x - b.w / 2,
      x1 = b.x + b.w / 2,
      z0 = b.z - b.d / 2,
      z1 = b.z + b.d / 2;
    const c = colJ(b.color, 0.05);
    // walls only (top separately); v runs from the ground floor: offset so windows start at the ground
    const H = b.top - b.base,
      off = (b.groundY - b.base) / (fl * 4);
    const k = g.p.length / 3;
    g.box(x0, b.base, z0, x1, b.top, z1, c, bay * 4, fl * 4, false);
    for (let j = k; j < g.p.length / 3; j++) g.uv[j * 2 + 1] -= off;
    // the renovation's top floor is bare concrete
    if (b.site) concG.box(x0 + 0.05, b.top - 3.6, z0 - 0.05, x1 - 0.05, b.top + 0.05, z1 + 0.05, col(0xb5b1a8), 4, 4, false);
    // roof with a parapet
    if (!b.pitched) {
      roofG.quad([x0, b.top, z1], [x1, b.top, z1], [x1, b.top, z0], [x0, b.top, z0], [0, 1, 0], [[x0 / 8, z1 / 8], [x1 / 8, z1 / 8], [x1 / 8, z0 / 8], [x0 / 8, z0 / 8]], colJ(0xffffff, 0.08));
      if (b.top - b.groundY > 9) {
        const p = 0.35,
          ph = 0.9,
          pc = colJ(0xd0ccc4, 0.06);
        roofG.box(x0, b.top, z0, x1, b.top + ph, z0 + p, pc, 4, 4);
        roofG.box(x0, b.top, z1 - p, x1, b.top + ph, z1, pc, 4, 4);
        roofG.box(x0, b.top, z0, x0 + p, b.top + ph, z1, pc, 4, 4);
        roofG.box(x1 - p, b.top, z0, x1, b.top + ph, z1, pc, 4, 4);
      }
    }
  }
  const wallMats = {};
  for (const s in walls) {
    wallMats[s] = new THREE.MeshLambertMaterial({ map: facadeTex(s), vertexColors: true });
    if (s === 'glass') wallMats[s] = new THREE.MeshPhongMaterial({ map: facadeTex(s), vertexColors: true, shininess: 60, specular: 0x556677 });
    G.add((root.buildingMeshes[s] = walls[s].mesh(wallMats[s])));
  }
  G.add(roofG.mesh(new THREE.MeshLambertMaterial({ map: roofTex(), vertexColors: true })));
  if (concG.p.length) G.add(root.bareMesh = concG.mesh(new THREE.MeshLambertMaterial({ map: plainTex('#bdb9b0', 0.2, 4000, 2), vertexColors: true })));
  // pitched house roofs (gable along the long side)
  for (const p of C.props.filter(q => q.kind === 'roof')) {
    const c = colJ(p.color, 0.06),
      x0 = p.x - p.w / 2,
      x1 = p.x + p.w / 2,
      z0 = p.z - p.d / 2,
      z1 = p.z + p.d / 2,
      y = p.y,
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
    const t = (() => {
      const [c, g] = cnv(64, 64);
      noiseFill(g, 64, 64, '#dddddd', 0.2, 300, 2);
      g.fillStyle = 'rgba(0,0,0,0.25)';
      for (let y = 0; y < 64; y += 8) g.fillRect(0, y, 64, 2);
      return canvasTex(c);
    })();
    G.add(pitchG.mesh(new THREE.MeshLambertMaterial({ map: t, vertexColors: true, side: THREE.DoubleSide })));
  }
  // ---- props: boxes into one mesh, round things instanced
  const propG = new Geo(),
    craneG = new Geo();
  const instances = { cyl: [], cone: [] };
  for (const p of C.props) {
    switch (p.kind) {
      case 'ac':
        propG.box(p.x - 0.7, p.y - 0.6, p.z - 0.5, p.x + 0.7, p.y + 0.6, p.z + 0.5, colJ(0xc4c7c9, 0.06));
        break;
      case 'stair':
        propG.box(p.x - 2, p.y - 1.6, p.z - 1.5, p.x + 2, p.y + 1.6, p.z + 1.5, colJ(0xb9b4aa, 0.05), 4, 4);
        break;
      case 'tank':
        instances.cyl.push({ x: p.x, y: p.y + 2.6, z: p.z, r: p.r, h: 3.4, c: 0x7a5a3c });
        instances.cyl.push({ x: p.x, y: p.y + 0.45, z: p.z, r: p.r * 0.15, h: 0.9, c: 0x3a3a3a });
        instances.cone.push({ x: p.x, y: p.y + 4.7, z: p.z, r: p.r * 1.05, h: 0.9, c: 0x5a4030 });
        break;
      case 'crane': {
        const y = p.y,
          H = p.h,
          propG = craneG;
        propG.box(p.x - 1.2, y, p.z - 1.2, p.x + 1.2, y + H, p.z + 1.2, col(0xe8b41c), 2.4, 2.4);
        // the jib: along +x rotated by ry, drawn as a slim box (axis aligned approximation along x)
        propG.box(p.x - 12, y + H - 1, p.z - 0.8, p.x + p.jib, y + H + 0.6, p.z + 0.8, col(0xe8b41c), 2, 2);
        propG.box(p.x - 12, y + H - 4, p.z - 1.4, p.x - 6, y + H - 1, p.z + 1.4, col(0x777777));
        propG.box(p.x - 1.6, y + H - 3.6, p.z - 1.6, p.x + 1.6, y + H - 1, p.z + 1.6, col(0xdddddd));
        root.crane = p;
        break;
      }
      case 'mast':
        instances.cyl.push({ x: p.x, y: p.y + p.h / 2, z: p.z, r: 1.4, h: p.h, c: 0xc8c8c8, bands: true });
        for (let k = 0; k < 6; k++) instances.cyl.push({ x: p.x, y: p.y + (k + 0.5) * (p.h / 6), z: p.z, r: 1.45, h: p.h / 12, c: 0xd03a2a });
        instances.cyl.push({ x: p.x, y: p.y + 2, z: p.z, r: 4, h: 4, c: 0x888888 });
        break;
      case 'lighthouse':
        instances.cyl.push({ x: p.x, y: p.y + p.h / 2, z: p.z, r: 3, h: p.h, c: 0xf2f0ea });
        instances.cyl.push({ x: p.x, y: p.y + p.h * 0.55, z: p.z, r: 3.05, h: 3, c: 0xc0392b });
        instances.cyl.push({ x: p.x, y: p.y + p.h + 1.5, z: p.z, r: 2, h: 3, c: 0xfff2b0 });
        instances.cone.push({ x: p.x, y: p.y + p.h + 3.8, z: p.z, r: 2.6, h: 1.8, c: 0xc0392b });
        break;
      case 'mole':
      case 'pier':
        propG.box(p.x - p.w / 2, -3, p.z - p.d / 2, p.x + p.w / 2, p.y + p.h / 2, p.z + p.d / 2, colJ(0x9c9890, 0.04), 6, 6);
        break;
      case 'containers':
        for (let k = 0; k < 3; k++)
          propG.box(p.x - 12 + k * 7 - 1.25, p.y, p.z - 6, p.x - 12 + k * 7 + 1.25, p.y + 2.6, p.z + 6, col([0xb0392b, 0x2b6cb0, 0x2f8a4c][k]));
        break;
      case 'fountain':
        instances.cyl.push({ x: p.x, y: p.y + 0.3, z: p.z, r: p.r, h: 0.6, c: 0xbab6ad });
        instances.cyl.push({ x: p.x, y: p.y + 0.62, z: p.z, r: p.r - 0.5, h: 0.05, c: 0x4f8fb0 });
        instances.cyl.push({ x: p.x, y: p.y + 1.5, z: p.z, r: 0.5, h: 3, c: 0xbab6ad });
        break;
      case 'van':
        propG.box(p.x - 1.1, p.y + 0.3, p.z - 2.6, p.x + 1.1, p.y + 2.4, p.z + 2.6, col(0xf3f3f0));
        propG.box(p.x - 1.12, p.y + 1.4, p.z - 2.2, p.x + 1.12, p.y + 1.9, p.z + 1.2, col(0x2f6db5));
        break;
      case 'truck':
        propG.box(p.x - 1.3, p.y + 0.5, p.z - 4.5, p.x + 1.3, p.y + 1.4, p.z + 4.5, col(0x55595e));
        propG.box(p.x - 1.3, p.y + 0.5, p.z - 6.8, p.x + 1.3, p.y + 3.0, p.z - 4.4, col(0xd04a2a));
        propG.box(p.x - 1.32, p.y + 1.9, p.z - 6.85, p.x + 1.32, p.y + 2.7, p.z - 6.2, col(0x223344));
        break;
      case 'pallet':
        propG.box(p.x - 0.6, p.y, p.z - 0.6, p.x + 0.6, p.y + 0.15, p.z + 0.6, col(0xa07a4a));
        propG.box(p.x - 0.5, p.y + 0.15, p.z - 0.5, p.x + 0.5, p.y + 1.0, p.z + 0.5, col(0xc9a774));
        break;
    }
  }
  const propMat = new THREE.MeshLambertMaterial({ map: plainTex('#e0e0e0', 0.15, 2000, 2), vertexColors: true });
  G.add(propG.mesh(propMat));
  if (craneG.p.length) G.add((root.craneMesh = craneG.mesh(propMat)));
  // the bridges: deck, pillars and rails come from the collision boxes
  {
    const bg = new Geo();
    for (const pr of C.prims) {
      if (pr.kind !== 'bridge' && pr.kind !== 'pillar' && pr.kind !== 'rail') continue;
      const a = pr.aabb;
      bg.box(a.min.x, a.min.y, a.min.z, a.max.x, a.max.y - (pr.kind === 'bridge' ? 0.02 : 0), a.max.z, colJ(pr.kind === 'rail' ? 0x6c7a86 : 0xa8a49c, 0.03), 4, 4);
    }
    G.add(bg.mesh(new THREE.MeshLambertMaterial({ map: plainTex('#dddddd', 0.15, 3000, 2), vertexColors: true })));
  }
  // round props: instanced cylinders and cones
  const inst = (geo, list, mat) => {
    if (!list.length) return;
    const m = new THREE.InstancedMesh(geo, mat, list.length),
      o = new THREE.Object3D();
    list.forEach((q, k) => {
      o.position.set(q.x, q.y, q.z);
      o.scale.set(q.r, q.h, q.r);
      o.updateMatrix();
      m.setMatrixAt(k, o.matrix);
      m.setColorAt(k, colJ(q.c, 0.04));
    });
    m.castShadow = m.receiveShadow = true;
    G.add(m);
  };
  inst(new THREE.CylinderGeometry(1, 1, 1, 18), instances.cyl, new THREE.MeshLambertMaterial());
  inst(new THREE.ConeGeometry(1, 1, 18), instances.cone, new THREE.MeshLambertMaterial());
  // trees
  {
    const leaf = C.trees.filter(t => t.kind === 'leaf'),
      pine = C.trees.filter(t => t.kind === 'pine');
    const trunks = C.trees.map(t => ({ x: t.x, y: t.y + t.h * 0.3, z: t.z, r: 0.22 * (t.r / 2.5), h: t.h * 0.6, c: 0x5b4330 }));
    inst(new THREE.CylinderGeometry(1, 1.3, 1, 6), trunks, new THREE.MeshLambertMaterial());
    const can = new THREE.IcosahedronGeometry(1, 1);
    const lm = new THREE.InstancedMesh(can, new THREE.MeshLambertMaterial({ flatShading: true }), leaf.length),
      o = new THREE.Object3D();
    leaf.forEach((t, k) => {
      o.position.set(t.x, t.y + t.h * 0.72, t.z);
      o.scale.set(t.r, t.r * 0.9, t.r);
      o.rotation.y = t.x;
      o.updateMatrix();
      lm.setMatrixAt(k, o.matrix);
      lm.setColorAt(k, new THREE.Color().setHSL(0.26 + (texRnd() - 0.5) * 0.06, 0.45, 0.26 + texRnd() * 0.1));
    });
    lm.castShadow = lm.receiveShadow = true;
    G.add(lm);
    const pm = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 7), new THREE.MeshLambertMaterial({ flatShading: true }), pine.length);
    pine.forEach((t, k) => {
      o.position.set(t.x, t.y + t.h * 0.62, t.z);
      o.scale.set(t.r * 0.8, t.h * 0.95, t.r * 0.8);
      o.updateMatrix();
      pm.setMatrixAt(k, o.matrix);
      pm.setColorAt(k, new THREE.Color().setHSL(0.33, 0.35, 0.18 + texRnd() * 0.07));
    });
    pm.castShadow = pm.receiveShadow = true;
    G.add(pm);
  }
  // pads at the depot
  for (const [k, p] of C.depot.pads.entries()) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), new THREE.MeshLambertMaterial({ map: padTex(k ? 'H' : 'C', k ? '#ff8a3d' : '#ffd23f') }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(p.x, p.y + 0.01, p.z);
    m.receiveShadow = true;
    G.add(m);
  }
  // beacons: the mast's red light, the lighthouse lamp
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
