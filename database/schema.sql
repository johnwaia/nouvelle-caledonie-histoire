-- Base de CI ROIKO · Une histoire en carte. Fichier : database/kanaky.sqlite

CREATE TABLE categories (
  id       TEXT PRIMARY KEY,
  label    TEXT NOT NULL,
  color    TEXT NOT NULL,
  position INTEGER NOT NULL
) STRICT;

CREATE TABLE periods (
  id        TEXT PRIMARY KEY,
  name      TEXT NOT NULL,
  from_year REAL NOT NULL,
  to_year   REAL, -- NULL : période en cours
  color     TEXT NOT NULL,
  position  INTEGER NOT NULL
) STRICT;

-- Une image est soit stockée dans la base (image_data), soit un lien (id = https://…).
-- L'id d'une image stockée est le chemin où le site la publie : images/evenements/x.jpg
CREATE TABLE images (
  id     TEXT PRIMARY KEY,
  credit TEXT,
  source TEXT -- page d'origine
) STRICT;

CREATE TABLE image_data (
  image_id TEXT PRIMARY KEY REFERENCES images(id) ON DELETE CASCADE,
  mime     TEXT NOT NULL,
  data     BLOB NOT NULL
) STRICT;

CREATE TABLE events (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  date        TEXT NOT NULL, -- AAAA, AAAA-MM ou AAAA-MM-JJ
  end_date    TEXT,
  approx      INTEGER NOT NULL DEFAULT 0 CHECK (approx IN (0, 1)),
  date_label  TEXT,
  place       TEXT NOT NULL,
  lat         REAL, -- NULL : hors de l'archipel
  lon         REAL,
  category_id TEXT NOT NULL REFERENCES categories(id),
  description TEXT NOT NULL,
  logo_id     TEXT REFERENCES images(id),
  image_id    TEXT REFERENCES images(id),
  image_alt   TEXT,
  au_sud      INTEGER NOT NULL DEFAULT 0 CHECK (au_sud IN (0, 1)),
  position    INTEGER NOT NULL, -- départage les événements de même date
  modifie_le  TEXT, -- AAAA-MM-JJ, mis à jour à chaque changement (référencement : dateModified, lastmod)
  CHECK ((lat IS NULL) = (lon IS NULL))
) STRICT;

CREATE TABLE event_sources (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  label    TEXT NOT NULL,
  url      TEXT,
  PRIMARY KEY (event_id, position)
) STRICT;

-- Images supplémentaires d'un événement, après l'image principale (events.image_id)
CREATE TABLE event_images (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  image_id TEXT NOT NULL REFERENCES images(id),
  alt      TEXT,
  PRIMARY KEY (event_id, position)
) STRICT;

CREATE TABLE event_videos (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  label    TEXT,
  url      TEXT NOT NULL,
  PRIMARY KEY (event_id, position)
) STRICT;

-- Chemin d'un événement : étapes reliées sur la carte, dans l'ordre (ex. le chemin du pardon de 2004)
CREATE TABLE event_chemins (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  nom      TEXT NOT NULL,
  lat      REAL NOT NULL,
  lon      REAL NOT NULL,
  -- Tracé jusqu'à l'étape suivante (JSON [[lat, lon], …], points intermédiaires) : route maritime,
  -- routes… ; sans tracé, les deux étapes sont reliées en ligne droite.
  trace    TEXT,
  PRIMARY KEY (event_id, position)
) STRICT;

CREATE TABLE aires (
  id          TEXT PRIMARY KEY,
  nom         TEXT NOT NULL UNIQUE,
  couleur     TEXT NOT NULL,
  description TEXT,
  geometry    TEXT NOT NULL, -- géométrie GeoJSON
  position    INTEGER NOT NULL
) STRICT;

CREATE TABLE provinces (
  id          TEXT PRIMARY KEY,
  nom         TEXT NOT NULL,
  cle         TEXT NOT NULL UNIQUE, -- nom court : Nord, Sud, Îles Loyauté
  couleur     TEXT NOT NULL,
  chef_lieu   TEXT,
  description TEXT,
  geometry    TEXT NOT NULL,
  position    INTEGER NOT NULL
) STRICT;

CREATE TABLE communes (
  id                TEXT PRIMARY KEY,
  nom               TEXT NOT NULL UNIQUE,
  province_id       TEXT NOT NULL REFERENCES provinces(id),
  aire_id           TEXT NOT NULL REFERENCES aires(id),
  lat               REAL NOT NULL,
  lon               REAL NOT NULL,
  resume            TEXT,
  histoire          TEXT,
  histoire_manuelle TEXT, -- remplace « histoire » si elle est remplie
  nom_kanak         TEXT, -- nom de la commune en langue kanak (scripts/noms-kanak.mjs)
  nom_kanak_source  TEXT, -- source de ce nom : « libellé|adresse »
  wikipedia         TEXT,
  image_id          TEXT REFERENCES images(id),
  image_alt         TEXT,
  modifie_le        TEXT, -- AAAA-MM-JJ, mis à jour à chaque changement
  contour           TEXT  -- limites de la commune (géométrie GeoJSON, Géorep) : scripts/import-contours-communes.mjs
) STRICT;

CREATE TABLE commune_sources (
  commune_id TEXT NOT NULL REFERENCES communes(id) ON DELETE CASCADE,
  position   INTEGER NOT NULL,
  label      TEXT NOT NULL,
  url        TEXT,
  PRIMARY KEY (commune_id, position)
) STRICT;

-- Portraits des titulaires des fonctions politiques qui ne sont pas des personnages du site : image libre de leur
-- page Wikipédia (Wikimedia, auteur et licence dans images.credit) : scripts/import-portraits.mjs.
CREATE TABLE portraits (
  nom      TEXT PRIMARY KEY, -- nom tel qu'il figure dans les mandats
  image_id TEXT NOT NULL REFERENCES images(id) ON DELETE CASCADE
) STRICT;

-- Les 19 gouvernements de la Nouvelle-Calédonie depuis l'accord de Nouméa et leurs membres, d'après les pages
-- Wikipédia de chaque gouvernement (version citée dans url) ; fonctions politiques et page gouvernements/.
CREATE TABLE gouvernements (
  numero         INTEGER PRIMARY KEY, -- 1 à 19
  nom            TEXT,                -- « Gouvernement Lèques »
  debut          TEXT NOT NULL,       -- AAAA-MM-JJ
  fin            TEXT,                -- vide : en fonction
  president      TEXT NOT NULL,
  vice_president TEXT,
  source         TEXT NOT NULL,
  url            TEXT NOT NULL
) STRICT;
CREATE TABLE gouvernement_membres (
  gouvernement INTEGER NOT NULL REFERENCES gouvernements(numero) ON DELETE CASCADE,
  position     INTEGER NOT NULL,
  nom          TEXT NOT NULL,
  groupe       TEXT,  -- liste ou groupe dont le membre est issu
  parti        TEXT,
  secteurs     TEXT,  -- secteurs de compétence
  note         TEXT,  -- démission, entrée en cours de gouvernement
  PRIMARY KEY (gouvernement, position)
) STRICT;

-- Membres du congrès par mandature, d'après la page « Nos élus » du congrès (congres.nc, copies archivées
-- pour la mandature 2019-2026) ; fonctions politiques.
CREATE TABLE congres_mandatures (
  numero INTEGER PRIMARY KEY, -- 5 : 2019-2026, 6 : depuis 2026
  debut  TEXT NOT NULL,
  fin    TEXT,
  source TEXT NOT NULL,
  url    TEXT NOT NULL,
  note   TEXT
) STRICT;
CREATE TABLE congres_membres (
  mandature INTEGER NOT NULL REFERENCES congres_mandatures(numero) ON DELETE CASCADE,
  position  INTEGER NOT NULL,
  nom       TEXT NOT NULL,
  province  TEXT NOT NULL CHECK (province IN ('sud', 'nord', 'iles')),
  groupe    TEXT,
  PRIMARY KEY (mandature, position)
) STRICT;

