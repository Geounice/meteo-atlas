"""Offline IFS tests, including the packing changes seen on 16–17 December 2026."""
import datetime as dt
import gzip
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import eccodes as ec
import numpy as np

import full_runs as fr
import native_models as nm

LONG = dt.datetime(2026, 12, 17, tzinfo=fr.UTC)
SHORT = LONG - dt.timedelta(hours=6)
GRID = {"b": [43, 7, 43.1, 7.1], "nx": 2, "ny": 2}


def make_publisher(run):
    steps = fr.plan("ifs", run.hour)
    pub = fr.Publisher("ifs", run, steps[-1])
    for zone in ("europe", "france"):
        fields = {}
        for k in ("z500", "pressure", "t850", "t2", "rain", "snowwe"):
            rows = []
            for i, h in enumerate(steps):
                row = {"h": h, "path": f"{int(run.timestamp())}/{zone}/{k}/{h:03d}.bin.gz"}
                if k in ("rain", "snowwe"):
                    if not i:
                        continue
                    row["hours"] = h - steps[i-1]
                rows.append(row)
            fields[k] = {"keys": [k], "leads": rows}
        pub.manifest["zones"][zone] = {"grid": GRID, "fields": fields}
    return pub


def accumulated_grib(param, h, start=0):
    """Make an actual GRIB2 message with a missing point and a true zero."""
    g = ec.codes_grib_new_from_samples("regular_ll_sfc_grib2")
    try:
        for key, value in {
            "centre": "ecmf", "stepType": "accum", "shortName": param,
            "dataDate": 20261217, "dataTime": 0, "startStep": start, "endStep": h,
            "bitmapPresent": 1, "missingValue": 9999,
        }.items():
            ec.codes_set(g, key, value)
        values = np.zeros(ec.codes_get(g, "numberOfPoints"))
        values[:4] = [0., 9999., .001, .002]
        ec.codes_set_values(g, values)
        return ec.codes_get_message(g)
    finally:
        ec.codes_release(g)


class PrecipitationTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.out = Path(tmp.name)
        self.enterContext(patch.object(fr, "OUT", self.out))

    def test_packing_change_preserves_positive_differences_and_missing_cells(self):
        # H+12 on 17 Dec. The old -0.05 mm test dropped the entire grid.
        before = np.array([.06103515625, .0, .0, 3., np.nan, 2.])
        after = np.array([0., .02, 0., np.nan, 1., 1.])
        values, quality = nm.ifs_interval(
            {(0, 9): before, (0, 12): after},
            {("rain", 0, 9): .030517578125, ("rain", 0, 12): .06103515625},
            "rain", 9, 12)
        np.testing.assert_equal(values, [0., .02, 0., np.nan, np.nan, np.nan])
        self.assertEqual(quality["missing"], 3)
        self.assertEqual(quality["outside_bound"], 1)
        self.assertEqual(quality["negative_corrected"], 1)
        self.assertAlmostEqual(quality["packing_bound_mm"], .091552734375)

    def test_direct_and_common_origin_only(self):
        direct = {(144, 150): np.array([.02, 1., np.nan]), (0, 150): np.array([8., 7., 4.])}
        v, _ = nm.ifs_interval(direct, {("rain", 144, 150): .1}, "rain", 144, 150)
        np.testing.assert_equal(v, [.02, 1., np.nan])
        for series in ({(0, 150): direct[0, 150]},
                       {(3, 144): direct[0, 150], (0, 150): direct[0, 150]}):
            with self.assertRaisesRegex(ValueError, "no matching"):
                nm.ifs_interval(series, {}, "rain", 144, 150)

    def test_reject_empty_grid_and_invalid_error(self):
        for value, error in [(np.nan, 0), (-.5, .01), (0., np.nan), (0., -.1)]:
            with self.subTest(value=value, error=error), self.assertRaises(ValueError):
                nm.ifs_interval({(0, 3): np.array([value])}, {("rain", 0, 3): error}, "rain", 0, 3)

    def test_grib_units_bitmap_and_null_codec(self):
        dec = nm.Decoder("ifs", LONG, [0, 3])
        dec.grids = {z: GRID for z in dec.zones}
        path = self.out / "fields.grib2"
        path.write_bytes(accumulated_grib("tp", 3) + accumulated_grib("sf", 3))
        with patch.object(dec, "setup", return_value={z: np.arange(4) for z in dec.zones}), path.open("rb") as f:
            dec.read(f)
        pub = fr.Publisher("ifs", LONG, 3)
        fr.fields_from_decoder(dec, pub)
        for z in dec.zones:
            for field in ("rain", "snowwe"):
                row = pub.manifest["zones"][z]["fields"][field]["leads"][0]
                self.assertEqual((row["h"], row["hours"], row["quality"]["missing"]), (3, 3, 1))
                raw = gzip.decompress((self.out / row["path"]).read_bytes())
                values = np.frombuffer(raw, dtype="<i4").reshape(2, 2).cumsum(axis=1, dtype=np.int32)
                np.testing.assert_equal(values, [[0, fr.NULL], [100, 200]])

    def test_published_runs_must_be_retried_even_if_t2_is_complete(self):
        for run, holes in [(LONG, [12, 72, 78, 123, 126]), (SHORT, [12, 15, 48, 51])]:
            for field in ("rain", "snowwe"):
                with self.subTest(run=run, field=field):
                    pub = make_publisher(run)
                    pub.manifest["snow_attempted"] = True
                    rows = pub.manifest["zones"]["france"]["fields"][field]["leads"]
                    rows[:] = [row for row in rows if row["h"] not in holes]
                    self.assertFalse(fr.ready(pub.manifest, run, fr.plan("ifs", run.hour)))
                    with self.assertRaisesRegex(ValueError, f"missing IFS {field} leads"):
                        pub.finish({})
                    self.assertFalse((self.out / "manifest.json").exists())

    def test_same_count_does_not_hide_duplicates_or_wrong_duration(self):
        for change in ({"hours": 3}, {"h": 144}, {"path": "stale/150.bin.gz"}):
            pub = make_publisher(LONG)
            rows = pub.manifest["zones"]["europe"]["fields"]["rain"]["leads"]
            next(r for r in rows if r["h"] == 150).update(change)
            with self.assertRaisesRegex(ValueError, "invalid or duplicate"):
                pub.finish({})

    def test_valid_long_short_and_older_run(self):
        for run, count in [(LONG, 84), (SHORT, 30)]:
            pub = make_publisher(run)
            pub.finish({})
            m = json.loads((self.out / "manifest.json").read_text())
            self.assertEqual(len(m["zones"]["europe"]["fields"]["rain"]["leads"]), count)
            self.assertTrue(fr.ready(m, run, fr.plan("ifs", run.hour)))
        self.assertTrue(fr.ready(make_publisher(LONG).manifest, SHORT, fr.plan("ifs", 18)))

    def test_incomplete_published_run_does_not_silently_pass_a_failed_probe(self):
        old = make_publisher(LONG).manifest
        old["zones"]["europe"]["fields"]["rain"]["leads"].pop(3)
        with patch.object(fr, "candidates", return_value=[LONG]), patch("ecmwf.opendata.Client") as client:
            client.return_value.retrieve.side_effect = OSError("file unavailable")
            with self.assertRaisesRegex(RuntimeError, "Unable to repair"):
                fr.ifs("long", old)
        self.assertFalse((self.out / "manifest.json").exists())

    def test_native_six_hour_fallback_uses_same_bounds(self):
        dec = nm.Decoder("ifs", LONG, [0, 6, 12])
        dec.acc_errors = {("rain", 0, 6): .030517578125, ("rain", 0, 12): .06103515625}
        for zone in dec.zones:
            dec.acc[zone, "rain"] = {(0, 6): np.array([.06103515625, .1]), (0, 12): np.array([0., 1.1])}
            hours = list(dec.ifs_intervals(zone, "rain"))
            self.assertEqual([(h, duration) for h, duration, *_ in hours], [(6, 6), (12, 6)])
            np.testing.assert_equal(hours[1][2], [0., 1.])

    def test_retry_requests_only_missing_endpoints(self):
        dec = nm.Decoder("ifs", LONG, [0, 90, 93])
        for zone in dec.zones:
            dec.acc[zone, "rain"] = {(0, 90): np.ones(4)}
            dec.acc[zone, "snowwe"] = {(0, 90): np.ones(4), (0, 93): np.ones(4)}
            dec.data[zone]["gust"] = {90: np.ones(4)}
        calls = []

        def retrieve(**req):
            calls.append((req["param"], req["step"]))
            Path(req["target"]).write_bytes(accumulated_grib("tp", 93) if req["param"] == "tp" else b"")

        with patch("ecmwf.opendata.Client") as client, patch.object(
                dec, "setup", return_value={z: np.arange(4) for z in dec.zones}):
            client.return_value.retrieve.side_effect = retrieve
            fr.recover_ifs_fields(dec, [90, 93], self.out / "retry.grib2")
        self.assertEqual(calls, [("tp", [93]), ("10fg3", [93])])
        for zone in dec.zones:
            self.assertIn((0, 93), dec.acc[zone, "rain"])


if __name__ == "__main__":
    unittest.main()
