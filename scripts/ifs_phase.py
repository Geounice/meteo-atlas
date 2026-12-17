"""Publish IFS precipitation type for the matching deterministic precipitation run."""
import datetime as dt
import gzip
import json
import pathlib
import sys
import tempfile
import zlib

import numpy as np
from ecmwf.opendata import Client

import full_runs as fr
import native_models as nm

ZONES = ("europe", "france")
PHASE_CODES = (0, 1, 3, 5, 6, 7, 8, 12)


def available_steps(base, intervals):
    """The near preview can use a partial run, but only with matching intervals."""
    steps = set(intervals)
    for zone in ZONES:
        field = base["zones"][zone]["fields"]["rain"]
        if field["keys"] != ["rain"]:
            raise ValueError(f"{zone}: unexpected precipitation field")
        valid = set()
        for row in field["leads"]:
            h = row.get("h")
            if (type(h) is int and h in intervals and row.get("hours") == intervals[h]
                    and row.get("path") == f"{base['run']}/{zone}/rain/{h:03d}.bin.gz"):
                valid.add(h)
        steps &= valid
    return steps


def valid_cached_grid(path, grid):
    """Verify the gzip payload and the existing int32 row-delta encoding."""
    nx, ny = grid["nx"], grid["ny"]
    try:
        with gzip.open(path, "rb") as f:
            data = f.read(nx * ny * 4 + 1)
    except (OSError, EOFError, zlib.error):
        return False
    if len(data) != nx * ny * 4:
        return False
    values = np.frombuffer(data, dtype="<i4").reshape(ny, nx).cumsum(axis=1, dtype=np.int32)
    known = values[values != fr.NULL]
    return bool(known.size and np.isin(known, np.array(PHASE_CODES) * 100).all())


def restore(pub, old, base, intervals):
    """Keep valid files per zone, even when the other zone needs repair."""
    present = {zone: set() for zone in ZONES}
    if not old:
        return present
    if old["run"] != base["run"] or old.get("model") != "ifs":
        raise ValueError("Phase run changed during publication, retry on the next schedule")
    for zone in ZONES:
        cached = old["zones"].get(zone)
        if not cached:
            continue
        grid = base["zones"][zone]["grid"]
        if cached["grid"] != grid:
            raise ValueError(f"{zone}: cached phase grid differs from precipitation grid")
        field = cached["fields"].get("ptype", {})
        if field.get("keys") != ["ptype"]:
            continue
        leads = []
        for row in field["leads"]:
            h = row["h"]
            if type(h) is not int or h not in intervals or h in present[zone]:
                continue
            path = f"{base['run']}/{zone}/ptype/{h:03d}.bin.gz"
            if row.get("path") != path or not valid_cached_grid(fr.OUT / path, grid):
                continue
            leads.append(row)
            present[zone].add(h)
        pub.manifest["zones"][zone] = {"grid": grid, "fields": {"ptype": {"keys": ["ptype"], "leads": leads}}}
    return present


def decode_batch(target, dec, base, wanted):
    result = {}
    with target.open("rb") as f:
        while True:
            g = nm.codes_grib_new_from_file(f)
            if g is None:
                break
            try:
                if (nm.get(g, "shortName") != "ptype" or nm.get(g, "stepType") != "instant"
                        or nm.get(g, "stepUnits") not in (1, "h")
                        or int(nm.get(g, "dataDate")) != int(dec.run.strftime("%Y%m%d"))
                        or int(nm.get(g, "dataTime")) != dec.run.hour * 100):
                    continue
                h = int(nm.get(g, "endStep"))
                if h not in wanted or h in result:
                    continue
                indices = dec.setup(g)
                raw = nm.grid_values(g)
                grids = {}
                for zone in ZONES:
                    if dec.grids[zone] != base["zones"][zone]["grid"]:
                        raise ValueError(f"{zone}: phase grid differs from precipitation grid")
                    values = raw[indices[zone]]
                    values[~np.isin(values, PHASE_CODES)] = np.nan
                    if not np.any(np.isfinite(values)):
                        print(f"{zone}: no valid precipitation type at H+{h}", flush=True)
                        break
                    grids[zone] = values
                else:
                    result[h] = grids
            finally:
                nm.codes_release(g)
    return result


def fetch_batch(dec, base, batch):
    """An HTTP success may still be missing messages. Retry those leads only."""
    missing = set(batch)
    with tempfile.TemporaryDirectory() as td:
        for source in ("ecmwf", "aws", "google"):
            target = pathlib.Path(td) / f"{source}.grib2"
            try:
                Client(source=source, model="ifs", resol="0p1").retrieve(
                    date=dec.run.strftime("%Y%m%d"), time=dec.run.hour, type="fc",
                    step=sorted(missing), levtype="sfc", param="ptype", target=str(target))
                decoded = decode_batch(target, dec, base, missing)
            except Exception as e:
                print(source, sorted(missing), e, flush=True)
                continue
            yield from decoded.items()
            missing.difference_update(decoded)
            if not missing:
                return
            print(f"{source}: missing precipitation type at {sorted(missing)}", flush=True)


def publish(cycle, stage):
    if stage not in ("near", "all"):
        raise ValueError(f"Unknown IFS phase publication stage: {stage}")
    manifest_file = fr.OUT / "manifest.json"
    old = json.loads(manifest_file.read_text()) if manifest_file.exists() else None
    base = fr.previous("ifs", cycle)
    if base.get("model") != "ifs" or set(base.get("zones", {})) != set(ZONES):
        raise ValueError("No matching IFS precipitation run")
    run = dt.datetime.fromtimestamp(base["run"], dt.timezone.utc)
    if run.hour not in {"long": (0, 12), "short": (6, 18)}.get(cycle, ()):
        raise ValueError("IFS cycle mismatch")
    steps = fr.plan("ifs", run.hour)
    intervals = {h: h - prev for prev, h in zip(steps, steps[1:])}
    available = available_steps(base, intervals)
    if stage == "all" or available == set(intervals):
        fr.validate_ifs_precipitation(base, run)
    pub = fr.Publisher("ifs", run, steps[-1])
    present = restore(pub, old, base, intervals)
    now_h = (dt.datetime.now(dt.timezone.utc) - run).total_seconds() / 3600
    todo = sorted(available - set.intersection(*present.values()), key=lambda h: abs(h - now_h))
    if stage == "near":
        todo = todo[:12]
    dec = nm.Decoder("ifs", run, steps)
    for i in range(0, len(todo), 6):
        for h, grids in fetch_batch(dec, base, todo[i:i+6]):
            for zone in ZONES:
                if h not in present[zone]:
                    pub.add(zone, "ptype", base["zones"][zone]["grid"], h, {"ptype": grids[zone]})
                    present[zone].add(h)
            print("Validated phase", h, flush=True)
    if not available.intersection(*present.values()):
        raise ValueError("No valid precipitation type on both grids")
    missing = {z: sorted(set(intervals) - hours) for z, hours in present.items()}
    if stage == "all" and any(missing.values()):
        raise ValueError(f"Incomplete IFS precipitation type, missing leads: {missing}")
    for z in pub.manifest["zones"].values():
        z["fields"]["ptype"]["leads"].sort(key=lambda row: row["h"])
    pub.manifest["complete"] = not any(missing.values()) and available == set(intervals)
    manifest_file.write_text(json.dumps(pub.manifest, separators=(",", ":")))


if __name__ == "__main__":
    fr.OUT = pathlib.Path("phase-output")
    fr.OUT.mkdir(exist_ok=True)
    publish(*sys.argv[1:3])
