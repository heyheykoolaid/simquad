// Sim Quad — assist: the sticks ask for a velocity (pitch / roll, in the quad's heading), a climb rate (throttle stick,
// middle = hold height) and a yaw rate. It leans the quad through angle mode and sets the throttle, with integrals that
// hold the speed against wind and a hanging load's drag. How the heavy lifters fly by default. Pure JS (Node tests use it).
(function (root) {
  'use strict';
  class Assist {
    // cfg: { vmax (m/s), vz (m/s climb), angleLimit (deg) }; params: the built drone (mass, stats.hoverThrottle)
    constructor(cfg, params) {
      this.cfg = cfg;
      this.p = params;
      this.reset();
    }
    reset() {
      this.iz = this.ix = this.iz2 = 0;
    }
    // c: { thr 0..1, pitch, roll, yaw -1..1, source, kbClimb, thrCentered }; loadMass: what hangs on the hook (kg)
    sticks(d, c, loadMass, dt) {
      const cfg = this.cfg,
        f = d.fwd(),
        fl = Math.hypot(f.x, f.z) || 1,
        fx = f.x / fl,
        fz = f.z / fl,
        rx = -fz,
        rz = fx;
      const lim = (cfg.angleLimit * Math.PI) / 180,
        amax = 9.81 * Math.tan(lim);
      // the velocity asked for, in the world; an integral (world frame) holds it against wind and the load's drag
      const wx = (c.pitch * fx + c.roll * rx) * cfg.vmax,
        wz = (c.pitch * fz + c.roll * rz) * cfg.vmax,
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
      let climb = c.source === 'keyboard' ? c.kbClimb || 0 : (c.thr - 0.5) * 2;
      if (Math.abs(climb) < 0.08) climb = 0;
      const vzDes = climb * cfg.vz;
      const m = this.p.mass + loadMass;
      const ez = vzDes - d.vel.y;
      if (d.armed && !d.contactGround) this.iz = Math.max(-0.3, Math.min(0.3, this.iz + ez * 0.05 * dt));
      const base = this.p.stats.hoverThrottle * Math.sqrt(m / this.p.mass) * (1 + 0.3 * (1 - d.soc));
      const thr = Math.max(0, Math.min(1, (base + 0.06 * ez + this.iz) / Math.max(0.6, d.up().y)));
      const cut = c.thr < 0.03 && c.source !== 'keyboard' && c.source !== 'touch' && !c.thrCentered;
      return { thr: cut ? 0 : thr, roll, pitch, yaw: c.yaw || 0, arm: true };
    }
  }
  root.Assist = { Assist };
})(typeof window !== 'undefined' ? window : globalThis);
