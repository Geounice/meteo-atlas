"""Small fixed-date imports. No network, publication or workspace output."""
import datetime as dt
from contextlib import chdir
import gzip
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import eccodes as ec
import numpy as np
import requests

import arome
import full_runs as fr
import gfs
import native_models as nm

RUN = dt.datetime(2027, 1, 2, 6, tzinfo=dt.timezone.utc)
STAMP = int(RUN.timestamp())
DATE = "2027-01-02T06:00:00Z"
GRID = {"b": [43, 7, 43.01, 7.01], "nx": 2, "ny": 2}


class Clock(dt.datetime):
    @classmethod
    def now(cls, tz=None):
        return RUN + dt.timedelta(hours=5)


def resource(block="00H06H", pack="SP1", stamp=DATE, model="arome__0025"):
    title = f"{model}__{pack}__{block}__{stamp}.grib2"
    return {"title": title, "url": "https://example.test/" + title}


def response(status=200, resources=None, body=None):
    r = requests.Response()
    r.status_code = status
    r._content = body if body is not None else json.dumps({"resources": resources}).encode()
    r._content_consumed = True
    return r


def grib(spacing=.01, run=RUN, h=0, param="2t"):
    """2x2 south-first, 0-360 longitudes, missing NW, 0 K in the NE."""
    msg = ec.codes_grib_new_from_samples("regular_ll_sfc_grib2")
    try:
        for key, value in {
            "centre": "ecmf", "shortName": param, "dataDate": int(run.strftime("%Y%m%d")),
            "dataTime": run.hour * 100, "endStep": h, "Ni": 2, "Nj": 2,
            "latitudeOfFirstGridPointInDegrees": 43., "latitudeOfLastGridPointInDegrees": 43. + spacing,
            "longitudeOfFirstGridPointInDegrees": 7., "longitudeOfLastGridPointInDegrees": 7. + spacing,
            "iDirectionIncrementInDegrees": spacing, "jDirectionIncrementInDegrees": spacing,
            "jScansPositively": 1, "bitmapPresent": 1, "missingValue": 9999,
        }.items():
            ec.codes_set(msg, key, value)
        ec.codes_set_values(msg, [273.15, 274.15, 9999., 0.])
        return ec.codes_get_message(msg)
    finally:
        ec.codes_release(msg)


