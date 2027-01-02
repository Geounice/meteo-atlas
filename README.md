# Météo Atlas

Application web statique de cartographie météorologique pour Safari, mobile et ordinateur. Site : https://geounice.github.io/meteo-atlas/

## Organisation du dépôt

| Fichier | Responsabilité |
| --- | --- |
| `index.html` | Structure des prévisions |
| `assets/atlas.css` | Navigation commune, thèmes clair et sombre et marges de sécurité pour iOS |
| `assets/forecast.css` | Styles des prévisions, mobile et ordinateur |
| `assets/openings.js`, `scripts/openings/` | Collecte, validité et affichage des états individuels |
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

## Webcams dans Météo locale

Sous les prévisions locales, [La Colmiane](https://colmiane.axess.shop/fr/Home) propose quatre lecteurs vidéo, [Auron](https://www.stationsnicecotedazur.com/fr/webcam/auron/) quatre vues photo et [Isola 2000](https://www.stationsnicecotedazur.com/fr/webcam/isola-2000/) cinq vues photo et un lecteur vidéo. [La Foux d’Allos](https://www.valdallos.com/webcams.html) et [Pra Loup](https://www.praloup.com/webcams/) proposent respectivement quatre et trois panoramas. Les horaires de diffusion dépendent des stations.

Seule la vue sélectionnée se charge à l’écran. Pour les photos, le navigateur vérifie chaque minute si une nouvelle image est disponible. L’heure affichée correspond à la dernière modification du fichier chez le fournisseur, en heure de Paris. Les sources sont regroupées dans `stationWebcams()` dans `assets/stations.js`.

## Neige, pistes et météo du jour

Le plan en relief se trouve juste sous les webcams. Le bouton **Pistes** y amène directement. Sous la carte, les raccourcis **Enneigement** et **Bulletin montagne** mènent aux documents et aux chiffres de la station. Les cartes et bulletins officiels sont liés depuis les fiches de [La Colmiane](https://colmiane.com/bulletin-d-enneigement.html), [Auron](https://hiver.auron.com/bulletin-des-pistes/) et [Isola 2000](https://isola2000.com/informations-meteo-et-etat-des-pistes/). À Isola 2000, le plan est aux pages 10 et 11 du guide hiver 2026–2027.

Les hauteurs de neige et les ouvertures viennent notamment du [flux public SkiRadar](https://www.data.gouv.fr/dataservices/skiradar-feed-json-des-stations-de-ski-francaises) pour les Alpes du Sud. Les chiffres utilisent le relevé daté du domaine, y compris les dénominateurs. L’application distingue les valeurs absentes des zéros et masque les relevés vieux de 48 heures ou plus. Les chiffres dépendent de la dernière déclaration de chaque station. Un bulletin prévisionnel publié pour le lendemain sur le site de la station peut en différer.

Les fiches distinguent le texte du [bulletin montagne de Météo-France](https://services.meteofrance.com/prevision/previ-info) de la synthèse locale. Un PDF ou une photo (JPEG, PNG) s’ouvre localement par une URL temporaire. Le site ne conserve pas le document et ne le transmet à aucun serveur. Le changement de département retire le fichier. [La Foux](https://www.valdallos.com/piste-val-d-allos-la-foux.html) diffuse en plus son propre bulletin avec une rubrique « Prévisions et tendances » via Lumiplan. L'auteur de cette rubrique n'est pas indiqué.

Le résumé météo et sa lecture par la voix du navigateur utilisent le [modèle AROME de Météo-France via Open-Meteo](https://open-meteo.com/en/docs/meteofrance-api). Météo Atlas compose le texte à partir des échéances de 9 h, 13 h et 17 h et des valeurs journalières à l’altitude choisie. La prévision officielle de Météo-France est accessible séparément. La date de prévision est contrôlée en heure de Paris. Les relevés et prévisions sont vérifiés toutes les 15 minutes quand la fiche reste ouverte.

## Plans interactifs

Ouvrir la fiche de la station dans **Météo locale** ou toucher **Agrandir** pour explorer le domaine en plein écran. Les liens directs sont [Auron](index.html?station=auron#local), [Isola 2000](index.html?station=isola2000#local), [La Colmiane](index.html?station=colmiane#local), [La Foux d’Allos](index.html?station=lafoux#local) et [Pra Loup](index.html?station=praloup#local). La carte charge uniquement les données géographiques du domaine choisi. Le [guide de génération](scripts/terrain/README.md) décrit le relief Copernicus, les tracés OpenStreetMap, le fond ESA WorldCover et leurs licences.

Déplacer avec un doigt et zoomer ou tourner avec deux. La flèche circulaire règle aussi la rotation et l’inclinaison. Sur ordinateur, utiliser la molette et le bouton droit. Le bouton de localisation affiche une position ponctuelle pendant 90 secondes au maximum. Elle reste dans le navigateur. Les mesures d’une piste portent sur le tronçon sélectionné. Les tracés indiquent la difficulté en vert, bleu, rouge ou noir. Les remontées sont en tirets. Les symboles indiquent en même temps l’état du domaine. Une coche indique une ouverture, une croix une fermeture, un demi une ouverture partielle, un point d’exclamation un retard ou un arrêt et un point d’interrogation une information absente. Les symboles sur fond blanc correspondent à des prévisions. Sur les secteurs denses, zoomer ou sélectionner un tracé pour afficher son état. Les deux rangées de la légende permettent de combiner les filtres par difficulté et par état. Toucher une seconde fois un filtre le désactive. La lecture automatique des documents de station et l’association aux tracés peuvent comporter des erreurs. Respecter les consignes des pisteurs et le balisage.

La tâche [ski_reports.yml](.github/workflows/ski_reports.yml) publie les données datées sur la branche `ski-reports`. Elle s’exécute de décembre à avril, en journée toutes les dix minutes pour les états individuels des trois stations équipées et environ toutes les heures pour les documents prévisionnels. Les horaires de GitHub Actions sont indicatifs. Le navigateur contrôle les dates en heure de Paris et retire les états échus.

- À Auron, La Colmiane et Isola, les prévisions sont lues dans les documents publics de la station. Les cellules vides restent inconnues. À Isola, les relevés récents de Lumiplan ont priorité sur les prévisions.
- [La Foux](https://www.valdallos.com/piste-val-d-allos-la-foux.html) fournit ses états via Lumiplan et [Pra Loup](https://www.praloup.ski/fr/ouverture-pistes) via DigiSnow. Les états de ces flux expirent au plus tard après 15 minutes. Un état de liaison exige une mention explicite de la station.
- Pour Pra Loup, le bilan et le secours de journée utilisent les [données LiftRadar](https://liftradar.eu/fr/api) sous [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), issues de [Pra Loup](https://www.praloup.com/) et de [Météo-France](https://meteofrance.com/). Le rapprochement avec les tracés est effectué par Météo Atlas. Les états individuels de secours sont limités à deux heures et ne dépassent pas 15 h 30. Les totaux restent ceux du bilan daté et ne sont jamais recalculés d’après les segments OSM.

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

## Choisir une prévision et la contrôler

Le bandeau de la carte donne la validité en heure de Paris, le cycle UTC, sa provenance et son âge. Le secours Open-Meteo n’annonce aucun cycle. Les estimations de température ou de vent restent entre deux échéances du même cycle. Pour une rafale IFS, le maximum porte sur la durée inscrite dans le GRIB. La durée reste inconnue sur les anciennes publications qui ne la fournissent pas. Deux maxima espacés ne donnent pas les maxima horaires intermédiaires.

Le catalogue est lu par zone et par champ. Un secours natif plus long peut compléter la fin d’une série sur la même grille, à partir de la première heure non couverte. Le fichier léger `publication.json` des branches de secours indique les heures UTC disponibles. Les transitions restent compatibles avec les anciennes branches sans index. Un fichier d’échéance qui disparaît déclenche une seule relecture du manifeste en conservant la validité demandée. Au retour sur l’onglet, le client recontrôle les cartes de plus de quinze minutes.

Les plafonds du code sont H+51 pour AROME et HD, H+102 pour ARPÈGE et H+384 pour GFS. Les pas de GFS sont de trois heures jusqu’à H+120 puis de six heures. Les précipitations GFS sont des totaux sur six heures. Chaque estimation est répartie sur les heures de son propre intervalle. L’horizon effectif dépend du cycle et de la variable. Un horaire absent, un champ non publié et la valeur zéro sont trois cas distincts.

Les branches de production sont écrites depuis `main` uniquement. Les publications météorologiques vérifient la révision distante avant remplacement. Les branches `runs-*` et les secours conservent la couverture absolue d’un cycle récent pendant 24 h. Les collectes de Météo-France disposent d’un second créneau et la phase IFS est revérifiée après la fin des imports complets. La phase doit toujours être compatible avec le cycle courant. Les anciennes planifications restent en place. En journée, les passages fréquents peuvent reprendre des documents de ski manquants si la dernière tentative de lecture date d’au moins une heure. Un passage sans aucun nouveau bulletin exploitable entre 7 h et 17 h à Paris signale un échec après le traitement.

## Régressions hors publication

Les commandes suivantes utilisent Python 3.11 ou 3.12 et Node 22 ou plus récent. La CI de vérification ne possède que des droits en lecture. Les tests de données utilisent des répertoires temporaires.

```sh
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install numpy requests eccodes ecmwf-opendata Pillow PyYAML playwright
python3 -m unittest discover -s scripts -p 'test_*.py' -b
python3 -m unittest discover -s scripts/openings -p 'test_*.py' -b
python3 scripts/full_runs.py test
python3 scripts/local_ensemble.py --test
python3 scripts/check_workflows.py
node scripts/check_frontend.mjs
node scripts/check_forecast.mjs
node scripts/check_local_archives.mjs
node scripts/check_stations.mjs
python3 -m playwright install chromium webkit
python3 -m http.server 8000 --bind 127.0.0.1
```

Dans un deuxième terminal, sur le même dépôt, les trois parcours interceptent les services externes et utilisent une heure fixe.

```sh
. .venv/bin/activate
preuves=$(mktemp -d)
python3 scripts/browser_maps.py --matrix --out "$preuves"
python3 scripts/check_local_browser.py --proofs "$preuves"
python3 scripts/browser_stations.py --proofs "$preuves"
```

Ces contrôles donnent une référence de rendu. Ils ne valident ni la disponibilité des fournisseurs, ni la lecture des médias sur iPhone.
