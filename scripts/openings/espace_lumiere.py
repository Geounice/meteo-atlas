"""États par tracé des stations de l’Espace Lumière, aux heures de leurs relevés.

Les deux domaines se recouvrent géographiquement. Nous ne transférons pas un
état de l'un à l'autre et n'inférons jamais une liaison à partir des remontées.
"""
from collections import Counter, defaultdict
from datetime import datetime, time, timedelta
import json
import re
from urllib.request import Request, urlopen

from isola_lumiplan import Bulletin, PARIS, RUNS, TTL, normalize

# Sources référencées par https://www.valdallos.com/piste-val-d-allos-la-foux.html
# et https://liftradar.eu/fr/api (relevés de https://www.praloup.com/).
LAFOUX = "https://bulletinv3.lumiplan.pro/bulletin.php?station=val-d-allos&lang=fr&isSoir=false&isMarge=false"
PRALOUP = "https://liftradar.eu/json/fr/pra-loup"
LIFT_TYPES = {"CHAIRLIFT": "chair_lift", "DETACHABLE_CHAIRLIFT": "chair_lift",
              "SURFACE_LIFT": "drag_lift", "MAGIC_CARPET": "magic_carpet"}

# Uniquement des variantes identifiées sur les plans. Conserver les précisions
# « haut », « bas », « chemin » et « variante » qui changent l'objet concerné.
FOUX_NAMES = {"ALPAGES": "ALPAGE", "DIGITALE": "DIGITALES",
              "CHEMINDESPLAINES": "CHEMINDEPLAINES", "CROUSI": "CROUS1",
              "CROUSII": "CROUS2", "PLATEAUI": "PLATEAU1", "PLATEAUII": "PLATEAU2",
              "CHAUVETTAPIS1": "CHAUVETS1VALD", "CHAUVETTAPIS2": "CHAUVETS2VALD"}
PRA_NAMES = {"TAPISDUSORBIERS": "SORBIERS", "TAPISDESCLAPIERS": "CLAPPIERS",
             "TAPISDUSERRE": "CLOSDUSERRE", "TELECORDEDUSERRE": "CLOSDUSERRE",
             "LADALLE": "DALLE", "COMBEDAIRFRANCE": "COMBEAIRFRANCE",
             "LECAPTAGE": "CAPTAGE", "DOUBLEBOSSE": "DOUBLEBOSSES",
             "STADECPASCAL": "STADECHRISTELPASCAL", "LEYESPACEDEBUTANT": "LEY",
             "ESPACEDEBUTANTSSORBIERS": "SORBIERS", "ESPACEDEBUTANTDESCLAPIERS": "CLAPPIERS"}


def _local(now):
    if now.tzinfo is None:
        raise ValueError("Heure non localisée")
    return now.astimezone(PARIS)


def _identity(raw, lift, aliases=None):
    if lift:
        raw = re.sub(r"^(?:TS[DF]?|TK|TC[D]?|TMX|TELEMIX)\d* +", "", raw.upper())
    name = normalize(raw)
    return (aliases or {}).get(name, name)


def _match(geo, records):
    """Associer une référence unique de la station à un tracé non ambigu."""
    official, drawn = defaultdict(list), defaultdict(list)
    for name, kind, value in records:
        official[name, kind].append(value)
    ids = Counter(str(f["id"]) for f in geo["features"])
    for f in geo["features"]:
        prop, fid = f["properties"], str(f["id"])
        if not (prop.get("name") and fid.isdecimal() and ids[fid] == 1 and str(prop.get("id")) == fid):
            continue
        if prop["kind"] == "lift":
            kind = "drag_lift" if prop["type"] == "platter" else prop["type"]
        elif prop["kind"] == "run" and prop["type"] == "downhill":
            kind = prop["difficulty"]
        else:
            continue
        drawn[_identity(prop["name"], prop["kind"] == "lift"), kind].append(fid)
    return {fids[0]: official[key][0] for key, fids in drawn.items()
            if key[0] and len(fids) == len(official[key]) == 1 and official[key][0]}


def _stamp(value):
    return int(value.timestamp() * 1000)


def _fresh(date, now, lifetime=TTL):
    return date.date() == now.date() and date <= now < date + lifetime


