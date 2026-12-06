// Sim Quad — sling loads: a rope from a hook under the drone, an optional winch, and loads that can be picked up,
// carried swinging below, set down and released. Pure JS (runs in Node for tests); uses the core's vector helpers.
// The rope is a one-sided spring-damper (it pulls when taut, never pushes), stepped with the drone at 1 kHz.
(function (root) {
  'use strict';
  const S = root.Sim;
  const { v3, add, sub, mul, dot, len, qrot, qinv, cross, clamp } = S;
  const G = 9.81;

  // A load: a box that sits in the world until hooked. size = half extents (m), mass (kg)
  function makeLoad(o) {
    return {
      id: o.id || 'load',
      kind: o.kind || 'crate',
      pos: v3(o.pos.x, o.pos.y, o.pos.z),
      vel: v3(),
      yaw: o.yaw || 0,
      half: o.half || v3(0.4, 0.4, 0.4),
      mass: o.mass || 10,
      cdA: o.cdA ?? 0.8, // drag area, m²
      resting: true,
      landedAt: 0,
      hardestHit: 0, // m/s, the hardest touchdown since it was last picked up
      onPrim: null, // the prim it rests on (a roof), for jobs
      strap: o.strap || 0 // lifting straps: the hook point is this far above the top
    };
  }

  class Sling {
    // opts: hook (body offset of the hook point, m), len (rope length now), min/max length, winchSpeed (m/s), hookMass (kg)
    constructor(opts = {}) {
      this.hookB = opts.hook || v3(0, -0.12, 0);
      this.len = opts.len ?? 6;
      this.minLen = opts.minLen ?? 0.6;
      this.maxLen = opts.maxLen ?? 25;
      this.winchSpeed = opts.winchSpeed ?? 1.5;
      this.hookMass = opts.hookMass ?? 0.8;
      this.winch = opts.winch !== false;
      this.stiff = opts.stiff ?? 9; // rope natural frequency with the load hanging (Hz): stiff but stable at 1 kHz
      this.end = null; // where the hook (and load) is, world
      this.endVel = v3();
      this.load = null;
      this.tension = 0;
      this.latchReady = true; // the hook grabs a load it touches; after a release it waits until it has moved away
      this.releasedAt = -1e9;
    }
    attachPoint(d) {
      return add(d.pos, qrot(d.q, this.hookB));
    }
    reset(d) {
      const a = this.attachPoint(d);
      this.end = v3(a.x, a.y - this.len, a.z);
      this.endVel = v3();
      this.tension = 0;
    }
    mass() {
      return this.hookMass + (this.load ? this.load.mass : 0);
    }
    // ground height under a point: terrain and the tops of boxes
    groundAt(world, p, r) {
      let gy = world.terrain ? world.terrain.h(p.x, p.z) : 0,
        prim = null;
      const list = this._near(world, p);
      for (const pr of list) {
        const a = pr.aabb;
        if (p.x + r < a.min.x || p.x - r > a.max.x || p.z + r < a.min.z || p.z - r > a.max.z) continue;
        if (a.max.y <= p.y + 0.3 && a.max.y > gy) {
          gy = a.max.y;
          prim = pr;
        }
      }
      return { y: gy, prim };
    }
    _near(world, p) {
      const H = this._nb;
      if (!H || H.w !== world.prims || H.n !== world.prims.length || Math.hypot(p.x - H.x, p.z - H.z) > 4) {
        const list = [];
        for (const pr of world.prims) {
          if (pr.type !== 'box' || pr.noLand) continue;
          const a = pr.aabb;
          if (p.x + 8 < a.min.x || p.x - 8 > a.max.x || p.z + 8 < a.min.z || p.z - 8 > a.max.z) continue;
          list.push(pr);
        }
        this._nb = { w: world.prims, n: world.prims.length, x: p.x, z: p.z, list };
      }
      return this._nb.list;
    }
    // ctl: { winch: -1..1 (down +), release: bool (edge) }; loads: loose loads in the world (to latch onto)
    step(d, world, dt, ctl = {}, loads = []) {
      if (!this.end) this.reset(d);
      if (this.winch && ctl.winch) this.len = clamp(this.len + ctl.winch * this.winchSpeed * dt, this.minLen, this.maxLen);
      const a = this.attachPoint(d);
      // the drone's velocity at the hook point
      const va = add(d.vel, qrot(d.q, cross(d.w, this.hookB)));
      const m = this.mass();
      const L = this.load;
      const r = L ? Math.max(L.half.x, L.half.z) * 0.7 : 0.08;
      const bottom = L ? L.half.y * 2 + L.strap : 0.1; // the load hangs from its straps' ring
      // rope
      const dv = sub(this.end, a),
        dist = len(dv),
        u = dist > 1e-6 ? mul(dv, 1 / dist) : v3(0, -1, 0);
      const k = m * Math.pow(2 * Math.PI * this.stiff, 2),
        c = 2 * 0.9 * Math.sqrt(k * m); // well damped: slings and winch lines don't bounce like bungees
      let T = 0;
      // just hooked: the rope takes up the extra length smoothly instead of snapping taut
      const Lr = this.len + (this.extra || 0);
      if (this.extra) this.extra = Math.max(0, this.extra - 0.6 * dt);
      if (dist > Lr) T = Math.max(0, k * (dist - Lr) + c * dot(sub(this.endVel, va), u));
      T = Math.min(T, (this.maxG || 5) * m * G); // a hard yank is limited (the line stretches, a shock absorber in the hook takes it)
      this.tension = T;
      // forces on the end: gravity, rope, air drag (the load's own drag in the wind the drone feels)
      const wind = d.windV || v3();
      const vr = sub(this.endVel, wind),
        vrl = len(vr),
        cdA = L ? L.cdA : 0.02;
      const Fd = mul(vr, -0.5 * 1.225 * cdA * vrl);
      let F = add(v3(0, -G * m, 0), add(mul(u, -T), Fd));
      // ground / roofs under the end
      const g = this.groundAt(world, this.end, r);
      let nv = add(this.endVel, mul(F, dt / m));
      let np = add(this.end, mul(nv, dt));
      const lowest = np.y - bottom;
      if (lowest < g.y) {
        const vin = -nv.y;
        // a touchdown counts once the load has been in the air a moment (not a load still sitting while the rope takes up)
        if (L && (L.airT || 0) > 0.25 && vin > L.hardestHit) L.hardestHit = vin;
        if (L) L.airT = 0;
        np.y = g.y + bottom;
        nv.y = Math.max(0, nv.y);
        // friction while sitting on something (strong: a heavy load does not skate)
        const fr = Math.exp(-dt * (L ? (L.roll ? 0.9 : 12) : 6)); // a ball rolls along; a crate or an AC unit grips
        nv.x *= fr;
        nv.z *= fr;
        this.onGround = g.prim || 'ground';
      } else {
        this.onGround = null;
        if (L) L.airT = (L.airT || 0) + dt;
      }
      // walls: the load (or hook) is pushed out of the sides of boxes it swings into
      {
        const cy = L ? np.y - L.strap - L.half.y : np.y,
          rr = L ? L.radius || Math.max(L.half.x, L.half.y, L.half.z) * 0.85 : 0.08;
        for (const pr of this._near(world, np)) {
          const hit = S.sphereVs(pr, v3(np.x, cy, np.z), rr);
          if (!hit || (hit.n.y > 0.7 && !pr.chunk)) continue;
          // caught on a chunk with the rope hauling hard: the pull works it loose over a second or two
          if (pr.chunk && this.onStrain && T > 2 * m * G) this.onStrain(pr.chunk, T, dt);
          // a demolition chunk: a hard enough hit knocks it loose and the load carries on through, slower
          if (pr.chunk && this.onChunk) {
            const vin = dot(nv, hit.n);
            if (vin < 0) {
              const mB = L ? L.mass : this.hookMass,
                mc = pr.chunk.mass;
              if (this.onChunk(pr.chunk, -vin * mB * 1.3, hit.n)) {
                nv = sub(nv, mul(hit.n, vin * (mc / (mB + mc))));
                continue;
              }
            }
            if (hit.n.y > 0.7) continue;
          } else if (this.onWall) {
            const vin = dot(nv, hit.n);
            if (vin < -2) this.onWall(pr, -vin);
          }
          np = add(np, mul(hit.n, hit.d));
          const vn = dot(nv, hit.n);
          if (vn < 0) {
            if (L && -vn > L.hardestHit) L.hardestHit = -vn;
            nv = sub(nv, mul(hit.n, vn * 1.3));
          }
          this.hitWall = (this.hitWall || 0) + 1;
        }
      }
      this.end = np;
      this.endVel = nv;
      if (L) {
        L.pos = v3(np.x, np.y - L.strap - L.half.y, np.z);
        L.vel = nv;
        L.onPrim = this.onGround && this.onGround !== 'ground' ? this.onGround : null;
      }
      // reaction on the drone at the hook: the rope pulls it toward the end
      if (T > 0) {
        const Fw = mul(u, T),
          mD = d.p.mass;
        d.vel = add(d.vel, mul(Fw, dt / mD));
        const Fb = qinv(d.q, Fw),
          tq = cross(this.hookB, Fb),
          I = d.p.I;
        d.w = add(d.w, v3((tq.x / I.x) * dt, (tq.y / I.y) * dt, (tq.z / I.z) * dt));
      }
      // release
      if (ctl.release && L && !this.noRelease) {
        this.drop(d.time || 0);
      }
      // latch onto a loose load the hook touches (its lifting point: the middle of its top)
      if (!this.load) {
        let near = null;
        for (const ld of loads) {
          if (ld.carried || ld.locked) continue;
          const top = v3(ld.pos.x, ld.pos.y + ld.half.y + ld.strap, ld.pos.z);
          const dd = len(sub(np, top));
          if (dd < 0.7 && (!near || dd < near.dd)) near = { ld, dd };
          if (!this.latchReady && ld === this.lastDropped && dd > 2) this.latchReady = true;
        }
        if (!this.lastDropped) this.latchReady = true;
        if (near && this.latchReady && (d.time || 0) - this.releasedAt > 1) this.pick(near.ld, a);
      }
    }
    pick(ld, a) {
      this.load = ld;
      ld.carried = true;
      ld.resting = false;
      ld.hardestHit = 0;
      ld.airT = 0;
      ld.pickedUp = true;
      const top = v3(ld.pos.x, ld.pos.y + ld.half.y + ld.strap, ld.pos.z);
      this.end = top;
      this.endVel = v3();
      this.extra = a ? Math.max(0, len(sub(top, a)) - this.len) : 0;
      this.onPick && this.onPick(ld);
    }
    drop(t) {
      const ld = this.load;
      if (!ld) return null;
      ld.carried = false;
      ld.resting = !!this.onGround;
      ld.vel = v3(this.endVel.x, this.endVel.y, this.endVel.z);
      this.load = null;
      this.lastDropped = ld;
      this.latchReady = false;
      this.releasedAt = t;
      this.end = v3(this.end.x, this.end.y + 0.05, this.end.z);
      this.onDrop && this.onDrop(ld);
      return ld;
    }
  }

  // loose loads that were dropped mid-air fall and settle (no tumbling: they land flat)
  function stepLoose(ld, world, dt, sl) {
    if (ld.carried || ld.resting) return;
    ld.vel = add(ld.vel, v3(0, -G * dt, 0));
    const np = add(ld.pos, mul(ld.vel, dt));
    const g = (sl || new Sling()).groundAt(world, v3(np.x, np.y - ld.half.y, np.z), Math.max(ld.half.x, ld.half.z) * 0.7);
    if (np.y - ld.half.y <= g.y) {
      const vin = -ld.vel.y;
      if (vin > ld.hardestHit) ld.hardestHit = vin;
      np.y = g.y + ld.half.y;
      ld.vel = v3();
      ld.resting = true;
      ld.onPrim = g.prim;
      ld.landedAt = 1;
    }
    ld.pos = np;
  }

  root.Sling = { Sling, makeLoad, stepLoose };
})(typeof window !== 'undefined' ? window : globalThis);
