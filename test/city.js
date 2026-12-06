// The city builds, has the places jobs need, and the terrain is sane. node test/city.js
require('../src/core.js');
require('../src/city.js');
const S = globalThis.Sim;
let ok = 0, n = 0;
const check = (name, pass, extra = '') => { n++; if (pass) ok++; console.log(`${pass ? '✓' : '✗'} ${name}${extra ? '  ' + extra : ''}`); };
const t0 = Date.now();
const C = globalThis.City.buildCity();
const ms = Date.now() - t0;
const byStyle = {};
for (const b of C.buildings) byStyle[b.style] = (byStyle[b.style] || 0) + 1;
console.log('built in', ms, 'ms;', C.prims.length, 'prims,', C.buildings.length, 'buildings', JSON.stringify(byStyle), C.roads.length, 'roads,', C.trees.length, 'trees,', C.roofs.length, 'job roofs');
check('builds quickly', ms < 2500, `${ms} ms`);
check('a varied city', Object.keys(byStyle).length >= 5 && C.buildings.length > 300);
const tallest = Math.max(...C.buildings.map(b => b.top - b.groundY));
check('a downtown skyline', tallest > 90, `tallest ${tallest.toFixed(0)} m`);
let hi = -1e9, lo = 1e9;
for (let x = -650; x <= 650; x += 25) for (let z = -650; z <= 650; z += 25) { const h = C.terrain.h(x, z); hi = Math.max(hi, h); lo = Math.min(lo, h); }
check('hills and water', hi > 50 && lo < -2, `terrain ${lo.toFixed(1)} to ${hi.toFixed(1)} m`);
check('bridges over the river', C.roads.filter(r => r.deck).length >= 2, `${C.roads.filter(r => r.deck).length} bridges`);
check('a depot with pads', C.depot && C.depot.pads.length === 2);
check('the renovation site with AC pads', C.site && C.site.pads.length === 3, C.site ? `roof at ${C.site.top.toFixed(1)} m` : '');
check('roofs for deliveries', C.roofs.length > 40);
const sp = C.spawn.pos;
check('the depot pad is on dry land', C.terrain.h(sp.x, sp.z) > 0.8, `${C.terrain.h(sp.x, sp.z).toFixed(2)} m`);
// nothing overlaps the depot pads
const near = C.prims.filter(p => p.kind === 'building' && C.depot.pads.some(q => q.x > p.aabb.min.x - 5 && q.x < p.aabb.max.x + 5 && q.z > p.aabb.min.z - 5 && q.z < p.aabb.max.z + 5));
check('depot pads are clear', near.length === 0);
console.log(`\n${ok}/${n} city checks`);
if (ok !== n) process.exitCode = 1;
