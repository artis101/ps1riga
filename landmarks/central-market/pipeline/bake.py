# Bakes Overture data around Riga Central Market into a compact JS data module.
# usage: python3 bake.py <parquet dir> <out.js>
import sys, json, math, warnings, random
warnings.filterwarnings('ignore')
import pyarrow.parquet as pq
from shapely import wkb
from shapely.ops import transform, unary_union, linemerge
from shapely.geometry import Point, Polygon, box, LineString, MultiPolygon
from shapely.geometry.polygon import orient
from shapely import affinity
d, outp = sys.argv[1], sys.argv[2]
LON0, LAT0 = 24.10825, 56.94875            # shared map frame origin (riga-map)
KX = 111320*math.cos(math.radians(LAT0)); KY = 111132
proj = lambda x, y, z=None: ((x-LON0)*KX, (y-LAT0)*KY)
load = lambda k: pq.read_table(f"{d}/{k}.parquet").to_pylist()
G = lambda r: transform(proj, wkb.loads(r['geometry']))
name = lambda r: (r.get('names') or {}).get('primary')
def polys(g):
    if g.is_empty: return []
    if isinstance(g, Polygon): return [g]
    if hasattr(g, 'geoms'): return [p for q in g.geoms for p in polys(q)]
    return []
def lines(g):
    if g.is_empty: return []
    if isinstance(g, LineString): return [g]
    if hasattr(g, 'geoms'): return [p for q in g.geoms for p in lines(q)]
    return []
def rect(g):
    """min rotated rect -> centre, long, short, angle of long axis (deg ccw from east, 0..180)"""
    mr = g.minimum_rotated_rectangle; cs = list(mr.exterior.coords)
    e = [(math.dist(cs[i], cs[i+1]), math.degrees(math.atan2(cs[i+1][1]-cs[i][1], cs[i+1][0]-cs[i][0])) % 180) for i in range(2)]
    e.sort(reverse=True)
    return mr.centroid.x, mr.centroid.y, e[0][0], e[1][0], e[0][1], g.area/mr.area

bl = load('buildings'); parts = load('parts')
pav = {}
for b in bl:
    n = name(b)
    if n and 'paviljons' in n: pav[n] = b
meat_id = pav['Gaļas paviljons']['id']
meat_parts = sorted([G(p) for p in parts if p['building_id'] == meat_id], key=lambda g: -g.area)
pg = {n: G(b) for n, b in pav.items()}
pg_main = dict(pg); pg_main['Gaļas paviljons'] = meat_parts[0]
allp = unary_union(list(pg.values()))
ox, oy = allp.minimum_rotated_rectangle.centroid.x, allp.minimum_rotated_rectangle.centroid.y
ox, oy = round(ox, 1), round(oy, 1)
L = lambda x, y: [round(x-ox, 1), round(y-oy, 1)]
ring = lambda r: [v for x, y in list(r.coords)[:-1] for v in L(x, y)]
out = {"origin_map_xy": [ox, oy], "origin_lonlat": [round(LON0+ox/KX, 6), round(LAT0+oy/KY, 6)]}
KEY = {'Gaļas paviljons': 'meat', 'Piena paviljons': 'dairy', 'Gastronomijas paviljons': 'gastronomy', 'Sakņu paviljons': 'vegetable', 'Zivju paviljons': 'fish'}
out['pavilions'] = []
for n, g in pg_main.items():
    cx, cy, lo, sh, ang, fill = rect(g)
    out['pavilions'].append({"key": KEY[n], "name": n, "c": L(cx, cy), "len": round(lo, 1), "wid": round(sh, 1), "ang": round(ang, 1), "h": pav[n].get('height') if KEY[n] != 'meat' else 18.0, "outline": ring(orient(g).exterior)})
    print(n, out['pavilions'][-1]['c'], round(lo, 1), round(sh, 1), round(ang, 1), round(fill, 2))
out['meat_annexes'] = [ring(orient(g.simplify(0.4)).exterior) for g in meat_parts[1:] if g.area > 300]
print('meat parts', [round(g.area) for g in meat_parts])

