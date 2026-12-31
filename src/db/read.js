import { linkEventsToTribus } from '../utils/rattachement.js'

/*
 * Lecture de la base : lignes SQL → objets utilisés par le site.
 * Partagé par le site (sql.js), l'administration et les scripts (node:sqlite) :
 * « all(sql) » exécute une requête et renvoie un tableau d'objets.
 */

// Retire les champs vides (NULL, texte vide, liste vide).
const isEmpty = (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)
const compact = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => !isEmpty(v)))

// Lignes d'une table liée (sources, vidéos…), regroupées par propriétaire.
function groupBy(rows, key) {
  const map = new Map()
  for (const { [key]: owner, position, ...row } of rows) {
    if (!map.has(owner)) map.set(owner, [])
    map.get(owner).push(compact(row))
  }
  return (id) => map.get(id) || []
}
const coordsOf = (r) => (r.lat === null ? null : [r.lat, r.lon])
const imageOf = (r) =>
  r.image_id ? compact({ url: r.image_id, alt: r.image_alt, credit: r.image_credit, source: r.image_source }) : null
const WITH_IMAGE = 'images.credit AS image_credit, images.source AS image_source'

function readCategories(all) {
  const rows = all('SELECT * FROM categories ORDER BY position')
  return Object.fromEntries(rows.map((c) => [c.id, { label: c.label, color: c.color }]))
}

function readPeriods(all) {
  return all('SELECT * FROM periods ORDER BY position').map((p) => ({
    id: p.id,
    name: p.name,
    from: p.from_year,
    to: p.to_year,
    color: p.color,
  }))
}

// Images supplémentaires (une base publiée avant leur ajout n'a pas la table).
function readPhotos(all) {
  if (!all("SELECT 1 FROM sqlite_master WHERE name = 'event_images'").length) return () => []
  const rows = all(
    `SELECT event_id, position, image_id AS url, alt, images.credit, images.source FROM event_images
     JOIN images ON images.id = event_images.image_id ORDER BY event_id, position`,
  )
  return groupBy(rows, 'event_id')
}

// Étapes d'un chemin (une base publiée avant leur ajout n'a pas la table).
function readChemins(all) {
  if (!all("SELECT 1 FROM sqlite_master WHERE name = 'event_chemins'").length) return () => []
  const rows = all('SELECT * FROM event_chemins ORDER BY event_id, position').map((r) => ({
    event_id: r.event_id,
    nom: r.nom,
    coords: [r.lat, r.lon],
    ...(r.trace ? { trace: JSON.parse(r.trace) } : {}), // points intermédiaires jusqu'à l'étape suivante
  }))
  return groupBy(rows, 'event_id')
}

function readEvents(all) {
  const photos = readPhotos(all)
  const chemins = readChemins(all)
  const sources = groupBy(all('SELECT * FROM event_sources ORDER BY event_id, position'), 'event_id')
  const videos = groupBy(all('SELECT * FROM event_videos ORDER BY event_id, position'), 'event_id')
  const rows = all(
    `SELECT events.*, ${WITH_IMAGE} FROM events LEFT JOIN images ON images.id = events.image_id ORDER BY events.position`,
  )
  return rows.map((r) => ({
    ...compact({
      id: r.id,
      title: r.title,
      date: r.date,
      endDate: r.end_date,
      approx: r.approx ? true : null,
      dateLabel: r.date_label,
      place: r.place,
      category: r.category_id,
      description: r.description,
      logo: r.logo_id,
      image: imageOf(r),
      photos: photos(r.id),
      auSud: r.au_sud ? true : null,
      videos: videos(r.id),
      chemin: chemins(r.id),
    }),
    coords: coordsOf(r),
    sources: sources(r.id),
  }))
}

// Chefs de tribu et grands chefs (actes du Sénat coutumier ; table absente des anciennes bases).
function chefsOf(all) {
  if (!all("SELECT 1 FROM sqlite_master WHERE name = 'chefs_coutumiers'").length) return { tribu: () => [], commune: () => [] }
  const rows = all('SELECT * FROM chefs_coutumiers ORDER BY depuis').map((r) =>
    compact({ tribuId: r.tribu_id, communeId: r.commune_id, district: r.district, fonction: r.fonction, acte: r.acte, nom: r.nom, depuis: r.depuis, deliberation: r.deliberation, source: r.source }),
  )
  return {
    tribu: (id) => rows.filter((c) => c.tribuId === id),
    commune: (id) => rows.filter((c) => !c.tribuId && c.communeId === id),
  }
}

