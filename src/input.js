// ============================================================ input: radio (USB joystick), gamepad, keyboard, touch
// Radio detection comes from Open Pro Whooper (input-detect.js). Each profile maps axes to the sticks and switches; Sim Quad
// adds hook release, winch and flight-mode switches. Assignments are learned by wiggling a stick or flipping a switch.
const keys = {};
const keyEdge = {};
addEventListener('keydown', e => {
  if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if (!keys[e.code]) keyEdge[e.code] = true;
  keys[e.code] = true;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  onKey && onKey(e);
});
addEventListener('keyup', e => (keys[e.code] = false));
const takeKey = c => {
  const v = !!keyEdge[c];
  keyEdge[c] = false;
  return v;
};

const AX4 = ['thr', 'yaw', 'pitch', 'roll'];
const SWITCHES = ['arm', 'mode', 'hook', 'winchUp', 'winchDown', 'cam'];
const SWITCH_NAMES = { arm: 'Arm', mode: 'Flight mode (acro / angle / assist)', hook: 'Hook release', winchUp: 'Winch up', winchDown: 'Winch down', cam: 'Camera' };
const defAxes = (thr, yaw, pitch, roll, invP, invT) => ({
  thr: { i: thr, inv: !!invT, min: -1, max: 1 },
  yaw: { i: yaw, inv: false, min: -1, max: 1 },
  pitch: { i: pitch, inv: !!invP, min: -1, max: 1 },
  roll: { i: roll, inv: false, min: -1, max: 1 }
});
const DEFAULT_INPUT = {
  mode: 'keyboard',
  radio: {
    device: null,
    axes: defAxes(2, 3, 1, 0, false, false),
    // EdgeTX's USB joystick sends channels 5-8 as axes 4-7 by default: arm on CH5, mode on CH6, hook on CH7, winch on CH8 (3-pos)
    sw: {
      arm: { type: 'axis', i: 4, th: 0.5 },
      mode: { type: 'axis', i: 5, th: 0, pos3: true },
      hook: { type: 'axis', i: 6, th: 0.5 },
      winchUp: { type: 'axis', i: 7, th: -0.5, below: true },
      winchDown: { type: 'axis', i: 7, th: 0.5 },
      cam: null
    },
    winchAxis: null, // a slider instead of switches: { i, inv }
    deadband: 0.005
  },
  gamepad: {
    device: null,
    axes: defAxes(1, 0, 3, 2, true, true),
    sw: {
      arm: { type: 'button', i: 9, toggle: true },
      mode: { type: 'button', i: 8, toggle3: true },
      hook: { type: 'button', i: 0 },
      winchUp: { type: 'button', i: 5 },
      winchDown: { type: 'button', i: 4 },
      cam: { type: 'button', i: 3 }
    },
    deadband: 0.08,
    thrCentered: true
  }
};
function loadInput() {
  const d = JSON.parse(JSON.stringify(DEFAULT_INPUT)),
    s = store.get('input', null);
  if (!s) return d;
  return { ...d, ...s, radio: { ...d.radio, ...(s.radio || {}), sw: { ...d.radio.sw, ...((s.radio || {}).sw || {}) } }, gamepad: { ...d.gamepad, ...(s.gamepad || {}), sw: { ...d.gamepad.sw, ...((s.gamepad || {}).sw || {}) } } };
}
let inputCfg = loadInput();
const saveInput = () => store.set('input', inputCfg);
/*INPUT_DETECT*/
// Some viewers (an embedded page such as the claude.ai artifact frame) forbid the Gamepad API: getGamepads throws.
// Ask once; if it is blocked, fall back to keyboard / touch and say so in the menus instead of throwing every frame.
let padsBlocked = false;
function allPads() {
  if (padsBlocked || !navigator.getGamepads) return [];
  try {
    return [...navigator.getGamepads()].filter(Boolean);
  } catch (e) {
    padsBlocked = true;
    if (inputCfg.mode === 'radio' || inputCfg.mode === 'gamepad') inputCfg.mode = touch.on ? 'touch' : 'keyboard';
    return [];
  }
}
function readPad(kind = inputCfg.mode) {
  const P = inputCfg[kind];
  if (!P) return null;
  const pads = allPads();
  return pads.find(p => p.id === P.device) || pads.find(p => describePad(p).kind === kind) || null;
}
// a radio or gamepad plugged in: switch to it (once per device)
addEventListener('gamepadconnected', e => {
  const d = describePad(e.gamepad);
  if (!d) return;
  if (inputCfg.mode === 'keyboard' || inputCfg.mode === 'touch') {
    inputCfg.mode = d.kind;
    inputCfg[d.kind].device = e.gamepad.id;
    saveInput();
    toast(`${d.kind === 'radio' ? '📡 Radio' : '🎮 Gamepad'} connected: ${d.name}`);
  }
});
function axisVal(pad, a) {
  if (!pad || !a || pad.axes[a.i] === undefined) return 0;
  let v = pad.axes[a.i];
  v = ((v - a.min) / (a.max - a.min || 1)) * 2 - 1;
  v = Math.max(-1, Math.min(1, v));
  return a.inv ? -v : v;
}
function switchVal(pad, s) {
  if (!pad || !s) return null;
  if (s.type === 'axis') {
    const v = pad.axes[s.i];
    if (v === undefined) return null;
    if (s.pos3) return v < -0.33 ? 0 : v > 0.33 ? 2 : 1;
    return s.below ? v < s.th : v > s.th;
  }
  return !!(pad.buttons[s.i] && pad.buttons[s.i].pressed);
}