def _foux_state(row, date, now, needs_hours):
    if len(row["state"]) != 1:
        return None
    status = re.fullmatch(r"image/etats/lp_runway_trail_(opened|closed|scheduled|delayed|on_hold)\.svg", row["state"][0])
    if not status:
        return None
    state, until = status[1], date + TTL
    if state != "closed" and (needs_hours or row["hours"]):
        if len(row["hours"]) != 1:
            return None
        match = re.fullmatch(r"(\d\d:\d\d)\s*-\s*(\d\d:\d\d)", row["hours"][0])
        if not match:
            return None
        try:
            start, end = [datetime.combine(date.date(), time.fromisoformat(x), PARIS) for x in match.groups()]
        except ValueError:
            return None
        if start >= end or now >= end or (state != "scheduled" and date < start):
            return None
        until = min(until, end)
    return {"state": state, "until": _stamp(until)}


def _foux_neige(html, date, rows):
    snow = {"releveLe": date.isoformat(), "editeur": "Lumiplan"}
    for elevation, key in [(1800, "basCm"), (2600, "hautCm")]:
        heights = re.findall(r'La Foux d\'Allos\s*</h2>\s*<h2>- '+str(elevation)+
                             r' m</h2>.{0,510}?src="image/meteo/image_neige.svg"[^>]*>\s*'
                             r'<span class="text">(\d{1,3}) cm</span>', html, re.DOTALL)
        if len(heights) == 1:
            snow[key] = int(heights[0])
    # Les totaux Lumiplan incluent parfois les ouvertures seulement prévues.
    # Exiger un bilan cohérent avec les statuts confirmés correspondants.
    for icon, kind in [("LIFTS", "remontees"), ("DOWNHILL_SKIING", "pistes")]:
        counts = re.findall(r'src="image/type/'+icon+r'\.svg"[^>]*>\s*<div[^>]*>\s*'
                            r'<span class="strong">(\d+)</span>\s*/(\d+)</div>', html)
        items = rows[kind]
        if len(counts) != 1 or not items or not all(items):
            continue
        opened, total = map(int, counts[0])
        if total == len(items) and opened == sum(x["state"] == "opened" for x in items):
            snow[kind+"Ouvertes"] = opened
            snow[kind+"Total"] = total
    return snow


def parse_lafoux(html, geo, now):
    now = _local(now)
    result = {"station": "lafoux", "byId": {}, "bulletinAt": None}
    doc = Bulletin()
    doc.feed(html)
    doc.close()
    if (geo.get("name") != "lafoux" or doc.titles != ["Bulletin de la station VAL D'ALLOS"]
            or doc.evening or doc.row is not None or len(doc.stamps) != 1):
        return result
    try:
        date = datetime.strptime(doc.stamps[0], "Mis à jour le %d/%m/%Y à %H:%M").replace(tzinfo=PARIS)
    except ValueError:
        return result
    if not date <= now < date + timedelta(hours=48):
        return result
    records, links, totals = [], [], defaultdict(list)
    for row in doc.rows:
        if len(row["name"]) != 1 or len(row["type"]) != 1:
            return result
        name, icon = row["name"][0], row["type"][0]
        if icon == "image/type/LINK.svg" and normalize(name) == "ESPACELUMIERELAFOUXPRALOUP":
            links.append(_foux_state(row, date, now, True))
            continue
        if match := re.fullmatch(r"image/type/DOWNHILL_SKIING_(GREEN|BLUE|RED|BLACK)\.svg", icon):
            kind, lift = RUNS[match[1]], False
        elif (match := re.fullmatch(r"image/type/([A-Z_]+)\.svg", icon)) and match[1] in LIFT_TYPES:
            kind, lift = LIFT_TYPES[match[1]], True
        else:
            continue
        value = _foux_state(row, date, date, lift)
        totals["remontees" if lift else "pistes"].append(value)
        if value and value["until"] <= _stamp(now):
            value = None
        records.append((_identity(name, lift, FOUX_NAMES), kind, value))
    snow = _foux_neige(html, date, totals)
    if len(snow) > 2:
        result["neige"] = snow
    if _fresh(date, now):
        result.update(bulletinAt=date.isoformat(), byId=_match(geo, records))
        if len(links) == 1 and links[0]:
            result["link"] = links[0]
    return result


