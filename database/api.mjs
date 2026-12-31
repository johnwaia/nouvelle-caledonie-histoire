/*
 * API statique : fichiers JSON publiés avec le site (api/v1/…), produits à la construction à partir de la base,
 * comme les pages de référencement. Sans clé ni inscription : de simples fichiers, lisibles depuis n'importe
 * quel site ou programme (GitHub Pages autorise les requêtes d'autres origines). Documentation : page api/.
 * Les noms de champs sont en français et ne changent pas dans une même version (v1) : un changement
 * incompatible passera par api/v2/.
 */
import { communePath, eventPath, personnagePath, tribuHasPage, tribuPath } from '../src/utils/pages.js'
import { glossaireAncre } from '../src/utils/glossaire.js'

export const API_VERSION = 'v1'
export const API_ROOT = `api/${API_VERSION}/`

// Ressources publiées : fichier, description (page de documentation), nombre d'éléments.
export const API_RESOURCES = [
  ['evenements.json', 'Événements de la frise : dates, lieu et coordonnées, thème, période, texte, images, sources, commune, tribus et personnages liés, termes du glossaire.', (c) => c.events.length],
  ['personnages.json', 'Personnages marquants : années, résumé, biographie, portrait, événement lié.', (c) => c.personnages.length],
  ['communes.json', 'Communes : province, aire coutumière, coordonnées, nom kanak, populations aux recensements, superficie, maires, grands chefs (actes du Sénat coutumier).', (c) => c.communes.length],
  ['communes-contours.geojson', 'Contours simplifiés des communes (GeoJSON).', (c) => c.communes.filter((x) => x.contour).length],
  ['tribus.json', 'Tribus : nom et nom en langue, commune, aire coutumière, coordonnées, événements liés, chefs de tribu (actes du Sénat coutumier).', (c) => c.tribus.length],
  ['aires-coutumieres.json', 'Aires coutumières : présentation, superficie et sénateurs coutumiers de chaque mandature.', (c) => c.aires.length],
  ['provinces.json', 'Provinces : chef-lieu, présentation, populations aux recensements, superficie.', (c) => c.provinces.length],
  ['fonctions.json', 'Fonctions politiques (haut-commissaire, député, président du gouvernement…) et leurs titulaires successifs.', (c) => c.fonctions.length],
  ['gouvernements.json', 'Les gouvernements de la Nouvelle-Calédonie depuis 1999 : dates, président, vice-président, membres et secteurs de compétence (Wikipédia).', (c) => c.gouvernements.length],
  ['congres.json', 'Membres du congrès de la Nouvelle-Calédonie par mandature, depuis 2019 : province et groupe politique (congres.nc).', (c) => c.congres.length],
  ['partis.json', "Partis politiques : camp, coalition, fondation, positionnement, idées, ligne directrice (résumés de Wikipédia) et élus en fonction (Congrès, gouvernement, maires).", (c) => c.partis.length],
  ['glossaire.json', 'Définitions des termes difficiles employés dans les fiches.', (c) => c.glossaire.length],
  ['periodes.json', 'Grandes périodes de la chronologie.', (c) => c.periods.length],
  ['categories.json', 'Thèmes des événements.', (c) => Object.keys(c.categories).length],
  ['recensements.json', "Population de l'archipel aux recensements, dont la population kanak.", (c) => c.recensements.length],
]

// Retire les champs vides, pour des fichiers plus légers.
// Superficie : { km2, precision, source } (ISEE)
const superficie = (x) => (x?.km2 ? compact({ km2: x.km2, precision: x.note, source: x.source }) : undefined)
const vide = (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)
const compact = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => !vide(v)))
const coords = (c) => (Array.isArray(c) && c.length === 2 ? { lat: c[0], lon: c[1] } : null)

