// Builds the Great Britain live-mode service worker (live-sw.js) for a GB config. scripts/build_site.mjs calls it for any config in
// gb/, so the built site carries it (it used to be made by hand with gb/make_sw.py from files outside this repository).
// It is the England & Wales worker (site/live-sw.js) with its routes pointed at a country router, the GB relay, a new cache
// version, the Scotland live core (gb/worker/src/scot-core.mjs without its export line) in its own scope, the Scotland shell
// (gb/scot-shell.js) and the router (gb/gb-route.js, with the Scotland outline from the config). The live-test config gets the
// test relay and a "live TEST" header. Checked 10 Nov 2026: output is byte-identical to the live-sw.js served by production and
// live-test.
import fs from 'node:fs';import path from 'node:path';
// ewLow: zoom 8-12 tiles that cross the Scotland / England border get both pipelines (the Scottish overview and the England/Wales
// tile), each filling the other's empty pixels; other tiles go to the country under their centre as before (route1). Zoom 6-7 come from a
// small all-GB overview (gbov/), so the whole of GB on screen is a few dozen tiles, not hundreds of zoom 8 ones
const EWLOW=`
function straddles(z, x, y) { const n = 2 ** z; let s = 0; for (let j = 0; j <= 4; j++) for (let i = 0; i <= 4; i++) s += inScot(tile2lat(y + j / 4, n), tile2lng(x + i / 4, n)) ? 1 : 0; return s > 0 && s < 25 }
async function ewPart(z, x, y, ev) { if (z < MINZ) { const r = await fetchT(new URL(\`ewov/\${z}/\${x}/\${y}.png\`, self.registration.scope), null, T_FILE); return r.ok ? r : none() } return tile(z, x, y, ev) }
async function scPart(z, x, y) { const r = await fetchT(new URL(\`terrain/\${z}/\${x}/\${y}.webp\`, self.registration.scope), null, T_FILE); return r.ok ? r : none() }
async function ewPx(res) { if (!res || res.status !== 200) return null; const bm = await createImageBitmap(await res.clone().blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const cv = new OffscreenCanvas(256, 256), g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(bm, 0, 0); if (bm.close) bm.close(); return g.getImageData(0, 0, 256, 256) }
async function route(z, x, y, ev) {
  if (z < 8) { if (z < 6) return none(); try { const r = await fetchT(new URL(\`gbov/\${z}/\${x}/\${y}.png\`, self.registration.scope), null, T_FILE); return r.ok ? r : none() } catch (e) { return busy() } }   // zoom 6-7: all-GB overview (gb/make_gbov.py)
  if (z > 12 || !straddles(z, x, y)) return route1(z, x, y, ev);
  const [a, b] = await Promise.all([scPart(z, x, y).catch(() => null), ewPart(z, x, y, ev).catch(() => null)]);
  const A = await ewPx(a).catch(() => null), B = await ewPx(b).catch(() => null);
  if (!A || !B) return A ? a : B ? b : (b && b.status === 503 ? b : none());
  const d = A.data, e = B.data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 128 && e[i + 3] >= 128) { d[i] = e[i]; d[i + 1] = e[i + 1]; d[i + 2] = e[i + 2]; d[i + 3] = 255 }
  const cv = new OffscreenCanvas(256, 256); cv.getContext('2d').putImageData(A, 0, 0);
  return new Response(await cv.convertToBlob({ type: 'image/png' }), { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'max-age=86400', 'X-Live': 'border' } });
}
`;
// GEM-15 v1.1 (live TEST, 6 Dec 2026, Tim pt2900u): a config whose fallback block names gemDir (e.g. 'gem15-v11/') and ieLidarDir
// (e.g. 'ie/lidar-v11/') gets gem15-route.js pointed at those tile sets, with new cache names so no tile built from GEM-15 v1 is reused
// (gem15-tiles-v11, gem15-out-v11, ie-lidar-v5; the seabed's finished-tile cache, which holds composited GEM-15 pixels, goes to v14).
// Without gemDir (production) the route is unchanged, byte for byte.
function gemRoute(cfg,r){const gd=(cfg.match(/\n\s*gemDir\s*:\s*'([^']+)'/)||[])[1],ld=(cfg.match(/\n\s*ieLidarDir\s*:\s*'([^']+)'/)||[])[1];if(!gd&&!ld)return r;
  if(!gd||!ld)throw new Error('make_sw: gemDir and ieLidarDir go together');
  const reps=[["'gem15/index.json'","'"+gd+"index.json'"],["'gem15/ie/index.json'","'"+gd+"ie/index.json'"],["'gem15/mask-v2.json'","'"+gd+"mask-v2.json'"],
    ["`gem15/${ie ? 'ie/' : ''}${z}/${x}/${y}.webp`","`"+gd+"${ie ? 'ie/' : ''}${z}/${x}/${y}.webp`"],
    ["'ie/lidar3/index.json'","'"+ld+"index.json'"],["`ie/lidar3/${z}/${X}_${Y}.pak`","`"+ld+"${z}/${X}_${Y}.pak`"],
    ["const C = 'gem15-tiles-v1', HOLE = 655;","const C = 'gem15-tiles-v11', HOLE = 655;   // v11: GEM-15 v1.1 tiles ("+gd+")"],
    ["const IELC = 'ie-lidar-v4';","const IELC = 'ie-lidar-v5';   // v5: Irish LiDAR packs with the seam rebuilt against GEM-15 v1.1 ("+ld+")"],
    ["const OUT = 'gem15-out-v10';","const OUT = 'gem15-out-v11';   // v11: GEM-15 v1.1 (EGM2008), "+gd+" and "+ld+" (6 Dec 2026, live TEST)\n//"],
    ["(k.startsWith('gem15-out-') && k !== OUT) || (k.startsWith('ie-lidar-') && k !== IELC)","(k.startsWith('gem15-out-') && k !== OUT) || (k.startsWith('ie-lidar-') && k !== IELC) || (k.startsWith('gem15-tiles-') && k !== C)"]];
  for(const [a,b] of reps){if(r.split(a).length!==2)throw new Error('make_sw: gem15-route anchor not found once: '+a);r=r.replace(a,()=>b)}return r}
