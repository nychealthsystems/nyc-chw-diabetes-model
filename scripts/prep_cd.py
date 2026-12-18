"""Build the community district (CD) data and the A1C inputs from the NYC Health Department's
Environment & Health Data Portal files.

Usage:
  python3 -I scripts/prep_cd.py <NYC_geography dir> <EHDP-data dir> <out data dir>

What it does
1. Splits each modified ZCTA (MODZCTA) across the 59 community districts by area, using a grid of
   sample points (about 150 m apart) tested against the district boundaries.
2. Gives each MODZCTA a share of its UHF34 neighborhood's adults with diabetes (2025 diabetes report,
   CHS 2022), in proportion to its adults aged 19 to 64 (ACS B27010). Prevalence is assumed the same
   across a UHF34 neighborhood, so district values are estimates, not survey results.
3. Gives each MODZCTA the A1C > 9% share of its UHF42 neighborhood (A1C Registry 2022), using the
   portal's own ZIP to UHF42 crosswalk.
4. Sums everything to community districts, and re-sums the A1C share to UHF34 neighborhoods
   (weighted by adults with diabetes) so both geographies use the same, finer A1C data.
"""
import csv, json, sys, os, math

geo_dir, ehdp, out = sys.argv[1], sys.argv[2], sys.argv[3]

def rings(geom):
    return [geom['coordinates']] if geom['type'] == 'Polygon' else geom['coordinates']

def in_ring(x, y, ring):
    inside = False
    n = len(ring)
    for i in range(n):
        x1, y1 = ring[i][:2]; x2, y2 = ring[(i + 1) % n][:2]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside

def in_geom(x, y, geom):
    for poly in rings(geom):
        if in_ring(x, y, poly[0]) and not any(in_ring(x, y, h) for h in poly[1:]):
            return True
    return False

def bbox(geom):
    xs = [p[0] for poly in rings(geom) for r in poly for p in r]
    ys = [p[1] for poly in rings(geom) for r in poly for p in r]
    return min(xs), min(ys), max(xs), max(ys)

def centroid(geom):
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

def rnd(c):
    if isinstance(c[0], (int, float)):
        return [round(c[0], 4), round(c[1], 4)]
    return [rnd(x) for x in c]

BORO = {'1': 'Manhattan', '2': 'Bronx', '3': 'Brooklyn', '4': 'Queens', '5': 'Staten Island'}

# --- Inputs -------------------------------------------------------------------------------------
cd = json.load(open(os.path.join(ehdp, 'geography', 'CD.geojson')))
cds = []
for f in cd['features']:
    code = str(f['properties']['GEOCODE'])
    cds.append({'code': code, 'name': f['properties']['GEONAME'], 'borough': BORO[code[0]],
                'geom': f['geometry'], 'bbox': bbox(f['geometry']), 'c': centroid(f['geometry'])})

acs = {}
for line in open(os.path.join(out, 'acs_raw.txt')):
    k, a, m, u = line.strip().split(',')
    acs[k] = (int(a), int(m), int(u))

mod_to_uhf34 = {}
for r in csv.DictReader(open(os.path.join(out, 'zcta_to_uhf34.csv'))):
    if r['uhf34_code']:
        mod_to_uhf34[r['modzcta']] = r['uhf34_code']

dia = {r['uhf34_code']: r for r in csv.DictReader(open(os.path.join(out, 'uhf34_diabetes_2022.csv')))}

zip_to_uhf42 = {r['zcta']: r['uhfcode'] for r in csv.DictReader(open(os.path.join(ehdp, 'geography', 'zcta_to_uhf.csv')))}

a1 = json.load(open(os.path.join(ehdp, 'indicators', 'data', '2466.json')))
a1c42 = {}
a1c_city = None
for i in range(len(a1['GeoID'])):
    if a1['MeasureID'][i] != 1476:
        continue
    if a1['GeoType'][i] == 'UHF42':
        a1c42[str(a1['GeoID'][i])] = float(a1['Value'][i])
    elif a1['GeoType'][i] == 'Citywide':
        a1c_city = float(a1['Value'][i])

mod = json.load(open(os.path.join(geo_dir, 'MODZCTA_2010_WGS1984.geo.json')))

# --- MODZCTA-level values -----------------------------------------------------------------------
zrows = []
for f in mod['features']:
    m = f['properties']['MODZCTA']
    if m == '99999':
        continue
    zips = [z.strip() for z in f['properties']['label'].split(',')]
    a = sum(acs[z][0] for z in zips if z in acs)
    md = sum(acs[z][1] for z in zips if z in acs)
    un = sum(acs[z][2] for z in zips if z in acs)
    u42 = next((zip_to_uhf42[z] for z in [m] + zips if z in zip_to_uhf42), None)
    zrows.append({'modzcta': m, 'zips': zips, 'geom': f['geometry'], 'adults': a, 'medicaid': md,
                  'uninsured': un, 'uhf34': mod_to_uhf34.get(m), 'uhf42': u42})

uhf_adults = {}
for z in zrows:
    if z['uhf34']:
        uhf_adults[z['uhf34']] = uhf_adults.get(z['uhf34'], 0) + z['adults']

for z in zrows:
    u = z['uhf34']
    if u and uhf_adults.get(u):
        z['diabetes'] = int(dia[u]['adults_with_diabetes']) * z['adults'] / uhf_adults[u]
        z['prev'] = float(dia[u]['prevalence_pct'])
    else:
        z['diabetes'] = 0; z['prev'] = None
    z['a1c'] = a1c42.get(z['uhf42']) if z['uhf42'] else None

