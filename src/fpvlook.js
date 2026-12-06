// ============================================================ the FPV camera's look (from Open Pro Whooper src/fpvlook.js)
// Sim Quad: the pilot stands at the depot (LOOK.pilotAt), ranges are the craft's own (LOOK.range: [fade from, gone at] m),
// and the look follows the craft (analog courier, HD heavy lifter) unless the player picks one.
// A real whoop's picture is not a clean 3D render: a wide lens bends straight lines, an analog camera smears colour and
// crawls with noise, its rows are read out one after another (a fast yaw leans the picture: rolling shutter), and when the
// signal is weak or blocked the picture breaks up. Drawn by the GPU after the frame (the finished frame is copied to a texture
// and drawn back through one shader), only in the FPV view; the flight, the physics and every call are untouched.
// Options → Graphics → Camera look: Clean (default; owner, 2026-12-01), Analog, HD digital; Video breakup on / off. Low graphics = Clean.
const LOOK = {
  mode: store.get('camLook', 'clean'),
  breakup: store.get('camBreakup', true),
  tex: null,
  w: 0,
  h: 0,
  sig: 0, // breakup now, 0 (clean) .. 1 (gone), smoothed
  sigT: 0, // the signal target from range and what stands between the pilot and the quad
  losAt: 0,
  pilot: null, // where the pilot stands: where the quad was last armed, 1.5 m up
  drop: 0, // a short random dropout, seconds left
  t0: performance.now()
};
LOOK.scene = new THREE.Scene();
LOOK.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
LOOK.mat = new THREE.ShaderMaterial({
  depthTest: false,
  depthWrite: false,
  uniforms: {
    src: { value: null },
    res: { value: new THREE.Vector2(1, 1) },
    kind: { value: 1 }, // 1 analog, 2 HD
    k: { value: 0.16 }, // barrel strength
    brk: { value: 0 },
    time: { value: 0 },
    shear: { value: new THREE.Vector2(0, 0) } // rolling shutter: uv shift top to bottom (x from yaw on screen, y from pitch)
  },
  vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `uniform sampler2D src; uniform vec2 res; uniform float kind, k, brk, time; uniform vec2 shear;
    float h1(float n) { return fract(sin(n) * 43758.5453); }
    float h2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    vec2 lens(vec2 uv, float kk) {           // barrel: the middle a little bigger, the corners kept (normalised at the corner)
      vec2 a = vec2(res.x / res.y, 1.0), p = (uv - 0.5) * 2.0 * a;
      float r2 = dot(p, p), c2 = dot(a, a);
      p *= (1.0 + kk * r2) / (1.0 + kk * c2);
      return p / a * 0.5 + 0.5;
    }
    vec3 tap(vec2 uv) { return texture2D(src, clamp(uv, vec2(0.001), vec2(0.999))).rgb; }
    void main() {
      vec2 uv = gl_FragCoord.xy / res;
      float row = floor(gl_FragCoord.y), fr = floor(time * 30.0);
      uv += vec2(shear.x, shear.y) * (0.5 - uv.y);            // later rows were read later
      vec3 col;
      if (kind < 1.5) {
        // ---- analog: line jitter, tearing as the signal goes, smeared colour, grain, rolling bands
        float tear = step(1.0 - brk * 0.35, h2(vec2(floor(row / 6.0), fr))) * (h1(fr + row * 0.01) - 0.5) * brk * 0.25;
        uv.x += (h2(vec2(row, fr)) - 0.5) * (0.0012 + brk * 0.02) + tear;
        vec2 px = vec2(1.0 / res.x, 0.0), q = lens(uv, k);
        vec3 c0 = tap(q), cl = tap(lens(uv - px * 1.3, k)), cr = tap(lens(uv + px * 1.3, k));
        vec3 sm = (c0 * 2.0 + cl + cr) * 0.25;
        float Y = dot(sm, vec3(0.299, 0.587, 0.114));
        vec3 cw = (tap(lens(uv - px * 4.0, k * 1.04)) + tap(lens(uv + px * 4.0, k * 0.96)) + sm) / 3.0; // colour is softer than brightness
        float Yw = dot(cw, vec3(0.299, 0.587, 0.114));
        col = vec3(Y) + (cw - vec3(Yw)) * (0.88 - brk * 0.7);
        col = (col - 0.5) * 1.06 + 0.5;
        float g = h2(gl_FragCoord.xy + fr * 7.13) - 0.5;
        col += g * (0.035 + brk * 0.55);
        float band = smoothstep(0.55, 1.0, sin(uv.y * 9.0 + time * 7.0 + h1(fr) * 2.0) * 0.5 + 0.5) * smoothstep(0.15, 0.6, brk);
        col = mix(col, vec3(h2(gl_FragCoord.xy * 0.37 + fr)), band * 0.85);
        col = mix(col, vec3(h2(gl_FragCoord.xy + fr * 3.1)) * 0.85, smoothstep(0.82, 1.0, brk)); // gone: snow
      } else {
        // ---- HD digital: a cleaner lens, a hint of colour fringe at the edges; a weak link freezes into blocks
        vec2 q = lens(uv, k);
        vec2 d = (q - 0.5) * 0.004;
        col = vec3(tap(q + d).r, tap(q).g, tap(q - d).b);
        vec2 blk = floor(gl_FragCoord.xy / 16.0);
        float bad = step(1.0 - brk * 0.9, h2(blk + floor(time * 6.0)));
        vec2 bq = lens((blk * 16.0 + 8.0) / res, k);
        col = mix(col, tap(bq) * (0.9 + 0.2 * h2(blk)), bad);
        col += (h2(gl_FragCoord.xy + fr) - 0.5) * 0.012;
        col = mix(col, vec3(0.04), smoothstep(0.9, 1.0, brk));
      }
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }`
});
LOOK.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), LOOK.mat));

