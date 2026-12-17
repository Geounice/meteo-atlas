"""Maximum public forecast horizons, separate UTC cycles, lazy per-lead grids.
Values are rounded to the previous publication precision (0.01), then encoded
as little-endian int32 row deltas and gzip. No spatial thinning."""
import datetime as dt, gzip, json, pathlib, tempfile, time, sys
import numpy as np
import requests
import gfs
import native_models as nm
UTC=dt.timezone.utc
ROOT="https://raw.githubusercontent.com/Geounice/meteo-atlas"
OUT=pathlib.Path("output")
NULL=-2147483648
def previous(model,cycle):
    try:
        r=requests.get(f"{ROOT}/runs-{model}-{cycle}/manifest.json",timeout=15)
        if r.ok:return r.json()
    except Exception:pass
    return {}
def plan(model,cycle):
    if model=="gfs":return list(range(0,121,3))+list(range(126,385,6))
    if model=="ifs":return list(range(0,145,3))+list(range(150,361,6)) if cycle in (0,12) else list(range(0,91,3))
    if model=="arpege":return list(range(103))
    return list(range(52))

def validate_ifs_precipitation(manifest, run, require_snow=False):
    """Validate exact endpoints and interval lengths, independently for each grid."""
    steps = plan("ifs", run.hour)
    stamp = int(run.timestamp())
    if (manifest.get("version") != 1 or manifest.get("model") != "ifs"
            or manifest.get("run") != stamp or manifest.get("target_hours") != steps[-1]
            or set(manifest.get("zones", {})) != {"france", "europe"}):
        raise ValueError("IFS precipitation run, horizon or zones mismatch")
    expected = {h: h - prev for prev, h in zip(steps, steps[1:])}
    for zone, data in manifest["zones"].items():
        for field in (("rain", "snowwe") if require_snow else ("rain",)):
            entry = data.get("fields", {}).get(field, {})
            if entry.get("keys") != [field] or not data.get("grid"):
                raise ValueError(f"{zone}: missing IFS {field} or grid")
            seen = set()
            for row in entry.get("leads", []):
                h = row.get("h")
                if (type(h) is not int or h not in expected or h in seen
                        or row.get("hours") != expected[h]
                        or row.get("path") != f"{stamp}/{zone}/{field}/{h:03d}.bin.gz"):
                    raise ValueError(f"{zone}: invalid or duplicate IFS {field} lead {row}")
                seen.add(h)
            if seen != set(expected):
                raise ValueError(f"{zone}: missing IFS {field} leads {sorted(set(expected) - seen)}")

def candidates(cycle):
    now=dt.datetime.now(UTC)
    hours={"auto":(0,6,12,18),"long":(0,12),"short":(6,18)}[cycle]
    for lag in range(3):
        for hour in reversed(hours):
            run=(now-dt.timedelta(days=lag)).replace(hour=hour,minute=0,second=0,microsecond=0)
            if run<=now:yield run
