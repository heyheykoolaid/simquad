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

// ---- the mapping. A radio shows up as a USB joystick whose axes are its channels (CH1 = axis 0 …); a gamepad has axes and
// buttons. Every function the game needs is bound to a source the player picks: a channel or a button, inverted or not,
// with a deadband, and for switches which positions count as on. Channels can be calibrated (endpoints and centre).
// Mappings are kept per device, so each radio or gamepad remembers its own.
const AX4 = ['thr', 'yaw', 'pitch', 'roll'];
const AX_NAMES = { thr: 'Throttle', yaw: 'Yaw', pitch: 'Pitch', roll: 'Roll' };
const SWITCHES = ['arm', 'mode', 'hook', 'cam', 'reset'];
const SWITCH_NAMES = { arm: 'Arm', mode: 'Flight mode', hook: 'Hook release', cam: 'Camera', reset: 'Reset to start' };
const FLIGHT_MODES = ['acro', 'angle', 'assist'];
const ACTS = { high: 'when high', notLow: 'when mid or high', low: 'when low', notHigh: 'when mid or low' };
const radioDefaults = () => ({
  device: null,
  // AETR, EdgeTX's default channel order: CH1 roll, CH2 pitch, CH3 throttle, CH4 yaw; CH5 arm, CH6 mode, CH7 hook, CH8 winch
  ch: { thr: { i: 2, inv: false, dead: 0, lin: true }, yaw: { i: 3, inv: false, dead: 0.01 }, pitch: { i: 1, inv: false, dead: 0.01 }, roll: { i: 0, inv: false, dead: 0.01 } },
  sw: {
    arm: { src: 'axis', i: 4, inv: false, act: 'high' },
    mode: { src: 'axis', i: 5, inv: false, pos: ['acro', 'angle', 'assist'] },
    hook: { src: 'axis', i: 6, inv: false, act: 'high' },
    cam: { src: 'none' },
    reset: { src: 'none' }
  },
  winch: { kind: 'switch3', i: 7, inv: false, dead: 0.1, up: { src: 'none' }, down: { src: 'none' } },
  cal: {},
  thrCentered: false
});
const gamepadDefaults = () => ({
  device: null,
  ch: { thr: { i: 1, inv: true, dead: 0.08, lin: true }, yaw: { i: 0, inv: false, dead: 0.08 }, pitch: { i: 3, inv: true, dead: 0.08 }, roll: { i: 2, inv: false, dead: 0.08 } },
  sw: {
    arm: { src: 'button', i: 9, act: 'toggle' },
    mode: { src: 'button', i: 8 },
    hook: { src: 'button', i: 0, act: 'press' },
    cam: { src: 'button', i: 3, act: 'press' },
    reset: { src: 'button', i: 1, act: 'press' }
  },
  winch: { kind: 'two', i: 7, inv: false, dead: 0.1, up: { src: 'button', i: 5, act: 'press' }, down: { src: 'button', i: 4, act: 'press' } },
  cal: {},
  thrCentered: true
});
const DEFAULT_INPUT = { mode: 'keyboard', radio: radioDefaults(), gamepad: gamepadDefaults(), profiles: {} };
function loadInput() {
  const d = JSON.parse(JSON.stringify(DEFAULT_INPUT)),
    s = store.get('input2', null);
  if (!s) return d;
  const merge = (def, v) => ({ ...def, ...(v || {}), ch: { ...def.ch, ...((v || {}).ch || {}) }, sw: { ...def.sw, ...((v || {}).sw || {}) }, winch: { ...def.winch, ...((v || {}).winch || {}) }, cal: { ...((v || {}).cal || {}) } });
  return { ...d, ...s, radio: merge(d.radio, s.radio), gamepad: merge(d.gamepad, s.gamepad), profiles: s.profiles || {} };
}
let inputCfg = loadInput();
const saveInput = () => {
  // keep a copy per device too
  for (const k of ['radio', 'gamepad']) if (inputCfg[k].device) inputCfg.profiles[inputCfg[k].device] = JSON.parse(JSON.stringify(inputCfg[k]));
  store.set('input2', inputCfg);
};
// a device we have a mapping for: use it
function useProfile(kind, id) {
  const pr = inputCfg.profiles[id];
  if (pr) inputCfg[kind] = JSON.parse(JSON.stringify(pr));
  else if (inputCfg[kind].device && inputCfg[kind].device !== id) inputCfg[kind] = kind === 'radio' ? radioDefaults() : gamepadDefaults();
  inputCfg[kind].device = id;
}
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
  if (inputCfg.mode === 'keyboard' || inputCfg.mode === 'touch' || (inputCfg.mode === d.kind && inputCfg[d.kind].device !== e.gamepad.id)) {
    inputCfg.mode = d.kind;
    useProfile(d.kind, e.gamepad.id);
    saveInput();
    toast(`${d.kind === 'radio' ? '📡 Radio' : '🎮 Gamepad'} connected: ${d.name}`);
  }
});
// a channel's value, -1..1, through its calibration (endpoints and centre) if it has one
function rawChan(pad, i, lin) {
  if (!pad || pad.axes[i] === undefined) return 0;
  let v = pad.axes[i];
  const c = (inputCfg[inputCfg.mode] || {}).cal?.[i];
  if (c && c.max - c.min > 0.2) {
    if (lin) v = ((v - c.min) / (c.max - c.min)) * 2 - 1;
    else v = v >= c.mid ? (v - c.mid) / (c.max - c.mid || 1) : (v - c.mid) / (c.mid - c.min || 1);
  }
  return Math.max(-1, Math.min(1, v));
}
// a stick binding → -1..1 (throttle: linear end to end), inverted, with its deadband taken out of the middle
function axisVal(pad, b) {
  if (!pad || !b) return 0;
  let v = rawChan(pad, b.i, b.lin);
  if (b.inv) v = -v;
  const dz = b.dead || 0;
  if (!b.lin && dz) v = Math.abs(v) < dz ? 0 : Math.sign(v) * ((Math.abs(v) - dz) / (1 - dz));
  return v;
}
// a switch binding → true / false (or, for a 3-position channel asked for its position, 0 / 1 / 2)
function switchVal(pad, s, pos3) {
  if (!pad || !s || s.src === 'none' || s.i === undefined) return null;
  if (s.src === 'button') return !!(pad.buttons[s.i] && pad.buttons[s.i].pressed);
  if (pad.axes[s.i] === undefined) return null;
  let v = rawChan(pad, s.i);
  if (s.inv) v = -v;
  if (pos3) return v < -0.33 ? 0 : v > 0.33 ? 2 : 1;
  return { high: v > 0.5, notLow: v > -0.5, low: v < -0.5, notHigh: v < 0.5 }[s.act || 'high'];
}
// the winch: a 3-position switch (low = up, high = down), a slider or knob (centre = stop), or two switches / buttons
function winchVal(pad, W) {
  if (!pad || !W) return 0;
  if (W.kind === 'switch3') {
    if (pad.axes[W.i] === undefined) return 0;
    const p = switchVal(pad, { src: 'axis', i: W.i, inv: W.inv }, true);
    return p === 0 ? -1 : p === 2 ? 1 : 0;
  }
  if (W.kind === 'slider') return axisVal(pad, { i: W.i, inv: W.inv, dead: W.dead || 0.1 });
  return (switchVal(pad, W.down) ? 1 : 0) - (switchVal(pad, W.up) ? 1 : 0);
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
  const pad = P && P.ch ? readPad() : null;
  if (pad) {
    const A = P.ch;
    const t = axisVal(pad, A.thr);
    out.thr = Math.max(0, Math.min(1, (t + 1) / 2));
    out.yaw = axisVal(pad, A.yaw);
    out.pitch = axisVal(pad, A.pitch);
    out.roll = axisVal(pad, A.roll);
    const sw = P.sw || {};
    const edge = k => {
      const v = switchVal(pad, sw[k]);
      const was = prevSw[k];
      prevSw[k] = v;
      return !!v && !was;
    };
    if (sw.arm && sw.arm.src !== 'none') {
      if (sw.arm.src === 'button' && sw.arm.act === 'toggle') {
        if (edge('arm')) padToggles.arm = !padToggles.arm;
        out.arm = padToggles.arm;
      } else out.arm = !!switchVal(pad, sw.arm);
    }
    if (sw.mode && sw.mode.src === 'button') {
      if (edge('mode')) out.modeNext = true;
    } else if (sw.mode && sw.mode.src === 'axis') {
      const p = switchVal(pad, sw.mode, true);
      const m = p === null ? null : (sw.mode.pos || FLIGHT_MODES)[p];
      out.mode = m && m !== 'none' ? FLIGHT_MODES.indexOf(m) : null;
    }
    out.hook = edge('hook');
    out.cam = edge('cam');
    out.reset = edge('reset');
    out.winch = winchVal(pad, P.winch);
    out.thrCentered = !!P.thrCentered;
    // the keyboard still works beside a radio or gamepad: camera, hook, winch, flight mode
    if (takeKey('KeyC')) out.cam = true;
    if (takeKey('KeyH')) out.hook = true;
    if (takeKey('KeyM')) out.modeNext = true;
    if (!out.winch) out.winch = (keys.KeyF ? 1 : 0) - (keys.KeyR ? 1 : 0);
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
