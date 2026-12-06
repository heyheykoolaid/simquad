# The wrecker flies passes over the condemned lot in the real page (assist-style sticks from a simple autopilot) and
# should bring it down. python3 test/demoflight.py
import pathlib, json
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).parent.parent
AP = r"""
window.__ap = { t: 0, leg: 0, log: [] };
window.readControls = function () {
  const A = __ap, d = __sq.drone, sl = __sq.sling, L = __sq.city.demo;
  const c = { thr: 0.5, yaw: 0, pitch: 0, roll: 0, arm: null, mode: null, hook: false, winch: 0, cam: false, source: 'touch', thrCentered: true };
  if (A.t++ === 0) { if (__sq.flightMode() !== 'assist') __sq.setFlightMode('assist'); c.armToggle = true; return c; }
  // structure by structure (chimney, tower, block): passes east-west over it, the ball low enough to hit its lower half
  const order = [1, 2, 0], idx = order[Math.min(2, Math.floor(A.leg / 8))], S = L.structures[idx].o;
  const tops = [13.5, 22, 20], alt = S.y + tops[idx] + 4, ballY = S.y + (idx === 0 ? 2.2 : 2.5);
  const side = A.leg % 2 ? -1 : 1, tx = S.x + side * 24, tz = S.z + (idx === 0 ? ((A.leg % 4) - 1.5) * 2.5 : 0), ty = alt;
  const f = d.fwd(), fl = Math.hypot(f.x, f.z), fx = f.x / fl, fz = f.z / fl, rx = -fz, rz = fx;
  let dx = tx - d.pos.x, dz = tz - d.pos.z; const dist = Math.hypot(dx, dz), sp = Math.min(7, dist * 0.5 + 1.5);
  dx = dx / dist * sp; dz = dz / dist * sp;
  c.pitch = Math.max(-1, Math.min(1, (dx * fx + dz * fz) / 11)); c.roll = Math.max(-1, Math.min(1, (dx * rx + dz * rz) / 11));
  c.thr = 0.5 + Math.max(-0.5, Math.min(0.5, (ty - d.pos.y) * 0.25));
  const want = alt - ballY - 0.6; c.winch = Math.max(-1, Math.min(1, (want - sl.len) * 0.5));
  // back to the depot for a battery when low
  if (d.soc < 0.18 && !A.swap) A.swap = true;
  if (A.swap) { const P = __sq.city.depot.pads[1]; let ex = P.x - d.pos.x, ez = P.z - d.pos.z; const dd = Math.hypot(ex, ez); const s2 = Math.min(9, dd * 0.4 + 0.5);
    c.pitch = (ex / (dd || 1) * s2 * fx + ez / (dd || 1) * s2 * fz) / 11; c.roll = (ex / (dd || 1) * s2 * rx + ez / (dd || 1) * s2 * rz) / 11;
    c.winch = -1; c.thr = dd < 2 ? 0.1 : 0.5 + Math.max(-0.5, Math.min(0.5, (45 - d.pos.y) * 0.25));
    if (dd < 2 && d.pos.y - P.y < 1.2) { c.armToggle = d.armed; if (!d.armed && d.soc > 0.9) { A.swap = false; c.armToggle = true; } }
    return c; }
  if (dist < 3) { A.leg++; A.log.push('leg ' + A.leg + ' at ' + d.time.toFixed(0)); }
  if (A.leg >= 24) A.leg = 16;
  return c;
};
"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 1280, 'height': 720})
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file://' + str(root / 'dist' / 'index.html'))
    pg.wait_for_timeout(4000)
    pg.evaluate("__sq.startJob('demo')")
    pg.wait_for_timeout(1500)
    pg.evaluate("__sq.camMode('chase')")
    pg.wait_for_timeout(1500)
    pg.screenshot(path='/tmp/sq/demo-start.png')
    pg.evaluate("__sq.SIMCFG.render = false; __sq.SIMCFG.cap = 300;")
    pg.evaluate("() => {" + AP + "}")
    shot = False
    for k in range(900):
        pg.wait_for_timeout(500)
        s = json.loads(pg.evaluate("JSON.stringify({m: __sq.mode, p: __sq.job && __sq.job.progress, st: __sq.job && __sq.job.state, t: __sq.drone.time, crashed: __sq.drone.crashed, leg: __ap.leg, y: __sq.drone.pos.y})"))
        if k % 30 == 0: print(s)
        if not shot and s['p'] and s['p'] > 0.25:
            pg.evaluate("__sq.SIMCFG.render = true; __sq.SIMCFG.cap = 60;"); pg.wait_for_timeout(2500)
            pg.screenshot(path='/tmp/sq/demo-mid.png'); shot = True
            pg.evaluate("__sq.SIMCFG.render = false; __sq.SIMCFG.cap = 300;")
        if s['m'] == 'result' or s['st'] == 'done':
            print('RESULT', pg.inner_text('#resLines').replace('\n', ' | '), pg.inner_text('#resPay'), 'sim', round(s['t']))
            break
    pg.evaluate("__sq.SIMCFG.render = true; __sq.SIMCFG.cap = 50;")
    pg.wait_for_timeout(2500)
    pg.screenshot(path='/tmp/sq/demo-end.png')
    print('errors', errs[:5])
    b.close()