class Imports(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.out = Path(tmp.name)
        self.enterContext(patch.object(fr, "OUT", self.out))
        self.enterContext(patch.object(dt, "datetime", Clock))
        self.enterContext(patch.object(requests.Session, "send", side_effect=AssertionError("network disabled")))

    def test_merge_second_catalogue_dedup_filter_cycle_and_resolution(self):
        good = resource()
        second = resource("07H12H")
        wrong = dict(good, url=resource(stamp="2027-01-02T03:00:00Z")["url"])
        a = response(resources=[good, resource("12H07H"), resource("13H18H", model="arome__001")])
        b = response(resources=[second, resource(pack="IP1"), good, wrong, resource(stamp="2027-01-99T06:00:00Z")])
        with patch.object(nm.S, "get", side_effect=[a, b]) as get:
            result = nm.resources("arome")
        self.assertEqual(get.call_count, 2)
        self.assertEqual(result, {DATE: {("SP1", 0, 6): good["url"], ("SP1", 7, 12): second["url"],
                                         ("IP1", 0, 6): resource(pack="IP1")["url"]}})

    def test_http_and_changed_format_diagnostics(self):
        for status in (404, 503):
            with self.subTest(status=status), patch.object(nm.S, "get", side_effect=[
                    response(status), response(resources=[resource()])]):
                self.assertIn(DATE, nm.resources("arome"))
        with patch.object(nm.S, "get", return_value=response(429)) as get:
            with self.assertRaisesRegex(RuntimeError, "429"):
                nm.resources("arome")
            self.assertEqual(get.call_count, 1)
        with patch.object(nm.S, "get", return_value=response(resources=[{"title": "different", "url": "https://example.test"}])):
            with self.assertRaisesRegex(RuntimeError, "format"):
                nm.resources("arome")

    def test_interrupted_or_corrupt_package(self):
        good = grib()
        for body in (good[:-2], b"GRIBnot a valid file7777", good + b"bad" + good):
            with self.subTest(size=len(body)), patch.object(nm.S, "get", return_value=response(body=body)):
                with self.assertRaisesRegex(ValueError, "GRIB"):
                    with nm.package_file("https://example.test"):
                        self.fail("corrupt GRIB reached the decoder")
        interrupted = response(body=good)
        interrupted.iter_content = lambda size: iter((good,))  # valid prefix only
        interrupted.headers["Content-Length"] = str(2 * len(good))
        with patch.object(nm.S, "get", return_value=interrupted):
            with self.assertRaisesRegex(ValueError, "length"):
                with nm.package_file("https://example.test"):
                    self.fail("truncated HTTP response reached the decoder")

    def test_hd_partial_cycle_and_absent_arpege_ip1(self):
        for model, files, missing in [
            ("hd", {("SP1", h, h): "x" for h in range(19)}, "SP1.*21.*24"),
            ("arpege", {("SP1", 0, 24): "x", ("SP2", 0, 24): "y"}, "IP1"),
        ]:
            with self.subTest(model=model), patch.object(nm, "resources", return_value={DATE: files}):
                with self.assertRaisesRegex(RuntimeError, missing):
                    nm.french(model)
        with patch.object(nm, "resources", return_value={"2026-12-30T06:00:00Z": {("SP1", 0, 24): "x"}}):
            with self.assertRaisesRegex(RuntimeError, "age"):
                nm.french("arome")

    def test_optional_package_failure_does_not_replace_core_or_stop_retry(self):
        first = b"".join(grib(h=h) for h in range(7))
        files = {("SP1", 0, 6): "sp1", ("SP2", 0, 6): "sp2"}
        def serve(url, **kwargs):
            return response(body=first) if url == "sp1" else response(status=503)
        with patch.dict(nm.ZONES, nice=GRID["b"]), patch.object(nm, "resources", return_value={DATE: files}), \
                patch.object(nm.S, "get", side_effect=serve):
            fr.french("hd", "auto", {})
            old = json.loads((self.out / "manifest.json").read_text())
            self.assertEqual(len(old["zones"]["nice"]["fields"]["t2"]["leads"]), 7)
            self.assertNotIn("SP2", old["package_signature"])

    def test_reject_shorter_absolute_horizon_and_holes(self):
        pub = fr.Publisher("arome", RUN, 51)
        for h in range(7):
            pub.add("nice", "t2", GRID, h, {"t2": np.ones(4)})
        old = {"run": STAMP - 15*3600, "zones": {"nice": {"fields": {
            "t2": {"leads": [{"h": h} for h in range(52)]}}}}}
        with self.assertRaisesRegex(ValueError, "horizon"):
            pub.finish(old)
        self.assertFalse((self.out / "manifest.json").exists())
        old["run"] -= 36*3600
        pub.finish(old)
        self.assertEqual(json.loads((self.out / "manifest.json").read_text())["run"], STAMP)
        pub.manifest["zones"]["nice"]["fields"]["t2"]["leads"].pop(3)
        with self.assertRaisesRegex(ValueError, "core"):
            pub.finish({})
        self.assertEqual(len(json.loads((self.out / "manifest.json").read_text())["zones"]["nice"]["fields"]["t2"]["leads"]), 7)

    def test_manifest_http_failure_is_not_an_empty_history(self):
        for status in [429, 503]:
            with self.subTest(status=status), patch.object(fr.requests, "get", return_value=response(status)):
                with self.assertRaises(requests.HTTPError):
                    fr.previous("hd", "auto")
        with patch.object(fr.requests, "get", return_value=response(404)):
            self.assertEqual(fr.previous("hd", "auto"), {})

    def test_real_grib_temperature_mask_orientation_and_row_deltas(self):
        source = self.out / "test.grib2"
        source.write_bytes(grib())
        dec = nm.Decoder("hd", RUN, [0])
        with patch.dict(nm.ZONES, nice=GRID["b"]), source.open("rb") as f:
            dec.read(f)
        pub = fr.Publisher("hd", RUN, 51)
        fr.fields_from_decoder(dec, pub)
        self.assertEqual(dec.grids["nice"], GRID)
        data = gzip.decompress(next(self.out.rglob("*.gz")).read_bytes())
        q = np.frombuffer(data, dtype="<i4").reshape(2, 2).cumsum(axis=1, dtype=np.int32)
        np.testing.assert_equal(q, [[fr.NULL, -27315], [0, 100]])

    def test_legacy_hd_mixed_dates_and_steps_rejected(self):
        for payload in [grib(h=3), grib(run=RUN - dt.timedelta(hours=3))]:
            with patch.object(nm.S, "get", return_value=response(body=payload)):
                with self.assertRaises(ValueError):
                    arome.download("https://example.test", RUN, 0)

    def test_gfs_bitmap_lead_unit_and_longitude(self):
        values = gfs.decode(grib(.25))
        grid, t2 = gfs.crop(values["t2"], [43, 7, 43.25, 7.25])
        self.assertEqual(t2, [None, -273.15, 0., 1.])
        self.assertEqual(grid["nx"], 2)
        for data in [grib(.25, h=3), grib(.25, run=RUN - dt.timedelta(hours=6))]:
            with self.assertRaises(ValueError):
                gfs.decode(data, RUN, 0)
        lat, lon, data = values["t2"]
        _, west = gfs.crop((lat, lon - 14, data), [43, -7, 43.25, -6.75])
        self.assertEqual(west, t2)
        with self.assertRaises(ValueError):
            gfs.crop((lat, lon, data), [43, 7, 43.5, 7.25])

    def test_ifs_gust_valid_time_and_actual_maximum_window(self):
        for hour, start, end in [(18, 89, 90), (12, 96, 99), (12, 141, 144), (12, 144, 150), (12, 354, 360)]:
            run = dt.datetime(2027, 1, 1, hour, tzinfo=dt.timezone.utc)
            g = ec.codes_grib_new_from_samples("regular_ll_sfc_grib2")
            try:
                for key, value in {
                    "centre": "ecmf", "dataDate": 20270101, "dataTime": hour * 100, "stepType": "max",
                    "shortName": "10fg3" if end - start == 3 else "10fg", "startStep": start, "endStep": end,
                }.items():
                    ec.codes_set(g, key, value)
                ec.codes_set_values(g, np.full(ec.codes_get(g, "numberOfPoints"), 10.))
                source = self.out / "gust.grib2"
                source.write_bytes(ec.codes_get_message(g))
            finally:
                ec.codes_release(g)
            dec = nm.Decoder("ifs", run, [end])
            dec.grids = {z: GRID for z in dec.zones}
            with patch.object(dec, "setup", return_value={z: np.arange(4) for z in dec.zones}), source.open("rb") as f:
                dec.read(f)
            pub = fr.Publisher("ifs", run, end)
            fr.fields_from_decoder(dec, pub)
            for zone in dec.zones:
                row, = pub.manifest["zones"][zone]["fields"]["gust"]["leads"]
                self.assertEqual((row["h"], row["gust_hours"]), (end, end - start))
                self.assertNotIn("hours", row)  # a maximum must never be split as an amount
                np.testing.assert_equal(dec.data[zone]["gust"][end], np.full(4, 36.))

    def test_legacy_publication_index_has_only_valid_utc_times(self):
        files = {("SP1", h, h): str(h) for h in range(0, 25, 3)}
        with chdir(self.out), patch.dict(nm.ZONES, nice=GRID["b"]), \
                patch.object(nm, "resources", return_value={DATE: files}), \
                patch.object(nm.S, "get", side_effect=lambda url, **kw: response(body=grib(h=int(url)))):
            for producer, filename in [(lambda: nm.french("hd"), "hd-nice-t2.json"), (arome.main, "hd-nice.json")]:
                producer()
                meta = json.loads(Path("output/publication.json").read_text())
                data = json.loads((Path("output") / filename).read_text())
                valid = [STAMP + 3600*h for h in range(0, 25, 3)]
                self.assertEqual(meta, {"model": "hd", "run": STAMP, "zones": {"nice": {"t2": valid}}})
                self.assertEqual(data["times"], valid)
                self.assertIsNone(data["fields"]["t2"][0][0])

    def test_no_overlapping_precipitation_or_cross_origin_subtraction(self):
        dec = nm.Decoder("arome", RUN, [0, 3, 6, 9])
        dec.grids["nice"] = GRID
        dec.acc["nice", "rain"] = {
            (0, 3): np.ones(4), (1, 6): np.full(4, 2.), (6, 9): np.full(4, 3.)}
        pub = fr.Publisher("arome", RUN, 51)
        fr.fields_from_decoder(dec, pub)
        rows = pub.manifest["zones"]["nice"]["fields"]["rain"]["leads"]
        self.assertEqual([(r["h"], r["hours"]) for r in rows], [(3, 3), (9, 3)])

    def test_arpege_upper_air_cadence_and_surface_hole(self):
        steps = fr.plan("arpege", 6)
        self.assertEqual(len(fr.core_steps("arpege", "t850", steps)), 67)
        fields = {}
        for k in ("z500", "pressure", "t850", "t2"):
            fields[k] = {"leads": [{"h": h} for h in sorted(fr.core_steps("arpege", k, steps))]}
        m = {"model": "arpege", "zones": {z: {"fields": fields} for z in ("france", "europe")}}
        fr.validate_core(m, steps)
        fields["pressure"]["leads"].pop(49)
        with self.assertRaisesRegex(ValueError, "49"):
            fr.validate_core(m, steps)

    def test_arome_partial_run_does_not_download_or_replace_recent_full_run(self):
        old = {"run": STAMP - 15*3600, "zones": {"nice": {"fields": {
            "t2": {"leads": [{"h": h} for h in range(52)]}}}}}
        current = {("SP1", 0, 6): "sp1", ("IP1", 0, 24): "ip1"}
        previous = {("SP1", 7, 51): "previous-tail"}
        with patch.object(nm, "resources", return_value={DATE: current, "2027-01-02T03:00:00Z": previous}), \
                patch.object(nm.S, "get") as fetch:
            fr.french("arome", "auto", old)
            fetch.assert_not_called()
        self.assertFalse((self.out / "manifest.json").exists())

    def test_ignore_unverified_units_and_time_average(self):
        for short, unit, step in [("tp", "kg m**-2 s**-1", "accum"), ("2t", "degC", "instant"),
                                  ("10u", "m s**-2", "instant"), ("tcc", "%", "avg")]:
            info = {"shortName": short, "units": unit, "stepType": step, "level": 2 if short == "2t" else 10,
                    "typeOfLevel": "atmosphere" if short == "tcc" else "heightAboveGround"}
            with self.subTest(param=short), patch.object(nm, "codes_get", side_effect=lambda g, k: info[k]):
                self.assertIsNone(nm.identify(None))
            with self.subTest(param=short), patch.object(gfs, "codes_get", side_effect=lambda g, k: info[k]):
                self.assertIsNone(gfs.key(None))

    def test_reject_empty_or_overflowed_field_before_publishing(self):
        for value in (np.nan, 99_999_999.):
            with self.subTest(value=value), self.assertRaises(ValueError):
                fr.Publisher("hd", RUN, 51).add("nice", "t2", GRID, 1, {"t2": np.full(4, value)})


if __name__ == "__main__":
    unittest.main()
