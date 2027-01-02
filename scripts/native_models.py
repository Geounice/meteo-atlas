"""Import public GRIB2 without spatial thinning. Publish separate field files."""
import argparse, datetime as dt, json, pathlib, re, tempfile, gzip
from contextlib import contextmanager
from urllib.parse import unquote, urlsplit
import numpy as np
import requests
from eccodes import codes_grib_new_from_file, codes_get, codes_get_array, codes_release
UTC=dt.timezone.utc
ZONES={"europe":[36,-16,61,29],"france":[40,-7,53,13],"nice":[43.3,6.35,44.55,8.05]}
S=requests.Session()
S.headers["User-Agent"]="MeteoAtlas/2.1 github.com/Geounice/meteo-atlas"
FIELDS=("z500","t500","t850","t2","pressure","cloud","gust","rain","lowcloud","midcloud","highcloud","liquid","snowwe","cape","surfacepressure","wind")
MODEL={
 "arpege":(.1,["europe","france"],["donnees-modele-arpege-resolution-0-1deg","paquets-arpege-resolution-0-1deg"],"arpege__01",["SP1","SP2","IP1"]),
 "arome":(.025,["nice"],["donnees-arome-resolution-0-025deg","paquets-arome-resolution-0-025deg"],"arome__0025",["SP1","SP2","IP1"]),
 "hd":(.01,["nice"],["donnees-arome-resolution-0-01deg","paquets-arome-resolution-0-01deg"],"arome__001",["SP1","SP2"]),
 "ifs":(.1,["europe","france"],[],None,[])
}
DATASET_IDS = {"hd": "65bd1247a6238f16e864fa80", "arome": "65bd12d7bfd26e26804204cb",
               "arpege": "65bd13b2eb9e79ab309f6e63"}
REQUIRED = {"arpege": ("SP1", "IP1"), "arome": ("SP1",), "hd": ("SP1",)}


def write_publication(out, model, run, zones):
    """Lightweight index for the legacy JSON branches. Times are absolute UTC seconds."""
    info = {"model": model, "run": int(run.timestamp()), "zones": zones}
    (out / "publication.json").write_text(json.dumps(info, separators=(",", ":"), allow_nan=False))


def get(g,k,default=None):
    try:return codes_get(g,k)
    except Exception:return default

def check_time(g, run, expected_hour=None):
    if (get(g, "dataDate") != int(run.strftime("%Y%m%d")) or get(g, "dataTime") != run.hour * 100):
        raise ValueError("Mixed run")
    if get(g, "stepUnits") not in (1, "h"):
        raise ValueError("Unexpected GRIB step units")
    h = int(get(g, "endStep", -1))
    if h < 0 or (expected_hour is not None and h != expected_hour):
        raise ValueError(f"Unexpected forecast step H+{h}")
    valid = run + dt.timedelta(hours=h)
    if (get(g, "validityDate") != int(valid.strftime("%Y%m%d")) or
            get(g, "validityTime") != valid.hour * 100):
        raise ValueError(f"Inconsistent validity at H+{h}")
    return h


def grid_values(g):
    """Keep GRIB missing cells distinct from a measured zero, including ptype 0."""
    values = np.asarray(codes_get_array(g, "values"), dtype=np.float64)
    if get(g, "bitmapPresent", 0):
        values[codes_get_array(g, "bitmap") == 0] = np.nan
    elif get(g, "numberOfMissing", 0):
        values[values == codes_get(g, "missingValue")] = np.nan
    values[~np.isfinite(values)] = np.nan
    return values


def ifs_interval(series, errors, field, prev, h):
    """Return mm over exactly (prev, h], using GRIB packing bounds in mm."""
    if (prev, h) in series:
        values = series[prev, h].copy()
        bound = errors[field, prev, h]
    else:
        starts = [s for s, end in series if end == h and s < prev and (s, prev) in series]
        if not starts:
            raise ValueError(f"{field}: no matching accumulations for H+{prev} to H+{h}")
        start = max(starts)
        values = series[start, h] - series[start, prev]
        bound = errors[field, start, h] + errors[field, start, prev]
    if not np.isfinite(bound) or bound < 0:
        raise ValueError(f"{field} H+{h}: invalid packing error")
    finite = np.isfinite(values)
    if not finite.any():
        raise ValueError(f"{field} H+{h}: empty grid")
    values[~finite] = np.nan
    minimum = float(np.nanmin(values))
    # A decrease beyond the encoding uncertainty is not evidence of dry weather.
    # Keep unaffected cells, but never publish an entirely unusable grid.
    invalid = values < -bound - 1e-8
    if not (finite & ~invalid).any():
        raise ValueError(f"{field} H+{h}: no valid values within packing bounds")
    values[invalid] = np.nan
    negative = values < 0
    values[negative] = 0
    return values, {"packing_bound_mm": round(bound, 10), "minimum_mm": round(minimum, 10),
                    "negative_corrected": int(negative.sum()), "outside_bound": int(invalid.sum()),
                    "missing": int((~finite | invalid).sum())}

