"""Contrôles facultatifs avec Playwright sur un serveur HTTP local. Aucun appel fournisseur."""
import argparse
import datetime as dt
import json
import time
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from zoneinfo import ZoneInfo

from playwright.sync_api import sync_playwright

UTC = dt.timezone.utc
NOW = dt.datetime(2027, 1, 2, 11, 30, tzinfo=UTC)
PARIS = ZoneInfo('Europe/Paris')
FOLD = dt.datetime(2027, 10, 30, 23, tzinfo=UTC)


def point_response(params):
    # La version 6.3 utilisait l'heure civile sans décalage. Servir les mêmes
    # échéances avec le format demandé afin de comparer les deux versions.
    numeric = params.get("timeformat") == ["unixtime"]
    start = NOW.replace(hour=0, minute=0) - dt.timedelta(hours=24 if numeric else 1)
    times = [start + dt.timedelta(hours=i) for i in range(12*24)]
    hourly = {'time': [int(t.timestamp()) if numeric else t.astimezone(PARIS).isoformat()[:16] for t in times]}
    for member in range(51):
        suffix = '_member%02d' % member if member else ''
        for key, value in (('precipitation', 3 if member < 17 else 0),
                           ('snowfall_water_equivalent', 1.5 if member < 17 else 0),
                           ('temperature_2m', 10), ('wind_speed_10m', 24), ('weather_code', 61)):
            hourly[key + suffix] = [value] * len(times)
    elevation = params.get('elevation', ['16'])[0]
    return dict(hourly=hourly, elevation=1642 if elevation == 'nan' else int(elevation))


def archive_response(params):
    variable = params['hourly'][0]
    start = dt.datetime.fromisoformat(params['start_date'][0]).replace(tzinfo=UTC)
    times = [int(start.timestamp()) + 3600*i for i in range(24)]
    value = 5 if params['models'] == ['era5'] else 2
    return [{'location_id': i, 'hourly': {'time': times, variable: [value] * 24}}
            for i, _ in enumerate(params['latitude'][0].split(','))]


def altitude_response(start):
    times = [int(start.timestamp()) + 3600*i for i in range(25)]
    units = {'temperature_2m': '°C', 'wind_speed_10m': 'km/h', 'precipitation': 'mm',
             'snowfall': 'cm', 'snowfall_height': 'm'}
    return [{'elevation': level, 'hourly_units': units, 'hourly': {
        'time': times, 'temperature_2m': [temp] * 25, 'wind_speed_10m': [8.6] * 25,
        'precipitation': [0.6, 0, None] + [0.2] * 22, 'snowfall': [snow] * 25,
        'snowfall_height': [1730] * 25}}
        for level, temp, snow in ((1600, 1.8, 0), (2000, -0.8, 0.42), (2450, -3.8, 0.42))]


