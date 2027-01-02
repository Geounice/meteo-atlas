"""Contrôles hors ligne sur des bulletins synthétiques de l’Espace Lumière."""
from datetime import datetime, timedelta
import unittest
from unittest.mock import patch
import json

import espace_lumiere

from espace_lumiere import PARIS, parse_lafoux, parse_digisnow, parse_liftradar


NOW = datetime(2026, 12, 23, 12, 4, tzinfo=PARIS)
AT = NOW.replace(minute=0).isoformat()


def geo(station, name, level="easy"):
    feature = {"id": 4, "properties": {"name": name, "id": 4, "kind": "run",
                                       "type": "downhill", "difficulty": level}}
    return {"name": station, "type": "FeatureCollection", "features": [feature]}


HEADER = """<title>Bulletin de la station VAL D'ALLOS</title>
<span class="intro_maj">Mis à jour le 23/12/2026 à 12:00</span>"""


def row(name="BLEUETS", icon="DOWNHILL_SKIING_BLUE", status="scheduled", times=""):
    return f"""<div class="POI_info"><span class="nom">{name}</span>
    <img class="img_type" src="image/type/{icon}.svg">{times}
    <img class="img_status" alt="statut ouverture" src="image/etats/lp_runway_trail_{status}.svg"></div>"""


def zones(status="open", hours="09:10-16:30"):
    return [{"name": "LAC", "lastUpdated": AT, "slopes": [
        {"name": "BERGERS", "type": "alpine", "difficulty": "B", "openingStatus": status,
         "openingHours": hours}]}, {"name": "PEGUIEOU", "lastUpdated": AT}]


def bulletin():
    summary = {"id": "pra-loup", "country": "fr", "website": "https://www.praloup.com",
               "lifts_updated_at": AT, "fetched_at": NOW.isoformat(), "status": "open",
               "snow": {"valley_cm": 0, "mountain_cm": 92},
               "lifts": {"open": 0, "total": 1}, "slopes": {"open": 1, "total": 1}}
    details = {"id": "pra-loup", "country": "fr", "source": "https://www.praloup.com/",
               "updated_at": AT, "fetched_at": NOW.isoformat(),
               "slopes": [{"name": "BERGERS", "colour": "blue", "status": "open"}]}
    return summary, details


class Allos(unittest.TestCase):
    def setUp(self):
        self.geo = geo("lafoux", "Bleuets")

    def test_schedule_is_not_an_observation(self):
        html = HEADER + row()
        result = parse_lafoux(html, self.geo, NOW)
        self.assertEqual(result["byId"]["4"]["state"], "scheduled")
        self.assertNotIn("link", result)
        self.assertFalse(parse_lafoux(html + row(), self.geo, NOW)["byId"])
        self.assertFalse(parse_lafoux(html, self.geo, NOW + timedelta(minutes=11))["byId"])
        self.assertFalse(parse_lafoux(html + '<span class="intro_maj_nuit"></span>', self.geo, NOW)["byId"])

    def test_link_must_be_named_and_in_hours(self):
        name = "ESPACE LUMIERE LA FOUX - PRA LOUP"
        html = HEADER + row(name, "LINK", "opened", '<div class="heure">09:35 - 12:05</div>')
        self.assertEqual(parse_lafoux(html, self.geo, NOW)["link"]["state"], "opened")
        self.assertNotIn("link", parse_lafoux(html, self.geo, NOW + timedelta(minutes=1)))
        self.assertNotIn("link", parse_lafoux(html.replace(name, "Autre"), self.geo, NOW))

    def test_totals_do_not_include_forecasts(self):
        total = '<img src="image/type/DOWNHILL_SKIING.svg"><div><span class="strong">1</span>/1</div>'
        self.assertNotIn("neige", parse_lafoux(HEADER + total + row(), self.geo, NOW))
        live = parse_lafoux(HEADER + total + row(status="opened"), self.geo, NOW)
        self.assertEqual(live["neige"]["pistesOuvertes"], 1)


