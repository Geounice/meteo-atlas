# Régénérer les plans 3D de Météo Atlas

Les quatre scripts Python et `cameras.json` produisent quinze fichiers dans
[`assets/ski/`](../../assets/ski/). Chaque station possède une grille d’altitudes
(`.bin`), un fond ombré (`.webp`) et des tracés avec leurs repères (`.json`).
Le navigateur charge ces fichiers statiques. Il n’interroge ni Overpass ni les
serveurs de données satellitaires pour dessiner la carte.

## Préparer l’environnement

Exécuter les blocs dans l’ordre, dans le même terminal Bash, en partant de la
racine du projet. Le téléchargement manuel de Copernicus est facultatif.
Les commandes utilisent `curl` et Python 3.12 avec `venv`.
Les versions ci-dessous sont celles de la génération du 23 décembre 2026.

```bash
projet="$(pwd -P)"
scripts="$projet/scripts/terrain"
travail="$(mktemp -d)"
printf 'Dossier de travail : %s\n' "$travail"
cp "$scripts/extract_ski.py" "$scripts/extract_landmark.py" "$scripts/cameras.json" "$travail/"
cd "$travail"
python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install numpy==2.3.5 scipy==1.17.0 Pillow==13.0.0 \
  rasterio==1.5.2 osmium==4.4.0 shapely==2.2.0
python -c 'from PIL import features; assert features.check("libtiff") and features.check("webp")'
```

Les extracteurs OSM lisent et écrivent à côté de leur propre fichier Python.
Leur copie dans le dossier temporaire permet de garder les téléchargements
hors du site. `collect_dem.py` et `build.py` lisent le répertoire courant.
Lancer `build.py` à son emplacement d’origine pour qu’il retrouve la racine
du projet et écrive dans `assets/ski/`.

## Télécharger et découper les fonds

### Relief Copernicus GLO-30

```bash
python "$scripts/collect_dem.py"
```

Le script télécharge les trois GeoTIFF publics `N44_00_E006`, `N44_00_E007`
et `N43_00_E007` depuis le compartiment AWS `copernicus-dem-30m`. Il vérifie
leur empreinte et leur géométrie, puis crée `auron.npz`, `isola2000.npz`,
`colmiane.npz`, `lafoux.npz` et `praloup.npz`. Il réutilise les tuiles valides présentes dans le dossier.

**Uniquement en cas d’échec réseau**, télécharger les tuiles manuellement et
relancer le même contrôle.

```bash
for tuile in N44_00_E006 N44_00_E007 N43_00_E007; do
  nom="Copernicus_DSM_COG_10_${tuile}_00_DEM"
  curl -fL --retry 3 -o "$nom.tif" \
    "https://copernicus-dem-30m.s3.eu-central-1.amazonaws.com/$nom/$nom.tif"
done
python "$scripts/collect_dem.py"
```

Si une empreinte diffère toujours, vérifier la version de la tuile auprès de
la source avant de modifier les valeurs de `TILES` dans le script.

### Occupation du sol ESA WorldCover

La tuile `N42E006` couvre les cinq stations. Le nom local `cover.tif` est
celui qu’attend `build.py`.

```bash
curl -fL --retry 3 -o cover.tif \
  'https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N42E006_Map.tif'
python - <<'PY'
from pathlib import Path
import hashlib
assert hashlib.sha256(Path('cover.tif').read_bytes()).hexdigest() == 'a96ec5d86f42920bdd29ac8b6214388c2df1e3229b9efb8c283bcd44480c8c20'
PY
```

### Pistes, remontées et repères OpenStreetMap

```bash
python extract_ski.py --download
curl -fL --retry 3 -o alpes_maritimes.osm.pbf \
  'https://download.openstreetmap.fr/extracts/europe/france/provence_alpes_cote_d_azur/alpes_maritimes-latest.osm.pbf'
python extract_landmark.py
python extract_ski.py --download --04
curl -fL --retry 3 -o alpes_de_haute_provence.osm.pbf \
  'https://download.openstreetmap.fr/extracts/europe/france/provence_alpes_cote_d_azur/alpes_de_haute_provence-latest.osm.pbf'
python extract_landmark.py --04
```