function seaRoute(cfg,r){if(!/\n\s*gemDir\s*:/.test(cfg))return r;const a="OUT = 'seabed-out-v13'";if(r.split(a).length!==2)throw new Error('make_sw: seabed OUT not found');
  return r.replace(a,()=>"OUT = 'seabed-out-v14'")}   // v14: composited GEM-15 pixels from v1.1 (6 Dec 2026, live TEST)
// Fast upgrade (config `swFast:true`, live TEST 6 Dec 2026, Tim pt2904u: "the cached copy of LiDAR Lens is like treacle"): a returning
// visitor's worker used to count as active only after every 'activate' handler had deleted its old caches (thousands of tiles), and a
// worker that is still activating holds back every fetch of the pages it already controls. So the first activate handler now only claims
// the clients, the clean-ups (unchanged, further down) run in the background (and once more a few seconds after each worker start, in
// case the browser stopped the worker first), a cache-hit no longer deletes and re-stores its entry more than once an hour, and the size
// trim of a cache runs at most once every 30 s instead of 2 s after every store.
const SWFAST = `
// ---- Fast upgrade (live TEST): an upgrade must never stall the pages it takes over ----
const __ACT = [], __addEL = self.addEventListener.bind(self);
self.addEventListener = (t, f, o) => { if (t === 'activate') __ACT.push(f); else __addEL(t, f, o) };   // the activate handlers below are run by __clean, not by the browser
const __fake = { waitUntil: p => { Promise.resolve(p).catch(() => {}) } }, __sleep = ms => new Promise(r => setTimeout(r, ms)), __cdel = caches.delete.bind(caches);
// a big old cache is emptied in small batches with pauses, so lookups in the caches in use are not queued behind one huge delete
caches.delete = async name => { try { const c = await caches.open(name), ks = await c.keys();
  for (let i = 0; i < ks.length; i += 40) { await Promise.all(ks.slice(i, i + 40).map(k => c.delete(k).catch(() => {}))); await __sleep(120) } } catch (e) {} return __cdel(name) };
function __clean() { for (const f of __ACT) { try { f(__fake) } catch (e) {} } }
__addEL('install', e => e.waitUntil(self.skipWaiting()));
__addEL('activate', e => e.waitUntil(self.clients.claim()));   // claim at once; nothing else holds the worker in 'activating'
setTimeout(__clean, 3000);   // each worker start (the first one is the activation): old caches go after the first screen has loaded; a later start finishes what a stopped one began
`;
function swFast(e){
  const reps=[["function touch(c, key, res) { c.delete(key).then(() => c.put(key, res)).catch(() => {}) }",
    "const touched = new Map();   // live TEST: re-store a hit (to make it the newest) at most once an hour per entry: deleting and writing back a 1 MB block on every hit was heavy I/O on phones\nfunction touch(c, key, res) { const k = typeof key === 'string' ? key : key.url, now = Date.now(); if (now - (touched.get(k) || 0) < 3600000) return; touched.set(k, now); if (touched.size > 2000) touched.delete(touched.keys().next().value); c.delete(key).then(() => c.put(key, res)).catch(() => {}) }"],
    ["function trimSoon(name) { clearTimeout(trimT[name]); trimT[name] = setTimeout(() => trim(name).catch(() => {}), 2000) }",
    "function trimSoon(name) { if (trimT[name]) return; trimT[name] = setTimeout(() => { trimT[name] = 0; trim(name).catch(() => {}) }, 30000) }   // live TEST: at most one trim per cache every 30 s (it reads every entry)"],
    ["'use strict';\n","'use strict';\n"+SWFAST]];
  for(const [a,b] of reps){if(e.split(a).length!==2)throw new Error('make_sw: swFast anchor not found once: '+a);e=e.replace(a,()=>b)}return e}
