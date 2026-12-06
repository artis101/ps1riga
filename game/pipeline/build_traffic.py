# Builds game/js/traffic_data.js: the drivable street graph of the mapped part of Rīga for the AI traffic.
# Source: Overture Maps transportation segments (release 2026-11-18.0) with their connectors,
# one-way restrictions, speed limits and prohibited turns; tram stop names from Overture places.
# Usage: python3 riga-map/pipeline/fetch_overture.py <dir> roads   (and places, see fetch_places below)
#        python3 game/pipeline/build_traffic.py <dir> game/js/traffic_data.js
# Output frame = the game's world frame: x east, z = -north, metres, origin as in riga-map.
import sys, json, math, warnings
warnings.filterwarnings('ignore')
import pyarrow.parquet as pq
from shapely import wkb
from shapely.geometry import box, LineString, Point
from shapely.ops import transform, substring

d, outp = sys.argv[1], sys.argv[2]
# extent and frame origin: keep in step with riga-map/pipeline/build_map.py (origin = centre of the first, Old Town tile)
W, S, E, N = 24.0660, 56.9320, 24.1175, 56.9540
LON0, LAT0 = (24.0990 + 24.1175) / 2, (56.9435 + 56.9540) / 2
KX = 111320 * math.cos(math.radians(LAT0)); KY = 111132
proj = lambda x, y, z=None: ((x - LON0) * KX, (y - LAT0) * KY)
clip = transform(proj, box(W, S, E, N))
cb = clip.bounds

DRIVE = {'trunk': 6, 'primary': 5, 'secondary': 4, 'tertiary': 3, 'residential': 2, 'unclassified': 2, 'living_street': 1}
# same widths the city mesh uses (riga-map build_map.py RW), so lanes sit on the drawn asphalt
RW = {'trunk': 14, 'primary': 13, 'secondary': 10, 'tertiary': 8, 'residential': 6, 'living_street': 5, 'unclassified': 6}
VDEF = {'trunk': 50, 'primary': 50, 'secondary': 50, 'tertiary': 40, 'residential': 30, 'unclassified': 30, 'living_street': 20}
MOTOR = {None, 'motor_vehicle', 'vehicle', 'car'}

rows = pq.read_table(f"{d}/roads.parquet").to_pylist()

def motor_rule(a):
    w = a.get('when') or {}
    modes = w.get('mode')
    return modes is None or any(m in MOTOR for m in modes)

segs = []
for r in rows:
    cls = r.get('class')
    if r.get('subtype') != 'road' or cls not in DRIVE: continue
    fwd = back = True; closed = False
    for a in (r.get('access_restrictions') or []):
        if a.get('between'): continue
        w = a.get('when') or {}
        if a['access_type'] == 'denied' and motor_rule(a) and not w.get('using') and not w.get('recognized') and not w.get('during'):
            h = w.get('heading')
            if h == 'backward': back = False
            elif h == 'forward': fwd = False
            else: closed = True
    if closed or not (fwd or back): continue
    v = VDEF[cls]
    for s in (r.get('speed_limits') or []):
        if s.get('max_speed') and not s.get('when') and not s.get('between'): v = s['max_speed']['value']
    g = transform(proj, wkb.loads(r['geometry']))
    if g.geom_type != 'LineString': continue
    segs.append(dict(id=r['id'], cls=cls, g=g, fwd=fwd, back=back, v=v, name=(r.get('names') or {}).get('primary'),
                     con=[(c['connector_id'], c['at']) for c in (r.get('connectors') or [])],
                     pt=r.get('prohibited_transitions') or []))

# connectors used by two or more drivable segments (or twice by one) are graph nodes
use = {}
for s in segs:
    for cid, at in s['con']: use[cid] = use.get(cid, 0) + 1
for s in segs:
    for cid, at in s['con']:
        if at in (0.0, 1.0): use[cid] = max(use[cid], 2)   # segment ends are always nodes

nodes, nid = [], {}
def node_at(key, x, y):
    if key not in nid:
        nid[key] = len(nodes); nodes.append([round(x, 1), round(-y, 1), 0])
    return nid[key]