-- Partis politiques de Nouvelle-Calédonie (résumés des articles Wikipédia, version citée dans url) et leurs élus
-- en fonction : membres du Congrès de la dernière mandature, du dernier gouvernement et maires ; page partis/.
CREATE TABLE partis (
  id             TEXT PRIMARY KEY,
  sigle          TEXT,
  nom            TEXT NOT NULL,
  camp           TEXT NOT NULL CHECK (camp IN ('independantiste', 'non-independantiste', 'charniere')),
  type           TEXT NOT NULL CHECK (type IN ('parti', 'coalition')),
  coalition      TEXT REFERENCES partis(id), -- coalition ou front dont le parti est membre
  fondation      TEXT,
  disparition    TEXT,
  historique     INTEGER NOT NULL DEFAULT 0, -- parti disparu ou sans activité récente : section « historiques »
  positionnement TEXT,
  idees          TEXT, -- courants d'idées, séparés par « ; »
  resume         TEXT NOT NULL,
  ligne          TEXT, -- ligne politique, notamment sur l'avenir institutionnel
  source         TEXT NOT NULL,
  url            TEXT NOT NULL,
  position       INTEGER NOT NULL,
  logo_id        TEXT REFERENCES images(id) -- logo du parti (licence libre, ou fourni « droits réservés »)
) STRICT;
CREATE TABLE parti_membres (
  parti_id TEXT NOT NULL REFERENCES partis(id) ON DELETE CASCADE, -- parti, ou coalition quand le parti n'est pas connu
  fonction TEXT NOT NULL CHECK (fonction IN ('congres', 'gouvernement', 'maire')),
  nom      TEXT NOT NULL, -- tel qu'il figure dans congres_membres, gouvernement_membres ou maires
  note     TEXT,
  PRIMARY KEY (parti_id, fonction, nom)
) STRICT;

