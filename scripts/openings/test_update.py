"""Incidents du 2 janvier 2027, sans dépôt de publication ni connexion."""
from datetime import datetime, timedelta
from email.message import Message
from io import BytesIO, StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
from urllib.error import HTTPError
import contextlib
import json
import os

import update
from espace_lumiere import _fetch, LAFOUX

NOW = datetime(2027, 1, 2, 12, 17, tzinfo=update.PARIS)


def bulletin(station, at):
    return {'station': station, 'bulletinAt': at.isoformat(),
            'byId': {'10': {'state': 'opened', 'until': int((at.timestamp()+900)*1000)}}}


def plan(station, date):
    until = datetime.fromisoformat(date+'T17:00:00+01:00')
    return {'station': station, 'forecastDate': date,
            'byId': {'20': {'state': 'scheduled', 'until': int(until.timestamp()*1000)}}}


class Daily(TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        env = patch.dict(os.environ, GITHUB_OUTPUT='', GITHUB_STEP_SUMMARY='')
        env.start()
        self.addCleanup(env.stop)
        outlet = patch.object(update, 'OUT', self.root)
        outlet.start()
        self.addCleanup(outlet.stop)
        self.initial = {
            'auron': plan('auron', '2026-12-30'),
            'colmiane': plan('colmiane', '2026-12-31'),
            'isola2000': dict(bulletin('isola2000', NOW.replace(hour=4, minute=31)),
                              forecast=plan('isola2000', '2026-12-27')),
            'lafoux': bulletin('lafoux', NOW.replace(hour=4, minute=31)),
            'praloup': {'station': 'praloup', 'byId': {}, 'bulletinAt': None}
        }
        for key, data in self.initial.items():
            (self.root/f'{key}.json').write_text(json.dumps(data))

    def test_schedule_retries_only_missing_day_and_rate_limits(self):
        self.assertTrue(update.needs_daily(NOW))
        self.assertFalse(update.needs_daily(NOW.replace(hour=17)))
        self.assertFalse(update.needs_daily(NOW.replace(hour=6)))
        path = self.root/'isola2000.json'
        iso = self.initial['isola2000']
        iso['dailyCheckedAt'] = NOW.isoformat()
        path.write_text(json.dumps(iso))
        self.assertFalse(update.needs_daily(NOW+timedelta(minutes=59)))
        self.assertTrue(update.needs_daily(NOW+timedelta(hours=1)))
        for key in ('auron', 'colmiane'):
            (self.root/f'{key}.json').write_text(json.dumps(plan(key, '2027-01-02')))
        iso['forecast'] = plan('isola2000','2027-01-02')
        path.write_text(json.dumps(iso))
        self.assertFalse(update.needs_daily(NOW+timedelta(hours=2)))

    def test_unavailable_stations_are_reported_without_losing_other_stations(self):
        summary = self.root/'summary.txt'
        with patch.dict(os.environ, GITHUB_STEP_SUMMARY=str(summary)), \
             patch.object(update, 'collect_plan', side_effect=OSError('HTTP 503')), \
             patch.object(update, 'update_isola', side_effect=OSError('HTTP 429')), \
             patch.object(update.espace_lumiere, 'collect', side_effect=[
                 bulletin('lafoux', NOW), self.initial['praloup']]), \
             contextlib.redirect_stdout(StringIO()) as events:
            update.run(True, NOW)
        for key in ('auron','colmiane','isola2000','praloup'):
            self.assertIn('::warning::'+key, events.getvalue())
            self.assertIn(key, summary.read_text())
        self.assertIn('HTTP 503', events.getvalue())
        self.assertIn('HTTP 429', events.getvalue())
        self.assertIn('2026-12-30', summary.read_text())
        self.assertEqual(update.read('isola2000')['bulletinAt'], self.initial['isola2000']['bulletinAt'])
        self.assertEqual(update.read('lafoux')['bulletinAt'], NOW.isoformat())
        self.assertFalse(update.needs_daily(NOW+timedelta(minutes=12)))

    def test_silent_daytime_failure_marked_after_partial_publication(self):
        path = self.root/'job-status'
        today = plan('auron', NOW.date().isoformat())
        update.write('auron', today)
        with patch.dict(os.environ, GITHUB_OUTPUT=str(path), GITHUB_STEP_SUMMARY=''), \
                patch.object(update, 'collect_plan', side_effect=[
                    dict(today, byId={}), {}, {}]), \
                patch.object(update, 'update_isola', side_effect=OSError('HTTP 503')), \
                patch.object(update.espace_lumiere, 'collect', side_effect=OSError('HTTP 503')):
            update.run(True, NOW)
        self.assertIn('empty_daytime=true', path.read_text())
        self.assertEqual(update.read('auron'), today)

    def test_invalid_prior_report_cannot_block_recovery(self):
        for invalid in ['{', '{"station":"auron","byId":[]}', '{"station":"colmiane","byId":{}}']:
            (self.root/'auron.json').write_text(invalid)
            self.assertFalse(update.read('auron')['byId'])
            self.assertTrue(update.needs_daily(NOW))


class Download(TestCase):
    def response(self, count=2):
        response = BytesIO(b'ok')
        response.status, response.url, response.headers = 200, LAFOUX, Message()
        response.headers['Content-Type'] = 'text/html'
        response.headers['Content-Length'] = str(count)
        return response

    def test_truncation(self):
        with patch('transport.urlopen', return_value=self.response(48)):
            with self.assertRaises(ValueError):
                _fetch(LAFOUX, 'text/html')

    def test_http_errors_and_retry_after(self):
        for code, retry, count in [(404,None,1), (503,None,2), (429,'300',1), (429,'1',2)]:
            headers = Message()
            if retry:
                headers['Retry-After'] = retry
            error = HTTPError(LAFOUX, code, 'HTTP', headers, None)
            with self.subTest(code=code, retry=retry), patch('time.sleep'), \
                 patch('transport.urlopen', side_effect=[error,self.response()]) as get:
                if count == 1:
                    with self.assertRaises(HTTPError):
                        _fetch(LAFOUX, 'text/html')
                else:
                    self.assertEqual(_fetch(LAFOUX, 'text/html'), 'ok')
                self.assertEqual(get.call_count, count)
