"""Contrôles en lecture seule avant de remplacer une branche de données."""
import json
import os
from pathlib import Path
import subprocess
import sys
import time
from urllib.request import urlopen
from urllib.error import HTTPError

REPO = "Geounice/meteo-atlas"


def compare(previous, current, now):
    if (previous["model"] != current["model"] or not current["zones"]
            or not 0 <= now-current["run"] <= 36*3600):
        raise ValueError("Invalid publication, model or cycle")
    if previous["run"] > current["run"]:
        raise ValueError("An older run cannot replace a newer publication")
    # Seul un cycle strictement plus récent peut prendre le relais après 24 h.
    if current["run"] > previous["run"] and now-previous["run"] >= 24*3600:
        return
    for zone, fields in previous["zones"].items():
        for key, times in fields.items():
            if not times:
                continue
            new = current["zones"].get(zone, {}).get(key, [])
            if not new or max(new) < max(times):
                raise ValueError(f"{zone}/{key} would lose coverage")
            if previous["run"] == current["run"] and not set(times).issubset(new):
                raise ValueError(f"{zone}/{key} incomplete retry")


def snapshot(branch):
    if (os.environ["GITHUB_REPOSITORY"] != REPO or os.environ["GITHUB_REF"] != "refs/heads/main"):
        raise ValueError("Publication restricted to the production repository on main")
    result = subprocess.check_output(
        ["git", "ls-remote", "--heads", f"https://github.com/{REPO}.git", f"refs/heads/{branch}"],
        text=True).strip()
    if not result:
        raise ValueError("Existing data branch not found")
    return result.split()[0]


def check_backup(branch, sha):
    current = json.loads(Path("output/publication.json").read_text())
    model = {"weather-data": "gfs", "weather-arome": "hd"}.get(branch, branch.removeprefix("native-"))
    if current["model"] != model:
        raise ValueError("Wrong backup branch")
    base = f"https://raw.githubusercontent.com/{REPO}/{sha}/"
    try:
        with urlopen(base+"publication.json", timeout=30) as f:
            previous = json.load(f)
    except HTTPError as exc:
        if exc.code != 404:
            raise
        # Transition depuis 6.3, dépourvue d’index. Vérifier le cycle effectivement servi.
        zone = "nice" if model in ("arome", "hd") else "france"
        sample = {"weather-data": "gfs-france.json", "weather-arome": "hd-nice.json"}.get(
            branch, f"{model}-{zone}-t2.json")
        with urlopen(base+sample, timeout=30) as f:
            old = json.load(f)
        previous = {"model": model, "run": old["run"], "zones": {zone: {"t2": old["times"]}}}
    compare(previous, current, time.time())


def summary(catalog):
    stamp = catalog["run"]
    zones = {}
    for name, zone in catalog["zones"].items():
        zones[name] = {field: [stamp + row["h"] * 3600 for row in info["leads"]]
                       for field, info in zone["fields"].items()}
    return {"model": catalog["model"], "run": stamp, "zones": zones}


def published_manifest(sha):
    with urlopen(f"https://raw.githubusercontent.com/{REPO}/{sha}/manifest.json", timeout=30) as f:
        return json.load(f)


def check_phase(cycle):
    if cycle not in ("short", "long"):
        raise ValueError("Invalid phase branch")
    data = json.loads(Path("manifest.json").read_text())
    base = published_manifest(snapshot("runs-ifs-"+cycle))
    if (data["run"] != base["run"] or data["model"] != "ifs" or base["model"] != "ifs"
            or any(zone["grid"] != base["zones"][z]["grid"] for z, zone in data["zones"].items())):
        raise ValueError("IFS run or grid changed, waiting for the next update")


if __name__ == "__main__":
    target = sys.argv[1]
    if target.startswith("phase-ifs-"):
        check_phase(target.removeprefix("phase-ifs-"))
    else:
        expected = snapshot(target)
        if target.startswith(("native-", "weather-")):
            check_backup(target, expected)
        elif target.startswith("runs-"):
            # Une réponse en cache au début du téléchargement ne doit pas faire
            # perdre un cycle plus récent publié entre-temps.
            old = published_manifest(expected)
            new = json.loads(Path("output/manifest.json").read_text())
            compare(summary(old), summary(new), time.time())
        else:
            raise ValueError("Unexpected branch")
        print(expected)
