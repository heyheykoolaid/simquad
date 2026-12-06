# Flies both jobs end to end in the real game page with a simple autopilot feeding the controls (assist-style sticks).
# python3 test/jobflight.py
import pathlib, json
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).parent.parent
AP = r"""
window.__ap = { phase: 'arm', t: 0, log: [] };
const fly = (tx, ty, tz, vmax) => {
  const d = __sq.drone, f = d.fwd(), fl = Math.hypot(f.x, f.z), fx = f.x / fl, fz = f.z / fl, rx = -fz, rz = fx;
  let dx = tx - d.pos.x, dz = tz - d.pos.z; const dist = Math.hypot(dx, dz);
  const sp = Math.min(vmax, dist * 0.35); if (dist > 0.01) { dx = dx / dist * sp; dz = dz / dist * sp; }
  const vmaxC = __sq.craft().vmax;
  return { pitch: Math.max(-1, Math.min(1, (dx * fx + dz * fz) / vmaxC)), roll: Math.max(-1, Math.min(1, (dx * rx + dz * rz) / vmaxC)),
    thr: 0.5 + Math.max(-0.5, Math.min(0.5, (ty - d.pos.y) * 0.25)), dist };
};
window.readControls = function () {
  const A = __ap, d = __sq.drone, j = __sq.job, sl = __sq.sling;
  const c = { thr: 0.5, yaw: 0, pitch: 0, roll: 0, arm: null, mode: null, hook: false, winch: 0, cam: false, source: 'touch', thrCentered: true };
  A.t++;
  if (A.phase === 'arm') { if (__sq.flightMode() !== 'assist') __sq.setFlightMode('assist'); c.armToggle = true; A.phase = 'toload'; return c; }
  if (j && j.load && j.load.hardestHit > (A.hh || 0)) { A.hh = j.load.hardestHit; A.log.push(A.phase + ' hit ' + A.hh.toFixed(2) + ' wall ' + (sl.hitWall||0) + ' ground ' + sl.onGround + ' y ' + sl.end.y.toFixed(1)); }
  if (!j || j.state === 'done') return c;
  const L = j.load;
  if (A.phase === 'toload') {
    const hookBelow = sl.len + 0.3;
    const top = L.pos.y + L.half.y + L.strap;
    const r = fly(L.pos.x, top + hookBelow + (A.near ? -0.6 : 3), L.pos.z, 6);
    if (r.dist < 0.6 && Math.hypot(d.vel.x, d.vel.z) < 0.6) A.near = true;
    Object.assign(c, r);
    if (j.state === 'carry') { A.phase = 'lift'; A.log.push('hooked at ' + A.t); }
    return c;
  }
  const T = j.target, cruise = __sq.craftKey() === 'courier' ? Math.max(T.y + 25, 140) : T.y + 45;
  if (A.phase === 'lift') { Object.assign(c, fly(d.pos.x, cruise, d.pos.z, 0)); if (d.pos.y > cruise - 2) A.phase = 'cruise'; return c; }
  if (A.phase === 'cruise') {
    const r = fly(T.x, cruise, T.z, __sq.craft().vmax * 0.8); Object.assign(c, r);
    const end = sl.end; if (Math.hypot(end.x - T.x, end.z - T.z) < (__sq.craftKey() === 'courier' ? 3 : 0.5) && Math.hypot(d.vel.x, d.vel.z) < (__sq.craftKey() === 'courier' ? 1.5 : 0.4)) A.phase = 'lower';
    return c;
  }
  if (A.phase === 'lower') {
    // hold over the pad; the courier drops from above, the heavy lifter winches down until the unit sits, then lets go
    const r = fly(T.x - (sl.end.x - d.pos.x), cruise, T.z - (sl.end.z - d.pos.z), 1.5); Object.assign(c, r);
    if (__sq.craftKey() === 'courier') { Object.assign(c, fly(T.x - (sl.end.x - d.pos.x), T.y + 4, T.z - (sl.end.z - d.pos.z), 2)); if (d.pos.y < T.y + 5 && Math.hypot(sl.end.x - T.x, sl.end.z - T.z) < 0.8) { c.hook = true; A.phase = 'wait'; } return c; }
    if (sl.onGround) { A.sat = (A.sat || 0) + 1; c.winch = 0.2; if (A.sat > 40) { c.hook = true; A.phase = 'wait'; } } else c.winch = 0.7;
    return c;
  }
  return c;
};
"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 800, 'height': 450})
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file://' + str(root / 'dist' / 'index.html'))
    pg.wait_for_timeout(3000)
    import sys
    for job in (sys.argv[1:] or ['drop', 'ac']):
        pg.evaluate("__sq.SIMCFG.render = false; __sq.SIMCFG.cap = 400;")
        pg.evaluate(f"__sq.startJob('{job}')")
        pg.evaluate("() => {" + AP + "}")
        for k in range(500):
            pg.wait_for_timeout(500)
            st = pg.evaluate("JSON.stringify({ph: __ap.phase, st: __sq.job && __sq.job.state, mode: __sq.mode, y: +__sq.drone.pos.y.toFixed(1), t: +__sq.drone.time.toFixed(1), crashed: __sq.drone.crashed, res: document.getElementById('resLines').innerText.replace(/\\n/g,' | '), pay: document.getElementById('resPay').innerText})")
            s = json.loads(st)
            if k % 40 == 0: print(job, st, pg.evaluate("JSON.stringify({d: [__sq.drone.pos.x|0, __sq.drone.pos.z|0], end: [__sq.sling.end.x|0, +__sq.sling.end.y.toFixed(1), __sq.sling.end.z|0], T: __sq.sling.tension|0, w: __sq.drone.windV, g: __sq.sling.onGround && (__sq.sling.onGround.kind || __sq.sling.onGround)})"))
            if s['mode'] == 'result' or s['st'] == 'done':
                print('RESULT', job, s['res'], s['pay'], 'sim time', s['t']); print(pg.evaluate('JSON.stringify(__ap.log.slice(-12))'))
                break
        print('LOG', pg.evaluate('JSON.stringify(__ap.log.slice(-14))'))
        pg.evaluate("__sq.SIMCFG.render = true; __sq.SIMCFG.cap = 50;")
        pg.wait_for_timeout(1500)
        pg.screenshot(path=f'/tmp/sq/{job}-result.png')
    print('errors:', errs[:5])
    b.close()
