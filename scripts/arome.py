"""AROME HD, public Météo-France hourly packages, native 0.01° Nice crop."""
import datetime as dt
import json
import pathlib
import re
import tempfile
import numpy as np
import requests
from eccodes import codes_grib_new_from_file, codes_get, codes_get_array, codes_release

UTC=dt.timezone.utc
B=[43.3,6.35,44.55,8.05]
S=requests.Session()
S.headers["User-Agent"]="MeteoAtlas/1.4 (Geounice/meteo-atlas)"
API="https://www.data.gouv.fr/api/1/datasets/"
PAT=re.compile(r"arome__001__SP1__(\d{2,3})H__(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z)\.grib2",re.I)

def resources():
    for slug in ("donnees-arome-resolution-0-01deg","paquets-arome-resolution-0-01deg"):
        r=S.get(API+slug+"/",timeout=30)
        if r.ok:
            d=r.json()
            found={}
            for res in d.get("resources",[]):
                m=PAT.search(res.get("title",""))
                if m and res.get("url"):
                    found.setdefault(m.group(2),{})[int(m.group(1))]=res["url"]
            if found:return found
    raise RuntimeError("No matching AROME HD SP1 resources")

def crop(g):
    lat=np.rint(codes_get_array(g,"latitudes")*100).astype(np.int32)
    lon=np.rint(((codes_get_array(g,"longitudes")+180)%360-180)*100).astype(np.int32)
    a,b,c,d=map(lambda x:round(x*100),B)
    mask=(lat>=a)&(lat<=c)&(lon>=b)&(lon<=d)
    yy,xx=lat[mask],lon[mask]
    val=codes_get_array(g,"values")[mask].astype(float)
    nx,ny=d-b+1,c-a+1
    if len(val)!=nx*ny or len(np.unique(xx))!=nx or len(np.unique(yy))!=ny:
        raise ValueError("Incomplete native grid")
    val[(np.abs(val)>1e8)|(~np.isfinite(val))]=np.nan
    ordered=val[np.lexsort((xx,-yy))]
    return {"b":B,"nx":nx,"ny":ny},[round(float(v-273.15),2) if np.isfinite(v) else None for v in ordered]

def download(url):
    with tempfile.TemporaryFile() as f:
        with S.get(url,stream=True,timeout=(20,180)) as r:
            r.raise_for_status()
            for chunk in r.iter_content(1024*1024):f.write(chunk)
        f.seek(0)
        if f.read(4)!=b"GRIB":raise ValueError("Not a GRIB2 file")
        f.seek(0)
        while True:
            g=codes_grib_new_from_file(f)
            if g is None:break
            try:
                if codes_get(g,"shortName") in ("2t","t","t2m") and codes_get(g,"typeOfLevel")=="heightAboveGround" and codes_get(g,"level")==2:
                    if codes_get(g,"units")!="K":raise ValueError("Unexpected temperature unit")
                    return crop(g)
            finally:codes_release(g)
    raise ValueError("2m temperature unavailable")

def main():
    grouped=resources()
    now=dt.datetime.now(UTC)
    for stamp,files in sorted(grouped.items(),reverse=True):
        run=dt.datetime.fromisoformat(stamp.replace("Z","+00:00"))
        if now-run>dt.timedelta(hours=24):continue
        steps=[h for h in range(0,25,3) if h in files]
        if len(steps)<5:continue
        row={"run":int(run.timestamp()),"times":[],"grid":None,"fields":{"t2":[]}}
        for hour in steps:
            try:
                grid,v=download(files[hour])
                if row["grid"] and row["grid"]!=grid:raise ValueError("Grid changed")
                if not any(x is not None for x in v):raise ValueError("Empty crop")
                row["grid"]=grid
                row["times"].append(int((run+dt.timedelta(hours=hour)).timestamp()))
                row["fields"]["t2"].append(v)
                print("AROME HD",stamp,hour,grid,flush=True)
            except Exception as e:print("Missing lead",hour,e,flush=True)
        if len(row["times"])>=5:
            p=pathlib.Path("output");p.mkdir(exist_ok=True)
            (p/"hd-nice.json").write_text(json.dumps(row,separators=(",",":"),allow_nan=False))
            return
    raise RuntimeError("No recent sufficiently complete AROME HD run; preserve previous data")

if __name__=="__main__":main()
