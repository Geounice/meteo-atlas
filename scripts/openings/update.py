"""Ne publier que des indications datées attribuables à un tracé reconnu."""
from datetime import datetime
import json
import sys
from pathlib import Path
from urllib.request import urlopen
import isola_lumiplan as isola

BASE = Path(__file__).resolve().parents[2]
OUT = BASE/'ski-output'
PARIS = isola.PARIS

def geo(station):
    return json.loads((BASE/'assets/ski'/f'{station}.json').read_text(encoding='utf-8'))

def write(station, data):
    if data.get('station') != station:
        raise ValueError('Station incohérente')
    print(station, data.get('forecastDate') or data.get('bulletinAt'), len(data['byId']))
    path = OUT/f'{station}.json'
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(',',':'), sort_keys=True)+'\n')

def update_isola():
    with urlopen(isola.SOURCE, timeout=25) as response:
        if response.status != 200 or response.url != isola.SOURCE or response.headers.get_content_type() != 'text/html':
            raise ValueError('Bulletin indisponible')
        html = response.read(1_000_001)
        if len(html) > 1_000_000:
            raise ValueError('Bulletin tronqué')
    data = isola.collect(html.decode('utf-8'), geo('isola2000'), datetime.now(PARIS))
    if not data['byId']:
        # Les heures défilant sur un ancien bulletin ne sont pas de nouveaux relevés.
        data['bulletinAt'] = None
    write('isola2000', data)

if __name__ == '__main__':
    OUT.mkdir(exist_ok=True)
    if '--daily' in sys.argv:
        import colmiane
        result = colmiane.collect(geo('colmiane'))
        if result.get('forecastDate') or not (OUT/'colmiane.json').exists():
            write('colmiane', result)
        try:
            import auron
            result = auron.collect(geo('auron'))
            if result.get('forecastDate') or not (OUT/'auron.json').exists():
                write('auron', result)
        except Exception as error:
            print('Auron indisponible', type(error).__name__)
            if not (OUT/'auron.json').exists():
                write('auron', {'station':'auron','forecastDate':None,'byId':{}})
    try:
        update_isola()
    except (OSError,ValueError) as error:
        print('Isola 2000 indisponible', error)
        if not (OUT/'isola2000.json').exists():
            write('isola2000', {'station':'isola2000','byId':{},'bulletinAt':None})
