# La recherche

La barre de recherche est en haut à gauche de la carte. Une seule saisie cherche partout : il n'y a rien à choisir avant de taper.

Code : `src/components/SearchBox.vue`.

| Type de résultat | On le trouve par | Quand on le choisit |
|---|---|---|
| **Personnage** | nom, ou un mot de sa biographie | la page de sa biographie complète s'ouvre |
| **Commune** | nom, nom kanak, aire, ou un mot de son histoire | la carte n'affiche plus que cette commune, zoome dessus et ouvre sa fiche |
| **Tribu** | nom, nom local ou commune | la carte n'affiche plus que cette tribu, zoome dessus et ouvre sa fiche |
| **Village ou hameau** | nom, nom local ou commune | ouvre sa fiche (petite carte, commune, événements qui s'y sont déroulés) |
| **Aire coutumière** | nom, ou un mot de sa présentation | sa fiche s'ouvre, avec les aires affichées sur la carte |
| **Province** | nom, chef-lieu, ou un mot de sa présentation | sa fiche s'ouvre, avec les provinces affichées sur la carte |
| **Événement** | titre, lieu, année, ou un mot de sa fiche | la fiche de l'événement s'ouvre, et la frise passe à son année |

Un nom cité dans un texte est donc trouvé : « Segou » donne la fiche où il apparaît, même s'il n'a pas de fiche à lui.

## Fonctionnement

- Les accents et les majuscules ne comptent pas : « ouvea » trouve « Ouvéa ».
- Tous les mots tapés doivent être trouvés (« tjibaou 1988 »).
- Ordre des résultats : d'abord les noms qui **commencent** par la recherche, puis ceux qui la **contiennent**, puis les autres noms (nom kanak, lieu, année), enfin les textes des fiches. À égalité : personnages, communes, tribus, villages, hameaux, aires, provinces, puis événements (dans l'ordre chronologique).
- La recherche dans les textes commence à 3 lettres.
- 40 résultats au maximum.
- Sous chaque résultat : son type et ses repères (date et lieu d'un événement, commune d'une tribu…). Pour un résultat trouvé dans le texte, le passage où le mot est cité.

## Clavier

- ↓ ↑ : se déplacer dans les résultats ;
- Entrée : choisir le résultat en surbrillance ;
- Échap : fermer la liste.

## Revenir à l'affichage complet

Après le choix d'une tribu ou d'une commune, un bandeau « Affiché : Tribu de … » apparaît sous la barre. Son bouton × réaffiche tout. Les boutons de l'en-tête (Tribus, Communes…) le font aussi.

## Accessibilité

- Les fiches sont de vraies boîtes de dialogue : le focus y entre à l'ouverture, et elles se ferment avec Échap.
- Les boutons de l'en-tête indiquent leur état (activé ou non) aux lecteurs d'écran.
- La recherche est une liste de suggestions accessible (combobox) : champ doté d'une étiquette, nombre de résultats annoncé.
- Les images ont une description (texte alternatif) ; à défaut, le titre de l'événement est utilisé.
- Les points de la carte et les cases des tribus sont accessibles au clavier, avec un libellé (« Tribu de … »).
