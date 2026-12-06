"""GEM-15 v1.1 rebuild of the Irish LiDAR seam (6 Dec 2026, Tim pt2900u). The raw GSI LiDAR (10.3 GB) is no longer on the box, so the
published live-test packs (ie/lidar3/17/*.pak, build.py of 16 Nov 2026) are the input: their LiDAR pixels (blue = 0 mod 4, 1/64 m) are kept
exactly, their GEM-15 fill pixels (blue = 2 mod 4) are thrown away, and the fill is recomputed as build.py does it, against GEM-15 v1.1:
the LiDAR - GEM-15 offset at the LiDAR edge (smoothed along it, sigma 8 px) is added to GEM-15 v1.1 in gaps wider than ~8 px and fades to
plain GEM-15 over F = 64 px (smoothstep). The 96 px block margin is rebuilt from the neighbouring packs, so the LiDAR mask V is the one
build.py ended with (after the 2 px edge trim and fragment removal). Only difference to a run from the raw LiDAR: the edge offsets use the
LiDAR heights as published (1/64 m steps), i.e. within 1/128 m. Writes OUT/17/*.pak, OUT/z16/*.npz and OUT/z17.json; then run the pyramid
(pyramid.py with a build.py shim that imports from this file, see run_pyramid below).
usage: python3 reseam_v11.py IN OUT GEMDIR [NP]   (IN = dir with index.json + 17/*.pak; GEMDIR = v1.1 Irish DTM COGs *.tif)"""
import json, os, sys, glob, io, time, struct, warnings, numpy as np, rasterio
from rasterio.vrt import WarpedVRT
from rasterio.warp import transform_bounds, Resampling
from affine import Affine
from scipy import ndimage
from PIL import Image
from multiprocessing import Pool
warnings.filterwarnings('ignore')
R = 20037508.342789244; Z = 17; PX = 2 * R / 2 ** Z / 256; MG = 96; F = 64; N = 2048 + 2 * MG   # as build.py
IN, OUT, GEMDIR = (sys.argv[1:4] + [None, None, None])[:3] if len(sys.argv) > 3 else (None, os.environ.get('OUT', 'out'), None)
def enc(h, gm):   # = build.enc
    m = np.isfinite(h); v = np.round(np.where(m, h, 0) * 64) / 64 + 32768.0
    Rr = np.floor(v / 256); G = np.floor(v) - Rr * 256; B = np.round((v - np.floor(v)) * 256) + np.where(gm, 2, 0)
    rgba = np.dstack([Rr, G, B, np.where(m, 255, 0)]).astype('uint8'); rgba[~m, :3] = 0
    bio = io.BytesIO(); Image.fromarray(rgba, 'RGBA').save(bio, 'WEBP', lossless=True, quality=100, method=2, exact=True); b = bio.getvalue()
    if (np.asarray(Image.open(io.BytesIO(b)).convert('RGBA'))[m] != rgba[m]).any(): raise RuntimeError('webp mismatch')
    return b
def pack(tiles):   # = build.pack
    hd = [0] * 128; body = b''; off = 512
    for s in sorted(tiles): hd[2 * s] = off; hd[2 * s + 1] = len(tiles[s]); body += tiles[s]; off += len(tiles[s])
    return struct.pack('<128I', *hd) + body
def occ(slots):   # = build.occ
    d = [0] * 16
    for s in slots: d[s >> 2] |= 1 << (s & 3)
    return ''.join('%x' % x for x in d)
def unpack(path):
    """-> (h 2048x2048 float32 NaN = none, lidar mask, gem-marker mask)"""
    b = open(path, 'rb').read(); hd = struct.unpack('<128I', b[:512])
    h = np.full((2048, 2048), np.nan, 'float32'); gm = np.zeros((2048, 2048), bool)
    for s in range(64):
        off, ln = hd[2 * s], hd[2 * s + 1]
        if not ln: continue
        a = np.asarray(Image.open(io.BytesIO(b[off:off + ln])).convert('RGBA')).astype(np.float64)
        j, i = divmod(s, 8); ok = a[..., 3] >= 128
        t = a[..., 0] * 256 + a[..., 1] + (a[..., 2] - (a[..., 2].astype(int) & 3)) / 256 - 32768
        h[j * 256:(j + 1) * 256, i * 256:(i + 1) * 256] = np.where(ok, t, np.nan)
        gm[j * 256:(j + 1) * 256, i * 256:(i + 1) * 256] = ok & ((a[..., 2].astype(int) & 3) == 2)
    return h, gm
GEM = []
def init():
    global GEM, KEYS
    GEM = []
    for p in sorted(glob.glob(os.path.join(GEMDIR, '*.tif'))):
        with rasterio.open(p) as s: GEM.append((p, transform_bounds(s.crs, 'EPSG:3857', *s.bounds)))
def inter(bb, tr):
    l, t = tr.c, tr.f; r = l + N * PX; b = t - N * PX; return not (bb[2] <= l or bb[0] >= r or bb[3] <= b or bb[1] >= t)
def warp(path, tr):
    with rasterio.open(path) as s, WarpedVRT(s, crs='EPSG:3857', transform=tr, width=N, height=N, resampling=Resampling.bilinear, src_nodata=s.nodata, nodata=np.nan) as v:
        return v.read(1).astype('float32')
