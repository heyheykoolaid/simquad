// Sling loads: the heavy lifter picks up a load, hovers with it hanging, the swing settles, it sets it down and lets go.
// node test/sling.js
require('../src/core.js');
require('../src/sling.js');
const S = globalThis.Sim,
  { Sling, makeLoad } = globalThis.Sling;
let ok = 0,
  n = 0;
const check = (name, pass, extra = '') => {
  n++;
  if (pass) ok++;
  console.log(`${pass ? '✓' : '✗'} ${name}${extra ? '  ' + extra : ''}`);
};
const roof = S.makeBox(S.v3(30, 10, 0), S.v3(6, 10, 6));
const world = { objs: [], prims: [roof], zones: [], spawn: { pos: S.v3(0, 0, 0), yaw: 0 } };
const p = S.buildDrone(S.PRESETS['Workhorse heavy lift']);
const d = new S.Drone(p, { ...S.defaultTune(), flightMode: 'angle' }, world);
d.armed = true;
const sl = new Sling({ hook: S.v3(0, -0.25, 0), len: 3 });
const load = makeLoad({ id: 'ac', pos: S.v3(0, 0.5, 0), half: S.v3(0.5, 0.5, 0.4), mass: 20 });
// fly helper: a simple position hold that feeds angle-mode sticks (like the game's velocity assist)
let tgt = S.v3(0, 6, 0);
const ctl = { winch: 0, release: false };
function hold(secs, onStep) {
  let maxTilt = 0;
  for (let i = 0; i < secs * 1000; i++) {
    const e = S.sub(tgt, d.pos),
      m = p.mass + sl.mass();
    const ay = 3 * e.y - 2.5 * d.vel.y,
      thr = Math.max(0, Math.min(1, p.stats.hoverThrottle * Math.sqrt(m / p.mass) + ay * 0.04));
    const vx = Math.max(-4, Math.min(4, 0.5 * e.x)) - d.vel.x,
      vz = Math.max(-4, Math.min(4, 0.5 * e.z)) - d.vel.z;
    // angle mode: roll right + leans right (+x), pitch: stick forward (-) leans nose down toward -z; camera faces -z at yaw 0
    const roll = Math.max(-0.4, Math.min(0.4, 0.06 * vx)),
      pitch = Math.max(-0.4, Math.min(0.4, -0.06 * vz));
    d.step({ thr, roll, pitch, yaw: 0, arm: true }, 0.001);
    sl.step(d, world, 0.001, ctl, [load]);
    ctl.release = false;
    if (onStep) onStep(i);
    maxTilt = Math.max(maxTilt, Math.acos(Math.min(1, d.up().y)) * S.R2D);
  }
  return maxTilt;
}
hold(4);
check('the hook hangs below on its rope', Math.abs(sl.attachPoint(d).y - sl.end.y - 3) < 0.15, `drop ${(sl.attachPoint(d).y - sl.end.y).toFixed(2)} m`);
// lower down onto the load
tgt = S.v3(0, 4.3, 0);
hold(5);
check('the hook latches the load it touches', sl.load === load, `end y ${sl.end.y.toFixed(2)}, load top ${(load.pos.y + load.half.y).toFixed(2)}`);
tgt = S.v3(0, 12, 0);
hold(6);
check('lifts a 20 kg load clear of the ground', load.pos.y > 4 && !d.crashed, `load y ${load.pos.y.toFixed(1)}, drone y ${d.pos.y.toFixed(1)}`);
check('rope tension carries the load', Math.abs(sl.tension - 20.8 * 9.81) < 30, `${sl.tension.toFixed(0)} N`);
// carry it over to the roof: a fast move makes it swing
tgt = S.v3(30, 26, 0);
let swing = 0;
hold(14, () => {
  const a = sl.attachPoint(d);
  swing = Math.max(swing, Math.abs(Math.atan2(Math.hypot(sl.end.x - a.x, sl.end.z - a.z), a.y - sl.end.y)) * S.R2D);
});
check('the load swings when the drone moves', swing > 3, `max swing ${swing.toFixed(1)} deg`);
let late = 0;
hold(6, () => {
  const a = sl.attachPoint(d);
  late = Math.max(late, Math.abs(Math.atan2(Math.hypot(sl.end.x - a.x, sl.end.z - a.z), a.y - sl.end.y)) * S.R2D);
});
check('the swing settles in a hover', late < swing * 0.6, `last 6 s max ${late.toFixed(1)} deg`);
// winch down onto the roof (roof top at y 20)
ctl.winch = 1;
hold(6);
ctl.winch = 0;
check('winching down sets it on the roof', sl.onGround === roof, `load bottom ${(load.pos.y - load.half.y).toFixed(2)}, rope ${sl.len.toFixed(1)} m`);
check('a gentle touchdown', load.hardestHit < 2, `${load.hardestHit.toFixed(2)} m/s`);
ctl.release = true;
hold(0.2);
check('releasing lets go', sl.load === null && !load.carried);
ctl.winch = -1;
hold(4);
check('the empty hook does not grab the same load again at once', sl.load === null);
check('placed on the roof near its centre', Math.hypot(load.pos.x - 30, load.pos.z) < 3, `${Math.hypot(load.pos.x - 30, load.pos.z).toFixed(2)} m off`);
console.log(`\n${ok}/${n} sling checks`);
if (ok !== n) process.exitCode = 1;
