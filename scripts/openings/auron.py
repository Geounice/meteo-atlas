"""Lecture prudente des *prévisions* d'ouverture du bulletin public d'Auron.

Source https://hiver.auron.com/bulletin-des-pistes/ (lecteur public intégré).
La capture et les images de travail restent en mémoire. Aucun téléchargement
du document source, aucun identifiant. Le changement de date, de gabarit ou
l'absence d'une case lisible doit supprimer l'indication de la carte.
"""
from collections import Counter, defaultdict
from datetime import datetime, time, timedelta
from io import BytesIO
import os
import re
import subprocess
import unicodedata
from zoneinfo import ZoneInfo

import numpy as np
from PIL import Image, ImageOps

PARIS = ZoneInfo("Europe/Paris")
VIEWER = ("https://v.calameo.com/?bkcode=0054275170a40615b3662"
          "&mode=mini&view=book&showsharemenu=false&clickto=view&clicktarget=_blank")
MONTHS = "JANVIER FEVRIER MARS AVRIL MAI JUIN JUILLET AOUT SEPTEMBRE OCTOBRE NOVEMBRE DECEMBRE".split()
DAYS = "LUNDI MARDI MERCREDI JEUDI VENDREDI SAMEDI DIMANCHE".split()
# Hauteur initiale, lignes pistes, lignes remontées et décalage horizontal
# des quatre tableaux de la feuille scannée de la saison 2026-27.
SECTORS = ((261.5, 21, 10, 0), (818, 9, 2, 2),
           (1102.5, 9, 2, 4.5), (1379, 6, 3, 6.5))


def _ascii(text):
    text = unicodedata.normalize("NFD", text.upper())
    text = "".join(c for c in text if not unicodedata.combining(c))
    return re.sub(r"[^A-Z0-9]+", " ", text).strip()


def _key(name):
    return re.sub(r"^(?:LE|LES|LA) ", "", _ascii(name))


def _ocr(img, tsv=False):
    data = BytesIO()
    img.save(data, format="PNG")
    command = ["tesseract", "stdin", "stdout", "-l", "eng", "--psm", "6"]
    if tsv:
        command.append("tsv")
    return subprocess.run(command, input=data.getvalue(), capture_output=True,
                          timeout=15, check=True,
                          env={**os.environ, "OMP_THREAD_LIMIT": "1"}).stdout.decode()


