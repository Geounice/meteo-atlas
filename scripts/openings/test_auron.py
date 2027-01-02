"""Gabarit du 2 janvier. Aucune image ni donnée nominative de la station."""
from datetime import datetime
import unittest
from unittest.mock import patch

try:
    from PIL import Image, ImageDraw
    import auron
except ImportError:
    auron = None


@unittest.skipIf(auron is None, "Pillow et NumPy requis pour les feuilles d'Auron")
class Auron(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2027, 1, 2, 12, 17, tzinfo=auron.PARIS)
        self.image = Image.new("RGB", (2400, 3100), "white")
        self.draw = ImageDraw.Draw(self.image)
        for x in (189,239,564,669,774):
            self.draw.line([(x,508),(x,2960)], fill='black', width=2)

    def test_digital_marks_and_blanks(self):
        # Deux cases du premier secteur à leurs positions observées.
        self.draw.rectangle((198,505,232,538), fill='blue')
        self.draw.rectangle((198,546,232,578), fill='blue')
        self.draw.rectangle((610,510,619,529), fill='green')
        self.draw.rectangle((716,553,725,572), fill='red')
        self.assertTrue(auron._digital(self.image))
        def labels(crops):
            return [str(i) for i in range(len(crops))]
        with patch.object(auron, '_names', side_effect=labels):
            rows = dict(auron._records(self.image, True))
            self.assertEqual(rows['easy','0'], 'scheduled')
            self.assertEqual(rows['easy','1'], 'planned_closed')
            self.assertIsNone(rows['lift','0'])
            self.draw.rectangle((716,510,725,529), fill='red')
            self.assertIsNone(dict(auron._records(self.image, True))['easy','0'])
        self.draw.rectangle((558,0,572,3100), fill='white')
        self.assertFalse(auron._digital(self.image))

    def test_date_title_and_thresholds(self):
        geo = {'name':'auron', 'features':[]}
        records = []
        for i in range(42):
            kind = 'lift' if i < 10 else 'run'
            geo['features'].append({'id':i,'properties':{'name':str(i), 'kind':kind, 'difficulty':'easy'}})
            records.append((('lift' if i < 10 else 'easy', str(i)), 'scheduled'))
        def parse(header, rows):
            def ocr(image):
                # L'ancienne fenêtre verticale rognait le haut de l'en-tête.
                self.assertEqual(image.size, (962, 120))
                return header
            with patch.object(auron, '_ocr', side_effect=ocr), patch.object(auron, '_records', return_value=rows):
                return auron.parse_image(self.image,geo,self.now)['byId']
        header = "Prévisions d'ouverture Samedi 2 janvier 2027"
        self.assertEqual(len(parse(header, records)), 42)
        self.assertFalse(parse(header.replace('2 janvier','1 janvier'), records))
        self.assertFalse(parse(header, records[:-1]))
        self.assertFalse(parse(header, records[1:]))
