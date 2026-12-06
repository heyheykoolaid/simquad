# The radio mapping screen with a fake EdgeTX radio: channels show live, remapping and inverting work, the 3-position
# mode switch picks modes, the winch reads, calibration takes, and a second radio keeps its own mapping.
# python3 test/radio.py
import json
from playwright.sync_api import sync_playwright
FAKE = r"""
window.__pad = { id: 'RadioMaster TX16S Joystick (Vendor: 1209 Product: 4f54)', index: 0, connected: true, mapping: '', timestamp: 0,
  axes: [0, 0, -1, 0, -1, -1, -1, 0], buttons: Array.from({ length: 24 }, () => ({ pressed: false, value: 0 })) };
Object.defineProperty(navigator, 'getGamepads', { value: () => [window.__pad] });
"""
ok = 0; n = 0
def check(name, cond, extra=''):
    global ok, n
    n += 1; ok += bool(cond)
    print(('✓ ' if cond else '✗ ') + name + ('  ' + str(extra) if extra != '' else ''))
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 1280, 'height': 900}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.add_init_script(FAKE)
    pg.goto('file:///home/claude/simquad/dist/index.html'); pg.wait_for_timeout(3500)
    pg.evaluate("window.dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: window.__pad }))")
    pg.click('#bSetup'); pg.wait_for_timeout(800)
    ctl = lambda: json.loads(pg.evaluate("JSON.stringify(readControls(0.016))"))
    pg.evaluate("__pad.axes = [0.5, -0.25, 0.0, 0.1, 1, 1, -1, -1]")
    c = ctl()
    check('reads sticks in AETR order', abs(c['roll'] - 0.5) < 0.02 and abs(c['thr'] - 0.5) < 0.01 and c['pitch'] < -0.2, c)
    check('arm on CH5 high, mode CH6 high = assist', c['arm'] is True and c['mode'] == 2)
    check('winch CH8 low reels in', c['winch'] == -1)
    pg.wait_for_timeout(500)
    pg.screenshot(path='/tmp/sq/radio-setup.png', full_page=True)
    # remap roll to CH4 and invert it; arm to "when low"; mode positions: high → angle
    pg.select_option('select[data-ch=roll]', 'axis:3'); pg.wait_for_timeout(200)
    pg.check('input[data-inv=roll]'); pg.wait_for_timeout(100)
    pg.select_option('select[data-act=arm]', 'low')
    pg.select_option('select[data-pos="2"]', 'angle')
    c = ctl()
    check('roll remapped to CH4 and inverted', abs(c['roll'] + 0.1) < 0.03, c['roll'])
    check('arm now on when low', c['arm'] is False)
    check('mode switch high now angle', c['mode'] == 1)
    # winch as a slider on CH8
    pg.select_option('select[data-wk]', 'slider'); pg.wait_for_timeout(200)
    pg.evaluate("__pad.axes[7] = 0.6"); c = ctl()
    check('winch slider pays out in proportion', 0.4 < c['winch'] < 0.7, c['winch'])
    # hook on a button
    pg.select_option('select[data-sw=hook]', 'button:3'); pg.wait_for_timeout(200)
    pg.evaluate("__pad.buttons[3] = { pressed: true, value: 1 }")
    check('hook on button 4', pg.evaluate("switchVal(readPad(), inputCfg.radio.sw.hook)") is True and pg.evaluate("inputCfg.radio.sw.hook.i") == 3)
    # calibration: a radio whose throttle only reaches -0.8 .. 0.8
    pg.click('#calGo'); pg.wait_for_timeout(200)
    for v in [-0.8, 0.8, 0]:
        pg.evaluate(f"__pad.axes[2] = {v}"); pg.wait_for_timeout(150)
    pg.click('#calDone'); pg.wait_for_timeout(200)
    pg.evaluate("__pad.axes[2] = 0.8"); c = ctl()
    check('calibration stretches a short throttle to full', c['thr'] > 0.98, c['thr'])
    # saved, and kept per device
    saved = json.loads(pg.evaluate("localStorage.getItem('simquad.input2')"))
    check('mapping saved for this radio', 'RadioMaster TX16S Joystick (Vendor: 1209 Product: 4f54)' in saved['profiles'])
    pg.evaluate("__pad = Object.assign({}, __pad, { id: 'Jumper T-Pro Joystick (Vendor: 1209 Product: 4f54)' }); window.dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: __pad }))")
    pg.wait_for_timeout(300)
    check('a different radio starts from the default mapping', pg.evaluate("inputCfg.radio.ch.roll.i") == 0 and not pg.evaluate("inputCfg.radio.ch.roll.inv"))
    pg.evaluate("__pad = Object.assign({}, __pad, { id: 'RadioMaster TX16S Joystick (Vendor: 1209 Product: 4f54)' }); window.dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: __pad }))")
    pg.wait_for_timeout(300)
    check('the first radio gets its own mapping back', pg.evaluate("inputCfg.radio.ch.roll.i") == 3 and pg.evaluate("inputCfg.radio.ch.roll.inv"))
    check('no page errors', not errs, errs[:2])
    b.close()
print(f'\n{ok}/{n} radio checks')
