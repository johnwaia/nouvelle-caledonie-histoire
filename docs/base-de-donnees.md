# Base de données

Toutes les informations et les images du site sont dans un seul fichier : **`database/kanaky.sqlite`**. Les tables sont décrites dans `database/schema.sql`.

## Comment le site la lit

- À la publication, le navigateur reçoit une **copie sans les images** (`data/kanaky.sqlite`) et la lit avec [sql.js](https://sql.js.org).
- Chaque image stockée dans la base devient un **fichier séparé** (`images/evenements/…`, `images/logos/…`), chargé seulement quand il est affiché.
- Lecture : `src/db/read.js` ; écriture : `src/db/write.js`. Les mêmes fonctions servent au site, à l'administration et aux scripts.

## Tables

| Table | Contenu |
|---|---|
| `events` | événements : titre, date, date de fin, date approximative, texte de date, lieu, coordonnées, catégorie, description, logo, image principale, « placer sous les autres », ordre |
| `event_images` | images supplémentaires d'un événement, dans l'ordre |
| `event_sources` | sources d'un événement |
| `event_videos` | vidéos d'un événement |
| `event_chemins` | étapes d'un chemin tracé sur la carte (nom, lat, lon, dans l'ordre), ex. le chemin du pardon de juillet 2004 ; à remplir dans la base (le formulaire d'administration ne les modifie pas) |
| `recensements` | population aux recensements (année, population totale, population kanak, note, source, lien) : recensements coloniaux arrondis de 1887 à 1951 (Malignac, ORSTOM 1957), puis INSEE-ISEE depuis 1956 ; panneau « Population » de la carte |
| `commune_populations`, `province_populations` | population de chaque commune et de chaque province aux recensements ISEE de 1996, 2004, 2009, 2014, 2019 et 2025 (population municipale et population totale avec doubles comptes) ; fiches commune et province : `node scripts/import-populations.mjs` (chiffres du tableau ISEE « Populations aux différents recensements », mis à jour le 22/07/2025) |
| `maires` | maires successifs de chaque commune (dates du mandat, parti, précision : profession, démission, décès en fonction) ; fiche et page de la commune. D'après les listes des maires des articles Wikipédia des communes (« Liste des maires de Nouméa » pour Nouméa), complétées par « Élections municipales de 2026 en Nouvelle-Calédonie » |
| `portraits` | portrait de chaque titulaire des fonctions politiques qui n'est pas un personnage du site : image sous licence libre de sa page Wikipédia (Wikimedia Commons), avec auteur et licence dans `images.credit` et lien vers la page du fichier dans `images.source` ; fenêtre « Fonctions politiques », crédits sous la liste. `node scripts/import-portraits.mjs` (les personnages gardent le portrait de leur fiche, les autres une initiale) |
| `glossaire` | termes difficiles : `terme`, `definition`, `formes` (tableau JSON d'expressions régulières cherchées dans le titre et le texte des fiches) et `casse` (1 : la casse compte, pour les sigles). La fiche de chaque événement (carte et page statique) donne, à la fin, la définition des termes qu'elle emploie ; la page `glossaire/` les réunit toutes |
| `chefs_coutumiers` | chefs de tribu et grands chefs : désignation ou cessation de fonction constatée par une délibération du Sénat coutumier (`deliberation`, lien vers le PDF dans `source`), à compter de `depuis`. `tribu_id` vide : grand chef du `district`, affiché sur la commune. Fiche et page de la tribu (« Chefferie »), de la commune (« Grande chefferie »), recherche. Seulement le nom : ni date ni lieu de naissance. On n'écrit jamais « chef actuel » : un changement plus récent peut manquer |
| `senateurs_coutumiers` | les deux sénateurs coutumiers de chaque aire, pour chaque mandature du Sénat coutumier depuis 1999 (1999-2005 à 2025-2030), avec les remplaçants et la date de leur entrée ; fiche et page de l'aire. D'après le site du Sénat coutumier (« Historique » et « Les sénateurs coutumiers ») |
| `noms_liens` | noms de personnes cités en gras dans les textes (`**Nom**`) : lien vers la page du personnage du site (autres graphies de son nom, son nom exact suffit) ou vers sa page Wikipédia (personnes sans fiche, vérifiées une à une : la bonne personne, en lien avec le pays). Les maires (`maires.wikipedia`) et titulaires (`mandats.wikipedia`) ont aussi leur lien ; un personnage du site renvoie toujours vers sa page. Code : `src/utils/liens.js`, `src/components/NomLien.vue` |
| `coincidences`, `coincidence_evenements` | coïncidences de l'histoire (même lieu, même jour de l'année…) : titre, texte (`**Nom**` en gras, lignes « - » en puces) et événements liés. Un bouton doré, brillant et animé, dans la barre du haut, les affiche seulement à l'année de l'événement le plus récent (`src/components/CoincidencePanel.vue`) ; `npm run check-data` vérifie cette année. Un événement cité ne peut pas être supprimé dans l'administration. Pas encore modifiables dans l'administration |
| `categories` | catégories (nom, couleur, ordre) |
| `periods` | grandes périodes historiques |
| `images` | toutes les images : identifiant, crédit, page d'origine |
| `image_data` | contenu des images stockées dans la base |
| `tribus`, `tribu_evenements`, `tribu_sources` | tribus, leurs événements marquants et leurs sources. Les événements de la frise qui concernent une tribu (lieu, titre ou texte qui la nomment dans sa commune, ou « tribu de X » ailleurs) s'ajoutent tout seuls à son histoire, sans être recopiés ici : `src/utils/rattachement.js` |
| `communes`, `commune_sources` | communes et leurs sources ; nom kanak de la commune et sa source (`nom_kanak`, `nom_kanak_source` : J.-C. Gay, IRD 2014, Province Nord, DITTT), `node scripts/noms-kanak.mjs` ; contour de la commune (`contour`, géométrie GeoJSON des limites communales simplifiées de Géorep, Licence Ouverte), tracé sur la carte quand les communes sont affichées : `node scripts/import-contours-communes.mjs` |
| `villages` | villes, villages et hameaux (calque « Villages et hameaux ») : couche « Localités et zones bâties » de la DITTT, `node scripts/import-villages.mjs` |
| `aires`, `provinces` | zones de la carte (contour GeoJSON, couleur, description) |
| `personnages` | personnages marquants : nom, biographie (complète sur sa page, `resume` facultatif plus court pour la carte), années (et mois) d'affichage, portrait, fiche liée, page Wikipédia (lien sur le nom) |
| `fonctions`, `fonction_periodes`, `mandats` | fonctions politiques (boutons en haut à droite de la carte) : années d'existence du poste (fin vide : toujours actif) et titulaires (dates `AAAA`, `AAAA-MM` ou `AAAA-MM-JJ`, fin vide : toujours en fonction ; jusqu'en 2018, page de la chronologie d'Isabelle Leblic, 2018 ; ensuite, source et lien propres à chaque titulaire ; page Wikipédia de la personne, liée sur son nom) |

`events`, `tribus` et `communes` ont une colonne `modifie_le` (AAAA-MM-JJ) : l'enregistrement (`saveEvent`, `saveTribu`, `saveCommune`, depuis l'administration ou un script) la met à la date du jour, **seulement si le contenu a changé** (sources, images et événements liés compris). Elle sert au référencement (`dateModified`, `<lastmod>` du sitemap).

