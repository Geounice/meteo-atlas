"""Publish the IFS precipitation type independently of the full forecast."""
import datetime as dt
import json
import pathlib
import sys
import tempfile
import numpy as np
from ecmwf.opendata import Client
import full_runs as fr
import native_models as nm

cycle, stage = sys.argv[1:3]
fr.OUT = pathlib.Path("phase-output")
fr.OUT.mkdir(exist_ok=True)
manifest_file = fr.OUT / "manifest.json"
old = json.loads(manifest_file.read_text()) if manifest_file.exists() else None
base = fr.previous("ifs", cycle)
if not base or not base.get("zones", {}).get("france", {}).get("fields", {}).get("rain"):
    raise SystemExit("No published matching IFS precipitation run")
run = dt.datetime.fromtimestamp(base["run"], dt.timezone.utc)
steps = sorted({int(x["h"]) for z in base["zones"].values() for x in z["fields"].get("rain", {}).get("leads", [])})
if old and old["run"] != base["run"]:
    raise SystemExit("Run changed during publication; next scheduled execution will retry")
pub = fr.Publisher("ifs", run, max(steps))
if old:
    pub.manifest = old
    if all(len(z.get("fields", {}).get("ptype", {}).get("leads", [])) >= len(steps) for z in old["zones"].values()):
        raise SystemExit(0)
done = {x["h"] for x in pub.manifest["zones"].get("france", {}).get("fields", {}).get("ptype", {}).get("leads", [])}
now_h = (dt.datetime.now(dt.timezone.utc) - run).total_seconds() / 3600
todo = sorted([h for h in steps if h not in done], key=lambda h: abs(h-now_h))
if stage == "near":
    todo = todo[:12]
dec = nm.Decoder("ifs", run, steps)
for i in range(0, len(todo), 6):
    batch = sorted(todo[i:i+6])
    with tempfile.TemporaryDirectory() as td:
        target = pathlib.Path(td) / "ptype.grib2"
        for source in ("ecmwf", "aws", "google"):
            try:
                Client(source=source, model="ifs", resol="0p1").retrieve(date=run.strftime("%Y%m%d"), time=run.hour, type="fc", step=batch, levtype="sfc", param="ptype", target=str(target))
                break
            except Exception as e:
                target.unlink(missing_ok=True)
                print(source, batch, e, flush=True)
        if not target.exists():
            continue
        with target.open("rb") as f:
            while True:
                g = nm.codes_grib_new_from_file(f)
                if g is None:
                    break
                try:
                    if nm.get(g,"shortName") != "ptype" or int(nm.get(g,"dataDate")) != int(run.strftime("%Y%m%d")) or int(nm.get(g,"dataTime")) != run.hour*100:
                        continue
                    h = int(nm.get(g,"endStep"))
                    if h not in batch or h in done:
                        continue
                    ix = dec.setup(g)
                    raw = nm.codes_get_array(g,"values")
                    for zone, idx in ix.items():
                        if dec.grids[zone] != base["zones"][zone]["grid"]:
                            raise ValueError("Phase grid differs from the precipitation grid")
                        v = raw[idx].astype(np.float32)
                        v[~np.isin(v,[0,1,3,5,6,7,8,12])] = np.nan
                        pub.add(zone,"ptype",dec.grids[zone],h,{"ptype":v})
                    done.add(h)
                    print("Published phase", h, flush=True)
                finally:
                    nm.codes_release(g)
if not done:
    raise SystemExit("No valid precipitation type field")
for z in pub.manifest["zones"].values():
    for entry in z["fields"].values():
        entry["leads"].sort(key=lambda x:x["h"])
manifest_file.write_text(json.dumps(pub.manifest,separators=(",",":")))
