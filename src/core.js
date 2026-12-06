// Sim Quad flight core
// Sim Quad flight core. Extracted from Open Pro Whooper src/sim.js by tools/extract-core.js; edit here from now on.
// World: +Y up. Drone body frame: +X right, +Y up (thrust), -Z forward (camera).
(function (root) {
  'use strict';

  const RHO = 1.225,
    G = 9.81,
    D2R = Math.PI / 180,
    R2D = 180 / Math.PI;
  let SHAKE_A = 30; // rad/s² per unit of tune.shake: shake 1 = the owner's whoop (tools/feelfit.js --fit on blackbox/2026-11-17-bum-darts, with loopDelayMs 3)
  const setShakeA = a => {
    SHAKE_A = +a || SHAKE_A;
  };

  // ---------------------------------------------------------------- vector / quat helpers
  const v3 = (x = 0, y = 0, z = 0) => ({ x, y, z });
  const add = (a, b) => v3(a.x + b.x, a.y + b.y, a.z + b.z);
  const sub = (a, b) => v3(a.x - b.x, a.y - b.y, a.z - b.z);
  const mul = (a, s) => v3(a.x * s, a.y * s, a.z * s);
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const cross = (a, b) => v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
  const len = a => Math.sqrt(dot(a, a));
  const norm = a => {
    const l = len(a) || 1;
    return mul(a, 1 / l);
  };
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  // quaternion {w,x,y,z}
  function qmul(a, b) {
    return {
      w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
      x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
      y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
      z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w
    };
  }
  function qnorm(q) {
    const l = Math.hypot(q.w, q.x, q.y, q.z) || 1;
    q.w /= l;
    q.x /= l;
    q.y /= l;
    q.z /= l;
    return q;
  }
  function qrot(q, v) {
    // rotate body vector v into world
    const ix = q.w * v.x + q.y * v.z - q.z * v.y,
      iy = q.w * v.y + q.z * v.x - q.x * v.z,
      iz = q.w * v.z + q.x * v.y - q.y * v.x,
      iw = -q.x * v.x - q.y * v.y - q.z * v.z;
    return v3(
      ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y,
      iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z,
      iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x
    );
  }
  const qconj = q => ({ w: q.w, x: -q.x, y: -q.y, z: -q.z });
  const qinv = (q, v) => qrot(qconj(q), v); // world -> body
  function qaxis(axis, ang) {
    const s = Math.sin(ang / 2);
    return { w: Math.cos(ang / 2), x: axis.x * s, y: axis.y * s, z: axis.z * s };
  }

  // deterministic noise
  function makeRng(seed) {
    let s = seed >>> 0 || 1;
    return () => {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      return ((s >>> 0) / 4294967296) * 2 - 1;
    };
  }

  // ================================================================= PARTS CATALOG
  // All numbers are first-pass estimates from spec sheets + typical bench data.
  // They are meant to be replaced by values fitted from real Blackbox logs.
  const PARTS = {
    frames: {
      // ---- Sim Quad
      q5: { name: '5 inch freestyle frame', size: 225, cells: 6, cap: [1000, 1800], mass: 120, propMax: 130, ductDrag: 0.45, ductThrust: 1.0, restitution: 0.3 },
      hl1300: { name: 'Wrecker 1300 mm frame', size: 1300, cells: 12, cap: [16000, 30000], mass: 4500, propMax: 900, ductDrag: 0.35, ductThrust: 1.0, restitution: 0.15 },
      hl1100: { name: 'Heavy lift 1100 mm frame', size: 1100, cells: 12, cap: [16000, 30000], mass: 3800, propMax: 780, ductDrag: 0.35, ductThrust: 1.0, restitution: 0.15 },
      air65: {
        name: 'Air65 frame',
        size: 65,
        cells: 1,
        cap: [250, 380],
        mass: 2.6,
        propMax: 31,
        ductDrag: 1.0,
        ductThrust: 1.06,
        restitution: 0.38
      },
      air65champ: {
        name: 'Air65 Champion frame (light)',
        size: 65,
        cells: 1,
        cap: [250, 380],
        mass: 2.2,
        propMax: 31,
        ductDrag: 0.97,
        ductThrust: 1.06,
        restitution: 0.42
      },
      meteor65: {
        name: 'Meteor65 Pro frame',
        size: 65,
        cells: 1,
        cap: [250, 380],
        mass: 3.4,
        propMax: 31,
        ductDrag: 1.08,
        ductThrust: 1.08,
        restitution: 0.32
      },
      air75: {
        name: 'Air75 frame',
        size: 75,
        cells: 1,
        cap: [300, 550],
        mass: 3.0,
        propMax: 40,
        ductDrag: 1.0,
        ductThrust: 1.06,
        restitution: 0.36
      },
      meteor75: {
        name: 'Meteor75 Pro frame',
        size: 75,
        cells: 1,
        cap: [300, 550],
        mass: 3.9,
        propMax: 40,
        ductDrag: 1.08,
        ductThrust: 1.08,
        restitution: 0.3
      },
      // 2S whoops (estimates from typical builds: Mobula7-style 75 mm and Mobula8 / Beta85X-style 85 mm; tune from a Blackbox log when one arrives)
      whoop75_2s: {
        name: '75mm 2S frame (Mobula7 style)',
        size: 75,
        cells: 2,
        cap: [300, 450],
        mass: 4.6,
        propMax: 40,
        ductDrag: 1.08,
        ductThrust: 1.08,
        restitution: 0.3
      },
      // Fractal Engineering (owner, 2026-11-20): a 1.5 mm carbon base plate with four separate nylon ducts cut from a stock whoop
      // frame, "squished X" (the motors closer front to back than side to side: `squish` = front-back / side spacing, an estimate
      // until the pilot's photos and logs), a low board and camera. Weights from the maker: the 65 under 19.5 g and the 75 about
      // 21 g built with a HappyModel DiamondF4; the 75 Pro is 84 mm motor to motor for 45 mm props. Fit from Blackbox logs.
      fractal65: {
        name: 'Fractal 65 (carbon + ducts)',
        size: 65,
        squish: 0.85,
        cells: 1,
        cap: [250, 380],
        mass: 4.6,
        propMax: 31,
        ductDrag: 0.98,
        ductThrust: 1.06,
        restitution: 0.34
      },
      fractal75: {
        name: 'Fractal 75 (carbon + ducts)',
        size: 75,
        squish: 0.85,
        cells: 1,
        cap: [300, 550],
        mass: 4.6,
        propMax: 40,
        ductDrag: 0.98,
        ductThrust: 1.06,
        restitution: 0.32
      },
      fractal75pro: {
        name: 'Fractal 75 Pro (84 mm, 45 mm props)',
        size: 84,
        squish: 0.85,
        cells: 1,
        cap: [300, 550],
        mass: 5.4,
        propMax: 45,
        ductDrag: 1.0,
        ductThrust: 1.06,
        restitution: 0.3
      },
      whoop85_2s: {
        name: '85mm 2S frame (Mobula8 style)',
        size: 85,
        cells: 2,
        cap: [450, 650],
        mass: 6.8,
        propMax: 51,
        ductDrag: 1.1,
        ductThrust: 1.08,
        restitution: 0.28
      }
    },
    motors: {
      // ---- Sim Quad: 5-inch freestyle (6S) and heavy lift (12S). Estimates from typical published specs; tune by feel
      m2207_1750: { name: '2207 1750KV (6S)', kv: 1750, mass: 32, rm: 0.065, i0: 1.1, bellJ: 2.6e-6, bearing: 1.0, imax: 45 },
      m8318_100: { name: '8318 100KV (12S heavy lift)', kv: 100, mass: 640, rm: 0.09, i0: 0.9, bellJ: 6e-4, bearing: 1.0, imax: 90 },
      // Rm: phase resistance (ohm), I0: no-load current (A), bearing: friction scale
      m0702se_23k: { name: '0702SE 23000KV', kv: 23000, mass: 1.9, rm: 0.236, i0: 0.12, bellJ: 2.6e-9, bearing: 1.15 },
      m0702se_27k: { name: '0702SE 27000KV', kv: 27000, mass: 1.9, rm: 0.318, i0: 0.15, bellJ: 2.6e-9, bearing: 1.15 },
      m0702ii_30k: { name: '0702 II 30000KV', kv: 30000, mass: 1.9, rm: 0.265, i0: 0.16, bellJ: 2.6e-9, bearing: 1.0 },
      m0702ii_36k: { name: '0702 II 36000KV', kv: 36000, mass: 1.9, rm: 0.24, i0: 0.19, bellJ: 2.6e-9, bearing: 1.0 },
      // RCinPower EVO 0702 (pilot's build): 1.15 g without wires, dual NMB ball bearings, 9N12P 0.1 mm laminations; published
      // 41 g (31800KV) / 43 g (33800KV) at 4.2 V on HQ 1.2x1x3 at ~5.3-5.6 A, 135 mΩ (rotorama.com). Scaled like the other
      // motors here (the sim reads ~0.8× published static thrust), so it's spicier than the stock Air65 motors
      evo_31k: { name: 'RCinPower EVO 0702 31800KV', kv: 31800, mass: 1.45, rm: 0.28, i0: 0.17, bellJ: 2.4e-9, bearing: 0.9 },
      evo_33k: { name: 'RCinPower EVO 0702 33800KV', kv: 33800, mass: 1.45, rm: 0.27, i0: 0.18, bellJ: 2.4e-9, bearing: 0.9 },
      m0802_19k: { name: '0802SE 19500KV', kv: 19500, mass: 2.3, rm: 0.52, i0: 0.12, bellJ: 3.6e-9, bearing: 1.15 },
      m1002_19k: { name: '1002 19000KV', kv: 19000, mass: 2.9, rm: 0.4, i0: 0.15, bellJ: 5.0e-9, bearing: 1.0 },
      // 2S motors: about half the KV of their 1S cousins, more copper
      m0802_16k: { name: '0802 16000KV (2S)', kv: 16000, mass: 2.4, rm: 1.05, i0: 0.11, bellJ: 3.6e-9, bearing: 1.1 },
      m1102_13k: { name: '1102 13500KV (2S)', kv: 13500, mass: 3.2, rm: 0.85, i0: 0.13, bellJ: 6.0e-9, bearing: 1.0 },
      m1103_11k: { name: '1103 11000KV (2S)', kv: 11000, mass: 3.9, rm: 0.66, i0: 0.14, bellJ: 8.5e-9, bearing: 1.0 },
      // Flywoo ROBO 1003 14800KV (Metal Craft Fpv's toothpick, 2026-11-19): 1-2S, 10 x 3 mm stator, 9N12P, 13.5 mm bell, dual
      // bearings, 3.3 g with 4 cm of wire (flywoo.net). No published resistance or thrust: winding and idle current estimated
      // from the 1102 13500KV (copper scaled by KV² and stator volume); fit them from his Blackbox log when it arrives
      m1003_15k: { name: 'Flywoo ROBO 1003 14800KV (1-2S)', kv: 14800, mass: 3.3, rm: 0.65, i0: 0.14, bellJ: 6.5e-9, bearing: 0.9 }
    },
    props: {
      p34_2b: { name: '34 inch carbon 2-blade', d: 864, blades: 2, ct: 0.1, cq: 0.0075, jmax: 0.6, mass: 150 },
      p5_3b: { name: '5.1 inch 3-blade', d: 129, blades: 3, ct: 0.11, cq: 0.0105, jmax: 0.85, mass: 4.3 },
      p30_2b: { name: '30 inch carbon 2-blade', d: 762, blades: 2, ct: 0.1, cq: 0.0075, jmax: 0.6, mass: 120 },
      // Ct/Cq: static coefficients, jmax: advance ratio where thrust ~0, mass per prop (g)
      gf1219s: { name: 'Gemfan 1219S 3-blade 31mm', d: 31, blades: 3, ct: 0.12, cq: 0.0125, jmax: 0.95, mass: 0.23 },
      hq31ul: { name: 'HQ 31mm Ultralight 3-blade', d: 31, blades: 3, ct: 0.108, cq: 0.0108, jmax: 0.9, mass: 0.17 },
      gf1207: { name: 'Gemfan 1207 3-blade 31mm', d: 31, blades: 3, ct: 0.097, cq: 0.009, jmax: 0.75, mass: 0.2 },
      p40_2b: { name: '40mm 2-blade', d: 40, blades: 2, ct: 0.095, cq: 0.0085, jmax: 0.85, mass: 0.32 },
      p40_3b: { name: '40mm 3-blade', d: 40, blades: 3, ct: 0.112, cq: 0.011, jmax: 0.85, mass: 0.4 },
      // 45 mm (1.8 inch): toothpick / 85 mm-class props (estimates between the 40 and 51 mm ones)
      p45_2b: { name: '45mm (1.8 inch) 2-blade', d: 45, blades: 2, ct: 0.098, cq: 0.0088, jmax: 0.87, mass: 0.4 },
      p45_3b: { name: '45mm (1.8 inch) 3-blade', d: 45, blades: 3, ct: 0.11, cq: 0.0106, jmax: 0.87, mass: 0.5 },
      p51_3b: { name: '2 inch (51mm) 3-blade', d: 51, blades: 3, ct: 0.105, cq: 0.01, jmax: 0.9, mass: 0.62 },
      p51_4b: { name: '2 inch (51mm) 4-blade', d: 51, blades: 4, ct: 0.118, cq: 0.0122, jmax: 0.88, mass: 0.75 },
      // 3D props: symmetrical blades push the same both ways (rev = share of normal thrust when spun backward; ordinary props ~0.55)
      p31_3d: { name: '31mm 3D (symmetrical) 3-blade', d: 31, blades: 3, ct: 0.092, cq: 0.0118, jmax: 0.8, mass: 0.22, rev: 0.95 },
      p40_3d: { name: '40mm 3D (symmetrical) 3-blade', d: 40, blades: 3, ct: 0.094, cq: 0.0112, jmax: 0.8, mass: 0.4, rev: 0.95 }
    },
    batteries: {
      b6s1300: { name: '6S 1300mAh LiPo', cap: 1300, mass: 200, r: 0.03, hv: false, cells: 6 },
      b12s22000: { name: '12S 22000mAh Li-ion pack', cap: 22000, mass: 5800, r: 0.035, hv: false, cells: 12 },
      // r: internal resistance incl. connector (ohm) when fresh
      b260: { name: '1S 260mAh LiHV', cap: 260, mass: 6.3, r: 0.075, hv: true },
      b300: { name: '1S 300mAh LiHV', cap: 300, mass: 7.4, r: 0.065, hv: true },
      b380: { name: '1S 380mAh LiHV', cap: 380, mass: 9.4, r: 0.058, hv: true },
      // BETAFPV LAVA II (95C): published weights; resistance from the owner's Blackbox log (2026-11-19: 0.074-0.089 ohm at the FC on a
      // cold day, connector and leads included), taken back to a mild day (cold raises a LiPo's resistance by about a third)
      lava280: { name: 'LAVA II 1S 280mAh LiHV', cap: 280, mass: 6.8, r: 0.062, hv: true },
      lava320: { name: 'LAVA II 1S 320mAh LiHV', cap: 320, mass: 8.2, r: 0.057, hv: true },
      b450: { name: '1S 450mAh LiPo', cap: 450, mass: 11.6, r: 0.05, hv: false },
      b550: { name: '1S 550mAh LiHV', cap: 550, mass: 13.8, r: 0.045, hv: true },
      b2s300: { name: '2S 300mAh LiHV', cap: 300, mass: 16.5, r: 0.135, hv: true, cells: 2 },
      b2s450: { name: '2S 450mAh LiHV', cap: 450, mass: 24.5, r: 0.105, hv: true, cells: 2 },
      b2s550: { name: '2S 550mAh LiHV', cap: 550, mass: 30.0, r: 0.09, hv: true, cells: 2 }
    },
    electronics: {
      fc6s: { name: '6S stack + HD camera + RX', mass: 30, cells: 6 },
      hl12s: { name: 'Heavy lift FC, 4x 80A ESCs, winch and hook', mass: 1400, cells: 12 },
      // AIO + VTX + RX + canopy + camera
      air: { name: 'Air AIO 5-in-1 + C03 cam + Air canopy', mass: 5.9, cells: 1 },
      std: { name: 'Standard AIO + micro cam + canopy', mass: 6.9, cells: 1 },
      aio2s: { name: '2S 12A AIO + micro cam + canopy', mass: 8.6, cells: 2 }
    }
  };

  const PRESETS = {
    'Courier 5 inch': { frame: 'q5', motor: 'm2207_1750', prop: 'p5_3b', battery: 'b6s1300', electronics: 'fc6s' },
    'Wrecker heavy lift': { frame: 'hl1300', motor: 'm8318_100', prop: 'p34_2b', battery: 'b12s22000', electronics: 'hl12s' },
    'Workhorse heavy lift': { frame: 'hl1100', motor: 'm8318_100', prop: 'p30_2b', battery: 'b12s22000', electronics: 'hl12s' },
    'Air65 Racing': { frame: 'air65', motor: 'm0702se_27k', prop: 'gf1219s', battery: 'b300', electronics: 'air' },
    'Air65 Freestyle': { frame: 'air65', motor: 'm0702se_23k', prop: 'hq31ul', battery: 'b300', electronics: 'air' },
    'Air65 Champion': { frame: 'air65champ', motor: 'm0702ii_30k', prop: 'gf1219s', battery: 'b260', electronics: 'air' },
    'Air65 II Champion': { frame: 'air65champ', motor: 'm0702ii_36k', prop: 'gf1207', battery: 'b260', electronics: 'air' },
    'Air65 + RCinPower EVO': { frame: 'air65', motor: 'evo_31k', prop: 'gf1219s', battery: 'b300', electronics: 'air' },
    '75mm build': { frame: 'air75', motor: 'm1002_19k', prop: 'p40_2b', battery: 'b450', electronics: 'air' },
    '75mm 2S (Mobula7 style)': { frame: 'whoop75_2s', motor: 'm1102_13k', prop: 'p40_3b', battery: 'b2s300', electronics: 'aio2s' },
    '75mm 2S light (0802)': { frame: 'whoop75_2s', motor: 'm0802_16k', prop: 'p40_2b', battery: 'b2s300', electronics: 'aio2s' },
    'Fractal 65': { frame: 'fractal65', motor: 'm0702ii_30k', prop: 'gf1219s', battery: 'b300', electronics: 'air' },
    'Fractal 75': { frame: 'fractal75', motor: 'm0802_19k', prop: 'p40_3b', battery: 'b300', electronics: 'air' },
    'Fractal 75 Pro': { frame: 'fractal75pro', motor: 'm1002_19k', prop: 'p45_3b', battery: 'b380', electronics: 'air' },
    '85mm 2S (Mobula8 style)': { frame: 'whoop85_2s', motor: 'm1103_11k', prop: 'p51_4b', battery: 'b2s450', electronics: 'aio2s' },
    'Air65 3D': { frame: 'air65', motor: 'm0702ii_30k', prop: 'p31_3d', battery: 'b300', electronics: 'air' },
    '75mm 2S 3D': { frame: 'whoop75_2s', motor: 'm1102_13k', prop: 'p40_3d', battery: 'b2s300', electronics: 'aio2s' }
  };

  // Betaflight-like default tune (whoop-ish). User can paste their own `diff`.
  function defaultTune() {
    return {
      ratesType: 'ACTUAL',
      rates: {
        // ACTUAL: center (deg/s), max (deg/s), expo (0-1). BETAFLIGHT: rcRate, superRate, expo
        // pilot's request: 150 centre, 680 max, 0.5 expo on all three
        roll: { center: 150, max: 680, expo: 0.5, rcRate: 1.0, superRate: 0.7, rcExpo: 0.0 },
        pitch: { center: 150, max: 680, expo: 0.5, rcRate: 1.0, superRate: 0.7, rcExpo: 0.0 },
        yaw: { center: 150, max: 680, expo: 0.5, rcRate: 1.0, superRate: 0.65, rcExpo: 0.0 }
      },
      pid: {
        roll: { p: 60, i: 80, d: 42, f: 120 },
        pitch: { p: 64, i: 84, d: 46, f: 125 },
        yaw: { p: 60, i: 80, d: 0, f: 120 }
      },
      idle: 0.055,
      airmode: true,
      thrMid: 0.5,
      thrExpo: 0.0,
      itermRelax: true,
      camTilt: 20,
      camFov: 118
    };
  }

  // ================================================================= BUILD → physical params
  function buildDrone(spec) {
    const fr = PARTS.frames[spec.frame],
      mo = PARTS.motors[spec.motor],
      pr = PARTS.props[spec.prop],
      ba = PARTS.batteries[spec.battery],
      el = PARTS.electronics[spec.electronics];
    const warnings = [];
    if (spec.frame && spec.battery && !batteryFits(spec.frame, spec.battery))
      warnings.push(
        `${(PARTS.batteries[spec.battery] || {}).name || 'This battery'} does not fit the ${(PARTS.frames[spec.frame] || {}).name || 'frame'}`
      );
    if (pr.d > fr.propMax) warnings.push(`${pr.name} is too big for ${fr.name} (max ${fr.propMax}mm)`);
    const sq = fr.squish || 1,
      hd = fr.size / 1000 / 2,
      arm = sq === 1 ? hd / Math.SQRT2 : hd / Math.hypot(1, sq),
      armZ = arm * sq; // motor offset on x (and z: squished X frames sit closer front to back)
    const mMotor = (mo.mass + pr.mass) / 1000,
      mFrame = fr.mass / 1000,
      mEl = el.mass / 1000,
      mBat = ba.mass / 1000;
    const mass = 4 * mMotor + mFrame + mEl + mBat;
    const rDuct = pr.d / 2000 + 0.0025,
      K = (fr.size || 65) / 65; // Sim Quad: body sizes scale with the frame
    // inertia (diagonal) from point / simple shapes
    let Ixx = 0,
      Iyy = 0,
      Izz = 0;
    const pts = [
      [arm, 0, armZ],
      [-arm, 0, armZ],
      [arm, 0, -armZ],
      [-arm, 0, -armZ]
    ];
    for (const [x, y, z] of pts) {
      Ixx += mMotor * (y * y + z * z);
      Iyy += mMotor * (x * x + z * z);
      Izz += mMotor * (x * x + y * y);
      const mr = mFrame / 4; // duct ring at motor (open frames: the arm's mass at the motor, near enough)
      Ixx += mr * ((rDuct * rDuct) / 2 + z * z);
      Iyy += mr * (rDuct * rDuct + x * x + z * z);
      Izz += mr * ((rDuct * rDuct) / 2 + x * x);
    }
    const s = 0.026 * K;
    Ixx += mEl * ((s * s) / 6 + 0.008 * K * 0.008 * K);
    Iyy += (mEl * s * s) / 6;
    Izz += mEl * ((s * s) / 6 + 0.008 * K * 0.008 * K);
    const bl = 0.045 * K,
      bh = 0.012 * K; // battery along z
    Ixx += mBat * ((bl * bl + bh * bh) / 12 + 0.01 * K * 0.01 * K);
    Iyy += (mBat * (bl * bl + bh * bh)) / 12;
    Izz += mBat * ((bh * bh * 2) / 12 + 0.01 * K * 0.01 * K);
    const D = pr.d / 1000,
      A = (Math.PI * D * D) / 4;
    const kvRad = (mo.kv * 2 * Math.PI) / 60;
    // a whoop prop's mass sits mostly in its hub and the thick roots of the blades (the chord and thickness taper to the tip):
    // about m r² / 6, not the uniform rod's / 3 (2026-11-18: with / 3.2 a throttle step took 40-110 ms, real whoop motors 10-30)
    const propJ = ((pr.mass / 1000) * (D / 2) * (D / 2)) / 6;
    const motors = pts.map(([x, y, z], i) => ({
      pos: v3(x, 0.004 * K, z),
      // props-in quad X: front-right & rear-left spin CCW from above (+Y), others CW
      spin: x > 0 === z < 0 ? 1 : -1
    }));
    const p = {
      spec: { ...spec },
      names: { frame: fr.name, motor: mo.name, prop: pr.name, battery: ba.name, electronics: el.name },
      warnings,
      mass,
      I: v3(Ixx, Iyy, Izz),
      arm,
      D,
      A,
      rDuct,
      motors,
      ct: pr.ct * fr.ductThrust,
      cq: pr.cq,
      jmax: pr.jmax,
      kvRad,
      kt: 1 / kvRad,
      rm: mo.rm,
      imax: mo.imax || 12,
      i0: mo.i0 * mo.bearing,
      rotorJ: mo.bellJ + propJ,
      bat: { cap: ba.cap, r: ba.r, hv: ba.hv, cells: ba.cells || 1 },
      revEff: pr.rev ?? 0.55,
      restitution: fr.restitution,
      friction: 0.45,
      // body drag areas (Cd*A, m^2) — ducted whoops are draggy edge-on and very draggy flat
      cdA: v3(
        0.0022 * fr.ductDrag * (fr.size / 65),
        0.0058 * fr.ductDrag * Math.pow(fr.size / 65, 2),
        0.0022 * fr.ductDrag * (fr.size / 65)
      ),
      rotorDrag: 0.85e-6 * (pr.d / 31) * fr.ductDrag, // in-plane H-force per (rad/s * m/s)
      angDrag: 0.8e-8 * Math.pow(fr.size / 65, 4),
      colliders: [
        ...motors.map(m => ({ c: v3(m.pos.x, 0.002 * K, m.pos.z), r: rDuct + 0.0012 * K })),
        { c: v3(0, 0.011 * K, -0.002 * K), r: 0.012 * K },
        { c: v3(0, -0.009 * K, 0.002 * K), r: 0.009 * K }
      ],
      camPos: v3(0, 0.017 * K, -0.017 * K)
    };
    p.stats = staticStats(p);
    return p;
  }

  // What fits a frame (pilot, 2026-11-17: "restrict battery sizes to the appropriate whoop"): its cell count and a pack size
  // range (65 mm whoops 1S 250-380 mAh, 75 mm 1S 300-550, 75 mm 2S 300-450, 85 mm 2S 450-650), and electronics of the same
  // cell count. fitParts swaps anything that does not fit for the nearest that does (the Garage calls it on every change).
  function batteryFits(frameKey, batKey) {
    const f = PARTS.frames[frameKey],
      b = PARTS.batteries[batKey];
    if (!f || !b) return false;
    return (b.cells || 1) === (f.cells || 1) && (!f.cap || (b.cap >= f.cap[0] && b.cap <= f.cap[1]));
  }
  function electronicsFit(frameKey, eKey) {
    const f = PARTS.frames[frameKey],
      e = PARTS.electronics[eKey];
    return !!f && !!e && (e.cells || 1) === (f.cells || 1);
  }
  function fitParts(spec) {
    const out = { ...spec },
      f = PARTS.frames[out.frame];
    if (!f) return out;
    if (!batteryFits(out.frame, out.battery)) {
      const want = (PARTS.batteries[out.battery] || { cap: 300 }).cap;
      let best = null;
      for (const k of Object.keys(PARTS.batteries))
        if (batteryFits(out.frame, k) && (!best || Math.abs(PARTS.batteries[k].cap - want) < Math.abs(PARTS.batteries[best].cap - want)))
          best = k;
      if (best) out.battery = best;
    }
    if (!electronicsFit(out.frame, out.electronics)) {
      const k = Object.keys(PARTS.electronics).find(x => electronicsFit(out.frame, x));
      if (k) out.electronics = k;
    }
    return out;
  }
  function ocv(soc, hv, cells = 1) {
    return cells === 1 ? ocv1(soc, hv) : ocv1(soc, hv) * cells;
  }
  // world.groundHoles [{ x0, x1, z0, z1 }]: places with no ground plane (an underground station's footprint; its floors are boxes)
  function inGroundHole(H, x, z) {
    for (const h of H) if (x > h.x0 && x < h.x1 && z > h.z0 && z < h.z1) return true;
    return false;
  }
  // which way up, in four bands every trick rule shares (owner, 2026-12-02: seven different cut-offs had grown across the rules); up.y is
  // the quad's up axis against the sky: 1 upright, 0 on its side, -1 flat on its back. The orbit / trippy pose and the physics keep their own
  const UP_UPRIGHT = 0.5, // upright: within ~60 deg of level (passes under at a loop's end, levelling out, a Maverick's top)
    UP_NEVER = -0.15, // never inverted: Cradle, Whiplash, Cinnamon Roll, a Jump Rope's top stay above this
    UP_INV = -0.3, // upside down: went past ~107 deg (a flip or roll's middle, a Side Loop's top, a token flown inverted)
    UP_BACK = -0.7; // on its back: within ~45 deg of flat upside-down (INVERTED points, Inverted Yaw Tracking, Uh-uh)
  const BROWNOUT = 2.9; // V a cell, under load (see Drone.step)
  function ocv1(soc, hv) {
    const tbl = [3.3, 3.5, 3.62, 3.68, 3.72, 3.76, 3.8, 3.85, 3.92, 4.02, 4.2];
    const x = clamp(soc, 0, 1) * 10,
      i = Math.min(9, Math.floor(x)),
      f = x - i;
    let v = tbl[i] + (tbl[i + 1] - tbl[i]) * f;
    if (hv) v += 0.15 * Math.pow(clamp(soc, 0, 1), 1.5);
    return v;
  }

  // steady-state motor solve at voltage V (full duty) → rpm, thrust, current
  function motorSteady(p, V) {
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
    const n = w / (2 * Math.PI);
    const T = p.ct * RHO * n * n * Math.pow(p.D, 4);
    const I = (V - w / p.kvRad) / p.rm;
    return { rpm: (w * 60) / (2 * Math.PI), thrust: T, current: I };
  }
  function staticStats(p) {
    const V = ocv(1, p.bat.hv, p.bat.cells) - 0.4 * p.bat.cells; // rough loaded voltage at full throttle
    const s = motorSteady(p, V);
    const thrustG = ((4 * s.thrust) / G) * 1000,
      auwG = p.mass * 1000;
    // hover duty: bisection on duty
    let lo = 0,
      hi = 1;
    for (let k = 0; k < 30; k++) {
      const mid = (lo + hi) / 2;
      const t = motorSteady(p, (ocv(0.8, p.bat.hv, p.bat.cells) - 0.15 * p.bat.cells) * mid).thrust * 4;
      if (t > p.mass * G) hi = mid;
      else lo = mid;
    }
    return {
      auw: auwG,
      thrust: thrustG,
      twr: thrustG / auwG,
      rpmMax: s.rpm,
      ampsMax: s.current * 4,
      hoverThrottle: hi,
      I: p.I,
      staticPerMotorG: (s.thrust / G) * 1000
    };
  }

  // ================================================================= RATES (Betaflight math)
  function applyRate(stick, r, type) {
    const a = Math.abs(stick),
      sgn = Math.sign(stick);
    if (type === 'BETAFLIGHT') {
      let rc = r.rcRate;
      if (rc > 2) rc += (rc - 2) * 14.54;
      let x = a;
      if (r.rcExpo) x = x * x * x * r.rcExpo + x * (1 - r.rcExpo);
      let rate = 200 * rc * x;
      if (r.superRate) rate *= 1 / clamp(1 - x * r.superRate, 0.01, 1);
      return sgn * Math.min(rate, 1998);
    }
    // ACTUAL
    const expof = a * (Math.pow(a, 5) * r.expo + a * (1 - r.expo));
    const rate = a * r.center + Math.max(0, r.max - r.center) * expof;
    return sgn * Math.min(rate, 1998);
  }
  function throttleCurve(t, mid, expo) {
    const tmp = t - mid,
      y = tmp > 0 ? tmp / (1 - mid) : tmp / mid;
    return clamp(mid + tmp * (1 - expo + expo * y * y), 0, 1);
  }

  // ================================================================= FLIGHT CONTROLLER
  const PTERM = 0.032029,
    ITERM = 0.244381,
    DTERM = 0.000529,
    FFS = 0.013754;
  class FlightController {
    constructor(params, tune) {
      this.setup(params, tune);
    }
    setup(params, tune) {
      this.tune = tune;
      this.p = params;
      // mixer from geometry: roll right(+), pitch back/nose-up(+), yaw right(+)
      this.mix = params.motors.map(m => ({ roll: m.pos.x < 0 ? 1 : -1, pitch: m.pos.z < 0 ? 1 : -1, yaw: m.spin }));
      this.reset();
    }
    reset() {
      this.i = [0, 0, 0];
      this.gf = [0, 0, 0];
      this.dPrev = [0, 0, 0];
      this.dF = [0, 0, 0];
      this.gS = [
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0]
      ];
      this.g2S = [
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0]
      ];
      this.dS = [
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0]
      ];
      this.d2S = [
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0]
      ]; // Betaflight-style filter stages
      this.thrLp5 = 0;
      this.thrLp15 = 0; // anti-gravity and throttle boost watch the throttle's changes
      this.spPrev = [0, 0, 0];
      this.spF = [0, 0, 0];
      this.spLp = [0, 0, 0];
      this.ffF = [0, 0, 0];
      this.out = [0, 0, 0, 0];
      this.sp = [0, 0, 0];
      this.pidSum = [0, 0, 0];
      this.link = null;
      this.sp3 = [
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0]
      ]; // radio link model and Betaflight-style smoothing state
      this.dir3d = 1;
      this.wait3d = true; // 3D mode: no reverse until the throttle stick has been to the middle
    }
    // rc: {thr 0..1, roll,pitch,yaw -1..1}; gyro: pilot-axis rates deg/s
    // Flight modes (tune.flightMode): 'acro' (rate, the default), 'angle' (self-levelling: the sticks ask for a lean of up
    // to angleLimit degrees and letting go levels the quad; yaw stays rate) and '3d' (rate, with reversible motors: the
    // throttle stick's middle is zero thrust, above it pushes up through the props as normal and below it spins them
    // backward to push the other way, so the quad can hover and fly upside-down. Betaflight's 3D feature: a small
    // deadband round the middle keeps the motors idling in the direction last used).
    update(rc, gyro, dt, armed, att) {
      const t = this.tune,
        axes = ['roll', 'pitch', 'yaw'],
        fm = this.modeOverride || t.flightMode || 'acro'; // modeOverride: the game's keyboard assist flies in angle mode without changing the pilot's tune
      this.reversible = fm === '3d';
      // Advanced (off by default): the radio link. A real link sends the sticks in packets (rcLinkHz a second) and they
      // arrive a little late (rcDelayMs: radio + receiver + the flight controller's own delay); between packets the
      // flight controller only has the last one. With both at 0 the sticks reach the controller instantly, every step.
      const LHz = +t.rcLinkHz || 0,
        LD = (+t.rcDelayMs || 0) / 1000;
      if (LHz > 0 || LD > 0) {
        const L = this.link || (this.link = { t: 0, acc: 1e9, q: [], out: [rc.thr, rc.roll, rc.pitch, rc.yaw] });
        L.t += dt;
        L.acc += dt;
        if (LHz <= 0 || L.acc >= 1 / LHz) {
          L.acc = LHz > 0 ? (L.acc >= 2 / LHz ? 0 : L.acc - 1 / LHz) : 0;
          L.q.push([L.t, rc.thr, rc.roll, rc.pitch, rc.yaw]);
          if (L.q.length > 400) L.q.shift();
        } // a packet leaves the radio
        while (L.q.length && L.q[0][0] <= L.t - LD) {
          const k = L.q.shift();
          L.out = [k[1], k[2], k[3], k[4]];
        } // …and arrives
        rc = { thr: L.out[0], roll: L.out[1], pitch: L.out[2], yaw: L.out[3] };
      } else if (this.link) this.link = null;
      const stick = [rc.roll, rc.pitch, rc.yaw];
      // Stick smoothing: 'sim' (the default: one gentle 40 Hz filter), 'off' (the packets' steps go straight in), or 'auto':
      // Betaflight's own rule, a third-order filter whose cutoff follows the link rate (cutoff = rate x 1.5 / (1 + factor/10),
      // factor 30 as stock: 56 Hz on a 150 Hz link, 19 Hz on a 50 Hz one), which is what makes a real quad feel rounder.
      const smooth = t.rcSmooth || 'sim',
        autoCut = smooth === 'auto' ? Math.max(5, ((LHz > 0 ? LHz : 150) * 1.5) / (1 + (t.rcSmoothFactor ?? 30) / 10)) : 0;
      const lpa = fc => 1 - Math.exp(-2 * Math.PI * fc * dt);
      // Betaflight-style filters and PID extras (Garage → Advanced physics → Betaflight; all absent = the sim as it always was:
      // one 180 Hz PT1 on the gyro, one 90 Hz PT1 on the D-term, no TPA, anti-gravity, thrust linear, boost or output limit).
      // Filter types as Betaflight's: PT1, PT2, PT3 (cutoffs corrected so the -3 dB point stays put), BIQUAD (drawn as a PT2).
      // A cutoff of 0 is off. A dynamic lowpass (…MaxHz above …Hz) opens with the throttle like Betaflight's dyn_lpf curve.
      const lpf = (S, x, hz, type) => {
        if (!(hz > 0)) return x;
        const n = type === 'PT3' ? 3 : type === 'PT2' || type === 'BIQUAD' ? 2 : 1,
          a = lpa(hz * (n === 3 ? 1.961 : n === 2 ? 1.553 : 1));
        S[0] += (x - S[0]) * a;
        if (n > 1) S[1] += (S[0] - S[1]) * a;
        if (n > 2) S[2] += (S[1] - S[2]) * a;
        return S[n - 1];
      };
      const thrIn = clamp(rc.thr, 0, 1),
        dyn = (lo, hi, ex) => {
          if (!(hi > lo) || !(lo > 0)) return lo;
          const e = (ex ?? 5) / 10,
            c = thrIn * (1 - thrIn) * e + thrIn;
          return lo + (hi - lo) * c;
        };
      const gHz = dyn(t.gyroLpfHz ?? 180, t.gyroLpfMaxHz, t.gyroLpfExpo),
        dHz = dyn(t.dtermLpfHz ?? 90, t.dtermLpfMaxHz, t.dtermLpfExpo);
      // TPA: above the breakpoint the D (or P and D) gains fade, reaching tpaRate % less at full throttle
      const tpaR = (+t.tpaRate || 0) / 100,
        tpaB = t.tpaBreakpoint ?? 0.35,
        tpa = tpaR > 0 && thrIn > tpaB ? 1 - tpaR * Math.min(1, (thrIn - tpaB) / Math.max(0.01, 1 - tpaB)) : 1;
      // anti-gravity: quick throttle changes speed up the I-term so the nose does not dip on a punch or a chop
      this.thrLp5 += (thrIn - this.thrLp5) * lpa(5);
      const agG = +t.antiGravity || 0,
        iMul = agG > 0 ? 1 + (agG / 10) * Math.min(1, Math.abs(thrIn - this.thrLp5) * 10) : 1;
      // Betaflight's simplified tuning sliders, here on top of the PIDs in the table (1 = as typed)
      const sM = t.simMaster ?? 1,
        sP = sM * (t.simPI ?? 1),
        sD = sM * (t.simD ?? 1),
        sF = sM * (t.simFF ?? 1);
      for (let k = 0; k < 3; k++) {
        const name = axes[k];
        // pitch stick forward = nose down => setpoint pitch-back negative
        let sp = applyRate(stick[k], t.rates[name], t.ratesType);
        if (k === 1) sp = -sp;
        if (fm === 'angle' && att && k < 2) {
          const lim = t.angleLimit ?? 55,
            want = (k === 1 ? -stick[k] : stick[k]) * lim;
          sp = clamp((want - att[k]) * (t.angleStrength ?? 6), -600, 600);
        }
        if (smooth === 'auto') {
          const a = lpa(autoCut * 1.961),
            S3 = this.sp3[k];
          S3[0] += (sp - S3[0]) * a;
          S3[1] += (S3[0] - S3[1]) * a;
          S3[2] += (S3[1] - S3[2]) * a;
          this.spF[k] = S3[2];
        } // PT3
        else if (smooth === 'off') this.spF[k] = sp;
        else this.spF[k] += (sp - this.spF[k]) * lpa(40); // RC smoothing
        this.sp[k] = this.spF[k];
        this.gf[k] = lpf(this.gS[k], gyro[k], gHz, t.gyroLpfType); // gyro LPF1 (180 Hz PT1 unless set)
        if (t.gyroLpf2Hz > 0) this.gf[k] = lpf(this.g2S[k], this.gf[k], t.gyroLpf2Hz, t.gyroLpf2Type);
        const pid = t.pid[name];
        const err = this.sp[k] - this.gf[k];
        const P = pid.p * sP * PTERM * err * (t.tpaMode === 'PD' ? tpa : 1);
        // iterm relax (setpoint based)
        this.spLp[k] += (this.sp[k] - this.spLp[k]) * lpa(15);
        let iErr = err;
        if (t.itermRelax && k < 2) {
          const hp = Math.abs(this.sp[k] - this.spLp[k]);
          iErr *= Math.max(0, 1 - hp / 40);
        }
        if (armed) this.i[k] = clamp(this.i[k] + pid.i * sP * ITERM * iErr * iMul * dt, -400, 400);
        else this.i[k] = 0;
        const dg = (this.gf[k] - this.dPrev[k]) / dt;
        this.dPrev[k] = this.gf[k];
        this.dF[k] = lpf(this.dS[k], dg, dHz, t.dtermLpfType); // D-term LPF1 (90 Hz PT1 unless set)
        if (t.dtermLpf2Hz > 0) this.dF[k] = lpf(this.d2S[k], this.dF[k], t.dtermLpf2Hz, t.dtermLpf2Type);
        const D = -pid.d * sD * DTERM * this.dF[k] * tpa;
        const dsp = (this.sp[k] - this.spPrev[k]) / dt;
        this.spPrev[k] = this.sp[k];
        this.ffF[k] += (dsp - this.ffF[k]) * lpa(30);
        const F = ((pid.f * sF) / 100) * FFS * this.ffF[k];
        const lim = k === 2 ? 400 : 500;
        this.pidSum[k] = clamp(P + this.i[k] + D + F, -lim, lim);
      }
      let thr = throttleCurve(clamp(rc.thr, 0, 1), t.thrMid, t.thrExpo);
      this.thrLp15 += (thr - this.thrLp15) * lpa(15);
      if (t.throttleBoost > 0) thr = clamp(thr + (t.throttleBoost / 10) * (thr - this.thrLp15), 0, 1); // throttle boost: a kick on quick throttle moves
      const tl = (+t.thrustLinear || 0) / 100,
        tlB = tl > 0 ? (1 - tl) / (2 * tl) : 0;
      if (tl > 0) thr = thr * (thr * tl + 1 - tl); // thrust linear: Betaflight lowers the throttle to match, so hover stays where it was
      if (!armed) {
        this.out = [0, 0, 0, 0];
        this.dir3d = 1;
        this.wait3d = fm === '3d';
        return this.out;
      }
      let dir = 1;
      if (fm === '3d') {
        const x = clamp(rc.thr, 0, 1) * 2 - 1,
          db = t.deadband3d ?? 0.05;
        // switched to 3D in the air with the stick low (or just armed): nothing reverses until the stick has been to the middle once
        if (this.was3d === false) this.wait3d = true;
        if (this.wait3d && Math.abs(x) <= db * 2) this.wait3d = false;
        if (this.wait3d) {
          dir = 1;
          thr = 0;
        } else {
          if (x > db) this.dir3d = 1;
          else if (x < -db) this.dir3d = -1;
          dir = this.dir3d || 1;
          thr = clamp((Math.abs(x) - db) / (1 - db), 0, 1);
        }
      }
      this.was3d = fm === '3d';
      const u = this.pidSum.map(s => s / 1000);
      // with the props turning backward every motor's push (and its drag torque) is reversed, so the corrections swap sign too
      const raw = this.mix.map(m => (m.roll * u[0] + m.pitch * u[1] - m.yaw * u[2] * -1) * dir);
      let mn = Math.min(...raw),
        mx = Math.max(...raw),
        range = mx - mn;
      let mixS = 1;
      if (range > 1) mixS = 1 / range;
      if (t.airmode) {
        const mnS = mn * mixS,
          mxS = mx * mixS;
        thr = clamp(thr, -mnS, 1 - mxS);
      } else {
        mixS *= Math.min(1, thr * 4 + 0.05);
      }
      for (let i = 0; i < 4; i++) {
        let m = clamp(thr + raw[i] * mixS, 0, 1);
        if (tl > 0 && m > 0) m = Math.sqrt(m / tl + tlB * tlB) - tlB; // thrust linear: more authority low in the throttle
        if (t.motorOutputLimit > 0 && t.motorOutputLimit < 100) m *= t.motorOutputLimit / 100;
        this.out[i] = (t.idle + (1 - t.idle) * m) * dir;
      }
      return this.out;
    }
  }

  // ================================================================= COLLISION WORLD
  // primitives: box {c, h(half), rot(yaw rad, optional tilt rx)}, capsule {a,b,r}, ground
  function makeBox(c, h, ry = 0, rx = 0, rz = 0) {
    // rotation matrix from euler (Y * X * Z)
    const cy = Math.cos(ry),
      sy = Math.sin(ry),
      cx = Math.cos(rx),
      sx = Math.sin(rx),
      cz = Math.cos(rz),
      sz = Math.sin(rz);
    // R = Ry * Rx * Rz
    const m = [
      cy * cz + sy * sx * sz,
      -cy * sz + sy * sx * cz,
      sy * cx,
      cx * sz,
      cx * cz,
      -sx,
      -sy * cz + cy * sx * sz,
      sy * sz + cy * sx * cz,
      cy * cx
    ];
    const ext = Math.abs(m[0]) * h.x + Math.abs(m[1]) * h.y + Math.abs(m[2]) * h.z,
      eyy = Math.abs(m[3]) * h.x + Math.abs(m[4]) * h.y + Math.abs(m[5]) * h.z,
      ezz = Math.abs(m[6]) * h.x + Math.abs(m[7]) * h.y + Math.abs(m[8]) * h.z;
    return {
      type: 'box',
      c,
      h,
      m,
      euler: [rx, ry, rz],
      aabb: { min: v3(c.x - ext, c.y - eyy, c.z - ezz), max: v3(c.x + ext, c.y + eyy, c.z + ezz) }
    };
  }
  function makeCapsule(a, b, r) {
    return {
      type: 'capsule',
      a,
      b,
      r,
      aabb: {
        min: v3(Math.min(a.x, b.x) - r, Math.min(a.y, b.y) - r, Math.min(a.z, b.z) - r),
        max: v3(Math.max(a.x, b.x) + r, Math.max(a.y, b.y) + r, Math.max(a.z, b.z) + r)
      }
    };
  }
  function makeSphere(c, r) {
    return { type: 'sphere', c, r, aabb: { min: v3(c.x - r, c.y - r, c.z - r), max: v3(c.x + r, c.y + r, c.z + r) } };
  }

  function sphereVs(prim, p, r) {
    // returns {n, d, pt} or null
    if (prim.type === 'box') {
      const m = prim.m,
        d = sub(p, prim.c);
      // local = R^T d
      const lx = m[0] * d.x + m[3] * d.y + m[6] * d.z,
        ly = m[1] * d.x + m[4] * d.y + m[7] * d.z,
        lz = m[2] * d.x + m[5] * d.y + m[8] * d.z;
      const h = prim.h;
      const cx = clamp(lx, -h.x, h.x),
        cy = clamp(ly, -h.y, h.y),
        cz = clamp(lz, -h.z, h.z);
      let nx = lx - cx,
        ny = ly - cy,
        nz = lz - cz,
        dist = Math.hypot(nx, ny, nz),
        pen;
      if (dist > 1e-9) {
        if (dist >= r) return null;
        nx /= dist;
        ny /= dist;
        nz /= dist;
        pen = r - dist;
      } else {
        // center inside: push out along min axis
        const dx = h.x - Math.abs(lx),
          dy = h.y - Math.abs(ly),
          dz = h.z - Math.abs(lz);
        if (dx < dy && dx < dz) {
          nx = Math.sign(lx) || 1;
          ny = 0;
          nz = 0;
          pen = dx + r;
        } else if (dy < dz) {
          nx = 0;
          ny = Math.sign(ly) || 1;
          nz = 0;
          pen = dy + r;
        } else {
          nx = 0;
          ny = 0;
          nz = Math.sign(lz) || 1;
          pen = dz + r;
        }
      }
      const n = v3(m[0] * nx + m[1] * ny + m[2] * nz, m[3] * nx + m[4] * ny + m[5] * nz, m[6] * nx + m[7] * ny + m[8] * nz);
      return { n, d: pen, pt: sub(p, mul(n, r)) };
    }
    if (prim.type === 'capsule') {
      const ab = sub(prim.b, prim.a),
        t = clamp(dot(sub(p, prim.a), ab) / (dot(ab, ab) || 1), 0, 1);
      const q = add(prim.a, mul(ab, t)),
        dv = sub(p, q),
        dist = len(dv),
        rr = r + prim.r;
      if (dist >= rr) return null;
      const n = dist > 1e-9 ? mul(dv, 1 / dist) : v3(0, 1, 0);
      return { n, d: rr - dist, pt: add(q, mul(n, prim.r)) };
    }
    if (prim.type === 'sphere') {
      const dv = sub(p, prim.c),
        dist = len(dv),
        rr = r + prim.r;
      if (dist >= rr) return null;
      const n = dist > 1e-9 ? mul(dv, 1 / dist) : v3(0, 1, 0);
      return { n, d: rr - dist, pt: add(prim.c, mul(n, prim.r)) };
    }
    return null;
  }

  function primDist(P, p) {
    if (P.type === 'sphere') return len(sub(p, P.c)) - P.r;
    if (P.type === 'capsule') {
      const ab = sub(P.b, P.a),
        L = dot(ab, ab);
      let t = L ? dot(sub(p, P.a), ab) / L : 0;
      t = Math.max(0, Math.min(1, t));
      return len(sub(p, add(P.a, mul(ab, t)))) - P.r;
    }
    const m = P.m,
      d = sub(p, P.c),
      q = [
        Math.abs(m[0] * d.x + m[3] * d.y + m[6] * d.z) - P.h.x,
        Math.abs(m[1] * d.x + m[4] * d.y + m[7] * d.z) - P.h.y,
        Math.abs(m[2] * d.x + m[5] * d.y + m[8] * d.z) - P.h.z
      ];
    return Math.hypot(Math.max(q[0], 0), Math.max(q[1], 0), Math.max(q[2], 0)) + Math.min(Math.max(q[0], q[1], q[2]), 0);
  }
  const FEEL_KEYS = {
    weightFeel: [0.5, 1.5],
    dragFeel: [0.5, 2],
    washFeel: [0, 2],
    motorFeel: [0.5, 2],
    sagFeel: [0, 2],
    groundFeel: [0, 2]
  }; // see Drone.setParams
  // ================================================================= DRONE PHYSICS
  const NEAR_M = 1.0,
    NEAR_M2 = 2 * NEAR_M; // collision broad phase: list everything within 2 m, trust the list for 1 m of travel
  // Thrust with the rotor's own inflow (tune.inflow; owner, 2026-11-27, after reading WebFPV's plant: ideas only, written from the
  // textbook). Blade element says thrust falls as the air arriving at the blade speeds up: T/T0 = 1 - (x + y - 1) / k, where x is the
  // axial speed and y the induced velocity, both over vi0 (the induced velocity at rest), and k is fixed by the prop's pitch speed
  // (thrust reaches zero at x = 1 + k: the old line's jmax). Momentum theory says what induced velocity that thrust needs:
  // T/T0 = y sqrt(xp^2 + (x + y)^2), xp the edgewise speed over vi0. Both together: climbing costs less thrust than the straight line
  // (the rotor needs less induced velocity), and edgewise flow gives translational lift. Hover (x = xp = 0) is y = 1, T = T0 exactly.
  // Edgewise speed is taken at 0.8 (the induced velocity is not even over a real disc in forward flight: the induced power factor).
  // Descending (x < 0) keeps the old line's gain (the ring state is handled after) times the edgewise gain at x = 0.
  const INFLOW_EDGE = 0.8;
  function inflowRatio(vAx, vIn, vPitch, vi0, ctFold) {
    if (!(vi0 > 0.05) || !(vPitch > 0)) return ctFold;
    const k = Math.max(0.2, vPitch / vi0 - 1),
      xp = (INFLOW_EDGE * vIn) / vi0,
      x = Math.max(0, vAx / vi0);
    // the axial root (xp = 0) in closed form, then three Newton steps down to the edgewise root (g rises and is convex in y)
    const b = x + 1 / k,
      c = (x - 1) / k - 1;
    let y = Math.max(0, (-b + Math.sqrt(Math.max(0, b * b - 4 * c))) / 2);
    if (xp > 1e-4)
      for (let it = 0; it < 3; it++) {
        const s = x + y,
          r = Math.sqrt(xp * xp + s * s),
          g = y * r - (1 - (s - 1) / k),
          dg = r + (y * s) / r + 1 / k;
        if (!(dg > 0)) break;
        y = Math.max(0, y - g / dg);
      }
    const ratio = Math.max(0, 1 - (x + y - 1) / k);
    return vAx >= 0 ? ratio : ctFold * ratio;
  }
  class Drone {
    constructor(params, tune, world) {
      this.world = world;
      this.rng = makeRng(1234);
      this.setParams(params, tune);
      this.reset(world.spawn);
    }
    setParams(params, tune) {
      // Physics feel (Garage → Advanced, FEEL_KEYS; every one 1 by default, and at 1 the physics is exactly as it was). They
      // scale what the physics sees, never the parts list or the Garage figures:
      //   weightFeel  mass and rotational inertia (lighter: quicker, floatier; heavier: more momentum, drops harder)
      //   dragFeel    air drag on the body and the props' sideways drag (more: slows down sooner, less coasting)
      //   washFeel    prop wash: the shake and thrust loss when descending into your own air (0 = none)
      //   motorFeel   how fast the motors spin up and down (more = quicker; less = laggier, like heavier props or a
      //               softer ESC)
      //   sagFeel     battery voltage sag under load (0 = a perfect battery)
      //   groundFeel  ground effect: the cushion close above the floor (0 = none)
      const f = k => (Number.isFinite(+tune[k]) ? clamp(+tune[k], FEEL_KEYS[k][0], FEEL_KEYS[k][1]) : 1),
        F = {};
      for (const k in FEEL_KEYS) F[k] = f(k);
      // tune.propCt / tune.propCq (absent = 1, the physics as it was): the props' thrust and torque coefficients. The game sets
      // them so a whoop hovers at the rpm a real one does (Blackbox, 2026-11-19: the sim's props were too efficient), keeping its
      // top-end thrust (PROP_FIT in game.js)
      const pct = Number.isFinite(+tune.propCt) ? clamp(+tune.propCt, 0.5, 3) : 1,
        pcq = Number.isFinite(+tune.propCq) ? clamp(+tune.propCq, 0.5, 4) : 1;
      // tune.inertiaFeel (absent = 1, the physics as it was): roll and pitch inertia only (sim x = pitch, z = roll), fitted from real
      // Blackbox logs (tools/inertiafit.js; owner, 2026-11-27)
      const pin = Number.isFinite(+tune.inertiaFeel) ? clamp(+tune.inertiaFeel, 0.2, 3) : 1;
      // tune.propFM (absent: cq as above): the props' torque from their thrust by a figure of merit (ideal power over shaft power at
      // rest: FM = ct^1.5 / (2 pi sqrt(pi / 2) cq) for a disc of the prop's diameter). The game's fitted whoop props sit at 0.35
      // (the 3D props 0.25-0.27); one number for every prop instead of a cq each, 3D props at 0.73 of it (owner, 2026-11-27, after reading WebFPV)
      const pfm = Number.isFinite(+tune.propFM) ? clamp(+tune.propFM, 0.15, 0.8) * (params.revEff > 0.8 ? 0.73 : 1) : 0,
        cqFM = pfm ? Math.pow(params.ct * pct, 1.5) / (2 * Math.PI * Math.sqrt(Math.PI / 2) * pfm) : 0; // 3D props lose about a quarter (symmetrical blades)
      this.feel = F;
      const all1 = Object.values(F).every(v => v === 1) && pct === 1 && pcq === 1 && pin === 1 && !pfm;
      this.p = all1
        ? params
        : {
            ...params,
            ct: params.ct * pct,
            cq: pfm ? cqFM : params.cq * pcq,
            mass: params.mass * F.weightFeel,
            I: v3(params.I.x * F.weightFeel * pin, params.I.y * F.weightFeel, params.I.z * F.weightFeel * pin),
            cdA: v3(params.cdA.x * F.dragFeel, params.cdA.y * F.dragFeel, params.cdA.z * F.dragFeel),
            rotorDrag: params.rotorDrag * F.dragFeel,
            rotorJ: params.rotorJ / F.motorFeel,
            bat: { ...params.bat, r: params.bat.r * F.sagFeel }
          };
      this.tune = tune;
      if (!this.fc) this.fc = new FlightController(params, tune);
      else this.fc.setup(params, tune);
    }
    reset(sp, keepBattery = false) {
      this.pos = v3(sp.pos.x, sp.pos.y + 0.02, sp.pos.z);
      this.vel = v3();
      this.q = qaxis(v3(0, 1, 0), sp.yaw || 0);
      this.w = v3(); // body rates rad/s
      this.motorW = [0, 0, 0, 0];
      this.motorI = [0, 0, 0, 0];
      this.thrust = [0, 0, 0, 0];
      if (!keepBattery) {
        this.soc = 1;
        this.mAh = 0;
      }
      this.vbat = ocv(this.soc, this.p.bat.hv, this.p.bat.cells);
      this.ibat = 0;
      this.armed = false;
      this.crashed = false;
      this.brownout = false;
      this.lowV = 0;
      this.contacts = [];
      this.contactThisStep = false;
      this.noise = [0, 0, 0, 0];
      this.washLevel = 0;
      this.wake = [];
      this.wakeTimer = 0;
      this.time = this.time || 0;
      this.fc.reset();
      this.restOnGround = 0;
      this.lastImpact = 0;
      this.lowSpeedContact = 0;
    }
    up() {
      return qrot(this.q, v3(0, 1, 0));
    }
    fwd() {
      return qrot(this.q, v3(0, 0, -1));
    }
    right() {
      return qrot(this.q, v3(1, 0, 0));
    }
    pilotRates() {
      return [-this.w.z * R2D, this.w.x * R2D, -this.w.y * R2D];
    } // roll right, pitch back, yaw right

    step(rc, dt) {
      const p = this.p;
      this.time += dt;
      this.contactThisStep = false;
      // ---- flight controller
      // attitude for Angle mode, in the pilot's axes: roll right +, pitch back (nose up) +
      const att =
        (this.fc.modeOverride || this.fc.tune.flightMode) === 'angle'
          ? (() => {
              const r = this.right(),
                u = this.up(),
                f = this.fwd();
              return [Math.atan2(-r.y, u.y) * R2D, Math.asin(clamp(f.y, -1, 1)) * R2D];
            })()
          : null;
      const out = this.fc.update(rc, this.pilotRates(), dt, this.armed && !this.crashed, att);
      this.duty = out; // the motor commands this step (Feel Lab compares them with the motor speed)
      // Loop delay (tune.loopDelayMs: 0 = none, the physics default): a real quad answers a little late (gyro filtering, the
      // DShot frame, the ESC), the sim's FC at once. The motors get the commands of that long ago (Feel Lab fits it).
      const LD = +this.tune.loopDelayMs || 0;
      let outD = out;
      if (LD > 0) {
        const n = Math.max(1, Math.round(LD / 1000 / dt)),
          Q = this.cmdQ || (this.cmdQ = []);
        Q.push(Array.from(out));
        while (Q.length > n + 1) Q.shift();
        outD = Q[0];
      }
      // ---- motors + battery
      const up = this.up();
      // Battery life off (the game's default; owner, 2026-11-26: "ensure battery sim is removed"): a full pack that never sags or browns
      // out. On: the pack sags under the current, smoothed over ~5 ms (the board's caps): fed back raw every 1 ms step, the sag and the
      // motors' current chased each other at full throttle and dragged the bus to its 2.5 V floor (pilots got brownouts on a full pack).
      // The sag follows the motor model's own current: `tune.drain` (x2.4 in the game) is fitted to the mAh a real pack loses, and
      // multiplying the sag by it too took 40 A off a full 1S pack at full throttle.
      const batOn = this.tune.batteryLife !== false;
      const Rint = p.bat.r * (1 + 0.9 * Math.pow(1 - this.soc, 3));
      const Vocv = ocv(batOn ? this.soc : 1, p.bat.hv, p.bat.cells);
      const Vbus = batOn ? Math.max(2.5 * p.bat.cells, Vocv - (this.ibatS ?? this.ibat) * Rint) : Vocv;
      let Itot = 0.35,
        Isag = 0.35; // electronics/VTX; Isag: the motor model's own current, what the pack sags under
      const drain = +this.tune.drain || 1;
      const Fb = v3(),
        Tb = v3();
      let rotorAccelYaw = 0;
      // air relative velocity incl. wake
      const air = this.sampleWake();
      this.washLevel += (air.turb - this.washLevel) * 0.05;
      const vRelW = sub(this.vel, air.v);
      const vRelB = qinv(this.q, vRelW);
      let sumW = 0;
      // ground effect: height under thrust axis (approx world-down to ground or top surfaces)
      const hGround = this.heightAbove();
      // Air near surfaces (owner, 2026-11-28; absent = none, the physics and its hash unchanged; the game fills both in):
      //   tune.wallPull  a ducted rotor beside a wall is drawn toward it and lifts a little more: per rotor a force of
      //                  0.21 x 0.34^(d/R) of its thrust toward the wall and thrust x (1 + 0.06 x 0.54^(d/R)), d from the rotor's centre
      //                  (the fits of Ding, Bai, Dong and Chirarattananon, npj Robotics 2023, measured on a small ducted quadrotor)
      //   tune.ceilPull  under a ceiling a rotor lifts more, thrust x (1/2 + 1/2 sqrt(1 + 1 / (8 z^2))), z = gap / R (Hsiao and
      //                  Chirarattananon's model, which Carter et al. found to hold on a micro quadrotor down to z ~ 0.5)
      // Flat faces of boxes only (walls, slabs, decks); poles and round things have none.
      const WPl = +this.tune.wallPull || 0,
        CPl = +this.tune.ceilPull || 0;
      let nearW = null,
        nearC = null,
        offW = null;
      if ((WPl || CPl) && this._hb && this._hb.list.length) {
        const P = this.pos,
          RNG = p.arm + 2.5 * p.D;
        let dW = RNG,
          dC = RNG;
        for (const pr of this._hb.list) {
          const a = pr.aabb;
          if (
            P.x + RNG < a.min.x ||
            P.x - RNG > a.max.x ||
            P.z + RNG < a.min.z ||
            P.z - RNG > a.max.z ||
            P.y + RNG < a.min.y ||
            P.y - RNG > a.max.y
          )
            continue;
          const M = pr.m,
            h = pr.h,
            dx = P.x - pr.c.x,
            dy = P.y - pr.c.y,
            dz = P.z - pr.c.z;
          const lx = M[0] * dx + M[3] * dy + M[6] * dz,
            ly = M[1] * dx + M[4] * dy + M[7] * dz,
            lz = M[2] * dx + M[5] * dy + M[8] * dz;
          const ex = lx - clamp(lx, -h.x, h.x),
            ey = ly - clamp(ly, -h.y, h.y),
            ez = lz - clamp(lz, -h.z, h.z),
            d = Math.hypot(ex, ey, ez);
          if (d < 1e-4 || d >= RNG) continue;
          const n = v3(
            -(M[0] * ex + M[1] * ey + M[2] * ez) / d,
            -(M[3] * ex + M[4] * ey + M[5] * ez) / d,
            -(M[6] * ex + M[7] * ey + M[8] * ez) / d
          ); // from the quad to the surface
          if (WPl && Math.abs(n.y) < 0.5 && d < dW) {
            dW = d;
            nearW = { n, d };
          }
          if (CPl && n.y > 0.7 && d < dC) {
            dC = d;
            nearC = { n, d };
          }
        }
        if (nearW || nearC) {
          offW = p.motors.map(m => qrot(this.q, m.pos));
          if (nearW) {
            nearW.nB = qinv(this.q, nearW.n);
            nearW.k = WPl * (1 - Math.abs(dot(up, nearW.n)));
          }
        }
      }
      for (let i = 0; i < 4; i++) {
        const m = p.motors[i];
        const duty = outD[i] || 0; // signed in 3D mode: a negative duty drives the motor backward
        let w = this.motorW[i];
        const Vm = duty * Vbus;
        let I = (Vm - w / p.kvRad) / p.rm;
        I = clamp(I, this.fc.reversible ? -p.imax : -p.imax / 3, p.imax);
        const n = Math.abs(w) / (2 * Math.PI),
          sW = w < 0 ? -1 : 1; // n is the speed; sW the way it turns (−1 only in 3D mode)
        const Q = sW * p.cq * RHO * n * n * Math.pow(p.D, 5) + p.i0 * p.kt * Math.sign(w);
        const tau = p.kt * I;
        const dw = (tau - Q) / p.rotorJ;
        w = this.fc.reversible ? w + dw * dt : Math.max(0, w + dw * dt);
        this.motorW[i] = w;
        this.motorI[i] = I;
        Itot += Math.max(0, I * duty) * drain;
        Isag += Math.max(0, I * duty); // tune.drain: what the motor model leaves out (ESC, iron, the props' real torque); absent = 1
        rotorAccelYaw += -m.spin * p.rotorJ * dw; // reaction of spinning-up rotor on frame (about body Y)
        // prop velocity (body) at motor location
        const vp = add(vRelB, cross(this.w, m.pos));
        const vAx = vp.y * sW; // + means moving along thrust direction (climbing; reversed thrust points the other way)
        const nn = Math.max(n, 1);
        const J = vAx / (nn * p.D);
        let ctF = J >= 0 ? clamp(1 - J / p.jmax, 0, 1) : clamp(1 - 0.35 * J, 1, 1.25);
        // translational lift (edgewise flow) small gain
        const vIn = Math.hypot(vp.x, vp.z);
        let T;
        if (this.tune.inflow)
          T =
            p.ct *
            RHO *
            n *
            n *
            Math.pow(p.D, 4) *
            inflowRatio(vAx, vIn, nn * p.D * p.jmax, Math.sqrt((p.ct * RHO * n * n * Math.pow(p.D, 4)) / (2 * RHO * p.A)), ctF);
        // tune.inflow: momentum theory, translational lift inside it
        else {
          T = p.ct * RHO * n * n * Math.pow(p.D, 4) * ctF;
          const vi = Math.sqrt(Math.max(T, 1e-6) / (2 * RHO * p.A));
          T *= 1 + 0.08 * Math.min(1, vIn / (vi + 0.5));
        }
        const vi = Math.sqrt(Math.max(T, 1e-6) / (2 * RHO * p.A));
        // vortex ring state / propwash when descending into own wash
        const desc = -vAx;
        let vrs = 0;
        if (desc > 0.15 * vi) {
          const x = desc / (vi + 1e-3);
          vrs = Math.exp(-Math.pow((x - 0.75) / 0.45, 2)) * clamp(1 - vIn / (1.6 * vi + 0.5), 0, 1);
        }
        const turb = clamp(vrs + air.turb, 0, 1.6);
        // filtered noise per motor (~25Hz band)
        this.noise[i] += (this.rng() * 1.7 - this.noise[i]) * (1 - Math.exp(-2 * Math.PI * 25 * dt));
        {
          const wf = this.feel ? this.feel.washFeel : 1;
          T *= (1 - 0.22 * vrs * wf) * (1 + 0.38 * turb * wf * this.noise[i]);
        }
        // ground effect (Cheeseman-Bennett), only when roughly upright over a surface
        if (sW > 0 && hGround < 3 * p.D && up.y > 0.5) {
          const r = p.D / 2,
            h = Math.max(hGround, r * 0.6),
            ge = clamp(1 / (1 - Math.pow(r / (4 * h), 2)), 1, 1.25);
          T *= 1 + (ge - 1) * (this.feel ? this.feel.groundFeel : 1);
        }
        let side = 0;
        if (offW && sW > 0) {
          const R = p.D / 2;
          if (nearC && up.y > 0.5) {
            const z = Math.max(0.3, (nearC.d - dot(offW[i], nearC.n)) / R);
            if (z < 3) T *= 1 + Math.min(0.5, 0.5 * Math.sqrt(1 + 1 / (8 * z * z)) - 0.5) * CPl;
          }
          if (nearW && nearW.k > 0) {
            const db = Math.max(0, nearW.d - dot(offW[i], nearW.n)) / R;
            if (db < 5) {
              T *= 1 + 0.06 * Math.pow(0.54, db) * nearW.k;
              side = 0.21 * Math.pow(0.34, db) * nearW.k * Math.max(0, T);
            }
          }
        }
        T = Math.max(0, T);
        if (sW < 0) T *= -p.revEff; // spun backward the prop pushes the other way, and (unless it is a 3D prop) not as hard
        this.thrust[i] = T;
        sumW += Math.abs(w);
        Fb.y += T;
        const tq = cross(m.pos, v3(0, T, 0));
        Tb.x += tq.x;
        Tb.y += tq.y;
        Tb.z += tq.z;
        if (side) {
          const f = mul(nearW.nB, side),
            t2 = cross(m.pos, f);
          Fb.x += f.x;
          Fb.y += f.y;
          Fb.z += f.z;
          Tb.x += t2.x;
          Tb.y += t2.y;
          Tb.z += t2.z;
        }
        Tb.y += -m.spin * sW * (p.cq * RHO * n * n * Math.pow(p.D, 5));
      }
      Tb.y += rotorAccelYaw;
      this.ibat = Itot;
      this.vbat = Vbus;
      this.ibatS = (this.ibatS ?? Isag) + (Isag - (this.ibatS ?? Isag)) * (1 - Math.exp(-dt / 0.005));
      if (batOn) this.soc = Math.max(0, this.soc - (Itot * dt) / (p.bat.cap * 3.6)); // Garage → Battery life off: the pack never runs down
      // brownout: a whoop's AIO resets when the loaded voltage falls below ~2.9 V a cell for a moment; the quad drops
      if (batOn && this.armed && Vbus < BROWNOUT * p.bat.cells) {
        this.lowV = (this.lowV || 0) + dt;
        if (this.lowV > 0.25) {
          this.armed = false;
          this.brownout = true;
        }
      } else this.lowV = 0;
      this.mAh += (Itot * dt) / 3.6;
      // ---- aerodynamic drag (body frame, quadratic) + rotor H-force (linear)
      const vb = vRelB;
      Fb.x += -0.5 * RHO * p.cdA.x * Math.abs(vb.x) * vb.x - p.rotorDrag * sumW * vb.x;
      Fb.y += -0.5 * RHO * p.cdA.y * Math.abs(vb.y) * vb.y;
      Fb.z += -0.5 * RHO * p.cdA.z * Math.abs(vb.z) * vb.z - p.rotorDrag * sumW * vb.z;
      // tune.deadSpin (absent = 1: the physics as it was; the game fills in 0.1): how much of the rotational air drag a disarmed quad
      // in the air still feels. The drag was set with the motors running (the PID flies through it); with them off it stopped a
      // 680 deg/s flip in a quarter turn, where a real whoop tumbles on (owner, 2026-11-21: disarm tricks)
      const aD = p.angDrag * (!this.armed && !this.crashed && this.tune.deadSpin != null ? +this.tune.deadSpin : 1);
      Tb.x += -aD * this.w.x * Math.abs(this.w.x) * 1000;
      Tb.y += -aD * this.w.y * Math.abs(this.w.y) * 600;
      Tb.z += -aD * this.w.z * Math.abs(this.w.z) * 1000;
      // ---- integrate
      const Fw = qrot(this.q, Fb);
      Fw.y -= p.mass * G;
      // race fields (RaceGOW: fan drafts push, battery-saver zones add thrust); maps without fields are untouched
      const WF = this.world.fields;
      if (WF && WF.length)
        for (const f of WF) {
          const d = sub(this.pos, f.o),
            m = f.m;
          const lx = d.x * m[0] + d.y * m[3] + d.z * m[6],
            ly = d.x * m[1] + d.y * m[4] + d.z * m[7],
            lz = d.x * m[2] + d.y * m[5] + d.z * m[8];
          if (Math.abs(lx) > f.h.x || Math.abs(ly) > f.h.y || Math.abs(lz) > f.h.z) continue;
          if (f.kind === 'push') {
            const k = f.accel * p.mass;
            Fw.x += f.dir.x * k;
            Fw.y += f.dir.y * k;
            Fw.z += f.dir.z * k;
          } else if (f.kind === 'swirl') {
            const r = Math.hypot(d.x, d.z) || 1e-3,
              k = f.accel * p.mass * Math.max(0, 1 - r / f.h.x);
            Fw.x += (-d.z / r) * k;
            Fw.z += (d.x / r) * k;
            Fw.y += 0.3 * k;
          } // a dust devil (the Murderdome): it shoves you round and up
          else if (f.kind === 'boost') {
            const B = qrot(this.q, Fb),
              g = f.gain - 1;
            Fw.x += B.x * g;
            Fw.y += B.y * g;
            Fw.z += B.z * g;
          }
        }
      this.vel = add(this.vel, mul(Fw, dt / p.mass));
      const I = p.I,
        w = this.w;
      // Shake (tune.shake: 0 = none, the physics default; the game gives players 1, fitted from the owner's Blackbox logs with
      // tools/feelfit.js): air that is never still pushes a light quad about. A random angular kick per axis, smoothed over ~60
      // ms (the 2-20 Hz wobble real hover logs show), growing with thrust, with prop wash and with speed; the FC fights it like
      // a real one. Its own random stream (seeded), so turning it off leaves every other number exactly as it was.
      const SH = +this.tune.shake || 0;
      if (SH > 0 && this.armed && !this.crashed) {
        const T = this.turb || (this.turb = { a: [0, 0, 0], b: [0, 0, 0], rng: makeRng(4711) }),
          tau = Math.max(0.03, +this.tune.shakeTau || 0.06),
          k = Math.sqrt((2 * dt) / tau);
        // how much is going on: rotation and speed (owner: "a hint of wobble on movements"; a still hover stays nearly calm)
        const Tt = this.thrust.reduce((a, b) => a + Math.abs(b), 0),
          load = Math.min(2.5, Tt / (p.mass * G)),
          sp = len(this.vel),
          rot = len(this.w) * R2D;
        const busy = this.tune.shakeMove != null ? Math.min(1.5, rot / 500 + sp / 12) * this.tune.shakeMove + (1 - this.tune.shakeMove) : 1;
        const amp = SH * SHAKE_A * (0.25 + load) * (1 + 1.5 * this.washLevel) * (1 + sp / 10) * busy;
        for (let i = 0; i < 3; i++) {
          let n = 0;
          for (let j = 0; j < 3; j++) n += T.rng();
          T.a[i] += (-T.a[i] * dt) / tau + k * n * 0.577;
          T.b[i] += (T.a[i] - T.b[i]) * Math.min(1, dt / (tau * 0.5));
        } // twice smoothed: no sharp edges
        Tb.x += I.x * amp * T.b[0];
        Tb.y += I.y * amp * T.b[1] * 0.15;
        Tb.z += I.z * amp * T.b[2];
      } // little on yaw: the sim's yaw authority is weak and real yaw tracks as well as the sim's (Feel Lab)
      const Iw = v3(I.x * w.x, I.y * w.y, I.z * w.z),
        gyro = cross(w, Iw);
      this.w = v3(w.x + ((Tb.x - gyro.x) / I.x) * dt, w.y + ((Tb.y - gyro.y) / I.y) * dt, w.z + ((Tb.z - gyro.z) / I.z) * dt);
      this.pos = add(this.pos, mul(this.vel, dt));
      const dq = qmul(this.q, { w: 0, x: this.w.x, y: this.w.y, z: this.w.z });
      this.q = qnorm({
        w: this.q.w + 0.5 * dq.w * dt,
        x: this.q.x + 0.5 * dq.x * dt,
        y: this.q.y + 0.5 * dq.y * dt,
        z: this.q.z + 0.5 * dq.z * dt
      });
      // ---- wake shedding
      this.wakeTimer += dt;
      if (this.wakeTimer > 0.012 && this.armed) {
        this.wakeTimer = 0;
        const Tt = this.thrust.reduce((a, b) => a + b, 0);
        const vi = Math.sqrt(Math.max(Tt, 1e-6) / (2 * RHO * p.A * 4));
        const strength = clamp(Tt / (p.mass * G * 2.2), 0, 1.2);
        if (strength > 0.05) this.wake.push({ p: v3(this.pos.x, this.pos.y, this.pos.z), v: mul(up, -vi * 0.9), s: strength, age: 0 });
        if (this.wake.length > 160) this.wake.shift();
      }
      for (const k of this.wake) {
        k.age += dt;
        k.p = add(k.p, mul(k.v, dt));
        k.v = mul(k.v, 1 - 1.2 * dt);
      }
      while (this.wake.length && this.wake[0].age > 1.4) this.wake.shift();
      // ---- collisions
      this.collide(dt);
    }

    sampleWake() {
      let turb = 0,
        vx = 0,
        vy = 0,
        vz = 0,
        wsum = 0;
      const R = 0.16 + this.p.D * 2;
      for (const k of this.wake) {
        if (k.age < 0.12) continue;
        const dx = k.p.x - this.pos.x,
          dy = k.p.y - this.pos.y,
          dz = k.p.z - this.pos.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > R * R) continue;
        const f = (1 - Math.sqrt(d2) / R) * k.s * (1 - k.age / 1.4);
        turb += f;
        vx += k.v.x * f;
        vy += k.v.y * f;
        vz += k.v.z * f;
        wsum += f;
      }
      const sc = wsum > 0 ? Math.min(1, wsum) / wsum : 0;
      const WV = this.windV;
      return { turb: clamp(turb * 0.6 + (this.windTurb || 0), 0, 1.2), v: v3(vx * sc * 0.6 + (WV ? WV.x : 0), vy * sc * 0.6 + (WV ? WV.y : 0), vz * sc * 0.6 + (WV ? WV.z : 0)) };
    }

    heightAbove() {
      // only boxes whose footprint is within NEAR_M2 of the quad (rebuilt after NEAR_M of travel): this runs every physics step,
      // and a map with solid foliage has thousands of shapes (Moose: 4000; the full loop tripled its physics time)
      let h = this.world.groundHoles && inGroundHole(this.world.groundHoles, this.pos.x, this.pos.z) ? 60 : this.pos.y - (this.world.terrain ? this.world.terrain.h(this.pos.x, this.pos.z) : 0);
      const WP = this.world.prims,
        H = this._hb;
      if (!H || H.w !== WP || H.n !== WP.length || Math.max(Math.abs(this.pos.x - H.x), Math.abs(this.pos.z - H.z)) > NEAR_M) {
        const list = [];
        for (const pr of WP) {
          if (pr.type !== 'box') continue;
          const a = pr.aabb;
          if (
            this.pos.x + NEAR_M2 < a.min.x ||
            this.pos.x - NEAR_M2 > a.max.x ||
            this.pos.z + NEAR_M2 < a.min.z ||
            this.pos.z - NEAR_M2 > a.max.z
          )
            continue;
          list.push(pr);
        }
        this._hb = { w: WP, n: WP.length, x: this.pos.x, z: this.pos.z, list };
      }
      for (const pr of this._hb.list) {
        const a = pr.aabb;
        if (this.pos.x < a.min.x || this.pos.x > a.max.x || this.pos.z < a.min.z || this.pos.z > a.max.z) continue;
        if (a.max.y <= this.pos.y + 0.01) h = Math.min(h, this.pos.y - a.max.y);
      }
      return h;
    }

    collide(dt) {
      const GH = this.world.groundHoles; // Slackvegan's subway: no ground plane over these (the map has its own floors there); absent elsewhere
      const p = this.p;
      let hit = false;
      let maxImpact = 0;
      let hitOwner = -1,
        hitNormal = null,
        hitSurf = null;
      for (let iter = 0; iter < 2; iter++) {
        for (const c of p.colliders) {
          const cw = add(this.pos, qrot(this.q, c.c));
          const contacts = [];
          const TR = this.world.terrain,
            gy = TR ? TR.h(cw.x, cw.z) : 0;
          if (cw.y - gy < c.r && !(GH && inGroundHole(GH, cw.x, cw.z))) {
            const gn = TR ? TR.n(cw.x, cw.z) : v3(0, 1, 0),
              dd = (c.r - (cw.y - gy)) * gn.y;
            contacts.push({ n: gn, d: dd, pt: v3(cw.x, gy, cw.z), owner: -1, ground: true, surf: this.world.groundSurf });
          }
          // Broad phase: the world has a few hundred shapes and this runs 1000 times a second, but the quad is only ever
          // near a handful. Keep the list of shapes within NEAR_M of where it was last built (same order as the world's
          // list, so results are identical) and rebuild it once the quad has moved far enough that one could be missed.
          const NC = this._nearC,
            WP = this.world.prims;
          if (
            !NC ||
            this._nearW !== WP ||
            this._nearN !== WP.length ||
            Math.max(Math.abs(cw.x - NC.x), Math.abs(cw.y - NC.y), Math.abs(cw.z - NC.z)) + c.r > NEAR_M
          ) {
            const near = [];
            for (const pr of WP) {
              const a = pr.aabb;
              if (
                !(
                  cw.x + NEAR_M2 < a.min.x ||
                  cw.x - NEAR_M2 > a.max.x ||
                  cw.y + NEAR_M2 < a.min.y ||
                  cw.y - NEAR_M2 > a.max.y ||
                  cw.z + NEAR_M2 < a.min.z ||
                  cw.z - NEAR_M2 > a.max.z
                )
              )
                near.push(pr);
            }
            this._near = near;
            this._nearC = { x: cw.x, y: cw.y, z: cw.z };
            this._nearW = WP;
            this._nearN = WP.length;
          }
          for (const pr of this._near) {
            const a = pr.aabb;
            if (
              cw.x + c.r < a.min.x ||
              cw.x - c.r > a.max.x ||
              cw.y + c.r < a.min.y ||
              cw.y - c.r > a.max.y ||
              cw.z + c.r < a.min.z ||
              cw.z - c.r > a.max.z
            )
              continue;
            const r = sphereVs(pr, cw, c.r);
            if (r) {
              r.owner = pr.owner;
              r.surf = pr.surf;
              contacts.push(r);
            }
          }
          for (const ct of contacts) {
            hit = true;
            this.pos = add(this.pos, mul(ct.n, ct.d * 0.9));
            const r = sub(ct.pt, this.pos);
            const wW = qrot(this.q, this.w);
            // surf.belt: the surface itself moves (More Warehouse's conveyor): contact and friction are worked out against the belt,
            // so whatever rests on it is carried along. Absent everywhere else: the physics is unchanged
            const bv = ct.surf && ct.surf.belt,
              vc = bv ? sub(add(this.vel, cross(wW, r)), bv) : add(this.vel, cross(wW, r));
            const vn = dot(vc, ct.n);
            if (vn < 0) {
              if (-vn > maxImpact) {
                maxImpact = -vn;
                hitOwner = ct.owner;
                hitNormal = ct.n;
                hitSurf = ct.surf;
              } // ct.surf: RaceGOW surfaces { e, f, crash }
              // effective mass along normal
              const rB = qinv(this.q, r),
                nB = qinv(this.q, ct.n);
              const rxn = cross(rB, nB);
              const Iinv = v3(rxn.x / p.I.x, rxn.y / p.I.y, rxn.z / p.I.z);
              const k = 1 / p.mass + dot(cross(Iinv, rB), nB);
              const sf = ct.surf,
                e = -vn > 0.4 ? (sf ? sf.e : p.restitution) : 0;
              const jn = (-(1 + e) * vn) / k;
              // friction
              const vt = sub(vc, mul(ct.n, vn)),
                vtl = len(vt);
              let J = mul(ct.n, jn);
              if (vtl > 1e-5) {
                const tdir = mul(vt, 1 / vtl);
                const rxt = cross(rB, qinv(this.q, tdir));
                const It = v3(rxt.x / p.I.x, rxt.y / p.I.y, rxt.z / p.I.z);
                const kt = 1 / p.mass + dot(cross(It, rB), qinv(this.q, tdir));
                // tune.wallGrip: the friction of a duct pressed on a wall or the side of anything (a contact facing sideways, not the
                // ground or a top); absent = p.friction, the physics as it was. The game sets 0.9 (TPU ducts grip: a whoop pushed
                // into a wall sticks at moderate throttle; at 0.45 it slid down at anything under full throttle: Metal Craft Fpv)
                const WG = this.tune.wallGrip,
                  mu = sf ? sf.f : WG == null || ct.ground || Math.abs(ct.n.y) > 0.7 ? p.friction : +WG;
                const jt = Math.min(vtl / kt, mu * jn);
                J = sub(J, mul(tdir, jt));
              }
              this.vel = add(this.vel, mul(J, 1 / p.mass));
              const JB = qinv(this.q, J),
                tq = cross(rB, JB);
              this.w = v3(this.w.x + tq.x / p.I.x, this.w.y + tq.y / p.I.y, this.w.z + tq.z / p.I.z);
            }
            this.contactNormal = ct.n;
            this.contactOwner = ct.owner;
            this.contactGround = !!ct.ground;
          }
        }
      }
      this.contactThisStep = hit;
      if (hit) {
        this.lastImpact = maxImpact;
        this.impactOwner = hitOwner;
        this.impactNormal = hitNormal;
        this.impactSurf = hitSurf;
        this.w = mul(this.w, 0.995);
      }
      // crash rules (≈ "contact + disarm" in TPW terms)
      if (this.armed && !this.crashed) {
        if (maxImpact > (hitSurf && hitSurf.crash ? hitSurf.crash : this.crashImpact || 7.5)) this.crash('impact');
        const up = this.up();
        const speed = len(this.vel);
        if (hit && up.y < -0.35 && speed < 0.6 && !this.fc.reversible && !this.tough) {
          this.restOnGround += dt;
          if (this.restOnGround > 0.45) this.crash('turtle');
        } // in 3D mode upside-down on the ground is just a place to take off from
        // "stuck": wedged on its side with no way out. With tune.wallGrip (the game) a quad pushing into a wall at half its
        // weight or more is not stuck but wall-sticking; absent, the rule is as it always was (physics hash unchanged)
        else if (
          hit &&
          !this.tough &&
          speed < 0.25 &&
          Math.abs(up.y) < 0.6 &&
          !(this.tune.wallGrip != null && this.thrust.reduce((a, b) => a + Math.abs(b), 0) > 0.5 * p.mass * G)
        ) {
          this.restOnGround += dt;
          if (this.restOnGround > 0.9) this.crash('stuck');
        } else this.restOnGround = Math.max(0, this.restOnGround - dt);
      }
      if (
        (this.pos.y < (this.world.terrain ? this.world.terrain.h(this.pos.x, this.pos.z) : 0) - 1 && !(this.world.groundHoles && inGroundHole(this.world.groundHoles, this.pos.x, this.pos.z))) ||
        this.pos.y < -40
      ) {
        this.pos.y = 0.05;
        this.vel = v3();
      }
    }
    crash(reason) {
      this.crashed = true;
      this.crashReason = reason;
      this.armed = false;
    }
  }

  // ================================================================= Betaflight diff import
  // Betaflight's filters and PID extras from a diff (CLI names, text values) or a Blackbox header (numbers, "min,max" pairs)
  const BF_LPF = ['PT1', 'BIQUAD', 'PT2', 'PT3'];
  function bfFilters(set, found = []) {
    const o = {},
      has = k => set[k] !== undefined && set[k] !== '',
      num = k => +String(set[k]).split(',')[0];
    const typ = k => {
      const v = String(set[k]).toUpperCase();
      return BF_LPF.includes(v) ? v : BF_LPF[+v] || 'PT1';
    };
    const pair = (k, kmin, kmax) =>
      has(k) && String(set[k]).includes(',')
        ? String(set[k]).split(',').map(Number)
        : [has(kmin) ? +set[kmin] : undefined, has(kmax) ? +set[kmax] : undefined];
    for (const [pre, key, dflt] of [
      ['gyro', 'gyroLpf', 180],
      ['dterm', 'dtermLpf', 90]
    ]) {
      const [lo, hi] = pair(pre + '_lpf1_dyn_hz', pre + '_lpf1_dyn_min_hz', pre + '_lpf1_dyn_max_hz'),
        st = has(pre + '_lpf1_static_hz') ? num(pre + '_lpf1_static_hz') : undefined;
      if (lo > 0) {
        o[key + 'Hz'] = lo;
        o[key + 'MaxHz'] = hi > lo ? hi : 0;
        found.push(pre + '_lpf1_dyn_hz');
      } // Betaflight: a dynamic lowpass wins over the static one
      else if (st !== undefined || lo === 0) {
        o[key + 'Hz'] = st || 0;
        o[key + 'MaxHz'] = 0;
        found.push(pre + '_lpf1_static_hz');
      }
      if (has(pre + '_lpf1_dyn_expo')) o[key + 'Expo'] = num(pre + '_lpf1_dyn_expo');
      if (has(pre + '_lpf1_type')) o[key + 'Type'] = typ(pre + '_lpf1_type');
      if (has(pre + '_lpf2_static_hz')) {
        o[key + '2Hz'] = num(pre + '_lpf2_static_hz');
        found.push(pre + '_lpf2_static_hz');
      }
      if (has(pre + '_lpf2_type')) o[key + '2Type'] = typ(pre + '_lpf2_type');
      void dflt;
    }
    if (has('tpa_rate')) {
      o.tpaRate = num('tpa_rate');
      found.push('tpa_rate');
    }
    if (has('tpa_breakpoint')) o.tpaBreakpoint = Math.max(0, Math.min(1, (num('tpa_breakpoint') - 1000) / 1000));
    if (has('tpa_mode')) o.tpaMode = /^(PD|0)$/i.test(set.tpa_mode) ? 'PD' : 'D';
    for (const [k, key] of [
      ['anti_gravity_gain', 'antiGravity'],
      ['thrust_linear', 'thrustLinear'],
      ['throttle_boost', 'throttleBoost'],
      ['motor_output_limit', 'motorOutputLimit']
    ])
      if (has(k)) {
        o[key] = num(k);
        found.push(k);
      }
    return o;
  }
  // Betaflight 4.5's stock filters and extras (what a fresh flight controller flies)
  const BF_STOCK = {
    gyroLpfHz: 250,
    gyroLpfMaxHz: 500,
    gyroLpfExpo: 5,
    gyroLpfType: 'PT1',
    gyroLpf2Hz: 500,
    gyroLpf2Type: 'PT1',
    dtermLpfHz: 75,
    dtermLpfMaxHz: 150,
    dtermLpfExpo: 5,
    dtermLpfType: 'PT1',
    dtermLpf2Hz: 150,
    dtermLpf2Type: 'PT1',
    tpaRate: 65,
    tpaBreakpoint: 0.35,
    tpaMode: 'D',
    antiGravity: 80,
    thrustLinear: 0,
    throttleBoost: 5,
    motorOutputLimit: 100
  };
  // the sim's own (what an untouched tune flies: the physics as it always was)
  const BF_SIM = {
    gyroLpfHz: 180,
    gyroLpfMaxHz: 0,
    gyroLpfExpo: 5,
    gyroLpfType: 'PT1',
    gyroLpf2Hz: 0,
    gyroLpf2Type: 'PT1',
    dtermLpfHz: 90,
    dtermLpfMaxHz: 0,
    dtermLpfExpo: 5,
    dtermLpfType: 'PT1',
    dtermLpf2Hz: 0,
    dtermLpf2Type: 'PT1',
    tpaRate: 0,
    tpaBreakpoint: 0.35,
    tpaMode: 'D',
    antiGravity: 0,
    thrustLinear: 0,
    throttleBoost: 0,
    motorOutputLimit: 100,
    simMaster: 1,
    simPI: 1,
    simD: 1,
    simFF: 1
  };
  function importDiff(text, tune) {
    const t = JSON.parse(JSON.stringify(tune));
    const set = {};
    const found = [];
    for (const line of text.split(/\r?\n/)) {
      const m = line.match(/^\s*set\s+(\w+)\s*=\s*(.+?)\s*$/i) || line.match(/^\s*H\s+(\w+):(.*)$/);
      if (m) set[m[1].toLowerCase()] = m[2].trim();
    }
    // Blackbox headers carry the PIDs as "rollPID:41,70,37" and the feedforward as "ff_weight:111,110,111"
    for (const ax of ['roll', 'pitch', 'yaw']) {
      const v = set[ax.toLowerCase() + 'pid'];
      if (v) {
        const [p, i, d] = v.split(',').map(Number);
        if (isFinite(p)) set['p_' + ax] = p;
        if (isFinite(i)) set['i_' + ax] = i;
        if (isFinite(d)) set['d_' + ax] = d;
      }
    }
    if (set.ff_weight && set.ff_weight.includes(','))
      ['roll', 'pitch', 'yaw'].forEach((ax, j) => {
        const v = +set.ff_weight.split(',')[j];
        if (isFinite(v)) set['f_' + ax] = v;
      });
    const num = k => (set[k] !== undefined ? +set[k] : undefined);
    for (const ax of ['roll', 'pitch', 'yaw']) {
      for (const [k, f] of [
        ['p', 'p'],
        ['i', 'i'],
        ['d', 'd'],
        ['f', 'f']
      ]) {
        const v = num(`${k}_${ax}`);
        if (v !== undefined) {
          t.pid[ax][f] = v;
          found.push(`${k}_${ax}`);
        }
      }
      const d4 = num(`d_max_${ax}`); // BF 4.3+ d_max / d_min — use d_max if present
      if (d4 !== undefined && d4 > 0) t.pid[ax].d = Math.max(t.pid[ax].d, d4);
    }
    if (set.rates_type) {
      t.ratesType =
        set.rates_type.toUpperCase() === 'ACTUAL' ? 'ACTUAL' : set.rates_type.toUpperCase() === 'BETAFLIGHT' ? 'BETAFLIGHT' : t.ratesType;
      found.push('rates_type');
    }
    for (const ax of ['roll', 'pitch', 'yaw']) {
      const rc = num(`${ax}_rc_rate`),
        sr = num(`${ax}_srate`),
        ex = num(`${ax}_expo`);
      const r = t.rates[ax];
      if (t.ratesType === 'ACTUAL') {
        if (rc !== undefined) r.center = rc * 10;
        if (sr !== undefined) r.max = sr * 10;
        if (ex !== undefined) r.expo = ex / 100;
      } else {
        if (rc !== undefined) r.rcRate = rc / 100;
        if (sr !== undefined) r.superRate = sr / 100;
        if (ex !== undefined) r.rcExpo = ex / 100;
      }
      if (rc !== undefined) found.push(`${ax}_rc_rate`);
    }
    if (num('dshot_idle_value') !== undefined) {
      t.idle = num('dshot_idle_value') / 10000;
      found.push('dshot_idle_value');
    }
    if (num('thr_mid') !== undefined) t.thrMid = num('thr_mid') / 100;
    if (num('thr_expo') !== undefined) t.thrExpo = num('thr_expo') / 100;
    if (set.iterm_relax) t.itermRelax = !/^(OFF|0)$/i.test(set.iterm_relax);
    Object.assign(t, bfFilters(set, found));
    return { tune: t, found };
  }

  // Promoted out of draft once 3+ pilots confirmed real reps and confirmations outnumber rejections (owner, 2026-11-29):
  // Trippy Spin (4 pilots), Ceiling Tap (3), Double Rolling Trippy Spin (3, 8 yes / 6 no). The count: docs/DESIGN-LOG.md 2026-11-29.
  // Promoted tricks stay in DETECTABLE by name below.
  function hoverInfo(p) {
    let lo = 0,
      hi = 1;
    const V = 3.75 * (p.bat.cells || 1); // mid-pack voltage
    for (let k = 0; k < 30; k++) {
      const mid = (lo + hi) / 2;
      const t = motorSteady(p, V * mid).thrust * 4;
      if (t > p.mass * G) hi = mid;
      else lo = mid;
    }
    const s = motorSteady(p, V * hi);
    const amps = 4 * s.current * hi + 0.35;
    return { duty: hi, amps, minutes: ((p.bat.cap * 0.8) / 1000 / amps) * 60 * 0.62 };
  }
  root.Sim = { PARTS, PRESETS, defaultTune, buildDrone, fitParts, batteryFits, electronicsFit, Drone, FlightController, applyRate, throttleCurve,
    ocv, hoverInfo, staticStats, inflowRatio, importDiff, bfFilters, FEEL_KEYS, BROWNOUT, setShakeA, primDist, makeBox, makeCapsule, makeSphere,
    sphereVs, v3, add, sub, mul, dot, cross, len, norm, clamp, qrot, qinv, qaxis, qmul, qnorm, qconj, D2R, R2D, G, RHO };
})(typeof window !== 'undefined' ? window : globalThis);