## Règles pour un événement

- **Obligatoires** : identifiant (a-z, 0-9, tirets), titre, date, lieu, catégorie, description.
- **Date** : `AAAA`, `AAAA-MM` ou `AAAA-MM-JJ` ; année négative avant notre ère. Le mois sert aux boutons de mois (voir [frise-annees-mois.md](frise-annees-mois.md)).
- **Date de fin** (facultative) : pour un événement qui dure.
- **Date approximative** et **texte affiché à la place de la date** (« Années 1960-1970 », « 1958 (ou 1957) ») : facultatifs.
- **Lieu** : texte affiché dans la fiche ; les **coordonnées** placent le point. Sans coordonnées, l'événement est « hors de l'archipel ».
- **Logo** (facultatif) : voir [images-et-logos.md](images-et-logos.md).
- **Placer sous les autres points de l'année** : utilisé pour les drapeaux de 1984 ; sans effet s'il ne reste pas assez de terre en dessous.
- **Sources** recommandées (un avertissement est affiché sinon).

Les événements d'une même date sont départagés par leur ordre d'enregistrement.

## Catégories

| Catégorie | Couleur |
|---|---|
| Peuplement & sociétés kanak | ocre |
| Explorations | bleu |
| Religions & croyances | brun (logo bible sur la carte) |
| Colonisation & bagne | violet |
| Migrations & communautés | indigo |
| Conflits & violences | rouge |
| Politique & institutions | rose |
| Économie & nickel | orange |
| Transports & communications | gris |
| Éducation & savoirs | vert foncé |
| Culture & patrimoine | vert d'eau |
| Environnement | vert |
| Catastrophes naturelles | ardoise |
| Santé | bleu ciel |

Nom et couleur se modifient dans l'onglet « Catégories » de l'administration. L'icône de chaque catégorie est dessinée dans `src/utils/icons.js` : une nouvelle catégorie sans icône y reçoit un simple rond.

## Vérifier la base

```bash
npm run check-data
```

Affiche les erreurs (qui bloquent la publication) et les avertissements (sans source, image sans crédit…), puis un bilan : nombre d'événements, de tribus, de communes et d'images. `npm run build` lance cette vérification avant de construire le site.

## Mettre à jour les tribus et les communes

```bash
node scripts/import-tribus.mjs    # liste officielle des tribus (DITTT)
node scripts/import-communes.mjs  # communes et leur histoire (Wikipédia)
```

- L'import des tribus **conserve** les fiches rédigées et les tribus ajoutées à la main (case « Conserver cette tribu lors d'un import officiel »).
- L'import des communes **recharge** « Présentation » et « Histoire » depuis Wikipédia. Pour garder un texte retouché, le mettre dans « Histoire manuelle ».

## Précautions

- Git ne sait pas **fusionner** deux versions de la base : faire `git pull` avant de la modifier, et ne pas la modifier sur deux branches ou à deux endroits en même temps.
- Faire une copie du fichier avant une grosse modification.