edges = []
for si, s in enumerate(segs):
    cuts = sorted([(at, cid) for cid, at in s['con'] if use[cid] >= 2])
    if not cuts or cuts[0][0] > 0: cuts.insert(0, (0.0, None))
    if cuts[-1][0] < 1: cuts.append((1.0, None))
    L = s['g'].length
    for (a0, c0), (a1, c1) in zip(cuts, cuts[1:]):
        if a1 - a0 < 1e-6: continue
        piece = substring(s['g'], a0 * L, a1 * L)
        if piece.length < 0.5: continue
        inter = piece.intersection(clip)
        if inter.is_empty: continue
        parts = [inter] if inter.geom_type == 'LineString' else [p for p in getattr(inter, 'geoms', []) if p.geom_type == 'LineString']
        for p in parts:
            p = p.simplify(0.4)
            if p.length < 1.0: continue
            cs = list(p.coords)
            def nkey(xy, cid, at):
                if cid and Point(xy).distance(s['g'].interpolate(at * L)) < 1.0: return ('c', cid)
                return ('e', round(xy[0], 1), round(xy[1], 1))
            ka = nkey(cs[0], c0, a0); kb = nkey(cs[-1], c1, a1)
            na = node_at(ka, *cs[0]); nb = node_at(kb, *cs[-1])
            if ka[0] == 'e': nodes[na][2] = 1   # map edge: cars leave / enter here
            if kb[0] == 'e': nodes[nb][2] = 1
            if na == nb: continue
            ow = 0 if (s['fwd'] and s['back']) else (1 if s['fwd'] else -1)
            edges.append(dict(a=na, b=nb, p=[v for x, y in cs for v in (round(x, 1), round(-y, 1))], c=s['cls'], r=DRIVE[s['cls']],
                              w=RW[s['cls']], ow=ow, v=s['v'], s=si, ca=c0, cbn=c1, n=s['name']))

# prohibited transitions: (segment, heading) --connector--> (segment, heading)
ban = []
seg_edges = {}
for i, e in enumerate(edges): seg_edges.setdefault(e['s'], []).append(i)
sid = {s['id']: i for i, s in enumerate(segs)}
for si, s in enumerate(segs):
    for t in s['pt']:
        seq = t.get('sequence') or []
        w = t.get('when') or {}
        if len(seq) != 1 or t.get('between') or w.get('during') or (w.get('mode') and not any(m in MOTOR for m in w['mode'])): continue
        cid, tseg = seq[0]['connector_id'], sid.get(seq[0]['segment_id'])
        if tseg is None or ('c', cid) not in nid: continue
        n = nid[('c', cid)]
        hin = w.get('heading') or 'forward'; hout = t.get('final_heading') or 'forward'
        # edge of s that arrives at n going hin; edge of tseg that leaves n going hout
        ein = [i for i in seg_edges.get(si, []) if (edges[i]['b'] if hin == 'forward' else edges[i]['a']) == n]
        eout = [i for i in seg_edges.get(tseg, []) if (edges[i]['a'] if hout == 'forward' else edges[i]['b']) == n]
        for i in ein:
            for j in eout: ban.append([i, 1 if hin == 'forward' else -1, j, 1 if hout == 'forward' else -1])

# tram stop names (Overture places called "... pietura"), only used to name stops the game places
stops = []
try:
    for r in pq.read_table(f"{d}/places.parquet").to_pylist():
        n = (r.get('names') or {}).get('primary') or ''
        if 'pietura' in n.lower():
            g = transform(proj, wkb.loads(r['geometry']))
            if clip.contains(g):
                nm = n.replace('Pietura', '').replace('pietura', '').replace('"', '').strip()
                stops.append([round(g.x, 1), round(-g.y, 1), nm])
except FileNotFoundError:
    pass

out = dict(source='Overture Maps 2026-11-18.0 transportation segments', frame='x east, z south (world), metres',
           nodes=nodes, edges=[{k: e[k] for k in ('a', 'b', 'p', 'c', 'r', 'w', 'ow', 'v', 'n')} for e in edges], ban=ban, stopNames=stops)
js = '// GENERATED by game/pipeline/build_traffic.py from Overture Maps (ODbL / CDLA). Do not hand-edit.\nexport default ' + json.dumps(out, separators=(',', ':'), ensure_ascii=False) + ';\n'
open(outp, 'w').write(js)
deg = {}
for e in edges: deg[e['a']] = deg.get(e['a'], 0) + 1; deg[e['b']] = deg.get(e['b'], 0) + 1
from collections import Counter
print('nodes', len(nodes), 'edges', len(edges), 'oneway', sum(1 for e in edges if e['ow']), 'bans', len(ban), 'stopNames', len(stops),
      'deg', sorted(Counter(deg.values()).items()), 'mapEdge', sum(1 for n in nodes if n[2]), 'bytes', len(js))
