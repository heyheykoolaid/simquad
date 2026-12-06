# Loads dist/index.html in headless Chrome, starts each job, flies a little, and saves screenshots. python3 test/browser.py
import sys, pathlib, time
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).parent.parent
out = pathlib.Path('/tmp/sq'); out.mkdir(exist_ok=True)
errs = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 1280, 'height': 720})
    pg.on('console', lambda m: m.type in ('error', 'warning') and errs.append(m.text))
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    pg.goto('file://' + str(root / 'dist' / 'index.html'))
    pg.wait_for_timeout(4000)
    pg.screenshot(path=str(out / 'title.png'))
    steps = sys.argv[1:] or ['drop', 'ac']
    for j in steps:
        pg.evaluate(f"__sq.startJob('{j}')")
        pg.wait_for_timeout(1500)
        pg.evaluate("__sq.camMode('chase')")
        pg.wait_for_timeout(1500)
        pg.screenshot(path=str(out / f'{j}-chase.png'))
        pg.evaluate("__sq.camMode('fpv')")
        pg.wait_for_timeout(1200)
        pg.screenshot(path=str(out / f'{j}-fpv.png'))
        print(j, pg.evaluate("JSON.stringify({pos: __sq.drone.pos, armed: __sq.drone.armed, job: __sq.job && __sq.job.state, mode: __sq.mode})"))
    fps = pg.evaluate("new Promise(r => { let n = 0; const t0 = performance.now(); function f() { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else r(n / 2); } requestAnimationFrame(f); })")
    print('fps (software GL)', fps)
    b.close()
print('\n'.join(errs[:20]) or 'no console errors')
