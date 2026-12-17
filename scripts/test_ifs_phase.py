"""Offline regression tests for the two-stage IFS phase publication."""
import datetime as dt
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import eccodes as ec
import numpy as np

import full_runs as fr
import ifs_phase as phase

RUN = dt.datetime(2026, 12, 17, 6, tzinfo=dt.timezone.utc)
STAMP = int(RUN.timestamp())
STEPS = fr.plan("ifs", RUN.hour)


def precipitation_manifest():
    pub = fr.Publisher("ifs", RUN, STEPS[-1])
    for zone in phase.ZONES:
        rows = [{"h": h, "hours": 3, "path": f"{STAMP}/{zone}/rain/{h:03d}.bin.gz"} for h in STEPS[1:]]
        pub.manifest["zones"][zone] = {
            "grid": {"nx": 2, "ny": 2, "b": [43, 7, 43.1, 7.1]},
            "fields": {"rain": {"keys": ["rain"], "leads": rows}}}
    return pub.manifest


def phase_grib(h, hour=6, valid=True):
    """Real GRIB2 crop with a bitmap, unknown code and genuine dry point."""
    g = ec.codes_grib_new_from_samples("regular_ll_sfc_grib2")
    try:
        for key, value in {
            "centre": "ecmf", "shortName": "ptype", "dataDate": 20261217, "dataTime": hour * 100,
            "endStep": h, "Ni": 1131, "Nj": 441, "latitudeOfFirstGridPointInDegrees": 72.,
            "longitudeOfFirstGridPointInDegrees": 295., "latitudeOfLastGridPointInDegrees": 28.,
            "longitudeOfLastGridPointInDegrees": 48., "iDirectionIncrementInDegrees": .1,
            "jDirectionIncrementInDegrees": .1, "bitmapPresent": 1, "missingValue": 9999
        }.items():
            ec.codes_set(g, key, value)
        values = np.full(1131 * 441, 1. if valid else 9999.)
        values[:8] = [0, 1, 5, 6, 7, 9999, 255, 12]
        ec.codes_set_values(g, values)
        return ec.codes_get_message(g)
    finally:
        ec.codes_release(g)


class PhaseTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = precipitation_manifest()
        self.file = Path(tmp.name) / "manifest.json"
        self.enterContext(patch.object(fr, "OUT", self.file.parent))
        self.enterContext(patch.object(fr, "previous", return_value=self.base))

    @staticmethod
    def fields(dec, base, batch):
        return [(h, {z: np.array([0., 1., 5., np.nan]) for z in phase.ZONES}) for h in batch]

    def test_partial_precipitation_only_valid_for_preview(self):
        self.base["zones"]["europe"]["fields"]["rain"]["leads"].pop(3)  # H+12
        self.base["zones"]["france"]["fields"]["rain"]["leads"][4]["hours"] = 6
        available = phase.available_steps(self.base, {h: 3 for h in STEPS[1:]})
        self.assertEqual(set(STEPS[1:]) - available, {12, 15})
        with patch.object(phase, "fetch_batch", side_effect=self.fields):
            phase.publish("short", "near")
            snapshot = self.file.read_text()
            preview = json.loads(snapshot)
            self.assertFalse(preview["complete"])
            for zone in preview["zones"].values():
                actual = [x["h"] for x in zone["fields"]["ptype"]["leads"]]
                self.assertEqual(len(actual), 12)
                self.assertFalse({12, 15}.intersection(actual))
            with self.assertRaises(ValueError):
                phase.publish("short", "all")
            self.assertEqual(snapshot, self.file.read_text())

    def test_partial_base_does_not_remove_cached_phase(self):
        with patch.object(phase, "fetch_batch", side_effect=self.fields) as fetch:
            phase.publish("short", "all")
            full = json.loads(self.file.read_text())
            self.base["zones"]["france"]["fields"]["rain"]["leads"].pop(3)
            fetch.reset_mock()
            phase.publish("short", "near")
            fetch.assert_not_called()
        preview = json.loads(self.file.read_text())
        self.assertEqual(full["zones"], preview["zones"])
        self.assertFalse(preview["complete"])

    def test_repair_exact_leads_and_missing_files_across_both_zones(self):
        with patch.object(phase, "fetch_batch", side_effect=self.fields) as fetch:
            phase.publish("short", "all")
            cached = json.loads(self.file.read_text())
            rows = cached["zones"]["europe"]["fields"]["ptype"]["leads"]
            rows[3] = rows[2]  # Same length, missing H+12 only in Europe
            self.file.write_text(json.dumps(cached))
            (fr.OUT / f"{STAMP}/france/ptype/072.bin.gz").unlink()
            (fr.OUT / f"{STAMP}/france/ptype/078.bin.gz").write_bytes(b"corrupt")
            fetch.reset_mock()
            phase.publish("short", "all")
            self.assertEqual(sorted(fetch.call_args.args[2]), [12, 72, 78])
            restored = json.loads(self.file.read_text())
            self.assertTrue(restored["complete"])
            for zone in restored["zones"].values():
                self.assertEqual([x["h"] for x in zone["fields"]["ptype"]["leads"]], STEPS[1:])

    def test_failed_completion_preserves_previous_preview(self):
        with patch.object(phase, "fetch_batch", side_effect=self.fields):
            phase.publish("short", "near")
        snapshot = self.file.read_text()
        with patch.object(phase, "fetch_batch", return_value=[]):
            with self.assertRaisesRegex(ValueError, "Incomplete IFS precipitation type"):
                phase.publish("short", "all")
        self.assertEqual(snapshot, self.file.read_text())
        self.base["zones"]["europe"]["grid"]["nx"] += 1
        with self.assertRaisesRegex(ValueError, "grid"):
            phase.publish("short", "near")
        self.base["run"] += 12 * 3600
        with self.assertRaisesRegex(ValueError, "run changed"):
            phase.publish("short", "near")

    def test_retry_only_unusable_messages_and_preserve_missing_codes(self):
        self.base["zones"]["europe"]["grid"] = {"nx": 1131, "ny": 441, "b": [28, -65, 72, 48]}
        self.base["zones"]["france"]["grid"] = {"nx": 201, "ny": 131, "b": [40, -7, 53, 13]}
        dec = phase.nm.Decoder("ifs", RUN, STEPS)
        calls = []

        def retrieve(**request):
            calls.append(request["step"])
            data = (phase_grib(3) + phase_grib(6, valid=False) + phase_grib(9, hour=0)
                    if len(calls) == 1 else phase_grib(6) + phase_grib(9))
            Path(request["target"]).write_bytes(data)

        with patch.object(phase, "Client") as client:
            client.return_value.retrieve.side_effect = retrieve
            result = dict(phase.fetch_batch(dec, self.base, [3, 6, 9]))
        self.assertEqual(calls, [[3, 6, 9], [6, 9]])
        self.assertEqual(set(result), {3, 6, 9})
        np.testing.assert_equal(result[3]["europe"][:8], [0, 1, 5, 6, 7, np.nan, np.nan, 12])
        self.assertTrue(np.all(result[6]["france"] == 1))


if __name__ == "__main__":
    unittest.main()
