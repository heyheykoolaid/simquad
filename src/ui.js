// ============================================================ menus: title, controls (radio setup), settings, pause
let setupOpen = false;
function openTitle() {
  clearJob();
  setMode('menu');
  showPanel('title');
  $('titleMoney').textContent = fmtMoney(money);
  refreshDevice();
}
function refreshDevice() {
  const pads = allPads().map(describePad);
  const el = $('device');
  const cur = inputCfg.mode;
  const found = pads.find(p => p.kind === cur) || pads[0];
  if (padsBlocked) {
    el.innerHTML = '⚠ This page is embedded where radios and gamepads are blocked. To fly with your radio, open the downloaded <b>sim-quad-game.html</b> file in Chrome or Edge.';
    return;
  }
  el.innerHTML = found
    ? `${found.kind === 'radio' ? '📡' : '🎮'} <b>${found.name}</b> <span class="dim">${found.firmware || ''}</span>`
    : touch.on
      ? '📱 Touch controls'
      : '⌨️ Keyboard. Plug in your radio (USB joystick mode) and press any switch';
}
setInterval(() => mode === 'menu' && refreshDevice(), 1500);

// ---- controls: pick the device, see every axis live, learn each stick and switch
function openSetup() {
  setupOpen = true;
  showPanel('setup');
  renderSetup();
}
function closeSetup() {
  setupOpen = false;
  saveInput();
  if (drone && job) setMode('fly');
  else openTitle();
}
// calibration: sticks centred when it starts (the centre), then every stick and slider moved to both ends
const calib = { on: false, min: [], max: [], mid: [] };
function startCalib() {
  const pad = readPad();
  if (!pad) return toast('No radio or gamepad found');
  calib.on = true;
  calib.mid = [...pad.axes];
  calib.min = [...pad.axes];
  calib.max = [...pad.axes];
  renderSetup();
}
function finishCalib() {
  const P = inputCfg[inputCfg.mode];
  P.cal = {};
  calib.mid.forEach((m, i) => {
    if (calib.max[i] - calib.min[i] > 0.4) P.cal[i] = { min: calib.min[i], max: calib.max[i], mid: Math.max(calib.min[i], Math.min(calib.max[i], m)) };
  });
  calib.on = false;
  saveInput();
  toast(`Calibrated ${Object.keys(P.cal).length} channels`);
  renderSetup();
}
const chName = i => `CH${i + 1}`;
function sourceOptions(cur, nAx, nBt, withNone = true, axesOnly = false) {
  let o = withNone ? `<option value="none" ${!cur || cur.src === 'none' ? 'selected' : ''}>None</option>` : '';
  for (let i = 0; i < nAx; i++) o += `<option value="axis:${i}" ${cur && cur.src !== 'button' && cur.src !== 'none' && cur.i === i ? 'selected' : ''}>${chName(i)}${inputCfg.mode === 'gamepad' ? ` (axis ${i})` : ''}</option>`;
  if (!axesOnly) for (let i = 0; i < nBt; i++) o += `<option value="button:${i}" ${cur && cur.src === 'button' && cur.i === i ? 'selected' : ''}>Button ${i + 1}</option>`;
  return o;
}
const parseSrc = v => (v === 'none' ? { src: 'none' } : { src: v.split(':')[0], i: +v.split(':')[1] });
function renderSetup() {
  const P = inputCfg[inputCfg.mode];
  $('devMode').innerHTML = ['radio', 'gamepad', 'keyboard', 'touch']
    .map(m => `<button class="${inputCfg.mode === m ? 'sel' : ''}" data-m="${m}">${{ radio: '📡 Radio', gamepad: '🎮 Gamepad', keyboard: '⌨️ Keyboard', touch: '📱 Touch' }[m]}</button>`)
    .join('');
  for (const b of $('devMode').querySelectorAll('button'))
    b.onclick = () => {
      inputCfg.mode = b.dataset.m;
      saveInput();
      renderSetup();
    };
  const box = $('setupBody');
  if (padsBlocked && (inputCfg.mode === 'radio' || inputCfg.mode === 'gamepad')) {
    box.innerHTML = '<p>Radios and gamepads are blocked where this page is embedded. Open the game on its own page (the downloaded file, or GitHub Pages) in Chrome or Edge to fly with your radio.</p>';
    return;
  }
  if (!P || !P.ch) {
    box.innerHTML =
      inputCfg.mode === 'keyboard'
        ? `<div class="keys"><div><b>W / S</b> throttle (assist: climb / descend)</div><div><b>Arrows</b> pitch and roll</div><div><b>A / D</b> yaw</div><div><b>Space</b> arm / disarm</div><div><b>M</b> flight mode</div><div><b>H</b> hook release</div><div><b>R / F</b> winch up / down</div><div><b>C</b> camera</div><div><b>J</b> job board · <b>N</b> minimap · <b>Enter</b> reset · <b>Esc</b> pause</div></div>`
        : `<p>Left stick: climb (assist) or throttle, and yaw. Right stick: pitch and roll. Buttons along the bottom: arm, mode, hook, winch and camera.</p>`;
    return;
  }
  const pad = readPad();
  const nAx = Math.max(8, pad ? pad.axes.length : 0),
    nBt = pad ? pad.buttons.length : 16;
  const dev = pad ? describePad(pad) : null;
  const deadOpts = cur => [0, 0.01, 0.02, 0.05, 0.08, 0.12].map(v => `<option value="${v}" ${Math.abs((cur || 0) - v) < 1e-6 ? 'selected' : ''}>${Math.round(v * 100)}%</option>`).join('');
  const sticks = AX4.map(
    k => `<div class="maprow"><span class="fn">${AX_NAMES[k]}</span>
      <select data-ch="${k}">${sourceOptions(P.ch[k], nAx, 0, false, true)}</select>
      <label><input type="checkbox" data-inv="${k}" ${P.ch[k].inv ? 'checked' : ''}> Invert</label>
      ${k === 'thr' ? '<span class="dim">—</span>' : `<select data-dead="${k}" title="Deadband">${deadOpts(P.ch[k].dead)}</select>`}
      <canvas data-out="${k}" width="140" height="12"></canvas><button data-learn="${k}">Detect</button></div>`
  ).join('');
  const sws = SWITCHES.map(k => {
    const b = P.sw[k] || { src: 'none' };
    let extra = '';
    if (k === 'mode' && b.src === 'axis')
      extra = ['Low', 'Mid', 'High']
        .map((n, p) => `<label class="pos">${n} <select data-pos="${p}">${['acro', 'angle', 'assist', 'none'].map(m => `<option ${(b.pos || FLIGHT_MODES)[p] === m ? 'selected' : ''} value="${m}">${m === 'none' ? '—' : m[0].toUpperCase() + m.slice(1)}</option>`).join('')}</select></label>`)
        .join('');
    else if (k === 'mode' && b.src === 'button') extra = '<span class="dim">each press: next mode</span>';
    else if (b.src === 'axis') extra = `<select data-act="${k}">${Object.entries(ACTS).map(([v, t]) => `<option value="${v}" ${(b.act || 'high') === v ? 'selected' : ''}>On ${t}</option>`).join('')}</select>`;
    else if (b.src === 'button' && k === 'arm') extra = `<select data-act="${k}"><option value="toggle" ${b.act === 'toggle' ? 'selected' : ''}>Press to toggle</option><option value="press" ${b.act !== 'toggle' ? 'selected' : ''}>Armed while held</option></select>`;
    return `<div class="maprow"><span class="fn">${SWITCH_NAMES[k]}</span><select data-sw="${k}">${sourceOptions(b, nAx, nBt)}</select>
      ${b.src === 'axis' ? `<label><input type="checkbox" data-swinv="${k}" ${b.inv ? 'checked' : ''}> Invert</label>` : '<span></span>'}
      <span class="extra">${extra}</span><span class="swv" data-swv="${k}">–</span><button data-learnsw="${k}">Detect</button></div>`;
  }).join('');
  const W = P.winch;
  const winch = `<div class="maprow"><span class="fn">Winch</span>
      <select data-wk>${[['switch3', '3-position switch'], ['slider', 'Slider or knob'], ['two', 'Two switches or buttons']].map(([v, t]) => `<option value="${v}" ${W.kind === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
      ${
        W.kind === 'two'
          ? `<span class="extra">Up <select data-wsw="up">${sourceOptions(W.up, nAx, nBt)}</select> Down <select data-wsw="down">${sourceOptions(W.down, nAx, nBt)}</select></span>`
          : `<select data-wch>${sourceOptions({ src: 'axis', i: W.i }, nAx, 0, false, true)}</select><label><input type="checkbox" data-winv ${W.inv ? 'checked' : ''}> Invert</label><span class="dim">${W.kind === 'slider' ? 'centre = stop, up = reel in' : 'low = reel in, high = pay out'}</span>`
      }
      <span class="swv" data-swv="winch">–</span></div>`;
  box.innerHTML = `
    <div class="devline">${dev ? `${dev.kind === 'radio' ? '📡' : '🎮'} <b>${dev.name}</b> · ${pad.axes.length} channels, ${pad.buttons.length} buttons · this mapping is saved for this device` : 'Plug in and press any switch to see it here.'}</div>
    <h3>All channels</h3><div class="chgrid" id="chGrid"></div>
    <h3>Sticks</h3>${sticks}
    <div class="row2"><label><input type="checkbox" id="thrC" ${P.thrCentered ? 'checked' : ''}> Throttle stick springs to centre (gamepads)</label></div>
    <h3>Switches</h3>${sws}${winch}
    <div class="btns left">
      ${calib.on ? '<button id="calDone" class="sel">Finish calibration</button><span class="dim">Move every stick, slider and switch to both ends, then finish.</span>' : '<button id="calGo">Calibrate channels</button>'}
      <button id="preAETR">Order AETR</button><button id="preTAER">Order TAER</button><button id="preReset">Reset this device</button>
    </div>
    <p class="dim">Pick a channel for each function, or press Detect and move the stick or flip the switch. Radios: set USB to Joystick (EdgeTX: SYS → USB). Stick mode (1/2) is set on the radio; here you set which channel does what.</p>`;
  // wiring
  const q = sel => box.querySelectorAll(sel);
  const changed = () => {
    saveInput();
    renderSetup();
  };
  for (const e of q('[data-ch]'))
    e.onchange = () => {
      P.ch[e.dataset.ch].i = parseSrc(e.value).i;
      changed();
    };
  for (const e of q('[data-inv]'))
    e.onchange = () => {
      P.ch[e.dataset.inv].inv = e.checked;
      saveInput();
    };
  for (const e of q('[data-dead]'))
    e.onchange = () => {
      P.ch[e.dataset.dead].dead = +e.value;
      saveInput();
    };
  for (const e of q('[data-sw]'))
    e.onchange = () => {
      const k = e.dataset.sw,
        src = parseSrc(e.value);
      P.sw[k] = { ...src, inv: false, act: src.src === 'button' ? (k === 'arm' ? 'toggle' : 'press') : 'high', pos: P.sw[k] && P.sw[k].pos };
      changed();
    };
  for (const e of q('[data-swinv]'))
    e.onchange = () => {
      P.sw[e.dataset.swinv].inv = e.checked;
      saveInput();
    };
  for (const e of q('[data-act]'))
    e.onchange = () => {
      P.sw[e.dataset.act].act = e.value;
      saveInput();
    };
  for (const e of q('[data-pos]'))
    e.onchange = () => {
      const pos = [...(P.sw.mode.pos || FLIGHT_MODES)];
      pos[+e.dataset.pos] = e.value;
      P.sw.mode.pos = pos;
      saveInput();
    };
  const wk = box.querySelector('[data-wk]');
  wk.onchange = () => {
    W.kind = wk.value;
    changed();
  };
  const wch = box.querySelector('[data-wch]');
  if (wch)
    wch.onchange = () => {
      W.i = parseSrc(wch.value).i;
      saveInput();
    };
  const winv = box.querySelector('[data-winv]');
  if (winv)
    winv.onchange = () => {
      W.inv = winv.checked;
      saveInput();
    };
  for (const e of q('[data-wsw]'))
    e.onchange = () => {
      W[e.dataset.wsw] = { ...parseSrc(e.value), act: 'high' };
      saveInput();
    };
  $('thrC').onchange = () => {
    P.thrCentered = $('thrC').checked;
    saveInput();
  };
  for (const b of q('[data-learn]'))
    b.onclick = () => {
      b.textContent = 'Move it…';
      startLearn(b.dataset.learn, r => {
        if (r && r.type === 'axis') {
          P.ch[b.dataset.learn].i = r.i;
          P.ch[b.dataset.learn].inv = r.v < 0 && b.dataset.learn !== 'thr';
          saveInput();
        }
        renderSetup();
      });
    };
  for (const b of q('[data-learnsw]'))
    b.onclick = () => {
      b.textContent = 'Flip it…';
      const k = b.dataset.learnsw;
      startLearn(k, (r, pad) => {
        if (r) {
          if (r.type === 'axis') {
            const v = pad.axes[r.i];
            P.sw[k] = { src: 'axis', i: r.i, inv: false, act: v > 0 ? 'high' : 'low', pos: P.sw[k] && P.sw[k].pos };
          } else P.sw[k] = { src: 'button', i: r.i, act: k === 'arm' && inputCfg.mode === 'gamepad' ? 'toggle' : 'press' };
          saveInput();
        }
        renderSetup();
      });
    };
  if ($('calGo')) $('calGo').onclick = startCalib;
  if ($('calDone')) $('calDone').onclick = finishCalib;
  const order = o => {
    Object.assign(P.ch.roll, { i: o.indexOf('A') });
    Object.assign(P.ch.pitch, { i: o.indexOf('E') });
    Object.assign(P.ch.thr, { i: o.indexOf('T') });
    Object.assign(P.ch.yaw, { i: o.indexOf('R') });
    changed();
  };
  $('preAETR').onclick = () => order('AETR');
  $('preTAER').onclick = () => order('TAER');
  $('preReset').onclick = () => {
    const dev = P.device;
    inputCfg[inputCfg.mode] = inputCfg.mode === 'radio' ? radioDefaults() : gamepadDefaults();
    inputCfg[inputCfg.mode].device = dev;
    changed();
  };
}
function drawSetup() {
  const P = inputCfg[inputCfg.mode];
  if (!P || !P.ch) return;
  const pad = readPad();
  if (calib.on && pad)
    pad.axes.forEach((v, i) => {
      calib.min[i] = Math.min(calib.min[i] ?? v, v);
      calib.max[i] = Math.max(calib.max[i] ?? v, v);
    });
  const bar = (c, v, lin) => {
    const g = c.getContext('2d'),
      W = c.width,
      H = c.height;
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#2a2f36';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#ffd23f';
    const x = ((v + 1) / 2) * W;
    if (lin) g.fillRect(0, 2, x, H - 4);
    else g.fillRect(Math.min(x, W / 2), 2, Math.abs(x - W / 2), H - 4);
    g.fillStyle = '#fff';
    g.fillRect(x - 1, 0, 2, H);
  };
  for (const c of document.querySelectorAll('#setupBody canvas[data-out]')) bar(c, axisVal(pad, P.ch[c.dataset.out]), c.dataset.out === 'thr');
  for (const el of document.querySelectorAll('#setupBody [data-swv]')) {
    const k = el.dataset.swv;
    let v;
    if (k === 'winch') {
      const w = winchVal(pad, P.winch);
      v = w < -0.05 ? 'REEL IN' : w > 0.05 ? 'PAY OUT' : 'stop';
      el.className = 'swv' + (Math.abs(w) > 0.05 ? ' on' : '');
    } else if (k === 'mode' && P.sw.mode && P.sw.mode.src === 'axis') {
      const p = switchVal(pad, P.sw.mode, true);
      v = p === null ? '–' : ((P.sw.mode.pos || FLIGHT_MODES)[p] || '—').toUpperCase();
      el.className = 'swv on';
    } else {
      const s = switchVal(pad, P.sw[k]);
      v = s === null ? '–' : s ? 'ON' : 'off';
      el.className = 'swv' + (s ? ' on' : '');
    }
    el.textContent = v;
  }
  // every channel and button, live
  const grid = $('chGrid');
  if (grid && pad) {
    if (grid.childElementCount !== pad.axes.length + 1) {
      grid.innerHTML =
        pad.axes.map((_, i) => `<div class="chc"><span>${chName(i)}</span><canvas width="90" height="10" data-raw="${i}"></canvas></div>`).join('') +
        `<div class="chc btnrow" id="btnRow"></div>`;
    }
    for (const c of grid.querySelectorAll('canvas[data-raw]')) bar(c, rawChan(pad, +c.dataset.raw), false);
    $('btnRow').innerHTML = pad.buttons.map((b, i) => `<i class="${b.pressed ? 'on' : ''}" title="Button ${i + 1}">${i + 1}</i>`).join('');
  }
}

// ---- settings
function openSettings() {
  const lk = store.get('look', 'auto');
  const opt = (name, cur, list) => list.map(([v, t]) => `<button class="${cur === v ? 'sel' : ''}" data-set="${name}" data-v="${v}">${t}</button>`).join('');
  $('setBody').innerHTML = `
    <div class="setrow"><span>Camera look</span><div>${opt('look', lk, [['auto', 'Per craft'], ['clean', 'Clean'], ['analog', 'Analog'], ['hd', 'HD digital']])}</div></div>
    <div class="setrow"><span>Wind</span><div>${opt('wind', wind.level, [['calm', 'Calm'], ['breezy', 'Breezy'], ['windy', 'Windy']])}</div></div>
    <div class="setrow"><span>Shadows</span><div>${opt('shadows', String(gfx.shadows), [['true', 'On'], ['false', 'Off']])}</div></div>
    <div class="setrow"><span>Resolution</span><div>${opt('scale', String(gfx.scale), [['0.6', 'Fast'], ['0.8', 'Balanced'], ['1', 'Sharp']])}</div></div>
    <div class="setrow"><span>Courier camera tilt</span><div><input type="range" min="0" max="50" value="${(store.get('tune.courier', {}).camTilt ?? 25)}" data-tilt="courier"><b id="tiltV">${store.get('tune.courier', {}).camTilt ?? 25}°</b></div></div>
    <div class="setrow"><span>Start over</span><div><button data-reset="1">Reset money and the city</button></div></div>`;
  for (const b of $('setBody').querySelectorAll('[data-set]'))
    b.onclick = () => {
      const k = b.dataset.set,
        v = b.dataset.v;
      if (k === 'look') {
        store.set('look', v);
        LOOK.mode = v === 'auto' ? craft.look : v;
      }
      if (k === 'wind') {
        wind.level = v;
        store.set('wind', v);
      }
      if (k === 'shadows') {
        gfx.shadows = v === 'true';
        store.set('gfx.shadows', gfx.shadows);
        renderer.shadowMap.enabled = gfx.shadows;
        scene.traverse(o => o.material && (o.material.needsUpdate = true));
      }
      if (k === 'scale') {
        gfx.scale = +v;
        store.set('gfx.scale', gfx.scale);
        renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5) * gfx.scale);
        resize();
      }
      openSettings();
    };
  const tl = $('setBody').querySelector('[data-tilt]');
  tl.oninput = () => {
    const t = store.get('tune.courier', {});
    t.camTilt = +tl.value;
    store.set('tune.courier', t);
    $('tiltV').textContent = tl.value + '°';
    if (craftKey === 'courier') tune.camTilt = +tl.value;
  };
  $('setBody').querySelector('[data-reset]').onclick = e => {
    // no confirm(): sandboxed viewers block it. The first press asks, the second resets.
    if (!e.target.dataset.sure) {
      e.target.dataset.sure = '1';
      e.target.textContent = 'Press again: resets money and placed units';
      return;
    }
    store.set('money', 250);
    store.set('placed', []);
    store.set('demolished', false);
    location.reload();
  };
  showPanel('settings');
}

// ---- wiring
function wire() {
  $('bJobs').onclick = openJobs;
  $('bFreeC').onclick = () => freeFly('courier');
  $('bFreeW').onclick = () => freeFly('workhorse');
  $('bFreeX').onclick = () => freeFly('wrecker');
  $('bSetup').onclick = openSetup;
  $('bSettings').onclick = openSettings;
  $('setupDone').onclick = closeSetup;
  $('setDone').onclick = () => (drone && mode !== 'menu' ? showPanel('pause') : openTitle());
  $('jobsBack').onclick = openTitle;
  $('pResume').onclick = () => setMode('fly');
  $('pJobs').onclick = openJobs;
  $('pSetup').onclick = openSetup;
  $('pSettings').onclick = openSettings;
  $('pQuit').onclick = openTitle;
  $('hudJobs').onclick = () => (mode === 'fly' || mode === 'result') && openJobs();
  $('hudPause').onclick = () => {
    if (mode === 'fly') {
      showPanel('pause');
      mode = 'paused';
    }
  };
}

// ---- start
LOOK.pilotAt = city.depot.pilot;
resize();
setupTouch();
wire();
setCraft('courier');
restorePlaced();
openTitle();
requestAnimationFrame(frame);
// tests and screenshots: park a camera somewhere (menus hidden)
let viewCam = null;
function viewAt(pos, look) {
  viewCam = viewCam || new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.2, 12000);
  viewCam.position.set(...pos);
  viewCam.lookAt(...look);
  hidePanels();
}
window.__sq = { viewAt, SIMCFG, demoState, city, craft: () => craft, craftKey: () => craftKey, flightMode: () => flightMode, setFlightMode, wind, get drone() { return drone; }, get sling() { return sling; }, get job() { return job; }, startJob, freeFly, get mode() { return mode; }, setMode, traffic, world, loads: () => loads, camMode: m => (m ? (camMode = m) : camMode), siteCheck };