def identify(g):
    s=str(get(g,"shortName",""));typ=get(g,"typeOfLevel");lev=get(g,"level");u=str(get(g,"units",""));st=get(g,"stepType")
    if typ=="isobaricInhPa":
        if lev==500 and s in ("z","gh","hgt"):
            return ("z500",1/9.80665 if s=="z" else 1,0) if ("s" in u or s!="z") else None
        if lev in (500,850) and s in ("t","tmp") and u=="K":return ("t"+str(lev),1,-273.15)
    if typ=="heightAboveGround" and lev==2 and s in ("t","2t","t2m") and u=="K" and st=="instant":return ("t2",1,-273.15)
    if typ=="meanSea" and s in ("prmsl","msl") and u=="Pa":return ("pressure",.01,0)
    if s=="sp" and u=="Pa":return ("surfacepressure",.01,0)
    if s in ("tcc","tcdc","lcc","mcc","hcc"):
        if st != "instant" or u not in ("%","(0 - 1)","1","Proportion"):return None
        return ({"tcc":"cloud","tcdc":"cloud","lcc":"lowcloud","mcc":"midcloud","hcc":"highcloud"}[s],1 if u=="%" else 100,0)
    if s in ("10fg","10fg3","gust","max_i10fg","i10fg") and u in ("m s**-1","m s-1","m/s"):return ("gust",3.6,0)
    if s in ("10u","u10") and typ=="heightAboveGround" and lev==10 and u in ("m s**-1","m s-1","m/s"):return ("u10",1,0)
    if s in ("10v","v10") and typ=="heightAboveGround" and lev==10 and u in ("m s**-1","m s-1","m/s"):return ("v10",1,0)
    if s in ("cape","CAPE_INS","mucape") and ("J" in u or "m**2 s**-2" in u):return ("cape",1,0)
    if s in ("tp","apcp","tirf","tsnowp","sf") and st=="accum":
        scale=1000 if u=="m" or (s=="sf" and u=="m of water equivalent") else 1 if u in ("kg m**-2","kg m-2","mm") else None
        if scale is not None:return ({"tirf":"liquid","tsnowp":"snowwe","sf":"snowwe"}.get(s,"rain"),scale,0)
    return None