def _names(crops):
    # Une seule reconnaissance. Position de chaque mot vérifiée ligne par ligne.
    sheet = Image.new("L", (420, 55 * len(crops)), 255)
    for i, crop in enumerate(crops):
        sheet.paste(ImageOps.autocontrast(crop.convert("L")), (6, 7 + 55 * i))
    lines = [[] for _ in crops]
    for line in _ocr(sheet, tsv=True).splitlines()[1:]:
        *_, x, top, width, height, confidence, word = line.split("\t")
        y, h = int(top), int(height)
        if float(confidence) >= 0 and y // 55 == (y + h - 1) // 55:
            lines[y // 55].append(word)
    return [_key(" ".join(line)) for line in lines]


def _color(image):
    r, g, b = np.median(np.asarray(image), axis=(0, 1))
    if g > r + 35 and g > b + 35:
        return "novice"
    if b > g + 35 and b > r + 55:
        return "easy"
    if r > g + 70 and r > b + 70:
        return "intermediate"
    if max(r, g, b) < 70 and max(r, g, b) - min(r, g, b) < 12:
        return "advanced"
    return None


def _state(left, right):
    def inspect(img):
        r, g, b = np.asarray(img).astype("int16").transpose(2, 0, 1)
        green = (g > r + 37) & (g > b + 15) & (g > 65)
        red = (r > g + 57) & (r > b + 48) & (r > 110)
        return green.sum(), red.sum()
    tick, wrong1 = inspect(left)
    wrong2, cross = inspect(right)
    if wrong1 > 8 or wrong2 > 8:
        return None
    if 100 <= tick <= 420 and cross < 8:
        return "scheduled"
    if 85 <= cross <= 310 and tick < 8:
        return "planned_closed"
    return None


def _crop(image, x1, y1, x2, y2):
    return image.crop(tuple(round(v * 2) for v in (x1, y1, x2, y2)))


# La feuille numérique de janvier a des séparateurs verticaux droits.
# Le document de décembre est un scan incliné. Détecter la géométrie
# avant toute lecture, sans rapprocher des noms ou des dates approximatifs.
DIGITAL = ((251, 21, 10, -5), (804.5, 9, 2, -5),
           (1088.5, 9, 2, -5), (1364, 6, 3, -5))


def _digital(image):
    for x in (94.5, 119.5, 282, 334.5, 387):
        strip = np.asarray(_crop(image, x-1, 254, x+1.5, 1480))
        if (strip.max(axis=2) < 120).any(axis=1).mean() < .5:
            return False
    return True


def _records(image, digital=False):
    for lift in (False, True):
        labels, marks = [], []
        for top, runs, lifts, shift in (DIGITAL if digital else SECTORS):
            for i in range(lifts if lift else runs):
                y = top + 20.75 * i - (1.4 if top in (818, 804.5) and i >= 2 else 0)
                offset = shift if digital else shift + i * .09
                def cell(start, end):
                    return _crop(image, start-offset, y+1, end-offset, y+19.5)
                if lift:
                    name = _crop(image, 472.5-offset, y+1.5, 661-offset, y+19.5)
                    # Les horaires imprimés en bleu ne font pas partie du nom.
                    rgb = np.asarray(name).astype("int16")
                    dark = (rgb.max(axis=2) < 165) & (np.ptp(rgb, axis=2) < 28)
                    name = Image.fromarray(np.where(dark, 0, 255).astype("uint8"))
                    level = "lift"
                else:
                    name = _crop(image, 117-offset, y+1.5, 276-offset, y+18.75)
                    level = _color(cell(94, 112))
                x = 691 if lift else 304
                marks.append((level, _state(cell(x-14, x+14), cell(x+38, x+66))))
                labels.append(name)
        for text, (kind, state) in zip(_names(labels), marks):
            if text and kind:
                yield (kind, text), state


def parse_image(image, geo, now=None):
    today = (now or datetime.now(PARIS)).astimezone(PARIS).date()
    result = {"station": "auron", "forecastDate": None, "byId": {}}
    if image.size != (2400, 3100) or geo.get("name") != "auron":
        return result
    image = image.convert("RGB")
    digital = _digital(image)
    box = (274, 65, 755, 125) if digital else (274, 72, 755, 134)
    header = _ascii(_ocr(ImageOps.autocontrast(_crop(image, *box).convert("L"))))
    date_expr = (rf"\b{DAYS[today.weekday()]} 0?{today.day} "
                 rf"{MONTHS[today.month - 1]} {today.year}\b")
    if "PREVISIONS D OUVERTURE" not in header or not re.search(date_expr, header):
        return result
    index = defaultdict(list)
    for feature in geo["features"]:
        prop = feature["properties"]
        kind = "lift" if prop["kind"] == "lift" else prop["difficulty"]
        if prop["name"]:
            index[kind, _key(prop["name"])].append(str(feature["id"]))
    records = list(_records(image, digital))
    counts = Counter(k for k, _ in records)
    candidates = [(k, state) for k, state in records if state and counts[k] == 1 and k in index]
    # Vérifier le format de la feuille entière avant de réutiliser un seul symbole.
    if sum(k[0] != "lift" for k, _ in candidates) < 32 or sum(k[0] == "lift" for k, _ in candidates) < 10:
        return result
    result["forecastDate"] = today.isoformat()
    end = datetime.combine(today + timedelta(days=1), time.min, tzinfo=PARIS)
    until = int(end.timestamp() * 1000)
    for key, state in candidates:
        # Les tronçons d'une même piste et de même difficulté partagent une prévision.
        if key[0] == "lift" and len(index[key]) != 1:
            continue
        for fid in index[key]:
            result["byId"][fid] = {"state": state, "until": until}
    return result


def collect(geo, now=None):
    from playwright.sync_api import sync_playwright
    from time import monotonic
    with sync_playwright() as pw:
        browser = pw.webkit.launch()
        try:
            page = browser.new_page(viewport={"width": 1200, "height": 1550},
                                    device_scale_factor=2, is_mobile=True, has_touch=True,
                                    locale="fr-FR", timezone_id="Europe/Paris")
            page.goto(VIEWER, wait_until="domcontentloaded", timeout=35000)
            deadline = monotonic() + 65
            while monotonic() < deadline:
                for text in ("Refuser", "Je refuse"):
                    button = page.get_by_text(text, exact=True).first
                    if button.is_visible():
                        button.click(timeout=5000)
                page.wait_for_timeout(1600)
                screen = Image.open(BytesIO(page.screenshot(timeout=12000)))
                check = np.asarray(_crop(screen, 145, 300, 235, 443))
                if (check > 185).mean() > .65 and (check < 130).mean() > .04:
                    return parse_image(screen, geo, now)
            return {"station": "auron", "forecastDate": None, "byId": {}}
        finally:
            browser.close()
