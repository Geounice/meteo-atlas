"""AROME HD hourly SP1 packages, legacy 0.01° Nice temperature fallback."""
import datetime as dt
import json
import pathlib

import numpy as np

import native_models as nm


def download(url, run, hour):
    with nm.package_file(url) as f:
        while True:
            g = nm.codes_grib_new_from_file(f)
            if g is None:
                break
            try:
                ident = nm.identify(g)
                if not ident or ident[0] != "t2":
                    continue
                nm.check_time(g, run, hour)
                decoder = nm.Decoder("hd", run, [hour])
                index = decoder.setup(g)["nice"]
                values = nm.grid_values(g)[index] - 273.15
                if not np.isfinite(values).any():
                    raise ValueError("Empty crop")
                return decoder.grids["nice"], [round(float(v), 2) if np.isfinite(v) else None for v in values]
            finally:
                nm.codes_release(g)
    raise ValueError("2m temperature unavailable")


def main():
    grouped = nm.resources("hd")
    now = dt.datetime.now(nm.UTC)
    steps = list(range(0, 25, 3))
    for stamp, files in sorted(grouped.items(), reverse=True):
        run = dt.datetime.fromisoformat(stamp.replace("Z", "+00:00"))
        if not dt.timedelta(0) <= now - run < dt.timedelta(hours=24):
            continue
        if nm.missing_packages("hd", files, steps):
            continue
        row = {"run": int(run.timestamp()), "times": [], "grid": None, "fields": {"t2": []}}
        for hour in steps:
            url = next(url for (pack, a, b), url in files.items() if pack == "SP1" and a <= hour <= b)
            grid, values = download(url, run, hour)
            if row["grid"] and row["grid"] != grid:
                raise ValueError("Grid changed")
            row["grid"] = grid
            row["times"].append(int((run + dt.timedelta(hours=hour)).timestamp()))
            row["fields"]["t2"].append(values)
            print("AROME HD", stamp, hour, grid, flush=True)
        out = pathlib.Path("output")
        out.mkdir(exist_ok=True)
        (out / "hd-nice.json").write_text(json.dumps(row, separators=(",", ":"), allow_nan=False))
        nm.write_publication(out, "hd", run, {"nice": {"t2": row["times"]}})
        return
    raise RuntimeError("No complete recent AROME HD SP1 run H+0–24, preserving previous data")


if __name__ == "__main__":
    main()
