// Sim Quad changes to the extracted core: body sizes scale with the frame (a whoop's numbers at 65 mm), and new parts.
const fs = require('fs'), f = __dirname + '/../src/core.js';
let s = fs.readFileSync(f, 'utf8');
const rep = (a, b) => { if (!s.includes(a)) throw new Error('missing: ' + a); s = s.replace(a, b); };
rep('const rDuct = pr.d / 2000 + 0.0025;', 'const rDuct = pr.d / 2000 + 0.0025,\n      K = (fr.size || 65) / 65; // Sim Quad: body sizes scale with the frame');
rep('const s = 0.026;', 'const s = 0.026 * K;');
rep('const bl = 0.045,\n      bh = 0.012;', 'const bl = 0.045 * K,\n      bh = 0.012 * K;');
rep('Ixx += mEl * ((s * s) / 6 + 0.008 * 0.008);', 'Ixx += mEl * ((s * s) / 6 + 0.008 * K * 0.008 * K);');
rep('Izz += mEl * ((s * s) / 6 + 0.008 * 0.008);', 'Izz += mEl * ((s * s) / 6 + 0.008 * K * 0.008 * K);');
rep('Ixx += mBat * ((bl * bl + bh * bh) / 12 + 0.01 * 0.01);', 'Ixx += mBat * ((bl * bl + bh * bh) / 12 + 0.01 * K * 0.01 * K);');
rep('Izz += mBat * ((bh * bh * 2) / 12 + 0.01 * 0.01);', 'Izz += mBat * ((bh * bh * 2) / 12 + 0.01 * K * 0.01 * K);');
rep('pos: v3(x, 0.004, z),', 'pos: v3(x, 0.004 * K, z),');
rep('...motors.map(m => ({ c: v3(m.pos.x, 0.002, m.pos.z), r: rDuct + 0.0012 })),\n        { c: v3(0, 0.011, -0.002), r: 0.012 },\n        { c: v3(0, -0.009, 0.002), r: 0.009 }',
    '...motors.map(m => ({ c: v3(m.pos.x, 0.002 * K, m.pos.z), r: rDuct + 0.0012 * K })),\n        { c: v3(0, 0.011 * K, -0.002 * K), r: 0.012 * K },\n        { c: v3(0, -0.009 * K, 0.002 * K), r: 0.009 * K }');
rep('camPos: v3(0, 0.017, -0.017)', 'camPos: v3(0, 0.017 * K, -0.017 * K)');
// open-prop frames have no duct ring: frame.open
rep('const mr = mFrame / 4; // duct ring at motor', 'const mr = mFrame / 4; // duct ring at motor (open frames: the arm\'s mass at the motor, near enough)');
// parts
rep("    motors: {\n", `    motors: {
      // ---- Sim Quad: 5-inch freestyle (6S) and heavy lift (12S). Estimates from typical published specs; tune by feel
      m2207_1750: { name: '2207 1750KV (6S)', kv: 1750, mass: 32, rm: 0.065, i0: 1.1, bellJ: 2.6e-6, bearing: 1.0 },
      m8318_100: { name: '8318 100KV (12S heavy lift)', kv: 100, mass: 640, rm: 0.09, i0: 0.9, bellJ: 6e-4, bearing: 1.0 },
`);
rep("    props: {\n", `    props: {
      p34_2b: { name: '34 inch carbon 2-blade', d: 864, blades: 2, ct: 0.1, cq: 0.0075, jmax: 0.6, mass: 150 },
      p5_3b: { name: '5.1 inch 3-blade', d: 129, blades: 3, ct: 0.11, cq: 0.0105, jmax: 0.85, mass: 4.3 },
      p30_2b: { name: '30 inch carbon 2-blade', d: 762, blades: 2, ct: 0.1, cq: 0.0075, jmax: 0.6, mass: 120 },
`);
rep("    batteries: {\n", `    batteries: {
      b6s1300: { name: '6S 1300mAh LiPo', cap: 1300, mass: 200, r: 0.03, hv: false, cells: 6 },
      b12s22000: { name: '12S 22000mAh Li-ion pack', cap: 22000, mass: 5800, r: 0.035, hv: false, cells: 12 },
`);
rep("    electronics: {\n", `    electronics: {
      fc6s: { name: '6S stack + HD camera + RX', mass: 30, cells: 6 },
      hl12s: { name: 'Heavy lift FC, 4x 80A ESCs, winch and hook', mass: 1400, cells: 12 },
`);
rep("  const PARTS = {\n    frames: {\n", `  const PARTS = {
    frames: {
      // ---- Sim Quad
      q5: { name: '5 inch freestyle frame', size: 225, cells: 6, cap: [1000, 1800], mass: 120, propMax: 130, ductDrag: 0.45, ductThrust: 1.0, restitution: 0.3 },
      hl1300: { name: 'Wrecker 1300 mm frame', size: 1300, cells: 12, cap: [16000, 30000], mass: 4500, propMax: 900, ductDrag: 0.35, ductThrust: 1.0, restitution: 0.15 },
      hl1100: { name: 'Heavy lift 1100 mm frame', size: 1100, cells: 12, cap: [16000, 30000], mass: 3800, propMax: 780, ductDrag: 0.35, ductThrust: 1.0, restitution: 0.15 },
`);
rep("  const PRESETS = {\n", `  const PRESETS = {
    'Courier 5 inch': { frame: 'q5', motor: 'm2207_1750', prop: 'p5_3b', battery: 'b6s1300', electronics: 'fc6s' },
    'Wrecker heavy lift': { frame: 'hl1300', motor: 'm8318_100', prop: 'p34_2b', battery: 'b12s22000', electronics: 'hl12s' },
    'Workhorse heavy lift': { frame: 'hl1100', motor: 'm8318_100', prop: 'p30_2b', battery: 'b12s22000', electronics: 'hl12s' },
`);
// per-motor current limit was 12 A for every whoop motor; big motors carry their own (motor.imax)
rep('I = clamp(I, this.fc.reversible ? -12 : -4, 12);', 'I = clamp(I, this.fc.reversible ? -p.imax : -p.imax / 3, p.imax);');
rep('rm: mo.rm,', 'rm: mo.rm,\n      imax: mo.imax || 12,');
rep("bellJ: 2.6e-6, bearing: 1.0 },", "bellJ: 2.6e-6, bearing: 1.0, imax: 45 },");
rep("bellJ: 6e-4, bearing: 1.0 },", "bellJ: 6e-4, bearing: 1.0, imax: 90 },");
// terrain: world.terrain = { h(x, z) → ground height, n(x, z) → ground normal } (absent = flat ground at 0, as before)
rep('if (cw.y < c.r && !(GH && inGroundHole(GH, cw.x, cw.z)))\n            contacts.push({ n: v3(0, 1, 0), d: c.r - cw.y, pt: v3(cw.x, 0, cw.z), owner: -1, ground: true, surf: this.world.groundSurf });',
  `const TR = this.world.terrain,
            gy = TR ? TR.h(cw.x, cw.z) : 0;
          if (cw.y - gy < c.r && !(GH && inGroundHole(GH, cw.x, cw.z))) {
            const gn = TR ? TR.n(cw.x, cw.z) : v3(0, 1, 0),
              dd = (c.r - (cw.y - gy)) * gn.y;
            contacts.push({ n: gn, d: dd, pt: v3(cw.x, gy, cw.z), owner: -1, ground: true, surf: this.world.groundSurf });
          }`);
