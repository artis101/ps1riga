import sys, json, math, zlib
import pyarrow.parquet as pq
from shapely import wkb
from shapely.geometry import box, Polygon, MultiPolygon, LineString, MultiLineString, Point
from shapely.ops import transform
d, outp = sys.argv[1], sys.argv[2]
W,S,E,N = 24.0990,56.9435,24.1175,56.9540
LON0, LAT0 = (W+E)/2, (S+N)/2
KX = 111320*math.cos(math.radians(LAT0)); KY = 111132
proj = lambda x,y,z=None: ((x-LON0)*KX, (y-LAT0)*KY)
clip = transform(proj, box(W,S,E,N))
def load(k): return pq.read_table(f"{d}/{k}.parquet").to_pylist()
def geom(r): return transform(proj, wkb.loads(r['geometry']))
def polys(g):
    if g.is_empty: return []
    if isinstance(g, Polygon): return [g]
    if hasattr(g,'geoms'): return [p for q in g.geoms for p in polys(q)]
    return []
def lines(g):
    if g.is_empty: return []
    if isinstance(g, LineString): return [g]
    if hasattr(g,'geoms'): return [p for q in g.geoms for p in lines(q)]
    return []
def ring(r): 
    c=[(round(x,1),round(y,1)) for x,y in r.coords[:-1]]
    return [v for p in c for v in p]
def pj(p, tol):
    p=p.simplify(tol)
    if p.is_empty or not isinstance(p,Polygon) or p.area<4: return None
    from shapely.geometry.polygon import orient
    p=orient(p,1.0)
    return {"o":ring(p.exterior),"h":[ring(i) for i in p.interiors if Polygon(i).area>12]}
def hsh(s): return zlib.crc32(s.encode())/2**32
LM={"877027c7-836a-4705-a0b2-36443c556654":"st-peters-church","8de1b5a9-2863-4b33-ad8f-10929c8e17ce":"riga-cathedral","83d1ac37-f922-4f47-914e-e88131bc823f":"house-of-the-blackheads","2877ab84-64b7-4801-8056-260d027b9845":"three-brothers","3dd5fe67-98fb-40fc-aa31-568c5a2fad60":"three-brothers","85299635-fe7c-426c-9c29-0a0f28746873":"three-brothers","3f4eedd8-9c3d-4645-aade-6ccdadbdb38d":"freedom-monument"}
LMOUT={}
stats={"n":0,"h_real":0,"h_floors":0,"h_guess":0}
B=[]
def add_building(r, parent=None):
    g=geom(r)
    cls=(parent or r).get('class') or ''
    name=((parent or r).get('names') or {}).get('primary')
    for p in polys(g):
        if not p.intersects(clip): continue
        if not p.is_valid: p=p.buffer(0)
        for p in polys(p):
            j=pj(p,0.6)
            if not j: continue
            h=r.get('height'); fl=r.get('num_floors'); src='real'
            if not h and fl: h=fl*3.3+1.0; src='floors'
            if not h and parent and parent.get('height'): h=parent['height']; src='real'
            if not h:
                src='guess'
                h = 3.5 if p.area<45 else 10+round(hsh(r['id'])*3)*3.0
            stats["n"]+=1; stats["h_"+src]+=1
            mh=r.get('min_height') or 0
            rs=r.get('roof_shape'); rh=r.get('roof_height') or 0
            j.update(ht=round(h,1), mh=round(mh,1), src=src[0], c=cls, s=round(hsh(r['id']),3))
            if rs in ('pyramidal','onion','dome','round') and parent is not None:
                j['spire']=round(rh or min(h*0.35, 12),1)
            elif parent is None and p.area>60 and rs!='flat' and h>6:
                ins=p.buffer(-min(3.0, math.sqrt(p.area)/5), join_style=2)
                ip=[q for q in polys(ins) if q.area>8]
                if len(ip)==1 and not p.interiors:
                    k=pj(ip[0],0.8)
                    if k and not k['h']: j['ri']=k['o']; j['rh']=round(min(4.5, 1.5+math.sqrt(p.area)/8),1)
            if name and p.area>150: j['n']=name
            lm=LM.get((parent or r).get('id'))
            if lm:
                j['lm']=lm
                if parent is None or not parent.get('id') or True:
                    LMOUT.setdefault(lm,[]).append({"name":name,"part":parent is not None,"height_m":j['ht'],"height_source":src,"min_height_m":j['mh'],"footprint_xy_m":[[j['o'][i],j['o'][i+1]] for i in range(0,len(j['o']),2)]})
            B.append(j)