def check(engine, args):
    browser = engine.launch(channel='chromium' if engine.name=='chromium' else None)
    page = browser.new_page(viewport={'width': 375, 'height': 812}, is_mobile=True, has_touch=True,
                            timezone_id='America/New_York', locale='fr-FR', color_scheme='light')
    page.set_default_timeout(7000)
    page.clock.set_fixed_time(NOW)
    stats = {'browser': engine.name, 'exceptions': [], 'overflow': [], 'points': [], 'ensemble': []}
    page.on('pageerror', lambda error: stats['exceptions'].append(str(error)))
    stats['console'] = []
    page.on('console', lambda message: stats['console'].append(message.text) if message.type == 'error' else None)
    mode = {'ensemble': 200, 'archive': 200, 'start': FOLD}
    communes = [{'code': 'x%03d' % i, 'nom': 'Test %s' % i, 'centre': {'coordinates': [7.2, 43.7]}}
                for i in range(151)]

    def intercept(route):
        url = urlsplit(route.request.url)
        params = parse_qs(url.query)
        if url.hostname in ('localhost', '127.0.0.1'):
            return route.continue_()
        if route.request.resource_type == 'image' or url.path.endswith(('.jpg', '.webp')):
            return route.fulfill(path=Path('assets/apple-touch-icon.png'), content_type='image/png')
        if url.hostname == 'ensemble-api.open-meteo.com':
            stats['ensemble'].append(params.get('elevation', ['auto'])[0])
            assert params['models'] == ['ecmwf_ifs025_ensemble']
            if mode['ensemble'] == 200:
                return route.fulfill(json=point_response(params))
            return route.fulfill(status=mode['ensemble'], json={'error': True})
        if url.hostname in ('archive-api.open-meteo.com', 'historical-forecast-api.open-meteo.com'):
            stats['points'].append(len(params['latitude'][0].split(',')))
            if mode['archive'] == 200:
                return route.fulfill(json=archive_response(params))
            return route.fulfill(status=mode['archive'], json={'error': True})
        if url.hostname == 'api.open-meteo.com' and params.get('models') == ['best_match']:
            assert params['elevation'] == ['1600,2000,2450']
            return route.fulfill(json=altitude_response(mode['start']))
        if url.hostname == 'geo.api.gouv.fr' and params.get('format') == ['json']:
            return route.fulfill(json=communes)
        return route.fulfill(json={'features': []})

    def wait_for(expression):
        page.wait_for_function(expression, polling=75)

    def capture(name):
        if args.proofs:
            page.screenshot(path=args.proofs / f'{engine.name}-{name}-{"avant" if args.before else "apres"}.png')

    def layout(view):
        for width, height in ((375, 812), (812, 375), (393, 852), (852, 393),
                              (430, 932), (932, 430), (1440, 900)):
            page.set_viewport_size({'width': width, 'height': height})
            for theme in ('light', 'dark'):
                page.emulate_media(color_scheme=theme)
                overflow = page.evaluate('document.documentElement.scrollWidth - window.innerWidth')
                if overflow > 1:
                    stats['overflow'].append((view, width, theme, overflow))
        page.set_viewport_size({'width': 375, 'height': 812})
        page.emulate_media(color_scheme='light')

    page.route('**/*', intercept)
    t0 = time.perf_counter()
    page.goto(args.url + '/index.html#local')
    page.locator('#localDaily .daily-row').first.wait_for()
    stats['local_ms'] = round((time.perf_counter()-t0)*1000)
    stats['initial_requests'] = len(stats['ensemble'])
    if not args.before:
        assert stats['initial_requests'] == 1
    assert page.locator('#localPlace').input_value() == '06126'
    assert page.locator('#localHourly .hourly-cell').count() == 24
    assert page.locator('#localDaily .daily-row').count() == 10
    page.locator('[data-local-hour=rain]').click()
    assert '33 %' in page.locator('#localHourly').text_content()
    page.locator('[data-local-hour=wind]').click()
    assert '24 km/h' in page.locator('#localHourly').text_content()
    layout('local')
    page.locator('#localPlace').select_option('06088')
    page.locator('.daily-row').first.click()
    page.locator('#dayMetric').select_option('precipitation')
    assert '24 mm' in page.locator('#daySummary').text_content()
    assert '33 %' in page.locator('#dayRiskText').text_content()
    assert '12 mm équiv. eau' in page.locator('#dayRead').text_content()
    page.locator('#dayGraph').press('End')
    stats['hourly_readout'] = page.locator('#dayRead').text_content()
    if not args.before:
        assert '23:00' in stats['hourly_readout']
    page.locator('#dayGraph').tap(position={'x': 25, 'y': 80})
    page.locator('#dayClose').click()
    for station, height in [('colmiane', '1900'), ('auron', '2450'), ('isola2000', '2600'),
                            ('lafoux', '2600'), ('praloup', '2500')]:
        page.locator('#localPlace').select_option(station)
        page.locator('#localElevationSelect').select_option(height)
        page.locator('.daily-row').first.wait_for()
        if not args.before:
            assert height in page.locator('#localAltitude').text_content().replace('\u202f','').replace('\xa0','')
    page.evaluate('window.scrollTo(0,0)')
    capture('altitude')
    page.locator('#localElevationSelect').select_option('native')
    page.locator('.daily-row').first.wait_for()
    assert 'native' in page.locator('#localAltitude').text_content()
    page.locator('#localPlace').select_option('06088')
    page.locator('.daily-row').first.wait_for()
    page.evaluate('window.scrollTo(0,0)')
    mode['ensemble'] = 429
    n = len(stats['ensemble'])
    page.clock.set_fixed_time(NOW+dt.timedelta(days=1))
    page.locator('#refresh').click()
    wait_for("!document.getElementById('localWxStatus').innerText.includes('Chargement')")
    stats['429_requests'] = len(stats['ensemble']) - n
    stats['stale_status'] = page.locator('#localWxStatus').text_content()
    capture('cache')
    if not args.before:
        assert stats['429_requests'] == 1
        assert 'Quota' in stats['stale_status']
        assert page.locator('.daily-row').count() == 0
    page.goto(args.url + '/archives.html')
    page.wait_for_url('**/archives-v42.html')
    t0 = time.perf_counter()
    page.locator('#load').click()
    page.locator('#results').wait_for()
    stats['archive_ms'] = round((time.perf_counter()-t0)*1000)
    stats['archive_points'] = sum(stats['points'])
    page.locator('#archiveZoomIn').click()
    wait_for('document.getElementById("archiveZoomHome").innerText!=="1×"')
    page.locator('#archiveZoomHome').click()
    page.locator('#comparison').click()
    page.evaluate('window.scrollTo(0,0)')
    capture('archives')
    page.clock.set_fixed_time(NOW+dt.timedelta(days=1,minutes=2))
    page.locator('#load').click()
    page.locator('#results').wait_for()
    assert page.locator('#boxB').is_visible()
    page.locator('#next').click()
    assert '13:00 UTC' in page.locator('#hourText').text_content()
    page.locator('#display').select_option('swipe')
    assert page.locator('#swipeCanvas').is_visible()
    page.locator('#display').select_option('diff')
    assert '3 mm' in page.locator('#ticks').text_content()
    layout('archives')
    page.goto(args.url + '/archives.html?mode=compare#comparison')
    page.wait_for_url('**/archives-v42.html?mode=compare#comparison')
    assert page.locator('#comparison').get_attribute('aria-current') == 'page'
    page.reload()
    n = len(stats['points'])
    page.locator('#load').click()
    page.locator('#results').wait_for()
    assert len(stats['points']) == n
    if not args.before:
        assert stats['archive_points'] == 294
        page.locator('#dateB').fill('1939-01-01')
        page.locator('#dateB').dispatch_event('change')
        page.locator('#load').click()
        page.locator('#status.error').wait_for()
        assert len(stats['points']) == n
        page.locator('#dateB').fill('2024-10-17')
        page.locator('#dateB').dispatch_event('change')
        page.locator('#modelB').select_option('era5_land')
        page.locator('#load').click()
        page.locator('#status.error').wait_for()
        assert len(stats['points']) == n
        page.locator('#field').select_option('t2')
        mode['archive'] = 429
        page.clock.set_fixed_time(NOW+dt.timedelta(days=1,minutes=5))
        page.locator('#load').click()
        wait_for("document.getElementById('status').innerText.includes('reprise')")
        page.locator('#load').click()
        assert 'annulé' in page.locator('#status').text_content()
        assert not page.locator('#results').is_visible()
        n = len(stats['points'])
        page.reload()
        page.locator('#field').select_option('t2')
        page.locator('#load').click()
        wait_for("document.getElementById('status').innerText.includes('reprise')")
        page.locator('#load').click()
        assert len(stats['points']) == n
    page.clock.set_fixed_time(FOLD)
    page.evaluate('''async () => {
        const {showAltitude}=await import('./assets/altitudes.js');
        const box=document.createElement('div');
        box.id='altitude-test';
        document.body.prepend(box);
        window.cleanAltitude=showAltitude(box,'auron',h=>window.snowline=h);
    }''')
    alt = page.locator('#altitude-test select')
    alt.wait_for()
    assert page.evaluate('window.snowline') == 1730
    slots = alt.locator('option').all_text_contents()
    stats['autumn_labels'] = slots[1:3]
    assert len(slots) == 25
    alt.select_option('1')
    assert page.evaluate('window.snowline') is None
    assert 'Pas de précipitations' in page.locator('#altitude-test .alt-line').text_content()
    alt.select_option('2')
    assert page.evaluate('window.snowline') is None
    assert 'indisponibles' in page.locator('#altitude-test .alt-line').text_content()
    mode['start'] = FOLD+dt.timedelta(hours=1)
    page.clock.set_fixed_time(mode['start'])
    page.evaluate("window.dispatchEvent(new Event('pageshow'))")
    if not args.before:
        assert slots[1] != slots[2]
        wait_for("document.querySelector('#altitude-test select')?.value==='0'")
        assert page.evaluate('window.snowline') == 1730
    page.evaluate('window.cleanAltitude()')
    browser.close()
    print(json.dumps(stats, ensure_ascii=False), flush=True)
    assert not stats['exceptions']
    assert all('429' in item for item in stats['console']), stats['console']
    if not args.before:
        assert not stats['overflow']


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', default='http://127.0.0.1:8000')
    parser.add_argument('--before', action='store_true')
    parser.add_argument('--proofs', type=Path)
    parser.add_argument('--engine', choices=('chromium', 'webkit'))
    args = parser.parse_args()
    if args.proofs:
        args.proofs.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        for engine in (pw.chromium, pw.webkit):
            if not args.engine or engine.name == args.engine:
                check(engine, args)