rep('let h = this.world.groundHoles && inGroundHole(this.world.groundHoles, this.pos.x, this.pos.z) ? 60 : this.pos.y;',
  'let h = this.world.groundHoles && inGroundHole(this.world.groundHoles, this.pos.x, this.pos.z) ? 60 : this.pos.y - (this.world.terrain ? this.world.terrain.h(this.pos.x, this.pos.z) : 0);');
rep('(this.pos.y < -1 && !(this.world.groundHoles', '(this.pos.y < (this.world.terrain ? this.world.terrain.h(this.pos.x, this.pos.z) : 0) - 1 && !(this.world.groundHoles');
// wind: drone.windV (world m/s, set by the game each step; gusts are the game's) moves the air the body and props see
rep('return { turb: clamp(turb * 0.6, 0, 1.2), v: v3(vx * sc * 0.6, vy * sc * 0.6, vz * sc * 0.6) };',
  'const WV = this.windV;\n      return { turb: clamp(turb * 0.6 + (this.windTurb || 0), 0, 1.2), v: v3(vx * sc * 0.6 + (WV ? WV.x : 0), vy * sc * 0.6 + (WV ? WV.y : 0), vz * sc * 0.6 + (WV ? WV.z : 0)) };');
// tough craft (heavy lifters on landing gear): lying tipped over on the ground is not a crash; the game rights them
rep('if (hit && up.y < -0.35 && speed < 0.6 && !this.fc.reversible) {', 'if (hit && up.y < -0.35 && speed < 0.6 && !this.fc.reversible && !this.tough) {');
rep('else if (\n          hit &&\n          speed < 0.25 &&', 'else if (\n          hit &&\n          !this.tough &&\n          speed < 0.25 &&');
fs.writeFileSync(f, s);
console.log('patched');
// motorSteady's fixed-gain iteration only converges for whoop-sized motors: solve torque = drag by bisection instead
{
  let t = fs.readFileSync(f, 'utf8');
  const a = t.indexOf('  function motorSteady(p, V) {'), b = t.indexOf('    const n = w / (2 * Math.PI);', a);
  if (a < 0 || b < 0) throw new Error('motorSteady not found');
  t = t.slice(0, a) + `  function motorSteady(p, V) {
    // Sim Quad: bisection on rotor speed (motor torque falls with speed, prop drag rises), any motor size
    let lo = 0,
      hi = Math.max(1, p.kvRad * V),
      w = 0;
    for (let k = 0; k < 60; k++) {
      w = (lo + hi) / 2;
      const I = (V - w / p.kvRad) / p.rm,
        Q = p.cq * RHO * Math.pow(w / (2 * Math.PI), 2) * Math.pow(p.D, 5);
      if (p.kt * (I - p.i0) > Q) lo = w;
      else hi = w;
    }
` + t.slice(b);
  fs.writeFileSync(f, t);
}
