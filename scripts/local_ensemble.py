"""Publish one explicitly identified IFS ensemble run for local precipitation.
50 perturbed members, 0.25 degree native grid, interval totals in mm.
No concatenation of runs. No hourly interpolation on the server."""
import datetime as dt
import gzip
import json
import pathlib
import tempfile
import numpy as np
import requests
from eccodes import codes_grib_new_from_file, codes_get, codes_get_array, codes_release
from ecmwf.opendata import Client
UTC=dt.timezone.utc
ROOT="https://raw.githubusercontent.com/Geounice/meteo-atlas/runs-ifs-local/"
B=[43.0,6.0,44.75,8.25]
MEMBERS=tuple(range(1,51))
OUT=pathlib.Path("output")
def candidates():
    now=dt.datetime.now(UTC)
    for lag in range(3):
        for hour in (18,12,6,0):
            r=(now-dt.timedelta(days=lag)).replace(hour=hour,minute=0,second=0,microsecond=0)
            if r<=now:yield r
def steps_for(run):
    # Match the IFS deterministic control coverage for a single-run local forecast.
    return list(range(3,145,3))+list(range(150,361,6)) if run.hour in (0,12) else list(range(3,91,3))
def old_run():
    try:
        r=requests.get(ROOT+"manifest.json",timeout=15)
        if r.ok:return int(r.json()["run"])
    except Exception:pass
    return 0
def read_step(file,run,h,cache):
    out={}
    with open(file,"rb") as f:
        while True:
            g=codes_grib_new_from_file(f)
            if g is None:break
            try:
                if codes_get(g,"shortName")!="tp" or codes_get(g,"stepType")!="accum":continue
                if int(codes_get(g,"dataDate"))!=int(run.strftime("%Y%m%d")) or int(codes_get(g,"dataTime"))!=run.hour*100:raise ValueError("Mixed run")
                if int(codes_get(g,"endStep"))!=h:raise ValueError("Wrong lead")
                n=int(codes_get(g,"perturbationNumber"))
                if n not in MEMBERS:continue
                start=int(codes_get(g,"startStep"))
                if not 0<=start<h:raise ValueError("Invalid accumulation")
                sig=tuple(codes_get(g,k) for k in ("Ni","Nj","latitudeOfFirstGridPointInDegrees","longitudeOfFirstGridPointInDegrees","scanningMode"))
                if sig not in cache:
                    lat=np.round(codes_get_array(g,"latitudes"),4)
                    lon=np.round((codes_get_array(g,"longitudes")+180)%360-180,4)
                    ix=np.flatnonzero((lat>=B[0])&(lat<=B[2])&(lon>=B[1])&(lon<=B[3]))
                    ix=ix[np.lexsort((lon[ix],-lat[ix]))]
                    nx=int(round((B[3]-B[1])*4))+1;ny=int(round((B[2]-B[0])*4))+1
                    if len(ix)!=nx*ny:raise ValueError("Incomplete crop")
                    if not np.allclose(lat[ix],np.repeat(np.linspace(B[2],B[0],ny),nx)) or not np.allclose(lon[ix],np.tile(np.linspace(B[1],B[3],nx),ny)):raise ValueError("Grid mismatch")
                    cache[sig]=ix
                a=codes_get_array(g,"values")[cache[sig]].astype(np.float64)
                units=str(codes_get(g,"units"))
                if units=="m":a*=1000
                elif "kg" not in units:raise ValueError("Unknown precip units "+units)
                if not np.all(np.isfinite(a)) or np.any(a<-.01) or np.any(a>1e5):raise ValueError("Invalid values")
                if n in out:raise ValueError("Duplicate member")
                out[n]=(start,a)
            finally:codes_release(g)
    if set(out)!=set(MEMBERS):raise ValueError(f"Only {len(out)} members")
    return out
def incremental(current,previous,prev_h):
    rows=[]
    for n in MEMBERS:
        start,a=current[n]
        if start==prev_h:v=a
        elif n in previous and previous[n][0]==start:v=a-previous[n][1]
        else:raise ValueError("Cannot derive exact precipitation interval")
        if np.any(v<-.05):raise ValueError("Accumulation decreases")
        rows.append(np.round(np.maximum(v,0),3).tolist())
    return rows
def main():
    old=old_run();client=Client(source="ecmwf",model="ifs",resol="0p25")
    with tempfile.TemporaryDirectory() as td:
        target=pathlib.Path(td)/"tp.grib2"
        run=None
        for candidate in candidates():
            if int(candidate.timestamp())<=old:
                print("Published run is already current",flush=True);return
            steps=steps_for(candidate)
            try:
                client.retrieve(date=candidate.strftime("%Y%m%d"),time=candidate.hour,stream="enfo",type="pf",levtype="sfc",param="tp",number=[1],step=steps[-1],target=str(target))
                run=candidate;break
            except Exception as e:print("Run not yet available",candidate,e,flush=True)
            finally:target.unlink(missing_ok=True)
        if run is None:return
        cache={};previous={};prev_h=0;intervals=[]
        for h in steps_for(run):
            client.retrieve(date=run.strftime("%Y%m%d"),time=run.hour,stream="enfo",type="pf",levtype="sfc",param="tp",number=list(MEMBERS),step=h,target=str(target))
            current=read_step(target,run,h,cache)
            target.unlink()
            intervals.append({"start":prev_h,"end":h,"values":incremental(current,previous,prev_h)})
            previous=current;prev_h=h
            print(run,h,"50 members",flush=True)
        stamp=int(run.timestamp());grid={"b":B,"nx":10,"ny":8}
        OUT.mkdir(exist_ok=True)
        path=f"{stamp}.json.gz"
        data={"version":1,"run":stamp,"grid":grid,"members":list(MEMBERS),"intervals":intervals}
        with gzip.open(OUT/path,"wt",compresslevel=5) as f:json.dump(data,f,separators=(",",":"),allow_nan=False)
        (OUT/"manifest.json").write_text(json.dumps({"version":1,"run":stamp,"path":path,"lastHour":prev_h,"members":50,"resolution":.25}))
        print("Validated single IFS ensemble run",run,prev_h,flush=True)
if __name__=="__main__":main()