R = 290
C = Point(ox, oy)
sq = box(ox-R, oy-R, ox+R, oy+R)
DROP = {'10c13d98'}                     # shopping centre built 2003, north of the railway
LINKS = {'1181', '853', '613'}          # infill between the four pavilions (by area, below)
ctx = []; sheds = []; links = []; blocked = [allp.buffer(3)]
for b in bl:
    if b['id'] in {p['id'] for p in pav.values()} or b['id'][:8] in DROP or b.get('is_underground'): continue
    g = G(b)
    if not sq.contains(g.centroid): continue
    if not g.is_valid: g = g.buffer(0)
    for p in polys(g):
        if p.area < 4.5: continue
        cls = b.get('class') or ''
        h = b.get('height'); fl = b.get('num_floors')
        if cls == 'roof':
            sheds.append({"p": ring(orient(p.simplify(0.5)).exterior), "h": 4.3}); continue
        blocked.append(p.buffer(2.5))
        if not h or h < 2.6:
            h = fl*3.3+1.0 if fl else {'shelter': 3.0, 'warehouse': 9.5, 'commercial': 3.6, 'retail': 4.0}.get(cls, 9.0 if p.area > 300 else 3.5)
        if cls == 'shelter': h = min(h, 3.2)
        if p.area < 260 and h > 7 and cls == 'retail': h = 4.5   # lidar heights on kiosks pick up neighbours
        cx, cy, lo, sh, ang, fill = rect(p)
        e = {"h": round(h, 1), "k": cls[:1] or 'x'}
        if name(b): e['n'] = name(b)
        rs = b.get('roof_shape')
        if round(p.area) in (1181, 853, 613) and p.distance(allp) < 2:
            e['p'] = ring(orient(p.simplify(0.4)).exterior); e['h'] = 8.0; links.append(e); continue
        if fill > 0.86:
            e['r'] = L(cx, cy)+[round(lo, 1), round(sh, 1), round(ang, 1)]
            e['f'] = 'g' if (rs in ('gabled', 'hipped') or cls == 'warehouse') else 'f'
        else:
            e['p'] = ring(orient(p.simplify(0.6)).exterior)
        ctx.append(e)
out['links'] = links; out['context'] = ctx; out['sheds'] = sheds
print('context', len(ctx), 'links', len(links), 'sheds', len(sheds))

