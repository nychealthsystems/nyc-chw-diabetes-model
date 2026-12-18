"""Build data/uhf34.geojson and data/uhf34_coverage.csv.

Usage: python3 -I scripts/prep.py <NYC_geography dir> <out data dir>
Assigns each modified ZCTA (MODZCTA) to a UHF34 neighborhood by its centroid,
then sums ACS 2020-2024 B27010 counts for adults 19-64.
"""
import csv, json, sys, os

geo_dir, out = sys.argv[1], sys.argv[2]

def rings(geom):
    if geom['type'] == 'Polygon':
        return [geom['coordinates']]
    return geom['coordinates']

def pip(x, y, poly):
    inside = False
    for ring in poly[:1]:
        n = len(ring)
        for i in range(n):
            x1, y1 = ring[i][:2]; x2, y2 = ring[(i + 1) % n][:2]
            if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
                inside = not inside
    for hole in poly[1:]:
        n = len(hole); h = False
        for i in range(n):
            x1, y1 = hole[i][:2]; x2, y2 = hole[(i + 1) % n][:2]
            if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
                h = not h
        if h:
            return False
    return inside

def centroid(geom):
    # area-weighted centroid of largest polygon's outer ring
    best = None
    for poly in rings(geom):
        r = poly[0]; a = cx = cy = 0
        for i in range(len(r) - 1):
            x0, y0 = r[i][:2]; x1, y1 = r[i + 1][:2]
            c = x0 * y1 - x1 * y0; a += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c
        if a == 0: continue
        if best is None or abs(a) > abs(best[0]):
            best = (a, cx / (3 * a), cy / (3 * a))
    return best[1], best[2]

uhf = json.load(open(os.path.join(geo_dir, 'UHF34.geo.json')))
uhf['features'] = [f for f in uhf['features'] if f['properties']['UHF']]

def rnd(c):
    if isinstance(c[0], (int, float)):
        return [round(c[0], 4), round(c[1], 4)]
    return [rnd(x) for x in c]

slim = {'type': 'FeatureCollection', 'features': []}
for f in uhf['features']:
    slim['features'].append({'type': 'Feature',
        'properties': {'uhf34_code': str(f['properties']['UHF']), 'name': f['properties']['GEONAME']},
        'geometry': {'type': f['geometry']['type'], 'coordinates': rnd(f['geometry']['coordinates'])}})
json.dump(slim, open(os.path.join(out, 'uhf34.geojson'), 'w'), separators=(',', ':'))

acs = {}
for line in open(os.path.join(out, 'acs_raw.txt')):
    k, a, m, u = line.strip().split(',')
    acs[k] = (int(a), int(m), int(u))

mod = json.load(open(os.path.join(geo_dir, 'MODZCTA_2010_WGS1984.geo.json')))
agg = {str(f['properties']['UHF']): [0, 0, 0] for f in uhf['features']}
xwalk = []
unmatched = []
for f in mod['features']:
    x, y = centroid(f['geometry'])
    code = None
    for u in uhf['features']:
        if any(pip(x, y, p) for p in rings(u['geometry'])):
            code = str(u['properties']['UHF']); break
    if code is None and f['properties']['MODZCTA'] != '99999':
        # centroid falls outside every UHF polygon (e.g. JFK airport): use nearest UHF centroid
        cs = [(((centroid(u['geometry'])[0]-x)**2 + (centroid(u['geometry'])[1]-y)**2), str(u['properties']['UHF'])) for u in uhf['features']]
        code = min(cs)[1]
        print('nearest-assigned', f['properties']['MODZCTA'], '->', code)
    zips = [z.strip() for z in f['properties']['label'].split(',')]
    for z in zips:
        xwalk.append((z, f['properties']['MODZCTA'], code))
        if code and z in acs:
            for i in range(3): agg[code][i] += acs[z][i]
    if code is None:
        unmatched.append(f['properties']['MODZCTA'])

with open(os.path.join(out, 'zcta_to_uhf34.csv'), 'w', newline='') as fh:
    w = csv.writer(fh); w.writerow(['zcta', 'modzcta', 'uhf34_code']); w.writerows(xwalk)
with open(os.path.join(out, 'uhf34_coverage_acs2024.csv'), 'w', newline='') as fh:
    w = csv.writer(fh); w.writerow(['uhf34_code', 'adults_19_64', 'medicaid_only_19_64', 'uninsured_19_64', 'uninsured_pct', 'medicaid_pct'])
    for k, (a, m, u) in agg.items():
        w.writerow([k, a, m, u, round(100 * u / a, 1) if a else '', round(100 * m / a, 1) if a else ''])
print('unmatched', unmatched)
tot = [sum(v[i] for v in agg.values()) for i in range(3)]
print('total adults, medicaid, uninsured', tot)
bor = [acs[k] for k in acs if k.startswith('05')]
print('borough sums', [sum(b[i] for b in bor) for i in range(3)])
