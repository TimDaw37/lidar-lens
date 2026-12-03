// LiDAR Lens - England & Wales relay: a caching relay for the Environment Agency's LiDAR Composite DTM 1 m WCS and the
// Welsh Government's LiDAR DTM 1 m (a cloud-optimised GeoTIFF with no CORS, see wales.js), used by the live Lens
// (site/live-sw.js). It only makes the fixed BNG blocks the Lens asks for, so it is not an open proxy:
//   GET /wcs?r=<metres per pixel, 1-64>&bx=<block x>&by=<block y>     -> EA GeoTIFF, (BLOCK_PX + 2) px square, 1 px margin
//   GET /wales?r=<metres per pixel, 1-64>&bx=<block x>&by=<block y>   -> the same block from the Welsh DTM (-9999 = no data)
// Each block is fetched from the EA once, then served from Cloudflare's edge cache or the R2 bucket (binding BLOCKS),
// so popular places cost the EA nothing after the first visitor. 429/503 from the EA are passed back (with Retry-After)
// and not stored. Optional bindings: RATE_LIMITER (per-IP cap). Vars: ALLOW_ORIGINS (space-separated), CLIENT_ID.
// The bucket should carry a lifecycle rule (e.g. delete after 30 days) to stay inside R2's free 10 GB.
import { walesBlock, tiff } from './wales.js';
const BLOCK_PX = 512;
const EA = 'https://environment.data.gov.uk/spatialdata/lidar-composite-digital-terrain-model-dtm-1m/wcs?service=WCS&version=2.0.1' +
  '&request=GetCoverage&CoverageId=13787b9a-26a4-4775-8523-806d13af58fc__Lidar_Composite_Elevation_DTM_1m&format=image/tiff&geotiff:compression=Deflate';
const ENG = { e0: 80000, n0: 0, e1: 660000, n1: 660000 };
const VER = 'v1';

function cors(req, env, h = new Headers()) {
  const o = req.headers.get('Origin'), allow = (env.ALLOW_ORIGINS || '').split(/\s+/).filter(Boolean);
  if (o && allow.includes(o)) { h.set('Access-Control-Allow-Origin', o); h.set('Vary', 'Origin') }
  h.set('Access-Control-Expose-Headers', 'X-Relay, X-Upstream, Retry-After'); h.set('X-Content-Type-Options', 'nosniff'); h.set('Cross-Origin-Resource-Policy', 'cross-origin');
  return h;
}
const err = (req, env, s, msg, extra = {}) => { const h = cors(req, env); h.set('Content-Type', 'text/plain'); h.set('Cache-Control', 'no-store');
  for (const k in extra) h.set(k, extra[k]); return new Response(msg, { status: s, headers: h }) };

// Outside the EA survey (Wales, Scotland, the sea) the WCS returns a valid GeoTIFF with every height 0.0 (about 4.6 KB).
// Such a block is 'empty': it is edge-cached so repeat requests are cheap, but never written to R2.
async function inflate(u8) { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()) }
async function isEmpty(buf) {
  const dv = new DataView(buf), le = dv.getUint16(0) === 0x4949, u16 = o => dv.getUint16(o, le), u32 = o => dv.getUint32(o, le);
  const ifd = u32(4), n = u16(ifd), T = {}, size = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 11: 4, 12: 8, 16: 8 };
  for (let i = 0; i < n; i++) {
    const o = ifd + 2 + i * 12, tag = u16(o), type = u16(o + 2), cnt = u32(o + 4), sz = (size[type] || 1) * cnt, at = sz <= 4 ? o + 8 : u32(o + 8);
    const rd = k => type === 3 ? u16(at + 2 * k) : type === 4 ? u32(at + 4 * k) : dv.getUint8(at + k);
    if ([258, 259, 273, 279, 317, 322, 324, 325].includes(tag)) T[tag] = Array.from({ length: cnt }, (_, k) => rd(k));
  }
  const comp = (T[259] || [1])[0];
  if ((T[258] && T[258][0] !== 32) || (T[317] || [1])[0] !== 1) return false;          // not the layout we know: treat as real data
  const offs = T[322] ? T[324] : T[273], cnts = T[322] ? T[325] : T[279];
  for (let k = 0; k < offs.length; k++) {
    let bytes = new Uint8Array(buf, offs[k], cnts[k]);
    if (comp === 8 || comp === 32946) bytes = await inflate(bytes); else if (comp !== 1) return false;
    const bd = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let i = 0; i + 4 <= bytes.byteLength; i += 4) { const v = bd.getFloat32(i, le); if (v !== 0 && v > -1000) return false }
  }
  return true;
}