class Decoder:
    def __init__(self,model,run,steps):
        self.model=model;self.run=run;self.steps=steps;self.res,self.zones,*_=MODEL[model]
        self.grids={};self.indices={};self.data={z:{} for z in self.zones};self.acc={}
        self.acc_errors={}
        self.gust_hours = {}
    def setup(self,g):
        if get(g,"gridType")!="regular_ll":raise ValueError("Not a regular lat/lon grid")
        dx=float(get(g,"iDirectionIncrementInDegrees"));dy=float(get(g,"jDirectionIncrementInDegrees"))
        if not np.allclose([dx,dy],self.res,atol=1e-6):raise ValueError("Unexpected grid spacing")
        signature=tuple(get(g,k) for k in ("Ni","Nj","latitudeOfFirstGridPointInDegrees","longitudeOfFirstGridPointInDegrees","latitudeOfLastGridPointInDegrees","longitudeOfLastGridPointInDegrees","scanningMode"))
        if signature in self.indices:return self.indices[signature]
        ends = np.asarray(signature[2:6], dtype=float)
        if not np.allclose(ends, np.rint(ends / self.res) * self.res, atol=1e-6, rtol=0):
            raise ValueError("Unexpected grid origin")
        lat=np.rint(codes_get_array(g,"latitudes")/self.res).astype(np.int32)
        lon=np.rint(((codes_get_array(g,"longitudes")+180)%360-180)/self.res).astype(np.int32)
        result={}
        for zone in self.zones:
            b=([28,-32,72,42] if self.model=="arpege" else [28,-65,72,48]) if zone=="europe" else ZONES[zone];south,west=np.floor(np.array(b[:2])/self.res+1e-6).astype(int);north,east=np.ceil(np.array(b[2:])/self.res-1e-6).astype(int)
            mask=(lat>=south)&(lat<=north)&(lon>=west)&(lon<=east)
            ix=np.flatnonzero(mask);ny,nx=north-south+1,east-west+1
            if len(ix)!=nx*ny:raise ValueError(f"{zone}: incomplete crop ({len(ix)} != {nx*ny})")
            ix=ix[np.lexsort((lon[ix],-lat[ix]))]
            if not np.array_equal(lat[ix],np.repeat(np.arange(north,south-1,-1),nx)) or not np.array_equal(lon[ix],np.tile(np.arange(west,east+1),ny)):raise ValueError("Invalid rectangular native grid")
            grid={"b":[round(float(i*self.res),6) for i in [south,west,north,east]],"nx":int(nx),"ny":int(ny)}
            if zone in self.grids and self.grids[zone]!=grid:raise ValueError("Inconsistent grids")
            self.grids[zone]=grid;result[zone]=ix
        self.indices[signature]=result;return result
    def read(self,f):
        while True:
            g=codes_grib_new_from_file(f)
            if g is None:break
            try:
                ident=identify(g)
                if ident is None:continue
                k,scale,offset=ident
                if get(g,"stepUnits") not in (1,"h"):continue
                h = check_time(g, self.run)
                if h not in self.steps:continue
                if k == "gust" and get(g, "stepType") == "max":
                    start = int(get(g, "startStep", -1))
                    if 0 <= start < h:
                        self.gust_hours[h] = h - start
                ifs_acc = self.model == "ifs" and k in ("rain", "snowwe")
                if ifs_acc:
                    if h == 0:continue
                    start = int(get(g, "startStep", -1))
                    if not 0 <= start < h:
                        raise ValueError(f"{k} H+{h}: invalid accumulation start {start}")
                    error = float(codes_get(g, "packingError")) * scale
                    if not np.isfinite(error) or error < 0:
                        raise ValueError(f"{k} H+{h}: invalid packing error")
                    self.acc_errors[k, start, h] = error
                ix=self.setup(g);raw=grid_values(g)
                for zone,idx in ix.items():
                    val=raw[idx] if ifs_acc else raw[idx].astype(np.float32)
                    val[(~np.isfinite(val))|(np.abs(val)>1e8)]=np.nan;val=val*scale+offset
                    if k in ("rain","liquid","snowwe"):
                        start=int(get(g,"startStep",-1))
                        if start<0 or h<=start:continue
                        self.acc.setdefault((zone,k),{})[(start,h)]=val
                    else:self.data[zone].setdefault(k,{})[h]=val
                print(self.model,k,h,flush=True)
            finally:codes_release(g)
    def ifs_intervals(self, zone, field):
        series = self.acc.get((zone, field), {})
        for prev, h in zip(self.steps, self.steps[1:]):
            try:
                values, quality = ifs_interval(series, self.acc_errors, field, prev, h)
            except ValueError as exc:
                raise ValueError(f"{zone}: {exc}") from exc
            if quality["negative_corrected"] or quality["missing"]:
                print("IFS", zone, field, f"H+{h}", quality, flush=True)
            yield h, h - prev, values, quality

    def finish(self):
        if self.model == "ifs":
            # The legacy native branch is sampled every 6 hours.
            for zone in self.zones:
                self.data[zone]["rain"] = {h: v for h, _, v, _ in self.ifs_intervals(zone, "rain")}
                self.data[zone]["rain_hours"] = self.steps[1] - self.steps[0]
        for (zone,k),series in self.acc.items():
            if self.model == "ifs":continue
            dest=self.data[zone].setdefault(k,{})
            # Prefer a homogeneous 3h accumulation, then 1h direct if available.
            for duration in (3,1):
                out={}
                for h in self.steps:
                    if h<duration:continue
                    if (h-duration,h) in series:v=series[h-duration,h]
                    elif (0,h) in series and (h==duration or (0,h-duration) in series):
                        v=series[0,h] if h==duration else series[0,h]-series[0,h-duration]
                    else:continue
                    if np.any(v < -.05):continue
                    out[h]=np.maximum(v,0)
                if len(out)>=3:
                    dest.update(out);self.data[zone][k+"_hours"]=duration;break
        out=pathlib.Path("output");out.mkdir(exist_ok=True)
        published = {}
        for zone,d in self.data.items():
            published[zone] = {}
            if "u10" in d and "v10" in d:
                d["wind"]={h:np.hypot(u,d["v10"][h])*3.6 for h,u in d["u10"].items() if h in d["v10"]}
            core=("t2",) if self.model in ("hd","arome") else ("z500","pressure","t500","t850","t2")
            for k in core:
                missing = [h for h in self.steps if h not in d.get(k, {}) or not np.isfinite(d[k][h]).any()]
                if missing:
                    raise RuntimeError(f"{zone}: decoder missing required {k} at {missing}")
            for k in FIELDS:
                if k=="t500":continue
                keys=["z500","pressure","t500"] if k=="z500" else ["wind","u10","v10"] if k=="wind" else [k]
                leads=sorted(set.intersection(*(set(d.get(p,{})) for p in keys)))
                leads = [h for h in leads if all(np.isfinite(d[p][h]).any() for p in keys)]
                if len(leads)<3:continue
                def encode(a):
                    return [round(float(x),2) if np.isfinite(x) else None for x in a]
                row={"run":int(self.run.timestamp()),"times":[int((self.run+dt.timedelta(hours=h)).timestamp()) for h in leads],"grid":self.grids[zone],"resolution":self.res,"fields":{p:[encode(d[p][h]) for h in leads] for p in keys}}
                if k+"_hours" in d:row["accumulation_hours"]=d[k+"_hours"]
                if k == "gust":
                    row["gust_hours"] = [self.gust_hours.get(h) for h in leads]
                if self.model=="ifs" and k=="cape":row["parameter_label"]="CAPE la plus instable (MUCAPE)"
                path=out/f"{self.model}-{zone}-{k}.json"
                if zone=="europe":
                    path=path.with_suffix(".json.gz")
                    with gzip.open(path,"wt",compresslevel=5) as f:json.dump(row,f,separators=(",",":"),allow_nan=False)
                else:path.write_text(json.dumps(row,separators=(",",":"),allow_nan=False))
                if path.stat().st_size>95_000_000:raise ValueError("GitHub file size limit")
                published[zone][k] = row["times"]
                print("Published candidate",path,len(leads),row["grid"],flush=True)
        write_publication(out, self.model, self.run, published)