// ---- touch: two virtual sticks (left: throttle / climb and yaw, right: pitch and roll) and a few buttons
const touch = { on: false, L: { x: 0, y: 0, id: null }, R: { x: 0, y: 0, id: null }, btn: {} };
function setupTouch() {
  const el = document.getElementById('touch');
  if (!el) return;
  touch.on = matchMedia('(pointer: coarse)').matches;
  el.classList.toggle('on', touch.on);
  if (touch.on && inputCfg.mode === 'keyboard') inputCfg.mode = 'touch';
  for (const side of ['L', 'R']) {
    const pad = el.querySelector('.stick.' + side),
      knob = pad.querySelector('.knob');
    const T = touch[side];
    const move = e => {
      const r = pad.getBoundingClientRect(),
        x = ((e.clientX - r.left) / r.width) * 2 - 1,
        y = ((e.clientY - r.top) / r.height) * 2 - 1;
      T.x = Math.max(-1, Math.min(1, x));
      T.y = Math.max(-1, Math.min(1, y));
      knob.style.left = 50 + T.x * 40 + '%';
      knob.style.top = 50 + T.y * 40 + '%';
    };
    pad.addEventListener('pointerdown', e => {
      T.id = e.pointerId;
      pad.setPointerCapture(e.pointerId);
      move(e);
    });
    pad.addEventListener('pointermove', e => T.id === e.pointerId && move(e));
    const up = e => {
      if (T.id !== e.pointerId) return;
      T.id = null;
      T.x = 0;
      T.y = 0; // both sticks spring to the middle: the left one is climb (assist), so the middle holds height
      knob.style.left = knob.style.top = '50%';
    };
    pad.addEventListener('pointerup', up);
    pad.addEventListener('pointercancel', up);
  }
  for (const b of el.querySelectorAll('[data-btn]')) {
    const k = b.dataset.btn;
    b.addEventListener('pointerdown', e => {
      e.preventDefault();
      touch.btn[k] = true;
      touch.btn[k + 'Edge'] = true;
    });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, () => (touch.btn[k] = false));
  }
}
const takeTouch = k => {
  const v = !!touch.btn[k + 'Edge'];
  touch.btn[k + 'Edge'] = false;
  return v;
};

