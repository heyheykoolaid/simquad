// Copies Open Pro Whooper's radio / gamepad detection (USB ids, name hints, describePad) into src/input-detect.js.
// node tools/extract-input.js <openprowhooper/src/input.js>
const fs = require('fs');
const s = fs.readFileSync(process.argv[2], 'utf8');
const a = s.indexOf('// ---- device identification'), b = s.indexOf('const allPads');
if (a < 0 || b < 0) throw new Error('markers not found');
fs.writeFileSync(__dirname + '/../src/input-detect.js', '// From Open Pro Whooper src/input.js (tools/extract-input.js): which pad is a radio, which a gamepad\n' + s.slice(a, b));
console.log('ok');
