#!/usr/bin/env python3
"""Compact OSM local context. Use PyOsmium + Shapely with the scan from
https://download.openstreetmap.fr/extracts/europe/france/provence_alpes_cote_d_azur/alpes_maritimes-latest.osm.pbf
"""
from pathlib import Path
import sys,math,json,re
from collections import Counter
base=Path(__file__).parent
sys.path.insert(0,str(base/'packages'))
import osmium as o
import shapely as s

STATIONS=['lafoux','praloup'] if '--04' in sys.argv else ['auron','isola2000','colmiane']
ROADS=['trunk','primary','secondary','tertiary','unclassified','residential','service','living_street','pedestrian']
PLACES=['village','hamlet','town','suburb','neighbourhood']
kinds={('natural','peak'):'peak',**{('highway',h):'road' for h in ROADS},**{('place',p):'village' for p in PLACES}}

def extent(b,d):
 w,south,e,n=b;dy=d/111.13;dx=dy/math.cos(math.radians((south+n)*.5))
 return [w-dx,south-dy,e+dx,n+dy]

def scan():
 boxes={sid:json.loads((base/(sid+'.geojson')).read_text())['bbox'] for sid in STATIONS}
 outer={sid:s.box(*extent(box,4)) for sid,box in boxes.items()}
 inner={sid:s.box(*extent(box,1.5)) for sid,box in boxes.items()}
 original='alpes_de_haute_provence.osm.pbf' if '--04' in sys.argv else 'alpes_maritimes.osm.pbf'
 fp=o.FileProcessor(str(base/original)).with_locations().with_filter(o.filter.KeyFilter('highway','place','natural','building'))
 factory=o.geom.WKBFactory()
 timestamp=fp.header.get('osmosis_replication_timestamp')
 print(timestamp,flush=True)
 outputs={sid:[] for sid in STATIONS}
 for obj in fp:
  try:
   if obj.is_node():
    point=obj.location
    if not point.valid() or not (6.44<=point.lon<=7.30 and 44<=point.lat<=44.45):continue
    typ='peak' if obj.tags.get('natural')=='peak' else obj.tags.get('place','')
    if typ not in PLACES and typ!='peak':continue
    if not obj.tags.get('name'):continue
    kind='peak' if typ=='peak' else 'village'
    geom=s.Point(point.lon,point.lat)
   elif obj.is_way():
    if len(obj.nodes)<2:continue
    first=obj.nodes[0].location
    if not first.valid() or not (6.42<=first.lon<=7.35 and 43.98<=first.lat<=44.47):continue
    if 'building' in obj.tags and obj.tags['building']!='no' and len(obj.nodes)>=4 and obj.is_closed():
     typ=obj.tags['building'];kind='building'
     if not any(s.intersects_xy(p,first.lon,first.lat) for p in inner.values()):continue
     geom=s.Polygon([(n.lon,n.lat) for n in obj.nodes])
     if not geom.is_valid or geom.is_empty:continue
    elif obj.tags.get('highway') in ROADS:
     typ=obj.tags['highway'];kind='road'
     if obj.tags.get('area')=='yes' or obj.tags.get('tunnel')=='yes' or obj.tags.get('service') in ('parking_aisle','driveway','drive-through'):continue
     geom=s.from_wkb(factory.create_linestring(obj))
    else:continue
   else:continue
   name=obj.tags.get('name:fr') or obj.tags.get('name') or ''
   ele=obj.tags.get('ele','')
   ele=round(float(ele)) if re.fullmatch(r'\d{1,4}(?:\.\d+)?',ele) else None
   props={'kind':kind,'type':typ,'name':name,'ele':ele}
   for sid,box in (outer if kind in ('peak','village') else inner).items():
    if not geom.intersects(box):continue
    segment=geom.intersection(box) if kind=='road' else geom
    for part in s.get_parts(segment):
     if kind=='road' and (part.geom_type!='LineString' or part.is_empty):continue
     outputs[sid].append({'type':'Feature','properties':props,'geometry':part.__geo_interface__})
  except (RuntimeError, ValueError, o.InvalidLocationError):pass
 for sid,F in outputs.items():
  doc={'type':'FeatureCollection','name':sid,'attribution':'© OpenStreetMap contributors · ODbL 1.0','license':'https://www.openstreetmap.org/copyright','osmDate':timestamp,'features':F}
  (base/(sid+'-context.geojson')).write_text(json.dumps(doc,ensure_ascii=False,separators=(',',':'))+'\n')
  print(sid,Counter(q['properties']['kind'] for q in F),flush=True)

if __name__=='__main__':scan()