class PraLoup(unittest.TestCase):
    def setUp(self):
        self.geo = geo("praloup", "Bergers")

    def test_sectors_and_time_limits(self):
        for state, target in [("open", "opened"), ("closed", "closed"), ("should-open", "scheduled"),
                              ("temporary-stop", "on_hold")]:
            result = parse_digisnow(zones(state), self.geo, NOW)
            self.assertEqual(result["byId"]["4"]["state"], target)
        for data in [zones("reserved"), zones("out-of-period"), zones(hours="09:10-12:04"), zones()[:1]]:
            self.assertFalse(parse_digisnow(data, self.geo, NOW)["byId"])
        data = zones()
        data[0]["name"] = "LA FOUX D'ALLOS"
        self.assertFalse(parse_digisnow(data, self.geo, NOW)["byId"])
        self.assertFalse(parse_digisnow(zones(), self.geo, NOW+timedelta(minutes=11))["byId"])

    def test_liaison_is_independent(self):
        data = zones("closed")
        data[0]["links"] = [{"name": "ESPACE LUMIERE - LIAISON", "type": "connection",
                              "openingStatus": "should-open", "openingHours": "09:30-16:10"}]
        report = parse_digisnow(data, self.geo, NOW)
        self.assertEqual(report["link"]["state"], "scheduled")
        self.assertEqual(report["byId"]["4"]["state"], "closed")

    def test_fallback_timestamp_and_zero_values(self):
        summary, details = bulletin()
        sample = parse_liftradar(summary, details, self.geo, NOW)
        self.assertEqual(sample["byId"]["4"]["state"], "opened")
        self.assertEqual(sample["neige"]["remonteesOuvertes"], 0)
        self.assertEqual(sample["neige"]["basCm"], 0)
        self.assertEqual(sample["neige"]["releveLe"], AT)
        for at in [NOW.replace(hour=14), NOW+timedelta(days=1)]:
            old = parse_liftradar(summary, details, self.geo, at)
            self.assertFalse(old["byId"])
            self.assertNotIn("link", old)
        self.assertNotIn("neige", parse_liftradar(summary, details, self.geo, NOW+timedelta(days=2)))

    def test_empty_widget_and_failed_details(self):
        # Un widget horodaté mais sans correspondance ne doit pas bloquer
        # un secours valide. Le bilan ne dépend pas du fichier de détails.
        summary, details = bulletin()
        empty = zones()
        empty[0]["slopes"] = []
        with patch("praloup.read", return_value=empty), patch.object(
                espace_lumiere, "_fetch", side_effect=[json.dumps(summary), json.dumps(details)]):
            result = espace_lumiere.collect(self.geo, NOW)
            self.assertEqual(result["byId"]["4"]["state"], "opened")
            self.assertEqual(result["source"], "LiftRadar")
        with patch("praloup.read", return_value=[]), patch.object(
                espace_lumiere, "_fetch", side_effect=[json.dumps(summary), OSError("HTTP 503")]):
            result = espace_lumiere.collect(self.geo, NOW)
            self.assertFalse(result["byId"])
            self.assertEqual(result["neige"]["pistesOuvertes"], 1)

    def test_mismatch_and_duplicates(self):
        summary, details = bulletin()
        for bad in [dict(details, updated_at=NOW.isoformat()), dict(details, id="autre"),
                    dict(details, slopes=details["slopes"]*2)]:
            self.assertFalse(parse_liftradar(summary, bad, self.geo, NOW)["byId"])
        self.assertFalse(parse_liftradar(summary, details, geo("praloup", "Bergers", "novice"), NOW)["byId"])
        self.assertFalse(parse_liftradar(summary, details, geo("lafoux", "Bergers"), NOW)["byId"])


if __name__ == "__main__":
    unittest.main()
