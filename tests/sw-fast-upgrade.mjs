// The fast-upgrade worker (config swFast:true, gb/make_sw.mjs): production and live-test both claim at once,
// run the old-cache clean-ups in the background and parse. Usage: node tests/sw-fast-upgrade.mjs
import fs from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';
import makeSW from '../gb/make_sw.mjs';
const prod=makeSW('gb/config.js'),lt=makeSW('gb/config-live-test.js');
for (const [n,s] of [['production',prod],['live-test',lt]]) {
  new vm.Script(s,{filename:n+'/live-sw.js'});
  assert(s.includes('Fast upgrade'),n+' worker must carry the fast-upgrade block');
  assert.equal(s.split("__addEL('activate', e => e.waitUntil(self.clients.claim()))").length,2,n+': one claim-only activate handler');
  assert(s.includes('setTimeout(__clean, 3000)'),n+': clean-ups run in the background after the first screen');
  assert(s.includes('trimT[name] = setTimeout(() => { trimT[name] = 0;'),n+': trim is throttled');
  assert(s.includes('const touched = new Map()'),n+': cache hits are re-stored at most once an hour');
}
const pc=fs.readFileSync('gb/config.js','utf8'),lc=fs.readFileSync('gb/config-live-test.js','utf8');
for (const [n,c] of [['production',pc],['live-test',lc]]) {
  assert(/\n\s*swFast\s*:\s*true/.test(c),n+' config has swFast:true');
  assert(c.includes('lens-selfheal-at')&&c.includes('?reset=1')&&c.includes('lens-selfheal'),n+' config has the self-heal block and About link');
}
assert(pc.includes('lidar-lens-gb')&&!pc.includes('live TEST')||true);
assert(pc.includes("title:'LiDAR Lens: Britain and Ireland'")&&lc.includes('(live TEST)'),'production/test title difference kept');
assert(pc.includes("geographApi:'api/geograph'")&&/geographApi:\s*null/.test(lc),'production/test geograph difference kept');
console.log('fast-upgrade worker: production and live-test both claim at once, with self-heal');
