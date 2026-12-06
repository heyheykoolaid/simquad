// Pulls Open Pro Whooper's flight core out of its sim.js into Sim Quad's src/core.js.
// node tools/extract-core.js <path to openprowhooper/src/sim.js>
const fs = require('fs'), path = require('path');
const L = fs.readFileSync(process.argv[2], 'utf8').split('\n');
const find = (re, from = 0) => { for (let i = from; i < L.length; i++) if (re.test(L[i])) return i; throw new Error('not found: ' + re); };
const iPlay = find(/MAP: the playground/), iPrimDist = find(/^  function primDist/), iDrone = find(/DRONE PHYSICS/), iTricks = find(/TRICK RECOGNITION/);
const iFeel = find(/^  const FEEL_KEYS = \{/), iFeelEnd = find(/^  \}; \/\/ see Drone.setParams/, iFeel);
const iBF = find(/Betaflight diff import/), iBFEnd = find(/^  const EVENT_TRICKS_DRAFT/);
const iHov = find(/^  function hoverInfo/), iHovEnd = find(/^  \}/, iHov);
const block = (a, b) => L.slice(a, b + 1).join('\n');
const primEnd = find(/^  \}/, iPrimDist);
const out = [
  '// Sim Quad flight core. Extracted from Open Pro Whooper src/sim.js by tools/extract-core.js; edit here from now on.',
  block(1, iPlay - 1),
  block(iPrimDist, primEnd),
  block(iFeel, iFeelEnd),
  block(iDrone, iTricks - 1),
  block(iBF, iBFEnd - 1),
  block(iHov, iHovEnd),
  `  root.Sim = { PARTS, PRESETS, defaultTune, buildDrone, fitParts, batteryFits, electronicsFit, Drone, FlightController, applyRate, throttleCurve,
    ocv, hoverInfo, staticStats, inflowRatio, importDiff, bfFilters, FEEL_KEYS, BROWNOUT, setShakeA, primDist, makeBox, makeCapsule, makeSphere,
    sphereVs, v3, add, sub, mul, dot, cross, len, norm, clamp, qrot, qinv, qaxis, qmul, qnorm, qconj, D2R, R2D, G, RHO };`,
  "})(typeof window !== 'undefined' ? window : globalThis);",
  ''
];
fs.writeFileSync(path.join(__dirname, '..', 'src', 'core.js'), '// Sim Quad flight core\n' + out.join('\n').replace(/^\/\/ Pro Whooper — simulation core.*\n/m, ''));
console.log('core.js lines:', out.join('\n').split('\n').length);
