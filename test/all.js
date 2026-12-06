// npm test: every Node suite (the browser checks are test/browser.py and test/jobflight.py)
const { execFileSync } = require('child_process');
let failed = 0;
for (const f of ['flight.js', 'sling.js', 'city.js', 'demolition.js']) {
  try {
    process.stdout.write(execFileSync(process.execPath, [require('path').join(__dirname, f)]).toString());
  } catch (e) {
    process.stdout.write((e.stdout || '').toString());
    failed++;
  }
}
console.log(failed ? `\n${failed} suite(s) failed` : '\nall suites passed');
if (failed) process.exitCode = 1;
