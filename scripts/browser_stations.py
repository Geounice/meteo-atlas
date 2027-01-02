"""Parcours Playwright des stations sur localhost. Les services tiers sont simulés."""
import argparse
from base64 import b64decode
from datetime import datetime, timezone
import json
from pathlib import Path
import re
from time import perf_counter
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import sync_playwright
from check_local_browser import point_response


BASE = Path(__file__).resolve().parents[1]
NOW = datetime(2027, 1, 2, 11, 17, tzinfo=timezone.utc)
VIEWS = {'colmiane': 4, 'auron': 4, 'isola2000': 6, 'lafoux': 4, 'praloup': 3}
PNG = b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=')


def bulletin(station, stale):
    features = json.loads((BASE/f'assets/ski/{station}.json').read_text())['features']
    until = int(NOW.timestamp()+840)*1000
    plan = station in ('auron', 'colmiane')
    states = ('scheduled', 'planned_closed') if plan else ('opened', 'closed')
    values = {str(x['id']): dict(until=until, state=states[i % 2]) for i, x in enumerate(features[::2])}
    data = dict(station=station, byId=values)
    if plan:
        data.update(forecastDate='2026-12-30' if stale else '2027-01-02')
    else:
        data.update(bulletinAt=NOW.isoformat())
    if station in ('lafoux', 'praloup'):
        data['link'] = dict(until=until, state='scheduled')
    return data


