// ============================================================ Sim Quad: game state, the loop, crafts, jobs
const S = window.Sim,
  SL = window.Sling;
const { v3 } = S;
const store = {
  get(k, d) {
    try {
      const v = localStorage.getItem('simquad.' + k);
      return v == null ? d : JSON.parse(v);
    } catch (e) {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('simquad.' + k, JSON.stringify(v));
    } catch (e) {}
  }
};
function toast(msg, ms = 2800) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove('on'), ms);
}
const $ = id => document.getElementById(id);
const fmtMoney = n => '$' + Math.round(n).toLocaleString('en-US');

// ---- the world
const city = City.buildCity(7);
const world = city; // the physics reads prims, terrain, spawn
let mode = 'menu'; // menu | fly | paused

// ---- renderer, scene, light
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
const gfx = { scale: store.get('gfx.scale', 1), shadows: store.get('gfx.shadows', true) };
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5) * gfx.scale);
renderer.shadowMap.enabled = gfx.shadows;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
$('view').appendChild(renderer.domElement);
const scene = new THREE.Scene();
// soft, friendly light: a bright hazy sky filling the shadows, a warm sun, a horizon that fades into haze
scene.fog = new THREE.Fog(0xd3e0e6, 220, 3900);
const sunDir = new THREE.Vector3(-0.45, 0.72, 0.38).normalize();
const skyMesh = makeSky(sunDir);
scene.add(skyMesh);
scene.add(new THREE.HemisphereLight(0xeaf3fa, 0xcbbfa6, 1.25));
const sun = new THREE.DirectionalLight(0xfff0d8, 1.55);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 10, far: 900 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.6;
sun.shadow.radius = 4;
scene.add(sun, sun.target);
const cityRoot = { sky: skyMesh };
scene.add(buildCityMeshes(city, cityRoot));

// ---- cameras
const fpvCam = new THREE.PerspectiveCamera(90, 1, 0.03, 12000);
const chaseCam = new THREE.PerspectiveCamera(70, 1, 0.1, 12000);
const bellyCam = new THREE.PerspectiveCamera(75, 1, 0.1, 12000);
const menuCam = new THREE.PerspectiveCamera(55, 1, 1, 12000);
let camMode = store.get('camMode', 'fpv'); // fpv | chase | belly
function resize() {
  const w = innerWidth,
    h = innerHeight;
  renderer.setSize(w, h);
  for (const c of [fpvCam, chaseCam, bellyCam, menuCam]) {
    c.aspect = w / h;
    c.updateProjectionMatrix();
  }
  setFpvFov();
}
addEventListener('resize', resize);

// ---- the crafts
const CRAFTS = {
  courier: {
    name: 'Courier 5"',
    preset: 'Courier 5 inch',
    tune: { flightMode: 'acro', camTilt: 25, camFov: 120 },
    sling: { hook: v3(0, -0.03, 0.01), len: 0.45, minLen: 0.45, maxLen: 0.45, winch: false, hookMass: 0.04, stiff: 11 },
    look: 'analog',
    vmax: 20,
    vz: 5,
    angleLimit: 45,
    modes: ['acro', 'angle', 'assist'],
    pad: 0,
    chase: [2.2, 0.7]
  },
  workhorse: {
    name: 'Workhorse heavy lift',
    preset: 'Workhorse heavy lift',
    tune: {
      flightMode: 'angle',
      angleLimit: 28,
      angleStrength: 4,
      camTilt: 0,
      camFov: 110,
      rates: {
        roll: { center: 70, max: 160, expo: 0.3, rcRate: 1, superRate: 0.5, rcExpo: 0 },
        pitch: { center: 70, max: 160, expo: 0.3, rcRate: 1, superRate: 0.5, rcExpo: 0 },
        yaw: { center: 60, max: 120, expo: 0.3, rcRate: 1, superRate: 0.5, rcExpo: 0 }
      }
    },
    sling: { hook: v3(0, -0.3, 0), len: 6, minLen: 1.2, maxLen: 30, winch: true, winchSpeed: 1.6, hookMass: 2, stiff: 8 },
    look: 'hd',
    vmax: 11,
    vz: 3.5,
    angleLimit: 28,
    modes: ['assist', 'angle', 'acro'],
    pad: 1,
    chase: [10, 4]
  }
};
// the wrecker: the heavy lifter with an 18 kg steel ball on a long line (the hook sits close under the body, and a shock
// absorber limits the yank when the ball stops dead against a wall)
CRAFTS.wrecker = {
  ...CRAFTS.workhorse,
  name: 'Wrecker',
  preset: 'Wrecker heavy lift',
  sling: { hook: v3(0, -0.12, 0), len: 14, minLen: 3, maxLen: 30, winch: true, winchSpeed: 2, hookMass: 2, stiff: 8, maxG: 3, noRelease: true },
  ball: { mass: 18, radius: 0.3 },
  chase: [14, 6]
};
let craftKey = 'courier',
  craft = CRAFTS.courier;
let params = null,
  tune = null,
  drone = null,
  sling = null,
  craftMesh = null,
  flightMode = 'acro'; // acro | angle | assist (assist = angle mode under a velocity hold)
const ropeLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0x1a1a1a }));
ropeLine.frustumCulled = false;
scene.add(ropeLine);
const hookMesh = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.025, 6, 12), new THREE.MeshLambertMaterial({ color: 0xffb000 }));
hookMesh.castShadow = true;
scene.add(hookMesh);
function setCraft(key, at) {
  craftKey = key;
  craft = CRAFTS[key];
  params = S.buildDrone(S.PRESETS[craft.preset]);
  const saved = store.get('tune.' + key, {});
  tune = { ...S.defaultTune(), ...craft.tune, ...saved, batteryLife: true, inflow: true };
  flightMode = store.get('mode.' + key, craft.modes[0]);
  if (!craft.modes.includes(flightMode)) flightMode = craft.modes[0];
  tune.flightMode = flightMode === 'assist' ? 'angle' : flightMode;
  drone = new S.Drone(params, tune, world);
  // the heavy lifters are built to take knocks: a hard hit costs a repair, being tipped over is something to fly out of,
  // and only a really violent impact ends the flight
  drone.tough = key !== 'courier';
  if (drone.tough) drone.crashImpact = 14;
  pilotAssist = new Assist.Assist(craft, params);
  sling = new SL.Sling(craft.sling);
  sling.noRelease = !!craft.sling.noRelease;
  sling.maxG = craft.sling.maxG || 5;
  sling.onPick = ld => job && jobEvent('pick', ld);
  sling.onDrop = ld => job && jobEvent('drop', ld);
  sling.onChunk = (c, J, n) => (demoState.D ? demoState.D.hit(c, J, n) : false);
  sling.onStrain = (c, F, dt) => demoState.D && demoState.D.strain(c, F, dt);
  sling.onWall = (pr, sp) => job && job.type === 'demo' && demoNeighbourHit(pr, sp);
  if (ballLoad) {
    removeLoad(ballLoad);
    ballLoad = null;
  }
  if (craftMesh) scene.remove(craftMesh);
  craftMesh = buildCraftMesh(key, params);
  scene.add(craftMesh);
  ropeLine.visible = hookMesh.visible = true;
  hookMesh.scale.setScalar(key !== 'courier' ? 1.6 : 0.4);
  LOOK.range = craft.range || null; // no video range limit: only obstacles interfere
  const lk = store.get('look', 'auto');
  LOOK.mode = lk === 'auto' ? craft.look : lk;
  if (camMode === 'belly' && key === 'courier') camMode = 'fpv';
  spawn(at);
  setFpvFov();
}
function padSpawn() {
  const p = city.depot.pads[craft.pad];
  return { pos: v3(p.x, p.y + (craftKey !== 'courier' ? 0.45 : 0.03), p.z), yaw: Math.PI * 0.75 };
}
let spawnAt = null,
  ballLoad = null;
function spawn(at) {
  spawnAt = at || padSpawn();
  drone.reset({ pos: spawnAt.pos, yaw: spawnAt.yaw });
  drone.armed = false;
  sling.load = null;
  sling.reset(drone);
  // the wrecker always carries its ball
  if (craft.ball) {
    if (!ballLoad) {
      ballLoad = addLoad(SL.makeLoad({ id: 'ball', kind: 'ball', pos: v3(), half: v3(0.28, 0.28, 0.28), mass: craft.ball.mass, cdA: 0.2, strap: 0.15 }));
      ballLoad.radius = craft.ball.radius;
      ballLoad.roll = true;
    }
    const a = sling.attachPoint(drone);
    ballLoad.pos = v3(a.x + 1.5, city.terrain.h(a.x + 1.5, a.z) + 0.3, a.z);
    ballLoad.vel = v3();
    ballLoad.carried = false;
    sling.pick(ballLoad, a);
  }
  pilotAssist.reset();
  crashT = 0;
}
function setFpvFov() {
  if (!tune) return;
  const hf = ((tune.camFov || 120) * Math.PI) / 180,
    vf = 2 * Math.atan(Math.tan(hf / 2) / fpvCam.aspect);
  fpvCam.fov = Math.min(110, (vf * 180) / Math.PI);
  fpvCam.updateProjectionMatrix();
}
function setFlightMode(m) {
  flightMode = m;
  tune.flightMode = m === 'assist' ? 'angle' : m;
  drone.fc.tune.flightMode = tune.flightMode;
  store.set('mode.' + craftKey, m);
  toast(`Flight mode: ${{ acro: 'Acro (rate)', angle: 'Angle (self-level)', assist: 'Assist (velocity hold)' }[m]}`, 1500);
}

// ---- assist: sticks ask for a velocity (pitch / roll), a climb rate (throttle stick, middle = hold) and a yaw rate;
// it leans the quad through angle mode and sets the throttle. How the heavy lifter flies by default.
let pilotAssist = new Assist.Assist({ vmax: 10, vz: 3, angleLimit: 30 }, null);

// ---- wind: a steady breeze from one side, gusts, stronger with height
const WIND_LEVELS = { calm: 0, breezy: 4, windy: 8 };
const wind = { level: store.get('wind', 'breezy'), dir: Math.random() * Math.PI * 2, t: 0, v: v3() };
function windAt(p, t) {
  const base = WIND_LEVELS[wind.level] || 0;
  if (!base) return v3();
  const hgt = Math.max(0, p.y - city.terrain.h(p.x, p.z));
  const g = 1 + 0.45 * City.fbm(t * 0.12, 3.1) + 0.25 * City.fbm(t * 0.6, 8.7);
  const s = base * g * (0.55 + 0.45 * Math.min(1, hgt / 60));
  const a = wind.dir + 0.35 * City.fbm(t * 0.05, 1.7);
  return v3(Math.cos(a) * s, 0.4 * City.fbm(t * 0.8, 5.5), Math.sin(a) * s);
}

