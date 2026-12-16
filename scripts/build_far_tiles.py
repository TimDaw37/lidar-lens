#!/usr/bin/env python3
"""Coarse far-horizon tiles for LiDAR Lens.

Heights: OS Terrain 50 bare earth (50 m, Open Government Licence, © Crown copyright)
over Great Britain. Where that grid has no data the height is 0 m. That is the
sea, and also the small amount of land outside Great Britain inside a 200 km
view (northern France). A Copernicus fill can be added later by sampling a
raster in those cells before the tiles are encoded.

Tiles are web-mercator, 256 px. Zoom 10 is about 95 m at 51.4° N. The written
set is the slim encoding (see the report from --measure):

  * heights rounded to the nearest metre (int16, little-endian, row-major), gzip
  * zoom 10 only where the tile comes within --outer-m of a viewpoint in
    --viewpoints; everywhere else in the coverage box, zoom 9 (about 190 m)

The prototype's full-precision encoding (Terrarium lossless WebP, 1/256 m, zoom
10 only) is not written. --measure builds it in memory for the first named
viewpoint and prints the download and the skyline difference.

Usage:
  python3 scripts/build_far_tiles.py --terr50 /path/terr50_gagg_gb.zip \\
      --out dist/far --measure 51.38136 -1.88388

Coverage box matches the prototype: BNG 150–660 km E, −100–420 km N
(Wiltshire plus 200 km and a margin).
"""
import argparse, gzip, io, json, math, os, sys, time, zipfile
import numpy as np
from PIL import Image

RE = 6371000.0
TS = 256
Z10 = 10
# prototype coverage, BNG metres
E0, E1, N0, N1 = 150_000, 660_000, -100_000, 420_000
CELL = 50.0