function readTribus(all) {
  const chefs = chefsOf(all)
  const sources = groupBy(all('SELECT * FROM tribu_sources ORDER BY tribu_id, position'), 'tribu_id')
  const evenements = groupBy(all('SELECT * FROM tribu_evenements ORDER BY tribu_id, position'), 'tribu_id')
  const rows = all(
    `SELECT tribus.*, communes.nom AS commune, aires.nom AS aire FROM tribus
     JOIN communes ON communes.id = tribus.commune_id
     JOIN aires ON aires.id = tribus.aire_id
     ORDER BY communes.nom, tribus.nom`,
  )
  return rows.map((r) =>
    compact({
      id: r.id,
      nom: r.nom,
      nomLocal: r.nom_local,
      commune: r.commune,
      ile: r.ile,
      coords: coordsOf(r),
      aire: r.aire,
      origines: r.origines,
      evenements: evenements(r.id),
      sources: sources(r.id),
      chefs: chefs.tribu(r.id),
      ajoutManuel: r.ajout_manuel ? true : null,
    }),
  )
}

// Partis politiques et leurs élus en fonction : Congrès (dernière mandature), dernier gouvernement, maires
// (tables absentes des anciennes bases).
function readPartis(all) {
  if (!all("SELECT 1 FROM sqlite_master WHERE name = 'partis'").length) return []
  const portrait = portraitsOf(all)
  const membres = groupBy(
    all(
      `SELECT pm.parti_id, pm.fonction, pm.nom, pm.note, cm.province, cm.groupe, gm.secteurs, c.id AS commune_id, c.nom AS commune
       FROM parti_membres pm
       LEFT JOIN congres_membres cm ON pm.fonction = 'congres' AND cm.nom = pm.nom AND cm.mandature = (SELECT max(numero) FROM congres_mandatures)
       LEFT JOIN gouvernement_membres gm ON pm.fonction = 'gouvernement' AND gm.nom = pm.nom AND gm.gouvernement = (SELECT max(numero) FROM gouvernements)
       LEFT JOIN maires m ON pm.fonction = 'maire' AND m.nom = pm.nom AND m.fin IS NULL
       LEFT JOIN communes c ON c.id = m.commune_id
       ORDER BY pm.parti_id, CASE pm.fonction WHEN 'gouvernement' THEN 1 WHEN 'congres' THEN 2 ELSE 3 END, cm.position, c.nom, pm.nom`,
    ),
    'parti_id',
  )
  // Logos (colonne absente des bases plus anciennes)
  const logos = new Map(
    all("SELECT 1 FROM pragma_table_info('partis') WHERE name = 'logo_id'").length
      ? all('SELECT partis.id, images.id AS url, images.credit, images.source FROM partis JOIN images ON images.id = partis.logo_id').map((r) => [r.id, compact({ url: r.url, credit: r.credit, source: r.source })])
      : [],
  )
  return all('SELECT * FROM partis ORDER BY position').map((p) =>
    compact({
      id: p.id,
      sigle: p.sigle,
      nom: p.nom,
      camp: p.camp,
      type: p.type,
      coalition: p.coalition,
      fondation: p.fondation,
      disparition: p.disparition,
      historique: p.historique ? true : undefined,
      positionnement: p.positionnement,
      idees: p.idees,
      resume: p.resume,
      ligne: p.ligne,
      source: p.source,
      url: p.url,
      logo: logos.get(p.id),
      membres: membres(p.id).map((m) =>
        compact({ fonction: m.fonction, nom: m.nom, note: m.note, province: m.province, groupe: m.groupe, secteurs: m.secteurs, communeId: m.commune_id, commune: m.commune, portrait: portrait.get(m.nom) }),
      ),
    }),
  )
}

// Population aux recensements ISEE de 1996 à 2025, par commune ou par province (tables absentes des anciennes bases).
function populationsOf(all, table, key) {
  if (!all(`SELECT 1 FROM sqlite_master WHERE name = '${table}'`).length) return () => []
  return groupBy(all(`SELECT ${key}, annee, municipale, totale FROM ${table} ORDER BY ${key}, annee`), key)
}

