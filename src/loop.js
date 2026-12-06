// ============================================================ the loop: controls → 1 kHz physics → cameras → HUD → render
const DT = 0.001;
const SIMCFG = { cap: 50, render: true }; // tests: a bigger step cap and no drawing to fly fast
let acc = 0,
  last = performance.now(),
  armWas = null,
  ctl = null;
const tmpQ = new THREE.Quaternion(),
  tiltQ = new THREE.Quaternion(),
  V = new THREE.Vector3();
const toTQ = q => tmpQ.set(q.x, q.y, q.z, q.w);

function controlsTick(dt) {
  ctl = readControls(dt);
  learnTick();
  if (mode !== 'fly') return;
  // arming: a switch (radio), a toggle (gamepad, keyboard Space, touch)
  const lowThr = flightMode === 'assist' || ctl.source === 'keyboard' || ctl.source === 'touch' || ctl.thrCentered ? true : ctl.thr < 0.08;
  if (ctl.arm !== null && ctl.arm !== undefined) {
    if (ctl.arm && !armWas && !drone.armed && !drone.crashed) {
      if (lowThr) drone.armed = true;
      else toast('Throttle down to arm');
    }
    if (!ctl.arm && drone.armed) drone.armed = false;
    armWas = ctl.arm;
  }
  if (ctl.armToggle) {
    if (drone.crashed) respawnJob();
    else if (!drone.armed && lowThr) {
      drone.armed = true;
      kbThr.v = 0;
      pilotAssist.reset();
    } else drone.armed = false;
  }
  // flight mode: a 3-position switch (radio) or a button that steps through the craft's modes
  if (ctl.mode !== null && ctl.mode !== undefined) {
    const m = ['acro', 'angle', 'assist'][ctl.mode];
    if (m && m !== flightMode) setFlightMode(m);
  }
  if (ctl.reset) respawnJob();
  if (ctl.modeNext) {
    const ms = craft.modes;
    setFlightMode(ms[(ms.indexOf(flightMode) + 1) % ms.length]);
  }
  if (ctl.cam) {
    const cams = craftKey !== 'courier' ? ['fpv', 'chase', 'belly'] : ['fpv', 'chase'];
    camMode = cams[(cams.indexOf(camMode) + 1) % cams.length];
    store.set('camMode', camMode);
  }
}

function physicsTick(dt) {
  if (mode !== 'fly') return;
  acc = Math.min(acc + dt, SIMCFG.cap * DT);
  wind.t += dt;
  const rc =
    flightMode === 'assist'
      ? pilotAssist.sticks(drone, ctl, sling.load ? sling.mass() : sling.hookMass, dt)
      : { thr: ctl.thr, roll: ctl.roll, pitch: ctl.pitch, yaw: ctl.yaw, arm: true };
  if (!drone.armed) rc.thr = 0;
  const sctl = { winch: ctl.winch, release: ctl.hook };
  if (ctl.hook && !sling.load) toast(sling.latchReady ? 'Hook open: touch a load to grab it' : 'Hook open', 1200);
  let n = 0;
  while (acc >= DT && n < SIMCFG.cap) {
    drone.windV = windAt(drone.pos, wind.t);
    drone.step(rc, DT);
    toughStep(DT);
    sling.step(drone, world, DT, sctl, loads);
    sctl.release = false;
    for (const ld of loads) SL.stepLoose(ld, world, DT, sling);
    acc -= DT;
    n++;
  }
  // the ball shoves debris about; the debris falls, tumbles and piles up
  if (demoState.D) {
    if (sling.load && sling.load.kind === 'ball') {
      const L = sling.load;
      demoState.D.setBall(v3(L.pos.x, L.pos.y, L.pos.z), L.radius || 0.3);
    }
    demoState.D.step(dt);
  }
  padSwap();
  if (drone.crashed) {
    crashT += dt;
    if (crashT > 2.5) respawnJob();
  }
  jobTick();
}

