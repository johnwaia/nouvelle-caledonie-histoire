# Référencement (SEO)

La carte interactive est une application JavaScript : son contenu vient de la base, chargée après la page, et ses liens (`#evenement=…`) ne sont pas des pages distinctes pour les moteurs de recherche. À chaque publication, le site produit donc aussi des **pages HTML statiques**, lisibles sans JavaScript.

Code : `database/seo.mjs`, appelé par `database/vite-plugin.mjs` (publication et serveur de développement).

## Pages produites

| Adresse | Contenu |
|---|---|
| `evenements/<identifiant>/` | Une page par événement : titre, date, lieu, commune et tribu liées, thème, images, texte, personnage lié, vidéos, sources, autres événements de la même commune et du même thème à la même époque, événements précédent et suivant, lien « Voir sur la carte interactive » |
| `evenements/` | La chronologie complète, année par année, avec un lien vers chaque fiche |
| `communes/<identifiant>/` | Une page par commune : province, aire coutumière, image, présentation et histoire (extraits de Wikipédia, licence CC BY-SA indiquée), événements, **toutes ses tribus** (chacune à l'ancre `#<identifiant>`), sources |
| `communes/` | Les communes par province, et les tribus dont l'histoire est racontée |
| `tribus/<identifiant>/` | Une page par tribu **dont l'histoire est connue** (origines ou événements) ; les autres n'ont pas de page propre (elle serait presque vide), elles sont présentées sur la page de leur commune |
| `personnages/<identifiant>/`, `personnages/` | Une page par personnage marquant (portrait, biographie, événement lié) et leur liste |
| `sitemap.xml` | Toutes ces pages, avec la date de dernière modification (`<lastmod>`) et les images publiées avec le site (`<image:image>`) |
| `robots.txt` | Autorise tout sauf l'administration, et indique le sitemap |
| `404.html` | Page « introuvable » servie par GitHub Pages pour toute adresse inconnue (liens absolus, `noindex`) |
| `site.webmanifest` | Manifeste de l'application (nom, couleurs, icônes 192 et 512 px) : fichier fixe dans `public/` |

Les URL sont lisibles : l'identifiant de l'élément, en minuscules avec des tirets (`evenements/ouvea-1988/`, `communes/mare/`). Les adresses sont partagées avec la carte par `src/utils/pages.js` : chaque fiche ou panneau de la carte a un lien vers sa page.

## Commune d'un événement

La base ne relie pas un événement à une commune : le générateur la déduit. Il cherche le nom d'une commune (ou un autre nom usuel : Kunié, Drehu, Nengone, Iaai, Ducos, Nouville) dans le lieu de l'événement, et retient la première nommée (« Mont-Dore, près de Nouméa » → Mont-Dore). Sans nom, il prend la commune la plus proche des coordonnées (30 km au plus), sauf pour un lieu général (« Nouvelle-Calédonie », « Grande Terre », « lagons »), rattaché à aucune commune. Une tribu ayant sa page est reliée si son nom figure dans le lieu.

`npm run lieux` affiche ce rattachement pour chaque événement : à relire après l'ajout d'événements.

## Balises de chaque page

- Accueil : la description et le texte d'introduction de `index.html` contiennent `{{NB_EVENEMENTS}}`, `{{NB_TRIBUS}}` et `{{NB_COMMUNES}}`, remplacés par les nombres lus dans la base (serveur de développement et publication).
- Icônes : toutes les pages (accueil, fiches, chronologie, 404) déclarent les mêmes favicons (`favicon.ico`, 96 et 192 px, `apple-touch-icon.png`) et le manifeste.
- `<title>` d'environ 65 caractères au plus (titre et date de l'événement) ; le nom du site est ajouté quand il reste de la place. Sur la carte, le titre de l'onglet suit la fiche ou le panneau ouvert.
- `<meta name="description">` : premier paragraphe du texte, coupé vers 155 caractères.
- `<link rel="canonical">` : adresse absolue de la page.
- Open Graph et Twitter Card : titre, description, image (la première image de la page, sinon `images/og-ci-roiko.png`, 1200 × 630).
- Images : `width` et `height` lus dans l'en-tête de chaque image de la base (`database/image-size.mjs`), pour réserver leur place avant le chargement.
- Données structurées JSON-LD (éditeur commun : `Organization` « CI ROIKO », logo `favicon-512.png`) :
  - accueil : `WebSite` et `WebApplication` ;
  - événement : `Article` (auteur et éditeur, `dateModified`), avec la période en `temporalCoverage` (date ou intervalle ISO 8601, sinon texte comme « vers 1100 av. J.-C. ») et le lieu en `contentLocation` (coordonnées, commune), plus les sources en `citation`, le personnage lié en `mentions` et un `BreadcrumbList`. Pas de type `Event` : Google le réserve aux événements à venir (concerts, spectacles) et réclame alors date, adresse, billetterie (`offers`) et statut, ce qui signalait des erreurs dans la Search Console ;
  - commune : `WebPage` dont le sujet est un `AdministrativeArea` (coordonnées, province, tribus, lien Wikipédia) ;
  - tribu : `WebPage` et `Place` (nom en langue, coordonnées, commune) ;
  - personnage : `ProfilePage` et `Person` ;
  - chronologie, communes, personnages : `CollectionPage` avec la liste des pages (`ItemList`).
- Structure : un seul `<h1>` par page, fil d'Ariane, `<header>`, `<nav>`, `<main>`, `<article>`, `<footer>`.

## Adresse du site

Les adresses absolues utilisent `https://<propriétaire>.github.io/<dépôt>/`, déduite du dépôt GitHub. Le site est publié sur **https://ciroiko.com/** : la variable `SITE_URL` est définie dans `.github/workflows/deploy.yml`.

## À faire une fois

1. **Google Search Console** : ajouter le site, puis déclarer `sitemap.xml`.
2. **robots.txt** : sur GitHub Pages, un site publié dans un sous-dossier (`/nouvelle-caledonie-histoire/`) n'a pas la main sur le `robots.txt` lu par les moteurs, qui est celui de la racine du domaine. Le fichier produit ne sert qu'avec un domaine propre. L'administration reste de toute façon exclue par sa balise `noindex`.
