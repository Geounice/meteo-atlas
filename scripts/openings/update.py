"""Ne publier que des indications datées attribuables à un tracé reconnu."""
import argparse
from datetime import datetime
import json
import os
from pathlib import Path
import isola_lumiplan as isola
import espace_lumiere
from transport import read_url

BASE = Path(__file__).resolve().parents[2]
OUT = BASE/'ski-output'
PARIS = isola.PARIS
PLANS = ('auron', 'colmiane', 'isola2000')


def geo(station):
    return json.loads((BASE/'assets/ski'/f'{station}.json').read_text(encoding='utf-8'))


def read(station):
    path = OUT/f'{station}.json'
    if path.exists():
        try:
            data = json.loads(path.read_text(encoding='utf-8'))
            if (isinstance(data, dict) and data.get('station') == station and
                    isinstance(data.get('byId'), dict)):
                return data
        except (ValueError, OSError):
            pass
        print(f'::warning::{station} · ancien bulletin invalide')
    return {'station': station, 'byId': {}, 'bulletinAt': None}


def write(station, data):
    if data.get('station') != station or not isinstance(data.get('byId'), dict):
        raise ValueError('Station incohérente')
    path = OUT/f'{station}.json'
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':'), sort_keys=True)+'\n',
                   encoding='utf-8')
    tmp.replace(path)


def needs_daily(now):
    """Le dernier essai OCR est indépendant des heures des relevés individuels."""
    if not 7 <= now.hour < 17:
        return False
    iso = read('isola2000')
    try:
        elapsed = now.timestamp()-datetime.fromisoformat(iso['dailyCheckedAt']).timestamp()
        if 0 <= elapsed < 3600:
            return False
    except (ValueError, TypeError, KeyError):
        pass
    plans = [read('auron'), read('colmiane'), iso.get('forecast')]
    return any(not isinstance(plan, dict) or plan.get('station') != key or
               plan.get('forecastDate') != now.date().isoformat() or not plan.get('byId')
               for key, plan in zip(PLANS, plans))


def collect_plan(station, now):
    # Les dépendances OCR ne sont disponibles que lors de la collecte des documents.
    if station == 'auron':
        import auron as source
    elif station == 'colmiane':
        import colmiane as source
    else:
        import isola_forecast as source
    return source.collect(geo(station), now)


def update_isola(now):
    html = read_url(isola.SOURCE, 'text/html', limit=1_000_000, timeout=25)
    data = isola.collect(html.decode('utf-8'), geo('isola2000'), now or datetime.now(PARIS))
    if not data['byId']:
        # Les heures défilant sur un ancien bulletin ne sont pas de nouveaux relevés.
        data['bulletinAt'] = None
    return data


def run(daily, now=None):
    OUT.mkdir(exist_ok=True)
    start = now or datetime.now(PARIS)
    lines = [f'### Bulletins ski · {start.isoformat(timespec="minutes")}', '']
    previous = read('isola2000')
    forecast = previous.get('forecast')
    if not isinstance(forecast, dict) or forecast.get('station') != 'isola2000':
        forecast = {}

    received = set()

    def record(station, kind, date, count, ok):
        if ok:
            received.add(station)
        text = f'{station} · {kind} · {date or "non daté"} · {count} tracé(s)'
        if not ok:
            text += ' · aucune nouvelle donnée exploitable'
        print(('' if ok else '::warning::')+text)
        lines.append('- '+text)

    if daily:
        for key in PLANS:
            plan = forecast if key == 'isola2000' else read(key)
            try:
                new = collect_plan(key, start)
            except Exception as exc:
                # Un échec du navigateur ou de l'OCR ne doit pas bloquer les autres stations.
                print(f'::warning::{key} · document indisponible · {exc}')
                new = {}
            ok = (new.get('station') == key and new.get('forecastDate') == start.date().isoformat()
                  and isinstance(new.get('byId'), dict) and bool(new['byId']))
            if ok:
                plan = new
            if key == 'isola2000':
                forecast = plan
            elif ok or not (OUT/f'{key}.json').exists():
                write(key, plan)
            record(key, 'prévision', plan.get('forecastDate'), len(plan.get('byId') or {}),
                   ok and plan.get('byId'))

    for key in ('isola2000', 'lafoux', 'praloup'):
        last = previous if key == 'isola2000' else read(key)
        try:
            data = update_isola(now) if key == 'isola2000' else espace_lumiere.collect(geo(key), now)
            fresh = bool(data.get('byId') or data.get('link'))
        except Exception as exc:
            print(f'::warning::{key} · relevé indisponible · {exc}')
            data, fresh = last, False
        if key == 'isola2000':
            if forecast:
                data['forecast'] = forecast
            if daily:
                data['dailyCheckedAt'] = start.isoformat()
            elif last.get('dailyCheckedAt'):
                data['dailyCheckedAt'] = last['dailyCheckedAt']
        elif not data.get('neige') and last.get('neige'):
            data['neige'] = last['neige']
        write(key, data)
        record(key, 'relevé', data.get('bulletinAt'), len(data['byId']), fresh)
    if path := os.environ.get('GITHUB_OUTPUT'):
        # La tâche publie les réussites partielles et la date d'essai OCR avant le bilan.
        empty_daytime = not received and 7 <= start.hour < 17
        with open(path, 'a', encoding='utf-8') as output:
            print('empty_daytime='+str(empty_daytime).lower(), file=output)
    if path := os.environ.get('GITHUB_STEP_SUMMARY'):
        with open(path, 'a', encoding='utf-8') as summary:
            print('\n'.join(lines), file=summary)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument('--daily', action='store_true')
    modes.add_argument('--needs-daily', action='store_true')
    args = parser.parse_args()
    if args.needs_daily:
        raise SystemExit(0 if needs_daily(datetime.now(PARIS)) else 1)
    run(args.daily)
