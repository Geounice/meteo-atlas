"""Prévisions du bulletin public de La Colmiane. Python 3.10+, Pillow, tesseract-ocr-eng.

Entrée de collect : dictionnaire GeoJSON de assets/ski/colmiane.json.
Toute case non reconnue reste absente. Aucun état de fonctionnement en temps réel.
"""
from collections import defaultdict
from datetime import datetime
import io
import json
from pathlib import Path
import re
import subprocess
import sys
import unicodedata
from urllib.request import urlopen
from zoneinfo import ZoneInfo
from PIL import Image

SOURCE = "https://colmiane.com/bulletin-d-enneigement.html"
ZONE = ZoneInfo("Europe/Paris")
DAYS = "lundi mardi mercredi jeudi vendredi samedi dimanche".split()
MONTHS = "janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre".split()
# Limites des cases du gabarit 1191 x 1685. L'ordre des noms est contrôlé par OCR.
GROUPS = (
    ("novice", [344, 386, 426, 467, 508, 550], ["L'Edelweiss", "La Banane", "Accès direct télésiège", "Les Dahuts", "La Kiwi"]),
    ("easy", [562, 605, 644, 684, 724, 765], ["Le Suc", "L'Orange", "Les Avocats", "La Mandarine", "La Citron"]),
    ("intermediate", [781, 820, 860, 901, 941, 980, 1021], ["Les Crêtes", "Le Stade de slalom", "Les Câbles", "Les Myrtilles", "La Balma", "Les Airelles"]),
    ("advanced", [1037, 1076, 1114], ["Les Bachas", "La Diable"]),
    ("lift", [1408, 1440, 1471, 1502, 1534, 1565, 1596, 1628],
     ["Tapis roulant ESF", "Téléski Jardin d'enfants ESF", "Téléski du Col", "Téléski de la Banane", "Téléski du Pic", "Téléski du Conquet", "Télésiège du Pic"]),
)
# Le Pic possède à la fois un télésiège et un téléski. L'ESF est ambigu sur OSM.
LIFTS = {"Téléski du Col": ("platter", "Col"), "Téléski de la Banane": ("platter", "Banane"),
         "Téléski du Pic": ("platter", "Pic"), "Téléski du Conquet": ("platter", "Conquet"),
         "Télésiège du Pic": ("chair_lift", "Pic")}


def norm(s):
    return re.sub("[^a-z0-9]", "", unicodedata.normalize("NFD", s.lower()))


def read_url(url, mime):
    with urlopen(url, timeout=20) as response:
        if response.status != 200 or response.url != url or response.headers.get_content_type() != mime:
            raise ValueError("Source inattendue")
        data = response.read(4_000_001)
        if len(data) > 4_000_000:
            raise ValueError("Fichier trop grand")
        return data


def ocr(image, box, table=False):
    data = io.BytesIO()
    image.crop(box).save(data, "PNG")
    args = ["tesseract", "stdin", "stdout", "-l", "eng", "--psm", "6" if table else "7"]
    if table:
        args.append("tsv")
    text = subprocess.run(args, input=data.getvalue(), capture_output=True, check=True, timeout=15).stdout.decode()
    if not table:
        return norm(text)
    words = []
    for line in text.splitlines():
        fields = line.split("\t")
        if len(fields) == 12 and fields[0] == "5":
            words.append((box[1] + int(fields[7]) + int(fields[9]) / 2, fields[11]))
    return words


def tick(mask):
    """Les deux traits de la coche doivent être présents, sans autre inscription."""
    box = mask.getbbox()
    if box is None:
        return False
    mark = mask.crop(box)
    w, h = mark.size
    if not (22 <= w <= 29 and 22 <= h <= 30 and 0.13 <= mark.histogram()[255] / (w*h) <= 0.21):
        return False
    for y in range(h):
        xs = [x for x in range(w) if mark.getpixel((x, y))]
        if not xs or len(xs) > 9:
            return False
        t = y / (h - 1)
        if abs(max(xs) - (1 - 0.68*t) * w) > 3:
            return False
        if t < 0.39 and min(xs) < (1 - 0.68*t) * w - 5:
            return False
        if t > 0.49 and abs(min(xs) - (t - 0.45) * 0.52 * w) > 3:
            return False
    return True