-- Sénateurs coutumiers de chaque aire (deux sièges par aire), par mandature depuis 1999, d'après le site du Sénat
-- coutumier (senat-coutumier.nc : « Historique », « Les sénateurs coutumiers ») ; fiche et page de l'aire.
CREATE TABLE senateurs_coutumiers (
  aire_id   TEXT NOT NULL REFERENCES aires(id) ON DELETE CASCADE,
  mandature INTEGER NOT NULL, -- 1 (1999-2005) à 6 (2025-2030)
  debut     INTEGER NOT NULL, -- années de la mandature
  fin       INTEGER NOT NULL,
  siege     INTEGER NOT NULL CHECK (siege IN (1, 2)),
  rang      INTEGER NOT NULL, -- 1 : désigné en début de mandature ; 2, 3 : remplaçants successifs
  nom       TEXT NOT NULL,
  depuis    TEXT,             -- remplaçant : date de son entrée (« 22 novembre 2003 », « 2018 », « fin 2024 »)
  PRIMARY KEY (aire_id, mandature, siege, rang)
) STRICT;

-- Maires successifs de chaque commune, d'après les listes des articles Wikipédia des communes (« Liste des maires
-- de Nouméa » pour Nouméa) et « Élections municipales de 2026 en Nouvelle-Calédonie » ; fiche et page de la commune.
-- Dates AAAA, AAAA-MM ou AAAA-MM-JJ ; fin vide : toujours en fonction.
CREATE TABLE maires (
  commune_id TEXT NOT NULL REFERENCES communes(id) ON DELETE CASCADE,
  position   INTEGER NOT NULL,
  nom        TEXT NOT NULL,
  debut      TEXT NOT NULL,
  fin        TEXT,
  parti      TEXT,
  note       TEXT, -- profession, autres fonctions, démission ou décès en fonction
  wikipedia  TEXT, -- page Wikipédia du maire (lien sur son nom)
  PRIMARY KEY (commune_id, position),
  CHECK (fin IS NULL OR fin >= substr(debut, 1, length(fin)))
) STRICT;