function cameraTick(dt) {
  const T = new THREE.Vector3(drone.pos.x, drone.pos.y, drone.pos.z);
  const q = toTQ(drone.q).clone();
  // FPV: the camera on the quad, tilted up by camTilt
  const cp = S.qrot(drone.q, params.camPos);
  fpvCam.position.set(drone.pos.x + cp.x, drone.pos.y + cp.y, drone.pos.z + cp.z);
  tiltQ.setFromAxisAngle(new THREE.Vector3(1, 0, 0), ((tune.camTilt || 0) * Math.PI) / 180);
  fpvCam.quaternion.copy(q).multiply(tiltQ);
  // chase: behind along the heading, above, smoothed
  const f = drone.fwd(),
    fl = Math.hypot(f.x, f.z) || 1;
  const [dist, hgt] = craft.chase;
  const want = new THREE.Vector3(drone.pos.x - (f.x / fl) * dist, drone.pos.y + hgt, drone.pos.z - (f.z / fl) * dist);
  const gy = city.terrain.h(want.x, want.z) + 1;
  if (want.y < gy) want.y = gy;
  chaseCam.position.lerp(want, 1 - Math.exp(-dt * 5));
  const look = sling.load ? T.clone().lerp(new THREE.Vector3(sling.end.x, sling.end.y, sling.end.z), 0.3) : T;
  chaseCam.lookAt(look);
  // belly: under the heavy lifter, looking straight down, turned with the heading
  bellyCam.position.set(drone.pos.x, drone.pos.y - 0.35, drone.pos.z);
  bellyCam.up.set(f.x / fl, 0, f.z / fl);
  bellyCam.lookAt(drone.pos.x, drone.pos.y - 10, drone.pos.z);
}
function activeCam() {
  if (viewCam && mode === 'menu') return viewCam;
  if (mode === 'menu') return menuCam;
  return camMode === 'chase' ? chaseCam : camMode === 'belly' ? bellyCam : fpvCam;
}

function visualsTick(dt, now) {
  // the craft
  craftMesh.position.set(drone.pos.x, drone.pos.y, drone.pos.z);
  craftMesh.quaternion.copy(toTQ(drone.q));
  craftMesh.visible = camMode !== 'fpv' || mode === 'menu';
  for (const [k, p] of craftMesh.userData.props.entries()) {
    const w = drone.motorW[k] || 0;
    p.blade.rotation.y += p.spin * Math.min(w * dt, 0.9);
    p.blade.visible = w < 200;
    p.disc.material.opacity = Math.min(0.35, w / 2000);
  }
  // rope and hook
  const a = sling.attachPoint(drone),
    e = sling.end;
  const P = ropeLine.geometry.attributes.position;
  P.setXYZ(0, a.x, a.y, a.z);
  P.setXYZ(1, e.x, e.y, e.z);
  P.needsUpdate = true;
  ropeLine.geometry.computeBoundingSphere();
  hookMesh.position.set(e.x, e.y, e.z);
  hookMesh.rotation.x = Math.PI / 2;
  // loads
  for (const ld of loads) {
    const m = loadMeshes.get(ld);
    if (!m) continue;
    m.position.set(ld.pos.x, ld.pos.y, ld.pos.z);
    if (ld.carried && ld.kind !== 'ball') m.rotation.y = Math.atan2(drone.fwd().x, drone.fwd().z);
  }
  // blinking lights, the sun's shadow box follows the action
  const blink = Math.floor(now / 700) % 2 === 0;
  for (const s of cityRoot.blinkers) s.visible = blink;
  const fc = mode === 'menu' ? menuCam.position : drone.pos;
  sun.position.set(fc.x + sunDir.x * 400, fc.y + sunDir.y * 400, fc.z + sunDir.z * 400);
  sun.target.position.set(fc.x, fc.y, fc.z);
}

// the menu camera: a slow orbit over the city
let orbitA = 0.6;
function menuCamTick(dt) {
  orbitA += dt * 0.03;
  const cx = 40,
    cz = -20,
    R = 520;
  menuCam.position.set(cx + Math.cos(orbitA) * R, 230, cz + Math.sin(orbitA) * R);
  menuCam.lookAt(cx, 30, cz);
}