def resources(model):
    """Merge both catalogues by exact cycle and package. Slugs can be aliases."""
    _, _, slugs, prefix, packages = MODEL[model]
    pattern = re.compile(re.escape(prefix) +
        r"__(SP1|SP2|IP1)__(\d{2,3})H(?:(\d{2,3})H)?__(\d{4}-\d{2}-\d{2}T\d{2}:00:00Z)\.grib2", re.I)
    groups = {}
    issues = []
    for slug in slugs:
        try:
            r = S.get("https://www.data.gouv.fr/api/1/datasets/" + slug + "/", timeout=30)
            if r.status_code == 429:
                issues.append(f"{slug} HTTP 429")
                break  # both aliases have the same provider
            r.raise_for_status()
            doc = r.json()
            if not isinstance(doc, dict) or not isinstance(doc.get("resources"), list):
                raise ValueError("unexpected catalogue format")
            if doc.get("id", DATASET_IDS[model]) != DATASET_IDS[model]:
                raise ValueError("unexpected dataset id")
        except (requests.RequestException, ValueError) as exc:
            issues.append(f"{slug} {exc}")
            continue
        matched = 0
        for item in doc["resources"]:
            if not isinstance(item, dict):
                continue
            url = item.get("url")
            if not isinstance(url, str) or not url.startswith("https://"):
                continue
            filename = unquote(urlsplit(url).path.rsplit("/", 1)[-1])
            match = pattern.fullmatch(str(item.get("title", "")).strip())
            if not match or (filename.lower().endswith(".grib2") and filename.lower() != match[0].lower()):
                continue
            pack, start, end, stamp = match.groups()
            pack, start, end, stamp = pack.upper(), int(start), int(end or start), stamp.upper()
            if pack not in packages or not 0 <= start <= end <= (102 if model == "arpege" else 51):
                continue
            try:
                dt.datetime.fromisoformat(stamp.replace("Z", "+00:00"))
            except ValueError:
                continue
            groups.setdefault(stamp, {}).setdefault((pack, start, end), url)
            matched += 1
        if not matched:
            issues.append(f"{slug} no matching {prefix} resources (format or empty catalogue)")
    if issues:
        print("Catalogue", model, *issues, flush=True)
    if not groups:
        raise RuntimeError(f"{model}: " + " / ".join(issues))
    return groups


def missing_packages(model, files, steps):
    missing = {}
    for pack in REQUIRED[model]:
        gaps = [h for h in steps if not any(p == pack and a <= h <= b for p, a, b in files)]
        if gaps:
            missing[pack] = gaps
    return missing