# --- Area split of each MODZCTA across community districts ---------------------------------------
STEP = 0.0015
xwalk = []
for z in zrows:
    x0, y0, x1, y1 = bbox(z['geom'])
    counts = {}; n = 0
    y = y0 + STEP / 2
    while y < y1:
        x = x0 + STEP / 2
        while x < x1:
            if in_geom(x, y, z['geom']):
                n += 1
                for c in cds:
                    b = c['bbox']
                    if b[0] <= x <= b[2] and b[1] <= y <= b[3] and in_geom(x, y, c['geom']):
                        counts[c['code']] = counts.get(c['code'], 0) + 1
                        break
            x += STEP
        y += STEP
    hit = sum(counts.values())
    if hit == 0:
        # Small ZIP areas, or ones that sit in parkland or airports outside every district: nearest district.
        cx, cy = centroid(z['geom'])
        best = min(cds, key=lambda c: (c['c'][0] - cx) ** 2 + (c['c'][1] - cy) ** 2)
        counts = {best['code']: 1}; hit = 1
        print('nearest-assigned', z['modzcta'], '->', best['code'], '(sample points:', n, ')')
    for code, k in counts.items():
        xwalk.append((z['modzcta'], code, k / hit))
    z['split'] = {code: k / hit for code, k in counts.items()}

# --- Sum to community districts ------------------------------------------------------------------
agg = {c['code']: {'adults': 0.0, 'medicaid': 0.0, 'uninsured': 0.0, 'diabetes': 0.0,
                   'prevw': 0.0, 'prevden': 0.0, 'a1cw': 0.0, 'a1cden': 0.0, 'flagged': 0.0} for c in cds}
for z in zrows:
    for code, s in z['split'].items():
        g = agg[code]
        g['adults'] += z['adults'] * s; g['medicaid'] += z['medicaid'] * s; g['uninsured'] += z['uninsured'] * s
        g['diabetes'] += z['diabetes'] * s
        if z['prev'] is not None:
            g['prevw'] += z['prev'] * z['adults'] * s; g['prevden'] += z['adults'] * s
            if dia[z['uhf34']]['prevalence_flag']:
                g['flagged'] += z['adults'] * s
        if z['a1c'] is not None:
            g['a1cw'] += z['a1c'] * z['diabetes'] * s; g['a1cden'] += z['diabetes'] * s

with open(os.path.join(out, 'cd_estimates_2022.csv'), 'w', newline='') as fh:
    w = csv.writer(fh)
    w.writerow(['cd_code', 'cd_name', 'borough', 'adults_with_diabetes_est', 'prevalence_pct_est', 'prevalence_flag',
                'adults_19_64', 'medicaid_only_19_64', 'uninsured_19_64', 'uninsured_pct', 'medicaid_pct', 'a1c_over9_pct_est'])
    for c in sorted(cds, key=lambda c: c['code']):
        g = agg[c['code']]
        flag = 'interpret with caution' if g['prevden'] and g['flagged'] / g['prevden'] > 0.5 else ''
        w.writerow([c['code'], c['name'], c['borough'], round(g['diabetes']),
                    round(g['prevw'] / g['prevden'], 1) if g['prevden'] else '', flag,
                    round(g['adults']), round(g['medicaid']), round(g['uninsured']),
                    round(100 * g['uninsured'] / g['adults'], 1) if g['adults'] else '',
                    round(100 * g['medicaid'] / g['adults'], 1) if g['adults'] else '',
                    round(g['a1cw'] / g['a1cden'], 1) if g['a1cden'] else ''])

with open(os.path.join(out, 'modzcta_to_cd.csv'), 'w', newline='') as fh:
    w = csv.writer(fh); w.writerow(['modzcta', 'cd_code', 'area_share'])
    for m, code, s in xwalk:
        w.writerow([m, code, round(s, 4)])

# --- A1C > 9% by UHF34, from UHF42 ---------------------------------------------------------------
u34 = {}
for z in zrows:
    if z['uhf34'] and z['a1c'] is not None:
        t = u34.setdefault(z['uhf34'], [0.0, 0.0])
        t[0] += z['a1c'] * z['diabetes']; t[1] += z['diabetes']
with open(os.path.join(out, 'uhf34_a1c_2022.csv'), 'w', newline='') as fh:
    w = csv.writer(fh); w.writerow(['uhf34_code', 'a1c_over9_pct_est'])
    for k in sorted(dia):
        w.writerow([k, round(u34[k][0] / u34[k][1], 1) if k in u34 and u34[k][1] else ''])

with open(os.path.join(out, 'uhf42_a1c_2022.csv'), 'w', newline='') as fh:
    w = csv.writer(fh); w.writerow(['uhf42_code', 'a1c_over9_pct'])
    for k in sorted(a1c42):
        w.writerow([k, a1c42[k]])
    w.writerow(['citywide', a1c_city])

slim = {'type': 'FeatureCollection', 'features': []}
for c in cds:
    slim['features'].append({'type': 'Feature', 'properties': {'code': c['code'], 'name': c['name']},
                             'geometry': {'type': c['geom']['type'], 'coordinates': rnd(c['geom']['coordinates'])}})
json.dump(slim, open(os.path.join(out, 'cd.geojson'), 'w'), separators=(',', ':'))

tot = {k: sum(g[k] for g in agg.values()) for k in ('adults', 'medicaid', 'uninsured', 'diabetes')}
print('CD totals', {k: round(v) for k, v in tot.items()})
print('UHF34 diabetes total', sum(int(r['adults_with_diabetes']) for r in dia.values()))
print('A1C citywide', a1c_city, 'UHF42 rows', len(a1c42), 'MODZCTA without UHF42', [z['modzcta'] for z in zrows if z['a1c'] is None])
print('CDs with no ZIP area', [c for c, g in agg.items() if g['adults'] == 0])
