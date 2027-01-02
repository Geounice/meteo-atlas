"""Download regional GFS GRIB2, retain the original 0.25 degree grid."""
import datetime as dt
import json
import gzip
import pathlib
import tempfile
import time
import numpy as np
import requests
import native_models as nm
from eccodes import codes_grib_new_from_file, codes_get, codes_get_array, codes_release

UTC=dt.timezone.utc
ZONES={"europe":[36,-16,61,29],"atlantic":[28,-65,72,48],"france":[40,-7,53,13],"nice":[43.3,6.35,44.55,8.05]}
FIELDS=("z500","pressure","t500","t850","t2","cloud","gust","rain","wind","u10","v10")
STEPS=list(range(0,97,3))
URL="https://nomads.ncep.noaa.gov/cgi-bin/filter_gfs_0p25.pl"
SESSION=requests.Session()
SESSION.headers["User-Agent"]="MeteoAtlas/1.6 (personal weather visualization; github.com/Geounice/meteo-atlas)"

def download(run,hour):
    params={"file":f"gfs.t{run:%H}z.pgrb2.0p25.f{hour:03d}","dir":f"/gfs.{run:%Y%m%d}/{run:%H}/atmos","subregion":"","leftlon":-66,"rightlon":49,"toplat":73,"bottomlat":27}
    for v in ("HGT","TMP","PRMSL","TCDC","GUST","APCP","UGRD","VGRD"):
        params["var_"+v]="on"
    for v in ("500_mb","850_mb","2_m_above_ground","10_m_above_ground","mean_sea_level","entire_atmosphere","surface"):
        params["lev_"+v]="on"
    r=SESSION.get(URL,params=params,timeout=(15,100))
    r.raise_for_status()
    if not r.content.startswith(b"GRIB"):
        raise ValueError("NOMADS response is not GRIB")
    return r.content

def key(g):
    s=codes_get(g,"shortName")
    typ=codes_get(g,"typeOfLevel")
    lev=codes_get(g,"level")
    unit=codes_get(g,"units")
    if s in ("gh","hgt") and unit not in ("m","gpm"):return None
    if s in ("t","tmp","2t") and unit!="K":return None
    if s in ("prmsl","msl") and unit!="Pa":return None
    if s in ("tcc","tcdc") and (unit not in ("%","(0 - 1)","1","Proportion")
                                or codes_get(g, "stepType") != "instant"):return None
    if s in ("10u","10v","u10","v10","u","v","gust","10fg") and unit not in ("m s**-1","m s-1","m/s"):return None
    if s in ("gh","hgt") and typ=="isobaricInhPa" and lev==500:return "z500",1,0
    if s in ("t","tmp") and typ=="isobaricInhPa" and lev==500:return "t500",1,-273.15
    if s in ("t","tmp") and typ=="isobaricInhPa" and lev==850:return "t850",1,-273.15
    if s in ("2t","t","tmp") and typ=="heightAboveGround" and lev==2:return "t2",1,-273.15
    if s in ("prmsl","msl") and typ=="meanSea":return "pressure",.01,0
    if s in ("tcc","tcdc") and typ in ("atmosphere","entireAtmosphere","atmosphereSingleLayer"):return "cloud",1,0
    if typ=="heightAboveGround" and lev==10 and s in ("10u","u","u10"):return "u10",1,0
    if typ=="heightAboveGround" and lev==10 and s in ("10v","v","v10"):return "v10",1,0
    if s in ("gust","10fg") and typ in ("surface","heightAboveGround"):return "gust",3.6,0
    if (s in ("tp","apcp") and typ=="surface" and codes_get(g, "stepType")=="accum"
            and unit in ("m", "kg m**-2", "kg m-2", "mm")):
        try:
            if int(codes_get(g,"endStep"))-int(codes_get(g,"startStep"))==6:return "rain",1,0
        except Exception:pass
    return None

def decode(blob,run=None,hour=None):
    fields={}
    with tempfile.TemporaryFile() as f:
        f.write(blob); nm.check_grib_stream(f)
        while True:
            g=codes_grib_new_from_file(f)
            if g is None:break
            try:
                k=key(g)
                if k is None:continue
                if run is not None:nm.check_time(g,run,hour)
                if nm.get(g,"gridType") != "regular_ll" or not np.allclose([
                        nm.get(g,"iDirectionIncrementInDegrees"), nm.get(g,"jDirectionIncrementInDegrees")],
                        .25, atol=1e-6, rtol=0):
                    raise ValueError("Unexpected GFS resolution")
                name,scale,offset=k
                if name in fields:continue
                lats=np.round(codes_get_array(g,"latitudes"),4)
                lons=np.round((codes_get_array(g,"longitudes")+180)%360-180,4)
                val=nm.grid_values(g)
                val[np.abs(val)>1e8]=np.nan
                if name=="cloud":
                    units=str(codes_get(g,"units"))
                    if units in ("(0 - 1)","1","Proportion"):scale=100
                if name=="rain" and str(codes_get(g,"units"))=="m":scale=1000
                fields[name]=(lats,lons,val*scale+offset)
            finally:codes_release(g)
    if "u10" in fields and "v10" in fields:
        a,b=fields["u10"],fields["v10"]
        if np.array_equal(a[0],b[0]) and np.array_equal(a[1],b[1]):fields["wind"]=(a[0],a[1],np.hypot(a[2],b[2])*3.6)
    return fields