def respond(route, stale):
    req = route.request
    url = urlparse(req.url)
    params = parse_qs(url.query)
    if url.hostname == '127.0.0.1':
        return route.continue_()
    if 'ski-reports' in url.path:
        return route.fulfill(json=bulletin(Path(url.path).stem, stale))
    if url.hostname == 'api.skiradar.fr':
        snow = dict(releveLe='2027-01-02T08:32:58Z', pistesOuvertes=17, pistesTotal=44,
                    remonteesOuvertes=18, remonteesTotal=19)
        return route.fulfill(json={'stations': [dict(id='auron', neige=snow)]})
    if url.hostname == 'api.open-meteo.com':
        if params.get('models') == ['best_match']:
            result = []
            for level in params['elevation'][0].split(','):
                fields = dict(temperature_2m=-3, wind_speed_10m=24, precipitation=1,
                              snowfall=0.5, snowfall_height=1910)
                units = dict(temperature_2m='°C', wind_speed_10m='km/h', precipitation='mm',
                             snowfall='cm', snowfall_height='m')
                hourly = {k: [v]*25 for k, v in fields.items()}
                hourly['time'] = [int(NOW.timestamp()//3600+i)*3600 for i in range(25)]
                result.append(dict(elevation=int(level), hourly=hourly, hourly_units=units))
            return route.fulfill(json=result)
        day = '2027-01-02'
        daily = dict(time=[day], precipitation_sum=[1.5], snowfall_sum=[0.6])
        hourly = dict(time=[day+'T09:00', day+'T13:00', day+'T17:00'],
                      temperature_2m=[-2, 1, -1], weather_code=[71, 71, 71])
        return route.fulfill(json=dict(elevation=int(params['elevation'][0]), daily=daily, hourly=hourly))
    if url.hostname == 'www.trinum.com':
        return route.fulfill(body=PNG, content_type='image/png',
                             headers={'Last-Modified': 'Sat, 02 Jan 2027 11:15:00 GMT'})
    if req.resource_type == 'document':
        return route.fulfill(body='<p>Lecteur local</p>', content_type='text/html')
    if url.hostname == 'ensemble-api.open-meteo.com':
        return route.fulfill(json=point_response(params))
    return route.fulfill(json=[] if 'format=json' in url.query else {'type': 'FeatureCollection', 'features': []})


def make(browser, w, h, errors, mode='', theme='light', stale=False):
    page = browser.new_page(viewport=dict(width=w, height=h), is_mobile=w<1000, has_touch=True,
                            locale='fr-FR', timezone_id='Europe/Paris', color_scheme=theme)
    page.set_default_timeout(10000)
    page.route(re.compile('^https?://'), lambda route: respond(route, stale))
    page.clock.set_fixed_time(NOW)
    page.add_init_script("""Object.defineProperty(window,'speechSynthesis',{value:{
      speak(x){window.lastVoice=x.text},cancel(){window.lastVoice=null}}});
    Object.defineProperty(window,'SpeechSynthesisUtterance',{value:class{constructor(text){this.text=text}}});
    const get=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(t,...opts){
      if(this.id==='relief'&&t.startsWith('webgl')&&'$mode'==='canvas')return null;
      const gl=get.call(this,t,...opts);
      if(this.id==='relief'&&gl){
        this.dataset.engine=t;
        if(t.startsWith('webgl')&&'$mode'==='shader'){
          gl.getShaderParameter=()=>false;
          gl.getShaderInfoLog=()=>'shader-failure';
        }
      }
      return gl;
    };""".replace('$mode', mode))
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
    return page


def ready(page):
    page.locator('#loading').wait_for(state='hidden')
    page.wait_for_function('document.querySelector("#sourceStatus").textContent.includes("↗")')


def links(browser, host, errors):
    for station, count in VIEWS.items():
        page = make(browser, 393, 852, errors, 'canvas')
        page.goto(f'{host}/index.html?station={station}#local', wait_until='domcontentloaded')
        page.locator('#skiOverview').wait_for()
        assert page.locator('#localPlace').input_value() == station
        assert page.locator('#skiOverview').bounding_box()['y'] > page.locator('#webcamPanel').bounding_box()['y']
        frame = page.frame_locator('#planHolder iframe')
        frame.locator('#loading').wait_for(state='hidden')
        assert frame.locator('#station').input_value() == station
        assert f'station={station}' in page.locator('#skiMap').get_attribute('href')
        if station in ('lafoux', 'praloup'):
            page.wait_for_function('document.querySelector("#areaLink").textContent.includes("prévue")')
        page.locator('#webcamMedia').scroll_into_view_if_needed()
        urls = set()
        for i in range(count):
            page.locator('#webcamSelect').select_option(index=i)
            url = page.locator('#webcamOpen').get_attribute('href')
            urls.add(url)
            selector = '#webcamMedia img' if url.endswith('.jpg') else '#webcamMedia iframe'
            page.locator(selector).wait_for()
            if selector.endswith('iframe'):
                assert page.locator(selector).get_attribute('src') == url
        assert len(urls) == count
        page.locator('#skiListen').click()
        assert 'Arome' in page.evaluate('lastVoice')
        page.locator('#skiListen').click()
        assert page.evaluate('lastVoice') is None
        print(station, count, 'médias locaux, voix simulée et plan intégré OK')
        page.close()


def exercise(browser, name, host, errors):
    for w, h in [(375, 812), (393, 852), (430, 932), (1440, 900)]:
        mode = 'canvas' if w == 375 else ''
        page = make(browser, w, h, errors, mode, 'dark' if w in [393, 1440] else 'light')
        page.goto(f'{host}/pistes.html?station=lafoux')
        ready(page)
        engine = page.locator('#relief').get_attribute('data-engine')
        assert mode != 'canvas' or engine == '2d'
        page.locator('#grades [data-grade=lift]').tap()
        page.locator('#states [data-state=opened]').tap()
        page.locator('#routes').tap()
        assert page.locator('#body select').first.input_value() == 'lift'
        assert page.locator('#stateFilter').input_value() == 'opened'
        page.locator('#stateFilter').select_option('')
        assert page.locator('#body .track').count() > 0
        page.locator('#body .track').first.tap()
        page.locator('#body .primary').wait_for()
        page.locator('#close').tap()
        page.locator('#home').tap()
        page.locator('#mode').tap()
        page.wait_for_function("document.querySelector('#mode').textContent==='3D'")
        page.locator('#mode').tap()
        page.mouse.move(w*.4, h*.3)
        page.mouse.down()
        page.mouse.move(w*.5, h*.4, steps=6)
        page.mouse.up()
        if name == 'chromium' and w == 393:
            cdp = page.context.new_cdp_session(page)
            for kind, coords in [('touchStart', [(100, 280), (180, 280)]),
                                 ('touchMove', [(90, 260), (215, 305)]),
                                 ('touchMove', [(75, 255), (253, 324)]), ('touchEnd', [])]:
                points = [dict(x=x, y=y, id=i) for i, (x, y) in enumerate(coords)]
                cdp.send('Input.dispatchTouchEvent', dict(type=kind, touchPoints=points))
        page.locator('#home').tap()
        page.locator('#weather').tap()
        page.locator('table.alt-levels').wait_for()
        assert page.locator('table.alt-levels tbody tr').count() == 3
        assert 'Limite pluie-neige vers' in page.locator('.alt-line').inner_text()
        page.locator('#close').tap()
        page.locator('#station').select_option('auron')
        page.locator('#station').select_option('isola2000')
        ready(page)
        assert page.locator('#name').inner_text() == 'Isola 2000'
        assert not page.locator('#connection').is_visible()
        if w < 1000:
            page.set_viewport_size(dict(width=h, height=w))
        assert page.evaluate("""['#station','#states','#report','nav','#gps','#plus'].every(s=>{
          const b=document.querySelector(s).getBoundingClientRect();
          return b.x>=0&&b.y>=0&&b.bottom<=innerHeight&&b.right<=innerWidth})""")
        page.locator('#plus').tap()
        page.locator('#minus').tap()
        print(w, engine, 'filtres, remontées, changement rapide, bulletin et zoom OK')
        page.close()


def visual(browser, name, host, mode, args, errors):
    page = make(browser, 393, 852, errors, mode, stale=True)
    values = []
    for _ in range(3):
        start = perf_counter()
        page.goto(f'{host}/pistes.html?station=auron')
        if args.reference and mode == 'shader':
            page.wait_for_function("!!document.querySelector('#loading button')||document.querySelector('#loading').hidden")
            if page.locator('#loading').is_visible():
                print('Secours absent sur la référence')
                break
        ready(page)
        values.append(round((perf_counter()-start)*1000))
        if not args.reference:
            assert '30 déc' in page.locator('#sourceStatus').inner_text()
            assert page.locator('#relief').get_attribute('data-engine') == '2d'
    print(mode, values, 'ms de la navigation au bulletin, données locales')
    if args.proofs:
        tag = 'avant' if args.reference else 'apres'
        page.screenshot(path=args.proofs/f'ski-{tag}-{name}-{mode}.png')
    page.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=8000)
    parser.add_argument('--reference', action='store_true', help='Captures et chronométrage avant correction')
    parser.add_argument('--proofs', type=Path)
    parser.add_argument('--engine', choices=('chromium', 'webkit'))
    args = parser.parse_args()
    if args.proofs:
        args.proofs.mkdir(parents=True, exist_ok=True)
    host = f'http://127.0.0.1:{args.port}'
    with sync_playwright() as pw:
        for engine in (pw.chromium, pw.webkit):
            if args.engine and engine.name != args.engine:
                continue
            errors = []
            browser = engine.launch(channel='chromium' if engine.name=='chromium' else None)
            print(engine.name, browser.version)
            for mode in ('canvas', 'shader'):
                visual(browser, engine.name, host, mode, args, errors)
            if not args.reference:
                links(browser, host, errors)
                exercise(browser, engine.name, host, errors)
                assert not errors, errors
            elif errors:
                print(errors)
            browser.close()
