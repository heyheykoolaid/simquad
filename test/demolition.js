// Demolition: chunks hold until hit hard enough, unsupported parts fall, debris piles up, and a wrecking ball swung on
// the heavy lifter's rope knocks a chimney down. node test/demolition.js
require('../vendor/rapier3d-compat-0.21.0.js');
require('../src/core.js');
require('../src/sling.js');
require('../src/assist.js');
require('../src/demolition.js');
const S = globalThis.Sim,
  { Demolition, condemnedBlock, chimney, waterTower } = globalThis.Demo,
  { Sling, makeLoad } = globalThis.Sling;
let ok = 0,
  n = 0;
const check = (name, pass, extra = '') => {
  n++;
  if (pass) ok++;
  console.log(`${pass ? '✓' : '✗'} ${name}${extra ? '  ' + extra : ''}`);
};
const flat = () => ({ objs: [], prims: [], zones: [], spawn: { pos: S.v3(), yaw: 0 } });
const run = (D, s) => {
  for (let i = 0; i < s * 120; i++) D.step(1 / 120);
};
(async () => {
  const R = globalThis.RAPIER;
  await R.init();
  // ---- the condemned block stands, and a weak hit does nothing
  {
    const W = flat(),
      D = new Demolition(R, W);
    D.addSurroundings(0, 0, 60);
    const ch = D.add(condemnedBlock(S.v3(0, 0, 0)), 'block');
    run(D, 2);
    check('the block stands on its own', ch.every(c => c.state === 'fixed'), `${ch.length} chunks`);
    const wall = ch.find(c => c.ground && c.mat === 'brick');
    check('a light tap does not break a wall panel', !D.hit(wall, 30, S.v3(0, 0, -1)) && wall.state === 'fixed');
    check('a hard hit knocks it loose', D.hit(wall, 400, S.v3(0, 0, -1)) && wall.state === 'free');
    // knock out the whole ground row: the rest has nothing under it
    for (const c of ch.filter(c => c.ground)) D.hit(c, 1000, S.v3(0, 0, 1));
    run(D, 4);
    const fallen = ch.filter(c => c.state === 'free').length;
    check('without its ground floor walls the building collapses', fallen === ch.length, `${fallen}/${ch.length} free`);
    check('and it comes down', D.progress('block') > 0.8, `${(D.progress('block') * 100).toFixed(0)}% down`);
    const maxY = Math.max(...ch.map(c => c.pos.y));
    check('the debris lies on the ground, not through it', Math.min(...ch.map(c => c.pos.y)) > -0.5 && maxY < 9, `debris y ${Math.min(...ch.map(c => c.pos.y)).toFixed(2)} to ${maxY.toFixed(2)}`);
    D.dispose();
  }
  // ---- the water tower: braces carry the load until the legs go
  {
    const W = flat(),
      D = new Demolition(R, W);
    D.addSurroundings(0, 0, 40);
    const ch = D.add(waterTower(S.v3(0, 0, 0)), 'tower');
    const tank = ch.find(c => c.mat === 'tank');
    const feet = ch.filter(c => c.ground);
    D.hit(feet[0], 500, S.v3(1, 0, 0));
    run(D, 1);
    check('one leg gone: the tower still stands', tank.state === 'fixed');
    for (const f of feet) D.hit(f, 500, S.v3(1, 0, 0));
    run(D, 5);
    check('all its feet gone: the tank falls', tank.state === 'free' && tank.pos.y < 4, `tank y ${tank.pos.y.toFixed(1)}`);
    D.dispose();
  }
  // ---- the wrecker, flown in assist the way a player would, swings its ball through a chimney
  {
    const W = flat(),
      D = new Demolition(R, W);
    D.addSurroundings(0, 0, 60);
    const ch = D.add(chimney(S.v3(0, 0, 0)), 'chimney');
    let breaks = 0;
    D.onBreak = () => breaks++;
    const p = S.buildDrone(S.PRESETS['Wrecker heavy lift']);
    const tune = { ...S.defaultTune(), flightMode: 'angle', angleLimit: 28, angleStrength: 4 };
    const d = new S.Drone(p, tune, W);
    d.reset({ pos: S.v3(-30, 26, 0), yaw: -Math.PI / 2 }); // facing +x
    d.armed = true;
    const sl = new Sling({ hook: S.v3(0, -0.12, 0), len: 19, maxLen: 30, winch: true, hookMass: 2, stiff: 8 });
    sl.maxG = 3;
    const ball = makeLoad({ kind: 'ball', pos: S.v3(-30, 6.4, 0), half: S.v3(0.28, 0.28, 0.28), mass: 18, cdA: 0.2, strap: 0.15 });
    ball.radius = 0.3;
    sl.reset(d);
    sl.pick(ball, sl.attachPoint(d));
    sl.onChunk = (c, J, nrm) => D.hit(c, J, nrm);
    sl.onStrain = (c, F, dt) => D.strain(c, F, dt);
    const A = new globalThis.Assist.Assist({ vmax: 11, vz: 3.5, angleLimit: 28 }, p);
    // passes east and west over the chimney at 26 m, the ball ~19 m down: it swings through the chimney's lower half
    let pass = 0;
    for (let i = 0; i < 90000 && pass < 8; i++) {
      const tx = pass % 2 ? -24 : 24;
      if ((pass % 2 === 0 && d.pos.x > 22) || (pass % 2 === 1 && d.pos.x < -22)) pass++;
      const f = d.fwd(),
        fl = Math.hypot(f.x, f.z),
        fx = f.x / fl,
        fz = f.z / fl;
      let dx = tx - d.pos.x,
        dz = 0 - d.pos.z;
      const dist = Math.hypot(dx, dz),
        sp = Math.min(7, dist * 0.5 + 1.5);
      dx = (dx / dist) * sp;
      dz = (dz / dist) * sp;
      const c = { pitch: (dx * fx + dz * fz) / 11, roll: (dx * -fz + dz * fx) / 11, thr: 0.5 + Math.max(-0.5, Math.min(0.5, (26 - d.pos.y) * 0.25)), yaw: 0, source: 'touch' };
      const rc = A.sticks(d, c, sl.mass(), 0.001);
      d.step(rc, 0.001);
      sl.step(d, W, 0.001, {}, []);
      D.setBall(S.v3(ball.pos.x, ball.pos.y, ball.pos.z), 0.3);
      if (i % 8 === 0) D.step(0.008);
    }
    run(D, 3);
    check('the swinging ball knocks chunks out of the chimney', breaks > 4, `${breaks} chunks broken`);
    check('the chimney comes down', D.progress('chimney') > 0.6, `${(D.progress('chimney') * 100).toFixed(0)}% down`);
    check('the wrecker flew on through it all', !d.crashed && pass >= 3, `${pass} passes`);
    D.dispose();
  }
  console.log(`\n${ok}/${n} demolition checks`);
  if (ok !== n) process.exitCode = 1;
})();
