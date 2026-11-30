# Référencement (SEO)

La carte interactive est une application JavaScript : son contenu vient de la base, chargée après la page, et ses liens (`#evenement=…`) ne sont pas des pages distinctes pour les moteurs de recherche. À chaque publication, le site produit donc aussi des **pages HTML statiques**, lisibles sans JavaScript.

Code : `database/seo.mjs`, appelé par `database/vite-plugin.mjs` (publication et serveur de développement).

## Pages produites

| Adresse | Contenu |
|---|---|
| `evenements/<identifiant>/` | Une page par événement : titre, date, lieu, thème, images, texte, vidéos, sources, événements précédent et suivant, lien « Voir sur la carte interactive » |
| `evenements/` | La chronologie complète, année par année, avec un lien vers chaque fiche |
| `sitemap.xml` | La liste de toutes les pages, à déclarer dans Google Search Console |
| `robots.txt` | Autorise tout sauf l'administration, et indique le sitemap |

Les URL sont lisibles : l'identifiant de l'événement, en minuscules avec des tirets (`evenements/ouvea-1988/`).

## Balises de chaque page

- `<title>` d'environ 65 caractères au plus (titre et date de l'événement) ; le nom du site est ajouté quand il reste de la place.
- `<meta name="description">` : premier paragraphe de la fiche, coupé vers 155 caractères.
- `<link rel="canonical">` : adresse absolue de la page.
- Open Graph et Twitter Card : titre, description, image (la première image de la fiche, sinon `images/og-ci-roiko.png`, 1200 × 630).
- Données structurées JSON-LD :
  - accueil : `WebSite` et `WebApplication` ;
  - fiche : `Article`, dont le sujet (`about`) est un `Event` avec dates et lieu (coordonnées comprises), plus les sources en `citation` et un `BreadcrumbList` ;
  - chronologie : `CollectionPage` avec la liste des fiches (`ItemList`).
- Structure : un seul `<h1>` par page, fil d'Ariane, `<header>`, `<nav>`, `<main>`, `<article>`, `<footer>`.

## Adresse du site

Les adresses absolues utilisent `https://<propriétaire>.github.io/<dépôt>/`, déduite du dépôt GitHub. Pour un domaine propre, définir la variable `SITE_URL` (par exemple `SITE_URL=https://ciroiko.nc/`) lors de la publication.

## À faire une fois

1. **Google Search Console** : ajouter le site, puis déclarer `sitemap.xml`.
2. **robots.txt** : sur GitHub Pages, un site publié dans un sous-dossier (`/nouvelle-caledonie-histoire/`) n'a pas la main sur le `robots.txt` lu par les moteurs, qui est celui de la racine du domaine. Le fichier produit ne sert qu'avec un domaine propre. L'administration reste de toute façon exclue par sa balise `noindex`.
