"""GEM-15 v1.1 rebuild for the live test (6 Dec 2026, Tim pt2900u "rebuild lidar lens with v1.1").
Same recipe as stage1.py / stage2.py / make_gem15_gapfill.py / make_gem15_fylingdales.py, but from the v1.1 DTM COGs
(gs://climate-and-sustainability/gem-15_v1.1.0, EGM2008 heights, kept as Google ships them: no datum shift) and with the
published v1 tile set as the target, so v1 and v1.1 line up key for key:
  - zoom 13: exactly the keys in the published v1 gem15/index.json (stage 2 + 14 Nov gap fill + Fylingdales);
  - zoom 12-8: 2x2 nanmean pyramid of every zoom 13 grid in the stage 1 region (Scotland outline, Isle of Man and Channel
    Islands boxes) plus the zoom 13 keys, written for the keys in the v1 index at that zoom (reported if one comes out empty).
Terrarium lossless WebP, 1/16 m steps, blue channel = 2 mod 4 GEM-15 marker (stage2.enc). Output WORK/tiles/gem15-v11/.
usage: python3 build_v11.py WORK   (WORK/src/*.tif = v1.1 DTM COGs, WORK/v1_gb_index.json = published v1 gem15/index.json)"""
import os, re, sys, glob, json, math, time, warnings, numpy as np, mercantile, rasterio
from rasterio.vrt import WarpedVRT
from rasterio.enums import Resampling
from rasterio.transform import Affine
from multiprocessing import Pool
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
W = sys.argv[1].rstrip('/') + '/'; Z = 13; R0 = 6378137 * math.pi; RES = 2 * R0 / (256 * 2 ** Z)
cfg = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'config-live-test.js')).read()
SC = json.loads(re.search(r"\{c:'scotland',poly:(\[\[.*?\]\])\}", cfg).group(1))
V1 = json.load(open(W + 'v1_gb_index.json')); K13 = set(V1['13'])
BOX = {'iom': (54.02, -4.88, 54.45, -4.28), 'ci': (48.85, -2.80, 49.77, -1.85)}
def inpoly(lat, lng, P):
    ins = False; j = len(P) - 1
    for i in range(len(P)):
        a, b = P[i], P[j]
        if ((a[0] > lat) != (b[0] > lat)) and (lng < (b[1] - a[1]) * (lat - a[0]) / (b[0] - a[0]) + a[1]): ins = not ins
        j = i
    return ins
def region(t):
    b = mercantile.bounds(t)
    for (s, w, n, e) in BOX.values():
        if b.north > s and b.south < n and b.east > w and b.west < e: return True
    return inpoly((b.south + b.north) / 2, (b.west + b.east) / 2, SC)
def enc(d, out):   # = stage2.enc
    m = np.isfinite(d); v = np.round(np.where(m, d, 0) * 16) / 16 + 32768.0
    R = np.floor(v / 256); G = np.floor(v) - R * 256; Bc = np.round((v - np.floor(v)) * 256) + 2
    rgba = np.dstack([R, G, Bc, np.where(m, 255, 0)]).astype('uint8'); rgba[~m, :3] = 0
    assert ((rgba[..., 2][m] & 3) == 2).all()
    os.makedirs(os.path.dirname(out), exist_ok=True)
    Image.fromarray(rgba, 'RGBA').save(out, 'WEBP', lossless=True, quality=100, method=2, exact=True)
    if (np.asarray(Image.open(out).convert('RGBA'))[m] != rgba[m]).any(): raise RuntimeError('webp mismatch ' + out)
def cell(f):
    m = re.match(r'w(m?)(\d+)s(\d+)\.tif', os.path.basename(f)); lon = (-1 if m.group(1) else 1) * int(m.group(2)); lat = int(m.group(3))
    out = W + 'z13parts/'; os.makedirs(out, exist_ok=True)
    ts = [t for t in mercantile.tiles(lon, lat, lon + 1, lat + 1, Z) if f'{t.x}_{t.y}' in K13 or region(t)]
    if not ts: return (f, 0, 0)
    x0 = min(t.x for t in ts); x1 = max(t.x for t in ts) + 1; y0 = min(t.y for t in ts); y1 = max(t.y for t in ts) + 1
    tr = Affine(RES, 0, -R0 + x0 * 256 * RES, 0, -RES, R0 - y0 * 256 * RES); n = 0
    with rasterio.open(f) as src, WarpedVRT(src, crs='EPSG:3857', transform=tr, width=(x1 - x0) * 256, height=(y1 - y0) * 256, resampling=Resampling.bilinear, src_nodata=float('nan'), nodata=float('nan'), dtype='float32') as v:
        for t in ts:
            a = v.read(1, window=rasterio.windows.Window((t.x - x0) * 256, (t.y - y0) * 256, 256, 256))
            if np.isfinite(a).any(): np.save(out + f'{t.x}_{t.y}.{os.path.basename(f)[:-4]}.npy', a.astype('float32')); n += 1
    return (f, len(ts), n)
