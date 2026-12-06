// Sim Quad — the city: terrain (hills, a river, the harbour and the sea), streets, buildings, rooftops, trees and landmarks.
// Pure JS (runs in Node for tests): builds the collision world and a description the game draws. Seeded: the same city
// every time. Units: metres. +x east, +z south, +y up. Water level is y = 0.
(function (root) {
  'use strict';
  const S = root.Sim;
  const { v3, makeBox, makeCapsule, makeSphere } = S;

  // ---------------------------------------------------------------- seeded noise
  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      return (s >>> 0) / 4294967296;
    };
  }
  const hash = (i, j) => {
    let h = (i * 374761393 + j * 668265263) ^ 0x5bd1e995;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const sstep = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  function vnoise(x, z) {
    const i = Math.floor(x),
      j = Math.floor(z),
      fx = x - i,
      fz = z - j,
      u = fx * fx * (3 - 2 * fx),
      w = fz * fz * (3 - 2 * fz);
    const a = hash(i, j),
      b = hash(i + 1, j),
      c = hash(i, j + 1),
      d = hash(i + 1, j + 1);
    return (a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w) * 2 - 1;
  }
  const fbm = (x, z) => vnoise(x, z) * 0.6 + vnoise(x * 2.1 + 17, z * 2.1 - 9) * 0.28 + vnoise(x * 4.3 - 5, z * 4.3 + 31) * 0.12;

  // ---------------------------------------------------------------- terrain
  const SIZE = 1400, // the map is SIZE x SIZE, centred on 0
    HALF = SIZE / 2,
    SEA_Z = 500, // the coast runs east-west about here
    RIVER_W = 24; // half width of the water
  const riverX = z => -190 + 55 * Math.sin(z / 170) + 18 * Math.sin(z / 61 + 1.3);
  function terrainRaw(x, z) {
    let h = 3 + 1.3 * fbm(x / 140, z / 140);
    // hills in the north-west, a ridge along the north edge
    const w = Math.pow(sstep(200, 900, -x - z * 0.9 + 80), 1.3),
      ridge = sstep(-420, -640, z) * 0.7;
    h += Math.max(w, ridge) * (58 + 30 * fbm(x / 160 + 4, z / 160 - 2)) + 6 * Math.max(w, ridge) * fbm(x / 40, z / 40);
    // a smaller rise in the east
    h += 22 * Math.pow(sstep(380, 680, x), 1.5) * (0.7 + 0.3 * fbm(x / 90, z / 90 + 5)) * (1 - sstep(300, 470, z));
    // the river cuts a channel down to the sea
    const dr = Math.abs(x - riverX(z)),
      c = 1 - sstep(RIVER_W - 2, RIVER_W + 26, dr);
    h = h + (-3.5 - h) * c;
    // the sea
    const coast = SEA_Z + 28 * fbm(x / 210, 3.7),
      s = sstep(coast - 30, coast + 40, z);
    h = h + (-9 - h) * s;
    // the edge of the world: the land rises into hills (not in the sea)
    const e = Math.max(Math.abs(x), z < 0 ? -z : 0) - (HALF - 90);
    if (e > 0) h += Math.pow(e / 90, 2) * 45;
    return h;
  }
  // a grid cache: the physics asks thousands of times a second; bilinear between 2 m samples
  const TG = 2,
    TN = SIZE / TG + 1,
    TH = new Float32Array(TN * TN);
  for (let j = 0; j < TN; j++) for (let i = 0; i < TN; i++) TH[j * TN + i] = terrainRaw(-HALF + i * TG, -HALF + j * TG);
  const flats = []; // pads levelled under buildings and roads: { x0, x1, z0, z1, y }
  function terrainH(x, z) {
    const fx = Math.max(0, Math.min(TN - 1.001, (x + HALF) / TG)),
      fz = Math.max(0, Math.min(TN - 1.001, (z + HALF) / TG)),
      i = Math.floor(fx),
      j = Math.floor(fz),
      u = fx - i,
      w = fz - j;
    const a = TH[j * TN + i],
      b = TH[j * TN + i + 1],
      c = TH[(j + 1) * TN + i],
      d = TH[(j + 1) * TN + i + 1];
    return a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w;
  }
  function terrainN(x, z) {
    const e = 1,
      hx = terrainH(x + e, z) - terrainH(x - e, z),
      hz = terrainH(x, z + e) - terrainH(x, z - e),
      l = Math.hypot(hx, 2 * e, hz);
    return v3(-hx / l, (2 * e) / l, -hz / l);
  }
  // flatten an area of the terrain grid (roads, building pads), easing the edges
  function flatten(x0, x1, z0, z1, y, ease = 8) {
    const i0 = Math.max(0, Math.floor((x0 - ease + HALF) / TG)),
      i1 = Math.min(TN - 1, Math.ceil((x1 + ease + HALF) / TG)),
      j0 = Math.max(0, Math.floor((z0 - ease + HALF) / TG)),
      j1 = Math.min(TN - 1, Math.ceil((z1 + ease + HALF) / TG));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = -HALF + i * TG,
          z = -HALF + j * TG,
          dx = Math.max(x0 - x, 0, x - x1),
          dz = Math.max(z0 - z, 0, z - z1),
          d = Math.hypot(dx, dz),
          k = 1 - sstep(0, ease, d),
          idx = j * TN + i;
        if (TH[idx] < 0.5) continue; // never fill the river or the sea
        TH[idx] = TH[idx] + (y - TH[idx]) * k;
      }
    flats.push({ x0, x1, z0, z1, y });
  }
  const minOver = (x0, x1, z0, z1) => {
    let m = Infinity,
      M = -Infinity;
    for (let z = z0; z <= z1 + 0.01; z += (z1 - z0) / 4)
      for (let x = x0; x <= x1 + 0.01; x += (x1 - x0) / 4) {
        const h = terrainH(x, z);
        m = Math.min(m, h);
        M = Math.max(M, h);
      }
    return { min: m, max: M };
  };

  // ---------------------------------------------------------------- the city
  function buildCity(seed = 7) {
    const R = rng(seed),
      ri = (a, b) => a + Math.floor(R() * (b - a + 1)),
      rf = (a, b) => a + R() * (b - a);
    const prims = [],
      objs = [],
      buildings = [],
      roads = [],
      trees = [],
      props = [],
      roofs = [],
      lights = [];
    let nid = 0;
    const addBox = (c, h, owner, extra = {}) => {
      const b = makeBox(c, h, extra.ry || 0);
      Object.assign(b, { owner }, extra);
      prims.push(b);
      return b;
    };
    const BLOCK = 92,
      ROAD = 14,
      DT = v3(70, 0, -40); // downtown's middle
    const NB = Math.floor((SIZE - 200) / BLOCK / 2);
    const isWater = (x, z) => terrainH(x, z) < 0.6;
    const nearRiver = (x, z, m) => Math.abs(x - riverX(z)) < RIVER_W + m;
    const district = (x, z) => {
      const d = Math.hypot(x - DT.x, z - DT.z);
      if (z > SEA_Z - 140 && x > riverX(z)) return 'harbour';
      if (d < 255) return 'downtown';
      if (d < 480) return 'midtown';
      return 'suburb';
    };
    // ---- streets: a grid; a segment is kept where its ground is land, bridges where it crosses the river
    const roadLines = [];
    for (let k = -NB; k <= NB + 1; k++) {
      const c = k * BLOCK - BLOCK / 2;
      roadLines.push({ dir: 'x', c }); // runs east-west at z = c
      roadLines.push({ dir: 'z', c }); // runs north-south at x = c
    }
    const span = NB * BLOCK + BLOCK / 2;
    const cells = [];
    for (let i = -NB; i <= NB; i++)
      for (let j = -NB; j <= NB; j++) {
        const cx = i * BLOCK,
          cz = j * BLOCK;
        cells.push({ i, j, cx, cz });
      }
    // a cell is city when its middle is dry land, away from the river, not too steep and not in the hills
    const hillW = (x, z) => sstep(200, 900, -x - z * 0.9 + 80);
    for (const c of cells) {
      const half = (BLOCK - ROAD) / 2,
        r = minOver(c.cx - half, c.cx + half, c.cz - half, c.cz + half);
      c.min = r.min;
      c.max = r.max;
      c.water = isWater(c.cx, c.cz) || r.min < 0.8;
      c.river = nearRiver(c.cx, c.cz, 52);
      c.steep = r.max - r.min > 14;
      c.hill = hillW(c.cx, c.cz) > 0.45;
      c.edge = Math.abs(c.cx) > HALF - 140 || c.cz < -HALF + 140 || c.cz > SEA_Z + 40;
      c.district = district(c.cx, c.cz);
      c.city = !c.water && !c.river && !c.edge && !c.steep && !(c.hill && hillW(c.cx, c.cz) > 0.55);
    }
    const cellAt = (i, j) => cells.find(c => c.i === i && c.j === j);
    // special places
    const DEPOT = cellAt(-1, 1),
      PARK = cellAt(1, 0),
      SITE = cellAt(2, -1),
      YARD = cellAt(-1, 2);
    for (const c of [DEPOT, PARK, SITE, YARD]) if (c) c.city = true;
    // the condemned lot: a flat city block a short hop from the depot, cleared by the wrecking drone
    const DEMO = cells
      .filter(c => c.city && ![DEPOT, PARK, SITE, YARD].includes(c) && c.max - c.min < 4 && (c.district === 'midtown' || c.district === 'suburb'))
      .map(c => ({ c, d: Math.hypot(c.cx - DEPOT.cx, c.cz - DEPOT.cz) }))
      .filter(o => o.d > 150)
      .sort((a, b) => a.d - b.d)[0].c;
    // roads: between two city or special cells, or over the river between two city cells
    const roadSeg = (ax, az, bx, bz) => {
      const midx = (ax + bx) / 2,
        midz = (az + bz) / 2;
      if (isWater(midx, midz) || isWater(ax, az) || isWater(bx, bz)) return; // no street into the water (bridges are added below)
      roads.push({ a: { x: ax, z: az }, b: { x: bx, z: bz }, w: ROAD });
    };
    for (const c of cells) {
      if (!c.city) continue;
      const half = BLOCK / 2;
      // each city cell owns its north and west street edges, and the south / east when the neighbour isn't city
      const N = cellAt(c.i, c.j - 1),
        Wc = cellAt(c.i - 1, c.j),
        Sc = cellAt(c.i, c.j + 1),
        E = cellAt(c.i + 1, c.j);
      roadSeg(c.cx - half, c.cz - half, c.cx + half, c.cz - half);
      roadSeg(c.cx - half, c.cz - half, c.cx - half, c.cz + half);
      if (!Sc || !Sc.city) roadSeg(c.cx - half, c.cz + half, c.cx + half, c.cz + half);
      if (!E || !E.city) roadSeg(c.cx + half, c.cz - half, c.cx + half, c.cz + half);
    }
    // bridges: the east-west streets that cross the river between city cells on both banks
    for (let j = -NB; j <= NB; j++) {
      const z = j * BLOCK - BLOCK / 2,
        rx = riverX(z);
      const west = cells.find(c => c.j === j && c.city && c.cx < rx && c.cx > rx - 3 * BLOCK),
        east = cells.find(c => c.j === j && c.city && c.cx > rx && c.cx < rx + 3 * BLOCK);
      if (!west || !east || z > SEA_Z - 60 || j % 2) continue;
      const ax = Math.max(...cells.filter(c => c.j === j && c.city && c.cx < rx).map(c => c.cx)) + BLOCK / 2,
        bx = Math.min(...cells.filter(c => c.j === j && c.city && c.cx > rx).map(c => c.cx)) - BLOCK / 2;
      if (bx - ax > 4 * BLOCK) continue;
      const y = Math.max(terrainH(ax, z), terrainH(bx, z)) + 1;
      const id = ++nid;
      objs.push({ id, kind: 'bridge', name: 'Bridge' });
      const deck = addBox(v3((ax + bx) / 2, y + 5.5, z), v3((bx - ax) / 2 + 6, 0.6, ROAD / 2 + 1), id, { kind: 'bridge' });
      roads.push({ a: { x: ax - 6, z }, b: { x: bx + 6, z }, w: ROAD, bridge: true, deckY: y + 6.1, deck });
      // ramps up from each bank, pillars into the river, rails
      for (const sx of [ax - 6, bx + 6]) flatten(sx - 20, sx + 20, z - ROAD / 2, z + ROAD / 2, y + 6.1, 30);
      for (let x = ax + 18; x < bx - 10; x += 34) addBox(v3(x, (y + 5) / 2 - 2, z), v3(1.6, (y + 5) / 2 + 2, 3.5), id, { kind: 'pillar' });
      for (const sz of [-1, 1])
        addBox(v3((ax + bx) / 2, y + 6.7, z + sz * (ROAD / 2 + 0.6)), v3((bx - ax) / 2 + 6, 0.5, 0.15), id, { kind: 'rail', noLand: true });
    }
    // level the ground under the streets
    for (const r of roads) {
      if (r.bridge) continue;
      const y0 = terrainH(r.a.x, r.a.z),
        y1 = terrainH(r.b.x, r.b.z);
      // a street follows the land at its ends but is level across
      const n = 8;
      for (let k = 0; k < n; k++) {
        const t0 = k / n,
          t1 = (k + 1) / n,
          x0 = r.a.x + (r.b.x - r.a.x) * t0,
          x1 = r.a.x + (r.b.x - r.a.x) * t1,
          z0 = r.a.z + (r.b.z - r.a.z) * t0,
          z1 = r.a.z + (r.b.z - r.a.z) * t1;
        const y = terrainH((x0 + x1) / 2, (z0 + z1) / 2),
          hw = ROAD / 2 + 2;
        flatten(Math.min(x0, x1) - (r.a.x === r.b.x ? hw : 0), Math.max(x0, x1) + (r.a.x === r.b.x ? hw : 0), Math.min(z0, z1) - (r.a.z === r.b.z ? hw : 0), Math.max(z0, z1) + (r.a.z === r.b.z ? hw : 0), y, 4);
      }
      r.y0 = y0;
      r.y1 = y1;
    }

    // ---- buildings
    // the palette: creamy off-whites, soft blues, warm oranges, dusty yellows, muted reds, gentle greens
    const STYLES = {
      glass: { floor: 3.8, bay: 3.2, colors: [0x9fb8c9, 0x8aa9c0, 0xb5c8d6, 0xa9c4c0, 0xc4d2d8] },
      office: { floor: 3.6, bay: 3.4, colors: [0xf1e7d0, 0xe9dcc0, 0xe3c878, 0xd9bb62, 0xead7b0, 0xdfe3d6] },
      brick: { floor: 3.2, bay: 3.0, colors: [0xc47a6a, 0xb8685a, 0xd98e5a, 0xc9856a, 0xb9735c] },
      resi: { floor: 3.2, bay: 3.4, colors: [0xf1e7d0, 0xe0a070, 0x9fb8c9, 0xa9c4a0, 0xe3c878, 0xeed9c4, 0xd9a58c] },
      shop: { floor: 3.4, bay: 4.0, colors: [0xc47a6a, 0xe3c878, 0x94b58c, 0xd98e5a, 0xe9dcc0, 0x8aa9c0] },
      house: { floor: 3.0, bay: 3.0, colors: [0xf1e7d0, 0xcfdde2, 0xf0e2b6, 0xc8d8c0, 0xe9c9b4, 0xb9cbd8] },
      warehouse: { floor: 9, bay: 6, colors: [0xb7c2c6, 0xc9c4b0, 0xa9b8bd, 0xd2c8a8] }
    };
    function building(x, z, w, d, hgt, style, extra = {}) {
      const r = minOver(x - w / 2, x + w / 2, z - d / 2, z + d / 2);
      const base = r.min - 0.5,
        groundY = r.max,
        top = groundY + hgt;
      const id = ++nid;
      const St = STYLES[style];
      const b = {
        id,
        x,
        z,
        w,
        d,
        base,
        groundY,
        top,
        style,
        color: St.colors[Math.floor(R() * St.colors.length)],
        floors: Math.max(1, Math.round(hgt / St.floor)),
        ...extra
      };
      flatten(x - w / 2 - 1, x + w / 2 + 1, z - d / 2 - 1, z + d / 2 + 1, groundY, 5);
      // tall buildings step back: a podium, a slimmer shaft, sometimes a crown. Each tier is its own box (you can land
      // on a podium terrace), and the top tier's roof is the building's roof.
      const tiers = [];
      const steps = hgt > 42 && style !== 'house' && style !== 'warehouse' && !extra.site;
      if (steps) {
        const ph = Math.min(hgt * 0.3, rf(9, 17)),
          s1 = rf(0.74, 0.88),
          crown = hgt > 78 && R() < 0.7,
          y2 = crown ? groundY + hgt * rf(0.7, 0.84) : top;
        tiers.push({ w, d, y0: base, y1: groundY + ph });
        tiers.push({ w: w * s1, d: d * s1, y0: groundY + ph, y1: y2 });
        if (crown) tiers.push({ w: w * s1 * 0.64, d: d * s1 * 0.64, y0: y2, y1: top });
      } else tiers.push({ w, d, y0: base, y1: top });
      for (const t of tiers) {
        t.x = x;
        t.z = z;
        t.prim = addBox(v3(x, (t.y0 + t.y1) / 2, z), v3(t.w / 2, (t.y1 - t.y0) / 2, t.d / 2), id, { kind: 'building', bid: id });
      }
      b.tiers = tiers;
      const tt = tiers[tiers.length - 1],
        tw = tt.w,
        td = tt.d;
      b.prim = tt.prim;
      objs.push({ id, kind: 'building', name: extra.name || `${style} building` });
      buildings.push(b);
      // rooftop: AC units, water tanks, a stair house; flat roofs big enough become job spots
      if (style !== 'house' && hgt > 10) {
        const nAC = style === 'warehouse' ? ri(0, 2) : ri(0, 3);
        for (let k = 0; k < nAC; k++) {
          const ax = x + rf(-tw / 2 + 2, tw / 2 - 2),
            az = z + rf(-td / 2 + 2, td / 2 - 2);
          props.push({ kind: 'ac', x: ax, y: top + 0.6, z: az, w: 1.4, h: 1.2, d: 1.0, ry: 0 });
          addBox(v3(ax, top + 0.6, az), v3(0.7, 0.6, 0.5), id, { kind: 'ac' });
        }
        if (hgt > 25 && R() < 0.5) {
          const sx = x + rf(-tw / 4, tw / 4),
            sz = z + rf(-td / 4, td / 4);
          props.push({ kind: 'stair', x: sx, y: top + 1.6, z: sz, w: 4, h: 3.2, d: 3 });
          addBox(v3(sx, top + 1.6, sz), v3(2, 1.6, 1.5), id, { kind: 'stair' });
        }
        if ((style === 'brick' || style === 'shop' || style === 'resi') && R() < 0.55) {
          const tx = x + rf(-tw / 3, tw / 3),
            tz = z + rf(-td / 3, td / 3);
          props.push({ kind: 'tank', x: tx, y: top, z: tz, r: 1.8, h: 4.5 });
          prims.push(Object.assign(makeCapsule(v3(tx, top + 1.2, tz), v3(tx, top + 3.4, tz), 1.8), { owner: id, kind: 'tank' }));
        }
        if (tw > 12 && td > 12) roofs.push({ bid: id, x, z, y: top, w: tw, d: td, district: district(x, z), prim: b.prim, style });
      }
      if (style === 'house') {
        // a pitched roof (drawn) and a chimney
        b.pitched = true;
        props.push({ kind: 'roof', x, y: top, z, w: w + 0.6, d: d + 0.6, h: Math.min(w, d) * 0.35, color: [0x6b3b2f, 0x4a4a4a, 0x3f5560, 0x7a5236][ri(0, 3)] });
        addBox(v3(x, top + Math.min(w, d) * 0.12, z), v3(w / 2 + 0.2, Math.min(w, d) * 0.12, d / 2 + 0.2), id, { kind: 'roofslope', noLand: true });
      }
      return b;
    }
    const tree = (x, z, s = 1) => {
      if (isWater(x, z)) return;
      const y = terrainH(x, z),
        h = rf(5, 9) * s,
        r = rf(1.8, 3.2) * s,
        kind = y > 25 && R() < 0.6 ? 'pine' : 'leaf';
      trees.push({ x, y, z, h, r, kind });
      prims.push(Object.assign(makeCapsule(v3(x, y, z), v3(x, y + h * 0.6, z), 0.25 * s), { owner: 0, kind: 'trunk' }));
      prims.push(Object.assign(makeSphere(v3(x, y + h * 0.7, z), r * 0.8), { owner: 0, kind: 'canopy', leaf: true }));
    };
    const inner = (BLOCK - ROAD) / 2 - 3; // building zone half size (a 3 m sidewalk)
    for (const c of cells) {
      if (!c.city) continue;
      const { cx, cz } = c;
      if (c === DEPOT) {
        c.special = 'depot';
        continue;
      }
      if (c === DEMO) {
        c.special = 'demo';
        continue;
      }
      if (c === YARD) {
        c.special = 'yard';
        continue;
      }
      if (c === PARK) {
        c.special = 'park';
        for (let k = 0; k < 40; k++) {
          const a = R() * Math.PI * 2,
            rr = rf(10, inner - 2);
          tree(cx + Math.cos(a) * rr, cz + Math.sin(a) * rr);
        }
        props.push({ kind: 'fountain', x: cx, y: terrainH(cx, cz), z: cz, r: 7 });
        prims.push(Object.assign(makeCapsule(v3(cx, terrainH(cx, cz), cz), v3(cx, terrainH(cx, cz) + 0.6, cz), 7), { owner: 0, kind: 'fountain' }));
        continue;
      }
      if (c === SITE) {
        // the renovation: a mid-rise with a bare concrete top floor; AC pads marked on its roof
        c.special = 'site';
        const b = building(cx, cz - 8, 40, 36, 34, 'office', { name: 'Harbourline Renovation', site: true });
        building(cx + 22, cz + 26, 22, 18, 18, 'brick');
        props.push({ kind: 'crane', x: cx - 30, y: terrainH(cx - 30, cz + 22), z: cz + 22, h: 62, jib: 40, ry: 0.6 });
        const cy = terrainH(cx - 30, cz + 22);
        addBox(v3(cx - 30, cy + 31, cz + 22), v3(1.2, 31, 1.2), b.id, { kind: 'crane' });
        continue;
      }
      if (c.district === 'harbour') {
        building(cx - 15, cz, 36, inner * 1.6, rf(10, 16), 'warehouse');
        building(cx + 24, cz - 10, 22, 40, rf(8, 14), 'warehouse');
        props.push({ kind: 'containers', x: cx + 22, y: terrainH(cx + 22, cz + 28), z: cz + 28 });
        for (let k = 0; k < 3; k++) addBox(v3(cx + 10 + k * 7, terrainH(cx + 22, cz + 28) + 1.3, cz + 28), v3(1.25, 1.3, 6), 0, { kind: 'container', color: k });
        continue;
      }
      if (c.district === 'downtown') {
        const n = ri(1, 3);
        if (n === 1) {
          const t = R() < 0.5 ? 'glass' : 'office';
          building(cx, cz, rf(30, inner * 1.5), rf(30, inner * 1.5), rf(110, 235) * (1 - Math.hypot(cx - DT.x, cz - DT.z) / 520), t);
        } else
          for (let k = 0; k < n * 2; k++) {
            const qx = k % 2 ? 1 : -1,
              qz = k > 1 ? 1 : -1;
            if (k >= 4) break;
            const t = ['glass', 'office', 'resi', 'brick', 'resi'][ri(0, 4)];
            building(cx + qx * inner * 0.5, cz + qz * inner * 0.5, rf(22, inner * 0.9), rf(22, inner * 0.9), rf(40, 150) * (1 - Math.hypot(cx - DT.x, cz - DT.z) / 480), t);
          }
        continue;
      }
      if (c.district === 'midtown') {
        if (R() < 0.5) {
          // old low shop buildings along the street with a residential tower or two rising between them
          const hh = rf(6.5, 10);
          building(cx, cz - inner + 8, inner * 2, 14, hh, 'shop');
          building(cx - inner + 8, cz + 10, 14, inner * 2 - 34, hh * rf(0.9, 1.5), R() < 0.5 ? 'shop' : 'brick');
          building(cx + 14, cz + inner - 9, inner * 2 - 30, 16, hh * rf(0.9, 1.3), 'shop');
          building(cx + rf(8, 16), cz + rf(-4, 6), rf(20, 26), rf(20, 26), rf(48, 105), 'resi');
          if (R() < 0.5) building(cx - 14, cz + rf(14, 20), 17, 17, rf(30, 60), 'resi');
          for (let k = 0; k < 3; k++) tree(cx + rf(-24, -6), cz + rf(-12, 4), 0.8);
          continue;
        }
        // a ring of mid-rises with a courtyard
        const t = ['brick', 'office', 'brick', 'resi'][ri(0, 3)];
        const hh = rf(16, 58);
        building(cx, cz - inner + 9, inner * 2, 16, hh, t);
        building(cx, cz + inner - 9, inner * 2, 16, hh * rf(0.7, 1.2), t);
        building(cx - inner + 8, cz, 14, inner * 2 - 34, hh * rf(0.6, 1), t);
        if (R() < 0.6) building(cx + inner - 8, cz, 14, inner * 2 - 34, hh * rf(0.6, 1.1), t);
        for (let k = 0; k < 4; k++) tree(cx + rf(-12, 12), cz + rf(-12, 12), 0.8);
        continue;
      }
      // suburbs: houses on lots, gardens with trees
      const lots = 3;
      for (let a = 0; a < lots; a++)
        for (let b2 = 0; b2 < lots; b2++) {
          if (a === 1 && b2 === 1) {
            for (let k = 0; k < 3; k++) tree(cx + rf(-8, 8), cz + rf(-8, 8));
            continue;
          }
          const lx = cx + (a - 1) * inner * 0.68,
            lz = cz + (b2 - 1) * inner * 0.68;
          if (isWater(lx, lz)) continue;
          building(lx + rf(-2, 2), lz + rf(-2, 2), rf(8, 12), rf(9, 13), rf(5.5, 8.5), 'house');
          if (R() < 0.7) tree(lx + rf(-9, 9), lz + (R() < 0.5 ? -9 : 9));
        }
    }
    // ---- the monorail: a loop on pylons above the streets around downtown, two stations
    const monorail = (() => {
      // above the kerb on the inner side of four streets (not down the middle of the road)
      const K = ROAD / 2 + 0.6,
        X0 = -46 + K,
        X1 = 322 - K,
        Z0 = -230 + K,
        Z1 = 138 - K;
      let gy = 0;
      for (let t = 0; t <= 1; t += 0.05) gy = Math.max(gy, terrainH(X0 + (X1 - X0) * t, Z0), terrainH(X0 + (X1 - X0) * t, Z1), terrainH(X0, Z0 + (Z1 - Z0) * t), terrainH(X1, Z0 + (Z1 - Z0) * t));
      const y = gy + 17,
        id = ++nid;
      objs.push({ id, kind: 'monorail', name: 'Monorail' });
      const pts = [v3(X0, y, Z0), v3(X1, y, Z0), v3(X1, y, Z1), v3(X0, y, Z1)];
      const pylons = [];
      for (let k = 0; k < 4; k++) {
        const a = pts[k],
          b = pts[(k + 1) % 4],
          L = Math.hypot(b.x - a.x, b.z - a.z),
          alongX = a.z === b.z;
        addBox(v3((a.x + b.x) / 2, y - 0.6, (a.z + b.z) / 2), v3(alongX ? L / 2 + 0.8 : 0.8, 0.6, alongX ? 0.8 : L / 2 + 0.8), id, { kind: 'rail' });
        for (let s2 = 0; s2 < L - 1; s2 += 46) {
          const px = a.x + ((b.x - a.x) * s2) / L,
            pz = a.z + ((b.z - a.z) * s2) / L,
            g = terrainH(px, pz);
          pylons.push({ x: px, z: pz, y0: g, y1: y - 1.2 });
          addBox(v3(px, (g + y - 1.2) / 2, pz), v3(0.7, (y - 1.2 - g) / 2, 0.7), id, { kind: 'pylon', noLand: true });
        }
      }
      const stations = [
        { x: 138, z: Z0, alongX: true, name: 'Uptown' },
        { x: 138, z: Z1, alongX: true, name: 'Riverside' },
        { x: X1, z: -46, alongX: false, name: 'Eastgate' }
      ];
      for (const st of stations) {
        // a platform beside the beam, out over the street
        const off = st.alongX ? (st.z === Z0 ? -3.6 : 3.6) : 3.6;
        st.px = st.alongX ? st.x : st.x + off;
        st.pz = st.alongX ? st.z + off : st.z;
        st.y = y - 0.4;
        st.prim = addBox(v3(st.px, y - 0.7, st.pz), v3(st.alongX ? 16 : 2.4, 0.3, st.alongX ? 2.4 : 16), id, { kind: 'platform' });
      }
      return { pts, y, pylons, stations, X0, X1, Z0, Z1 };
    })();
    // ---- skybridges: enclosed walkways between towers that face each other, at different heights
    const skybridges = [];
    {
      const tierAt = (b, y) => b.tiers.find(t => y >= t.y0 && y <= t.y1) || null;
      const count = new Map();
      const tall = buildings.filter(b => b.top - b.groundY > 26 && b.style !== 'house' && b.style !== 'warehouse' && !b.site);
      const nearRail = (x0, x1, z0, z1, y) => {
        if (Math.abs(y - monorail.y) > 9) return false;
        const M = monorail;
        const hitX = xl => xl > x0 - 3 && xl < x1 + 3 && z1 > M.Z0 - 3 && z0 < M.Z1 + 3,
          hitZ = zl => zl > z0 - 3 && zl < z1 + 3 && x1 > M.X0 - 3 && x0 < M.X1 + 3;
        return hitX(M.X0) || hitX(M.X1) || hitZ(M.Z0) || hitZ(M.Z1);
      };
      for (const a of tall)
        for (const b of tall) {
          if (a.id >= b.id || skybridges.length >= 70) continue;
          if ((count.get(a.id) || 0) >= 2 || (count.get(b.id) || 0) >= 2) continue;
          const lo = Math.max(a.groundY, b.groundY) + 11,
            hi = Math.min(a.top, b.top) - 5;
          if (hi < lo) continue;
          for (let tries = 0; tries < 3; tries++) {
            const y = lo + R() * Math.min(hi - lo, 60);
            const ta = tierAt(a, y + 1.5),
              tb = tierAt(b, y + 1.5);
            if (!ta || !tb || !tierAt(a, y - 1) || !tierAt(b, y - 1) || tierAt(a, y - 1) !== ta || tierAt(b, y - 1) !== tb) continue;
            let made = null;
            for (const ax of ['x', 'z']) {
              const o = ax === 'x' ? 'z' : 'x',
                wA = ax === 'x' ? ta.w : ta.d,
                wB = ax === 'x' ? tb.w : tb.d,
                oA = ax === 'x' ? ta.d : ta.w,
                oB = ax === 'x' ? tb.d : tb.w;
              const [L, Rr, wl, wr] = a[ax] < b[ax] ? [a, b, wA, wB] : [b, a, wB, wA];
              const gap0 = L[ax] + wl / 2,
                gap1 = Rr[ax] - wr / 2;
              if (gap1 - gap0 < 7 || gap1 - gap0 > 36) continue;
              const olo = Math.max(a[o] - oA / 2, b[o] - oB / 2) + 2.6,
                ohi = Math.min(a[o] + oA / 2, b[o] + oB / 2) - 2.6;
              if (ohi < olo) continue;
              const oc = olo + R() * (ohi - olo);
              const x0 = ax === 'x' ? gap0 : oc - 1.7,
                x1 = ax === 'x' ? gap1 : oc + 1.7,
                z0 = ax === 'x' ? oc - 1.7 : gap0,
                z1 = ax === 'x' ? oc + 1.7 : gap1;
              if (nearRail(x0, x1, z0, z1, y)) continue;
              // nothing else in the way
              if (prims.some(p => p.type === 'box' && p.bid !== a.id && p.bid !== b.id && p.aabb.max.x > x0 && p.aabb.min.x < x1 && p.aabb.max.z > z0 && p.aabb.min.z < z1 && p.aabb.max.y > y - 0.5 && p.aabb.min.y < y + 3.5)) continue;
              made = { axis: ax, x0, x1, z0, z1, y, a: a.id, b: b.id };
              break;
            }
            if (!made) continue;
            const id = ++nid;
            objs.push({ id, kind: 'skybridge', name: 'Skybridge' });
            made.prim = addBox(v3((made.x0 + made.x1) / 2, made.y + 1.5, (made.z0 + made.z1) / 2), v3((made.x1 - made.x0) / 2, 1.5, (made.z1 - made.z0) / 2), id, { kind: 'skybridge' });
            skybridges.push(made);
            count.set(a.id, (count.get(a.id) || 0) + 1);
            count.set(b.id, (count.get(b.id) || 0) + 1);
            break;
          }
        }
    }
    // ---- the two landmark towers: the tallest gets a rounded top and an antenna spire, the next a big glowing logo
    {
      const byH = buildings.filter(b => !b.site).sort((p, q) => q.top - q.groundY - (p.top - p.groundY));
      if (byH[0]) {
        const b = byH[0],
          tt = b.tiers[b.tiers.length - 1],
          rD = Math.min(tt.w, tt.d) * 0.42;
        b.landmark = 'dome';
        b.name = 'Halcyon Tower';
        b.dome = { r: rD, spire: 46 };
        prims.push(Object.assign(makeSphere(v3(b.x, b.top + rD * 0.15, b.z), rD * 0.95), { owner: b.id, kind: 'dome' }));
        prims.push(Object.assign(makeCapsule(v3(b.x, b.top + rD, b.z), v3(b.x, b.top + rD + 46, b.z), 0.5), { owner: b.id, kind: 'spire' }));
        lights.push({ x: b.x, y: b.top + rD + 47, z: b.z, color: 0xff4030, blink: true });
        // its roof is no longer a place to land a parcel
        for (let k = roofs.length - 1; k >= 0; k--) if (roofs[k].bid === b.id) roofs.splice(k, 1);
      }
      if (byH[1]) {
        byH[1].landmark = 'logo';
        byH[1].name = 'Kumo Air Tower';
      }
    }
    // ---- where people walk: around every city block, along the skybridges, on the station platforms
    const pedLoops = [];
    for (const c of cells) {
      if (!c.city) continue;
      const h = (BLOCK - ROAD) / 2 - 2.2;
      pedLoops.push({ kind: 'block', x: c.cx, z: c.cz, h, district: c.special || c.district, len: 8 * h });
    }
    // ---- landmarks
    // the radio mast on the highest hill nearby
    let best = { h: -1 };
    for (let x = -620; x < -200; x += 20) for (let z = -620; z < -200; z += 20) if (terrainH(x, z) > best.h) best = { x, z, h: terrainH(x, z) };
    {
      const id = ++nid,
        H = 110;
      objs.push({ id, kind: 'mast', name: 'Radio mast' });
      prims.push(Object.assign(makeCapsule(v3(best.x, best.h, best.z), v3(best.x, best.h + H, best.z), 1.4), { owner: id, kind: 'mast' }));
      props.push({ kind: 'mast', x: best.x, y: best.h, z: best.z, h: H });
      lights.push({ x: best.x, y: best.h + H + 1, z: best.z, color: 0xff2020, blink: true });
    }
    // the lighthouse on the harbour mole and the harbour piers
    {
      const lx = 420,
        lz = SEA_Z + 120,
        y = 0;
      const id = ++nid;
      objs.push({ id, kind: 'lighthouse', name: 'Lighthouse' });
      addBox(v3(lx - 110, y + 1, lz), v3(110, 3, 6), id, { kind: 'mole' });
      prims.push(Object.assign(makeCapsule(v3(lx, y + 3, lz), v3(lx, y + 26, lz), 3), { owner: id, kind: 'lighthouse' }));
      props.push({ kind: 'lighthouse', x: lx, y: y + 3, z: lz, h: 26 });
      props.push({ kind: 'mole', x: lx - 110, y: y + 1, z: lz, w: 220, h: 6, d: 12 });
      lights.push({ x: lx, y: y + 30, z: lz, color: 0xfff2c0, blink: false });
      for (let k = 0; k < 4; k++) {
        const px = 60 + k * 90,
          pz = SEA_Z + 40;
        addBox(v3(px, 1.2, pz), v3(7, 1.2, 45), 0, { kind: 'pier' });
        props.push({ kind: 'pier', x: px, y: 1.2, z: pz, w: 14, h: 2.4, d: 90 });
      }
    }
    // forest on the hills, scattered trees along the river
    for (let k = 0; k < 900; k++) {
      const x = rf(-HALF + 30, HALF - 30),
        z = rf(-HALF + 30, SEA_Z - 40);
      const c = cells.find(q => Math.abs(q.cx - x) < BLOCK / 2 && Math.abs(q.cz - z) < BLOCK / 2);
      if (c && c.city) continue;
      if (nearRiver(x, z, 4)) continue;
      const h = terrainH(x, z);
      if (h < 1.2) continue;
      if (hillW(x, z) < 0.25 && !nearRiver(x, z, 60) && R() < 0.7) continue;
      tree(x, z, rf(0.9, 1.4));
    }
    // ---- the depot (where every job starts) and the yard (where heavy loads wait)
    const depot = (() => {
      const { cx, cz } = DEPOT,
        y = terrainH(cx, cz);
      flatten(cx - 40, cx + 40, cz - 40, cz + 40, y, 6);
      const id = ++nid;
      objs.push({ id, kind: 'depot', name: 'Sim Quad Depot' });
      building(cx + 22, cz - 22, 26, 20, 7, 'warehouse', { name: 'Depot hangar' });
      const pads = [
        { name: 'Courier pad', x: cx - 18, z: cz - 14 },
        { name: 'Heavy pad', x: cx - 14, z: cz + 18 }
      ];
      for (const p of pads) {
        p.y = y + 0.25;
        addBox(v3(p.x, y + 0.12, p.z), v3(5, 0.12, 5), id, { kind: 'pad' });
      }
      props.push({ kind: 'van', x: cx + 14, y, z: cz + 14, ry: 0.4 });
      addBox(v3(cx + 14, y + 1.2, cz + 14), v3(1.1, 1.2, 2.6, 0), id, { kind: 'van', ry: 0.4 });
      return { x: cx, z: cz, y, pads, pilot: v3(cx + 14, y + 1.6, cz + 14) };
    })();
    const yard = (() => {
      const { cx, cz } = YARD,
        y = terrainH(cx, cz);
      flatten(cx - 40, cx + 40, cz - 40, cz + 40, y, 6);
      const id = ++nid;
      objs.push({ id, kind: 'yard', name: 'Supply yard' });
      props.push({ kind: 'truck', x: cx, y, z: cz, ry: 0 });
      addBox(v3(cx, y + 0.7, cz), v3(1.3, 0.7, 4.5), id, { kind: 'flatbed' });
      addBox(v3(cx, y + 1.5, cz - 5.6), v3(1.3, 1.5, 1.2), id, { kind: 'cab', noLand: true });
      for (let k = 0; k < 4; k++) props.push({ kind: 'pallet', x: cx - 16 + k * 3.5, y, z: cz + 14 });
      return { x: cx, z: cz, y, bed: v3(cx, y + 1.4, cz) };
    })();
    const demo = (() => {
      const { cx, cz } = DEMO,
        y = terrainH(cx, cz);
      flatten(cx - 40, cx + 40, cz - 40, cz + 40, y, 6);
      return {
        x: cx,
        z: cz,
        y,
        name: 'the condemned lot',
        structures: [
          { kind: 'block', name: 'Old brick block', o: v3(cx - 14, y, cz + 2) },
          { kind: 'chimney', name: 'Factory chimney', o: v3(cx + 18, y, cz - 20) },
          { kind: 'tower', name: 'Water tower', o: v3(cx + 18, y, cz + 18) }
        ]
      };
    })();
    const site = buildings.find(b => b.site);
    if (site) {
      // three pads for AC units on the renovation's roof
      site.pads = [
        { x: site.x - 10, z: site.z - 8 },
        { x: site.x + 6, z: site.z - 6 },
        { x: site.x - 2, z: site.z + 9 }
      ].map((p, i) => ({ ...p, y: site.top, i }));
    }
    return {
      prims,
      objs,
      buildings,
      roads,
      trees,
      props,
      roofs,
      lights,
      depot,
      yard,
      site,
      demo,
      monorail,
      skybridges,
      pedLoops,
      block: BLOCK,
      roadW: ROAD,
      downtown: DT,
      park: PARK,
      cells,
      size: SIZE,
      half: HALF,
      seaZ: SEA_Z,
      riverX,
      terrain: { h: terrainH, n: terrainN, raw: terrainRaw, grid: TH, n0: TN, step: TG },
      spawn: { pos: v3(depot.pads[0].x, depot.pads[0].y, depot.pads[0].z), yaw: 0 },
      zones: []
    };
  }

  root.City = { buildCity, terrainRaw, riverX, sstep, fbm };
})(typeof window !== 'undefined' ? window : globalThis);