export default function makeSW(cfgPath){
  const ROOT=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..'),rd=f=>fs.readFileSync(path.join(ROOT,f),'utf8');
  const test=/live-test/.test(path.basename(cfgPath));let e=rd('site/live-sw.js');
  const relay=test?'lidar-lens-gb-relay-test':'lidar-lens-gb-relay';
  const reps=[["e.respondWith(tile(+m[1], +m[2], +m[3], e))","e.respondWith(route(+m[1], +m[2], +m[3], e))"],
    ["e.respondWith(json(index()))","e.respondWith(indexAll())"],
    ["e.respondWith(recNear(+m[1], +m[2], Math.min(1000, +m[3]), e))","e.respondWith(recNearAll(+m[1], +m[2], Math.min(1000, +m[3]), e))"],
    ["e.respondWith(recCell(+m[1], +m[2]))","e.respondWith(recCellAll(+m[1], +m[2]))"],
    ["if (k.startsWith('lens-live-') && !k.endsWith(VER)) await caches.delete(k);","if ((k.startsWith('lens-live-') && !k.endsWith(VER)) || (k.startsWith('scot-live-') && !k.endsWith(SCOTLAND.VER))) await caches.delete(k);"],
    ["const RELAY = 'https://lidar-lens-england.tim-daw.workers.dev/wcs'","const RELAY = 'https://"+relay+".tim-daw.workers.dev/wcs'"],
    ["const RELAY_WALES = 'https://lidar-lens-england.tim-daw.workers.dev/wales'","const RELAY_WALES = 'https://"+relay+".tim-daw.workers.dev/wales'"],
    ["const VER = 'v6';","const VER = 'v8';   // v8: EA 0.00 m kept unless in a 5 x 5 zero area (15 Nov 2026); v7: GB test, country-aware no-LiDAR text (clears old caches)\n// was v6;"]];
  for(const [a,b] of reps){if(e.split(a).length!==2)throw new Error('make_sw: expected once: '+a);e=e.replace(a,()=>b)}
  if(/\n\s*swFast\s*:\s*true/.test(fs.readFileSync(cfgPath,'utf8')))e=swFast(e);
  const hdr='// LiDAR Lens GREAT BRITAIN '+(test?'live TEST ':'')+'service worker ('+(test?'lidar-lens-gb-live-test':'lidar-lens-gb')+'), generated by gb-test/make_sw.py from viewer/site/live-sw.js\n'+
    '// (England & Wales, unchanged) + the Scotland live core (src/core.js) in its own scope + a router by country. Do not edit by hand.\n';
  const m=rd('gb/worker/src/scot-core.mjs'),i=m.lastIndexOf('export {');if(i<0)throw new Error('make_sw: scot-core export line not found');const core=m.slice(0,i);
  const scot='\n// ======== Scotland (own scope: its constants and helpers do not clash with the England & Wales ones above) ========\nconst SCOTLAND = (() => {\n'+core+'\n'+rd('gb/scot-shell.js')+'\nreturn { tile: stile, VER: SVER };\n})();\n';
  const poly=fs.readFileSync(cfgPath,'utf8').match(/\{c:'scotland',poly:(\[\[.*?\]\])\}/);if(!poly)throw new Error('make_sw: Scotland outline not found in '+cfgPath);
  let out=hdr+e+scot+rd('gb/gb-route.js').split('__SC_POLY__').join(poly[1]);
  // GEM-15 fallback (gb/gem15-route.js): only for a config with a `fallback` block (production and live-test); others are unchanged
  if(/\n\s*fallback\s*:\s*\{/.test(fs.readFileSync(cfgPath,'utf8'))){const a='e.respondWith(route(+m[1], +m[2], +m[3], e))';if(out.split(a).length!==2)throw new Error('make_sw: route call not found');
    out=out.replace(a,()=>'e.respondWith(GEM.route(+m[1], +m[2], +m[3], e))')+gemRoute(fs.readFileSync(cfgPath,'utf8'),rd('gb/gem15-route.js'))}
  // Seabed fallback (gb/seabed-route.js, live TEST 15 Nov 2026): only for a config with a `seabed` block; it wraps the GEM-15 route
  // (or the plain route) and fills the pixels they leave empty off the coast from the EMODnet seabed tiles
  if(/\n\s*seabed\s*:\s*\{/.test(fs.readFileSync(cfgPath,'utf8'))){const a=out.includes('e.respondWith(GEM.route(+m[1], +m[2], +m[3], e))')?'e.respondWith(GEM.route(+m[1], +m[2], +m[3], e))':'e.respondWith(route(+m[1], +m[2], +m[3], e))';
    if(out.split(a).length!==2)throw new Error('make_sw: route call not found (seabed)');out=out.replace(a,()=>'e.respondWith(SEA.route(+m[1], +m[2], +m[3], e))')+seaRoute(fs.readFileSync(cfgPath,'utf8'),rd('gb/seabed-route.js'))}
  // England and Wales zoomed out (config `ewLow`, live TEST): live tiles from zoom ewLow.minzoom (64 m blocks, the coarsest the relay
  // makes) and, below that, a small overview built once from the same blocks (gb/ewov/, served at ewov/{z}/{x}/{y}.png)
  const ew=fs.readFileSync(cfgPath,'utf8').match(/\n\s*ewLow\s*:\s*\{\s*minzoom\s*:\s*(\d+)/);
  if(ew){const mz=+ew[1],a='const MINZ = 13, MAXZ = 17;',b='  return tile(z, x, y, ev);\n}',r0='async function route(z, x, y, ev) {';
    if(out.split(a).length!==2||out.split(b).length!==2||out.split(r0).length!==2)throw new Error('make_sw: ewLow anchors not found');
    out=out.replace(a,()=>'const MINZ = '+mz+', MAXZ = 17;   // ewLow: England and Wales live from zoom '+mz+' (was 13)')
      .replace(b,()=>'  if (z < MINZ) { if (z < 8) return none(); try { return await ewPart(z, x, y, ev) } catch (e) { return busy() } }   // ewLow overview\n'+b)
      .replace(r0,()=>'async function route1(z, x, y, ev) {')+EWLOW}
  return out}
