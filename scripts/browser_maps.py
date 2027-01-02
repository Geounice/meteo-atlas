"""Parcours Playwright sur le serveur local. Les requêtes externes sont simulées."""
import argparse
from collections import Counter
import datetime as dt
import gzip
import json
from pathlib import Path
import re
import statistics
from time import perf_counter
import struct
from urllib.parse import urlparse, parse_qs

from playwright.sync_api import sync_playwright


def stamp(day, hour):
    return int(dt.datetime(2027, 1, day, hour, tzinfo=dt.timezone.utc).timestamp())


FIELDS = "t2 gust z500 t850 cloud pressure wind rain snowwe liquid lowcloud midcloud highcloud cape surfacepressure".split()
GRIDS = {"nice": [43.3, 6.35, 44.55, 8.05], "france": [40, -7, 53, 13], "europe": [36, -16, 61, 29]}
VALUES = dict(t2=9, gust=40, z500=5550, t850=-4, pressure=1012, t500=-28, wind=18, u10=3,
              v10=4, rain=6, snowwe=3, ptype=5, liquid=3, cape=120, surfacepressure=991)


def grid(model, zone):
    b = GRIDS[zone]
    res = dict(arome=.025, hd=.01, arpege=.1, gfs=.25, ifs=.1)[model]
    return dict(b=b, nx=1+round((b[3]-b[1])/res), ny=1+round((b[2]-b[0])/res))


def keys(k):
    return dict(z500=["z500", "pressure", "t500"], wind=["wind", "u10", "v10"]).get(k, [k])


def catalog(model, channel, phase=False, moved=False):
    run = stamp(1, 18 if channel == "short" else 12) if model == "ifs" else stamp(2, 6 if model in ("arome", "hd") or moved else 0)
    zones = {}
    for z in (["nice"] if model in ("arome", "hd") else ["france", "europe"]):
        fields = {}
        for k in (["ptype"] if phase else FIELDS):
            if model == "ifs" and k not in "t2 gust z500 t850 cloud pressure wind rain snowwe cape ptype".split():
                continue
            if model == "hd" and k not in "t2 lowcloud midcloud highcloud cape surfacepressure wind snowwe liquid".split():
                continue
            if model == "gfs" and k not in "z500 pressure t850 t2 cloud gust wind rain".split():
                continue
            if model in ("arome", "arpege") and k == "cloud":
                continue
            if model == "ifs":
                steps = list(range(0, 91, 3)) if channel == "short" else [*range(0, 145, 3), *range(150, 361, 6)]
            else:
                steps = range(dict(gfs=25, arome=7, hd=25, arpege=25)[model])
            leads = []
            for h in steps:
                row = dict(h=h, path=f"{run}/{z}/{k}/{h:03d}.bin.gz")
                if k in ("rain", "snowwe", "liquid"):
                    if not h:
                        continue
                    row["hours"] = (6 if h > 144 else 3) if model == "ifs" else 1
                leads.append(row)
            fields[k] = dict(keys=keys(k), leads=leads)
        zones[z] = dict(grid=grid(model, z), fields=fields)
    return dict(model=model, run=run, version=1, zones=zones)


class Network:
    def __init__(self):
        self.hits = Counter()
        self.moved = False
        self.fail_next = False

    def serve(self, route):
        url = urlparse(route.request.url)
        path = url.path
        self.hits[path] += 1
        headers = {"Access-Control-Allow-Origin": "*"}
        def send(obj):
            return route.fulfill(json=obj, headers=headers)
        match = re.match(r"/Geounice/meteo-atlas/(runs|phase)-(\w+)-(\w+)/(.*)", path)
        if match:
            source, m, channel, file = match.groups()
            if file == "manifest.json":
                return send(catalog(m, channel, source == "phase", self.moved))
            if self.fail_next and m == "gfs":
                self.moved, self.fail_next = True, False
                return route.fulfill(status=404, headers=headers)
            _, z, k, lead = file.split("/")
            g = grid(m, z)
            value = lambda a: VALUES.get(a, 50)+(int(lead[:3]) if a == "t2" else 0)
            data = b"".join((struct.pack("<i", value(a)*100)+bytes((g["nx"]-1)*4))*g["ny"] for a in keys(k))
            return route.fulfill(body=gzip.compress(data), headers=headers)
        if path.endswith("native-arome/arome-nice-t2.json"):
            g = grid("arome", "nice")
            steps = range(0, 25, 3)
            return send(dict(grid=g, run=stamp(2, 3), times=[stamp(2, 3)+h*3600 for h in steps],
                             fields={"t2": [[h]*(g["nx"]*g["ny"]) for h in steps]}))
        if path.endswith("publication.json"):
            return send(dict(model="arome", run=stamp(2, 3), zones={"nice": {"t2": [stamp(3, 3)]}}))
        if url.hostname == "geo.api.gouv.fr":
            props = dict(code="06126", nom="Saint-Martin-du-Var", population=3000)
            return send(dict(features=[dict(type="Feature", properties=props, geometry=dict(type="Point", coordinates=[7.19, 43.82]))] if "/06/" in path else []))
        if url.hostname == "api.open-meteo.com":
            q = parse_qs(url.query)
            times = [stamp(2, h) for h in range(10, 15)]
            hourly = dict(time=times, **{k: [1]*5 for k in q["hourly"][0].split(",")})
            return send([dict(hourly=hourly)]*len(q["latitude"][0].split(",")))
        if url.hostname == "ensemble-api.open-meteo.com":
            return send({"hourly": {}})
        if path.endswith(".geojson"):
            return send(dict(features=[]))
        return route.fulfill(status=404, headers=headers)