def merge(item):
    k, fs = item; a = None
    for f in sorted(fs):
        g = np.load(f); a = g if a is None else np.where(np.isfinite(a), a, g)
    if k in K13: x, y = map(int, k.split('_')); enc(a, f'{W}tiles/gem15-v11/13/{x}/{y}.webp')
    return k, a
if __name__ == '__main__':
    step = sys.argv[2] if len(sys.argv) > 2 else 'all'; t0 = time.time()
    if step in ('all', 'warp'):
        fs = [f for f in sorted(glob.glob(W + 'src/*.tif'), key=os.path.getsize, reverse=True)]
        with Pool(int(os.environ.get('NP', '6'))) as p:
            for r in p.imap_unordered(cell, fs): print(os.path.basename(r[0]), 'tiles', r[1], 'with data', r[2], flush=True)
        print('WARP_DONE %.0fs' % (time.time() - t0), time.strftime('%H:%M:%S'), flush=True)
    if step in ('all', 'encode'):
        parts = {}
        for f in glob.glob(W + 'z13parts/*.npy'): parts.setdefault(os.path.basename(f).split('.')[0], []).append(f)
        L = {}; idx = {'13': []}
        with Pool(7) as pool:
            for k, a in pool.imap_unordered(merge, list(parts.items()), chunksize=16):
                L[tuple(map(int, k.split('_')))] = a
                if k in K13: idx['13'].append(k)
        miss = sorted(K13 - set(idx['13'])); print('z13 written', len(idx['13']), 'of v1', len(K13), 'missing', len(miss), miss[:20], flush=True)
        rep = {'z13_missing': miss}
        for z in range(12, 7, -1):
            P = {}
            for (x, y) in L: P.setdefault((x // 2, y // 2), []).append((x, y))
            N = {}; idx[str(z)] = []; want = set(V1.get(str(z), []))
            for (px, py), ch in P.items():
                big = np.full((512, 512), np.nan, 'float32')
                for (x, y) in ch: dx, dy = x - 2 * px, y - 2 * py; big[dy * 256:(dy + 1) * 256, dx * 256:(dx + 1) * 256] = L[(x, y)]
                with warnings.catch_warnings():
                    warnings.simplefilter('ignore'); d = np.nanmean(big.reshape(256, 2, 256, 2), axis=(1, 3)).astype('float32')
                N[(px, py)] = d
                if f'{px}_{py}' in want and np.isfinite(d).sum() >= 16: idx[str(z)].append(f'{px}_{py}'); enc(d, f'{W}tiles/gem15-v11/{z}/{px}/{py}.webp')
            L = N; rep[f'z{z}_missing'] = sorted(want - set(idx[str(z)]))
            print('z', z, len(idx[str(z)]), 'of v1', len(want), flush=True)
        for z in idx: idx[z] = sorted(idx[z])
        idx.update(v=1, gem='v1.1', src='GEM-15 v1.1 (Google Research, CC BY 4.0, experimental; This dataset is produced by Google): bare-earth dtm band, EGM2008 heights as shipped (EPSG:3855), 15 m, resampled bilinear to web-mercator z13; gs://climate-and-sustainability/gem-15_v1.1.0',
                   marker='Terrarium blue channel = 2 mod 4 marks GEM-15 pixels (LiDAR tiles are 0 mod 4); heights quantised to 1/16 m then +2/256 m',
                   keys='same tile keys as the published v1 gem15/index.json (built 13-14 Nov 2026 from GEM-15 v1)', made=time.strftime('%Y-%m-%d'))
        json.dump(idx, open(W + 'tiles/gem15-v11/index.json', 'w'), separators=(',', ':')); json.dump(rep, open(W + 'gb_report.json', 'w'))
        print('ENCODE_DONE', {k: len(v) for k, v in idx.items() if isinstance(v, list)}, '%.0fs' % (time.time() - t0), time.strftime('%H:%M:%S'), flush=True)