def _iso(raw):
    if not isinstance(raw, str):
        raise ValueError("Date absente")
    return _local(datetime.fromisoformat(raw.replace("Z", "+00:00")))


def _values(obj):
    if isinstance(obj, dict):
        return list(obj.values())
    return obj if isinstance(obj, list) else []


def _digi_state(row, date, now, link=False):
    state = {"open": "opened", "closed": "closed", "should-open": "scheduled",
             "temporary-stop": "on_hold"}.get(row.get("openingStatus"))
    hours = re.fullmatch(r"(\d\d:\d\d)-(\d\d:\d\d)", row.get("openingHours") or "")
    if not state or not hours:
        return None
    try:
        start, end = [datetime.combine(date.date(), time.fromisoformat(x), PARIS) for x in hours.groups()]
    except ValueError:
        return None
    # La page générale indique la fin de liaison à 16 h. Garder la limite
    # la plus restrictive si la fiche détaillée indique une heure différente.
    if link:
        end = min(end, date.replace(hour=16, minute=0, second=0, microsecond=0))
    if start >= end or now >= end or (date < start and state not in ("scheduled", "closed")):
        return None
    return {"state": state, "until": _stamp(min(end, date + TTL))}


def parse_digisnow(assets, geo, now):
    now = _local(now)
    result = {"station": "praloup", "byId": {}, "bulletinAt": None, "source": "DigiSnow"}
    # Le widget renvoie aussi le domaine voisin et les activités hors ski.
    sectors = [z for z in _values(assets) if z.get("name") in ("LAC", "PEGUIEOU")]
    if geo.get("name") != "praloup" or Counter(z["name"] for z in sectors) != Counter(["LAC", "PEGUIEOU"]):
        return result
    stamps = {_iso(z.get("lastUpdated")) for z in sectors}
    if len(stamps) != 1:
        return result
    date = stamps.pop()
    if not _fresh(date, now):
        return result
    records, links = [], []
    for zone in sectors:
        for row in _values(zone.get("links")):
            if row.get("type") == "connection" and row.get("name") == "ESPACE LUMIERE - LIAISON":
                links.append(_digi_state(row, date, now, link=True))
        for category in ("slopes", "lifts"):
            for row in _values(zone.get(category)):
                if category == "lifts":
                    kind = {"TS": "chair_lift", "TSD": "chair_lift", "TC": "gondola", "TK": "drag_lift",
                            "TLC": "rope_tow", "TMX": "mixed_lift", "TR": "magic_carpet"}.get(row.get("type"))
                elif row.get("type") == "alpine":
                    kind = {"V": "novice", "B": "easy", "R": "intermediate", "N": "advanced"}.get(row.get("difficulty"))
                else:
                    continue
                if kind and row.get("name"):
                    name = _identity(row["name"], category == "lifts", PRA_NAMES)
                    records.append((name, kind, _digi_state(row, date, now)))
    result.update(bulletinAt=date.isoformat(), byId=_match(geo, records))
    if len(links) == 1 and links[0]:
        result["link"] = links[0]
    return result


def _valid_pra(data):
    return isinstance(data, dict) and data.get("id") == "pra-loup" and data.get("country") == "fr"