class Publisher:
    def __init__(self,model,run,target):
        self.model=model;self.run=run;self.target=target
        self.manifest={"version":1,"model":model,"run":int(run.timestamp()),"target_hours":target,"zones":{}}
    def add(self,zone,field,grid,h,arrays,duration=None):
        keys=list(arrays);n=grid["nx"]*grid["ny"]
        path=f"{int(self.run.timestamp())}/{zone}/{field}/{h:03d}.bin.gz"
        dest=OUT/path;dest.parent.mkdir(parents=True,exist_ok=True)
        with gzip.open(dest,"wb",compresslevel=5) as f:
            for a in arrays.values():
                a=np.asarray(a,dtype=np.float64).reshape(-1)
                if len(a)!=n:raise ValueError("Invalid field shape")
                q=np.full(n,NULL,dtype="<i4");ok=np.isfinite(a)
                q[ok]=np.rint(a[ok]*100).astype("<i4")
                q=q.reshape(grid["ny"],grid["nx"])
                delta=q.copy();delta[:,1:]=q[:,1:]-q[:,:-1]
                f.write(delta.tobytes(order="C"))
        z=self.manifest["zones"].setdefault(zone,{"grid":grid,"fields":{}})
        if z["grid"]!=grid:raise ValueError("Mixed grids")
        entry=z["fields"].setdefault(field,{"keys":keys,"leads":[]})
        if entry["keys"]!=keys:raise ValueError("Mixed fields")
        row={"h":int(h),"path":path}
        if duration:row["hours"]=int(duration)
        entry["leads"].append(row)
        return row
    def finish(self,old):
        core=("t2",) if self.model in ("arome","hd") else ("z500","pressure","t850","t2")
        for zone,z in self.manifest["zones"].items():
            for k,entry in z["fields"].items():
                entry["leads"].sort(key=lambda x:x["h"])
            if not all(len(z["fields"].get(k,{}).get("leads",[]))>=3 for k in core):raise ValueError(f"{zone}: missing core")
        expected={"nice"} if self.model in ("arome","hd") else {"europe","france"}
        if set(self.manifest["zones"])!=expected:raise ValueError("Incomplete zones")
        if self.model=="ifs":validate_ifs_precipitation(self.manifest, self.run, require_snow=True)
        if self.model in ("gfs","ifs"):
            for z in self.manifest["zones"].values():
                for k in core:
                    hs={x["h"] for x in z["fields"][k]["leads"]}
                    if self.target not in hs or len(hs)<.8*len(plan(self.model,self.run.hour)):raise ValueError("Incomplete long horizon")
        # Never replace a complete run with a partial retry of that same run.
        if old.get("run")==self.manifest["run"]:
            for zone,z in old.get("zones",{}).items():
                for k,e in z["fields"].items():
                    newer=self.manifest["zones"].get(zone,{}).get("fields",{}).get(k,{}).get("leads",[])
                    if not set(x["h"] for x in e["leads"]).issubset(x["h"] for x in newer):raise ValueError("Retry would remove existing leads")
        OUT.mkdir(exist_ok=True)
        (OUT/"manifest.json").write_text(json.dumps(self.manifest,separators=(",",":")))
        print("Validated",self.model,self.run,[(z,max(x["h"] for x in v["fields"]["t2"]["leads"])) for z,v in self.manifest["zones"].items()],flush=True)
def ready(old,run,steps,model=None):
    if old.get("run",0)>int(run.timestamp()):return True
    if old.get("run")!=int(run.timestamp()):return False
    if (model or old.get("model"))=="ifs":
        try:
            validate_ifs_precipitation(old, run, require_snow=True)
        except ValueError as exc:
            print("Retry incomplete IFS forecast:", exc, flush=True)
            return False
    return bool(old.get("zones")) and all(max((x["h"] for x in z["fields"].get("t2",{}).get("leads",[])),default=-1)>=steps[-1] for z in old["zones"].values())
def fields_from_decoder(dec,pub):
    for zone,d in dec.data.items():
        grid=dec.grids.get(zone)
        if not grid:continue
        if "u10" in d and "v10" in d:d["wind"]={h:np.hypot(u,d["v10"][h])*3.6 for h,u in d["u10"].items() if h in d["v10"]}
        for k in nm.FIELDS:
            if k in ("t500","rain","liquid","snowwe"):continue
            keys=["z500","pressure","t500"] if k=="z500" else ["wind","u10","v10"] if k=="wind" else [k]
            for h in sorted(set.intersection(*(set(d.get(p,{})) for p in keys))):
                pub.add(zone,k,grid,h,{p:d[p][h] for p in keys})
        if dec.model == "ifs":
            for k in ("rain", "snowwe"):
                for h, hours, values, quality in dec.ifs_intervals(zone, k):
                    row = pub.add(zone, k, grid, h, {k: values}, hours)
                    row["quality"] = quality
            continue
        for k in ("rain","liquid","snowwe"):
            series=dec.acc.get((zone,k),{})
            if not series:continue
            ends=sorted(set(h for _,h in series))
            for h in ends:
                if h<=0:continue
                # Choose a genuine interval, preferring the previous available endpoint.
                prev=max((p for p in ends if p<h),default=0);duration=h-prev
                v=None
                if (prev,h) in series:v=series[prev,h]
                else:
                    for start in sorted((a for a,b in series if b==h and a<prev),reverse=True):
                        if (start,prev) in series:
                            v=series[start,h]-series[start,prev];break
                if v is None:
                    direct=sorted(a for a,b in series if b==h)
                    if direct:
                        start=direct[-1];duration=h-start;v=series[start,h]
                if v is not None and not np.any(v < -.05):pub.add(zone,k,grid,h,{k:np.maximum(v,0)},duration)
