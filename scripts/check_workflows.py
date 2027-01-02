"""Analyse statique locale avec PyYAML. Aucun job n'est exécuté."""
from pathlib import Path
import re
import subprocess
import yaml

root = Path(__file__).resolve().parents[1]
flows = {p.stem: yaml.load(p.read_text(), Loader=yaml.BaseLoader)
         for p in (root / ".github/workflows").glob("*.yml")}
writers = set()
for name, data in flows.items():
    events = data["on"]
    writes = data["permissions"]["contents"] == "write"
    if writes:
        writers.add(name)
        assert not set(events) - {"push", "workflow_dispatch", "workflow_run", "schedule"}, name
        if name != "local_ensemble":
            assert events["schedule"] and events["push"]["branches"] == ["main"], name
        else:
            assert list(events) == ["workflow_dispatch"], name
    for job in data["jobs"].values():
        if writes:
            assert job["if"].startswith("github.repository == 'Geounice/meteo-atlas' && github.ref == 'refs/heads/main'"), name
        for step in job["steps"]:
            shell = step.get("run", "")
            if re.search(r"git push\b", shell):
                assert writes, name
                if name != "ski_reports":
                    assert "git push --force-with-lease=" in shell, name
                assert not re.search(r"git push --force\s", shell), name
            subprocess.run(["bash", "-n"], input=re.sub(r"\$\{\{.*?\}\}", "sample", shell),
                           text=True, check=True)
assert writers == {"native_models", "arome", "gfs", "full_runs", "ifs_phase", "ski_reports", "local_ensemble"}
trigger = flows["ifs_phase"]["on"]["workflow_run"]
assert trigger == dict(workflows=[flows["full_runs"]["name"]], branches=["main"], types=["completed"])
assert "head_repository.full_name == github.repository" in flows["ifs_phase"]["jobs"]["phase"]["if"]
print(f"{len(flows)} workflows, {len(writers)} publications limitées à main, syntaxe shell et rattrapage IFS vérifiés")