def parse_liftradar(summary, details, geo, now):
    """Totaux du bulletin daté. Les détails sont un secours uniquement en journée."""
    now = _local(now)
    result = {"station": "praloup", "byId": {}, "bulletinAt": None, "source": "LiftRadar"}
    if (geo.get("name") != "praloup" or not _valid_pra(summary) or summary.get("status_from")
            or summary.get("status") not in ("open", "closed")
            or summary.get("website", "").rstrip("/") != "https://www.praloup.com"):
        return result
    date = _iso(summary.get("lifts_updated_at"))
    if not date <= _iso(summary.get("fetched_at")) <= now < date + timedelta(hours=48):
        return result
    snow = {"releveLe": date.isoformat(), "editeur": "LiftRadar"}
    for key, prefix in [("slopes", "pistes"), ("lifts", "remontees")]:
        counts = summary.get(key) or {}
        n, total = counts.get("open"), counts.get("total")
        if type(n) is type(total) is int and 0 <= n <= total and total > 0:
            snow[prefix+"Ouvertes"] = n
            snow[prefix+"Total"] = total
    levels = summary.get("snow") or {}
    for key, label in [("mountain_cm", "hautCm"), ("valley_cm", "basCm")]:
        if type(levels.get(key)) in (int, float) and 0 <= levels[key] <= 999:
            snow[label] = levels[key]
    if re.fullmatch(r"\d{4}-\d\d-\d\d", levels.get("last_snowfall") or ""):
        snow["derniereChute"] = levels["last_snowfall"]
    if len(snow) > 2:
        result["neige"] = snow
    # LiftRadar ne donne pas les heures par tracé. Limiter le recours à ce
    # relevé à la plage commune des 78 horaires de la régie (hiver 2026-27).
    if (not _valid_pra(details) or summary["status"] != "open"
            or details.get("source") != "https://www.praloup.com/"
            or details.get("fetched_at") != summary.get("fetched_at")
            or details.get("updated_at") != summary.get("lifts_updated_at")
            or not _fresh(date, now, timedelta(hours=2)) or not time(9, 40) <= date.time() <= now.time() < time(15, 30)):
        return result
    expiry = min(date + timedelta(hours=2), date.replace(hour=15, minute=30, second=0, microsecond=0))
    records = []
    for category in ("slopes", "lifts"):
        rows = _values(details.get(category))
        if (len(rows) != summary[category].get("total")
                or sum(r.get("status") == "open" for r in rows) != summary[category].get("open")):
            continue
        for row in rows:
            if category == "lifts":
                kind = {"chairlift": "chair_lift", "gondola": "gondola", "drag_lift": "drag_lift",
                        "carpet": "magic_carpet"}.get(row.get("type"))
                if row.get("name") == "TELEMIX CLAPPE" and kind == "chair_lift":
                    kind = "mixed_lift"
                if row.get("name") == "TELECORDE DU SERRE" and kind == "drag_lift":
                    kind = "rope_tow"
            else:
                kind = RUNS.get((row.get("colour") or "").upper())
            state = {"open": "opened", "closed": "closed"}.get(row.get("status"))
            if kind and row.get("name"):
                name = _identity(row["name"], category == "lifts", PRA_NAMES)
                records.append((name, kind, {"state": state, "until": _stamp(expiry)} if state else None))
    result.update(bulletinAt=date.isoformat(), byId=_match(geo, records))
    return result


def _fetch(url, media):
    request = Request(url, headers={"User-Agent": "MeteoAtlas (+https://geounice.github.io/meteo-atlas/)"})
    with urlopen(request, timeout=12) as response:
        if response.status != 200 or response.url != url or response.headers.get_content_type() != media:
            raise ValueError("Bulletin indisponible")
        body = response.read(1_000_001)
        if len(body) > 1_000_000:
            raise ValueError("Bulletin trop volumineux")
    return body.decode("utf-8")


def collect(geo, now=None):
    if geo.get("name") == "lafoux":
        html = _fetch(LAFOUX, "text/html")
        report = parse_lafoux(html, geo, now or datetime.now(PARIS))
        report["source"] = "Lumiplan"
        return report
    if geo.get("name") != "praloup":
        raise ValueError("Station inconnue")
    result = {"station": "praloup", "byId": {}, "bulletinAt": None}
    # Ne pas charger le widget une fois que toutes les installations ont fermé.
    if time(7) <= _local(now or datetime.now(PARIS)).time() < time(17):
        try:
            import praloup
            result = parse_digisnow(praloup.read(), geo, now or datetime.now(PARIS))
        except Exception as exc:
            print("Widget Pra Loup indisponible", type(exc).__name__)
    try:
        summary = json.loads(_fetch(PRALOUP+".json", "application/json"))
        details = None
        current = _local(now or datetime.now(PARIS))
        if (not result["bulletinAt"] and time(9, 40) <= current.time() < time(15, 30)
                and summary.get("lifts_updated_at") and _fresh(_iso(summary["lifts_updated_at"]), current, timedelta(hours=2))):
            details = json.loads(_fetch(PRALOUP+".details.json", "application/json"))
        backup = parse_liftradar(summary, details, geo, now or datetime.now(PARIS))
        if not result["bulletinAt"]:
            return backup
        if backup.get("neige"):
            result["neige"] = backup["neige"]
    except (OSError, ValueError, TypeError, KeyError) as exc:
        print("Relevé de Pra Loup indisponible", type(exc).__name__)
    return result