def french(model,cycle,old):
    steps=plan(model,0);groups=nm.resources(model)
    packs=nm.MODEL[model][4];required=["SP1","IP1"] if model=="arpege" else ["SP1"]
    for stamp,files in sorted(groups.items(),reverse=True):
        run=dt.datetime.fromisoformat(stamp.replace("Z","+00:00"))
        if not dt.timedelta(0)<=dt.datetime.now(UTC)-run<=dt.timedelta(hours=48):continue
        if old.get("run",0)>int(run.timestamp()):return
        avail=[h for h in steps if all(any(p==pack and start<=h<=end for p,start,end in files) for pack in required)]
        if len(avail)<3:continue
        signature=";".join(f"{p}:{a}:{b}" for p,a,b in sorted(files) if p in packs)
        if old.get("run")==int(run.timestamp()) and old.get("package_signature")==signature:return
        # A partial new cycle is usable; subsequent schedules fill the remaining leads.
        dec=nm.Decoder(model,run,avail)
        for (pack,start,end),url in sorted(files.items()):
            if pack not in packs or not any(start<=h<=end for h in avail):continue
            try:
                print("Download",model,stamp,pack,start,end,flush=True)
                with tempfile.TemporaryFile() as f:
                    with nm.S.get(url,stream=True,timeout=(20,180)) as r:
                        r.raise_for_status()
                        for chunk in r.iter_content(1024*1024):f.write(chunk)
                    f.seek(0)
                    if f.read(4)!=b"GRIB":raise ValueError("Not GRIB")
                    f.seek(0);dec.read(f)
            except Exception as e:
                if pack in required:raise
                print("Optional package failed",pack,e,flush=True)
        pub=Publisher(model,run,steps[-1]);pub.manifest["package_signature"]=signature;fields_from_decoder(dec,pub);pub.finish(old);return
    print("No public package for cycle",model,cycle,flush=True)
def recover_ifs_fields(dec, batch, target):
    """Request only missing messages. A successful retrieval can omit indices."""
    from ecmwf.opendata import Client
    for param, field in (("tp", "rain"), ("sf", "snowwe"), ("10fg3", "gust")):
        for source in (("ecmwf",) if field == "gust" else ("google", "aws")):
            if field == "gust":
                # Some IFS files name the 3-hour gust 10fg3 instead of 10fg.
                missing = [h for h in batch if 0 < h <= 144 and h not in dec.data["europe"].get(field, {})]
            else:
                available = set.intersection(*(
                    {h for _, h in dec.acc.get((z, field), {})} for z in dec.zones))
                missing = [h for h in batch if h > 0 and h not in available]
            if not missing:
                break
            print("Retry IFS", param, missing, source, flush=True)
            try:
                Client(source=source, model="ifs", resol="0p1").retrieve(
                    date=dec.run.strftime("%Y%m%d"), time=dec.run.hour, type="fc",
                    step=missing, levtype="sfc", param=param, target=str(target))
            except Exception as exc:
                print("IFS retry unavailable", source, param, missing, exc, flush=True)
                target.unlink(missing_ok=True)
                continue
            with target.open("rb") as f:
                dec.read(f)
            target.unlink()

