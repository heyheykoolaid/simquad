// ============================================================ life: everything that moves in the city besides you
// Pedestrians (and the odd robot companion) around every block, small personal drones along the streets, birds in
// flocks, airships and cargo drones high up, the monorail, steam from vents, adverts cycling on screens.
// All instanced; nothing here collides. Shares the game's scope: THREE, scene, city, cityRoot.
const life = (() => {
  let s = 99;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647,
    rf = (a, b) => a + rnd() * (b - a),
    pk = a => a[Math.floor(rnd() * a.length)];
  const o = new THREE.Object3D();
  const TR = city.terrain;
  const mat = () => new THREE.MeshPhongMaterial({ shininess: 18, specular: 0x222222 });
  const put = (m, k, x, y, z, ry, sx, sy, sz, rz = 0, rx = 0) => {
    o.position.set(x, y, z);
    o.rotation.set(rx, ry, rz);
    o.scale.set(sx, sy, sz);
    o.updateMatrix();
    m.setMatrixAt(k, o.matrix);
  };
  // ---- pedestrians: soft, stubby figures with big heads, in all sizes
  const W = { downtown: 3.2, midtown: 2.2, harbour: 0.8, suburb: 0.45, park: 2.5, depot: 0.3, yard: 0.3, site: 0.5, demo: 0.2 };
  const loops = city.pedLoops,
    tot = loops.reduce((a, l) => a + (W[l.district] || 0.5), 0);
  const NP = 950,
    peds = [];
  const clothes = [0xe0705a, 0x5f9fb8, 0xf2c14e, 0x7fb07a, 0xf6efdf, 0x8c7ad6, 0xf48fb1, 0x4a6478, 0xe8a53f, 0x6fcfc0, 0xd9d2c2, 0xb8685a],
    uniforms = [0xff8a3d, 0x3f7fbf, 0x5fa86a],
    skins = [0xf6d2b3, 0xeab98f, 0xc98f62, 0x9a6a45, 0xffe0c4, 0x7a5236];
  for (let k = 0; k < NP; k++) {
    let r = rnd() * tot,
      L = loops[0];
    for (const l of loops) {
      r -= W[l.district] || 0.5;
      if (r <= 0) {
        L = l;
        break;
      }
    }
    const kind = rnd();
    // kids are small, elders slower, workers wear a uniform colour
    const sc = kind < 0.14 ? rf(0.62, 0.75) : kind > 0.9 ? rf(0.9, 0.98) : rf(0.92, 1.12);
    peds.push({ L, s: rnd() * L.len, dir: rnd() < 0.5 ? 1 : -1, v: (kind > 0.9 ? rf(0.6, 0.85) : rf(1.0, 1.6)) * (kind < 0.14 ? 1.15 : 1), off: rf(-0.65, 0.65), sc, wide: rf(0.9, 1.25), ph: rnd() * 6.3, stop: 0, c: kind > 0.78 && kind < 0.9 ? pk(uniforms) : pk(clothes), skin: pk(skins) });
  }
  // some stand on the monorail platforms
  const waiting = [];
  for (const st of city.monorail.stations) for (let k = 0; k < 6; k++) waiting.push({ x: st.px + (st.alongX ? rf(-13, 13) : rf(-1, 1)), y: st.y + 0.1, z: st.pz + (st.alongX ? rf(-1, 1) : rf(-13, 13)), ry: rf(0, 6.3), sc: rf(0.8, 1.1), c: pk(clothes), skin: pk(skins) });
  const bodyG = new THREE.CapsuleGeometry(0.23, 0.5, 4, 10);
  bodyG.translate(0, 0.5, 0);
  const headG = new THREE.SphereGeometry(0.22, 12, 10);
  const nb = NP + waiting.length;
  const pedBody = new THREE.InstancedMesh(bodyG, mat(), nb),
    pedHead = new THREE.InstancedMesh(headG, mat(), nb);
  pedBody.castShadow = true;
  pedBody.frustumCulled = pedHead.frustumCulled = false;
  peds.forEach((p, k) => {
    pedBody.setColorAt(k, new THREE.Color(p.c));
    pedHead.setColorAt(k, new THREE.Color(p.skin));
  });
  waiting.forEach((p, k) => {
    pedBody.setColorAt(NP + k, new THREE.Color(p.c));
    pedHead.setColorAt(NP + k, new THREE.Color(p.skin));
    put(pedBody, NP + k, p.x, p.y, p.z, p.ry, p.sc, p.sc, p.sc);
    put(pedHead, NP + k, p.x, p.y + 1.2 * p.sc, p.z, p.ry, p.sc, p.sc, p.sc);
  });
  scene.add(pedBody, pedHead);
  // robot companions trundle behind some people
  const NR = 60,
    robots = [];
  for (let k = 0; k < NR; k++) robots.push({ p: peds[Math.floor(rnd() * NP * 0.6)], c: pk([0xf2efe6, 0xffd166, 0x8ec5e8, 0xff8a6b]) });
  const robBody = new THREE.InstancedMesh(roundedBoxGeo(0.5, 0.55, 0.5, 0.16, 3), mat(), NR),
    robEye = new THREE.InstancedMesh(new THREE.SphereGeometry(0.08, 8, 6), new THREE.MeshBasicMaterial({ color: 0x66e0ff }), NR);
  robots.forEach((r, k) => robBody.setColorAt(k, new THREE.Color(r.c)));
  robBody.frustumCulled = robEye.frustumCulled = false;
  scene.add(robBody, robEye);
  // where on its block's pavement loop a walker is: position and heading
  function onLoop(L, s2, off, out) {
    const h = L.h + off,
      side = 2 * L.h;
    s2 = ((s2 % L.len) + L.len) % L.len;
    const k = Math.floor(s2 / side),
      t = s2 - k * side - L.h;
    // sides in order: south edge going east, east edge going north, north edge going west, west edge going south
    if (k === 0) (out.x = L.x + t), (out.z = L.z + h), (out.ry = Math.PI / 2);
    else if (k === 1) (out.x = L.x + h), (out.z = L.z - t), (out.ry = Math.PI);
    else if (k === 2) (out.x = L.x - t), (out.z = L.z - h), (out.ry = -Math.PI / 2);
    else (out.x = L.x - h), (out.z = L.z + t), (out.ry = 0);
    return out;
  }
  const tmp = { x: 0, z: 0, ry: 0 };
  let frame = 0;
  function pedsTick(dt, cam, t) {
    frame++;
    for (let k = 0; k < NP; k++) {
      const p = peds[k];
      // near the camera every frame, far away now and then (they are specks there)
      const far = Math.abs(p.x - cam.x) + Math.abs(p.z - cam.z) > 420;
      if (far && (k + frame) % 12) {
        p.lag = (p.lag || 0) + dt;
        continue;
      }
      const step = dt + (p.lag || 0);
      p.lag = 0;
      if (p.stop > 0) p.stop -= step;
      else {
        p.s += p.v * p.dir * step;
        if (rnd() < 0.0006) p.stop = rf(2, 9); // stops to chat, look at a window, wave
      }
      onLoop(p.L, p.s, p.off, tmp);
      p.x = tmp.x;
      p.z = tmp.z;
      const y = TR.h(tmp.x, tmp.z) + 0.13,
        walk = p.stop > 0 ? 0 : 1,
        bob = Math.abs(Math.sin(t * 7 * p.v + p.ph)) * 0.06 * walk,
        sway = Math.sin(t * 7 * p.v + p.ph) * 0.09 * walk,
        ry = tmp.ry + (p.dir < 0 ? Math.PI : 0) + (p.stop > 0 ? Math.sin(t * 0.7 + p.ph) * 0.8 : 0);
      p.y = y;
      p.ry = ry;
      put(pedBody, k, tmp.x, y + bob, tmp.z, ry, p.sc * p.wide, p.sc, p.sc * p.wide, sway);
      put(pedHead, k, tmp.x, y + bob + 1.2 * p.sc, tmp.z, ry, p.sc * 1.05, p.sc * 1.05, p.sc * 1.05);
    }
    pedBody.instanceMatrix.needsUpdate = pedHead.instanceMatrix.needsUpdate = true;
    robots.forEach((r, k) => {
      const p = r.p;
      if (p.y === undefined) return;
      const bx = p.x - Math.sin(p.ry) * 0.9,
        bz = p.z - Math.cos(p.ry) * 0.9;
      put(robBody, k, bx, p.y + 0.34 + Math.sin(t * 3 + k) * 0.03, bz, p.ry, 1, 1, 1);
      put(robEye, k, bx + Math.sin(p.ry) * 0.24, p.y + 0.42, bz + Math.cos(p.ry) * 0.24, 0, 1, 1, 1);
    });
    robBody.instanceMatrix.needsUpdate = robEye.instanceMatrix.needsUpdate = true;
  }

  // ---- small personal drones weaving along the streets, between the towers
  const ND = 90,
    roads = city.roads.filter(r => !r.deck),
    drones = [];
  for (let k = 0; k < ND; k++) {
    const r = roads[Math.floor(rnd() * roads.length)];
    drones.push({ r, t: rnd(), dir: rnd() < 0.5 ? 1 : -1, v: rf(5, 13), y: rf(6, 55), side: rf(-5, 5), ph: rnd() * 6 });
  }
  const dBody = new THREE.InstancedMesh(roundedBoxGeo(0.7, 0.16, 0.7, 0.07, 2), mat(), ND),
    dLight = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 6, 5), new THREE.MeshBasicMaterial(), ND);
  drones.forEach((d, k) => {
    dBody.setColorAt(k, new THREE.Color(pk([0xff7a59, 0x46b8c9, 0xffc94d, 0xf6efdf, 0x6fcf7f, 0xf06292])));
    dLight.setColorAt(k, new THREE.Color(k % 2 ? 0x66ff99 : 0xff5544));
  });
  dBody.frustumCulled = dLight.frustumCulled = false;
  scene.add(dBody, dLight);
  function dronesTick(dt, t) {
    drones.forEach((d, k) => {
      const r = d.r,
        L = Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z);
      d.t += (d.v * d.dir * dt) / L;
      if (d.t > 1 || d.t < 0) {
        // on to another street from this corner
        const e = d.t > 1 ? r.b : r.a,
          next = roads.filter(q => q !== r && ((Math.abs(q.a.x - e.x) < 1 && Math.abs(q.a.z - e.z) < 1) || (Math.abs(q.b.x - e.x) < 1 && Math.abs(q.b.z - e.z) < 1)));
        if (next.length) {
          const q = next[Math.floor(rnd() * next.length)],
            atA = Math.abs(q.a.x - e.x) < 1 && Math.abs(q.a.z - e.z) < 1;
          d.r = q;
          d.t = atA ? 0 : 1;
          d.dir = atA ? 1 : -1;
        } else {
          d.dir = -d.dir;
          d.t = Math.max(0, Math.min(1, d.t));
        }
        return;
      }
      const ux = (r.b.x - r.a.x) / L,
        uz = (r.b.z - r.a.z) / L,
        x = r.a.x + (r.b.x - r.a.x) * d.t - uz * d.side,
        z = r.a.z + (r.b.z - r.a.z) * d.t + ux * d.side,
        y = TR.h(x, z) + d.y + Math.sin(t * 0.8 + d.ph) * 1.5,
        ry = Math.atan2(ux * d.dir, uz * d.dir);
      put(dBody, k, x, y, z, ry, 1, 1, 1, 0, 0.18);
      put(dLight, k, x, y - 0.12, z, 0, Math.sin(t * 6 + d.ph) > 0 ? 1 : 0.01, 1, 1);
    });
    dBody.instanceMatrix.needsUpdate = dLight.instanceMatrix.needsUpdate = true;
  }

  // ---- birds: small flocks wheeling over the parks, the river and the rooftops
  const flocks = [];
  for (let f = 0; f < 9; f++) {
    const c = f < 2 ? { x: city.park.cx, z: city.park.cz } : { x: rf(-450, 450), z: rf(-450, 380) };
    flocks.push({ x: c.x, z: c.z, y: TR.h(c.x, c.z) + rf(25, 90), r: rf(18, 60), w: rf(0.18, 0.4) * (rnd() < 0.5 ? 1 : -1), n: 8 + Math.floor(rnd() * 8) });
  }
  const NB = flocks.reduce((a, f) => a + f.n, 0);
  const wingG = new THREE.BufferGeometry();
  wingG.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.18, 0.5, 0, -0.1, 0, 0, -0.12, 0, 0, 0.18, 0, 0, -0.12, -0.5, 0, -0.1], 3));
  wingG.computeVertexNormals();
  const birds = new THREE.InstancedMesh(wingG, new THREE.MeshBasicMaterial({ color: 0xfbf6e9, side: THREE.DoubleSide }), NB);
  birds.frustumCulled = false;
  scene.add(birds);
  function birdsTick(dt, t) {
    let k = 0;
    for (const f of flocks)
      for (let i = 0; i < f.n; i++, k++) {
        const a = t * f.w + i * 0.35 + Math.sin(i * 12.9) * 0.4,
          r = f.r * (0.8 + 0.25 * Math.sin(i * 7.1 + t * 0.2)),
          x = f.x + Math.cos(a) * r,
          z = f.z + Math.sin(a) * r,
          y = f.y + Math.sin(t * 0.5 + i) * 3 + i * 0.4,
          flap = Math.sin(t * 9 + i * 1.7);
        put(birds, k, x, y, z, -a + (f.w > 0 ? 0 : Math.PI), 1.3, 1, 1.3, 0, 0);
        // a flap: squash the span
        o.scale.set(1.3 * (0.55 + 0.45 * Math.abs(flap)), 1, 1.3);
        o.updateMatrix();
        birds.setMatrixAt(k, o.matrix);
      }
    birds.instanceMatrix.needsUpdate = true;
  }

  // ---- airships and big cargo drones drifting across the upper sky
  const sky = [];
  function airship(colr, stripe) {
    const g = new THREE.Group();
    const env = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshPhongMaterial({ color: colr, shininess: 25, specular: 0x333333 }));
    env.scale.set(9, 9, 30);
    g.add(env);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(9.05, 9.05, 5, 24, 1, true), new THREE.MeshPhongMaterial({ color: stripe, shininess: 25 }));
    band.rotation.x = Math.PI / 2;
    g.add(band);
    const gon = new THREE.Mesh(roundedBoxGeo(4, 3, 12, 1.2, 4), new THREE.MeshPhongMaterial({ color: 0xfbf6e9 }));
    gon.position.set(0, -10, 2);
    g.add(gon);
    for (const [rx, rz] of [[0, 0], [0, Math.PI / 2], [0, Math.PI], [0, -Math.PI / 2]]) {
      const fin = new THREE.Mesh(roundedBoxGeo(0.6, 9, 8, 0.25, 2), new THREE.MeshPhongMaterial({ color: stripe }));
      fin.position.set(Math.sin(rz) * -7, Math.cos(rz) * 7, -24);
      fin.rotation.z = rz;
      g.add(fin);
    }
    for (const sd of [-1, 1]) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 3, 12), new THREE.MeshPhongMaterial({ color: 0x4a4f55 }));
      pod.rotation.x = Math.PI / 2;
      pod.position.set(sd * 6, -8, -4);
      g.add(pod);
    }
    return g;
  }
  [[0xfbf6e9, 0xe0705a], [0xf2c14e, 0xfbf6e9], [0x9fc7dd, 0xfbf6e9]].forEach(([c1, c2], k) => {
    const g = airship(c1, c2);
    scene.add(g);
    sky.push({ g, kind: 'ship', R: 520 + k * 330, y: 300 + k * 70, a: k * 2.1, w: (k % 2 ? -1 : 1) * (7 / (520 + k * 330)), cx: 60 - k * 80, cz: -60 + k * 50 });
  });
  function cargoDrone() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(roundedBoxGeo(7, 2.2, 7, 0.8, 3), new THREE.MeshPhongMaterial({ color: 0xfbf6e9 }));
    g.add(body);
    const box = new THREE.Mesh(roundedBoxGeo(5, 3.4, 8, 0.3, 2), new THREE.MeshPhongMaterial({ color: pk([0xe0705a, 0x5f9fb8, 0x7fb07a, 0xe8a53f]) }));
    box.position.y = -3;
    g.add(box);
    g.userData.rotors = [];
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 5, 8), new THREE.MeshPhongMaterial({ color: 0x4a4f55 }));
      arm.rotation.z = Math.PI / 2;
      arm.rotation.y = Math.atan2(sz, sx);
      arm.position.set(sx * 4.5, 0.6, sz * 4.5);
      g.add(arm);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 0.12, 20), new THREE.MeshBasicMaterial({ color: 0x556070, transparent: true, opacity: 0.3 }));
      disc.position.set(sx * 6.5, 1.3, sz * 6.5);
      g.add(disc);
    }
    return g;
  }
  for (let k = 0; k < 4; k++) {
    const g = cargoDrone();
    scene.add(g);
    const a = rf(0, 6.3);
    sky.push({ g, kind: 'cargo', y: 170 + k * 26, dx: Math.cos(a), dz: Math.sin(a), off: rf(-500, 500), s: rf(-1500, 1500), v: rf(9, 14) });
  }
  function skyTick(dt, t) {
    for (const q of sky) {
      if (q.kind === 'ship') {
        q.a += q.w * dt;
        q.g.position.set(q.cx + Math.cos(q.a) * q.R, q.y + Math.sin(t * 0.1 + q.R) * 6, q.cz + Math.sin(q.a) * q.R);
        q.g.rotation.y = -q.a + (q.w > 0 ? 0 : Math.PI);
      } else {
        q.s += q.v * dt;
        if (q.s > 1700) q.s = -1700;
        q.g.position.set(q.dx * q.s - q.dz * q.off, q.y + Math.sin(t * 0.3 + q.off) * 2, q.dz * q.s + q.dx * q.off);
        q.g.rotation.y = Math.atan2(q.dx, q.dz);
      }
    }
  }

  // ---- the monorail train: three rounded cars gliding round the loop, pausing at the stations
  const M = city.monorail,
    per = 2 * (M.X1 - M.X0) + 2 * (M.Z1 - M.Z0);
  const train = { s: 0, wait: 0, cars: [] };
  for (let k = 0; k < 3; k++) {
    const g = new THREE.Group();
    const shell = new THREE.Mesh(roundedBoxGeo(2.7, 2.9, 10, 1.0, 5), new THREE.MeshPhongMaterial({ color: 0xfbf6e9, shininess: 40, specular: 0x444444 }));
    shell.position.y = 1.9;
    const band = new THREE.Mesh(roundedBoxGeo(2.76, 0.95, 8.6, 0.3, 3), new THREE.MeshPhongMaterial({ color: 0x4a6478, shininess: 80, specular: 0x8899aa, emissive: 0x2a3a44 }));
    band.position.y = 2.35;
    const stripe = new THREE.Mesh(roundedBoxGeo(2.78, 0.3, 9.4, 0.12, 2), new THREE.MeshPhongMaterial({ color: 0xe0705a }));
    stripe.position.y = 1.25;
    g.add(shell, band, stripe);
    g.traverse(m => m.isMesh && (m.castShadow = true));
    scene.add(g);
    train.cars.push(g);
  }
  const stS = M.stations.map(st => (st.alongX ? (Math.abs(st.z - M.Z0) < 1 ? st.x - M.X0 : M.X1 - M.X0 + (M.Z1 - M.Z0) + (M.X1 - st.x)) : M.X1 - M.X0 + (st.z - M.Z0)));
  function railAt(s2, out) {
    const a = M.X1 - M.X0,
      b = M.Z1 - M.Z0;
    s2 = ((s2 % per) + per) % per;
    if (s2 < a) (out.x = M.X0 + s2), (out.z = M.Z0), (out.ry = Math.PI / 2);
    else if (s2 < a + b) (out.x = M.X1), (out.z = M.Z0 + (s2 - a)), (out.ry = 0);
    else if (s2 < 2 * a + b) (out.x = M.X1 - (s2 - a - b)), (out.z = M.Z1), (out.ry = -Math.PI / 2);
    else (out.x = M.X0), (out.z = M.Z1 - (s2 - 2 * a - b)), (out.ry = Math.PI);
    return out;
  }
  function trainTick(dt) {
    if (train.wait > 0) train.wait -= dt;
    else {
      const before = train.s;
      train.s = (train.s + 13 * dt) % per;
      for (const ss of stS) if ((before < ss && train.s >= ss) || (before > train.s && ss < train.s)) train.wait = 6;
    }
    train.cars.forEach((g, k) => {
      railAt(train.s - k * 10.6, tmp);
      g.position.set(tmp.x, M.y, tmp.z);
      g.rotation.y = tmp.ry;
    });
  }

  // ---- steam: soft white puffs from rooftop vents and food carts near the camera
  const NS = 110,
    puffs = [];
  for (let k = 0; k < NS; k++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
    sp.visible = false;
    scene.add(sp);
    puffs.push({ sp, t: 9, life: 1 });
  }
  let pi = 0,
    emit = 0;
  function steamTick(dt, cam) {
    emit += dt;
    if (emit > 0.09) {
      emit = 0;
      const V = cityRoot.vents;
      for (let tries = 0; tries < 6; tries++) {
        const v = V[Math.floor(Math.random() * V.length)];
        if (!v || Math.abs(v.x - cam.x) + Math.abs(v.z - cam.z) > 260) continue;
        const q = puffs[pi++ % NS];
        q.sp.position.set(v.x + (Math.random() - 0.5) * 0.3, v.y, v.z + (Math.random() - 0.5) * 0.3);
        q.t = 0;
        q.life = v.small ? 1.6 : 3.2;
        q.size = v.small ? 0.7 : 1.5;
        q.sp.visible = true;
        break;
      }
    }
    for (const q of puffs) {
      if (!q.sp.visible) continue;
      q.t += dt;
      const f = q.t / q.life;
      if (f >= 1) {
        q.sp.visible = false;
        continue;
      }
      q.sp.position.y += dt * 1.6;
      q.sp.position.x += dt * (drone ? drone.windV?.x || 0 : 0) * 0.25;
      q.sp.position.z += dt * (drone ? drone.windV?.z || 0 : 0) * 0.25;
      q.sp.scale.setScalar(q.size * (1 + f * 2.2));
      q.sp.material.opacity = 0.5 * Math.sin(Math.PI * Math.min(1, f * 1.15));
    }
  }

  let T = 0;
  function update(dt, cam) {
    T += dt;
    pedsTick(dt, cam, T);
    dronesTick(dt, T);
    birdsTick(dt, T);
    skyTick(dt, T);
    trainTick(dt);
    steamTick(dt, cam);
    // adverts change on the screens; the tower's logo breathes; laundry sways; clouds drift
    if (cityRoot.screenTex) cityRoot.screenTex.offset.set((Math.floor(T / 3) % 8) / 8, (Math.floor(T / 24) % 4) / 4);
    if (cityRoot.logoMat) cityRoot.logoMat.color.setScalar(0.88 + 0.12 * Math.sin(T * 1.3));
    if (cityRoot.clothTime) cityRoot.clothTime.value = T;
    if (cityRoot.sky) cityRoot.sky.material.uniforms.time.value = T;
  }
  return { update, peds, train };
})();