def status(image, top, bottom):
    # Le cadre rouge doit être visible au-dessus et au-dessous de la case.
    for y in (top, bottom):
        if not any(sum(r > 85 and r > g + 50 and r > b + 50 for r, g, b in
                       (image.getpixel((x, yy)) for x in range(1000, 1138))) > 125 for yy in range(y-1, y+2)):
            return None
    box = (1000, top + 2, 1138, bottom - 2)
    mask = image.crop(box).convert("L").point(lambda p: 255 if p < 160 else 0)
    bounds = mask.getbbox()
    if not bounds:
        return None
    if 47 <= bounds[0] <= 65 and tick(mask):
        return {}
    if bounds[0] < 22 and tick(mask.crop((0, 0, 48, mask.height))):
        section = ocr(image, (1048, top+3, 1137, bottom-3))
        if section in ("haut", "bas"):
            return {"section": section}
    return None


def parse(data, geo, now):
    empty = {"station": "colmiane", "forecastDate": None, "byId": {}}
    if geo.get("name") != "colmiane" or now.hour >= 17:
        return empty
    image = Image.open(io.BytesIO(data), formats=["JPEG"])
    if image.size != (1191, 1685) or image.mode != "RGB":
        return empty
    date_text = ocr(image, (733, 121, 1123, 165))
    if date_text not in [f"{DAYS[now.weekday()]}{day}{MONTHS[now.month-1]}{now.year}" for day in (str(now.day), f"{now.day:02}")]:
        return empty
    until = int(now.replace(hour=17, minute=0, second=0, microsecond=0).timestamp() * 1000)
    index = defaultdict(list)
    for feature in geo["features"]:
        p = feature["properties"]
        kind = p["kind"]
        level = p["difficulty"] if kind == "run" else p["type"]
        index[kind, level, norm(p.get("name") or "")].append(str(feature["id"]))
    output = {}
    runs = ocr(image, (647, 344, 903, 1116), True)
    lifts = ocr(image, (647, 1410, 978, 1626), True)
    for level, edges, names in GROUPS:
        for top, bottom, name in zip(edges, edges[1:], names):
            words = lifts if level == "lift" else runs
            label = "".join(word for y, word in words if abs(y - (top+bottom)/2) <= 7)
            if norm(label) != norm(name):
                continue
            if level == "lift":
                if name not in LIFTS:
                    continue
                lift_type, osm_name = LIFTS[name]
                ids = index["lift", lift_type, norm(osm_name)]
            else:
                ids = index["run", level, norm(name)]
            if len(ids) != 1:
                continue
            mark = status(image, top, bottom)
            if mark is not None:
                output[ids[0]] = {"state": "scheduled", "until": until, **mark}
    return {"station": "colmiane", "forecastDate": now.date().isoformat(), "byId": output}


def _collect(geo, now=None):
    now = (now or datetime.now(ZONE)).astimezone(ZONE)
    empty = {"station": "colmiane", "forecastDate": None, "byId": {}}
    if now.hour >= 17:
        return empty
    html = read_url(SOURCE, "text/html").decode("utf-8")
    # Exclusivement l'image effectivement publiée sur le site, datée du jour.
    paths = set(re.findall(r'<img\b[^>]*?\bsrc=["\'](/images/bulletin_neige/Bulletin_previsionnel_du_[\d-]+\.jpg)["\']', html))
    if len(paths) != 1:
        return empty
    path = paths.pop()
    if not re.fullmatch(r"/images/bulletin_neige/Bulletin_previsionnel_du_" + now.strftime("%d-%m-%Y") + r"1?\.jpg", path):
        return empty
    return parse(read_url("https://colmiane.com" + path, "image/jpeg"), geo, now)


def collect(geo, now=None):
    try:
        return _collect(geo, now)
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        print(f"Bulletin de La Colmiane indisponible : {exc}", file=sys.stderr)
        return {"station": "colmiane", "forecastDate": None, "byId": {}}


if __name__ == "__main__":
    print(json.dumps(collect(json.loads(Path(sys.argv[1]).read_text())), separators=(",", ":")))