bl=load("buildings"); parts=load("parts")
byid={b['id']:b for b in bl}
withparts={p['building_id'] for p in parts if p['building_id'] in byid}
for b in bl:
    if b.get('is_underground'): continue
    if b['id'] in withparts: continue
    add_building(b)
for p in parts: add_building(p, byid.get(p['building_id'],{}))
# landmark parent outlines (parents with parts were skipped above)
from shapely.ops import unary_union
lmj={}
for bid,slug in LM.items():
    g=geom(byid[bid]); e=lmj.setdefault(slug,{"slug":slug,"names":[],"geoms":[],"osm_height_m":None})
    e["names"].append(byid[bid]['names']['primary']); e["geoms"].append(g)
    if byid[bid].get('height'): e["osm_height_m"]=byid[bid]['height']
for slug,e in lmj.items():
    u=unary_union(e.pop("geoms")); c=u.centroid; mr=u.minimum_rotated_rectangle; xs=list(mr.exterior.coords)
    ed=sorted([(math.dist(xs[i],xs[i+1]),math.degrees(math.atan2(xs[i+1][1]-xs[i][1],xs[i+1][0]-xs[i][0]))%180) for i in range(2)],reverse=True)
    e.update(center_xy_m=[round(c.x,1),round(c.y,1)], center_lonlat=[round(LON0+c.x/KX,6),round(LAT0+c.y/KY,6)], long_axis_m=round(ed[0][0],1), short_axis_m=round(ed[1][0],1), long_axis_angle_deg_ccw_from_east=round(ed[0][1],1), outline_xy_m=[[round(x,1),round(y,1)] for p in polys(u) for x,y in p.simplify(0.3).exterior.coords[:-1]], pieces=LMOUT.get(slug,[]))
json.dump({"coordinate_system":{"origin_lonlat":[LON0,LAT0],"units":"metres","x":"east","y":"north","three_js":"position = (x, height, -y); 1 unit = 1 m"},"landmarks":list(lmj.values())}, open(outp.replace('riga-oldtown.json','landmarks.json'),'w'), indent=1)
for e in lmj.values(): print(e['slug'], e['center_xy_m'], e['long_axis_m'], e['short_axis_m'], e['long_axis_angle_deg_ccw_from_east'], len(e['pieces']))
# roads
RW={'trunk':14,'primary':13,'secondary':10,'tertiary':8,'residential':6,'living_street':5,'pedestrian':5,'unclassified':6,'service':3.2,'footway':1.8,'path':1.6,'cycleway':1.8,'steps':1.8}
R=[]
for r in load("roads"):
    cls=r.get('class'); sub=r.get('subtype')
    if sub=='rail':
        if cls!='tram': continue
        w,t=1.6,'t'
    elif cls in RW:
        w=RW[cls]; t='f' if w<2 else ('p' if cls in('pedestrian','living_street') else 'r')
    else: continue
    g=geom(r).intersection(clip)
    for l in lines(g):
        l=l.simplify(0.8)
        if l.length<3: continue
        R.append({"t":t,"w":w,"p":[round(v,1) for xy in l.coords for v in xy[:2]]})
# water
Wt=[]
for r in load("water"):
    g=geom(r)
    if g.geom_type in('LineString','MultiLineString'):
        if r.get('class') in ('canal','moat','river'): continue  # polygons cover these
        continue
    g=g.buffer(0).intersection(clip)
    for p in polys(g):
        j=pj(p,1.5)
        if j: Wt.append(j)
G=[]
for r in load("land"):
    if r.get('class') not in ('park','grass','garden','flowerbed','cemetery','forest','meadow'): continue
    g=geom(r)
    if g.geom_type not in('Polygon','MultiPolygon'): continue
    g=g.buffer(0).intersection(clip)
    for p in polys(g):
        j=pj(p,1.2)
        if j: j['k']=1 if r.get('class')=='park' else 0; G.append(j)
T=[]
for r in load("landcover"):
    g=geom(r)
    if r.get('class')=='tree' and g.geom_type=='Point' and clip.contains(g): T += [round(g.x,1), round(g.y,1)]
b=clip.bounds
out={"bounds":[round(v,1) for v in b],"origin":[LON0,LAT0],"stats":stats,"buildings":B,"roads":R,"water":Wt,"green":G,"trees":T}
s=json.dumps(out,separators=(',',':'))
open(outp,'w').write(s)
print(stats, "roads",len(R),"water",len(Wt),"green",len(G),"trees",len(T)//2,"bytes",len(s), "spires",sum(1 for x in B if 'spire' in x),"hip",sum(1 for x in B if 'ri' in x), "extent", b)
