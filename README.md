# Météo Atlas

Application web statique de cartographie météorologique pour Safari, mobile et ordinateur. Site : https://geounice.github.io/meteo-atlas/

## Organisation du dépôt

| Fichier | Responsabilité |
| --- | --- |
| `index.html` | Structure des prévisions |
| `assets/atlas.css` | Navigation commune, thèmes clair et sombre et marges de sécurité pour iOS |
| `assets/forecast.css` | Styles des prévisions, mobile et ordinateur |
| `assets/stations.js` | Plans des pistes, enneigement, ouvertures et synthèse vocale AROME |
| `pistes.html`, `assets/pistes.css`, `assets/pistes.js` | Plan interactif des domaines, gestes et fiches |
| `assets/domain.js`, `assets/surface.js`, `assets/trails.js` | Projection, terrain WebGL ou Canvas et tracés sélectionnables |
| `assets/altitudes.js` | Prévisions en altitude et limite pluie-neige |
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

## Webcams dans Météo 06

Sous les prévisions locales, [La Colmiane](https://colmiane.axess.shop/fr/Home) propose quatre lecteurs vidéo, [Auron](https://www.stationsnicecotedazur.com/fr/webcam/auron/) quatre vues photo et [Isola 2000](https://www.stationsnicecotedazur.com/fr/webcam/isola-2000/) cinq vues photo et un lecteur vidéo. Les horaires de diffusion dépendent des stations.

Seule la vue sélectionnée se charge à l’écran. Pour les photos, le navigateur vérifie chaque minute si une nouvelle image est disponible. L’heure affichée correspond à la dernière modification du fichier chez le fournisseur, en heure de Paris. Les sources sont regroupées dans `stationWebcams()` dans `assets/stations.js`.

## Neige, pistes et météo du jour

Le bouton **Pistes** ouvre le bulletin de la station sélectionnée sous les webcams. Les cartes et bulletins officiels sont liés depuis les fiches de [La Colmiane](https://colmiane.com/bulletin-d-enneigement.html), [Auron](https://hiver.auron.com/bulletin-des-pistes/) et [Isola 2000](https://isola2000.com/informations-meteo-et-etat-des-pistes/). À Isola 2000, le plan est aux pages 10 et 11 du guide hiver 2026–2027.

Les hauteurs de neige et les ouvertures viennent du [flux public SkiRadar](https://www.data.gouv.fr/dataservices/skiradar-feed-json-des-stations-de-ski-francaises) pour les Alpes du Sud. Les chiffres utilisent le relevé daté du domaine, y compris les dénominateurs. L’application distingue les valeurs absentes des zéros et masque les relevés vieux de 48 heures ou plus. Les chiffres dépendent de la dernière déclaration de chaque station. Un bulletin prévisionnel publié pour le lendemain sur le site de la station peut en différer.

Le résumé météo et sa lecture par la voix du navigateur utilisent le [modèle AROME de Météo-France via Open-Meteo](https://open-meteo.com/en/docs/meteofrance-api). Météo Atlas compose le texte à partir des échéances de 9 h, 13 h et 17 h et des valeurs journalières à l’altitude choisie. La prévision officielle de Météo-France est accessible séparément. La date de prévision est contrôlée en heure de Paris. Les relevés et prévisions sont vérifiés toutes les 15 minutes quand la fiche reste ouverte.

## Plans interactifs

Depuis **Météo 06 → Pistes → Plan interactif 3D**, choisir [Auron](pistes.html?station=auron), [Isola 2000](pistes.html?station=isola2000) ou [La Colmiane](pistes.html?station=colmiane). La carte charge uniquement les données géographiques du domaine choisi. Le [guide de génération](scripts/terrain/README.md) décrit le relief Copernicus, les tracés OpenStreetMap, le fond ESA WorldCover et leurs licences.

Déplacer avec un doigt et zoomer ou tourner avec deux. La flèche circulaire règle aussi la rotation et l’inclinaison. Sur ordinateur, utiliser la molette et le bouton droit. Le bouton de localisation affiche une position ponctuelle pendant 90 secondes au maximum. Elle reste dans le navigateur. Les mesures d’une piste portent sur le tronçon sélectionné. Les couleurs décrivent sa difficulté. Consulter le bulletin officiel pour les ouvertures individuelles.

Le volet Météo utilise la sélection automatique d’[Open-Meteo](https://open-meteo.com/) pour les 24 heures à venir, au même point et à trois altitudes. S’il y a des précipitations et que le modèle renseigne la limite pluie-neige, le trait violet correspond à cette altitude sur le relief. La surface neigeuse dessinée reste illustrative.

## Développement

Aucune compilation ni dépendance npm n'est requise. Depuis la racine :

```sh
python3 -m http.server 8000
node scripts/check_frontend.mjs
```

Ouvrir http://localhost:8000/. Le site récupère les données sur les services externes et les branches de publication. Les fichiers JavaScript sont chargés à la fin de leur page : conserver cet ordre. Les paramètres de version des URL d'assets permettent de limiter les problèmes de cache Safari.

## Contrôle des précipitations ECMWF

Sur les cartes IFS, `rain` contient le cumul total et `snowwe` la neige en équivalent eau. Les deux champs sont exprimés en mm. Les runs de 00 et 12 UTC comprennent 84 intervalles jusqu’à H+360, de 3 h jusqu’à H+144 puis de 6 h. Les runs de 06 et 18 UTC conservent 30 intervalles de 3 h jusqu’à H+90. H+0 est l’origine du calcul. Les valeurs horaires sur la carte sont des estimations réparties sur chaque intervalle.

Le calcul utilise un intervalle direct ou deux cumuls de même origine aux bornes prévues. La tolérance de chaque différence est la somme des deux erreurs d’encodage GRIB (`packingError`) converties en mm. Seules les petites valeurs négatives comprises dans cette tolérance passent à zéro. Une maille absente ou incohérente reste indisponible. Les compteurs et les bornes figurent dans `quality` pour chaque grille. Une grille entièrement inutilisable ou un intervalle manquant bloque le remplacement du run complet.

La phase instantanée `ptype` décrit la fin de l’intervalle. Elle doit correspondre au run, à la grille et à l’échéance. L’aperçu `near` peut être partiel. L’étape `all` doit couvrir les deux zones et toutes les échéances. Une échéance de précipitations absente du manifeste reste visible sur le curseur avec une mention d’indisponibilité.

Les contrôles suivants s’exécutent hors ligne après installation de `numpy`, `requests`, `eccodes` et `ecmwf-opendata`.

```sh
python3 -m unittest discover -s scripts -p 'test_ifs*.py' -b
python3 scripts/full_runs.py test
node scripts/check_frontend.mjs
```

## Prévisions locales

Le panneau météo interroge directement l'API ensemble Open-Meteo (`ecmwf_ifs025_ensemble`). Le workflow expérimental `local_ensemble.yml` n'alimente ni ce panneau ni les cartes ; son exécution automatique est désactivée. Le script utilise la clé ecCodes `packingError` pour calculer la borne d'erreur de chaque différence de cumuls. Les différences positives ou négatives indiscernables du bruit d'encodage sont ramenées à zéro et comptabilisées dans les métadonnées de qualité. Les diminutions dépassant cette borne et les intervalles incohérents bloquent la publication ; les quantités positives directement fournies sont conservées. Les workflows de cartes GRIB et de phase des précipitations restent actifs.

## Précautions

- Les grilles de prévisions ne sont pas des observations. Les données manquantes doivent rester nulles.
- Les traits neigeux ECMWF sont limités aux précipitations et aux zones neigeuses, avec vérification du run et de la grille.
- Les solutions de secours et les workflows de production sont conservés.
- Les tests frontend vérifient la syntaxe et plusieurs fonctions de calcul, mais ne remplacent pas un test de bout en bout dans Safari.