// ---- loads in the world: the job's load, and the AC units already placed (persist: the city remembers)
let loads = [];
const loadMeshes = new Map();
function addLoad(ld) {
  loads.push(ld);
  const m = buildLoadMesh(ld);
  scene.add(m);
  loadMeshes.set(ld, m);
  return ld;
}
function removeLoad(ld) {
  loads = loads.filter(x => x !== ld);
  const m = loadMeshes.get(ld);
  if (m) scene.remove(m);
  loadMeshes.delete(ld);
  if (ld.prim) world.prims.splice(world.prims.indexOf(ld.prim), 1);
}
const placed = store.get('placed', []);
function restorePlaced() {
  for (const p of placed) {
    const ld = addLoad(SL.makeLoad({ id: 'placed', kind: 'ac', pos: v3(p.x, p.y, p.z), half: v3(0.55, 0.45, 0.4), mass: 22, strap: 0.7 }));
    ld.locked = true;
    ld.prim = Object.assign(S.makeBox(v3(p.x, p.y, p.z), v3(0.55, 0.45, 0.4)), { owner: 0, kind: 'ac' });
    world.prims.push(ld.prim);
  }
  siteCheck(false);
}

// ---- traffic: cars along the streets; they stop for loads on the road and for drones flying low over it
const traffic = (() => {
  const edges = city.roads.filter(r => !r.bridge || r.deck);
  const key = p => Math.round(p.x) + ',' + Math.round(p.z);
  const at = new Map();
  edges.forEach((e, i) => {
    e.len = Math.hypot(e.b.x - e.a.x, e.b.z - e.a.z);
    for (const p of [e.a, e.b]) {
      const k = key(p);
      if (!at.has(k)) at.set(k, []);
      at.get(k).push(i);
    }
  });
  const N = Math.min(240, edges.length * 2);
  const cars = [];
  for (let k = 0; k < N; k++) {
    const e = Math.floor(Math.random() * edges.length);
    cars.push({ e, t: Math.random() * edges[e].len, dir: Math.random() < 0.5 ? 1 : -1, v: 10, vmax: 9 + Math.random() * 5, x: 0, z: 0, hx: 1, hz: 0 });
  }
  // boxy, rounded little cars, delivery vans and hover-scooters in muted colours with the odd bright one
  const TYPES = [
    { n: 'car', body: [1.9, 1.0, 4.0, 0.78], cab: [1.66, 0.8, 2.1, 1.5, -0.15], lane: 3.4 },
    { n: 'van', body: [2.05, 1.9, 4.9, 1.3], cab: [2.1, 0.62, 1.3, 1.75, 1.55], lane: 3.4 },
    { n: 'scooter', body: [0.6, 0.4, 1.6, 0.62], cab: [0.5, 0.75, 0.5, 1.15, -0.1], lane: 5.6 }
  ];
  const paint = [0xf1e7d0, 0x9fb8c9, 0xe0a070, 0xe3c878, 0xc47a6a, 0xa9c4a0, 0xfbf6e9, 0x7fa3bd, 0xff7a59, 0x46b8c9, 0xffc94d, 0xf06292];
  cars.forEach((c, k) => {
    c.type = k % 5 === 0 ? 1 : k % 5 === 1 ? 2 : 0;
    if (c.type === 2) c.vmax *= 1.15;
  });
  const pm = () => new THREE.MeshPhongMaterial({ shininess: 45, specular: 0x444444 });
  const body = new THREE.InstancedMesh(roundedBoxGeo(1, 1, 1, 0.3, 4), pm(), N),
    cab = new THREE.InstancedMesh(roundedBoxGeo(1, 1, 1, 0.32, 4), pm(), N),
    wheelG = new THREE.CylinderGeometry(0.34, 0.34, 0.26, 12);
  wheelG.rotateZ(Math.PI / 2);
  const wheels = new THREE.InstancedMesh(wheelG, new THREE.MeshLambertMaterial({ color: 0x3d3a40 }), N * 4);
  for (let k = 0; k < N; k++) {
    const t = cars[k].type;
    body.setColorAt(k, new THREE.Color(t === 1 ? [0xfbf6e9, 0xf1e7d0, 0xffc94d, 0x9fb8c9][k % 4] : paint[(k * 7) % paint.length]));
    cab.setColorAt(k, new THREE.Color(t === 2 ? paint[(k * 5 + 3) % paint.length] : 0x4f6a7d));
  }
  body.castShadow = cab.castShadow = true;
  body.frustumCulled = cab.frustumCulled = wheels.frustumCulled = false;
  scene.add(body, cab, wheels);
  const o = new THREE.Object3D();
  let stopped = 0;
  function update(dt, obstacles) {
    stopped = 0;
    for (let k = 0; k < N; k++) {
      const c = cars[k],
        e = edges[c.e];
      const ux = (e.b.x - e.a.x) / e.len,
        uz = (e.b.z - e.a.z) / e.len,
        hx = ux * c.dir,
        hz = uz * c.dir;
      // keep right
      const s = c.dir > 0 ? c.t : e.len - c.t;
      const T = TYPES[c.type];
      const px = (c.dir > 0 ? e.a.x : e.b.x) + hx * s - hz * T.lane,
        pz = (c.dir > 0 ? e.a.z : e.b.z) + hz * s + hx * T.lane;
      let want = c.vmax;
      for (const ob of obstacles) {
        const dx = ob.x - px,
          dz = ob.z - pz,
          ahead = dx * hx + dz * hz,
          side = Math.abs(-dx * hz + dz * hx);
        if (ahead > 0 && ahead < 18 && side < 3.5) want = Math.min(want, ahead < 7 ? 0 : (ahead - 7) * 1.2);
      }
      for (let j = 0; j < N; j++) {
        if (j === k) continue;
        const o2 = cars[j];
        if (o2.hx * hx + o2.hz * hz < 0.7) continue;
        const dx = o2.x - px,
          dz = o2.z - pz,
          ahead = dx * hx + dz * hz,
          side = Math.abs(-dx * hz + dz * hx);
        if (ahead > 0 && ahead < 12 && side < 2) want = Math.min(want, ahead < 6.5 ? 0 : (ahead - 6.5) * 1.5);
      }
      c.v += Math.max(-8 * dt, Math.min(3 * dt, want - c.v));
      if (c.v < 0.5 && want < 0.5) stopped++;
      c.t += c.v * dt;
      const L = e.len;
      if (c.t > L) {
        // pick the next street at this corner (not straight back unless it is a dead end)
        const end = c.dir > 0 ? e.b : e.a,
          opts = (at.get(key(end)) || []).filter(i => i !== c.e);
        const ni = opts.length ? opts[Math.floor(Math.random() * opts.length)] : c.e;
        const ne = edges[ni];
        c.dir = ni === c.e ? -c.dir : key(ne.a) === key(end) ? 1 : -1;
        c.e = ni;
        c.t = 0;
      }
      c.x = px;
      c.z = pz;
      c.hx = hx;
      c.hz = hz;
      const hover = c.type === 2 ? 0.25 + Math.sin(performance.now() / 300 + k) * 0.05 : 0;
      const y = (e.deck ? e.deckY : city.terrain.h(px, pz)) + 0.08 + hover,
        ry = Math.atan2(hx, hz);
      o.rotation.set(0, ry, 0);
      o.position.set(px, y + T.body[3], pz);
      o.scale.set(T.body[0], T.body[1], T.body[2]);
      o.updateMatrix();
      body.setMatrixAt(k, o.matrix);
      o.position.set(px + hx * T.cab[4], y + T.cab[3], pz + hz * T.cab[4]);
      o.scale.set(T.cab[0], T.cab[1], T.cab[2]);
      o.updateMatrix();
      cab.setMatrixAt(k, o.matrix);
      for (let w = 0; w < 4; w++) {
        const sx = w % 2 ? 1 : -1,
          sz = w < 2 ? 1 : -1,
          wb = T.body[2] * 0.3,
          tr = T.body[0] * 0.48;
        o.position.set(px + hx * sz * wb + hz * sx * tr, y + 0.34, pz + hz * sz * wb - hx * sx * tr);
        o.scale.setScalar(c.type === 2 ? 0.001 : c.type === 1 ? 1.1 : 1);
        o.updateMatrix();
        wheels.setMatrixAt(k * 4 + w, o.matrix);
      }
    }
    body.instanceMatrix.needsUpdate = cab.instanceMatrix.needsUpdate = wheels.instanceMatrix.needsUpdate = true;
  }
  return { update, cars, get stopped() {
      return stopped;
    } };
})();