function readCommunes(all) {
  const chefs = chefsOf(all)
  const portrait = portraitsOf(all)
  const sources = groupBy(all('SELECT * FROM commune_sources ORDER BY commune_id, position'), 'commune_id')
  const populations = populationsOf(all, 'commune_populations', 'commune_id')
  // Maires successifs (table absente des anciennes bases)
  const maires = all("SELECT 1 FROM sqlite_master WHERE name = 'maires'").length
    ? groupBy(all('SELECT commune_id, nom, debut, fin, parti, note, wikipedia FROM maires ORDER BY commune_id, position'), 'commune_id')
    : () => []
  const rows = all(
    `SELECT communes.*, provinces.cle AS province, aires.nom AS aire, ${WITH_IMAGE} FROM communes
     JOIN provinces ON provinces.id = communes.province_id
     JOIN aires ON aires.id = communes.aire_id
     LEFT JOIN images ON images.id = communes.image_id
     ORDER BY communes.id`,
  )
  return rows.map((r) =>
    compact({
      id: r.id,
      nom: r.nom,
      province: r.province,
      aire: r.aire,
      coords: coordsOf(r),
      resume: r.resume,
      histoire: r.histoire,
      histoireManuelle: r.histoire_manuelle,
      nomKanak: r.nom_kanak,
      nomKanakSource: r.nom_kanak_source,
      wikipedia: r.wikipedia,
      image: imageOf(r),
      sources: sources(r.id),
      populations: populations(r.id),
      grandsChefs: chefs.commune(r.id),
      maires: maires(r.id).map((m) => compact({ nom: m.nom, debut: m.debut, fin: m.fin, parti: m.parti, note: m.note, wikipedia: m.wikipedia, portrait: portrait.get(m.nom) })),
      contour: r.contour ? JSON.parse(r.contour) : null, // limites de la commune (GeoJSON)
      superficie: superficieOf(r),
    }),
  )
}

// Superficie en km² (colonnes absentes des anciennes bases) : { km2, note, source }
const superficieOf = (r) => (r.superficie ? compact({ km2: r.superficie, note: r.superficie_note, source: r.superficie_source }) : undefined)

// Zones de la carte (GeoJSON)
const collection = (rows, propsOf) => ({
  type: 'FeatureCollection',
  features: rows.map((r) => ({ type: 'Feature', properties: compact(propsOf(r)), geometry: JSON.parse(r.geometry) })),
})
// Sénateurs coutumiers d'une aire : mandatures { debut, fin, sieges: [[{ nom, depuis }…], […]] } (table absente des anciennes bases)
function senateursOf(all) {
  if (!all("SELECT 1 FROM sqlite_master WHERE name = 'senateurs_coutumiers'").length) return () => []
  const byAire = groupBy(all('SELECT * FROM senateurs_coutumiers ORDER BY aire_id, mandature, siege, rang'), 'aire_id')
  const portrait = portraitsOf(all)
  return (id) => {
    const mandatures = new Map()
    for (const s of byAire(id)) {
      if (!mandatures.has(s.mandature)) mandatures.set(s.mandature, { debut: s.debut, fin: s.fin, sieges: [[], []] })
      mandatures.get(s.mandature).sieges[s.siege - 1].push(compact({ nom: s.nom, depuis: s.depuis, portrait: portrait.get(s.nom) }))
    }
    return [...mandatures.values()]
  }
}
const readAires = (all, senateurs = senateursOf(all)) =>
  collection(all('SELECT * FROM aires ORDER BY position'), (r) => ({
    id: r.id,
    nom: r.nom,
    couleur: r.couleur,
    description: r.description,
    superficie: superficieOf(r),
    senateurs: senateurs(r.id),
  }))
const readProvinces = (all, populations = populationsOf(all, 'province_populations', 'province_id')) =>
  collection(all('SELECT * FROM provinces ORDER BY position'), (r) => ({
    id: r.id,
    nom: r.nom,
    cle: r.cle,
    couleur: r.couleur,
    chefLieu: r.chef_lieu,
    description: r.description,
    superficie: superficieOf(r),
    populations: populations(r.id),
  }))

// Personnages affichés à côté de la carte selon l'année (table absente des anciennes bases).
function readPersonnages(all) {
  if (!all("SELECT 1 FROM sqlite_master WHERE name = 'personnages'").length) return []
  return all(
    `SELECT personnages.*, images.credit FROM personnages JOIN images ON images.id = personnages.image_id ORDER BY debut, mois, id`,
  ).map((r) => compact({ id: r.id, nom: r.nom, legende: r.legende, resume: r.resume, debut: r.debut, fin: r.fin, mois: r.mois, echelle: r.echelle, image: r.image_id, credit: r.credit, eventId: r.event_id, wikipedia: r.wikipedia }))
}

