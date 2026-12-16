#!/usr/bin/env python3
"""Names for Far horizon.

Reads an Overpass `out body` dump of natural=peak nodes (OSM, ODbL) and adds a
short hand list of landmarks with their structure height in metres. Writes the
compact JSON the page fetches (far/names.json).

Clutter dropped: names such as Wireless Station, trig points, tumuli, barrows,
reservoirs, sewage works. When one name is used by several summits, the highest
keeps the plain name and a much lower namesake is dropped, so a minor
Cleeve Hill is not labelled as the Cotswold Cleeve Hill. Two summits of similar
height keep a region in the name.

Usage:
  python3 scripts/build_far_names.py --peaks /tmp/peaks.json --out site/vendor/far-names.json
"""
import argparse, json, math, re

# Structure height above the local ground (min within 30 m). Sources: OSM height tag
# where it was present (checked 16 Dec 2026), otherwise the published height.
# k = 'l' landmark, 'h' hill (the peak list covers hills; these are structures).
LANDMARKS = [
    # Salisbury Cathedral spire, 123 m (404 ft) above the floor. Way centre, OSM.
    {'n': 'Salisbury Cathedral spire', 'lat': 51.06496, 'lon': -1.79729, 'k': 'l', 'x': 123},
    # Tallest sarsen trilithons are about 7 m to the lintel. The monument way, OSM.
    {'n': 'Stonehenge (top of the stones)', 'lat': 51.17883, 'lon': -1.82607, 'k': 'l', 'x': 7},
    # OSM height=49
    {'n': "King Alfred's Tower", 'lat': 51.11487, 'lon': -2.36503, 'k': 'l', 'x': 49},
    # OSM height=38
    {'n': 'Lansdowne Monument (Cherhill)', 'lat': 51.42278, 'lon': -1.93272, 'k': 'l', 'x': 38},
    # OSM height=20, on the hill
    {'n': 'Broadway Tower', 'lat': 52.02421, 'lon': -1.83577, 'k': 'l', 'x': 20},
    # OSM height=172
    {'n': 'Rowridge TV mast (Isle of Wight)', 'lat': 50.67677, 'lon': -1.37036, 'k': 'l', 'x': 172},
    # OSM height=293
    {'n': 'Mendip TV mast (Pen Hill)', 'lat': 51.23705, 'lon': -2.62535, 'k': 'l', 'x': 293},
    # OSM height=151.9
    {'n': 'Hannington TV mast', 'lat': 51.30798, 'lon': -1.24467, 'k': 'l', 'x': 152},
    # OSM height tags, Dec 2026
    {'n': 'Wenvoe TV mast', 'lat': 51.45931, 'lon': -3.28161, 'k': 'l', 'x': 260},
    {'n': 'Stockland Hill TV mast', 'lat': 50.80718, 'lon': -3.10499, 'k': 'l', 'x': 235},
    {'n': 'Ridge Hill TV mast', 'lat': 51.99746, 'lon': -2.53991, 'k': 'l', 'x': 164},
    {'n': 'Preseli TV mast', 'lat': 51.94436, 'lon': -4.66102, 'k': 'l', 'x': 235},
    {'n': 'Caradon Hill TV mast', 'lat': 50.51138, 'lon': -4.43672, 'k': 'l', 'x': 238},
    {'n': 'Huntshaw Cross TV mast', 'lat': 50.97927, 'lon': -4.09878, 'k': 'l', 'x': 164},
    {'n': 'North Hessary Tor TV mast', 'lat': 50.55022, 'lon': -4.00833, 'k': 'l', 'x': 196},
    {'n': 'St Hilary TV mast', 'lat': 51.45743, 'lon': -3.40297, 'k': 'l', 'x': 227},
    {'n': 'Carmel TV mast', 'lat': 51.81852, 'lon': -4.06614, 'k': 'l', 'x': 152},
    {'n': 'Oxford TV mast', 'lat': 51.79065, 'lon': -1.17910, 'k': 'l', 'x': 166},
    # chalk figures and a tower: ground or a short structure, sampled on the spot
    {'n': 'Westbury White Horse (the figure)', 'lat': 51.26361, 'lon': -2.14704, 'k': 'l', 'x': 0},
    {'n': 'Uffington White Horse (the figure)', 'lat': 51.57774, 'lon': -1.56656, 'k': 'l', 'x': 0},
    # St Michael's tower is about 15 m; the tor itself is also in the peak list
    {'n': "St Michael's Tower, Glastonbury", 'lat': 51.14468, 'lon': -2.69877, 'k': 'l', 'x': 15},
    # Wellington Monument, Blackdown Hills, 53 m (175 ft). OSM node.
    {'n': 'Wellington Monument (Blackdown Hills)', 'lat': 50.94807, 'lon': -3.22934, 'k': 'l', 'x': 53},
    # Tennyson cross and St Catherine's Oratory ("the pepperpot"), short towers
    {'n': 'Tennyson Monument (Isle of Wight)', 'lat': 50.66669, 'lon': -1.54163, 'k': 'l', 'x': 12},
    {"n": "St Catherine's Oratory (Isle of Wight)", 'lat': 50.59314, 'lon': -1.30396, 'k': 'l', 'x': 11},
]