def check(p, name, args):
    browser = p.chromium.launch(channel='chromium') if name=='chromium' else p.webkit.launch()
    page = browser.new_page(viewport={"width": 393, "height": 852}, has_touch=True, is_mobile=True,
                            timezone_id="Europe/Paris", locale="fr-FR", color_scheme="light")
    page.set_default_timeout(12000)
    network = Network()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route("https://**/*", network.serve)
    page.clock.set_fixed_time(dt.datetime(2027, 1, 2, 11, 18, tzinfo=dt.timezone.utc))
    url = f"http://127.0.0.1:{args.port}/"
    def ready():
        page.wait_for_function("document.querySelector('#clockTime').textContent!=='—' && document.querySelector('#status').hidden")
    def select(k, v):
        page.select_option("#"+k, v)
        ready()
    def position(i):
        page.locator("#hour").evaluate("(e,i)=>{e.value=i;e.dispatchEvent(new Event('input'))}", i)
    def snap(tag):
        if args.out:
            args.out.mkdir(exist_ok=True, parents=True)
            page.screenshot(path=args.out/f"{name}-{tag}-{args.port}.png")
    def text(k):
        return page.locator("#"+k).text_content()
    page.goto(url, wait_until='domcontentloaded',timeout=20000)
    ready()
    select("field", "t2")
    # Mesurer le temps jusqu’à l’affichage de la carte, requêtes interceptées.
    timings = []
    for _ in range(7):
        start = perf_counter()
        page.reload(wait_until='domcontentloaded',timeout=20000)
        ready()
        timings.append(round((perf_counter()-start)*1000,1))
    print(name, browser.version, "GFS France Z500 ms", timings, "median", statistics.median(timings))
    select("field", "t2")
    page.locator("#map").tap(position={"x": 180, "y": 170})
    assert "°C" in text("mapread"), text("mapread")
    if not args.reference:
        # Une ancienne requête, même si le transport ignore abort(), ne doit pas gagner.
        page.evaluate("""() => {
          const fetch0=window.fetch;
          window.fetch=(url,options)=>{
            if (!String(url).includes('/t2/012.bin.gz'))return fetch0(url,options);
            window.fetch=fetch0;
            return new Promise(resolve=>window.releaseOld=()=>resolve(fetch0(url)));
          };
        }""")
        page.locator("#next").click()
        page.wait_for_function("!!window.releaseOld")
        select("model","arpege")
        page.evaluate("window.releaseOld()")
        page.wait_for_timeout(120)
        assert "ARPEGE" in text("runSource") and text("utc") == "12:00 UTC"
        page.locator("#prev").click()
        page.wait_for_function("document.querySelector('#utc').textContent==='11:00 UTC'")
        select("model","gfs")
        position(11)
        page.wait_for_function("document.querySelector('#utc').textContent==='11:00 UTC'")
        hits_before = network.hits["/Geounice/meteo-atlas/runs-gfs-auto/manifest.json"]
        network.fail_next = True
        page.locator("#next").click()
        page.wait_for_function("document.querySelector('#mapstamp').textContent.includes('06 UTC')")
        assert text("utc") == "12:00 UTC", text("utc")
        assert network.hits["/Geounice/meteo-atlas/runs-gfs-auto/manifest.json"] == hits_before+1
        page.locator("#play").tap()
        page.wait_for_function("document.querySelector('#utc').textContent==='13:00 UTC'")
        page.locator("#play").tap()
        assert page.get_by_label("Animer les prévisions").get_attribute("aria-pressed") == "false"
    page.locator("[data-zone=nice]").click()
    ready()
    select("model", "arome")
    position(21)
    page.wait_for_function("document.querySelector('#utc').textContent==='"+("12:00 UTC" if args.reference else "03:00 UTC")+"'")
    snap("arome")
    print(name, "AROME", text("mapstamp"), text("valid"), text("min"))
    if not args.reference:
        assert "secours" in text("runSource") and text("min") == "24.0 °C"
    page.locator("#zoomIn").tap()
    page.wait_for_function("document.querySelector('#zoomHome').textContent==='1.5×'")
    page.locator("#layersOpen").click()
    page.select_option("#communeSelect", "06126")
    page.wait_for_function("document.querySelector('#zoomHome').textContent==='5.0×'")
    page.locator("#zoomHome").tap()
    page.wait_for_function("document.querySelector('#zoomHome').textContent==='1×'")
    select("model", "ifs")
    select("field", "gust")
    position(91)
    page.wait_for_function("document.querySelector('#utc').textContent==='"+("15:00 UTC" if args.reference else "13:00 UTC")+"'")
    snap("ifs")
    print(name, "IFS", text("mapstamp"), text("utc"), text("status"))
    if not args.reference:
        assert "indisponibles" in text("status") and text("min") == "—"
    position(93)
    ready()
    select("field", "rain")
    position(2)
    page.wait_for_function("document.querySelector('#utc').textContent==='21:00 UTC'")
    assert "mm" in text("legendtitle") and not page.locator("#snowLegendSymbol").is_hidden()
    for w,h in [(375,667), (393,852), (430,932), (667,375), (852,393), (932,430), (1440,900)]:
        page.set_viewport_size(dict(width=w, height=h))
        for theme in ("light","dark"):
            page.emulate_media(color_scheme=theme)
            page.wait_for_timeout(230)
            ready()
            result = page.evaluate("""() => [document.documentElement.scrollWidth-innerWidth,
              ...['model','field','clockTime','next','play','hour','zoomIn','layersOpen'].filter(id=>{
                const el=document.getElementById(id),r=el.getBoundingClientRect();
                return r.left<-.5||r.right>innerWidth+.5||r.width<1||r.height<1
              })]""")
            print(name,w,h,theme,"overflow/hidden",result)
            if not args.reference:
                assert result == [0], result
                if w <= 430:
                    assert page.evaluate('''() => {
                      let nav=document.querySelector('.atlas-mode').getBoundingClientRect();
                      let hour=document.querySelector('#hour').getBoundingClientRect();
                      let model=document.querySelector('#modelText');
                      return model.scrollWidth<=model.clientWidth && hour.bottom<=nav.top;
                    }'''), (w, h, "curseur masqué ou modèle tronqué")
            if theme == "dark" or w == 375:
                snap(f"{w}-{theme}")
    if not args.reference and args.matrix:
        page.set_viewport_size(dict(width=393,height=852))
        checked = 0
        for z in ("europe","france","nice"):
            page.locator("[data-zone="+z+"]").click()
            ready()
            for model in page.locator("#model option").evaluate_all("els=>els.map(e=>e.value)"):
                select("model",model)
                for field in page.locator("#field option").evaluate_all("els=>els.map(e=>e.value)"):
                    if field!=page.locator("#field").input_value():
                        try:
                            select("field",field)
                        except Exception:
                            print("Échec",z,model,field,text("status"),text("modelnote"))
                            raise
                    assert text("min")!="—" and text("legendtitle"), (z,model,field,text("status"))
                    checked += 1
                print(z,model,checked)
        print(name,"couches simulées",checked)
    print(name,"exceptions JS",errors)
    assert not errors, errors
    browser.close()


if __name__ == "__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--out",type=Path)
    parser.add_argument("--port",default=8000,type=int)
    parser.add_argument("--reference",action="store_true")
    parser.add_argument("--matrix",action="store_true")
    parser.add_argument("--engine",choices=["chromium","webkit"],nargs="+",default=["chromium","webkit"])
    args=parser.parse_args()
    with sync_playwright() as playwright:
        for engine in args.engine:
            check(playwright,engine,args)
