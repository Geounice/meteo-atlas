"""Isola 2000, prévisions de la station en l'absence de relevé Lumiplan récent.

Seule une croix dans « Ouvertes » signifie qu'une ouverture est prévue.
Les cellules vides et la colonne « Damées » n'indiquent jamais une fermeture.
"""
from collections import Counter, defaultdict
from datetime import datetime
from io import BytesIO
import re
import subprocess
import sys

from PIL import Image, ImageOps

from colmiane import norm, ocr, read_url
from isola_lumiplan import PARIS

SOURCE = "https://isola2000.com/bulletin-pistes/"
DAYS = "lundi mardi mercredi jeudi vendredi samedi dimanche".split()
MONTHS = "janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre".split()

# Gabarit de l'hiver 2026-27. Les coordonnées servent seulement à lire les
# libellés, les couleurs de difficulté et les cases de la même ligne.
RUN_ROWS = ((432, 11), (900, 19), (1691, 15))
LIFT_ROWS = ((696, 4), (900, 8), (1691, 5))
LEVEL = {(0, 176, 80): "novice", (0, 112, 192): "easy",
         (255, 0, 0): "intermediate", (0, 0, 0): "advanced"}
# Quelques variantes orthographiques du plan OSM, sans rapprochement flou.
ALIASES = {"boulevard": "boulevarde", "grizzli": "grizli", "panetone": "panettone",
           "meleze": "melezes", "stadedeslalom": "stadeslalom"}
LIFT_TYPES = {"tk": "platter", "tsf2": "chair_lift", "tsf4": "chair_lift",
              "tsd6": "chair_lift", "tcd8": "gondola"}


def _header(image, day):
    title = ocr(image, (321, 72, 1299, 109))
    date = ocr(image, (321, 110, 1299, 150))
    # Tesseract confond parfois le I majuscule d'Isola et un l minuscule.
    return (re.fullmatch(r"previsionsdouverturedudomaineskiabled[il]sola2000", title)
            and re.fullmatch(f"{DAYS[day.weekday()]}0?{day.day}{MONTHS[day.month-1]}{day.year}", date)
            and ocr(image, (420, 396, 536, 429)) == "ouvertes"
            and ocr(image, (979, 660, 1096, 694)) == "ouvertes")


def _checked(image, x, y):
    """Refuser le texte, les symboles non reconnus et les cases décalées."""
    ink = image.crop((x-54, y+3, x+55, y+35)).convert("L").point(lambda p: 255 if p < 90 else 0)
    bounds = ink.getbbox()
    if not bounds:
        return False
    left, top, right, bottom = bounds
    if not (48 <= left <= 50 and 58 <= right <= 60 and 12 <= top <= 13 and bottom-top == 13):
        return False
    mark = ink.crop(bounds)
    if not 33 <= mark.histogram()[255] <= 65:
        return False
    # Les deux diagonales doivent se rejoindre au centre.
    width = mark.width
    for row in range(13):
        a = round(row * (width-1) / 12)
        b = width-1-a
        dots = {col for col in range(width) if mark.getpixel((col, row))}
        if not dots or min(abs(col-a) for col in dots) > 1 or min(abs(col-b) for col in dots) > 1:
            return False
        if any(min(abs(col-a), abs(col-b)) > 2 for col in dots):
            return False
    return True


def _rows(image):
    rows = [(x, round(top+37.68*i)) for x, sectors in ((119, RUN_ROWS), (685, LIFT_ROWS))
            for top, size in sectors for i in range(size)]
    sheet = Image.new("L", (340, 55*len(rows)), 255)
    for i, (x, y) in enumerate(rows):
        label = image.crop((x, y+3, x+289, y+35)).convert("L")
        sheet.paste(ImageOps.autocontrast(label), (6, 55*i+7))
    words = ocr(sheet, (0, 0, *sheet.size), table=True)
    for i, (x, y) in enumerate(rows):
        name = norm("".join(word for yc, word in words if abs(yc-55*i-23) <= 13))
        if x == 119:
            level = LEVEL.get(image.getpixel((72, y+14)))
            if level and name:
                yield ("run", level, ALIASES.get(name, name)), _checked(image, 480, y)
        else:
            for prefix, kind in LIFT_TYPES.items():
                if name.startswith(prefix):
                    label = name[len(prefix):]
                    if label == "lesparcs":
                        label = "parcs"
                    yield ("lift", kind, label), _checked(image, 1039, y)
                    break


def _empty():
    return {"station": "isola2000", "forecastDate": None, "byId": {}}


def parse_image(image, geo, now):
    now = now.astimezone(PARIS)
    result = _empty()
    if now.hour >= 17 or image.size != (1654, 2338) or geo.get("name") != "isola2000":
        return result
    image = image.convert("RGB")
    if not _header(image, now.date()):
        return result
    index = defaultdict(list)
    for feature in geo["features"]:
        prop = feature["properties"]
        kind = prop["kind"]
        level = prop["type"] if kind == "lift" else prop["difficulty"]
        if prop["name"]:
            index[kind, level, norm(prop["name"])].append(str(feature["id"]))
    records = list(_rows(image))
    count = Counter(key for key, _ in records)
    matches = {key for key, n in count.items() if key in index and n == 1}
    if sum(key[0] == "run" for key in matches) < 27 or sum(key[0] == "lift" for key in matches) < 11:
        return result
    until = int(now.replace(hour=17, minute=0, second=0, microsecond=0).timestamp()*1000)
    for key, checked in records:
        if not checked or key not in matches or (key[0] == "lift" and len(index[key]) != 1):
            continue
        for fid in index[key]:
            result["byId"][fid] = {"state": "scheduled", "until": until}
    result["forecastDate"] = now.date().isoformat()
    return result


def collect(geo, now=None):
    now = (now or datetime.now(PARIS)).astimezone(PARIS)
    if now.hour >= 17:
        return _empty()
    try:
        page = read_url(SOURCE, "text/html").decode("utf-8")
        urls = set(re.findall(r'<img\b[^>]*?\bsrc=["\x27](https://isola2000\.com/wp-content/uploads/\d{4}/\d\d/[\w-]*bulletin[\w-]*\.png)["\x27]', page))
        if len(urls) != 1:
            return _empty()
        url = urls.pop()
        if now.strftime("%d-%m-%y") not in url:
            return _empty()
        with Image.open(BytesIO(read_url(url, "image/png")), formats=("PNG",)) as image:
            return parse_image(image, geo, now)
    except (OSError, ValueError, subprocess.SubprocessError, Image.DecompressionBombError) as error:
        print("Prévision d'Isola 2000 indisponible", type(error).__name__, file=sys.stderr)
        return _empty()