// ---- job markers: a beam to find it from afar, a ring (deliveries) or a pad outline (placements)
const marker = (() => {
  const G = new THREE.Group();
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.6, 0.6, 160, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false })
  );
  beam.position.y = 80;
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), new THREE.MeshBasicMaterial({ color: 0xffd23f, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  const thin = new THREE.Mesh(new THREE.RingGeometry(0.985, 1, 96), new THREE.MeshBasicMaterial({ color: 0xffd23f, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }));
  thin.rotation.x = -Math.PI / 2;
  thin.position.y = 0.08;
  const inner = new THREE.Mesh(new THREE.RingGeometry(0.0, 0.32, 32), new THREE.MeshBasicMaterial({ color: 0xffd23f, side: THREE.DoubleSide, transparent: true, opacity: 0.5 }));
  inner.rotation.x = -Math.PI / 2;
  inner.position.y = 0.065;
  G.add(beam, ring, inner, thin);
  G.visible = false;
  scene.add(G);
  return {
    G,
    set(x, y, z, r, color = 0xffd23f) {
      G.visible = true;
      G.position.set(x, y, z);
      // a big area (a whole lot) gets a thin boundary line instead of a fat ring and a bullseye
      const big = r > 6;
      ring.visible = inner.visible = !big;
      thin.visible = big;
      ring.scale.setScalar(r);
      inner.scale.setScalar(r);
      thin.scale.setScalar(r);
      for (const m of [beam, ring, inner, thin]) m.material.color.setHex(color);
    },
    hide() {
      G.visible = false;
    }
  };
})();

