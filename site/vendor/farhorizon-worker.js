/* Far horizon worker. Loaded only after the Far horizon button is pressed.
   Coarse bare-earth tiles (far/index.json): int16 metres, gzip, zoom 10 near the
   viewpoint and zoom 9 farther out. Same line of sight as View from here:
   angle = (z - drop - eye) / s, drop = (1-k) s^2 / (2 R), R = 6371 km. */
'use strict';
const RE = 6371000, TS = 256;
let IDX = null, BASE = '', TILES = new Map();
const stats = { fetched: 0, bytes: 0, cachedTiles: 0 };
const sets = { 10: null, 9: null };

function mercN(lat, z) {
  const n = TS * (1 << z);
  const s = Math.sin(lat * Math.PI / 180);
  return [n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
}
function xy(lat, lon, z) {
  const n = TS * (1 << z);
  const s = Math.sin(lat * Math.PI / 180);
  return [(lon + 180) / 360 * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
}
async function index() {
  if (!IDX) {
    IDX = await (await fetch(BASE + 'index.json')).json();
    sets[10] = new Set(IDX.tiles && IDX.tiles['10'] || []);
    sets[9] = new Set(IDX.tiles && IDX.tiles['9'] || []);
  }
  return IDX;
}
async function inflate(u8) {
  if (u8.length === TS * TS * 2) return u8;
  const raw = await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return new Uint8Array(raw);
}
async function loadTile(z, tx, ty) {
  const key = z + '/' + tx + '/' + ty;
  if (TILES.has(key)) { stats.cachedTiles++; return TILES.get(key); }
  const idx = await index();
  let arr = null;
  const id = tx + '/' + ty;
  if (sets[z] && sets[z].has(id)) {
    const r = await fetch(BASE + z + '/' + id + '.i16.gz');
    if (r.ok) {
      const buf = new Uint8Array(await r.arrayBuffer());
      stats.fetched++; stats.bytes += buf.byteLength;
      const raw = await inflate(buf);
      const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
      const q = idx.quantM || 1;
      arr = new Float32Array(TS * TS);
      for (let i = 0; i < TS * TS; i++) arr[i] = dv.getInt16(i * 2, true) * q;
    }
  }
  TILES.set(key, arr);
  return arr;
}
function tileDist(lat, lon, z, tx, ty) {
  const n = TS * (1 << z);
  const latN = Math.atan(Math.sinh(Math.PI * (1 - 2 * (ty * TS) / n))) * 180 / Math.PI;
  const latS = Math.atan(Math.sinh(Math.PI * (1 - 2 * ((ty + 1) * TS) / n))) * 180 / Math.PI;
  const lonW = (tx * TS) / n * 360 - 180, lonE = ((tx + 1) * TS) / n * 360 - 180;
  const kLat = 111132, kLon = 111320 * Math.cos(lat * Math.PI / 180);
  const dn = lat > latN ? (lat - latN) * kLat : lat < latS ? (latS - lat) * kLat : 0;
  const de = lon < lonW ? (lonW - lon) * kLon : lon > lonE ? (lon - lonE) * kLon : 0;
  return Math.hypot(dn, de);
}
async function mosaic(lat, lon, rmax, z, skip) {
  const idx = await index();
  const ids = z === 9 ? sets[9] : sets[10];
  const jobs = [];
  ids.forEach(id => {
    if (skip && skip.has(id)) return;
    const p = id.split('/'); const tx = +p[0], ty = +p[1];
    if (tileDist(lat, lon, z, tx, ty) <= rmax + 2000) jobs.push([tx, ty]);
  });
  if (!jobs.length) return null;
  let tx0 = Infinity, ty0 = Infinity, tx1 = -Infinity, ty1 = -Infinity;
  jobs.forEach(([tx, ty]) => { tx0 = Math.min(tx0, tx); ty0 = Math.min(ty0, ty); tx1 = Math.max(tx1, tx); ty1 = Math.max(ty1, ty); });
  const w = (tx1 - tx0 + 1) * TS, h = (ty1 - ty0 + 1) * TS;
  const m = new Float32Array(w * h); m.fill(NaN);
  let missing = 0;
  await Promise.all(jobs.map(async ([tx, ty]) => {
    const a = await loadTile(z, tx, ty);
    if (!a) { missing++; return; }
    const ox = (tx - tx0) * TS, oy = (ty - ty0) * TS;
    for (let r = 0; r < TS; r++) m.set(a.subarray(r * TS, r * TS + TS), (oy + r) * w + ox);
  }));
  return { m, w, h, ox: tx0 * TS, oy: ty0 * TS, z, tiles: jobs.length, missing };
}
function sampler(M) {
  if (!M) return () => null;
  const n = TS * (1 << M.z);
  return function (lat, lon) {
    const s = Math.sin(lat * Math.PI / 180);
    const p = [(lon + 180) / 360 * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
    const fx = p[0] - M.ox - 0.5, fy = p[1] - M.oy - 0.5;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    if (x0 < 0 || y0 < 0 || x0 >= M.w - 1 || y0 >= M.h - 1) return null;
    const ax = fx - x0, ay = fy - y0, i = y0 * M.w + x0, m = M.m;
    const v = (m[i] * (1 - ax) + m[i + 1] * ax) * (1 - ay) + (m[i + M.w] * (1 - ax) + m[i + M.w + 1] * ax) * ay;
    return v === v ? v : null;
  };
}
function nearest(M, lat, lon) {
  if (!M) return null;
  const n = TS * (1 << M.z);
  const s = Math.sin(lat * Math.PI / 180);
  const x = Math.round((lon + 180) / 360 * n - M.ox - 0.5), y = Math.round((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n - M.oy - 0.5);
  if (x < 0 || y < 0 || x >= M.w || y >= M.h) return null;
  const z = M.m[y * M.w + x];
  return z === z ? z : null;
}
let VP = null;
function setFrame(lat, lon) {
  VP = { lat, lon, kLat: 111132, kLon: 111320 * Math.cos(lat * Math.PI / 180) };
}
function dest(brg, s) {
  const b = brg * Math.PI / 180;
  return [VP.lat + s * Math.cos(b) / VP.kLat, VP.lon + s * Math.sin(b) / VP.kLon];
}
function distBear(lat, lon) {
  const dn = (lat - VP.lat) * VP.kLat, de = (lon - VP.lon) * VP.kLon;
  return [Math.hypot(de, dn), (Math.atan2(de, dn) * 180 / Math.PI + 360) % 360];
}
function nearH(M, lat, lon, rad, pick) {
  let best = pick === Math.max ? -1e9 : 1e9, any = false;
  for (let de = -rad; de <= rad; de += 15) for (let dn = -rad; dn <= rad; dn += 15) {
    if (de * de + dn * dn > rad * rad) continue;
    const z = nearest(M, lat + dn / VP.kLat, lon + de / VP.kLon);
    if (z == null) continue;
    any = true; best = pick(best, z);
  }
  return any ? best : null;
}
function heightAt(s10, s9, M10, M9, lat, lon, prefer9) {
  if (!prefer9 && s10) { const z = s10(lat, lon); if (z != null) return z; }
  if (s9) { const z = s9(lat, lon); if (z != null) return z; }
  if (s10) { const z = s10(lat, lon); if (z != null) return z; }
  return 0;
}

async function compute(q) {
  const t0 = performance.now();
  stats.fetched = 0; stats.bytes = 0; stats.cachedTiles = 0;
  BASE = q.base || BASE;
  const { lat, lon, eye = 1.5, k = 0.13, rmax = 200000, rays = 3600, step = 45, names = [] } = q;
  const idx = await index();
  const outer = idx.outerM || rmax;
  // Fine tiles exist for the whole county plus 60 km, so a view loads every one of them inside
  // its reach, not only those within outerM. Coarse tiles fill the rest. A coarse tile whose four
  // fine children are already indexed is not fetched.
  const M10 = await mosaic(lat, lon, rmax, 10);
  let M9 = null;
  if (sets[9] && sets[9].size) {
    const drop = new Set();
    sets[9].forEach(id => {
      const p = id.split('/'), tx = +p[0], ty = +p[1];
      const kids = [tx * 2 + '/' + ty * 2, tx * 2 + 1 + '/' + ty * 2, tx * 2 + '/' + (ty * 2 + 1), (tx * 2 + 1) + '/' + (ty * 2 + 1)];
      if (kids.every(k => sets[10].has(k))) drop.add(id);
    });
    M9 = await mosaic(lat, lon, rmax, 9, drop);
  }
  const t1 = performance.now();
  setFrame(lat, lon);
  const s10 = sampler(M10), s9 = sampler(M9);
  const hOf = (la, lo, far) => heightAt(s10, s9, M10, M9, la, lo, far);
  const zg = hOf(lat, lon, false), ze = zg + eye, cf = (1 - k) / (2 * RE);
  const ns = Math.floor(rmax / step);
  const sky = new Float32Array(rays), skyd = new Float32Array(rays), skyh = new Float32Array(rays);
  for (let r = 0; r < rays; r++) {
    const b = r * 360 / rays, rad = b * Math.PI / 180, cs = Math.cos(rad), sn = Math.sin(rad);
    let best = -Infinity, bj = 0;
    for (let j = 0; j < ns; j++) {
      const s = (j + 1) * step;
      const z = hOf(lat + s * cs / VP.kLat, lon + s * sn / VP.kLon, s > outer);
      const a = (z - cf * s * s - ze) / s;
      if (a > best) { best = a; bj = j; }
    }
    const sd = (bj + 1) * step;
    sky[r] = Math.atan(best) * 180 / Math.PI; skyd[r] = sd;
    skyh[r] = hOf(lat + sd * cs / VP.kLat, lon + sd * sn / VP.kLon, sd > outer);
  }
  const t2 = performance.now();
  const out = [];
  const Mnear = (la, lo, rad, pick, far) => {
    const M = far && M9 ? M9 : M10;
    const z = nearH(M, la, lo, rad, pick);
    return z == null ? hOf(la, lo, far) : z;
  };
  for (const t of names) {
    const [D, brg] = distBear(t.lat, t.lon);
    if (D < 3000 || D > rmax) continue;
    const far = D > outer;
    let zt, skip;
    if (t.k === 'h') { zt = Mnear(t.lat, t.lon, 45, Math.max, far); skip = 300; }
    else if (t.x > 0) { zt = Mnear(t.lat, t.lon, 30, Math.min, far) + t.x; skip = 150; }
    else { zt = hOf(t.lat, t.lon, far); skip = 60; }
    let best = -Infinity;
    const br = brg * Math.PI / 180, cs = Math.cos(br), sn = Math.sin(br);
    for (let s = 20; s < D - skip; s += 15) {
      const z = hOf(lat + s * cs / VP.kLat, lon + s * sn / VP.kLon, s > outer);
      const a = (z - cf * s * s - ze) / s;
      if (a > best) best = a;
    }
    if (best === -Infinity) best = -eye / Math.max(D, 1);
    const skyH = ze + D * best + cf * D * D;
    const clear = zt - skyH;
    out.push({ i: t.i, n: t.n, k: t.k, lat: t.lat, lon: t.lon, d: D / 1000, b: brg, top: zt, clear,
      ang: Math.atan((zt - cf * D * D - ze) / D) * 180 / Math.PI });
  }
  const t3 = performance.now();
  const fetchedTiles = (M10 ? M10.tiles : 0) + (M9 ? M9.tiles : 0);
  return { lat, lon, zg, ze, eye, k, rmax, rays, step, sky, skyd, skyh, targets: out,
    timing: { load_ms: t1 - t0, sweep_ms: t2 - t1, targets_ms: t3 - t2, total_ms: t3 - t0 },
    tiles: { needed: fetchedTiles, fetched: stats.fetched, bytes: stats.bytes, fromMemory: stats.cachedTiles, missing: (M10 ? M10.missing : 0) + (M9 ? M9.missing : 0) },
    credit: idx.credit || '' };
}
onmessage = async e => {
  try {
    const res = await compute(e.data);
    postMessage({ id: e.data.id, ok: true, res }, [res.sky.buffer, res.skyd.buffer, res.skyh.buffer]);
  } catch (err) { postMessage({ id: e.data.id, ok: false, error: String(err && err.stack || err) }); }
};
