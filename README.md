# Météo Atlas

Application web statique de cartographie météorologique pour Safari, mobile et ordinateur. Site : https://geounice.github.io/meteo-atlas/

## Organisation du dépôt

| Fichier | Responsabilité |
| --- | --- |
| `index.html` | Structure des prévisions |
| `assets/forecast.css` | Styles des prévisions, mobile et ordinateur |
| `assets/forecast.js` | Modèles, catalogues GRIB, interpolation, cartographie, zoom, prévisions locales et graphiques |
| `archives-v42.html` | Structure des archives et comparaisons |
| `assets/archives.css` | Styles des archives et comparaisons |
| `assets/archives.js` | Requêtes historiques, quotas, cache, cartes et comparaison |
| `archives.html` | Redirection compatible avec les anciens liens |
| `scripts/full_runs.py` | Publication des prévisions par run et échéance |
| `scripts/ifs_phase.py` | Publication indépendante du type de précipitations ECMWF |
| `scripts/native_models.py`, `scripts/arome.py`, `scripts/gfs.py` | Décodage et solutions de secours GRIB |
| `scripts/local_ensemble.py` | Extraction expérimentale de l'ensemble natif (exécution manuelle uniquement ; non utilisée par le panneau météo) |
| `.github/workflows/` | Téléchargements automatisés et vérifications |

Les branches de données (`runs-*`, `phase-ifs-*`, `native-*` et les anciennes branches de secours) sont distinctes du code de l'application. Ne pas les supprimer lors d'un nettoyage de la branche main.

## Développement

Aucune compilation ni dépendance npm n'est requise. Depuis la racine :

```sh
python3 -m http.server 8000
node scripts/check_frontend.mjs
```

Ouvrir http://localhost:8000/. Le site récupère les données sur les services externes et les branches de publication. Les fichiers JavaScript sont chargés à la fin de leur page : conserver cet ordre. Les paramètres de version des URL d'assets permettent de limiter les problèmes de cache Safari.

## Prévisions locales

Le panneau météo interroge directement l'API ensemble Open-Meteo (`ecmwf_ifs025_ensemble`). Le workflow expérimental `local_ensemble.yml` n'alimente ni ce panneau ni les cartes ; son exécution automatique est désactivée. Le script utilise la clé ecCodes `packingError` pour calculer la borne d'erreur de chaque différence de cumuls. Les différences positives ou négatives indiscernables du bruit d'encodage sont ramenées à zéro et comptabilisées dans les métadonnées de qualité. Les diminutions dépassant cette borne et les intervalles incohérents bloquent la publication ; les quantités positives directement fournies sont conservées. Les workflows de cartes GRIB et de phase des précipitations restent actifs.

## Précautions

- Les grilles de prévisions ne sont pas des observations. Les données manquantes doivent rester nulles.
- Les traits neigeux ECMWF sont limités aux précipitations et aux zones neigeuses, avec vérification du run et de la grille.
- Les solutions de secours et les workflows de production sont conservés.
- Les tests frontend vérifient la syntaxe et plusieurs fonctions de calcul, mais ne remplacent pas un test de bout en bout dans Safari.