CREATE TABLE tribus (
  id           TEXT PRIMARY KEY,
  nom          TEXT NOT NULL,
  nom_local    TEXT,
  commune_id   TEXT NOT NULL REFERENCES communes(id),
  aire_id      TEXT NOT NULL REFERENCES aires(id),
  ile          TEXT,
  lat          REAL NOT NULL,
  lon          REAL NOT NULL,
  origines     TEXT,
  ajout_manuel INTEGER NOT NULL DEFAULT 0 CHECK (ajout_manuel IN (0, 1)),
  modifie_le   TEXT -- AAAA-MM-JJ, mis à jour à chaque changement
) STRICT;
CREATE INDEX tribus_commune ON tribus(commune_id);

CREATE TABLE tribu_evenements (
  tribu_id TEXT NOT NULL REFERENCES tribus(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  date     TEXT NOT NULL,
  texte    TEXT NOT NULL,
  PRIMARY KEY (tribu_id, position)
) STRICT;

CREATE TABLE tribu_sources (
  tribu_id TEXT NOT NULL REFERENCES tribus(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  label    TEXT NOT NULL,
  url      TEXT,
  PRIMARY KEY (tribu_id, position)
) STRICT;

-- Personnages qui apparaissent à côté de la carte pendant certaines années (portrait détouré, fond transparent).
CREATE TABLE personnages (
  id         TEXT PRIMARY KEY,
  nom        TEXT NOT NULL,
  legende    TEXT, -- biographie en lien avec le pays (complète sur sa page)
  resume     TEXT, -- version courte affichée sur la carte (à défaut : legende)
  debut      INTEGER NOT NULL, -- première année d'apparition
  fin        INTEGER NOT NULL, -- dernière année (comprise)
  mois       INTEGER CHECK (mois BETWEEN 1 AND 12), -- année affichée mois par mois : à partir de ce mois
  echelle    REAL CHECK (echelle > 0 AND echelle <= 1), -- taille réduite (portrait en gros plan)
  image_id   TEXT NOT NULL REFERENCES images(id),
  event_id   TEXT REFERENCES events(id) ON DELETE SET NULL, -- fiche ouverte au clic
  wikipedia  TEXT, -- page Wikipédia de la personne (lien sur son nom)
  CHECK (fin >= debut)
) STRICT;

-- Noms de personnes cités en gras dans les textes (**Nom**) : lien vers la page du personnage du site
-- (autre graphie ou forme courte de son nom ; son nom exact suffit sans ligne ici) ou vers sa page Wikipédia.
CREATE TABLE noms_liens (
  nom           TEXT PRIMARY KEY, -- tel qu'il est écrit entre ** **
  personnage_id TEXT REFERENCES personnages(id) ON DELETE CASCADE,
  wikipedia     TEXT,
  CHECK ((personnage_id IS NULL) <> (wikipedia IS NULL))
) STRICT;

-- Fonctions politiques (boutons de la carte), d'après la chronologie d'Isabelle Leblic (2018).
CREATE TABLE fonctions (
  id          TEXT PRIMARY KEY,
  nom         TEXT NOT NULL,
  description TEXT,
  position    INTEGER NOT NULL
) STRICT;

-- Années pendant lesquelles le poste existe (fin vide : toujours actif).
CREATE TABLE fonction_periodes (
  fonction_id TEXT NOT NULL REFERENCES fonctions(id) ON DELETE CASCADE,
  debut       INTEGER NOT NULL,
  fin         INTEGER,
  PRIMARY KEY (fonction_id, debut),
  CHECK (fin IS NULL OR fin >= debut)
) STRICT;

-- Titulaires : dates AAAA, AAAA-MM ou AAAA-MM-JJ ; fin vide : toujours en fonction.
-- Jusqu'en 2018 : page de la chronologie Leblic ; après : source et lien propres au titulaire.
CREATE TABLE mandats (
  fonction_id TEXT NOT NULL REFERENCES fonctions(id) ON DELETE CASCADE,
  position    INTEGER NOT NULL,
  nom         TEXT NOT NULL,
  precision   TEXT,
  debut       TEXT NOT NULL,
  fin         TEXT,
  page        INTEGER, -- page de la chronologie Leblic
  source      TEXT,    -- autre source (titulaires après 2018)
  url         TEXT,
  wikipedia   TEXT,    -- page Wikipédia de la personne (lien sur son nom)
  PRIMARY KEY (fonction_id, position),
  CHECK (fin IS NULL OR fin >= substr(debut, 1, length(fin))) -- « 1999 » couvre « 1999-08-24 »
) STRICT;

-- Villages et hameaux (bouton « Carte » → « Villages et hameaux »), d'après la couche « Localités et zones
-- bâties » (Gouvernement de la Nouvelle-Calédonie / D.I.T.T.T.) : scripts/import-villages.mjs.
CREATE TABLE villages (
  id         TEXT PRIMARY KEY,
  nom        TEXT NOT NULL,
  nom_local  TEXT,
  type       TEXT NOT NULL CHECK (type IN ('village', 'hameau')), -- ville ou village ; hameau (lieu-dit habité)
  chef_lieu  INTEGER NOT NULL DEFAULT 0 CHECK (chef_lieu IN (0, 1)),
  commune_id TEXT NOT NULL REFERENCES communes(id),
  lat        REAL NOT NULL,
  lon        REAL NOT NULL
) STRICT;

-- Mines (bouton « Mines » de la carte) : centres miniers autorisés ou en fermeture et usines métallurgiques,
-- d'après la couche « Exploitation minière » de la DIMENC (Licence Ouverte) : scripts/import-mines.mjs.
CREATE TABLE mines (
  id            TEXT PRIMARY KEY,
  type          TEXT NOT NULL CHECK (type IN ('centre', 'usine')),
  nom           TEXT NOT NULL,
  massif        TEXT,
  commune       TEXT,
  titulaire     TEXT,             -- société titulaire de l'autorisation (ou exploitant de l'usine)
  sigle         TEXT,             -- SLN, NMC, KNS…
  sous_traitant TEXT,             -- tâcheron
  statut        TEXT NOT NULL,    -- centres : 'exploitation' | 'fermeture' ; usines : état (« En production »…)
  procede       TEXT,             -- usines : pyrométallurgique, hydrométallurgique
  depuis        INTEGER,          -- usines : année de mise en service
  lat           REAL NOT NULL,
  lon           REAL NOT NULL
) STRICT;

-- Groupes économiques (rubrique « Groupes économiques » du bouton « Carte ») et entreprises qui leur sont
-- reliées sur le schéma des principaux groupes de la Nouvelle-Calédonie : scripts/import-groupes.mjs.
CREATE TABLE groupes (
  id       TEXT PRIMARY KEY,
  nom      TEXT NOT NULL,
  court    TEXT NOT NULL,   -- libellé du bouton
  couleur  TEXT NOT NULL,   -- points de la carte
  logo     TEXT,            -- logo du groupe dans le menu « Carte » (images/groupes/…), sinon la couleur
  position INTEGER NOT NULL
) STRICT;

CREATE TABLE groupe_entreprises (
  groupe_id TEXT NOT NULL REFERENCES groupes(id) ON DELETE CASCADE,
  position  INTEGER NOT NULL,
  nom       TEXT NOT NULL,
  via       TEXT,   -- société par laquelle le schéma relie l'entreprise au groupe
  note      TEXT,   -- précision sur ce lien (holding, lien partagé, pointillés…)
  -- Emplacements connus (JSON [{ nom, commune, coords: [lat, lon], adresse?, site?, photos? }]) :
  -- OpenStreetMap, centres miniers DIMENC
  lieux     TEXT,
  -- Logos d'enseigne (JSON [{ src, alt, logo, credit, url }]) : Wikimedia Commons
  images    TEXT,
  PRIMARY KEY (groupe_id, position)
) STRICT;

-- Population des communes et des provinces aux recensements ISEE de 1996, 2004, 2009, 2014, 2019 et 2025
-- (populations légales, population de référence en 2025) : fiches commune et province, scripts/import-populations.mjs
CREATE TABLE commune_populations (
  commune_id TEXT NOT NULL REFERENCES communes(id),
  annee      INTEGER NOT NULL,
  municipale INTEGER NOT NULL, -- personnes qui ont leur résidence habituelle dans la commune
  totale     INTEGER NOT NULL, -- avec doubles comptes : municipale + population comptée à part (rattachement à une tribu, internes…)
  PRIMARY KEY (commune_id, annee)
) STRICT;
CREATE TABLE province_populations (
  province_id TEXT NOT NULL REFERENCES provinces(id),
  annee       INTEGER NOT NULL,
  municipale  INTEGER NOT NULL,
  totale      INTEGER NOT NULL, -- Poya est partagée entre Nord et Sud : chiffres de l'ISEE, pas la somme des communes
  PRIMARY KEY (province_id, annee)
) STRICT;

-- Population aux recensements : coloniaux (1887-1951, Malignac 1957) puis INSEE-ISEE (depuis 1956) ; panneau « Population » de la carte
CREATE TABLE recensements (
  annee      INTEGER PRIMARY KEY,
  population INTEGER NOT NULL, -- population municipale (habitants recensés)
  source     TEXT NOT NULL,
  url        TEXT,
  kanak      INTEGER,          -- communauté kanak ; vide si la question n'a pas été posée (2004) ou pas encore publiée
  note       TEXT              -- précision affichée (ex. recensement colonial, chiffres arrondis)
) STRICT;

-- Coïncidences de l'histoire : bouton brillant affiché à l'année la plus récente des événements liés
CREATE TABLE coincidences (
  id       TEXT PRIMARY KEY,
  annee    INTEGER NOT NULL, -- année où le bouton apparaît : celle de l'événement le plus récent
  titre    TEXT NOT NULL,
  texte    TEXT NOT NULL,    -- « **Nom** » en gras, comme les descriptions d'événements
  position INTEGER NOT NULL  -- ordre dans l'année
) STRICT;
CREATE TABLE coincidence_evenements (
  coincidence_id TEXT NOT NULL REFERENCES coincidences(id) ON DELETE CASCADE,
  event_id       TEXT NOT NULL REFERENCES events(id),
  position       INTEGER NOT NULL,
  PRIMARY KEY (coincidence_id, position)
) STRICT;

-- Glossaire : termes difficiles définis au bas des fiches et sur la page glossaire/.
-- formes : tableau JSON d'expressions régulières cherchées dans le titre et le texte des fiches ;
-- casse = 1 : la casse compte (sigles, « Événements »).
CREATE TABLE IF NOT EXISTS glossaire (
  id TEXT PRIMARY KEY,
  terme TEXT NOT NULL,
  definition TEXT NOT NULL,
  formes TEXT NOT NULL,
  casse INTEGER NOT NULL DEFAULT 0
);

-- Chefs de tribu et grands chefs : désignations et cessations de fonction constatées par le Sénat coutumier
-- (délibérations publiées). tribu_id NULL : grand chef d'un district (affiché sur la commune).
-- Pas de date ni de lieu de naissance : seulement le nom, l'acte et sa source.
CREATE TABLE IF NOT EXISTS chefs_coutumiers (
  id INTEGER PRIMARY KEY,
  tribu_id TEXT REFERENCES tribus(id) ON DELETE CASCADE,
  commune_id TEXT NOT NULL REFERENCES communes(id) ON DELETE CASCADE,
  district TEXT,
  fonction TEXT NOT NULL CHECK (fonction IN ('chef', 'grand chef')),
  acte TEXT NOT NULL CHECK (acte IN ('designation', 'cessation')),
  nom TEXT NOT NULL,
  depuis TEXT NOT NULL,
  deliberation TEXT NOT NULL,
  source TEXT
);