// Portrait d'une personne (titulaire, maire, sénateur coutumier), par son nom : celui de sa fiche de personnage,
// sinon l'image libre de sa page Wikipédia (table portraits).
let portraitsCache = null
function portraitsOf(all) {
  if (portraitsCache?.all === all) return portraitsCache.map
  const portrait = new Map()
  const fromPortraits = all("SELECT 1 FROM sqlite_master WHERE name = 'portraits'").length
    ? all('SELECT portraits.nom, images.id AS url, images.credit, images.source FROM portraits JOIN images ON images.id = portraits.image_id')
    : []
  for (const r of fromPortraits) portrait.set(r.nom, compact({ url: r.url, credit: r.credit, source: r.source }))
  const perso = all(
    `SELECT personnages.nom, noms_liens.nom AS alias, images.id AS url, images.credit, images.source FROM personnages
     JOIN images ON images.id = personnages.image_id LEFT JOIN noms_liens ON noms_liens.personnage_id = personnages.id`,
  )
  for (const r of perso) for (const n of [r.nom, r.alias]) if (n) portrait.set(n, compact({ url: r.url, credit: r.credit, source: r.source, personnage: true }))
  portraitsCache = { all, map: portrait }
  return portrait
}

// Fonctions politiques : années d'existence du poste et titulaires (tables absentes des anciennes bases).
function readFonctions(all) {
  if (!all("SELECT 1 FROM sqlite_master WHERE name = 'fonctions'").length) return []
  const periodes = all('SELECT * FROM fonction_periodes ORDER BY debut')
  const mandats = all('SELECT * FROM mandats ORDER BY position')
  const portrait = portraitsOf(all)
  return all('SELECT * FROM fonctions ORDER BY position').map((f) =>
    compact({
      id: f.id,
      nom: f.nom,
      description: f.description,
      periodes: periodes.filter((p) => p.fonction_id === f.id).map((p) => ({ debut: p.debut, fin: p.fin ?? null })),
      mandats: mandats
        .filter((m) => m.fonction_id === f.id)
        .map((m) => compact({ nom: m.nom, precision: m.precision, debut: m.debut, fin: m.fin, page: m.page, source: m.source, url: m.url, wikipedia: m.wikipedia, portrait: portrait.get(m.nom) })),
    }),
  )
}

// Gouvernements de la Nouvelle-Calédonie depuis 1999 et leurs membres (tables absentes des anciennes bases).
function readGouvernements(all) {
  if (!all("SELECT 1 FROM sqlite_master WHERE name = 'gouvernements'").length) return []
  const membres = groupBy(all('SELECT * FROM gouvernement_membres ORDER BY gouvernement, position'), 'gouvernement')
  const portrait = portraitsOf(all)
  return all('SELECT * FROM gouvernements ORDER BY numero').map((g) =>
    compact({
      numero: g.numero,
      nom: g.nom,
      debut: g.debut,
      fin: g.fin,
      president: g.president,
      vicePresident: g.vice_president,
      source: g.source,
      url: g.url,
      membres: membres(g.numero).map((m) => compact({ nom: m.nom, groupe: m.groupe, parti: m.parti, secteurs: m.secteurs, note: m.note, portrait: portrait.get(m.nom) })),
    }),
  )
}

// Membres du congrès par mandature (tables absentes des anciennes bases).
function readCongres(all) {
  if (!all("SELECT 1 FROM sqlite_master WHERE name = 'congres_mandatures'").length) return []
  const membres = groupBy(all('SELECT * FROM congres_membres ORDER BY mandature, position'), 'mandature')
  const portrait = portraitsOf(all)
  return all('SELECT * FROM congres_mandatures ORDER BY numero').map((c) =>
    compact({
      numero: c.numero,
      debut: c.debut,
      fin: c.fin,
      source: c.source,
      url: c.url,
      note: c.note,
      membres: membres(c.numero).map((m) => compact({ nom: m.nom, province: m.province, groupe: m.groupe, portrait: portrait.get(m.nom) })),
    }),
  )
}

// Population aux recensements (table absente des anciennes bases).
function readRecensements(all) {
  if (!all("SELECT 1 FROM sqlite_master WHERE name = 'recensements'").length) return []
  return all('SELECT * FROM recensements ORDER BY annee').map((r) => compact({ annee: r.annee, population: r.population, kanak: r.kanak, note: r.note, source: r.source, url: r.url }))
}

// Villes, villages et hameaux (table absente des anciennes bases).
function readVillages(all) {
  if (!all("SELECT 1 FROM sqlite_master WHERE name = 'villages'").length) return []
  return all(
    `SELECT villages.*, communes.nom AS commune FROM villages JOIN communes ON communes.id = villages.commune_id
     ORDER BY villages.type, villages.lat DESC`,
  ).map((r) => compact({ id: r.id, nom: r.nom, nomLocal: r.nom_local, type: r.type, chefLieu: r.chef_lieu ? true : null, commune: r.commune, coords: coordsOf(r) }))
}