// ---- the controls this frame. Returns sticks (thr 0..1, others -1..1) plus switch states and one-shot events.
const kbThr = { v: 0 };
let prevSw = {};
let padToggles = { arm: false, mode: null };
function readControls(dt) {
  const out = { thr: 0, yaw: 0, pitch: 0, roll: 0, arm: null, mode: null, hook: false, winch: 0, cam: false, source: inputCfg.mode, thrCentered: false };
  const P = inputCfg[inputCfg.mode];
  const pad = P && P.axes ? readPad() : null;
  if (pad) {
    const A = P.axes;
    const t = axisVal(pad, A.thr);
    out.thr = P.thrCentered ? Math.max(0, Math.min(1, (t + 1) / 2)) : (t + 1) / 2;
    out.yaw = axisVal(pad, A.yaw);
    out.pitch = axisVal(pad, A.pitch);
    out.roll = axisVal(pad, A.roll);
    for (const k of ['yaw', 'pitch', 'roll']) if (Math.abs(out[k]) < P.deadband) out[k] = 0;
    const sw = P.sw || {};
    const edge = k => {
      const v = switchVal(pad, sw[k]);
      const was = prevSw[k];
      prevSw[k] = v;
      return v && !was;
    };
    if (sw.arm) {
      if (sw.arm.toggle) {
        if (edge('arm')) padToggles.arm = !padToggles.arm;
        out.arm = padToggles.arm;
      } else out.arm = !!switchVal(pad, sw.arm);
    }
    if (sw.mode) {
      if (sw.mode.toggle3) {
        if (edge('mode')) out.modeNext = true;
      } else out.mode = switchVal(pad, sw.mode);
    }
    out.hook = edge('hook');
    if (P.winchAxis) out.winch = axisVal(pad, P.winchAxis);
    else out.winch = (switchVal(pad, sw.winchDown) ? 1 : 0) - (switchVal(pad, sw.winchUp) ? 1 : 0);
    out.cam = edge('cam');
    out.thrCentered = !!P.thrCentered;
  } else if (inputCfg.mode === 'touch' || touch.on) {
    out.source = 'touch';
    out.thr = Math.max(0, Math.min(1, 0.5 - touch.L.y * 0.5));
    out.yaw = touch.L.x;
    out.pitch = -touch.R.y;
    out.roll = touch.R.x;
    out.thrCentered = true;
    out.hook = takeTouch('hook');
    out.winch = (touch.btn.down ? 1 : 0) - (touch.btn.up ? 1 : 0);
    out.cam = takeTouch('cam');
    if (takeTouch('arm')) out.armToggle = true;
    if (takeTouch('mode')) out.modeNext = true;
  } else {
    // keyboard: W / S climb and descend (in assist the middle holds height; in acro and angle W / S move the throttle)
    out.source = 'keyboard';
    const up = keys.KeyW ? 1 : 0,
      dn = keys.KeyS ? 1 : 0;
    out.kbClimb = up - dn;
    kbThr.v = Math.max(0, Math.min(1, kbThr.v + (up - dn) * dt * 0.6));
    out.thr = kbThr.v;
    out.yaw = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    out.pitch = (keys.ArrowUp ? 1 : 0) - (keys.ArrowDown ? 1 : 0);
    out.roll = (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0);
    out.hook = takeKey('KeyH');
    out.winch = (keys.KeyF ? 1 : 0) - (keys.KeyR ? 1 : 0);
    out.cam = takeKey('KeyC');
    if (takeKey('Space')) out.armToggle = true;
    if (takeKey('KeyM')) out.modeNext = true;
  }
  return out;
}

// ---- learning an assignment: watch every axis and button for the biggest change
const learn = { on: null, base: null, cb: null };
function startLearn(what, cb) {
  const pad = readPad();
  if (!pad) {
    toast('No radio or gamepad found: plug it in and press a button');
    return;
  }
  learn.on = what;
  learn.base = { axes: [...pad.axes], buttons: pad.buttons.map(b => b.pressed) };
  learn.cb = cb;
  learn.t = performance.now();
}
function learnTick() {
  if (!learn.on) return;
  const pad = readPad();
  if (!pad) return;
  let best = null;
  pad.axes.forEach((v, i) => {
    const d = Math.abs(v - (learn.base.axes[i] ?? v));
    if (d > 0.5 && (!best || d > best.d)) best = { type: 'axis', i, d, v };
  });
  if (!best)
    pad.buttons.forEach((b, i) => {
      if (b.pressed && !learn.base.buttons[i]) best = { type: 'button', i, d: 1 };
    });
  if (best) {
    const what = learn.on,
      cb = learn.cb;
    learn.on = null;
    cb(best, pad);
  } else if (performance.now() - learn.t > 8000) {
    learn.on = null;
    toast('Nothing moved: try again');
    learn.cb && learn.cb(null);
  }
}