def check_grib_stream(f):
    """Inspect every GRIB2 envelope before ecCodes can silently skip damaged bytes."""
    size = f.seek(0, 2)
    if not size:
        raise ValueError("Empty GRIB2 file")
    pos = 0
    while pos < size:
        f.seek(pos)
        header = f.read(16)
        length = int.from_bytes(header[8:16], "big")
        if (len(header) != 16 or header[:4] != b"GRIB" or header[7] != 2 or
                length < 20 or pos + length > size):
            raise ValueError(f"Invalid GRIB2 at byte {pos}")
        pos += length
        f.seek(pos - 4)
        if f.read(4) != b"7777":
            raise ValueError("Truncated GRIB2 file")
    f.seek(0)


@contextmanager
def package_file(url):
    with tempfile.TemporaryFile() as f:
        with S.get(url, stream=True, timeout=(20, 180)) as r:
            r.raise_for_status()
            if r.status_code != 200:
                raise ValueError(f"Unexpected HTTP {r.status_code} for GRIB2")
            for chunk in r.iter_content(1024 * 1024):
                f.write(chunk)
            length = r.headers.get("Content-Length")
            if length and not r.headers.get("Content-Encoding") and int(length) != f.tell():
                raise ValueError("GRIB2 length mismatch")
        check_grib_stream(f)
        yield f


def decode_packages(model, run, steps, files):
    """Commit a package only after the entire file has decoded with a single run/grid."""
    decoder = Decoder(model, run, steps)
    successful = []
    for (pack, start, end), url in sorted(files.items()):
        selected = [h for h in steps if start <= h <= end]
        if not selected or pack not in MODEL[model][4]:
            continue
        print("Download", model, run, pack, start, end, flush=True)
        # Keep a reusable grid index, but isolate values from a damaged optional file.
        part = Decoder(model, run, selected)
        part.indices = decoder.indices.copy()
        part.grids = decoder.grids.copy()
        try:
            with package_file(url) as f:
                part.read(f)
        except Exception as exc:
            if pack in REQUIRED[model]:
                raise RuntimeError(f"{model} {run} required {pack} H+{start}–{end}: {exc}") from exc
            print("Optional package failed", pack, start, end, exc, flush=True)
            continue
        decoder.grids = part.grids
        decoder.indices = part.indices
        decoder.gust_hours.update(part.gust_hours)
        for zone, fields in part.data.items():
            for field, values in fields.items():
                decoder.data[zone].setdefault(field, {}).update(values)
        for key, series in part.acc.items():
            decoder.acc.setdefault(key, {}).update(series)
        successful.append((pack, start, end))
    return decoder, successful


def french(model):
    grouped = resources(model)
    now = dt.datetime.now(UTC)
    steps = list(range(0, 25, 3))
    issues = []
    for stamp, files in sorted(grouped.items(), reverse=True):
        run = dt.datetime.fromisoformat(stamp.replace("Z", "+00:00"))
        if not dt.timedelta(0) <= now - run < dt.timedelta(hours=24):
            issues.append(f"{stamp} age {now - run}")
            continue
        missing = missing_packages(model, files, steps)
        if missing:
            issues.append(f"{stamp} missing {missing}")
            continue
        decoder, _ = decode_packages(model, run, steps, files)
        decoder.finish()
        return
    raise RuntimeError(f"{model}: No complete recent public package set: " + " / ".join(issues))


def ifs():
    from ecmwf.opendata import Client
    client=Client(source="ecmwf",model="ifs",resol="0p1")
    steps=list(range(0,49,6))
    run=client.latest(type="fc",step=48,param="msl",levtype="sfc").replace(tzinfo=UTC)
    if not dt.timedelta(0) <= dt.datetime.now(UTC)-run <= dt.timedelta(hours=36):
        raise RuntimeError("IFS run outside acceptable age")
    decoder=Decoder("ifs",run,steps)
    # Mandatory fields first, then optional parameters separately.
    with tempfile.TemporaryDirectory() as td:
        for lev,params,levels in [("pl",["gh","t"],[500,850]),("sfc",["2t","msl","tcc","tp","10u","10v"],None),("sfc",["10fg","mucape"],None)]:
            p=pathlib.Path(td)/"fields.grib2"
            request=dict(date=run.strftime("%Y%m%d"),time=run.hour,type="fc",step=steps,levtype=lev,param=params,target=str(p))
            if levels:request["levelist"]=levels
            try:
                client.retrieve(**request)
                with p.open("rb") as f:decoder.read(f)
            except Exception:
                if "2t" in params or lev=="pl":raise
                print("Optional IFS fields unavailable",flush=True)
            finally:p.unlink(missing_ok=True)
    decoder.finish()
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("model",choices=MODEL);a=p.parse_args()
    if a.model=="ifs":ifs()
    else:french(a.model)
