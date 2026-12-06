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
scene.fog = new THREE.Fog(0xc4d1db, 300, 1700);
const sunDir = new THREE.Vector3(-0.45, 0.75, 0.35).normalize();
scene.add(makeSky(sunDir));
scene.add(new THREE.HemisphereLight(0xdfeaf5, 0x5b5a4a, 0.85));
const sun = new THREE.DirectionalLight(0xfff1dc, 1.9);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 10, far: 900 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.6;
scene.add(sun, sun.target);
const cityRoot = {};
scene.add(buildCityMeshes(city, cityRoot));

// ---- cameras
const fpvCam = new THREE.PerspectiveCamera(90, 1, 0.03, 5000);
const chaseCam = new THREE.PerspectiveCamera(70, 1, 0.1, 5000);
const bellyCam = new THREE.PerspectiveCamera(75, 1, 0.1, 5000);
const menuCam = new THREE.PerspectiveCamera(55, 1, 1, 6000);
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
    range: [700, 1700],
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
    range: [1200, 2600],
    vmax: 11,
    vz: 3.5,
    angleLimit: 28,
    modes: ['assist', 'angle', 'acro'],
    pad: 1,
    chase: [10, 4]
  }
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
  sling = new SL.Sling(craft.sling);
  sling.onPick = ld => job && jobEvent('pick', ld);
  sling.onDrop = ld => job && jobEvent('drop', ld);
  if (craftMesh) scene.remove(craftMesh);
  craftMesh = buildCraftMesh(key, params);
  scene.add(craftMesh);
  ropeLine.visible = hookMesh.visible = true;
  hookMesh.scale.setScalar(key === 'workhorse' ? 1.6 : 0.4);
  LOOK.range = craft.range;
  const lk = store.get('look', 'auto');
  LOOK.mode = lk === 'auto' ? craft.look : lk;
  if (camMode === 'belly' && key !== 'workhorse') camMode = 'fpv';
  spawn(at);
  setFpvFov();
}
function padSpawn() {
  const p = city.depot.pads[craft.pad];
  return { pos: v3(p.x, p.y + (craftKey === 'workhorse' ? 0.45 : 0.03), p.z), yaw: Math.PI * 0.75 };
}
let spawnAt = null;
function spawn(at) {
  spawnAt = at || padSpawn();
  drone.reset({ pos: spawnAt.pos, yaw: spawnAt.yaw });
  drone.armed = false;
  sling.load = null;
  sling.reset(drone);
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
const pilotAssist = {
  iz: 0,
  ix: 0,
  iz2: 0,
  reset() {
    this.iz = this.ix = this.iz2 = 0;
  },
  sticks(c, dt) {
    const d = drone,
      f = d.fwd(),
      fl = Math.hypot(f.x, f.z) || 1,
      fx = f.x / fl,
      fz = f.z / fl,
      rx = -fz,
      rz = fx;
    const lim = (craft.angleLimit * Math.PI) / 180,
      amax = 9.81 * Math.tan(lim);
    // the velocity asked for, in the world; an integral (world frame) holds it against wind and the load's drag
    const wx = (c.pitch * fx + c.roll * rx) * craft.vmax,
      wz = (c.pitch * fz + c.roll * rz) * craft.vmax,
      ex = wx - d.vel.x,
      ez0 = wz - d.vel.z;
    if (d.armed && !d.contactGround) {
      const ic = amax * 0.5;
      this.ix = Math.max(-ic, Math.min(ic, this.ix + ex * 0.6 * dt));
      this.iz2 = Math.max(-ic, Math.min(ic, this.iz2 + ez0 * 0.6 * dt));
    }
    const ax = 1.4 * ex + this.ix,
      az = 1.4 * ez0 + this.iz2;
    const af = Math.max(-amax, Math.min(amax, ax * fx + az * fz)),
      ar = Math.max(-amax, Math.min(amax, ax * rx + az * rz));
    const pitch = Math.atan(af / 9.81) / lim,
      roll = Math.atan(ar / 9.81) / lim;
    let climb = c.source === 'keyboard' ? c.kbClimb : (c.thr - 0.5) * 2;
    if (Math.abs(climb) < 0.08) climb = 0;
    const vzDes = climb * craft.vz;
    const m = params.mass + (sling.load ? sling.mass() : sling.hookMass);
    const ez = vzDes - d.vel.y;
    if (d.armed && !d.contactGround) this.iz = Math.max(-0.3, Math.min(0.3, this.iz + ez * 0.05 * dt));
    const base = params.stats.hoverThrottle * Math.sqrt(m / params.mass) * (1 + 0.3 * (1 - d.soc));
    const thr = Math.max(0, Math.min(1, (base + 0.06 * ez + this.iz) / Math.max(0.6, d.up().y)));
    return { thr: c.thr < 0.03 && c.source !== 'keyboard' && c.source !== 'touch' && !c.thrCentered ? 0 : thr, roll, pitch, yaw: c.yaw, arm: true };
  }
};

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
  const N = Math.min(160, edges.length);
  const cars = [];
  for (let k = 0; k < N; k++) {
    const e = Math.floor(Math.random() * edges.length);
    cars.push({ e, t: Math.random() * edges[e].len, dir: Math.random() < 0.5 ? 1 : -1, v: 10, vmax: 9 + Math.random() * 5, x: 0, z: 0, hx: 1, hz: 0 });
  }
  const body = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, 0.9, 4.3), new THREE.MeshLambertMaterial(), N),
    cab = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.6, 2.3), new THREE.MeshLambertMaterial({ color: 0x2a3540 }), N);
  const palette = [0xc0392b, 0xecf0f1, 0x2c3e50, 0x7f8c8d, 0x2980b9, 0xf1c40f, 0x16a085, 0x1b1b1b, 0xbdc3c7, 0x8e44ad];
  for (let k = 0; k < N; k++) body.setColorAt(k, new THREE.Color(palette[k % palette.length]));
  body.castShadow = cab.castShadow = true;
  scene.add(body, cab);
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
      const px = (c.dir > 0 ? e.a.x : e.b.x) + hx * s - hz * 3.4,
        pz = (c.dir > 0 ? e.a.z : e.b.z) + hz * s + hx * 3.4;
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
      const y = (e.deck ? e.deckY : city.terrain.h(px, pz)) + 0.55;
      o.position.set(px, y, pz);
      o.rotation.set(0, Math.atan2(hx, hz), 0);
      o.updateMatrix();
      body.setMatrixAt(k, o.matrix);
      o.position.y = y + 0.72;
      o.translateZ(-0.2);
      o.updateMatrix();
      cab.setMatrixAt(k, o.matrix);
    }
    body.instanceMatrix.needsUpdate = cab.instanceMatrix.needsUpdate = true;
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
  const inner = new THREE.Mesh(new THREE.RingGeometry(0.0, 0.32, 32), new THREE.MeshBasicMaterial({ color: 0xffd23f, side: THREE.DoubleSide, transparent: true, opacity: 0.5 }));
  inner.rotation.x = -Math.PI / 2;
  inner.position.y = 0.065;
  G.add(beam, ring, inner);
  G.visible = false;
  scene.add(G);
  return {
    G,
    set(x, y, z, r, color = 0xffd23f) {
      G.visible = true;
      G.position.set(x, y, z);
      ring.scale.setScalar(r);
      inner.scale.setScalar(r);
      for (const m of [beam, ring, inner]) m.material.color.setHex(color);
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
function jobTick() {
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
    const heavy = craftKey === 'workhorse',
      f = heavy ? (rpm / 60) * 2 : (rpm / 60) * 0.5;
    const t = ctx.currentTime;
    osc.frequency.setTargetAtTime(Math.max(20, f), t, 0.03);
    osc2.frequency.setTargetAtTime(Math.max(20, f * 2.01), t, 0.03);
    filt.frequency.setTargetAtTime(heavy ? 500 + rpm * 0.15 : 600 + rpm * 0.05, t, 0.05);
    const load = Math.min(1, rpm / (heavy ? 3500 : 30000));
    gain.gain.setTargetAtTime(on ? (heavy ? 0.1 : 0.06) * (0.3 + load) * audio.vol : 0, t, 0.05);
    ng.gain.setTargetAtTime(on ? 0.15 * load : 0, t, 0.05);
  }
  return { start, update, vol: store.get('vol', 0.8) };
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
function respawnJob() {
  // back to the start; a job's load goes back where it began
  if (job && job.load) {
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