def crop(triple,b):
    lat,lon,val=triple
    south,west,north,east=b
    south=np.floor(south*4)/4; west=np.floor(west*4)/4
    north=np.ceil(north*4)/4; east=np.ceil(east*4)/4
    mask=(lat>=south-1e-5)&(lat<=north+1e-5)&(lon>=west-1e-5)&(lon<=east+1e-5)
    lat,lon,val=lat[mask],lon[mask],val[mask]
    ny,nx=len(np.unique(lat)),len(np.unique(lon))
    if nx<2 or ny<2 or len(val)!=nx*ny:raise ValueError("unexpected grid")
    if not np.allclose([lat.min(),lon.min(),lat.max(),lon.max()],[south,west,north,east]):raise ValueError("incomplete region")
    order=np.lexsort((lon,-lat))
    if (not np.array_equal(lat[order],np.repeat(np.arange(north,south-.125,-.25),nx))
            or not np.array_equal(lon[order],np.tile(np.arange(west,east+.125,.25),ny))):
        raise ValueError("Invalid rectangular 0.25 degree grid")
    values=[round(float(v),2) if np.isfinite(v) else None for v in val[order]]
    return {"b":[float(south),float(west),float(north),float(east)],"nx":nx,"ny":ny},values

def main():
    now=dt.datetime.now(UTC)
    latest=(now-dt.timedelta(hours=6)).replace(minute=0,second=0,microsecond=0)
    latest=latest.replace(hour=(latest.hour//6)*6)
    for lag in (0,6,12,18):
        run=latest-dt.timedelta(hours=lag)
        try:
            first=decode(download(run,0),run,0)
            if not all(k in first for k in ("z500","pressure","t500","t850","t2")):raise ValueError("missing core variables: "+str(first.keys()))
            break
        except Exception as exc:
            print("Run",run,exc,flush=True)
    else:raise RuntimeError("No complete GFS run available")
    data={zone:{"run":int(run.timestamp()),"times":[],"grid":None,"fields":{k:[] for k in FIELDS}} for zone in ZONES}
    for hour in STEPS:
        try:
            if hour:
                time.sleep(11)
                decoded=decode(download(run,hour),run,hour)
            else:decoded=first
            if not all(k in decoded for k in ("z500","pressure","t500","t850","t2")):raise ValueError("missing core fields")
            tmp={}
            for zone,b in ZONES.items():
                grid,_=crop(decoded["z500"],b)
                result={}
                for k in FIELDS:
                    if k not in decoded:result[k]=None;continue
                    other,v=crop(decoded[k],b)
                    if other!=grid:raise ValueError("inconsistent native grids")
                    if not any(x is not None for x in v):
                        if k in ("z500","pressure","t500","t850","t2"):raise ValueError("Empty core grid")
                        v=None
                    result[k]=v
                tmp[zone]=(grid,result)
            for zone,(grid,result) in tmp.items():
                row=data[zone]
                row["grid"]=grid
                row["times"].append(int((run+dt.timedelta(hours=hour)).timestamp()))
                for k,v in result.items():row["fields"][k].append(v)
            print("GFS",run,hour,list(decoded),flush=True)
        except Exception as exc:print("Missing lead",hour,exc,flush=True)
    if len(data["europe"]["times"]) != len(STEPS):
        raise RuntimeError("Missing GFS steps, preserving previous publication")
    published = {}
    out=pathlib.Path("output");out.mkdir(exist_ok=True)
    for zone,row in data.items():
        published[zone] = {}
        for k in FIELDS:
            if k in ("t500","u10","v10"):continue
            keys=["z500","pressure","t500"] if k=="z500" else ["wind","u10","v10"] if k=="wind" else [k]
            leads=[i for i in range(len(row["times"])) if all(row["fields"][p][i] is not None for p in keys)]
            if not leads:continue
            published[zone][k] = [row["times"][i] for i in leads]
            if zone=="atlantic":
                obj={"run":row["run"],"grid":row["grid"],"resolution":.25,"times":[row["times"][i] for i in leads],"fields":{p:[row["fields"][p][i] for i in leads] for p in keys}}
                if k=="rain":obj["accumulation_hours"]=6
                with gzip.open(out/f"gfs-atlantic-{k}.json.gz","wt",compresslevel=5) as f:json.dump(obj,f,separators=(",",":"),allow_nan=False)
        if zone!="atlantic":
            (out/f"gfs-{zone}.json").write_text(json.dumps(row,separators=(",",":"),allow_nan=False))

    nm.write_publication(out, "gfs", run, published)

if __name__=="__main__":main()