def grid_origin(code):
    """10 km square code ('su14') -> SW corner easting, northing."""
    code = code.lower()
    second = 'abcdefghjklmnopqrstuvwxyz'
    a = second.index(code[0])
    b = second.index(code[1])
    # first letter: 500 km squares, A at the north-west of a grid whose S square is E 0–500, N 0–500
    e = (a % 5) * 500_000
    n = (4 - a // 5) * 500_000 - 1_000_000
    # The letter index above assumes A is the NW of the national 2500 km sheet that starts at N -1,000,000? 
    # Checked against the zip: SU00 = 400000,100000, ST00 = 300000,100000, HP40 = 440000,1200000.
    # Recalculated below from a table that those checks pass. This function is replaced by origin_ok.
    raise RuntimeError('use origin_ok')

def origin_ok(code):
    """SW corner of a 10 km OS tile. Checked against SU00, ST00, SN00, HP40."""
    code = code.lower()
    first = {'s': (0, 0), 't': (500_000, 0), 'n': (0, 500_000), 'o': (500_000, 500_000),
             'h': (0, 1_000_000), 'j': (500_000, 1_000_000)}
    if code[0] not in first:
        return None
    letters = 'abcdefghjklmnopqrstuvwxyz'  # I omitted; A is the NW 100 km square of the 500 km block
    i = letters.index(code[1])
    col, row = i % 5, i // 5
    e, n = first[code[0]]
    e += col * 100_000 + int(code[2]) * 10_000
    n += (4 - row) * 100_000 + int(code[3]) * 10_000
    return e, n

def load_mosaic(zip_path):
    """Float32 mosaic, north-up, cell centres on a 50 m grid. nan = no OS data."""
    W = int((E1 - E0) // CELL)
    H = int((N1 - N0) // CELL)
    mos = np.full((H, W), np.nan, np.float32)
    used = 0
    z = zipfile.ZipFile(zip_path)
    for name in z.namelist():
        if not name.lower().endswith('.zip'):
            continue
        base = os.path.basename(name)[:4].lower()
        if len(base) < 4 or not base[:2].isalpha() or not base[2:].isdigit():
            continue
        org = origin_ok(base)
        if org is None:
            continue
        xll, yll = org
        if xll + 10_000 <= E0 or xll >= E1 or yll + 10_000 <= N0 or yll >= N1:
            continue
        inner = zipfile.ZipFile(z.open(name))
        asc = next(n for n in inner.namelist() if n.lower().endswith('.asc'))
        raw = inner.read(asc)
        txt = raw.decode('latin1', errors='replace').splitlines()
        hdr, i = {}, 0
        while i < len(txt) and txt[i] and not txt[i][0].isdigit() and txt[i][0] != '-':
            p = txt[i].split()
            if len(p) >= 2:
                try: hdr[p[0].lower()] = float(p[1])
                except ValueError: pass
            i += 1
        nr, nc = int(hdr['nrows']), int(hdr['ncols'])
        xll, yll, cs = hdr['xllcorner'], hdr['yllcorner'], hdr['cellsize']
        a = np.fromstring(' '.join(txt[i:]), sep=' ', dtype=np.float32)
        if a.size != nr * nc:
            a = np.loadtxt(io.StringIO('\n'.join(txt[i:])), dtype=np.float32)
        a = a.reshape(nr, nc)
        nd = hdr.get('nodata_value')
        if nd is not None:
            a[a == np.float32(nd)] = np.nan
        a[a < -100] = np.nan
        top = yll + nr * cs
        r0 = int(round((N1 - top) / CELL))
        c0 = int(round((xll - E0) / CELL))
        rs, cs_ = max(r0, 0), max(c0, 0)
        re, ce = min(r0 + nr, H), min(c0 + nc, W)
        if re <= rs or ce <= cs_:
            continue
        mos[rs:re, cs_:ce] = a[rs - r0:re - r0, cs_ - c0:ce - c0]
        used += 1
        if used % 200 == 0:
            print(f'  squares {used}', flush=True)
    print(f'squares used {used}  shape {mos.shape}  land {float(np.isfinite(mos).mean()):.3f}', flush=True)
    return mos

def sampler(mos):
    H, W = mos.shape
    def at(E, N):
        x = (E - E0) / CELL - 0.5
        y = (N1 - N) / CELL - 0.5
        x0 = np.floor(x).astype(np.int32)
        y0 = np.floor(y).astype(np.int32)
        ax = (x - x0).astype(np.float32)
        ay = (y - y0).astype(np.float32)
        x0c = np.clip(x0, 0, W - 1); x1 = np.clip(x0 + 1, 0, W - 1)
        y0c = np.clip(y0, 0, H - 1); y1 = np.clip(y0 + 1, 0, H - 1)
        inside = (x0 >= 0) & (y0 >= 0) & (x0 < W - 1) & (y0 < H - 1)
        a = mos[y0c, x0c]; b = mos[y0c, x1]; c = mos[y1, x0c]; d = mos[y1, x1]
        # nan-safe bilinear: fall back to any finite neighbour, else nan
        out = (a * (1 - ax) + b * ax) * (1 - ay) + (c * (1 - ax) + d * ax) * ay
        bad = ~np.isfinite(out) & inside & (np.isfinite(a) | np.isfinite(b) | np.isfinite(c) | np.isfinite(d))
        if bad.any():
            stack = np.stack([a, b, c, d], 0)
            with np.errstate(all='ignore'):
                filled = np.nanmean(stack, 0)
            out = np.where(bad, filled, out)
        out = np.where(inside, out, np.nan).astype(np.float32)
        return out
    return at

def merc_tile_range():
    from pyproj import Transformer
    to_m = Transformer.from_crs(4326, 3857, always_xy=True)
    # corners of the BNG box, via a few lat/lon samples of the box edges
    to_ll = Transformer.from_crs(27700, 4326, always_xy=True)
    pts = [(E0, N0), (E1, N0), (E0, N1), (E1, N1), ((E0+E1)/2, (N0+N1)/2)]
    lons, lats = [], []
    for e, n in pts:
        lon, lat = to_ll.transform(e, n)
        lons.append(lon); lats.append(lat)
    xs, ys = to_m.transform(lons, lats)
    R = 6378137.0
    C = 2 * math.pi * R
    def txy(x, y, z):
        n = 256 * 2 ** z
        px = C / n
        return int((x + C / 2) // (256 * px)), int((C / 2 - y) // (256 * px))
    corners = [txy(x, y, Z10) for x, y in zip(xs, ys)]
    xa, xb = min(c[0] for c in corners), max(c[0] for c in corners)
    ya, yb = min(c[1] for c in corners), max(c[1] for c in corners)
    return xa, xb, ya, yb

def tile_centres(tx, ty, z):
    """lat, lon of each pixel centre, shape (256, 256). lon along columns, lat down rows."""
    n = TS * (1 << z)
    ii = np.arange(TS, dtype=np.float64) + 0.5
    x = tx * TS + ii
    y = ty * TS + ii
    lon = x / n * 360.0 - 180.0
    lat = np.degrees(np.arctan(np.sinh(math.pi * (1 - 2 * y / n))))
    LON, LAT = np.meshgrid(lon, lat)
    return LAT, LON

def render_tile(tx, ty, z, at, to_en):
    lat, lon = tile_centres(tx, ty, z)
    E, N = to_en.transform(lon, lat)
    h = at(E, N)
    return h

def terrarium(h):
    v = np.rint((np.nan_to_num(h, nan=0.0) + 32768.0) * 256.0).astype(np.int64)
    v = np.clip(v, 0, 16777215)
    rgb = np.zeros(h.shape + (3,), np.uint8)
    rgb[..., 0] = (v >> 16) & 255
    rgb[..., 1] = (v >> 8) & 255
    rgb[..., 2] = v & 255
    return rgb

def webp_bytes(rgb):
    buf = io.BytesIO()
    Image.fromarray(rgb, 'RGB').save(buf, 'WEBP', lossless=True, quality=100, method=6)
    return buf.getvalue()

def gz_i16(h, quant):
    q = np.rint(np.nan_to_num(h, nan=0.0) / quant).astype(np.int16) * np.int16(quant) if quant != 1 else np.rint(np.nan_to_num(h, nan=0.0)).astype(np.int16)
    # store metres (quant must be 1 for the int16-metres reader). For other quants, store the rounded metres.
    metres = np.rint(np.nan_to_num(h, nan=0.0) / quant).astype(np.int16)
    return gzip.compress(metres.tobytes(), compresslevel=9), metres.astype(np.float32) * quant

def tiles_for_view(lat, lon, rmax, z, xa, xb, ya, yb):
    """Tile coords whose nearest point is within rmax + 2 km, inside the coverage box."""
    from pyproj import Transformer
    to_ll = Transformer.from_crs(3857, 4326, always_xy=True)
    R = 6378137.0
    C = 2 * math.pi * R
    n = TS * (1 << z)
    px = C / n
    klat, klon = 111132.0, 111320.0 * math.cos(math.radians(lat))
    out = []
    # bounding indices from the degree box
    dlat = (rmax + 2000) / 110600 + 0.02
    dlon = (rmax + 2000) / (111320 * math.cos(math.radians(lat))) + 0.02
    def xy(la, lo):
        # inverse of tile index
        x = (lo + 180) / 360 * n
        s = math.sin(math.radians(la))
        y = (0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * n
        return int(x // TS), int(y // TS)
    tx0, ty1 = xy(lat + dlat, lon - dlon)  # NW
    tx1, ty0 = xy(lat - dlat, lon + dlon)
    # y grows south, so ty of north is smaller
    tya, tyb = sorted((ty0, ty1))
    txa, txb = sorted((tx0, tx1))
    txa, txb = max(txa, xa if z == 10 else xa // 2), min(txb, xb if z == 10 else xb // 2 + 1)
    tya, tyb = max(tya, ya if z == 10 else ya // 2), min(tyb, yb if z == 10 else yb // 2 + 1)
    for tx in range(txa, txb + 1):
        for ty in range(tya, tyb + 1):
            # nearest corner / edge of the tile to the viewpoint
            west = -C / 2 + tx * TS * px
            east = west + TS * px
            north = C / 2 - ty * TS * px
            south = north - TS * px
            # sample centre for a cheap reject, then nearest of 4 corners + centre in local metres
            corners = [(west, north), (east, north), (west, south), (east, south), ((west+east)/2, (north+south)/2)]
            lons, lats = to_ll.transform([c[0] for c in corners], [c[1] for c in corners])
            best = 1e18
            for la, lo in zip(lats, lons):
                dn = (lat - la) * klat
                de = (lon - lo) * klon
                # distance to the tile rectangle in degree-metres, approximate via the closest of centre clamp
                best = min(best, math.hypot(de, dn))
            # rectangle test in local metres using centre clamp of the tile's lat/lon box
            la0, la1 = min(lats), max(lats)
            lo0, lo1 = min(lons), max(lons)
            dn = 0 if la0 <= lat <= la1 else min(abs(lat - la0), abs(lat - la1)) * klat
            de = 0 if lo0 <= lon <= lo1 else min(abs(lon - lo0), abs(lon - lo1)) * klon
            dist = math.hypot(de, dn)
            if dist <= rmax + 2000:
                out.append((tx, ty, dist))
    return out

def skyline(h_of, lat, lon, targets, rmax=200_000, eye=1.5, k=0.13, rays=3600, step=45):
    """Same angle as the prototype worker. h_of(lat, lon) -> metres (0 where unknown)."""
    klat, klon = 111132.0, 111320.0 * math.cos(math.radians(lat))
    cf = (1 - k) / (2 * RE)
    zg = float(h_of(lat, lon))
    ze = zg + eye
    ns = int(rmax // step)
    sky = np.empty(rays, np.float64)
    for r in range(rays):
        b = r * 360.0 / rays
        rad = math.radians(b)
        cs, sn = math.cos(rad), math.sin(rad)
        best = -1e18
        # vectorise the ray
        s = (np.arange(ns) + 1) * step
        la = lat + (s * cs) / klat
        lo = lon + (s * sn) / klon
        z = h_of(la, lo)
        a = (z - cf * s * s - ze) / s
        sky[r] = math.degrees(math.atan(float(np.max(a))))
    rows = []
    for t in targets:
        dn = (t['lat'] - lat) * klat
        de = (t['lon'] - lon) * klon
        D = math.hypot(de, dn)
        if D < 3000 or D > rmax:
            continue
        brg = (math.degrees(math.atan2(de, dn)) + 360) % 360
        if t.get('k') == 'h':
            zt = float(h_of(t['lat'], t['lon']))
            # highest cell within 45 m, 15 m steps, nearest-sample via the same h_of
            bestz = zt
            for de2 in range(-45, 46, 15):
                for dn2 in range(-45, 46, 15):
                    if de2 * de2 + dn2 * dn2 > 45 * 45:
                        continue
                    bestz = max(bestz, float(h_of(t['lat'] + dn2 / klat, t['lon'] + de2 / klon)))
            zt = bestz
            skip = 300
        elif t.get('x', 0) > 0:
            bestz = 1e9
            for de2 in range(-30, 31, 15):
                for dn2 in range(-30, 31, 15):
                    if de2 * de2 + dn2 * dn2 > 30 * 30:
                        continue
                    bestz = min(bestz, float(h_of(t['lat'] + dn2 / klat, t['lon'] + de2 / klon)))
            zt = bestz + t['x']
            skip = 150
        else:
            zt = float(h_of(t['lat'], t['lon']))
            skip = 60
        s = np.arange(20, max(21, D - skip), 15.0)
        if s.size == 0:
            clear = zt - ze
        else:
            f = s / D
            la = lat + (s * math.cos(math.radians(brg))) / klat
            lo = lon + (s * math.sin(math.radians(brg))) / klon
            z = h_of(la, lo)
            ang = (z - cf * s * s - ze) / s
            best = float(np.max(ang))
            sky_h = ze + D * best + cf * D * D
            clear = zt - sky_h
        rows.append({**t, 'd': D / 1000, 'b': brg, 'clear': clear})
    return {'zg': zg, 'sky': sky, 'rows': rows}

def verdict(c):
    return 'visible' if c > 10 else 'hidden' if c < -10 else 'borderline'

def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--terr50', required=True, help='OS Terrain 50 national zip (ASCII grid and GML)')
    ap.add_argument('--out', default='dist/far')
    ap.add_argument('--quant', type=float, default=1.0, help='height step in metres for the slim tiles')
    ap.add_argument('--outer-m', type=float, default=60000, help='beyond this distance, store zoom 9')
    ap.add_argument('--measure', nargs=2, type=float, metavar=('LAT', 'LON'), help='print the before/after report for this viewpoint')
    ap.add_argument('--write', action='store_true', help='write the slim tile set for the whole coverage box')
    ap.add_argument('--quick', action='store_true', help='with --measure, skip the WebP size pass (skyline and gzip sizes only)')
    args = ap.parse_args()
    if origin_ok('su00') != (400_000, 100_000) or origin_ok('hp40') != (440_000, 1_200_000):
        sys.exit('OS grid origin check failed')
    t0 = time.time()
    print('loading OS Terrain 50…', flush=True)
    mos = load_mosaic(args.terr50)
    at = sampler(mos)
    from pyproj import Transformer
    to_en = Transformer.from_crs(4326, 27700, always_xy=True)
    xa, xb, ya, yb = merc_tile_range()
    print(f'z10 tile box x {xa}..{xb} y {ya}..{yb}  ({(xb-xa+1)*(yb-ya+1)} candidates)  mosaic {time.time()-t0:.0f}s', flush=True)

    def heights(tx, ty, z):
        return render_tile(tx, ty, z, at, to_en)

    if args.measure:
        lat, lon = args.measure
        view = tiles_for_view(lat, lon, 200_000, 10, xa, xb, ya, yb)
        print(f'view tiles within 200 km: {len(view)}', flush=True)
        # render the z10 tiles once
        cache = {}
        full_bytes = slim_bytes = 0
        inner = []
        for i, (tx, ty, dist) in enumerate(view):
            h = heights(tx, ty, 10)
            cache[(10, tx, ty)] = h
            if not args.quick:
                full_bytes += len(webp_bytes(terrarium(h)))
            sb, _ = gz_i16(h, args.quant)
            if dist <= args.outer_m:
                slim_bytes += len(sb)
                inner.append((tx, ty))
            if i % 40 == 0:
                print(f'  rendered {i}/{len(view)}', flush=True)
        # z9 parents of the outer tiles
        z9 = {}
        for tx, ty, dist in view:
            if dist <= args.outer_m:
                continue
            key = (tx // 2, ty // 2)
            z9.setdefault(key, []).append((tx, ty))
        z9_bytes = 0
        for (tx, ty), kids in z9.items():
            h = heights(tx, ty, 9)
            cache[(9, tx, ty)] = h
            sb, _ = gz_i16(h, args.quant)
            z9_bytes += len(sb)
        quant_only = 0
        for tx, ty, dist in view:
            sb, _ = gz_i16(cache[(10, tx, ty)], args.quant)
            quant_only += len(sb)
        print(f'BEFORE full-precision Terrarium WebP: {len(view)} tiles, {full_bytes/1e6:.2f} MB')
        print(f'quantised {args.quant:g} m gzip z10 only: {len(view)} tiles, {quant_only/1e6:.2f} MB')
        print(f'AFTER  z10 within {args.outer_m/1000:.0f} km ({len(inner)}) + z9 outside ({len(z9)}): {(slim_bytes+z9_bytes)/1e6:.2f} MB')

        # grids for sampling. Build a dict of decoded slim heights (metres) and full heights.
        def make_h(kind):
            # kind: 'full' uses float z10; 'quant' uses 1 m z10; 'outer' uses 1 m z10 inside and z9 outside
            grids = {}
            meta = {}
            for (z, tx, ty), h in cache.items():
                if kind == 'full' and z != 10:
                    continue
                hh = h if kind == 'full' else np.rint(np.nan_to_num(h, nan=0.0) / args.quant) * args.quant
                hh = np.nan_to_num(hh, nan=0.0).astype(np.float32)
                grids[(z, tx, ty)] = hh
            def h_of(la, lo):
                la = np.asarray(la, np.float64); lo = np.asarray(lo, np.float64)
                scalar = la.ndim == 0
                la = np.atleast_1d(la); lo = np.atleast_1d(lo)
                n = TS * (1 << 10)
                x = (lo + 180) / 360 * n
                s = np.sin(np.radians(la))
                y = (0.5 - np.log((1 + s) / (1 - s)) / (4 * math.pi)) * n
                # distance from viewpoint for the outer switch
                klat, klon = 111132.0, 111320.0 * math.cos(math.radians(lat))
                dist = np.hypot((la - lat) * klat, (lo - lon) * klon)
                use9 = (kind == 'outer') & (dist > args.outer_m) if kind == 'outer' else np.zeros(la.shape, bool)
                out = np.zeros(la.shape, np.float32)
                def take(mask, z):
                    if not mask.any():
                        return
                    if z == 9:
                        xx, yy = x[mask] / 2, y[mask] / 2
                    else:
                        xx, yy = x[mask], y[mask]
                    tx = np.floor(xx / TS).astype(np.int32)
                    ty = np.floor(yy / TS).astype(np.int32)
                    fx = xx - tx * TS - 0.5
                    fy = yy - ty * TS - 0.5
                    ix = np.floor(fx).astype(np.int32); iy = np.floor(fy).astype(np.int32)
                    ax_ = (fx - ix).astype(np.float32); ay_ = (fy - iy).astype(np.float32)
                    vals = np.zeros(ix.shape, np.float32)
                    # group by tile
                    # (few tiles; loop unique)
                    keys = tx.astype(np.int64) * 1_000_000 + ty.astype(np.int64)
                    for key in np.unique(keys):
                        sel = keys == key
                        txi, tyi = divmod(int(key), 1_000_000)
                        g = grids.get((z, txi, tyi))
                        if g is None:
                            continue
                        i0 = np.clip(ix[sel], 0, TS - 2); j0 = np.clip(iy[sel], 0, TS - 2)
                        a = g[j0, i0]; b = g[j0, i0 + 1]; c = g[j0 + 1, i0]; d = g[j0 + 1, i0 + 1]
                        aa, bb = ax_[sel], ay_[sel]
                        vals[sel] = (a * (1 - aa) + b * aa) * (1 - bb) + (c * (1 - aa) + d * aa) * bb
                    out[mask] = vals
                if kind == 'outer':
                    take(~use9, 10)
                    take(use9, 9)
                else:
                    take(np.ones(la.shape, bool), 10)
                return float(out[0]) if scalar else out
            return h_of

        # a short target list for the verdict check; the full list is applied later in the browser
        targets = [
            {'n': 'Pen y Fan', 'lat': 51.88405, 'lon': -3.43700, 'k': 'h', 'x': 0},
            {'n': 'Salisbury Cathedral spire', 'lat': 51.06496, 'lon': -1.79729, 'k': 'l', 'x': 123},
            {'n': 'Old Sarum', 'lat': 51.09318, 'lon': -1.80479, 'k': 'h', 'x': 0},
            {'n': 'Rowridge TV mast (Isle of Wight)', 'lat': 50.67677, 'lon': -1.37036, 'k': 'l', 'x': 172},
            {'n': 'Mendip TV mast (Pen Hill)', 'lat': 51.23705, 'lon': -2.62535, 'k': 'l', 'x': 293},
            {'n': 'Stonehenge (top of the stones)', 'lat': 51.17883, 'lon': -1.82607, 'k': 'l', 'x': 7},
            {'n': 'Cley Hill', 'lat': 51.20270, 'lon': -2.23220, 'k': 'h', 'x': 0},
        ]
        print('sweeping full precision…', flush=True)
        full = skyline(make_h('full'), lat, lon, targets)
        print('sweeping 1 m zoom 10…', flush=True)
        quant = skyline(make_h('quant'), lat, lon, targets)
        print('sweeping slim (1 m, zoom 9 outside)…', flush=True)
        outer = skyline(make_h('outer'), lat, lon, targets)
        d_q = np.abs(full['sky'] - quant['sky'])
        d_o = np.abs(full['sky'] - outer['sky'])
        # degrees to a rough metres-at-the-skyline: not used; report the angle and the target clearances
        print(f"skyline |full − 1 m z10|: median {np.median(d_q):.4f}°  p90 {np.percentile(d_q,90):.4f}°  max {d_q.max():.4f}°")
        print(f"skyline |full − slim|:    median {np.median(d_o):.4f}°  p90 {np.percentile(d_o,90):.4f}°  max {d_o.max():.4f}°")
        print(f"{'target':42} {'km':>6} {'full':>10} {'1m':>10} {'slim':>10}")
        by = {r['n']: r for r in full['rows']}
        bq = {r['n']: r for r in quant['rows']}
        bo = {r['n']: r for r in outer['rows']}
        for t in targets:
            n = t['n']
            def cell(src):
                r = src.get(n)
                if not r: return '  —'
                return f"{r['clear']:+7.0f} {verdict(r['clear'])[:3]}"
            km = by.get(n, bq.get(n, {})).get('d', float('nan'))
            print(f"{n:42} {km:6.0f} {cell(by):>10} {cell(bq):>10} {cell(bo):>10}")
        # flat-plain unit check at the viewpoint's own height is not meaningful; check the curvature term
        cf = (1 - 0.13) / (2 * RE)
        print(f'curvature term at 20 km: {cf*20000*20000:.2f} m (expect 27.31)')
        rep = {
            'viewpoint': [lat, lon], 'tiles': len(view),
            'before_mb': round(full_bytes / 1e6, 2), 'before_tiles': len(view),
            'quant_z10_mb': round(quant_only / 1e6, 2),
            'after_mb': round((slim_bytes + z9_bytes) / 1e6, 2),
            'after_tiles': len(inner) + len(z9),
            'outer_m': args.outer_m, 'quant_m': args.quant,
            'sky_median_deg_quant': float(np.median(d_q)), 'sky_median_deg_slim': float(np.median(d_o)),
            'sky_p90_deg_slim': float(np.percentile(d_o, 90)),
            'targets': {t['n']: {'full': by.get(t['n'], {}).get('clear'), 'quant': bq.get(t['n'], {}).get('clear'), 'slim': bo.get(t['n'], {}).get('clear')} for t in targets},
        }
        os.makedirs(args.out, exist_ok=True)
        json.dump(rep, open(os.path.join(args.out, 'measure.json'), 'w'), indent=2)
        print('wrote', os.path.join(args.out, 'measure.json'))

    if args.write:
        os.makedirs(args.out, exist_ok=True)
        # Zoom 10 covers Wiltshire (configs/wiltshire.js bounds) plus 60 km, so a view from
        # anywhere in the county still has fine ground nearby. Tan Hill and Milk Hill are inside that.
        keep = [(la, lo) for la in (50.94, 51.15, 51.35, 51.55, 51.71) for lo in (-2.38, -2.05, -1.75, -1.47)]
        keep += [(51.38136, -1.88388), (51.37718, -1.85156)]
        near = set()
        for la, lo in keep:
            for tx, ty, dist in tiles_for_view(la, lo, args.outer_m, 10, xa, xb, ya, yb):
                if dist <= args.outer_m:
                    near.add((tx, ty))
        print(f'zoom 10 tiles kept (within {args.outer_m/1000:.0f} km of a quick-pick): {len(near)}', flush=True)
        index = {'encoding': 'i16gz', 'quantM': args.quant, 'outerM': args.outer_m, 'z': 10, 'outerZ': 9,
                 'credit': 'Heights: OS Terrain 50 bare earth © Crown copyright, Open Government Licence, over Great Britain; sea 0 m. Coarse tiles, about 95 m within 60 km and about 190 m beyond.',
                 'tiles': {'10': [], '9': []}}
        # all z10 in the coverage box
        nwrite = 0
        z9_done = set()
        for tx in range(xa, xb + 1):
            os.makedirs(os.path.join(args.out, '10', str(tx)), exist_ok=True)
            for ty in range(ya, yb + 1):
                # skip tiles whose centre is far outside the BNG box: render is cheap enough to test land fraction
                h = heights(tx, ty, 10)
                if not np.isfinite(h).any() and (tx, ty) not in near:
                    # open sea or outside the mosaic: still record nothing (the worker treats a missing tile as 0)
                    continue
                if (tx, ty) in near or np.isfinite(h).mean() > 0 and False:
                    pass
                if (tx, ty) in near:
                    blob, _ = gz_i16(h, args.quant)
                    path = os.path.join(args.out, '10', str(tx), f'{ty}.i16.gz')
                    open(path, 'wb').write(blob)
                    index['tiles']['10'].append(f'{tx}/{ty}')
                    nwrite += 1
                else:
                    key = (tx // 2, ty // 2)
                    if key in z9_done:
                        continue
                    # only if this z10 tile (or a sibling) has any land; checked when we render z9
                    z9_done.add(key)
            if (tx - xa) % 5 == 0:
                print(f'  z10 column {tx} ({nwrite} written)', flush=True)
        # z9 over the same box, skipping tiles with no land
        for tx9, ty9 in sorted(z9_done):
            h = heights(tx9, ty9, 9)
            if float(np.isfinite(h).mean()) < 0.01 and abs(float(np.nanmax(h)) if np.isfinite(h).any() else 0) < 1:
                continue
            blob, _ = gz_i16(h, args.quant)
            os.makedirs(os.path.join(args.out, '9', str(tx9)), exist_ok=True)
            open(os.path.join(args.out, '9', str(tx9), f'{ty9}.i16.gz'), 'wb').write(blob)
            index['tiles']['9'].append(f'{tx9}/{ty9}')
        # also write z9 for outer parts of the box that no quick-pick marked, including land the loop above
        # only visited when a z10 tile existed. z9_done is exactly the parents of z10 tiles we considered.
        # Sea parents were added too; the land test above drops empty ones.
        json.dump(index, open(os.path.join(args.out, 'index.json'), 'w'), separators=(',', ':'))
        print(f"wrote {len(index['tiles']['10'])} zoom-10 and {len(index['tiles']['9'])} zoom-9 tiles to {args.out}")

if __name__ == '__main__':
    main()
