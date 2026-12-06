# Screenshots of the city from a few fixed viewpoints, to check the look. python3 test/look.py [names…]
import sys, json
from playwright.sync_api import sync_playwright
VIEWS = {
  'title': None,
  'street': "(()=>{ const c=__sq.city.cells.find(c=>c.district==='downtown'&&c.city&&!c.special); return {pos:[c.cx+46-6, __sq.city.terrain.h(c.cx+46,c.cz)+2.2, c.cz+30], look:[c.cx+46, __sq.city.terrain.h(c.cx+46,c.cz)+6, c.cz-60]}; })()",
  'mid': "(()=>{ const c=__sq.city.downtown; return {pos:[c.x-150, 60, c.z+150], look:[c.x+30, 40, c.z-30]}; })()",
  'high': "(()=>{ const c=__sq.city.downtown; return {pos:[c.x-420, 230, c.z+420], look:[c.x, 40, c.z]}; })()",
  'rail': "(()=>{ const M=__sq.city.monorail; const st=M.stations[1]; return {pos:[st.px-34, M.y+7, st.pz-22], look:[st.px+10, M.y, st.pz+4]}; })()",
  'suburb': "(()=>{ const c=__sq.city.cells.find(c=>c.district==='suburb'&&c.city&&!c.special&&c.cx>200); return {pos:[c.cx+50, __sq.city.terrain.h(c.cx,c.cz)+16, c.cz+50], look:[c.cx, __sq.city.terrain.h(c.cx,c.cz)+3, c.cz]}; })()",
  'walk': "(()=>{ const c=__sq.city.cells.find(c=>c.district==='midtown'&&c.city&&!c.special&&c.cx>0); const y=__sq.city.terrain.h(c.cx-40,c.cz+41); return {pos:[c.cx-30, y+3.2, c.cz+44], look:[c.cx+10, y+3.5, c.cz+36]}; })()",
}
names = sys.argv[1:] or list(VIEWS)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 1280, 'height': 720}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text[:300]) if m.type == 'error' else None)
    pg.goto('file:///home/claude/simquad/dist/index.html'); pg.wait_for_timeout(6000)
    for n in names:
        if VIEWS[n] is None:
            pg.wait_for_timeout(500); pg.screenshot(path=f'/tmp/sq/look-{n}.png'); continue
        v = pg.evaluate(VIEWS[n])
        pg.evaluate("v => { __sq.viewAt(v.pos, v.look); }", v)
        pg.wait_for_timeout(3500)
        pg.screenshot(path=f'/tmp/sq/look-{n}.png')
    print('errors', errs[:6])
    b.close()
