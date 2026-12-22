"""Tests hors ligne : les données de démonstration sont fictives."""

from datetime import datetime, timedelta, timezone
import unittest

from isola_lumiplan import PARIS, collect


NOW = datetime(2026, 12, 23, 12, 4, tzinfo=PARIS)
HEADER = """<title>Bulletin d'Isola 2000</title>
<span class="intro_maj">Mis à jour le 23/12/2026 à 12:00</span>"""


def feature(fid=1, name="Saint-Sauveur", **kwargs):
    props = dict(id=fid, name=name, kind="run", type="downhill", difficulty="easy")
    return {"id": fid, "properties": {**props, **kwargs}}


def poi(name="SAINT SAUVEUR", kind="DOWNHILL_SKIING_BLUE", state="opened", hours="09:00-17:05"):
    spans = "<span> - </span>".join(f"<span>{t} </span>" for t in hours.split("-"))
    return f"""<div class="POI_info">
    <img class="img_type" src="image/type/{kind}.svg">
    <div><span class="nom">{name}</span><div class="heure">{spans}</div></div>
    <div><img class="img_status" alt="statut damage" src="image/damage/groomed.svg">
    <img class="img_status" alt="statut ouverture"
         src="image/etats/lp_runway_trail_{state}.svg"></div></div>"""


def get_status(body, features=None, header=HEADER, now=NOW):
    geo = {"name": "isola2000", "type": "FeatureCollection", "features": features or [feature()]}
    return collect(header + body, geo, now)["byId"]


class CollectorTests(unittest.TestCase):
    def test_scoped_run_and_lift(self):
        lift = feature(2, "Saint-Sauveur", kind="lift", type="platter")
        rows = poi() + poi("TK SAINT SAUVEUR", "SURFACE_LIFT", "closed")
        result = get_status(rows, [feature(), lift], now=NOW.astimezone(timezone.utc))
        self.assertEqual({k: v["state"] for k, v in result.items()}, {"1": "opened", "2": "closed"})
        self.assertEqual(result["1"]["until"], int(NOW.replace(minute=15).timestamp() * 1000))

    def test_accents(self):
        self.assertTrue(get_status(poi("MELEZES"), [feature(name="Mélèzes")]))

    def test_no_inferred_state(self):
        self.assertEqual(get_status(poi(state="scheduled"))["1"]["state"],"scheduled")
        for state in ["out_period", "unknown", "opening", ""]:
            with self.subTest(state=state):
                self.assertEqual(get_status(poi(state=state)), {})
        self.assertEqual(get_status(poi().replace("statut ouverture", "statut damage")), {})
        for state in ["on_hold", "delayed"]:
            self.assertEqual(get_status(poi(state=state))["1"]["state"], state)

    def test_time_boundaries(self):
        for hours in ["", "09:00", "12:02-17:00", "09:00-12:04", "18:00-09:00", "10:00-25:00"]:
            with self.subTest(hours=hours):
                self.assertEqual(get_status(poi(hours=hours)), {})
        result = get_status(poi(hours="12:00-12:05"))
        self.assertEqual(result["1"]["until"], int(NOW.replace(minute=5).timestamp() * 1000))

    def test_bad_timestamp_or_station(self):
        for bad in ["", HEADER + HEADER, HEADER.replace("Isola", "Autre"),
                    HEADER.replace("23/12", "22/12"), HEADER.replace("12:00", "12:05"),
                    HEADER.replace("12:00", "11:49"), HEADER.replace("12:00", "24:04"),
                    HEADER.replace("intro_maj", "text_italic")]:
            with self.subTest(header=bad):
                self.assertEqual(get_status(poi(), header=bad), {})
        self.assertEqual(get_status(poi(), now=NOW + timedelta(minutes=11)), {})

    def test_evening_forecast_is_not_an_observation(self):
        evening = HEADER + '<span class="intro_maj_nuit">Prévisions pour demain</span>'
        self.assertEqual(get_status(poi(), header=evening), {})

    def test_duplicates(self):
        self.assertEqual(get_status(poi() + poi(state="scheduled")), {})
        self.assertEqual(get_status(poi(), [feature(), feature(2, "SaintSauveur")]), {})
        self.assertEqual(get_status(poi(), [feature(), feature(1, "Autre")]), {})
        self.assertEqual(get_status(poi(), [{"id": 2, "properties": feature()["properties"]}]), {})

    def test_incompatible_name_level_or_type(self):
        for bad in [poi("SAINT SAUVEUR HAUT"), poi("SAINT SAUVEUR 1"), poi(kind="DOWNHILL_SKIING_GREEN"),
                    poi(kind="SNOWPARK_BLUE"), poi(kind="SURFACE_LIFT")]:
            with self.subTest(poi=bad):
                self.assertEqual(get_status(bad), {})
        self.assertEqual(get_status(poi(), [feature(type="nordic")]), {})

    def test_truncated_source(self):
        self.assertEqual(get_status(poi() + poi()[:-6]), {})


if __name__ == "__main__":
    unittest.main()
