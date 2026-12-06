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
    box.innerHTML = '<p>Radios and gamepads are blocked where this page is embedded. Open the downloaded <b>sim-quad-game.html</b> file in Chrome or Edge to fly with your radio.</p>';
    return;
  }
  if (!P || !P.axes) {
    box.innerHTML =
      inputCfg.mode === 'keyboard'
        ? `<div class="keys"><div><b>W / S</b> throttle (assist: climb / descend)</div><div><b>Arrows</b> pitch and roll</div><div><b>A / D</b> yaw</div><div><b>Space</b> arm / disarm</div><div><b>M</b> flight mode</div><div><b>H</b> hook release</div><div><b>R / F</b> winch up / down</div><div><b>C</b> camera</div><div><b>J</b> job board · <b>N</b> minimap · <b>Enter</b> reset · <b>Esc</b> pause</div></div>`
        : `<p>Left stick: climb (assist) or throttle, and yaw. Right stick: pitch and roll. Buttons on the right edge: arm, mode, hook, winch and camera.</p>`;
    return;
  }
  const rows = AX4.map(
    k => `<div class="axrow"><span>${{ thr: 'Throttle', yaw: 'Yaw', pitch: 'Pitch', roll: 'Roll' }[k]}</span><canvas data-ax="${k}" width="160" height="14"></canvas>
      <span class="dim">axis ${P.axes[k].i}</span><button data-learn="${k}">Detect</button><label><input type="checkbox" data-inv="${k}" ${P.axes[k].inv ? 'checked' : ''}> invert</label></div>`
  ).join('');
  const sws = SWITCHES.map(k => {
    const s = P.sw[k];
    return `<div class="axrow"><span>${SWITCH_NAMES[k]}</span><span class="swv" data-sw="${k}">–</span><span class="dim">${s ? (s.type === 'axis' ? `axis ${s.i}${s.pos3 ? ' (3-pos)' : ''}` : `button ${s.i}`) : 'none'}</span><button data-learnsw="${k}">Detect</button></div>`;
  }).join('');
  box.innerHTML = `<h3>Sticks</h3>${rows}<h3>Switches</h3>${sws}<p class="dim">Detect: press it, then move that stick fully or flip that switch. For the throttle, move it from the bottom to the top. Radios: set the USB mode to Joystick (EdgeTX: SYS → USB). Mode 2 is assumed until you detect.</p><div class="allax" id="allAx"></div>`;
  for (const b of box.querySelectorAll('[data-learn]'))
    b.onclick = () => {
      b.textContent = 'Move it…';
      startLearn(b.dataset.learn, r => {
        if (r && r.type === 'axis') {
          P.axes[b.dataset.learn].i = r.i;
          P.axes[b.dataset.learn].inv = b.dataset.learn === 'pitch' || b.dataset.learn === 'thr' ? r.v < 0 : r.v < 0;
          saveInput();
        }
        renderSetup();
      });
    };
  for (const b of box.querySelectorAll('[data-inv]'))
    b.onchange = () => {
      P.axes[b.dataset.inv].inv = b.checked;
      saveInput();
    };
  for (const b of box.querySelectorAll('[data-learnsw]'))
    b.onclick = () => {
      b.textContent = 'Flip it…';
      const k = b.dataset.learnsw;
      startLearn(k, (r, pad) => {
        if (r) {
          if (r.type === 'axis') {
            const v = pad.axes[r.i];
            P.sw[k] = k === 'mode' ? { type: 'axis', i: r.i, th: 0, pos3: true } : k === 'winchUp' && v < 0 ? { type: 'axis', i: r.i, th: -0.5, below: true } : { type: 'axis', i: r.i, th: v > 0 ? 0.5 : -0.5, below: v < 0 };
          } else P.sw[k] = { type: 'button', i: r.i, toggle: k === 'arm' && inputCfg.mode === 'gamepad', toggle3: k === 'mode' && inputCfg.mode === 'gamepad' };
          saveInput();
        }
        renderSetup();
      });
    };
}
function drawSetup() {
  const P = inputCfg[inputCfg.mode];
  if (!P || !P.axes) return;
  const pad = readPad();
  for (const c of document.querySelectorAll('#setupBody canvas[data-ax]')) {
    const g = c.getContext('2d'),
      v = axisVal(pad, P.axes[c.dataset.ax]);
    g.clearRect(0, 0, c.width, c.height);
    g.fillStyle = '#2a2f36';
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#ffd23f';
    const x = ((v + 1) / 2) * c.width;
    g.fillRect(Math.min(x, c.width / 2), 2, Math.abs(x - c.width / 2), c.height - 4);
    g.fillStyle = '#fff';
    g.fillRect(x - 1, 0, 2, c.height);
  }
  for (const el of document.querySelectorAll('#setupBody [data-sw]')) {
    const v = switchVal(pad, P.sw[el.dataset.sw]);
    el.textContent = v === null ? '–' : typeof v === 'number' ? ['pos 1', 'pos 2', 'pos 3'][v] : v ? 'ON' : 'off';
    el.className = 'swv' + (v ? ' on' : '');
  }
  const all = $('allAx');
  if (all && pad) all.textContent = 'Raw axes: ' + pad.axes.map((a, i) => `${i}:${a.toFixed(2)}`).join('  ');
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
window.__sq = { SIMCFG, demoState, city, craft: () => craft, craftKey: () => craftKey, flightMode: () => flightMode, setFlightMode, wind, get drone() { return drone; }, get sling() { return sling; }, get job() { return job; }, startJob, freeFly, get mode() { return mode; }, setMode, traffic, world, loads: () => loads, camMode: m => (m ? (camMode = m) : camMode), siteCheck };
