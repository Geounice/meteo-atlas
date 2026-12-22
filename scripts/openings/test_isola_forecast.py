"""Tests hors ligne du bulletin prévisionnel, sans copie de la feuille de station."""
from datetime import datetime
import unittest
from unittest.mock import patch

try:
    from PIL import Image
except ImportError:
    Image = None
else:
    import isola_forecast as forecast


@unittest.skipIf(Image is None, "Pillow requis pour les feuilles prévisionnelles")
class ForecastTests(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 12, 23, 8, 30, tzinfo=forecast.PARIS)
        self.image = Image.new("RGB", (1654, 2338), "white")

    def test_header(self):
        text = ["previsionsdouverturedudomaineskiabledisola2000", "mercredi23decembre2026",
                "ouvertes", "ouvertes"]
        with patch.object(forecast, "ocr", side_effect=text):
            self.assertTrue(forecast._header(self.image, self.now.date()))
        for i, bad in enumerate(["autrestation", "mardi22decembre2026", "damees", "fermees"]):
            wrong = text.copy()
            wrong[i] = bad
            with patch.object(forecast, "ocr", side_effect=wrong):
                self.assertFalse(forecast._header(self.image, self.now.date()))

    def test_marks(self):
        # La case voisine « Damées » n'a aucune incidence sur l'ouverture.
        for center in (601, 480):
            for row in range(13):
                for x in {round(8*row/12), 8-round(8*row/12)}:
                    for col in (x, x+1):
                        self.image.putpixel((center-5+col, 447+row), (0, 0, 0))
            self.assertEqual(forecast._checked(self.image, 480, 432), center == 480)
        self.image.putpixel((457, 451), (0, 0, 0))
        self.assertFalse(forecast._checked(self.image, 480, 432))

    def test_only_unique_checked_rows(self):
        features, rows = [], []
        for i in range(50):
            kind, level = ("run", "easy") if i < 32 else ("lift", "platter")
            props = {"kind": kind, "difficulty": level, "type": level, "name": str(i)}
            features.append({"id": i, "properties": props})
            rows.append(((kind, level, str(i)), i < 4))
        rows.append(rows[1])  # libellé ambigu
        features[2]["properties"]["difficulty"] = "advanced"
        geo = {"name": "isola2000", "features": features}
        with patch.object(forecast, "_rows", return_value=rows), patch.object(forecast, "_header", return_value=True):
            result = forecast.parse_image(self.image, geo, self.now)
            self.assertEqual(result["forecastDate"], "2026-12-23")
            end = self.now.replace(hour=17, minute=0)
            self.assertEqual(result["byId"], {fid: {"state": "scheduled", "until": int(end.timestamp()*1000)}
                                              for fid in ["0", "3"]})
            self.assertFalse(forecast.parse_image(self.image, geo, end)["byId"])