// an all-no-data block for an empty Welsh request: tiny (one deflated strip), so the service worker reads it like any other
let emptyP = null;
async function emptyTiff() { if (!emptyP) emptyP = tiff(new Float32Array((BLOCK_PX + 2) ** 2).fill(-9999), BLOCK_PX + 2); return (await emptyP).slice(0) }

// ---- Nearby Geograph photos for the GitHub Pages Lens (same reply as the main Worker's /api/geograph).
// The key is the Worker secret GEOGRAPH_KEY and never reaches the browser. Only ALLOW_ORIGINS may call it from a page.
const geoHits = new Map();
function geoLimit(ip) { const now = Date.now(); let h = geoHits.get(ip);
  if (!h || now > h.reset) { h = { n: 0, reset: now + 60000 }; if (geoHits.size > 5000) geoHits.clear(); geoHits.set(ip, h) }
  return ++h.n <= 20 }
async function geograph(req, env, u, ctx) {
  const reply = (body, status = 200, cacheable = false) => { const h = cors(req, env); h.set('Content-Type', 'application/json');
    h.set('Cache-Control', cacheable ? 'public, max-age=3600' : 'no-store'); return new Response(JSON.stringify(body), { status, headers: h }) };
  if (req.method !== 'GET') return err(req, env, 405, 'GET only');
  const o = req.headers.get('Origin'), allow = (env.ALLOW_ORIGINS || '').split(/\s+/).filter(Boolean);
  if (!o || !allow.includes(o)) return err(req, env, 403, 'origin not allowed');
  const lat = Number(u.searchParams.get('lat')), lng = Number(u.searchParams.get('lng'));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return err(req, env, 400, 'bad point');
  if (!env.GEOGRAPH_KEY) return reply({ photos: [], reason: 'nokey' });
  // edge cache on a rounded point (~100 m), so repeat clicks nearby cost Geograph nothing
  const cache = caches.default, ck = new Request('https://relay.invalid/geo/' + lat.toFixed(3) + ',' + lng.toFixed(3));
  const hit = await cache.match(ck);
  if (hit) return reply(await hit.json(), 200, true);
  const ip = req.headers.get('CF-Connecting-IP') || 'x';
  if (!geoLimit(ip)) return reply({ photos: [], reason: 'busy' }, 429);
  if (env.RATE_LIMITER) { const { success } = await env.RATE_LIMITER.limit({ key: 'geo:' + ip }); if (!success) return reply({ photos: [], reason: 'busy' }, 429) }
  const q = new URL('https://api.geograph.org.uk/syndicator.php');
  q.searchParams.set('key', env.GEOGRAPH_KEY); q.searchParams.set('format', 'JSON');
  q.searchParams.set('location', lat.toFixed(5) + ',' + lng.toFixed(5)); q.searchParams.set('distance', '1'); q.searchParams.set('perpage', '6');
  let body;
  try { const up = await fetch(q, { headers: { 'Accept': 'application/json', 'User-Agent': 'lidar-lens nearby-photos' }, signal: AbortSignal.timeout(8000) });
    if (!up.ok) return reply({ photos: [], reason: 'upstream' }); body = await up.json() }
  catch (e) { return reply({ photos: [], reason: 'upstream' }) }
  const raw = body.items || body.item || (body.channel && (body.channel.item || body.channel.items)) || (Array.isArray(body) ? body : []);
  const list = Array.isArray(raw) ? raw : (raw ? [raw] : []), photos = [];
  for (const it of list) {
    if (!it || typeof it !== 'object') continue;
    const link = String(it.link || it.url || ''), id = String(it.id || '').match(/(\d+)\s*$/);
    const page = /^https:\/\/www\.geograph\.org\.uk\/photo\/\d+/i.test(link) ? link.split('?')[0] : (id ? 'https://www.geograph.org.uk/photo/' + id[1] : '');
    const thumb = String(it.thumbURL || it.thumb || it.thumbnail || '');
    if (!page || !/^https:\/\/([a-z0-9-]+\.)?geograph\.org\.uk\//i.test(thumb)) continue;
    photos.push({ title: String(it.title || '').slice(0, 140), page, thumb, author: String(it.author || it.credit || 'photographer').slice(0, 80) });
    if (photos.length === 6) break;
  }
  const out = { photos };
  ctx.waitUntil(cache.put(ck, new Response(JSON.stringify(out), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' } })));
  return reply(out, 200, true);
}

export default {
  async fetch(req, env, ctx) {
    const u = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req, env, new Headers({ 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '86400' })) });
    if (u.pathname === '/') return err(req, env, 200, 'LiDAR Lens England & Wales relay: caches Environment Agency LiDAR Composite DTM 1 m and Welsh Government LiDAR DTM 1 m (both OGL) blocks for LiDAR Lens England & Wales, https://lidarlens.sarsen.org/');
    if (u.pathname === '/api/geograph') return geograph(req, env, u, ctx);
    const wales = u.pathname === '/wales';
    if ((u.pathname !== '/wcs' && !wales) || req.method !== 'GET') return err(req, env, 404, 'not found');
    const o = req.headers.get('Origin'), allow = (env.ALLOW_ORIGINS || '').split(/\s+/).filter(Boolean);
    if (o && allow.length && !allow.includes(o)) return err(req, env, 403, 'origin not allowed');
    const r = +u.searchParams.get('r'), bx = +u.searchParams.get('bx'), by = +u.searchParams.get('by');
    if (![1, 2, 4, 8, 16, 32, 64].includes(r) || !Number.isInteger(bx) || !Number.isInteger(by)) return err(req, env, 400, 'bad block');
    const S = BLOCK_PX * r, x0 = bx * S - r, x1 = bx * S + S + r, y0 = by * S - r, y1 = by * S + S + r;
    if (x1 < ENG.e0 || x0 > ENG.e1 || y1 < ENG.n0 || y0 > ENG.n1) return err(req, env, 400, 'outside England');
    if (env.RATE_LIMITER) { const { success } = await env.RATE_LIMITER.limit({ key: req.headers.get('CF-Connecting-IP') || 'x' }); if (!success) return err(req, env, 429, 'slow down', { 'Retry-After': '10' }) }

    // f=cm: the same block as whole centimetres (see toCm), about a fifth of the GeoTIFF's size. Old clients keep the GeoTIFF.
    const cm = u.searchParams.get('f') === 'cm';
    const key = `${wales ? 'wales' : 'wcs'}/${VER}/${r}/${bx}_${by}.tif`, cache = caches.default;
    const send = (body, src, type = 'image/tiff') => { const h = cors(req, env); h.set('Content-Type', type); h.set('Cache-Control', 'public, max-age=2592000, immutable'); h.set('X-Relay', src);
      return new Response(body, { status: 200, headers: h }) };
    if (!cm) { const t = await getTif(env, ctx, wales, key, r, bx, by, x0, x1, y0, y1); return t.res ? cors2(req, env, t.res) : send(t.buf, t.src) }
    const cmKey = 'cm1/' + key.replace(/\.tif$/, '.llc'), cmEdge = new Request('https://relay.invalid/' + cmKey), CT = 'application/octet-stream';
    const hit = await cache.match(cmEdge);
    if (hit) return send(hit.body, (hit.headers.get('X-Empty') ? 'empty' : 'edge') + '-cm', CT);
    const obj = await env.BLOCKS.get(cmKey);
    if (obj) { const buf = await obj.arrayBuffer(); ctx.waitUntil(cache.put(cmEdge, new Response(buf, { headers: { 'Cache-Control': 'public, max-age=2592000' } }))); return send(buf, 'r2-cm', CT) }
    const t = await getTif(env, ctx, wales, key, r, bx, by, x0, x1, y0, y1);
    if (t.res) return cors2(req, env, t.res);
    let out; try { out = await toCm(t.buf) } catch (e) { return send(t.buf, t.src) }   // a layout we cannot convert: the GeoTIFF itself (the client reads both)
    const empty = t.src === 'empty';
    ctx.waitUntil(Promise.all([empty ? null : env.BLOCKS.put(cmKey, out, { httpMetadata: { contentType: CT } }),
      cache.put(cmEdge, new Response(out, { headers: { 'Cache-Control': 'public, max-age=2592000', ...(empty ? { 'X-Empty': '1' } : {}) } }))]));
    return send(out, t.src + '-cm', CT);
  }
};
const cors2 = (req, env, res) => { const h = cors(req, env, new Headers(res.headers)); return new Response(res.body, { status: res.status, headers: h }) };
const errR = (s, msg, extra = {}) => new Response(msg, { status: s, headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store', ...extra } });

// The GeoTIFF for one block: edge cache, then R2, then the source. Returns { buf, src } or { res } (an error to pass back).
async function getTif(env, ctx, wales, key, r, bx, by, x0, x1, y0, y1) {
  // edge key e2/: edge copies made before empty-block detection are left behind
  const edgeKey = new Request('https://relay.invalid/e2/' + key), cache = caches.default;
  const hit = await cache.match(edgeKey);
  if (hit) return { buf: await hit.arrayBuffer(), src: hit.headers.get('X-Empty') ? 'empty' : 'edge' };
  const obj = await env.BLOCKS.get(key);
  if (obj) { const buf = await obj.arrayBuffer(); ctx.waitUntil(cache.put(edgeKey, new Response(buf.slice(0), { headers: { 'Cache-Control': 'public, max-age=2592000' } }))); return { buf, src: 'r2' } }
  if (wales) {
    let W;
    try { W = await walesBlock(r, bx, by, BLOCK_PX) }
    catch (e) { const s = e.status === 429 || e.status === 503 ? e.status : 502; return { res: errR(s, 'Welsh LiDAR: ' + (e.message || e), s === 502 ? {} : { 'Retry-After': '5', 'X-Upstream': String(s) }) } }
    if (W.empty) { const buf = await emptyTiff(); ctx.waitUntil(cache.put(edgeKey, new Response(buf.slice(0), { headers: { 'Cache-Control': 'public, max-age=2592000', 'X-Empty': '1' } }))); return { buf, src: 'empty' } }
    const buf = W.tiff.buffer ? W.tiff.buffer.slice(W.tiff.byteOffset, W.tiff.byteOffset + W.tiff.byteLength) : W.tiff;
    ctx.waitUntil(Promise.all([env.BLOCKS.put(key, buf.slice(0), { httpMetadata: { contentType: 'image/tiff' } }),
      cache.put(edgeKey, new Response(buf.slice(0), { headers: { 'Cache-Control': 'public, max-age=2592000' } }))]));
    return { buf, src: 'wales' };
  }
  const url = EA + `&subset=E(${x0},${x1})&subset=N(${y0},${y1})` + (r > 1 ? `&SCALEFACTOR=${1 / r}` : '') + '&client=' + encodeURIComponent(env.CLIENT_ID || 'lidar-lens-england');
  let up;
  try { up = await fetch(url, { headers: { 'User-Agent': 'LiDAR-Lens-England-relay (+https://github.com/TimDaw37/lidar-lens)' }, cf: { cacheTtl: 0 }, signal: AbortSignal.timeout(15000) }) }
  catch (e) { return { res: errR(e && e.name === 'TimeoutError' ? 504 : 502, e && e.name === 'TimeoutError' ? 'EA did not answer in 15 s' : 'EA unreachable') } }   // 15 s: under the browser's 25 s, so the browser can still try the EA directly
  if (up.status === 429 || up.status === 503) return { res: errR(up.status, 'EA busy', { 'Retry-After': up.headers.get('Retry-After') || '5', 'X-Upstream': String(up.status) }) };
  if (!up.ok) return { res: errR(502, 'EA ' + up.status, { 'X-Upstream': String(up.status) }) };
  const buf = await up.arrayBuffer(), b = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
  const tiff = buf.byteLength > 8 && ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 42) || (b[0] === 0x4d && b[1] === 0x4d && b[3] === 42));
  if (!tiff) return { res: errR(502, 'EA sent something other than a GeoTIFF', { 'X-Upstream': String(up.status) }) };
  let empty = false; try { empty = await isEmpty(buf) } catch (e) { empty = false }
  if (empty) { ctx.waitUntil(cache.put(edgeKey, new Response(buf.slice(0), { headers: { 'Cache-Control': 'public, max-age=2592000', 'X-Empty': '1' } }))); return { buf, src: 'empty' } }
  ctx.waitUntil(Promise.all([env.BLOCKS.put(key, buf.slice(0), { httpMetadata: { contentType: 'image/tiff' } }),
    cache.put(edgeKey, new Response(buf.slice(0), { headers: { 'Cache-Control': 'public, max-age=2592000' } }))]));
  return { buf, src: 'ea' };
}

// ---- 'LLC1' centimetre blocks. Heights to whole cm (no data: -1000000), predicted from left + above - above-left, the
// residuals zigzag-coded, split into 4 byte planes and deflated. Layout: 'LLC1', u16 W, u16 H (little-endian), zlib stream.
// About 120 kB for a 1 m block the EA sends as 600 kB; the service worker (live-sw.js, readCm) undoes it exactly.
async function readTif(buf) {
  const dv = new DataView(buf), le = dv.getUint16(0) === 0x4949, u16 = o => dv.getUint16(o, le), u32 = o => dv.getUint32(o, le);
  const ifd = u32(4), n = u16(ifd), T = {}, size = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 11: 4, 12: 8, 16: 8 };
  for (let i = 0; i < n; i++) {
    const o = ifd + 2 + i * 12, tag = u16(o), type = u16(o + 2), cnt = u32(o + 4), sz = (size[type] || 1) * cnt, at = sz <= 4 ? o + 8 : u32(o + 8);
    const rd = k => type === 3 ? u16(at + 2 * k) : type === 4 ? u32(at + 4 * k) : dv.getUint8(at + k);
    if ([256, 257, 258, 259, 273, 278, 279, 317, 322, 323, 324, 325, 339].includes(tag)) T[tag] = Array.from({ length: cnt }, (_, k) => rd(k));
  }
  const W = T[256][0], H = T[257][0], comp = (T[259] || [1])[0];
  if ((T[258] && T[258][0] !== 32) || (T[317] || [1])[0] !== 1 || (T[339] && T[339][0] !== 3)) throw new Error('layout');
  const out = new Float32Array(W * H).fill(NaN), tiled = !!T[322], tw = tiled ? T[322][0] : W, th = tiled ? T[323][0] : (T[278] || [H])[0];
  const offs = tiled ? T[324] : T[273], cnts = tiled ? T[325] : T[279], across = Math.ceil(W / tw);
  for (let k = 0; k < offs.length; k++) {
    let bytes = new Uint8Array(buf, offs[k], cnts[k]);
    if (comp === 8 || comp === 32946) bytes = await inflate(bytes); else if (comp !== 1) throw new Error('compression');
    const bd = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), tx = (k % across) * tw, ty = Math.floor(k / across) * th, rows = Math.min(th, bytes.byteLength / 4 / tw);
    for (let y = 0; y < rows; y++) { const Y = ty + y; if (Y >= H) break; for (let x = 0; x < tw; x++) { const X = tx + x; if (X >= W) break; out[Y * W + X] = bd.getFloat32((y * tw + x) * 4, le) } }
  }
  return { W, H, data: out };
}
async function toCm(buf) {
  const { W, H, data } = await readTif(buf), N = W * H, c = new Int32Array(N);
  for (let i = 0; i < N; i++) { const v = data[i]; c[i] = v > -1000 ? Math.round(v * 100) : -1000000 }
  const pl = new Uint8Array(8 + 4 * N), N2 = 2 * N, N3 = 3 * N;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
    const a = x ? c[i - 1] : 0, b = y ? c[i - W] : 0, p = x && y ? a + b - c[i - W - 1] : x ? a : b, d = c[i] - p, z = (d << 1) ^ (d >> 31);
    pl[8 + i] = z; pl[8 + N + i] = z >>> 8; pl[8 + N2 + i] = z >>> 16; pl[8 + N3 + i] = z >>> 24;
  }
  const body = new Uint8Array(await new Response(new Blob([pl.subarray(8)]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const out = new Uint8Array(8 + body.length), dv = new DataView(out.buffer);
  out.set([76, 76, 67, 49]); dv.setUint16(4, W, true); dv.setUint16(6, H, true); out.set(body, 8);
  return out.buffer;
}
