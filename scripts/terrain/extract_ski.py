#!/usr/bin/env python3
"""Build a compact ODbL database from OpenStreetMap ways. Python 3, stdlib only.

Run with --download to update the cached Overpass JSON, without options to reprocess it.
The bounding boxes separate resorts; they are not limits of the ski areas.
"""
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen
import json
import sys

BOUNDS = {
    "auron": (6.86, 44.19, 6.96, 44.27),
    "isola2000": (7.10, 44.15, 7.19, 44.22),
    "colmiane": (7.19, 44.04, 7.25, 44.09),
}
BOUNDS_04 = {
    "lafoux": (6.51, 44.268, 6.65, 44.3355),
    "praloup": (6.51, 44.312, 6.65, 44.385),
}
QUERY = ('[out:json][timeout:60][bbox:44.023,6.83,44.29,7.285];'
         '(way["piste:type"];way["aerialway"];rel["piste:type"];rel["route"="piste"];);out geom;')
if '--04' in sys.argv:
    BOUNDS = BOUNDS_04
    QUERY = QUERY.replace('44.023,6.83,44.29,7.285', '44.238,6.49,44.405,6.675')
ENDPOINT = 'https://overpass-api.de/api/interpreter'
LIFTS = {"chair_lift", "platter", "t-bar", "j-bar", "mixed_lift", "gondola", "cable_car",
         "drag_lift", "rope_tow", "magic_carpet"}
GRADES = {"novice", "easy", "intermediate", "advanced", "expert"}
BASE = Path(__file__).resolve().parent


def read_source():
    cache = BASE/('routes04.osm.json' if '--04' in sys.argv else 'routes.osm.json')
    if '--download' in sys.argv:
        req = Request(ENDPOINT + '?' + urlencode({'data': QUERY}),
                      headers={'User-Agent':'MeteoAtlasSkiMap/1.0 (+https://github.com/Geounice/meteo-atlas)'})
        with urlopen(req, timeout=100) as response:
            raw = response.read()
        data = json.loads(raw)
        if 'remark' in data or not data.get('elements'):
            raise ValueError('Incomplete Overpass response')
        cache.write_bytes(raw)
    return json.loads(cache.read_bytes())


def extract(ways, bbox):
    west, south, east, north = bbox
    groups = defaultdict(list)
    for way in ways:
        if way['type'] != 'way':
            continue
        tags = way.get('tags', {})
        if tags.get('area') == 'yes' or way['nodes'][0] == way['nodes'][-1]:
            continue
        grade = tags.get('piste:difficulty', '')
        if tags.get('aerialway') in LIFTS:
            kind, grade, typ = 'lift', '', tags['aerialway']
        elif tags.get('piste:type') == 'downhill' and grade in GRADES:
            kind, typ = 'run', 'downhill'
        else:
            continue
        geom = way['geometry']
        if not all(west <= p['lon'] <= east and south <= p['lat'] <= north for p in geom):
            continue
        # La liaison est visible des deux côtés. Exclure les itinéraires
        # experts hors domaine et les géométries dégénérées à six décimales.
        if grade == 'expert' or len({(round(p['lon'],6), round(p['lat'],6)) for p in geom}) < 2:
            continue
        name = (tags.get('piste:name') or tags.get('name') or '').strip()
        # Never fuse anonymous tracks or lifts. A shared node and the same name AND
        # grade are required before chaining separate way fragments of a marked run.
        key = (kind, grade, typ, name, 0 if name and kind == 'run' else way['id'])
        coords = [(p['lon'], p['lat']) for p in geom]
        groups[key].append(([way['id']], way['nodes'], coords))
    return groups


def join(parts):
    degree = Counter(n for _, nodes, _ in parts for n in (nodes[0], nodes[-1]))
    pending = list(parts)
    while pending:
        ids, nodes, coords = pending.pop(0)
        while True:
            for i, (other_ids, other_nodes, other_coords) in enumerate(pending):
                matches = [(a, b) for a in (0,-1) for b in (0,-1)
                           if nodes[a] == other_nodes[b] and degree[nodes[a]] == 2]
                if len(matches) != 1:
                    continue
                a, b = matches[0]
                if a == b:
                    other_nodes = other_nodes[::-1]
                    other_coords = other_coords[::-1]
                if a == 0:
                    ids = other_ids + ids
                    nodes = other_nodes[:-1] + nodes
                    coords = other_coords[:-1] + coords
                else:
                    ids = ids + other_ids
                    nodes = nodes + other_nodes[1:]
                    coords = coords + other_coords[1:]
                del pending[i]
                break
            else:
                break
        yield ids, coords


def build(src, station, bbox):
    features = []
    groups = extract(src['elements'], bbox)
    for (kind, grade, typ, name, _), parts in groups.items():
        for ids, coords in join(parts):
            line = []
            for lon, lat in coords:
                pair = [round(lon, 6), round(lat, 6)]
                if not line or pair != line[-1]:
                    line.append(pair)
            assert len(line) >= 2 and line[0] != line[-1]
            props = {'id': min(ids), 'name':name, 'kind':kind, 'type':typ, 'difficulty':grade, 'osmWays':ids}
            features.append({'type':'Feature', 'id':min(ids), 'properties':props,
                             'geometry':{'type':'LineString','coordinates':line}})
    features.sort(key=lambda f:(f['properties']['kind'] == 'lift', f['properties']['name'], f['id']))
    ids = [way for f in features for way in f['properties']['osmWays']]
    assert len(set(ids)) == len(ids) == sum(map(len,groups.values()))
    counts = Counter(f['properties']['kind'] for f in features)
    assert counts['run'] >= 12 and counts['lift'] >= 4
    xy = [point for f in features for point in f['geometry']['coordinates']]
    bounds = [fn(p[axis] for p in xy) for fn in (min,max) for axis in (0,1)]
    result = {'type':'FeatureCollection', 'name':station, 'bbox':bounds,
              'attribution':'© OpenStreetMap contributors · ODbL 1.0',
              'license':'https://www.openstreetmap.org/copyright',
              'osmDate':src['osm3s']['timestamp_osm_base'], 'features':features}
    (BASE/(station+'.geojson')).write_text(json.dumps(result,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
    print(station, counts, len(xy), bounds)
    for kind in ('run','lift'):
        names = Counter(f['properties']['name'] for f in features if f['properties']['kind'] == kind)
        print(kind, len(names)-('' in names), 'unique names, repeated', {k:n for k,n in names.items() if n>1 or not k})


if __name__ == '__main__':
    source = read_source()
    for name,bbox in BOUNDS.items():
        build(source,name,bbox)
