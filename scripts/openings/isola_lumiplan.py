"""Observations du bulletin public d'Isola 2000, sans extrapolation des horaires.

Usage : python3 scripts/openings/isola_lumiplan.py assets/ski/isola2000.json > isola-status.json
Chaque état est celui du bulletin horodaté, pas l'heure d'un changement d'état.
Le lecteur doit écarter chaque entrée dès Date.now() >= until (millisecondes).
"""

import argparse
from collections import Counter, defaultdict
from datetime import datetime, time, timedelta
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import unicodedata
from urllib.request import urlopen
from zoneinfo import ZoneInfo


SOURCE = "https://bulletinv3.lumiplan.pro/bulletin.php?station=isola-2000&lang=fr&isSoir=false"
PARIS = ZoneInfo("Europe/Paris")
TTL = timedelta(minutes=15)
RUNS = {"GREEN": "novice", "BLUE": "easy", "RED": "intermediate", "BLACK": "advanced"}
LIFTS = {"CHAIRLIFT": ("TSF ", "chair_lift"), "DETACHABLE_CHAIRLIFT": ("TSD ", "chair_lift"),
         "GONDOLA": ("TC ", "gondola"), "SURFACE_LIFT": ("TK ", "platter"),
         "MAGIC_CARPET": ("TAPIS ", "magic_carpet")}


class Bulletin(HTMLParser):
    """Lit exclusivement les éléments POI et l'en-tête horodaté de la station."""

    def __init__(self):
        super().__init__()
        self.titles, self.stamps, self.rows = [], [], []
        self.row = self.capture = None
        self.evening = False
        self.depth = 0

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        cls = attrs.get("class", "").split()
        if tag == "div" and "POI_info" in cls:
            if self.row is not None:
                raise ValueError("POI imbriqués")
            self.row = defaultdict(list)
        if self.row is not None and tag == "div":
            self.depth += 1
        if tag == "title":
            self.capture = (tag, self.titles, [])
        if "intro_maj_nuit" in cls:
            self.evening = True
        if tag == "span" and "intro_maj" in cls:
            self.capture = (tag, self.stamps, [])
        if self.row is None:
            return
        if tag == "span" and "nom" in cls:
            self.capture = (tag, self.row["name"], [])
        if tag == "div" and "heure" in cls:
            self.capture = (tag, self.row["hours"], [])
        if tag == "img" and "img_type" in cls:
            self.row["type"].append(attrs.get("src", ""))
        if tag == "img" and "img_status" in cls and attrs.get("alt") == "statut ouverture":
            self.row["state"].append(attrs.get("src", ""))

    def handle_data(self, data):
        if self.capture:
            self.capture[2].append(data)

    def handle_endtag(self, tag):
        if self.capture and self.capture[0] == tag:
            _, target, pieces = self.capture
            target.append(" ".join("".join(pieces).split()))
            self.capture = None
        if tag == "div" and self.row is not None:
            self.depth -= 1
            if self.depth == 0:
                self.rows.append(self.row)
                self.row = None


def normalize(name):
    return re.sub("[^A-Z0-9]", "", unicodedata.normalize("NFD", name.upper()))


def index_rows(rows):
    # Compter les homonymes avant tout filtre sur le statut, l'heure ou la couleur.
    index = defaultdict(list)
    for row in rows:
        if len(row["name"]) != 1 or len(row["type"]) != 1:
            raise ValueError("Identification du POI invalide")
        name, icon = row["name"][0], row["type"][0]
        if match := re.fullmatch(r"image/type/DOWNHILL_SKIING_(GREEN|BLUE|RED|BLACK)\.svg", icon):
            kind, level = "run", RUNS[match[1]]
        elif (match := re.fullmatch(r"image/type/([A-Z_]+)\.svg", icon)) and match[1] in LIFTS:
            prefix, level = LIFTS[match[1]]
            kind, name = "lift", name.removeprefix(prefix)
        else:
            continue
        index[kind, normalize(name)].append((level, row))
    return index


def matching_pairs(rows, geo):
    if geo.get("name") != "isola2000" or geo.get("type") != "FeatureCollection":
        raise ValueError("GeoJSON Isola 2000 attendu")
    source = index_rows(rows)
    mapped = defaultdict(list)
    ids = Counter(str(f["id"]) for f in geo["features"])
    for f in geo["features"]:
        p = f["properties"]
        name = normalize(p.get("name") or "")
        if name:
            mapped[p["kind"], name].append(f)
    for key, features in mapped.items():
        if len(features) != 1 or len(source[key]) != 1:
            continue
        f, (level, row) = features[0], source[key][0]
        p, fid = f["properties"], str(f["id"])
        if not fid.isdecimal() or ids[fid] != 1 or fid != str(p.get("id")):
            continue
        if key[0] == "run":
            if p.get("type") != "downhill" or p.get("difficulty") != level:
                continue
        elif p.get("type") != level:
            continue
        yield fid, row


def collect(html, geo, now):
    if now.tzinfo is None:
        raise ValueError("Horloge non localisée")
    now = now.astimezone(PARIS)
    result = {"station": "isola2000", "bulletinAt": None, "byId": {}}
    doc = Bulletin()
    doc.feed(html)
    doc.close()
    if doc.evening or doc.titles != ["Bulletin d'Isola 2000"] or len(doc.stamps) != 1 or doc.row is not None:
        return result
    try:
        stamp = datetime.strptime(doc.stamps[0], "Mis à jour le %d/%m/%Y à %H:%M").replace(tzinfo=PARIS)
    except ValueError:
        return result
    result["bulletinAt"] = stamp.isoformat()
    if now.date() != stamp.date() or not stamp <= now < stamp + TTL:
        return result
    for fid, row in matching_pairs(doc.rows, geo):
        if len(row["state"]) != 1:
            continue
        state = re.fullmatch(r"image/etats/lp_runway_trail_(opened|closed|delayed|on_hold|scheduled)\.svg", row["state"][0])
        # Une fermeture explicite est valable même en l’absence d’horaires.
        if state and state[1] == "closed":
            result["byId"][fid] = {"state":"closed", "until":int((stamp+TTL).timestamp()*1000)}
            continue
        if not state or len(row["hours"]) != 1:
            continue
        hours = re.fullmatch(r"(\d\d:\d\d)\s*-\s*(\d\d:\d\d)", row["hours"][0])
        if not hours:
            continue
        try:
            start, end = [datetime.combine(stamp.date(), time.fromisoformat(t), PARIS) for t in hours.groups()]
        except ValueError:
            continue
        if end <= start:
            continue
        if start <= stamp <= now < end or (state[1] == "scheduled" and now < end):
            expiry = min(end, stamp + TTL)
            result["byId"][fid] = {"state": state[1], "until": int(expiry.timestamp() * 1000)}
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("geojson", type=Path)
    args = parser.parse_args()
    geo = json.loads(args.geojson.read_text(encoding="utf-8"))
    with urlopen(SOURCE, timeout=25) as response:
        if response.status != 200 or response.url != SOURCE or response.headers.get_content_type() != "text/html":
            raise ValueError("Bulletin indisponible")
        html = response.read(1_000_001)
        if len(html) > 1_000_000:
            raise ValueError("Bulletin tronqué")
    status = collect(html.decode("utf-8"), geo, datetime.now(PARIS))
    print(json.dumps(status, separators=(",", ":")))


if __name__ == "__main__":
    main()