export function apiFiles(ctx, { periodPath, airePath, provincePath }) {
  const { siteUrl } = ctx
  const url = (u) => (!u ? null : /^https?:/.test(u) ? u : siteUrl + encodeURI(u))
  const image = (img, alt) => img?.url && compact({ url: url(img.url), alt: img.alt || alt, credit: img.credit, source: img.source })
  const page = (path) => (path ? siteUrl + path : null)
  const portrait = (p) => p && compact({ url: url(p.url), credit: p.credit, source: p.source })
  const avecPortrait = (x) => compact({ ...x, portrait: portrait(x.portrait) })

  const evenements = ctx.events.map((e) =>
    compact({
      id: e.id,
      titre: e.title,
      date: e.date,
      date_fin: e.endDate,
      date_approximative: e.approx || null,
      date_texte: e.dateText,
      lieu: e.place,
      coordonnees: coords(e.coords),
      categorie: e.category,
      periode: ctx.periodOf(e)?.id,
      texte: e.description,
      images: [e.image, ...(e.photos || [])].map((i) => image(i, e.title)).filter(Boolean),
      videos: (e.videos || []).filter((v) => v?.url).map((v) => compact({ titre: v.label, url: v.url })),
      sources: (e.sources || []).map((s) => compact({ titre: s.label, url: s.url })),
      commune: ctx.communeOf(e)?.id,
      tribus: ctx.tribusOfEvent(e).map((t) => t.id),
      personnages: ctx.personnages.filter((p) => p.eventId === e.id).map((p) => p.id),
      termes: ctx.termesOf(e).map((t) => t.id),
      page: page(eventPath(e.id)),
      carte: `${siteUrl}#evenement=${encodeURIComponent(e.id)}`,
    }),
  )
  const personnages = ctx.personnages.map((p) =>
    compact({
      id: p.id,
      nom: p.nom,
      debut: p.debut,
      fin: p.fin,
      resume: p.resume,
      biographie: p.legende,
      portrait: p.image ? compact({ url: url(p.image), credit: p.credit }) : null,
      wikipedia: p.wikipedia,
      evenement: p.eventId,
      page: page(personnagePath(p.id)),
    }),
  )
  const communes = ctx.communes.map((c) =>
    compact({
      id: c.id,
      nom: c.nom,
      nom_kanak: c.nomKanak,
      province: c.province,
      aire_coutumiere: c.aire,
      coordonnees: coords(c.coords),
      populations: (c.populations || []).map((p) => compact({ annee: p.annee, habitants: p.municipale })),
      superficie: superficie(c.superficie),
      maires: (c.maires || []).map(avecPortrait),
      grands_chefs: (c.grandsChefs || []).map((x) => compact({ nom: x.nom, fonction: x.fonction, district: x.district, acte: x.acte, depuis: x.depuis, deliberation: x.deliberation, source: x.source })),
      wikipedia: c.wikipedia,
      page: page(communePath(c.id)),
    }),
  )
  const contours = {
    type: 'FeatureCollection',
    source: 'Gouvernement de la Nouvelle-Calédonie, Géorep (limites communales simplifiées), Licence Ouverte',
    features: ctx.communes.filter((c) => c.contour).map((c) => ({ type: 'Feature', properties: { id: c.id, nom: c.nom }, geometry: c.contour })),
  }
  const tribus = ctx.tribus.map((t) =>
    compact({
      id: t.id,
      nom: t.nom,
      nom_local: t.nomLocal,
      commune: t.communeId,
      aire_coutumiere: t.aire,
      ile: t.ile,
      coordonnees: coords(t.coords),
      evenements: t.evenementsLies,
      chefs: (t.chefs || []).map((x) => compact({ nom: x.nom, fonction: x.fonction, district: x.district, acte: x.acte, depuis: x.depuis, deliberation: x.deliberation, source: x.source })),
      page: tribuHasPage(t) || t.communeId ? page(tribuPath(t, t.communeId)) : null,
    }),
  )
  const aires = ctx.aires.map((a) => compact({ id: a.id, nom: a.nom, presentation: a.description, superficie: superficie(a.superficie), senateurs_coutumiers: (a.senateurs || []).map((m) => ({ ...m, sieges: m.sieges.map((siege) => siege.map(avecPortrait)) })), page: page(airePath(a)) }))
  const provinces = ctx.provinces.map((p) =>
    compact({
      id: p.id,
      nom: p.nom,
      chef_lieu: p.chefLieu,
      presentation: p.description,
      populations: (p.populations || []).map((x) => compact({ annee: x.annee, habitants: x.municipale })),
      superficie: superficie(p.superficie),
      page: page(provincePath(p)),
    }),
  )
  const fonctions = ctx.fonctions.map((f) =>
    compact({
      id: f.id,
      nom: f.nom,
      description: f.description,
      periodes: f.periodes,
      titulaires: (f.mandats || []).map((m) =>
        compact({ nom: m.nom, precision: m.precision, parti: m.parti, debut: m.debut, fin: m.fin, wikipedia: m.wikipedia, portrait: portrait(m.portrait) }),
      ),
    }),
  )
  const gouvernements = ctx.gouvernements.map((g) =>
    compact({
      numero: g.numero,
      nom: g.nom,
      debut: g.debut,
      fin: g.fin,
      president: g.president,
      vice_president: g.vicePresident,
      membres: g.membres.map((m) => compact({ nom: m.nom, groupe: m.groupe, parti: m.parti, secteurs: m.secteurs, note: m.note, portrait: portrait(m.portrait) })),
      source: g.source,
      url: g.url,
      page: `${siteUrl}gouvernements/#gouvernement-${g.numero}`,
    }),
  )
  const congres = ctx.congres.map((c) =>
    compact({
      mandature: c.numero,
      debut: c.debut,
      fin: c.fin,
      membres: c.membres.map((m) => compact({ nom: m.nom, province: m.province, groupe: m.groupe })),
      note: c.note,
      source: c.source,
      url: c.url,
    }),
  )
  const partis = ctx.partis.map((p) =>
    compact({
      id: p.id,
      sigle: p.sigle,
      nom: p.nom,
      camp: p.camp,
      type: p.type,
      coalition: p.coalition,
      fondation: p.fondation,
      disparition: p.disparition,
      historique: p.historique,
      positionnement: p.positionnement,
      idees: p.idees ? p.idees.split(';').map((s) => s.trim()).filter(Boolean) : undefined,
      resume: p.resume,
      ligne: p.ligne,
      logo: p.logo ? portrait(p.logo) : undefined,
      elus: (p.membres || []).map((m) => compact({ nom: m.nom, fonction: m.fonction, province: m.province, groupe: m.groupe, commune: m.commune, secteurs: m.secteurs, note: m.note, portrait: portrait(m.portrait) })),
      source: p.source,
      url: p.url,
      page: `${siteUrl}partis/#parti-${p.id}`,
    }),
  )
  const glossaire = ctx.glossaire.map((t) => ({ id: t.id, terme: t.terme, definition: t.definition, page: `${siteUrl}glossaire/#${glossaireAncre(t)}` }))
  const periodes = ctx.periods.map((p) => compact({ id: p.id, nom: p.name, debut: p.from, fin: p.to, page: periodPath(p) ? page(periodPath(p)) : null }))
  const categories = Object.entries(ctx.categories).map(([id, c]) => ({ id, nom: c.label }))
  const recensements = ctx.recensements.map((r) => compact({ annee: r.annee, population: r.population, population_kanak: r.kanak, note: r.note, source: r.source, url: r.url }))

  const data = {
    'evenements.json': evenements,
    'personnages.json': personnages,
    'communes.json': communes,
    'communes-contours.geojson': contours,
    'tribus.json': tribus,
    'aires-coutumieres.json': aires,
    'provinces.json': provinces,
    'fonctions.json': fonctions,
    'gouvernements.json': gouvernements,
    'congres.json': congres,
    'partis.json': partis,
    'glossaire.json': glossaire,
    'periodes.json': periodes,
    'categories.json': categories,
    'recensements.json': recensements,
  }
  const index = {
    nom: 'API CI ROIKO',
    version: API_VERSION,
    description: "Données de la carte interactive de l'histoire de la Nouvelle-Calédonie – Kanaky, en fichiers JSON statiques, sans clé.",
    documentation: `${siteUrl}api/`,
    ressources: API_RESOURCES.map(([file, description, count]) => ({ nom: file.replace(/\.(geo)?json$/, ''), url: siteUrl + API_ROOT + file, description, nombre: count(ctx) })),
  }
  return [
    { fileName: API_ROOT + 'index.json', source: JSON.stringify(index, null, 2) },
    ...Object.entries(data).map(([file, value]) => ({ fileName: API_ROOT + file, source: JSON.stringify(value) })),
  ]
}