def one(key):
    bx, by = map(int, key.split('_')); fo = f'{OUT}/17/{key}.pak'; fz = f'{OUT}/z16/{key}.npz'
    if os.path.exists(fz) or os.path.exists(fz + '.empty'): return None
    t0 = time.time(); tr = Affine(PX, 0, bx * 2048 * PX - R - MG * PX, 0, -PX, R - by * 2048 * PX + MG * PX)
    big3 = np.full((3 * 2048, 3 * 2048), np.nan, 'float32'); gm3 = np.zeros((3 * 2048, 3 * 2048), bool)
    for dj in (-1, 0, 1):
        for di in (-1, 0, 1):
            p = f'{IN}/17/{bx + di}_{by + dj}.pak'
            if os.path.exists(p):
                h, g = unpack(p); big3[(dj + 1) * 2048:(dj + 2) * 2048, (di + 1) * 2048:(di + 2) * 2048] = h; gm3[(dj + 1) * 2048:(dj + 2) * 2048, (di + 1) * 2048:(di + 2) * 2048] = g
    s0 = 2048 - MG; h = big3[s0:s0 + N, s0:s0 + N].copy(); oldgm = gm3[s0:s0 + N, s0:s0 + N]
    V = np.isfinite(h) & ~oldgm; h[~V] = np.nan
    old_fill = int((oldgm[MG:-MG, MG:-MG] & np.isfinite(big3[s0:s0 + N, s0:s0 + N][MG:-MG, MG:-MG])).sum())
    g = np.full((N, N), np.nan, 'float32')
    for p, bb in GEM:
        if inter(bb, tr):
            a = warp(p, tr); f = np.isnan(g) & np.isfinite(a); g[f] = a[f]
    big = ~ndimage.binary_closing(V, structure=np.ones((3, 3)), iterations=4, border_value=1)
    T = big & np.isfinite(g); gm = np.zeros((N, N), bool); offs = None
    if T.any():
        Ed = V & ndimage.binary_dilation(T, structure=np.ones((3, 3))) & np.isfinite(g)
        if Ed.any():
            o = np.where(Ed, h - g, 0).astype('float32'); num = ndimage.gaussian_filter(o, 8); den = ndimage.gaussian_filter(Ed.astype('float32'), 8)
            os_ = np.where(den > 1e-3, num / np.maximum(den, 1e-6), 0).astype('float32')
            d, ind = ndimage.distance_transform_edt(~V, return_indices=True); w = np.clip(d / F, 0, 1); w = w * w * (3 - 2 * w)
            fl = T & (d < F); off = os_[ind[0], ind[1]]
            h[fl] = g[fl] + off[fl] * (1 - w[fl]); gm = fl
            ce = Ed[MG:-MG, MG:-MG]; offs = (h - g)[MG:-MG, MG:-MG][ce]
    h = h[MG:-MG, MG:-MG]; gm = gm[MG:-MG, MG:-MG]
    tiles = {}
    for j in range(8):
        for i in range(8):
            hh = h[j * 256:(j + 1) * 256, i * 256:(i + 1) * 256]
            if np.isfinite(hh).sum() >= 16: tiles[j * 8 + i] = enc(hh, gm[j * 256:(j + 1) * 256, i * 256:(i + 1) * 256])
    os.makedirs(f'{OUT}/17', exist_ok=True); os.makedirs(f'{OUT}/z16', exist_ok=True)
    if not tiles: open(fz + '.empty', 'w').close(); return None
    open(fo, 'wb').write(pack(tiles))
    q = h.reshape(1024, 2, 1024, 2); c = np.isfinite(q).sum(axis=(1, 3)); s = np.nansum(q, axis=(1, 3)); h16 = np.where(c >= 2, s / np.maximum(c, 1), np.nan).astype('float32')
    g16 = (gm.reshape(1024, 2, 1024, 2).sum(axis=(1, 3)) * 2 >= np.maximum(c, 1)) & (c >= 2)
    np.savez(fz, h=h16, g=g16)
    st = {'k': key, 'occ': occ(tiles), 'n': len(tiles), 'bytes': os.path.getsize(fo), 'valid_px': int(np.isfinite(h).sum()), 'lidar_px': int((np.isfinite(h) & ~gm).sum()),
          'fill_px': int(gm.sum()), 'old_fill_px': old_fill, 's': time.time() - t0}
    if offs is not None and offs.size: st['edge_off_med'] = float(np.median(offs)); st['edge_off_mad'] = float(np.median(np.abs(offs - np.median(offs)))); st['edge_n'] = int(offs.size)
    return st
if __name__ == '__main__':
    init(); ix = json.load(open(f'{IN}/index.json')); B = sorted(ix['p']['17']); t = time.time(); res = []
    print(len(B), 'blocks', len(GEM), 'GEM-15 v1.1 cells', time.strftime('%H:%M:%S'), flush=True)
    with Pool(int(sys.argv[4]) if len(sys.argv) > 4 else 6, initializer=init) as p:
        for i, r in enumerate(p.imap_unordered(one, B, chunksize=2)):
            if r: res.append(r)
            if i % 100 == 0: print(i, len(B), len(res), '%.0fs' % (time.time() - t), time.strftime('%H:%M:%S'), flush=True)
    json.dump(res, open(f'{OUT}/z17.json', 'w')); print('RESEAM_DONE', len(res), 'packs', '%.0fs' % (time.time() - t), time.strftime('%H:%M:%S'), flush=True)