// ---- jobs
let money = store.get('money', 250);
const addMoney = n => {
  money += n;
  store.set('money', money);
};
const JOBS = {
  drop: {
    name: 'Rooftop drop',
    craft: 'courier',
    blurb: 'Hook the parcel on the courier pad, fly it across town and drop it in the ring on the roof.',
    pay: 'from $120'
  },
  demo: {
    name: 'Demolition',
    craft: 'wrecker',
    blurb: 'Swing an 18 kg wrecking ball to bring down the condemned brick block, chimney and water tower. Mind the neighbours.',
    pay: 'from $1,200'
  },
  ac: {
    name: 'Rooftop AC install',
    craft: 'workhorse',
    blurb: 'Hook a 22 kg AC unit off the truck at the supply yard and set it down on the marked pad. Gently.',
    pay: 'from $650'
  }
};
let job = null;
function dist2(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
function startJob(type) {
  clearJob();
  const J = JOBS[type];
  setCraft(J.craft);
  if (type === 'drop') {
    const cand = city.roofs.filter(r => {
      const d = dist2(r, city.depot);
      return d > 200 && d < 700 && !(city.site && r.bid === city.site.id);
    });
    const roof = cand[Math.floor(Math.random() * cand.length)];
    const r = Math.min(3, Math.min(roof.w, roof.d) / 2 - 2.5);
    const tx = roof.x + (Math.random() - 0.5) * Math.max(0, roof.w - 2 * r - 6),
      tz = roof.z + (Math.random() - 0.5) * Math.max(0, roof.d - 2 * r - 6);
    const pad = city.depot.pads[0];
    const ld = addLoad(SL.makeLoad({ id: 'parcel', kind: 'parcel', pos: v3(pad.x + 2.2, pad.y + 0.15, pad.z - 1.5), half: v3(0.2, 0.15, 0.25), mass: 1.2, cdA: 0.12 }));
    job = { type, state: 'hook', roof, target: { x: tx, y: roof.y, z: tz, r }, load: ld, t0: null, par: dist2(roof, city.depot) / 14 + 25 };
    marker.set(ld.pos.x, ld.pos.y - 0.15, ld.pos.z, 0.6, 0x5fd3ff);
  } else if (type === 'ac') {
    const y = city.yard;
    const ld = addLoad(SL.makeLoad({ id: 'ac', kind: 'ac', pos: v3(y.bed.x, y.bed.y + 0.45, y.bed.z), half: v3(0.55, 0.45, 0.4), mass: 22, cdA: 0.9, strap: 0.7 }));
    let target,
      bprim,
      name;
    const free = (city.site && city.site.pads.filter(p => !placed.some(q => Math.hypot(q.x - p.x, q.z - p.z) < 1.5))) || [];
    if (free.length) {
      target = { ...free[0], r: 1.2 };
      bprim = city.site.prim;
      name = 'Harbourline Renovation';
    } else {
      const cand = city.roofs.filter(r => r.w > 16 && r.d > 16 && dist2(r, city.yard) < 600 && r.y - city.terrain.h(r.x, r.z) < 60);
      const roof = cand[Math.floor(Math.random() * cand.length)];
      target = { x: roof.x, y: roof.y, z: roof.z, r: 1.2 };
      bprim = roof.prim;
      name = 'an office roof';
    }
    job = { type, state: 'hook', target, bprim, name, load: ld, t0: null };
    marker.set(ld.pos.x, ld.pos.y - 0.45, ld.pos.z, 1.0, 0x5fd3ff);
  }
  if (type === 'demo') {
    if (!demoState.ready) {
      toast('Loading the physics engine… try again in a moment');
      job = null;
      return;
    }
    buildDemo(true);
    const L = city.demo;
    job = { type, state: 'carry', target: { x: L.x, y: L.y, z: L.z, r: 30 }, t0: null, fines: 0, lastFine: -9, progress: 0 };
    marker.set(L.x, L.y, L.z, 34, 0xff8a3d);
  }
  job.title = J.name;
  updateObjective();
  setMode('fly');
}
function clearJob() {
  if (job && job.load && !job.load.locked) removeLoad(job.load);
  job = null;
  marker.hide();
  $('objective').textContent = '';
}
function updateObjective() {
  if (!job) return ($('objective').textContent = flightMode ? 'Free flight' : '');
  if (job.type === 'demo') return ($('objective').textContent = `${job.title}: bring down the condemned lot · ${Math.round(job.progress * 100)}% down (85% to finish)${job.fines ? ` · ${job.fines} neighbour hit${job.fines > 1 ? 's' : ''}` : ''}`);
  const t = {
    drop: { hook: 'Fly low over the parcel by the pad to hook it', carry: 'Drop the parcel in the ring on the roof (hook release)', falling: 'Dropping…' },
    ac: { hook: 'Lower the hook onto the AC unit at the supply yard', carry: `Set the AC unit on the pad on ${job.name || 'the roof'}, then release`, falling: 'Settling…' }
  }[job.type][job.state];
  $('objective').textContent = `${job.title}: ${t || ''}`;
}
function jobEvent(ev, ld) {
  if (!job || ld !== job.load) return;
  if (ev === 'pick') {
    job.state = 'carry';
    if (job.t0 == null) job.t0 = drone.time;
    marker.set(job.target.x, job.target.y, job.target.z, job.target.r);
    toast(job.type === 'ac' ? 'Hooked! Lift it slowly: watch the swing' : 'Parcel hooked');
  } else if (ev === 'drop') {
    job.state = 'falling';
    job.dropAt = drone.time;
  }
  updateObjective();
}
function demoNeighbourHit(pr, sp) {
  if (!job || sp < 3 || drone.time - job.lastFine < 1.5) return;
  // only buildings around the lot count (the ground and the lot itself don't)
  if (pr.kind !== 'building' && pr.kind !== 'ac' && pr.kind !== 'stair' && pr.kind !== 'tank') return;
  job.fines++;
  job.lastFine = drone.time;
  toast(`Hit a neighbouring building at ${sp.toFixed(1)} m/s: -$100`, 1800);
  updateObjective();
}
function jobTick() {
  if (job && job.type === 'demo' && job.state === 'carry' && demoState.D) {
    if (job.t0 == null && drone.armed) job.t0 = drone.time;
    const p = demoState.D.progress();
    if (Math.abs(p - job.progress) > 0.005) {
      job.progress = p;
      updateObjective();
    }
    if (p >= 0.85) {
      const secs = drone.time - (job.t0 ?? drone.time);
      const res = { title: job.title, ok: true, lines: [] };
      const groups = { block: 'Brick block', chimney: 'Chimney', tower: 'Water tower' };
      for (const g in groups) res.lines.push([groups[g], `${Math.round(demoState.D.progress(g) * 100)}% down`]);
      let pay = 1200 + 1000 * Math.min(1, p);
      if (secs < 300) {
        pay += 400;
        res.lines.push(['Quick work', `${(secs / 60).toFixed(1)} min +$400`]);
      } else res.lines.push(['Time', `${(secs / 60).toFixed(1)} min`]);
      if (job.fines) {
        pay -= job.fines * 100;
        res.lines.push(['Neighbours hit', `${job.fines} × -$100`]);
      } else res.lines.push(['Neighbours', 'not a scratch']);
      res.pay = Math.max(0, Math.round(pay));
      addMoney(res.pay);
      demoState.done = true;
      store.set('demolished', true);
      job.state = 'done';
      marker.hide();
      setTimeout(() => toast('The condemned lot is cleared. A new build is coming to it.', 4000), 1200);
      showResult(res, 'demo');
    }
    return;
  }
  if (!job || job.state !== 'falling') return;
  const ld = job.load;
  if (!ld.resting && drone.time - job.dropAt < 12) return;
  const T = job.target,
    off = dist2(ld.pos, T),
    hit = ld.hardestHit,
    secs = drone.time - (job.t0 ?? drone.time);
  const res = { title: job.title, lines: [], pay: 0, ok: false };
  if (job.type === 'drop') {
    const onRoof = ld.onPrim === job.roof.prim;
    if (!onRoof) res.lines.push(['Missed the roof', 'no pay']);
    else {
      const inRing = off <= T.r;
      const base = 120 + dist2(job.roof, city.depot) * 0.25;
      let pay = inRing ? base : base * 0.35;
      res.lines.push([inRing ? (off < T.r * 0.3 ? 'Bullseye!' : 'In the ring') : 'On the roof, outside the ring', `${off.toFixed(1)} m from centre`]);
      if (off < T.r * 0.3) pay += 40;
      if (hit > 13) {
        pay *= 0.4;
        res.lines.push(['Parcel damaged', `hit at ${hit.toFixed(1)} m/s`]);
      } else res.lines.push(['Landing', `${hit.toFixed(1)} m/s`]);
      if (secs < job.par) {
        res.lines.push(['Fast delivery', `${secs.toFixed(0)} s (par ${job.par.toFixed(0)} s) +$50`]);
        pay += 50;
      } else res.lines.push(['Time', `${secs.toFixed(0)} s (par ${job.par.toFixed(0)} s)`]);
      res.pay = pay;
      res.ok = true;
    }
  } else {
    const onIt = ld.onPrim === job.bprim;
    if (!onIt) res.lines.push(["Not on the client's roof", 'no pay']);
    else if (hit > 6) res.lines.push(['The unit was smashed', `hit at ${hit.toFixed(1)} m/s`]);
    else {
      const acc = Math.max(0, 1 - off / 3);
      let pay = 650 * (0.3 + 0.7 * acc);
      res.lines.push([off < 0.4 ? 'Dead on the pad!' : off < T.r ? 'On the pad' : 'Off the pad', `${off.toFixed(2)} m from centre`]);
      if (off < 0.4) pay += 150;
      if (hit < 1) {
        pay *= 1.2;
        res.lines.push(['Feather-light touchdown', `${hit.toFixed(2)} m/s +20%`]);
      } else if (hit > 3) {
        pay *= 0.6;
        res.lines.push(['Dented', `hit at ${hit.toFixed(1)} m/s`]);
      } else res.lines.push(['Touchdown', `${hit.toFixed(1)} m/s`]);
      res.lines.push(['Time', `${secs.toFixed(0)} s`]);
      res.pay = pay;
      res.ok = true;
      // the city keeps it
      ld.locked = true;
      ld.prim = Object.assign(S.makeBox(v3(ld.pos.x, ld.pos.y, ld.pos.z), ld.half), { owner: 0, kind: 'ac' });
      world.prims.push(ld.prim);
      placed.push({ x: ld.pos.x, y: ld.pos.y, z: ld.pos.z });
      store.set('placed', placed);
      job.load = null;
      siteCheck(true);
    }
  }
  res.pay = Math.round(res.pay);
  if (res.pay) addMoney(res.pay);
  const type = job.type;
  marker.hide();
  if (job.load && !res.ok) {
    /* the failed load stays where it fell until the next job */
  }
  job.state = 'done';
  showResult(res, type);
}
// the renovation: three units on its roof and it is finished: the crane comes down, the top floor is clad
function siteCheck(announce) {
  if (!city.site) return;
  const n = city.site.pads.filter(p => placed.some(q => Math.hypot(q.x - p.x, q.z - p.z) < 1.5)).length;
  city.site.progress = n;
  if (n >= 3 && !city.site.done) {
    city.site.done = true;
    if (cityRoot.craneMesh) cityRoot.craneMesh.visible = false;
    if (cityRoot.bareMesh) cityRoot.bareMesh.visible = false;
    const cp = world.prims.findIndex(p => p.kind === 'crane');
    if (cp >= 0) world.prims.splice(cp, 1);
    if (announce) setTimeout(() => toast('🏗️ Harbourline Renovation is finished: the crane comes down. New AC jobs are up across town.', 5000), 1500);
  }
}

// ---- the result card
function showResult(res, type) {
  $('resTitle').textContent = res.ok ? `${res.title}: done` : `${res.title}: failed`;
  $('resLines').innerHTML = res.lines.map(([a, b]) => `<div class="row"><span>${a}</span><b>${b}</b></div>`).join('');
  $('resPay').textContent = res.pay ? `+${fmtMoney(res.pay)}` : '$0';
  $('resPay').className = res.pay ? 'pay good' : 'pay';
  $('resRetry').onclick = () => {
    hidePanels();
    startJob(type);
  };
  $('resNext').onclick = () => openJobs();
  showPanel('result');
  setTimeout(() => {
    if (mode === 'fly') mode = 'result';
  }, 0);
}

// ---- panels
function hidePanels() {
  for (const p of document.querySelectorAll('.panel')) p.classList.remove('on');
}
function showPanel(id) {
  hidePanels();
  $(id).classList.add('on');
}
function setMode(m) {
  mode = m;
  document.body.dataset.mode = m;
  if (m === 'fly') hidePanels();
}
function openJobs() {
  $('jobMoney').textContent = fmtMoney(money);
  const site = city.site;
  $('jobList').innerHTML = Object.entries(JOBS)
    .map(
      ([k, J]) => `<button class="job" data-job="${k}"><div class="jt">${J.name}<span>${J.pay}</span></div><div class="jb">${J.blurb}</div><div class="jc">${CRAFTS[J.craft].name}${
        k === 'ac' && site ? ` · Renovation ${Math.min(3, site.progress || 0)}/3 units` : ''
      }</div></button>`
    )
    .join('');
  for (const b of $('jobList').querySelectorAll('.job'))
    b.onclick = () => {
      hidePanels();
      startJob(b.dataset.job);
    };
  showPanel('jobs');
  mode = 'menu';
  document.body.dataset.mode = 'menu';
}
function freeFly(k) {
  clearJob();
  setCraft(k);
  updateObjective();
  setMode('fly');
}

// ---- demolition: the condemned lot's structures, a Rapier world for their debris
const demoState = { D: null, view: new ChunkView(scene), dust: new Dust(scene), ready: false, done: store.get('demolished', false) };
function buildDemo(force) {
  if (!demoState.ready) return;
  if (demoState.D) demoState.D.dispose();
  demoState.D = null;
  demoState.view.clear();
  if (demoState.done && !force) return;
  const D = new Demo.Demolition(RAPIER, world);
  D.addSurroundings(city.demo.x, city.demo.z, 75);
  for (const st of city.demo.structures) D.add(st.kind === 'block' ? Demo.condemnedBlock(st.o) : st.kind === 'chimney' ? Demo.chimney(st.o) : Demo.waterTower(st.o), st.kind);
  D.onBreak = (c, how) => {
    if (how === 'ball' || how === 'pull' || Math.random() < 0.3) demoState.dust.puff(c.pos.x, c.pos.y, c.pos.z, how === 'ball' ? 10 : 4, 2.5);
    audio.thud(Math.min(1, c.mass / 150) * (how === 'ball' ? 1 : 0.5));
  };
  demoState.D = D;
  demoState.view.build(D.chunks);
}
if (window.RAPIER)
  RAPIER.init()
    .then(() => {
      demoState.ready = true;
      buildDemo();
    })
    .catch(e => console.warn('physics engine failed to start', e));

// ---- crash and respawn
let crashT = 0;
function onCrash() {
  crashT += 1 / 60;
}

// ---- audio: a motor hum from the props' speed (starts on the first click or key)
const audio = (() => {
  let ctx = null,
    osc,
    osc2,
    gain,
    filt,
    noise,
    ng;
  function start() {
    if (ctx) return;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      gain = ctx.createGain();
      gain.gain.value = 0;
      filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 1200;
      osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate),
        d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      noise = ctx.createBufferSource();
      noise.buffer = buf;
      noise.loop = true;
      ng = ctx.createGain();
      ng.gain.value = 0;
      osc.connect(filt);
      osc2.connect(filt);
      noise.connect(ng);
      ng.connect(filt);
      filt.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc2.start();
      noise.start();
    } catch (e) {
      ctx = null;
    }
  }
  function update() {
    if (!ctx || !drone) return;
    const on = mode === 'fly' && drone.armed && !drone.crashed;
    const w = drone.motorW.reduce((a, b) => a + Math.abs(b), 0) / 4,
      rpm = (w * 60) / (2 * Math.PI);
    const heavy = craftKey !== 'courier',
      f = heavy ? (rpm / 60) * 2 : (rpm / 60) * 0.5;
    const t = ctx.currentTime;
    osc.frequency.setTargetAtTime(Math.max(20, f), t, 0.03);
    osc2.frequency.setTargetAtTime(Math.max(20, f * 2.01), t, 0.03);
    filt.frequency.setTargetAtTime(heavy ? 500 + rpm * 0.15 : 600 + rpm * 0.05, t, 0.05);
    const load = Math.min(1, rpm / (heavy ? 3500 : 30000));
    gain.gain.setTargetAtTime(on ? (heavy ? 0.1 : 0.06) * (0.3 + load) * audio.vol : 0, t, 0.05);
    ng.gain.setTargetAtTime(on ? 0.15 * load : 0, t, 0.05);
  }
  // a thud for breaking brick: a short burst of low noise
  function thud(k) {
    if (!ctx || k < 0.05) return;
    const t = ctx.currentTime,
      src = ctx.createBufferSource(),
      g = ctx.createGain(),
      f = ctx.createBiquadFilter();
    src.buffer = noise.buffer;
    f.type = 'lowpass';
    f.frequency.value = 180 + 300 * Math.random();
    g.gain.setValueAtTime(0.5 * k * audio.vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35 + 0.3 * k);
    src.connect(f);
    f.connect(g);
    g.connect(ctx.destination);
    src.start(t, Math.random() * 0.5);
    src.stop(t + 0.8);
  }
  return { start, update, thud, vol: store.get('vol', 0.8) };
})();
addEventListener('pointerdown', () => audio.start(), { once: false });
addEventListener('keydown', () => audio.start(), { once: false });