CLUTTER = re.compile(
    r'wireless|radio station|trig\.?\s*point|tumulus|\bbarrow\b|reservoir|sewage|substation|'
    r'\bpylon\b|wind turbine|windmill|water tower|mast$|transmitter|transmitting', re.I)

def ele_of(tags):
    try:
        return float(tags.get('ele'))
    except (TypeError, ValueError):
        return None

def region(lat, lon):
    if lon < -2.95 and lat > 51.45: return 'Wales'
    if lat > 51.75 and -2.45 < lon < -1.55: return 'Cotswolds'
    if 51.55 < lat < 51.95 and -2.55 < lon < -1.9: return 'Malverns'
    if 50.95 < lat < 51.25 and -3.0 < lon < -2.4: return 'Mendips'
    if 50.85 < lat < 51.15 and -1.15 < lon < -0.6: return 'South Downs'
    if 51.15 < lat < 51.55 and -2.35 < lon < -1.45: return 'Wiltshire'
    if 51.45 < lat < 51.75 and -1.7 < lon < -1.05: return 'Berkshire'
    if lat < 50.85 and -1.6 < lon < -1.05: return 'Isle of Wight'
    if lon < -3.4: return 'the south-west'
    if lat > 52.2: return 'the Midlands'
    return 'nearby'

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--peaks', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--min-ele', type=float, default=100)
    args = ap.parse_args()
    raw = json.load(open(args.peaks))['elements']
    groups = {}
    dropped_clutter = 0
    for e in raw:
        if 'lat' not in e: continue
        t = e.get('tags') or {}
        n = (t.get('name') or '').strip()
        if not n or CLUTTER.search(n):
            dropped_clutter += 1
            continue
        el = ele_of(t)
        # No height on the node: leave it out. A named bump with no elevation is where
        # clutter such as a minor duplicate, or a label with nothing to stand on, creeps in.
        if el is None or el < args.min_ele:
            continue
        groups.setdefault(n, []).append({'n': n, 'lat': e['lat'], 'lon': e['lon'], 'k': 'h', 'x': 0, 'ele': el if el is not None else -1})
    out = []
    dropped_dup = []
    for n, items in groups.items():
        items.sort(key=lambda r: -r['ele'])
        top = items[0]
        out.append({k: top[k] for k in ('n', 'lat', 'lon', 'k', 'x')})
        def metres(a, b):
            return math.hypot((a['lat']-b['lat'])*111132, (a['lon']-b['lon'])*111320*math.cos(math.radians(a['lat'])))
        for other in items[1:]:
            if metres(other, top) < 3000:
                dropped_dup.append((n, other['ele'], other['lat'], other['lon'], top['ele']))
                continue
            if top['ele'] - other['ele'] > 100 and other['ele'] < 280:
                dropped_dup.append((n, other['ele'], other['lat'], other['lon'], top['ele']))
                continue
            o = {k: other[k] for k in ('n', 'lat', 'lon', 'k', 'x')}
            o['n'] = f"{n} ({region(other['lat'], other['lon'])})"
            out.append(o)
    # landmarks win on an exact name clash with a peak
    have = {r['n'] for r in out}
    for lm in LANDMARKS:
        if lm['n'] in have:
            out = [r for r in out if r['n'] != lm['n']]
        out.append({k: lm[k] for k in ('n', 'lat', 'lon', 'k', 'x')})
    out.sort(key=lambda r: (r['n'], r['lat']))
    for i, r in enumerate(out):
        r['i'] = i
        r['lat'] = round(r['lat'], 5)
        r['lon'] = round(r['lon'], 5)
    json.dump(out, open(args.out, 'w'), ensure_ascii=False, separators=(',', ':'))
    print(f'{len(out)} names -> {args.out}  clutter dropped {dropped_clutter}  lower namesakes dropped {len(dropped_dup)}')
    for n, el, lat, lon, top in dropped_dup:
        if 'leeve' in n.lower() or el > 150:
            print(f'  drop {n} ele {el:g} at {lat:.4f},{lon:.4f} (kept ele {top:g})')

if __name__ == '__main__':
    main()