// metres of solid between the pilot and the quad (foliage counts a quarter; the map's edge walls not at all)
function lookBlocked(a, b) {
  const W = world.prims || [],
    dx = b.x - a.x,
    dy = b.y - a.y,
    dz = b.z - a.z,
    L = Math.hypot(dx, dy, dz);
  if (L < 0.5) return 0;
  if (LOOK.edgeFor !== world.objs) {
    LOOK.edgeFor = world.objs;
    LOOK.edge = new Set(world.objs.filter(o => o.kind === 'edge').map(o => o.id));
  }
  let m = 0;
  for (const p of W) {
    const bb = p.aabb;
    if (!bb || LOOK.edge.has(p.owner)) continue;
    // the segment against the box: slabs
    let t0 = 0,
      t1 = 1,
      ok = true;
    for (const [o, d, lo, hi] of [
      [a.x, dx, bb.min.x, bb.max.x],
      [a.y, dy, bb.min.y, bb.max.y],
      [a.z, dz, bb.min.z, bb.max.z]
    ]) {
      if (Math.abs(d) < 1e-9) {
        if (o < lo || o > hi) {
          ok = false;
          break;
        }
        continue;
      }
      let u = (lo - o) / d,
        v = (hi - o) / d;
      if (u > v) [u, v] = [v, u];
      t0 = Math.max(t0, u);
      t1 = Math.min(t1, v);
      if (t0 > t1) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    // inside the box, how much of the segment is really inside the shape (a few samples)
    const n = Math.max(2, Math.min(12, Math.ceil((t1 - t0) * L * 4)));
    let inside = 0;
    for (let i = 0; i < n; i++) {
      const t = t0 + ((i + 0.5) / n) * (t1 - t0);
      if (S.primDist(p, S.v3(a.x + dx * t, a.y + dy * t, a.z + dz * t)) < 0) inside++;
    }
    m += (inside / n) * (t1 - t0) * L * (p.leaf ? 0.25 : 1);
    if (m > 80) break;
  }
  return m;
}

// the link, every 0.15 s while flying: range (analog whoops fade past ~90 m and are gone by ~230 m), what is in the way
// (a wall or two is a little snow, a whole building is a lot), and now and then a short random hit when it is already weak
function lookSignal(dt) {
  LOOK.pilot = LOOK.pilotAt || null;
  const now = performance.now() / 1000;
  if (LOOK.breakup && LOOK.pilot && now - LOOK.losAt > 0.15) {
    LOOK.losAt = now;
    const p = LOOK.pilot,
      d = Math.hypot(drone.pos.x - p.x, drone.pos.y - p.y, drone.pos.z - p.z),
      hd = LOOK.mode === 'hd',
      R = LOOK.range, // Sim Quad: no range limit unless a craft sets one; buildings in the way still break the picture up
      rng = R ? THREE.MathUtils.smoothstep(d, R[0], R[1]) : 0,
      // interference comes from what stands close around the quad (the last 120 m toward the pilot, angled up to the
      // open sky): tucked behind a tower or under a deck the picture gets noisy, but it never drops out
      k = Math.min(1, 120 / (d || 1)),
      near = { x: drone.pos.x + (p.x - drone.pos.x) * k, y: drone.pos.y + (p.y - drone.pos.y) * k + 70 * Math.min(1, d / 120), z: drone.pos.z + (p.z - drone.pos.z) * k },
      blk = THREE.MathUtils.smoothstep(lookBlocked(near, drone.pos), hd ? 10 : 6, hd ? 70 : 50);
    LOOK.sigT = R ? Math.min(1, Math.max(rng, blk * 0.85) + rng * blk * 0.3) : blk * 0.5;
    if (LOOK.drop <= 0 && LOOK.sigT > 0.15 && Math.random() < LOOK.sigT * 0.12) LOOK.drop = 0.08 + Math.random() * 0.25;
  }
  if (!LOOK.breakup || !LOOK.pilot) LOOK.sigT = 0;
  LOOK.drop = Math.max(0, LOOK.drop - dt);
  const tgt = Math.min(1, LOOK.sigT + (LOOK.drop > 0 ? 0.35 : 0));
  LOOK.sig += (tgt - LOOK.sig) * (1 - Math.exp(-dt * (tgt > LOOK.sig ? 14 : 4)));
}

// drawn after the scene (and its glow), before the vignette: copy the frame, draw it back through the look
function lookRender(cam, dt) {
  if (LOOK.mode === 'clean' || cam !== fpvCam) return;
  const c = renderer.domElement,
    w = c.width,
    h = c.height;
  if (!LOOK.tex || LOOK.w !== w || LOOK.h !== h) {
    if (LOOK.tex) LOOK.tex.dispose();
    LOOK.tex = new THREE.FramebufferTexture(w, h);
    LOOK.tex.minFilter = LOOK.tex.magFilter = THREE.LinearFilter;
    LOOK.w = w;
    LOOK.h = h;
  }
  renderer.copyFramebufferToTexture(new THREE.Vector2(0, 0), LOOK.tex);
  const U = LOOK.mat.uniforms,
    hd = LOOK.mode === 'hd';
  U.src.value = LOOK.tex;
  U.res.value.set(w, h);
  U.kind.value = hd ? 2 : 1;
  U.k.value = hd ? 0.1 : 0.16;
  U.time.value = (performance.now() - LOOK.t0) / 1000;
  U.brk.value = mode === 'fly' ? LOOK.sig : 0;
  // rolling shutter: the quad's rotation seen from the camera; rows are read over ~10 ms (analog) or ~6 ms (HD)
  const wb = drone.w || { x: 0, y: 0, z: 0 },
    ww = S.qrot(drone.q, wb),
    up = new THREE.Vector3(0, 1, 0).applyQuaternion(fpvCam.quaternion),
    rt = new THREE.Vector3(1, 0, 0).applyQuaternion(fpvCam.quaternion),
    T = hd ? 0.006 : 0.01,
    hf = ((tune.camFov || 120) * Math.PI) / 180,
    vf = (fpvCam.fov * Math.PI) / 180,
    wu = ww.x * up.x + ww.y * up.y + ww.z * up.z,
    wr = ww.x * rt.x + ww.y * rt.y + ww.z * rt.z,
    cl = v => Math.max(-0.12, Math.min(0.12, v));
  U.shear.value.set(cl((-wu * T) / hf), cl((wr * T) / vf));
  const ac = renderer.autoClear;
  renderer.autoClear = false;
  renderer.render(LOOK.scene, LOOK.cam);
  renderer.autoClear = ac;
}
function lookSet(m, br) {
  if (m) LOOK.mode = m;
  if (br != null) LOOK.breakup = !!br;
  store.set('camLook', LOOK.mode);
  store.set('camBreakup', LOOK.breakup);
}
