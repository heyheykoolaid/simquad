# Sim Quad

A modern Sim Copter with drones, flown with a real FPV radio, in the browser. Fly jobs across one living city: deliveries with a
5-inch courier, rooftop AC installs with a heavy lifter on a winch line, and demolition with a wrecking ball. The city
keeps what you build, and what you knock down.

**Play it:** https://heyheykoolaid.github.io/simquad/ (rebuilt from `main` on every push by `.github/workflows/pages.yml`)

## Play

```bash
python3 build.py      # → dist/index.html, one self-contained file (three.js inlined)
```

Open `dist/index.html` in Chrome or Edge. Plug your radio in as a USB joystick (EdgeTX: SYS → USB → Joystick) and open
**Controls and radio** to check or detect each stick and switch. Keyboard and touch work too.

| Control | Radio (default, AETR) | Keyboard |
|---|---|---|
| Sticks | CH1 roll, CH2 pitch, CH3 throttle, CH4 yaw | W/S throttle, arrows pitch/roll, A/D yaw |
| Arm | CH5 | Space |
| Flight mode: acro / angle / assist | CH6 (3-position) | M |
| Hook release | CH7 | H |
| Winch: reel in / pay out | CH8 (3-position) | R / F |
| Camera: FPV / chase / belly | assignable | C |
| Reset to start | assignable | Enter |
| Job board, minimap, pause | | J, N, Esc |

Everything is remappable in **Controls and radio**: pick any channel or button for each function (or press Detect and
move it), invert it, set stick deadbands, choose which switch positions count as on, set which flight mode each
position of the mode switch gives, and run the winch from a 3-position switch, a slider or knob, or two switches. AETR
and TAER presets, and a calibration that captures each channel's endpoints and centre. Each radio or gamepad keeps its
own mapping.

**Assist** (the heavy lifter's default) is a velocity hold: the right stick asks for a speed, the throttle stick's middle holds
height, and it holds position against the wind.

## How it's built

No framework. Pure-JS simulation that runs in Node for tests, plus a Three.js game assembled into one script by `build.py`.

| Path | What |
|---|---|
| `src/core.js` | Flight core extracted from Open Pro Whooper's `sim.js` (`tools/extract-core.js`, then `tools/patch-core.js`): parts, Betaflight rates, flight controller, 1 kHz drone physics, collision. Sim Quad adds parts for a 5-inch quad and a 12S heavy lifter, body sizes that scale with the frame, a motor solver for any motor size, per-motor current limits, terrain and wind. Edit it here from now on |
| `src/sling.js` | Rope, hook, winch and sling loads: a damped one-sided spring at 1 kHz, latching, wall bumps, touchdown speed |
| `src/city.js` | The seeded city: terrain (hills, river, sea), streets and bridges, districts, buildings, rooftops, trees, landmarks, the depot, the supply yard and the renovation site |
| `src/render.js` | Drawing the city (merged geometry per material, instancing, canvas textures), crafts and loads |
| `src/demolition.js` | Breakable structures (brick block, chimney, water tower): chunks that hold until hit hard or left unsupported, then fall as Rapier rigid bodies (`vendor/rapier3d-compat-0.21.0.js`, Apache-2.0) |
| `src/assist.js` | Assist mode: velocity hold with height hold, shared by the game and the tests |
| `src/game.js` | Crafts, wind, loads, traffic, jobs and pay, the renovation that finishes, the condemned lot |
| `src/input.js`, `src/input-detect.js` | Radio / gamepad / keyboard / touch; radio detection from Open Pro Whooper |
| `src/fpvlook.js` | Analog / HD camera look and range-based video breakup, from Open Pro Whooper |
| `src/loop.js`, `src/ui.js` | The frame loop, cameras, HUD, minimap, menus and radio setup |

## Test

```bash
npm test                     # flight, sling loads, city, demolition (incl. a wrecker knocking down a chimney)
python3 test/radio.py        # the radio mapping screen with a fake EdgeTX radio
python3 test/demoflight.py   # the wrecker flies the demolition job in the real page
python3 test/browser.py      # loads the page in headless Chrome, screenshots
python3 test/jobflight.py    # an autopilot flies both jobs end to end in the real page
```
