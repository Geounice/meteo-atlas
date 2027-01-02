"""Ne lance aucun workflow et ne fait aucun envoi Git."""
import os
import unittest
from unittest.mock import patch

import publication_guard as guard


class GuardTest(unittest.TestCase):
    def test_feature_branch_and_fork_are_rejected_before_io(self):
        for repo, ref in [(guard.REPO, "refs/heads/repair/test"), ("fork/meteo-atlas","refs/heads/main")]:
            with patch.dict(os.environ, GITHUB_REPOSITORY=repo, GITHUB_REF=ref), \
                    patch.object(guard.subprocess, "check_output") as run:
                with self.assertRaises(ValueError):
                    guard.snapshot("native-hd")
                run.assert_not_called()

    def test_run_and_coverage(self):
        now = 1798887600
        def meta(age, times):
            return dict(model="arome", run=now-age*3600, zones={"nice": {"t2": times}})
        old = meta(8, [now, now+15*3600])
        for bad in (meta(5, [now+3600]), meta(9, [now+18*3600]),
                    meta(8, [now+15*3600]), meta(-1, [now+16*3600])):
            with self.assertRaises(ValueError):
                guard.compare(old, bad, now)
        guard.compare(old, meta(5, [now, now+16*3600]), now)
        guard.compare(meta(25, [now+3600]), meta(5, [now]), now)

    def test_same_cycle_must_stay_complete_after_24_hours(self):
        now = 1798887600
        old = {"model": "arome", "run": now-25*3600, "zones": {"nice": {"t2": [now, now+3600]}}}
        with self.assertRaisesRegex(ValueError, "nice/t2"):
            guard.compare(old, dict(old, zones={"nice": {"t2": [now+3600]}}), now)
        guard.compare(old, old, now)

    def test_phase_race_and_catchup(self):
        old = {"model": "ifs", "run": 1798783200, "zones": {"france": {"grid": {"nx": 201}}}}
        base = dict(old, run=1798826400)
        with patch.object(guard, "snapshot", return_value="S"), \
                patch.object(guard, "published_manifest", return_value=base), \
                patch.object(guard.Path, "read_text", return_value=guard.json.dumps(old)) as read:
            with self.assertRaises(ValueError):
                guard.check_phase("short")
            read.return_value = guard.json.dumps(base)
            guard.check_phase("short")

    def test_branch_moved_during_import(self):
        def catalog(run, end):
            return guard.summary({"model": "arome", "run": run, "zones": {"nice": {
                "fields": {"t2": {"leads": [{"h": 0}, {"h": end}]}}}}})
        recent = catalog(1798815600, 51)
        with self.assertRaisesRegex(ValueError, "nice/t2"):
            guard.compare(recent, catalog(1798869600, 6), 1798887600)
        guard.compare(recent, catalog(1798869600, 51), 1798887600)
