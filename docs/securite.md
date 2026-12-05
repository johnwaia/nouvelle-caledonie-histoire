# Sécurité

Ce que le site protège, et comment.

## Site public

- **Politique de sécurité du contenu** (CSP, ajoutée à la publication par `vite.config.js`) :
  - seuls les scripts du site s'exécutent ;
  - les données ne partent que vers le site lui-même et vers le service des demandes ;
  - les images peuvent venir d'autres sites (Wikimedia, fond de carte) ;
  - toute ressource demandée en `http://` l'est en `https://` (`upgrade-insecure-requests`, aussi sur l'administration et les pages statiques).
- **Adresse transmise aux autres sites** (`<meta name="referrer" content="strict-origin-when-cross-origin">`) : le fond de carte et les sites d'images ne reçoivent que l'adresse du site, jamais celle de la page ouverte. L'administration n'en transmet aucune (`no-referrer`).
- **Copie hors ligne** (service worker) : seuls la page d'accueil, la base, les images et les scripts du site sont gardés ; l'administration et ses scripts viennent toujours du réseau.
- **Textes** : tout ce qui vient de la base est affiché comme du texte, jamais comme du code. Les bulles de la carte, construites en HTML, échappent leur contenu (`esc` dans `MapView.vue`). Les adresses d'images placées dans les styles sont encodées (`cssUrl`).
- **Liens** : voir « Liens et images externes » ci-dessous. Les liens externes s'ouvrent avec `rel="noopener noreferrer"`.

## Images SVG

Un SVG peut contenir du code, et il est publié sur la même adresse que l'administration. Il n'est donc accepté que s'il se limite à un sous-ensemble sûr du format (liste blanche, `src/db/svg.js`) :
- XML simple en UTF-8 : ni DOCTYPE, ni entité définie, ni CDATA, ni instruction de traitement ;
- éléments de dessin, dégradés, filtres et animations seulement : ni script, ni lien `<a>`, ni contenu HTML intégré (`foreignObject`), ni `feImage` ;
- aucun gestionnaire d'événement (`onload=`…) ;
- liens internes (`#id`) seulement ; une image intégrée doit être une image matricielle `data:image/png|jpeg|gif|webp|avif` ;
- styles sans ressource externe : `url(#id)` seulement, ni `@import`, ni `image-set`, ni caractère d'échappement ;
- animations (`animate`, `set`…) qui ne visent pas un lien (`href`).

Le contrôle s'applique à l'envoi d'une image (`src/db/write.js`) et à toute la base (`npm run check-data`).

## Liens et images externes

- Une image affichée par le site est un fichier publié avec lui ou un lien `https://` : en `http://`, le navigateur la bloquerait ou la signalerait comme non sécurisée.
- Les liens (sources, vidéos, page d'origine d'une image, Wikipédia) doivent commencer par `http://` ou `https://` ; `http://` est accepté mais signalé par un avertissement.

## Administration en ligne (`admin.html`)

- **Jeton GitHub** :
  - il est gardé en mémoire seulement, jamais enregistré ;
  - il n'est envoyé qu'à GitHub et au service des demandes ;
  - une CSP stricte empêche de l'envoyer ailleurs.
- **Jeton recommandé** : « fine-grained », limité au dépôt, avec la seule permission « Contents : Read and write » et une date d'expiration.
- **Cadres** : la page refuse de s'afficher dans le cadre d'une autre page, ce qui empêche qu'un site piégé la recouvre pour faire saisir le jeton.
- **Publication** : refusée si la base a changé entre-temps sur GitHub, plutôt que d'écraser ces changements.

## Administration locale (`npm run admin`)

- Elle n'écoute que sur l'ordinateur (127.0.0.1).
- Elle refuse les requêtes d'un autre site : adresse et origine sont vérifiées, ce qui bloque le « DNS rebinding » et les requêtes forgées.
- Un envoi de plus de 8 Mo est refusé dès que la limite est dépassée : la lecture s'arrête et la connexion est fermée.
- Les SVG servis par l'administration locale ne peuvent pas exécuter de script.
- `gh` est lancé par son chemin complet, sans passer par le `PATH`.

## Service des demandes (`worker/`)

- **Envoi** : n'importe quel visiteur peut envoyer une demande, mais seulement depuis le site autorisé (`ALLOWED_ORIGINS`). La liste de production ne contient que les adresses publiques ; `npm run demandes` et `npm run test-local` ajoutent l'adresse locale au lancement (`--var`).
- **Limites** :
  - 5 envois par heure et par visiteur ;
  - 1 000 demandes en attente au maximum ;
  - 60 Ko par demande, taille vérifiée avant lecture.
- **Validation** : les demandes passent par les mêmes règles que le site (`src/db/proposals.js`). Un champ piège arrête les robots.
- **Lecture et traitement** : réservés aux personnes qui ont le droit d'écrire dans le dépôt GitHub, ce que GitHub vérifie à chaque appel.
- **Vie privée** : l'adresse IP n'est gardée que sous forme d'empreinte, effacée après 24 heures.

Après une modification de `worker/src/index.mjs` ou de `src/db/proposals.js`, il faut redéployer le service :

```bash
npx wrangler@4.171.0 deploy --config worker/wrangler.toml
```

## Publication

- Le workflow GitHub Actions est en lecture seule, sauf l'étape de déploiement.
- Les actions sont épinglées par empreinte de commit (version en commentaire) : un tag déplacé ne change pas ce qui s'exécute.
- Les dépendances sont installées sans exécuter leurs scripts (`npm ci --ignore-scripts`).
- `npm audit --omit=dev --audit-level=high` bloque la publication si une dépendance du site (Vue, Leaflet, sql.js) a une faille connue grave.
- Dependabot (`.github/dependabot.yml`) propose chaque semaine les mises à jour des dépendances et des actions, sous forme de pull requests à relire.
- Wrangler est appelé dans une version exacte (`wrangler@4.171.0`), pas « la dernière 4.x ».