// ---- keys that work everywhere
function onKey(e) {
  if (e.code === 'Escape') {
    if (mode === 'fly') {
      showPanel('pause');
      mode = 'paused';
      document.body.dataset.mode = 'paused';
    } else if (mode === 'paused') setMode('fly');
    else if (mode === 'result') openJobs();
  }
  if (e.code === 'KeyJ' && (mode === 'fly' || mode === 'result')) openJobs();
  if (e.code === 'KeyN') $('minimap').classList.toggle('off');
  if ((e.code === 'Backspace' || e.code === 'Enter') && mode === 'fly' && !e.repeat) {
    respawnJob();
  }
}
// tough craft: a hard knock is a repair bill, and one left tipped over on the ground rights itself so you can lift again
const knocks = { tip: 0, last: -9, righting: false };
function toughStep(dt) {
  const d = drone;
  if (!d.tough || !d.armed || d.crashed) return (knocks.righting = false);
  const up = d.up(),
    sp = Math.hypot(d.vel.x, d.vel.y, d.vel.z);
  if (d.contactThisStep && d.lastImpact > 5 && d.time - knocks.last > 1.5) {
    knocks.last = d.time;
    const cost = Math.min(money, Math.round((d.lastImpact - 4) * 12));
    if (cost > 0) addMoney(-cost);
    toast(`Hard hit at ${d.lastImpact.toFixed(1)} m/s${cost ? `: -$${cost} repairs` : ''}`, 1600);
  }
  if (d.contactThisStep && up.y < 0.8 && sp < 2.5) knocks.tip += dt;
  else if (up.y > 0.93) knocks.tip = 0;
  knocks.righting = knocks.tip > 0.4 && up.y < 0.93;
  if (knocks.righting) {
    // roll it back onto its gear: a turn about the axis that brings its top up, and a little lift off the ground
    const ax = S.cross(up, v3(0, 1, 0)),
      l = S.len(ax) || 1,
      ab = S.qinv(d.q, S.mul(ax, 1 / l)),
      k = (up.y < 0 ? 5 : 3.5) * dt * 3;
    d.w = v3(d.w.x * (1 - 4 * dt) + ab.x * k, d.w.y * (1 - 4 * dt) + ab.y * k, d.w.z * (1 - 4 * dt) + ab.z * k);
    d.vel = v3(d.vel.x * (1 - 2 * dt), Math.max(d.vel.y, 0.6), d.vel.z * (1 - 2 * dt));
  }
}
// landed and disarmed on a depot pad: the ground crew swaps the battery
function padSwap() {
  if (drone.armed || drone.crashed || drone.soc > 0.97) return;
  const near = city.depot.pads.some(p => Math.hypot(p.x - drone.pos.x, p.z - drone.pos.z) < 7) && drone.pos.y - city.terrain.h(drone.pos.x, drone.pos.z) < 1.5;
  if (!near) return;
  drone.soc = 1;
  drone.mAh = 0;
  toast('🔋 Fresh battery', 1500);
}
function respawnJob() {
  // back to the start; a job's load goes back where it began
  if (job && job.load && job.type !== 'demo') {
    sling.load = null;
    job.load.carried = false;
    if (job.type === 'drop') {
      const pad = city.depot.pads[0];
      job.load.pos = v3(pad.x + 2.2, pad.y + 0.15, pad.z - 1.5);
    } else job.load.pos = v3(city.yard.bed.x, city.yard.bed.y + 0.45, city.yard.bed.z);
    job.load.vel = v3();
    job.load.resting = true;
    job.state = 'hook';
    marker.set(job.load.pos.x, job.load.pos.y - job.load.half.y, job.load.pos.z, job.type === 'ac' ? 1 : 0.6, 0x5fd3ff);
    updateObjective();
  }
  spawn();
}
