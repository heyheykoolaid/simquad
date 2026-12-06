// Sim Quad — demolition: structures made of chunks that stay put until something breaks them loose.
// An intact chunk is a fixed box (the drone and the wrecking ball collide with it as part of the world). A hard enough hit,
// or losing everything that held it up, frees it: it becomes a rigid body in Rapier and falls, tumbles and piles up.
// Debris that lands hard on an intact chunk can break that too, so a building comes down in a cascade.
// Pure JS plus Rapier (window.RAPIER / global RAPIER); runs in Node for tests.
(function (root) {
  'use strict';
  const S = root.Sim;
  const { v3, add, mul, dot, makeBox } = S;

  // ---------------------------------------------------------------- structures
  // Each returns chunks: { c (centre), h (half extents), mass, breakJ (N·s to knock it loose in one hit), hp (total
  // damage it takes from smaller hits), minSupport (how many held neighbours it needs), mat (look), tag }
  function condemnedBlock(o, W = 12, D = 10, floors = 3) {
    const out = [],
      fl = 3.2,
      t = 0.3,
      pw = 2,
      ph = 1.6;
    for (let f = 0; f < floors; f++) {
      for (let r = 0; r < 2; r++) {
        const y = o.y + f * fl + r * ph + ph / 2;
        // the long walls (along x) and the short walls (along z), a window gap in the upper row of each floor
        for (let k = 0; k < W / pw; k++) {
          const x = o.x - W / 2 + pw / 2 + k * pw;
          for (const z of [o.z - D / 2 + t / 2, o.z + D / 2 - t / 2]) {
            if (r === 1 && k % 2 === 1 && k < W / pw - 1) continue; // windows
            out.push({ c: v3(x, y, z), h: v3(pw / 2, ph / 2, t / 2), mass: 110, breakJ: 120, hp: 300, mat: 'brick' });
          }
        }
        for (let k = 0; k < (D - 2 * t) / pw; k++) {
          const z = o.z - D / 2 + t + pw / 2 + k * pw;
          if (z + pw / 2 > o.z + D / 2 - t + 0.01) continue;
          for (const x of [o.x - W / 2 + t / 2, o.x + W / 2 - t / 2]) {
            if (r === 1 && k === 1) continue;
            out.push({ c: v3(x, y, z), h: v3(t / 2, ph / 2, pw / 2), mass: 110, breakJ: 120, hp: 300, mat: 'brick' });
          }
        }
      }
      // the slab on top of this floor, in panels
      const sy = o.y + (f + 1) * fl + 0.12;
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 4; j++) {
          const sx = W / 4,
            sz = D / 4;
          out.push({ c: v3(o.x - W / 2 + sx / 2 + i * sx, sy, o.z - D / 2 + sz / 2 + j * sz), h: v3(sx / 2, 0.12, sz / 2), mass: 260, breakJ: 420, hp: 900, mat: 'slab', minSupport: 2 });
        }
    }
    return out.map(ch => ({ ...ch, tag: 'block' }));
  }
  function chimney(o, H = 18) {
    // solid brick in four columns, built in 1.2 m levels
    const out = [],
      q = 0.85,
      seg = 1.2;
    for (let k = 0; k < H / seg; k++) {
      const y = o.y + seg / 2 + k * seg;
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]])
        out.push({ c: v3(o.x + (sx * q) / 2, y, o.z + (sz * q) / 2), h: v3(q / 2, seg / 2, q / 2), mass: 65, breakJ: 100, hp: 240, mat: 'brick2', level: k });
    }
    return out.map(ch => ({ ...ch, tag: 'chimney' }));
  }
  function waterTower(o) {
    const out = [],
      L = 2.6,
      seg = 4,
      n = 3;
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]])
      for (let k = 0; k < n; k++)
        out.push({ c: v3(o.x + sx * L, o.y + seg / 2 + k * seg, o.z + sz * L), h: v3(0.22, seg / 2, 0.22), mass: 55, breakJ: 80, hp: 200, mat: 'steel' });
    // cross braces on each level
    for (let k = 1; k < n; k++)
      for (const [x, z, hx, hz] of [[0, -L, L, 0.08], [0, L, L, 0.08], [-L, 0, 0.08, L], [L, 0, 0.08, L]])
        out.push({ c: v3(o.x + x, o.y + k * seg, o.z + z), h: v3(hx, 0.08, hz), mass: 25, breakJ: 60, hp: 120, mat: 'steel' });
    const ty = o.y + n * seg;
    out.push({ c: v3(o.x, ty + 0.2, o.z), h: v3(L + 0.4, 0.2, L + 0.4), mass: 200, breakJ: 500, hp: 1500, mat: 'steel', minSupport: 3 });
    out.push({ c: v3(o.x, ty + 2.4, o.z), h: v3(2.4, 2.0, 2.4), mass: 450, breakJ: 1e9, hp: 1e9, mat: 'tank', minSupport: 1 });
    return out.map(ch => ({ ...ch, tag: 'tower' }));
  }

  // ---------------------------------------------------------------- the simulation
  class Demolition {
    constructor(R, world) {
      this.R = R;
      this.world = world;
      this.rw = new R.World({ x: 0, y: -9.81, z: 0 });
      this.rw.timestep = 1 / 120;
      this.eq = new R.EventQueue(true);
      this.chunks = [];
      this.acc = 0;
      this.time = 0;
      this.ball = null;
      this.statics = new Set();
      this.onBreak = null; // (chunk, how) for dust and sound
      let seed = 12345; // a seeded spin for loose pieces: the same hits bring a building down the same way
      this.rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    }
    // fixed colliders for the ground and the nearby city, so debris lands on things
    addSurroundings(x, z, r) {
      const R = this.R,
        T = this.world.terrain;
      const gy = T ? T.h(x, z) : 0;
      const g = this.rw.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x, gy - 0.5, z));
      this.rw.createCollider(R.ColliderDesc.cuboid(r, 0.5, r).setFriction(0.9), g);
      for (const pr of this.world.prims) {
        if (pr.type !== 'box' || pr.chunk || this.statics.has(pr)) continue;
        const a = pr.aabb;
        if (a.max.x < x - r || a.min.x > x + r || a.max.z < z - r || a.min.z > z + r) continue;
        this.statics.add(pr);
        const b = this.rw.createRigidBody(R.RigidBodyDesc.fixed().setTranslation((a.min.x + a.max.x) / 2, (a.min.y + a.max.y) / 2, (a.min.z + a.max.z) / 2));
        this.rw.createCollider(R.ColliderDesc.cuboid((a.max.x - a.min.x) / 2, (a.max.y - a.min.y) / 2, (a.max.z - a.min.z) / 2).setFriction(0.8), b);
      }
    }
    add(list, groupName) {
      const R = this.R,
        base = this.chunks.length;
      const made = list.map((ch, i) => {
        const c = {
          ...ch,
          id: base + i,
          group: groupName,
          state: 'fixed',
          dmg: 0,
          c0: v3(ch.c.x, ch.c.y, ch.c.z),
          pos: v3(ch.c.x, ch.c.y, ch.c.z),
          q: { w: 1, x: 0, y: 0, z: 0 },
          nb: []
        };
        c.prim = Object.assign(makeBox(c.c, c.h), { owner: 0, kind: 'chunk', chunk: c });
        this.world.prims.push(c.prim);
        c.body = this.rw.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(c.c.x, c.c.y, c.c.z));
        c.col = this.rw.createCollider(
          R.ColliderDesc.cuboid(c.h.x, c.h.y, c.h.z)
            .setMass(c.mass)
            .setFriction(0.85)
            .setRestitution(0.05)
            .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS)
            .setContactForceEventThreshold(c.mass * 9.81 * 6),
          c.body
        );
        c.col.chunk = c;
        return c;
      });
      this.chunks.push(...made);
      // neighbours: boxes that touch (with a little slack); ground: the bottom sits on the terrain
      const T = this.world.terrain;
      for (const a of made) {
        const gy = T ? T.h(a.c.x, a.c.z) : 0;
        a.ground = a.c.y - a.h.y <= gy + 0.15;
        for (const b of made) {
          if (a === b) continue;
          const e = 0.06;
          if (Math.abs(a.c.x - b.c.x) <= a.h.x + b.h.x + e && Math.abs(a.c.y - b.c.y) <= a.h.y + b.h.y + e && Math.abs(a.c.z - b.c.z) <= a.h.z + b.h.z + e) a.nb.push(b);
        }
      }
      this.byCol = new Map(this.chunks.map(c => [c.col.handle, c]));
      return made;
    }
    // a hit on an intact chunk: J = impulse (N·s) along the hit, n = surface normal (out of the chunk), v = hitter velocity
    hit(c, J, n, how = 'ball') {
      if (c.state !== 'fixed') return false;
      if (J < c.breakJ * 0.25) return false;
      c.dmg += J;
      if (J >= c.breakJ || c.dmg >= c.hp) {
        const dv = Math.min(12, (J * 0.8) / c.mass);
        this.free(c, mul(n, -dv), how);
        this.settle();
        return true;
      }
      return false;
    }
    // a steady pull (a snagged wrecking ball): F newtons for dt seconds wears the chunk down
    strain(c, F, dt) {
      if (c.state !== 'fixed') return;
      c.dmg += F * dt * 0.6;
      if (c.dmg >= c.hp) {
        this.free(c, v3(0, 1, 0), 'pull');
        this.settle();
      }
    }
    free(c, vel = v3(), how = 'fall') {
      if (c.state !== 'fixed') return;
      c.state = 'free';
      c.tFree = this.time;
      const i = this.world.prims.indexOf(c.prim);
      if (i >= 0) this.world.prims.splice(i, 1);
      c.body.setBodyType(this.R.RigidBodyType.Dynamic, true);
      c.body.setLinvel({ x: vel.x, y: vel.y, z: vel.z }, true);
      c.body.setAngvel({ x: (this.rand() - 0.5) * 2, y: (this.rand() - 0.5) * 2, z: (this.rand() - 0.5) * 2 }, true);
      this.onBreak && this.onBreak(c, how);
    }
    // whatever is no longer held up falls: grow the held set from the ground until nothing changes
    settle() {
      const held = new Set(this.chunks.filter(c => c.state === 'fixed' && c.ground));
      let grew = true;
      while (grew) {
        grew = false;
        for (const c of this.chunks) {
          if (c.state !== 'fixed' || held.has(c)) continue;
          let k = 0;
          for (const b of c.nb) if (held.has(b)) k++;
          if (k >= (c.minSupport || 1)) {
            held.add(c);
            grew = true;
          }
        }
      }
      for (const c of this.chunks) if (c.state === 'fixed' && !held.has(c)) this.free(c, v3(), 'collapse');
      // a stack built in levels (a chimney) topples once a level has lost half its ring: everything above it goes,
      // tipping toward the side that was knocked out
      const byGroup = new Map();
      for (const c of this.chunks) if (c.level !== undefined) (byGroup.get(c.group) || byGroup.set(c.group, []).get(c.group)).push(c);
      for (const list of byGroup.values()) {
        const levels = new Map();
        for (const c of list) (levels.get(c.level) || levels.set(c.level, []).get(c.level)).push(c);
        for (const k of [...levels.keys()].sort((a, b) => a - b)) {
          const ring = levels.get(k),
            gone = ring.filter(c => c.state === 'free');
          if (gone.length * 2 < ring.length) continue;
          const mid = ring.reduce((a, c) => add(a, c.c0), v3()),
            gm = gone.reduce((a, c) => add(a, c.c0), v3());
          let dx = gm.x / gone.length - mid.x / ring.length,
            dz = gm.z / gone.length - mid.z / ring.length;
          const dl = Math.hypot(dx, dz) || 1;
          const base = ring[0].c0.y;
          for (const c of list)
            if (c.state === 'fixed' && c.level > k) {
              const up = c.c0.y - base;
              this.free(c, v3((dx / dl) * up * 0.35, 0, (dz / dl) * up * 0.35), 'topple');
            }
          break;
        }
      }
    }
    // the wrecking ball as a kinematic sphere that shoves debris around
    setBall(pos, r) {
      const R = this.R;
      if (!this.ball) {
        this.ball = this.rw.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(pos.x, pos.y, pos.z));
        this.rw.createCollider(R.ColliderDesc.ball(r), this.ball);
      }
      this.ball.setNextKinematicTranslation({ x: pos.x, y: pos.y, z: pos.z });
    }
    step(dt) {
      this.acc = Math.min(this.acc + dt, 0.1);
      const h = this.rw.timestep;
      while (this.acc >= h) {
        this.rw.step(this.eq);
        // debris landing hard on intact chunks breaks them too
        this.eq.drainContactForceEvents(ev => {
          const a = this.byCol.get(ev.collider1()),
            b = this.byCol.get(ev.collider2());
          const J = ev.totalForceMagnitude() * h;
          // (not a piece that has only just come loose: it is still pressed against the neighbours it broke from)
          for (const [x, y] of [[a, b], [b, a]])
            if (x && x.state === 'fixed' && y && y.state === 'free' && this.time - y.tFree > 0.3) {
              // the solver's force spikes while it separates resting boxes: cap the impulse by what the piece can carry
              const v = y.body.linvel(),
                sp = Math.hypot(v.x, v.y, v.z);
              if (sp > 2) this.hit(x, Math.min(J, y.mass * sp * 1.3), v3(0, 1, 0), 'debris');
            }
        });
        this.acc -= h;
        this.time += h;
      }
      for (const c of this.chunks) {
        if (c.state !== 'free') continue;
        const t = c.body.translation(),
          r = c.body.rotation();
        c.pos = v3(t.x, t.y, t.z);
        c.q = { w: r.w, x: r.x, y: r.y, z: r.z };
      }
    }
    // how much of a group is down: freed and below half its first height above the ground
    progress(group) {
      const list = this.chunks.filter(c => !group || c.group === group);
      if (!list.length) return 0;
      const T = this.world.terrain;
      let down = 0;
      for (const c of list) {
        if (c.state !== 'free') continue;
        const gy = T ? T.h(c.c0.x, c.c0.z) : 0;
        if (c.pos.y - gy < (c.c0.y - gy) * 0.6 + 0.5) down++;
      }
      return down / list.length;
    }
    dispose() {
      for (const c of this.chunks) {
        const i = this.world.prims.indexOf(c.prim);
        if (i >= 0) this.world.prims.splice(i, 1);
      }
      this.chunks = [];
      this.rw.free();
    }
  }

  root.Demo = { Demolition, condemnedBlock, chimney, waterTower };
})(typeof window !== 'undefined' ? window : globalThis);
