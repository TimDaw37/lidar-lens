// The fast-upgrade worker (config swFast:true, gb/make_sw.mjs) is on live-test only: production's worker must not carry it,
// and the live-test worker must claim at once, run the old-cache clean-ups in the background and parse.
// Usage: node tests/sw-fast-upgrade.mjs
import fs from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';
import makeSW from '../gb/make_sw.mjs';
const prod=makeSW('gb/config.js'),lt=makeSW('gb/config-live-test.js');
assert(!prod.includes('Fast upgrade'),'production worker must not carry the fast-upgrade block yet');
assert(prod.includes("self.addEventListener('activate', e => e.waitUntil(caches.keys()"),'production keeps its own activate handlers');
for(const [n,s] of [['production',prod],['live-test',lt]])new vm.Script(s,{filename:n+'/live-sw.js'});
assert(lt.includes('Fast upgrade'));
assert.equal(lt.split("__addEL('activate', e => e.waitUntil(self.clients.claim()))").length,2,'one claim-only activate handler');
assert(lt.includes('setTimeout(__clean, 3000)'),'clean-ups run in the background after the first screen');
assert(lt.includes('trimT[name] = setTimeout(() => { trimT[name] = 0;'),'trim is throttled');
assert(lt.includes('const touched = new Map()'),'cache hits are re-stored at most once an hour');
// the production config must not carry the flag or the self-heal block until Tim says make it live
const pc=fs.readFileSync('gb/config.js','utf8'),lc=fs.readFileSync('gb/config-live-test.js','utf8');
assert(!/swFast/.test(pc)&&!/lens-selfheal/.test(pc),'production config unchanged');
assert(/\n\s*swFast\s*:\s*true/.test(lc)&&lc.includes('lens-selfheal-at')&&lc.includes('?reset=1'),'live-test config has the flag and the self-heal block');
console.log('fast-upgrade worker: live-test only, production unchanged');