# water / land
water = unary_union([G(r) for r in load('water') if G(r).geom_type in ('Polygon', 'MultiPolygon')]).intersection(sq)
land = sq.difference(water.buffer(0.01)).simplify(0.8)
out['land'] = [{"o": ring(orient(p).exterior), "h": [ring(i) for i in orient(p).interiors]} for p in polys(land) if p.area > 30]
print('land polys', len(out['land']), [len(l['o'])//2 for l in out['land']])
blocked.append(water.buffer(6))
lu = load('land')
squares = []
for r in lu:
    g = G(r)
    if r.get('class') in ('pedestrian', 'plaza') and sq.contains(g.centroid) and g.area > 1000:
        for p in polys(g):
            squares.append({"n": name(r), "p": ring(orient(p.simplify(0.8)).exterior)})
out['squares'] = squares
grass = []
for r in lu:
    g = G(r)
    if r.get('class') in ('grass', 'garden') and sq.contains(g.centroid) and g.area > 250:
        for p in polys(g): grass.append(ring(orient(p.simplify(1.0)).exterior))
out['grass'] = grass
market_area = [G(r) for r in lu if name(r) == 'Centrāltirgus'][0]
out['market_area'] = ring(orient(market_area.simplify(1.5)).exterior)

# roads / rails
W = {'primary': 15, 'tertiary': 9, 'residential': 7, 'living_street': 6, 'unclassified': 7, 'pedestrian': 6}
roads = []; rail = []; tram = []
for r in load('roads'):
    g = G(r).intersection(sq)
    if g.is_empty: continue
    if r['subtype'] == 'road' and r['class'] in W:
        for l in lines(g):
            if l.length > 8: roads.append({"w": W[r['class']], "l": [v for x, y in l.simplify(0.8).coords for v in L(x, y)], "n": name(r) or ''})
    if r['subtype'] == 'rail':
        (tram if r['class'] == 'tram' else rail if r['class'] == 'standard_gauge' else []).extend(lines(g))
emb = unary_union([l.buffer(5.5, cap_style=2) for l in rail]).buffer(4).buffer(-4).simplify(1.0)
out['embankment'] = [ring(orient(p).exterior) for p in polys(emb) if p.area > 400]
out['rails'] = [[v for x, y in l.simplify(0.8).coords for v in L(x, y)] for l in rail if l.length > 20]
tm = linemerge(unary_union(tram))
out['tram'] = [[v for x, y in l.simplify(0.6).coords for v in L(x, y)] for l in lines(tm) if l.length > 30]
out['roads'] = roads

# disjoint ground layers (no stacked coplanar polygons, so no z-fighting): tram > road > cobble > grass > paving > asphalt
def P(flat): return Polygon([(flat[i]+ox, flat[i+1]+oy) for i in range(0, len(flat), 2)]).buffer(0)
tram_c = unary_union([l.buffer(0.85, cap_style=2) for l in lines(tm)])
road_u = unary_union([LineString([(r['l'][i]+ox, r['l'][i+1]+oy) for i in range(0, len(r['l']), 2)]).buffer(r['w']/2, cap_style=1, resolution=2) for r in roads])
layers = [('road', road_u), ('cobble', unary_union([P(q['p']) for q in squares])), ('grass', unary_union([P(q) for q in grass]) if grass else Polygon()),
          ('paving', P(out['market_area'])), ('asphalt', land)]
used = tram_c
out['ground'] = {}
for k, g in layers:
    g = g.intersection(land).difference(used).buffer(-0.05).buffer(0.05).simplify(0.5)
    used = unary_union([used, g])
    out['ground'][k] = [{"o": ring(orient(p).exterior), "h": [ring(i) for i in orient(p).interiors if Polygon(i).area > 3]} for p in polys(g) if p.area > 6]
    print('ground', k, len(out['ground'][k]), sum(len(q['o'])//2 + sum(len(h)//2 for h in q['h']) for q in out['ground'][k]))
blocked += [LineString([(r['l'][i]+ox, r['l'][i+1]+oy) for i in range(0, len(r['l']), 2)]).buffer(r['w']/2+1) for r in roads if r['w'] >= 7]
blocked += [l.buffer(4) for l in lines(tm)] + [emb.buffer(2)]
print('roads', len(roads), 'rail', len(out['rails']), 'tram', len(out['tram']), 'emb', len(out['embankment']))

# open-air stalls: rows aligned with the pavilion row, inside the market area, clear of buildings/roads
row_ang = sum(p['ang'] for p in out['pavilions'] if p['key'] != 'meat')/4 - 90   # row direction
ca, sa = math.cos(math.radians(row_ang)), math.sin(math.radians(row_ang))
free = market_area.buffer(-4).difference(unary_union(blocked))
shed_u = unary_union([Polygon([(s['p'][i]+ox, s['p'][i+1]+oy) for i in range(0, len(s['p']), 2)]) for s in sheds]) if sheds else Polygon()
random.seed(7)
stalls = []
for i in range(-70, 71):         # along row direction, 3.2 m pitch
    for j in range(-40, 41):     # rows 7 m apart, in back-to-back pairs
        u = i*3.2; v = j*7.0
        x = ox+u*ca-v*sa; y = oy+u*sa+v*ca
        pt = Point(x, y)
        fp = affinity.rotate(box(x-1.5, y-1.2, x+1.5, y+1.2), row_ang, origin=(x, y))
        if not free.contains(fp): continue
        in_shed = shed_u.contains(pt)
        if not in_shed and (i % 9 == 8 or random.random() < 0.38): continue     # gaps / cross aisles
        stalls.append(L(x, y)+[round(row_ang + (0 if j % 2 == 0 else 180), 1), 1 if in_shed else 0])
out['stalls'] = stalls
print('stalls', len(stalls), 'in sheds', sum(s[3] for s in stalls), 'row angle', round(row_ang, 1))
js = "// GENERATED by pipeline/bake.py from Overture Maps release 2026-11-18.0 (OSM-derived, ODbL).\n// Local frame: [east, north] metres relative to origin_map_xy in the shared riga-map frame.\nexport const MARKET_DATA = " + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ";\n"
open(outp, 'w').write(js)
print('bytes', len(js), 'origin', out['origin_map_xy'], out['origin_lonlat'])