// ---- HUD: OSD numbers, the target's direction and distance, minimap
const hud = { t: 0 };
function hudTick(dt) {
  hud.t += dt;
  if (hud.t < 0.08) return;
  hud.t = 0;
  const d = drone,
    agl = d.pos.y - city.terrain.h(d.pos.x, d.pos.z),
    spd = Math.hypot(d.vel.x, d.vel.y, d.vel.z) * 3.6,
    cellV = d.vbat / params.bat.cells;
  const L = sling.load;
  $('osd').innerHTML =
    `<span class="${d.soc < 0.25 || cellV < (params.bat.cells >= 12 ? 2.9 : 3.3) ? 'warn' : ''}">${d.vbat.toFixed(1)}V ${(d.soc * 100).toFixed(0)}%</span>` +
    `<span>${agl.toFixed(1)}m</span><span>${spd.toFixed(0)}km/h</span>` +
    `<span class="mode">${{ acro: 'ACRO', angle: 'ANGLE', assist: 'ASSIST' }[flightMode]}</span>` +
    (craft.sling.winch ? `<span>ROPE ${sling.len.toFixed(1)}m</span>` : '') +
    (L ? `<span>LOAD ${L.mass}kg</span>` : '') +
    `<span>WIND ${Math.hypot(d.windV.x, d.windV.z).toFixed(0)}m/s</span>`;
  $('armed').textContent = d.crashed ? 'CRASHED' : !d.armed ? 'DISARMED' : knocks.righting ? 'RIGHTING…' : '';
  $('armed').className = d.crashed ? 'crash' : '';
  $('money').textContent = fmtMoney(money);
  // where to go
  let tgt = null;
  if (job && job.state === 'hook' && job.load) tgt = job.load.pos;
  else if (job && job.state === 'carry') tgt = job.target;
  const nav = $('nav');
  if (tgt) {
    const dx = tgt.x - d.pos.x,
      dz = tgt.z - d.pos.z,
      dist = Math.hypot(dx, dz),
      f = d.fwd(),
      hd = Math.atan2(f.x, -f.z),
      br = Math.atan2(dx, -dz) - hd;
    nav.style.display = '';
    $('navArrow').style.transform = `rotate(${br}rad)`;
    $('navDist').textContent = dist > 1000 ? (dist / 1000).toFixed(2) + ' km' : dist.toFixed(0) + ' m';
    $('navDy').textContent = `${tgt.y - d.pos.y >= 0 ? '▲' : '▼'} ${Math.abs(tgt.y - d.pos.y).toFixed(0)} m`;
  } else nav.style.display = 'none';
  // radio link quality bar (from the camera look's signal)
  $('link').style.width = Math.round((1 - (LOOK.sig || 0)) * 100) + '%';
  drawMinimap(tgt);
}
const mini = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d'),
    sc = 512 / city.size,
    m = (x, z) => [(x + city.half) * sc, (z + city.half) * sc];
  const img = g.createImageData(512, 512);
  for (let j = 0; j < 512; j++)
    for (let i = 0; i < 512; i++) {
      const h = city.terrain.h(i / sc - city.half, j / sc - city.half),
        k = (j * 512 + i) * 4;
      const c2 = h < 0.4 ? [40, 80, 120] : h < 1.6 ? [190, 180, 140] : [70 + h * 1.4, 110 + h * 0.8, 60 + h * 1.2];
      img.data[k] = c2[0];
      img.data[k + 1] = c2[1];
      img.data[k + 2] = c2[2];
      img.data[k + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  g.strokeStyle = '#8a8a8a';
  g.lineWidth = 14 * sc;
  for (const r of city.roads) {
    g.beginPath();
    g.moveTo(...m(r.a.x, r.a.z));
    g.lineTo(...m(r.b.x, r.b.z));
    g.stroke();
  }
  for (const b of city.buildings) {
    g.fillStyle = { house: '#f1e7d0', glass: '#9fb8c9', office: '#e9dcc0', brick: '#c47a6a', warehouse: '#b7c2c6', resi: '#e0a070', shop: '#e3c878' }[b.style] || '#ddd';
    const [x, z] = m(b.x - b.w / 2, b.z - b.d / 2);
    g.fillRect(x, z, b.w * sc, b.d * sc);
  }
  return { c, m, sc };
})();
function drawMinimap(tgt) {
  const cv = $('minimap');
  if (cv.classList.contains('off')) return;
  const g = cv.getContext('2d'),
    W = cv.width;
  const zoom = 2.2,
    [px, pz] = mini.m(drone.pos.x, drone.pos.z);
  g.save();
  g.clearRect(0, 0, W, W);
  g.beginPath();
  g.arc(W / 2, W / 2, W / 2, 0, Math.PI * 2);
  g.clip();
  const f = drone.fwd(),
    hd = Math.atan2(f.x, -f.z);
  g.translate(W / 2, W / 2);
  g.rotate(-hd);
  g.scale(zoom * (W / 512) * 2, zoom * (W / 512) * 2);
  g.translate(-px, -pz);
  g.drawImage(mini.c, 0, 0);
  // the depot, the target
  const dot = (x, z, col, r) => {
    const [a, b] = mini.m(x, z);
    g.fillStyle = col;
    g.beginPath();
    g.arc(a, b, r, 0, Math.PI * 2);
    g.fill();
  };
  dot(city.depot.x, city.depot.z, '#ff4fd8', 3);
  if (tgt) dot(tgt.x, tgt.z, '#ffd23f', 4);
  g.restore();
  // the drone: always in the middle, pointing up
  g.fillStyle = '#fff';
  g.strokeStyle = '#000';
  g.beginPath();
  g.moveTo(W / 2, W / 2 - 9);
  g.lineTo(W / 2 + 6, W / 2 + 7);
  g.lineTo(W / 2, W / 2 + 3);
  g.lineTo(W / 2 - 6, W / 2 + 7);
  g.closePath();
  g.fill();
  g.stroke();
  // a pointer at the edge when the target is off the map
  if (tgt) {
    const dx = tgt.x - drone.pos.x,
      dz = tgt.z - drone.pos.z,
      br = Math.atan2(dx, -dz) - hd,
      dist = Math.hypot(dx, dz) * mini.sc * zoom * (W / 512) * 2;
    if (dist > W / 2 - 6) {
      const r = W / 2 - 7;
      g.fillStyle = '#ffd23f';
      g.beginPath();
      g.arc(W / 2 + Math.sin(br) * r, W / 2 - Math.cos(br) * r, 5, 0, Math.PI * 2);
      g.fill();
    }
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  controlsTick(dt);
  if (drone) {
    physicsTick(dt);
    cameraTick(dt);
    visualsTick(dt, now);
  }
  if (mode === 'menu') menuCamTick(dt);
  life.update(dt, activeCam().position);
  demoState.view.update(false);
  demoState.dust.update(dt);
  // traffic stops for loads on the street and for drones flying low over it
  const obstacles = loads.filter(l => !l.carried).map(l => l.pos);
  if (drone && drone.pos.y - city.terrain.h(drone.pos.x, drone.pos.z) < 4) obstacles.push(drone.pos);
  if (sling && sling.load && sling.end.y - city.terrain.h(sling.end.x, sling.end.z) < 3) obstacles.push(sling.end);
  traffic.update(dt, obstacles);
  if (mode === 'fly' || mode === 'result' || mode === 'paused') hudTick(dt);
  audio.update();
  if (drone) lookSignal(dt);
  const cam = activeCam();
  if (!SIMCFG.render) return;
  renderer.render(scene, cam);
  if (mode === 'fly' && cam === fpvCam) lookRender(cam, dt);
  if (setupOpen) drawSetup();
}
