// Each preset hovers, holds a commanded rate in acro, and levels itself in angle mode. node test/flight.js
require('../src/core.js');
const S = globalThis.Sim;
let ok = 0, n = 0;
const check = (name, pass, extra = '') => { n++; if (pass) ok++; console.log(`${pass ? '✓' : '✗'} ${name}${extra ? '  ' + extra : ''}`); };
const W = () => ({ objs: [], prims: [], zones: [], spawn: { pos: S.v3(0, 20, 0), yaw: 0 } });
function fly(preset, mode, sticks, secs, tuneExtra = {}) {
  const p = S.buildDrone(S.PRESETS[preset]), tune = { ...S.defaultTune(), flightMode: mode, ...tuneExtra };
  const d = new S.Drone(p, tune, W()); d.armed = true;
  const hov = p.stats.hoverThrottle;
  let maxRate = 0, t = 0, alt0 = d.pos.y;
  for (let i = 0; i < secs * 1000; i++, t += 0.001) {
    const s = sticks(t), thr = s.thr ?? Math.min(1, Math.max(0, hov + 0.6 * (alt0 - d.pos.y) - 0.4 * d.vel.y));
    d.step({ thr, roll: s.roll || 0, pitch: s.pitch || 0, yaw: s.yaw || 0, arm: true }, 0.001);
    if (t > 0.5) maxRate = Math.max(maxRate, Math.abs(d.w.x), Math.abs(d.w.y), Math.abs(d.w.z));
  }
  return { d, maxRate: maxRate * S.R2D };
}
for (const k of ['Air65 Racing', 'Courier 5 inch', 'Workhorse heavy lift']) {
  const h = fly(k, 'acro', () => ({}), 4);
  check(`${k}: hovers calmly in acro`, !h.d.crashed && h.maxRate < 30 && Math.abs(h.d.pos.y - 20) < 1.5, `max rate ${h.maxRate.toFixed(1)} deg/s, alt ${h.d.pos.y.toFixed(2)}`);
  const r = fly(k, 'acro', t => ({ roll: t > 1 && t < 1.5 ? 0.3 : 0 }), 1.45);
  const want = S.applyRate(0.3, S.defaultTune().rates.roll, 'ACTUAL');
  const got = r.d.pilotRates()[0];
  check(`${k}: holds a commanded roll rate`, Math.abs(got - want) < want * 0.25, `want ${want.toFixed(0)} got ${got.toFixed(0)} deg/s`);
  const a = fly(k, 'angle', t => ({ pitch: t < 1.5 ? 0.5 : 0 }), 4);
  check(`${k}: angle mode levels itself`, a.d.up().y > 0.98 && !a.d.crashed, `up.y ${a.d.up().y.toFixed(3)}`);
}
console.log(`\n${ok}/${n} flight checks`);
if (ok !== n) process.exitCode = 1;