def ifs(cycle,old):
    from ecmwf.opendata import Client
    client=Client(source="ecmwf",model="ifs",resol="0p1")
    # Require the final forecast file to exist before fetching the expensive full run.
    run=None
    for cand in candidates(cycle):
        steps=plan("ifs",cand.hour)
        if ready(old,cand,steps,"ifs"):return
        try:
            with tempfile.TemporaryDirectory() as td:
                p=pathlib.Path(td)/"probe.grib2"
                client.retrieve(date=cand.strftime("%Y%m%d"),time=cand.hour,type="fc",step=steps[-1],levtype="sfc",param="msl",target=str(p))
            run=cand;break
        except Exception as e:
            if old.get("run") == int(cand.timestamp()):
                raise RuntimeError(f"Unable to repair incomplete IFS run {cand}") from e
            print("Run not complete",cand,e,flush=True)
    if run is None:return
    dec=nm.Decoder("ifs",run,steps)
    with tempfile.TemporaryDirectory() as td:
        for i in range(0,len(steps),6):
            batch=steps[i:i+6]
            for lev,params,levels in [("pl",["gh","t"],[500,850]),("sfc",["2t","msl","tcc","tp","10u","10v"],None),("sfc",["sf"],None),("sfc",["10fg"],None),("sfc",["mucape"],None)]:
                p=pathlib.Path(td)/"fields.grib2"
                req=dict(date=run.strftime("%Y%m%d"),time=run.hour,type="fc",step=batch,levtype=lev,param=params,target=str(p))
                if levels:req["levelist"]=levels
                try:
                    client.retrieve(**req)
                    with p.open("rb") as f:dec.read(f)
                except Exception as e:
                    if lev=="pl" or "2t" in params:raise
                    print("IFS fields unavailable in primary batch",params,e,flush=True)
                finally:p.unlink(missing_ok=True)
            recover_ifs_fields(dec, batch, p)
    pub=Publisher("ifs",run,steps[-1]);pub.manifest["snow_attempted"]=True;fields_from_decoder(dec,pub);pub.finish(old)
def gfs_run(cycle,old):
    steps=plan("gfs",cycle);run=None
    for cand in candidates(cycle):
        if ready(old,cand,steps):return
        try:
            gfs.download(cand,steps[-1]);run=cand;break
        except Exception as e:print("Run not complete",cand,e,flush=True)
    if run is None:return
    pub=Publisher("gfs",run,steps[-1]);zones={"europe":gfs.ZONES["atlantic"],"france":gfs.ZONES["france"]}
    for h in steps:
        time.sleep(11)
        try:
            blob=gfs.download(run,h);decoded=gfs.decode(blob)
            core=("z500","pressure","t500","t850","t2")
            if not all(k in decoded for k in core):raise ValueError("Missing core fields")
            for zone,b in zones.items():
                grid=None;vals={}
                for k,triple in decoded.items():
                    g,v=gfs.crop(triple,b)
                    if grid is not None and grid!=g:raise ValueError("Mixed grids")
                    grid=g;vals[k]=np.asarray([np.nan if x is None else x for x in v])
                for k in ("z500","pressure","t850","t2","cloud","gust","rain","wind"):
                    keys=["z500","pressure","t500"] if k=="z500" else ["wind","u10","v10"] if k=="wind" else [k]
                    if all(p in vals for p in keys):pub.add(zone,k,grid,h,{p:vals[p] for p in keys},6 if k=="rain" else None)
            print("GFS",run,h,flush=True)
        except Exception as e:print("Missing lead",h,e,flush=True)
    pub.finish(old)
def selftest():
    from tempfile import TemporaryDirectory
    global OUT
    with TemporaryDirectory() as tmp:
        OUT=pathlib.Path(tmp)
        p=Publisher("hd",dt.datetime(2026,1,1,tzinfo=UTC),51);grid={"b":[0,0,1,2],"nx":3,"ny":2}
        a=np.array([1.23,np.nan,-2.5,9.12,-4.56,0])
        p.add("nice","t2",grid,0,{"t2":a})
        f=next(OUT.rglob("*.gz"));q=np.frombuffer(gzip.decompress(f.read_bytes()),dtype="<i4").reshape(2,3).cumsum(axis=1,dtype=np.int32).reshape(-1)
        assert np.array_equal(q,[123,NULL,-250,912,-456,0])
        assert plan("gfs",0)[-1]==384 and plan("ifs",12)[-1]==360 and plan("ifs",6)[-1]==90 and plan("arpege",0)[-1]==102
        print("Codec and horizons OK")
if __name__=="__main__":
    if sys.argv[1]=="test":selftest();sys.exit()
    model=sys.argv[1];cycle=sys.argv[2];old=previous(model,cycle)
    if model=="gfs":gfs_run(cycle,old)
    elif model=="ifs":ifs(cycle,old)
    else:french(model,cycle,old)