// Centres miniers et usines (table absente des anciennes bases).
function readMines(all) {
  if (!all("SELECT 1 FROM sqlite_master WHERE name = 'mines'").length) return []
  return all('SELECT * FROM mines ORDER BY type, lat DESC').map((r) =>
    compact({
      id: r.id,
      type: r.type,
      nom: r.nom,
      massif: r.massif,
      commune: r.commune,
      titulaire: r.titulaire,
      sigle: r.sigle,
      sousTraitant: r.sous_traitant,
      statut: r.statut,
      procede: r.procede,
      depuis: r.depuis,
      coords: [r.lat, r.lon],
    }),
  )
}
// Groupes économiques et leurs entreprises (tables absentes des anciennes bases).
function readGroupes(all) {
  if (!all("SELECT 1 FROM sqlite_master WHERE name = 'groupes'").length) return []
  const entreprises = groupBy(
    all('SELECT * FROM groupe_entreprises ORDER BY groupe_id, position').map((r) =>
      compact({ groupe_id: r.groupe_id, nom: r.nom, via: r.via, note: r.note, lieux: r.lieux ? JSON.parse(r.lieux) : undefined, images: r.images ? JSON.parse(r.images) : undefined }),
    ),
    'groupe_id',
  )
  return all('SELECT * FROM groupes ORDER BY position').map((g) => ({ id: g.id, nom: g.nom, court: g.court, couleur: g.couleur, logo: g.logo || undefined, entreprises: entreprises(g.id) }))
}

// Événements rattachés à chaque tribu (src/utils/rattachement.js) : calculés à la lecture, jamais
// enregistrés, ils complètent l'histoire de la tribu sans qu'on ait à la recopier.
function withLinkedEvents(tribus, events, communes) {
  const links = linkEventsToTribus(events, tribus, communes)
  return tribus.map((t) => (links.get(t.id)?.length ? { ...t, evenementsLies: links.get(t.id) } : t))
}

// Coïncidences de l'histoire (tables absentes des anciennes bases) : { id, annee, titre, texte, evenements: [id…] }
function readCoincidences(all) {
  if (!all("SELECT 1 FROM sqlite_master WHERE name = 'coincidences'").length) return []
  const links = groupBy(all('SELECT coincidence_id, position, event_id FROM coincidence_evenements ORDER BY position'), 'coincidence_id')
  return all('SELECT * FROM coincidences ORDER BY annee, position').map((c) => ({
    id: c.id,
    annee: c.annee,
    titre: c.titre,
    texte: c.texte,
    evenements: links(c.id).map((l) => l.event_id),
  }))
}

// Noms cités dans les textes → personnage du site ou page Wikipédia (table absente des anciennes bases).
function readNomsLiens(all) {
  if (!all("SELECT 1 FROM sqlite_master WHERE name = 'noms_liens'").length) return []
  return all('SELECT nom, personnage_id, wikipedia FROM noms_liens ORDER BY nom').map((r) => compact({ nom: r.nom, personnage: r.personnage_id, wikipedia: r.wikipedia }))
}

// Glossaire des termes difficiles (définitions affichées au bas des fiches et sur la page du glossaire).
function readGlossaire(all) {
  if (!all("SELECT 1 FROM sqlite_master WHERE name = 'glossaire'").length) return []
  return all('SELECT * FROM glossaire').map((r) => ({ id: r.id, terme: r.terme, definition: r.definition, formes: JSON.parse(r.formes), casse: !!r.casse }))
}

export function readAll(all) {
  const events = readEvents(all)
  const communes = readCommunes(all)
  return {
    categories: readCategories(all),
    periods: readPeriods(all),
    events,
    tribus: withLinkedEvents(readTribus(all), events, communes),
    communes,
    aires: readAires(all),
    provinces: readProvinces(all),
    personnages: readPersonnages(all),
    fonctions: readFonctions(all),
    gouvernements: readGouvernements(all),
    congres: readCongres(all),
    partis: readPartis(all),
    recensements: readRecensements(all),
    villages: readVillages(all),
    mines: readMines(all),
    groupes: readGroupes(all),
    coincidences: readCoincidences(all),
    nomsLiens: readNomsLiens(all),
    glossaire: readGlossaire(all),
  }
}