1. `extract_ski.py` interroge [Overpass](https://overpass-api.de/) et conserve
   la réponse dans `routes.osm.json`. Il écrit un fichier `<station>.geojson`
   en coordonnées WGS 84, longitude puis latitude.
2. `extract_landmark.py` utilise les emprises de ces fichiers pour extraire
   du fichier départemental les routes et bâtiments avec une marge de 1,5 km,
   les sommets et localités avec une marge de 4 km. Il écrit un fichier
   `<station>-context.geojson` par station.

Les deux sources OSM évoluent indépendamment. Pour reproduire une édition,
archiver les deux fichiers bruts avec les scripts et `cameras.json`. Avec ces
fichiers dans le dossier de travail, utiliser `python extract_ski.py` sans
`--download`, puis `python extract_landmark.py`. L’édition initiale utilise
les tracés du 22 décembre 2026 à 22 h 59 UTC et l’extrait départemental du
13 décembre 2026 à 03 h 11 UTC. Pour La Foux et Pra Loup, passer `--04`
aux deux scripts. Les tracés de `routes04.osm.json` datent du 22 décembre
2026 à 23 h 41 UTC et l’extrait départemental du 21 décembre à 03 h 50 UTC.
Les deux cartes se recouvrent dans le secteur de la liaison.

## Générer et vérifier les cartes

Cette commande remplace les trois fichiers de chaque station. Pour limiter
la génération à un seul domaine, ajouter son identifiant, par exemple
`python "$scripts/build.py" isola2000`.

```bash
python "$scripts/build.py"
```

| Identifiant | Côté du carré affiché | Pas de la grille | Tronçons de pistes¹ | Remontées¹ |
|---|---:|---:|---:|---:|
| `auron` | 19,2 km | 48 m | 63 | 20 |
| `isola2000` | 17,2 km | 43 m | 60 | 19 |
| `colmiane` | 8,8 km | 22 m | 19 | 6 |
| `lafoux` | 20,8 km | 52 m | 111 | 17 |
| `praloup` | 22 km | 55 m | 195 | 25 |

¹ Valeurs de contrôle de l’édition initiale. Un tracé peut comporter plusieurs
tronçons. Ces nombres ne donnent aucune indication sur les ouvertures du jour.

Le contrôle suivant vérifie les dimensions des grilles et des textures, la
correspondance des webcams et l’inscription des tracés dans le relief.

```bash
python - "$projet/assets/ski" <<'PY'
import json, sys
from pathlib import Path
from PIL import Image

sortie = Path(sys.argv[1])
for station, vues in json.loads(Path("cameras.json").read_text()).items():
    carte = json.loads((sortie / f"{station}.json").read_text())
    t = carte["terrain"]
    assert carte["cameras"] == vues and carte["features"]
    assert t["n"] == 401 and (sortie / f"{station}.bin").stat().st_size == 2 * t["n"]**2
    with Image.open(sortie / f"{station}.webp") as image:
        assert image.format == "WEBP" and image.size == (2048, 2048)
        image.load()
    rayon = (t["n"] - 1) * t["step"] / 2
    for objet in carte["features"]:
        for x, y in objet["geometry"]["coordinates"]:
            assert abs(x - t["lon"]) * t["dx"] <= rayon
            assert abs(y - t["lat"]) * t["dy"] <= rayon
    print(station, len(carte["features"]), "tracés vérifiés")
PY
```

## Précision et limites

- Le fichier `.bin` contient 401 × 401 altitudes en mètres, entiers non signés
  sur 16 bits en ordre petit-boutiste, du nord au sud et d’ouest en est.
  Le modèle de surface de 30 m inclut potentiellement arbres et constructions.
  L’interpolation ne crée pas de nouveaux détails mesurés.
- Le fond WebP combine la pente, les ombres, des courbes de niveau tous les
  100 m, les classes de végétation, d’eau, de sol nu et de bâti, puis les
  routes et bâtiments. La neige est une convention graphique. Pour connaître
  l’enneigement et les ouvertures, consulter le bulletin de la station.
- Le filtre conserve les pistes alpines linéaires classées et les remontées
  reconnues. Les surfaces, le ski nordique et les pistes sans difficulté
  renseignée sont exclus. Certains noms manquent. L’extrait départemental
  peut omettre des repères côté italien. Le plan reste indicatif.
- Les positions de `cameras.json` représentent les secteurs filmés. Conserver
  l’ordre de `stationWebcams()` dans [`stations.js`](../../assets/stations.js).
  À Isola 2000, deux vues du front de neige partagent le même point.

## Sources et licences à conserver à la publication

- **Tracés et repères** — [© les contributeurs d’OpenStreetMap](https://www.openstreetmap.org/copyright).
  Les bases dérivées d’OSM sont diffusées sous [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
  Les repères des webcams s’appuient également sur les descriptions des vues
  d’[Auron](https://www.stationsnicecotedazur.com/fr/webcam/auron/),
  d’[Isola 2000](https://www.stationsnicecotedazur.com/fr/webcam/isola-2000/)
  de [La Foux](https://www.valdallos.com/webcams.html), de [Pra Loup](https://www.praloup.com/webcams/)
  et de [La Colmiane](https://passionmontagne.fr/webcams-la-colmiane/).
- **Occupation du sol** — Zanaga et al. (2022), [ESA WorldCover 10 m 2021 v200](https://doi.org/10.5281/zenodo.7254221).
  La [couche d’origine](https://esa-worldcover.org/en/data-access) a été
  recadrée, rééchantillonnée et recolorée sous [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

  > © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium

- **Altitudes** — [Copernicus DEM GLO-30 Public](https://registry.opendata.aws/copernicus-dem/),
  édition AWS 2021. Les grilles ont été découpées et rééchantillonnées.
  La [licence Copernicus WorldDEM-30, article 6](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf)
  prévoit les deux mentions reprises dans [`collect_dem.py`](collect_dem.py).

  > produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.
  >
  > The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30.
