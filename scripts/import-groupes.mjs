// Groupes économiques de database/kanaky.sqlite (tables « groupes » et « groupe_entreprises ») :
// les entreprises reliées à chaque groupe sur le schéma des principaux groupes économiques de la
// Nouvelle-Calédonie (transcrit ci-dessous), et leurs emplacements connus :
//   - magasins, ateliers, bureaux : objets OpenStreetMap choisis un à un (© contributeurs OpenStreetMap, ODbL) ;
//   - centres miniers de la SMT : couche « Exploitation minière » de la DIMENC (table « mines », voir import-mines.mjs).
// La commune de chaque lieu vient des limites communales officielles (Géorep, DITTT, Licence Ouverte).
// Adresse et site internet de chaque lieu : étiquettes OpenStreetMap de l'objet.
// Images : logos d'enseigne et photos de Wikimedia Commons vérifiés un à un (licence et auteur ci-dessous).
// Une entreprise sans emplacement connu reste listée dans la fiche des autres entreprises du groupe.
//
//   node scripts/import-mines.mjs && node scripts/import-groupes.mjs

import { openDb, transaction } from '../database/db.mjs'

// Entreprise : [nom, { via, note, osm: ['n123', 'w456'…], mines: 'SIGLE' }]
// via : société par laquelle le schéma relie l'entreprise au groupe ; note : précision sur ce lien.
const POINTILLES = 'lien en pointillés sur le schéma'
const GROUPES = [
  {
    id: 'gbh',
    nom: 'Groupe Bernard Hayot (GBH)',
    court: 'GBH (Groupe Bernard Hayot)',
    logo: 'images/groupes/gbh.webp',
    couleur: '#a4136f',
    entreprises: [
      ['Sodima Géant', { osm: ['w38224515', 'n5603560922'] }],
      ['Casino', { osm: ['n493909455', 'n519610412', 'n9423812258'] }],
      ['Leader Price', { osm: ['n565328554', 'n824188555', 'n4483160889', 'n11006269503', 'w310554372', 'w720086036', 'w1090874865'] }],
      ['Vival', { osm: ['n4155046030'] }],
      ['Johnston Distribution Casino', { note: 'avec le groupe Johnston', osm: ['w43450021'] }],
      ['Rallye'],
      ['EGE'],
      ['SDM'],
      ['Scie Distribution', { osm: ['n5457736021'] }],
      ['CCT SARL'],
      ['Les Gaïacs'],
      ['Polyanna'],
      ['Bamyr Yves Rocher', { osm: ['n9423804839'] }],
      ['Maison Guy Courtot'],
      ['Royal Motors', { note: 'avec le groupe Dang', osm: ['w104743070'] }],
      ['Auto Point', { osm: ['n5096475597'] }],
      ['Calebam', { osm: ['n4255552339'] }],
      ['Speedy', { via: 'Calebam', osm: ['w614632923', 'w104743055'] }],
      ['Calepneu', { via: 'Calebam' }],
      ['Technipro', { via: 'Calebam' }],
      ['Calenis'],
      ['Konex'],
      ['Autopoint Koné', { via: 'Konex', osm: ['w425224327'] }],
      ['Maxi Pneu', { osm: ['n666721976'] }],
    ],
  },
  {
    id: 'pentecost',
    nom: 'Groupe Pentecost',
    court: 'Pentecost',
    logo: 'images/groupes/cph.webp',
    couleur: '#c0392b',
    entreprises: [
      ['Procash'],
      ['Brico Déco'],
      ['Magenta Bazar', { osm: ['n2857440634'] }],
      ['Discount Center'],
      ['Sedis Conforama'],
      ['Discount'],
      ['Bourail Bazar'],
      ['SDA SIB Magasin'],
      ['SDG Carrefour'],
      ['SDD'],
      ['Carrefour Market', { osm: ['n1445861189', 'w57884230', 'w105828151', 'w140355628', 'w157633305'] }],
      ['Carrefour Express', { osm: ['n860804702', 'n873236702', 'w885331661'] }],
      ['Champion', { osm: ['w106847403'] }],
      ['Arizona', { osm: ['w192297458', 'w634590312'] }],
      ['Pacdis'],
      ['Nouméa Surgelés'],
      ['Entrepôts Ducos'],
      ['Alma Services'],
      ['Amac Voyages'],
      ['Sodacal'],
      ['Aquamer'],
      ['Écloserie de Mara'],
      ['Koné Services'],
      ['CP Holding', { note: 'avec CFAO NC, Holpac (Holding du Pacifique) et Nord Holding' }],
      ['Almameto', { via: 'CP Holding', osm: ['w105136055'] }],
      ['Almarine', { via: 'CP Holding' }],
      ['Intermotors', { via: 'CP Holding' }],
      ['Prestige Motors', { via: 'CP Holding', osm: ['n854319588'] }],
      ['Ménard', { via: 'CP Holding', osm: ['w105106392'] }],
      ['NC Motors', { via: 'CP Holding', osm: ['n4516764992'] }],
    ],
  },
  {
    id: 'lafleur',
    nom: 'Groupe Lafleur',
    court: 'Lafleur',
    couleur: '#6a4c93',
    entreprises: [
      ['Janus', { note: 'holding' }],
      ['COTS'],
      ['Cipac Santé'],
      ['Cellocal'],
      ['Cologie'],
      ['Propreté Médicale'],
      ['Intermed', { osm: ['w83091694'] }],
      ['Techmed'],
      ['POS Import'],
      ['Espace Import'],
      ['Espace Bureautique'],
      ['Espace Surveillance', { osm: ['n1298768179'] }],
      ['Sofical'],
      ['Soreda'],
      ['Sighma Services'],
      ['Sorena McDonald’s', { osm: ['n2690973428', 'w416607198', 'w547555488', 'w720043899'] }],
      ['Sotrapa'],
      ['SCPI'],
      ['Sofapast'],
    ],
  },
  {
    id: 'ballande',
    nom: 'Groupe Ballande',
    court: 'Ballande',
    logo: 'images/groupes/groupe_ballande_logo.webp',
    couleur: '#1d4e89',
    entreprises: [
      ['Maison Ballande', { via: 'Ballande', osm: ['n1315810967'] }],
      ['Decathlon', { via: 'Ballande', osm: ['n12713513902'] }],
      ['Sport NC', { via: 'Ballande' }],
      ['Foir’Fouille', { via: 'Ballande' }],
      ['Styleco', { via: 'Ballande' }],
      ['Celio', { via: 'Ballande', osm: ['n1249671809'] }],
      ['Thiriet', { via: 'Ballande', osm: ['n775508656', 'n5029395322', 'n13910805840'] }],
      ['SMT (Société des Mines de la Tontouta)', { mines: 'SMT' }],
      ['STTR'],
      ['Agrical'],
      ['Figesbal'],
      ['Serdis'],
      ['All Road'],
      ['Agence Maritime Ballande'],
    ],
  },
  {
    id: 'jeandot',
    nom: 'Groupe Jeandot',
    court: 'Jeandot',
    logo: 'images/groupes/jeandot.webp',
    couleur: '#d35400',
    entreprises: [
      ['Holding Groupe Jeandot', { note: 'holding' }],
      ['Johnston et Cie', { note: 'avec le groupe Johnston', osm: ['w113768589'] }],
      ['Nouméa Renting', { osm: ['n4281291534'] }],
      ['Nouméa Poids Lourds', { osm: ['n4259662661'] }],
      ['Supercal', { osm: ['w426696083'] }],
      ['Satcar', { osm: ['r6271892'] }],
      ['Nouméa Crédit', { osm: ['n4281291533'] }],
      ['Locavia'],
      ['NRJ 2000'],
      ['IRN (Imprimeries Réunies de Nouméa)', { osm: ['w164284786'] }],
      ['Pacific Rotative'],
      ['Nouméa Rotative'],
      ['Melchior', { note: 'avec le groupe Lavoix' }],
      ['Les Nouvelles Calédoniennes', { via: 'Melchior', note: POINTILLES }],
    ],
  },
  {
    id: 'johnston',
    nom: 'Groupe Johnston',
    court: 'Johnston',
    couleur: '#1b7f6e',
    entreprises: [
      ['N’Johnston', { note: 'holding' }],
      ['Johnston Plaisance'],
      ['Johnston et Cie', { note: 'avec le groupe Jeandot', osm: ['w113768589'] }],
      ['Johnston Distribution Casino', { note: 'avec le groupe Bernard Hayot', osm: ['w43450021'] }],
    ],
  },
  {
    id: 'leroux',
    nom: 'Groupe Leroux',
    court: 'Leroux',
    couleur: '#7a5230',
    entreprises: [
      ['NC Holding', { note: 'holding' }],
      ['Groupe Saint-Vincent', { note: POINTILLES }],
      ['Le Moulin de Saint-Vincent', { note: POINTILLES }],
      ['Le Riz de Saint-Vincent', { note: POINTILLES }],
      ['Minoterie de Saint-Vincent', { note: POINTILLES, osm: ['n860684030'] }],
      ['Le Café Mélanésien', { note: POINTILLES, osm: ['n501506783'] }],
      ['Nouméa Gros', { osm: ['n668296865'] }],
      ['OCDP', { osm: ['n1710740627'] }],
      ['Unipharma'],
      ['Handipharma'],
      ['Reviso'],
      ['SDV Nouméa'],
      ['Sofrana'],
    ],
  },
  {
    id: 'dang',
    nom: 'Groupe Dang',
    court: 'Dang',
    logo: 'images/groupes/dang.webp',
    couleur: '#9a7b00',
    entreprises: [
      ['Holdenna', { note: 'holding' }],
      ['Ouaco SARL'],
      ['Delco Distribution'],
      ['SLAP'],
      ['Nord Motors', { osm: ['w396893552'] }],
      ['Motor Import'],
      ['Royal Motors', { note: 'avec le groupe Bernard Hayot', osm: ['w104743070'] }],
      ['SMSP'],
    ],
  },
  {
    id: 'lavoix',
    nom: 'Groupe Lavoix',
    court: 'Lavoix',
    couleur: '#2e6f95',
    entreprises: [
      ['Royal Pacifique'],
      ['Le Tablier Blanc', { osm: ['n4716947017'] }],
      ['Sodexma'],
      ['Siem'],
      ['Socalog', { osm: ['w416823408', 'w892867354'] }],
      ['Établissements Rabot'],
      ['Melchior', { note: 'avec le groupe Jeandot' }],
    ],
  },
  {
    id: 'caillard-kaddour',
    nom: 'Groupe Caillard & Kaddour',
    court: 'Caillard & Kaddour',
    logo: 'images/groupes/CK.webp',
    couleur: '#b5651d',
    entreprises: [
      ['C&K Assurances'],
      ['Cogestid'],
      ['Assurpac'],
      ['Kumquat'],
      ['Hyper Pub'],
      ['Fabriloc'],
      ['Locatrans'],
      ['Le Froid'],
      ['Froico'],
      ['Gazpac'],
      ['Costentin', { osm: ['n8744121018'] }],
    ],
  },
]

/* ---------- Emplacements OpenStreetMap ---------- */
const ids = [...new Set(GROUPES.flatMap((g) => g.entreprises.flatMap(([, o]) => o?.osm || [])))]
const byType = { n: 'node', w: 'way', r: 'relation' }
const query =
  '[out:json][timeout:60];(' +
  Object.entries(byType)
    .map(([k, t]) => {
      const list = ids.filter((i) => i[0] === k).map((i) => i.slice(1))
      return list.length ? `${t}(id:${list.join(',')});` : ''
    })
    .join('') +
  ');out center tags;'
// Serveur Overpass principal puis miroir, avec quelques nouvelles tentatives (serveurs souvent saturés)
const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']
async function overpass() {
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch(SERVERS[attempt % SERVERS.length], {
      method: 'POST',
      headers: { 'User-Agent': 'carte-histoire-nc/1.0', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'data=' + encodeURIComponent(query),
    }).catch(() => null)
    const text = res?.ok ? await res.text() : ''
    if (text.startsWith('{')) return JSON.parse(text) // sinon : page d'erreur (serveur saturé)
    await new Promise((r) => setTimeout(r, 5000))
  }
  throw new Error('Overpass indisponible, réessayer plus tard')
}
const osm = new Map((await overpass()).elements.map((e) => [e.type[0] + e.id, e]))
const missing = ids.filter((i) => !osm.has(i))
if (missing.length) throw new Error(`objets OpenStreetMap introuvables : ${missing.join(', ')}`)

/* ---------- Commune de chaque lieu ---------- */
const plain = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '')
const db = openDb()
const communes = db.prepare('SELECT nom, lat, lon FROM communes').all()
const NOM = new Map(communes.map((c) => [plain(c.nom), c.nom]))
const limits = await (
  await fetch(
    'https://services1.arcgis.com/TZcrgU6CIbqWt9Qv/arcgis/rest/services/limites_terrestres/FeatureServer/0/query?where=1%3D1&outFields=nom_minus&outSR=4326&maxAllowableOffset=0.0003&f=geojson',
  )
).json()
const inRing = ([x, y], ring) => {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}
const polygons = limits.features.map((f) => ({
  nom: NOM.get(plain(f.properties.nom_minus)) || f.properties.nom_minus,
  parts: f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates,
}))
function communeOf([lat, lon]) {
  const hit = polygons.find((p) => p.parts.some((rings) => inRing([lon, lat], rings[0]) && !rings.slice(1).some((h) => inRing([lon, lat], h))))
  if (hit) return hit.nom
  // Sur le rivage (hors du contour simplifié) : commune dont le centre est le plus proche
  return communes.reduce((a, c) => (Math.hypot(c.lat - lat, c.lon - lon) < Math.hypot(a.lat - lat, a.lon - lon) ? c : a)).nom
}

/* ---------- Images (Wikimedia Commons) ---------- */
const COMMONS = 'https://upload.wikimedia.org/wikipedia/commons/thumb/'
const FILE = 'https://commons.wikimedia.org/wiki/File:'
// Logo d'enseigne, par entreprise : domaine public sur Commons (simple texte ou formes géométriques),
// sinon auteur et licence indiqués. Il remplace aussi la pastille du groupe sur la carte.
const PD = 'Logo : domaine public (Wikimedia Commons)'
const logo = (nom, path, file, credit = PD) => ({ src: COMMONS + path, alt: `Logo ${nom}`, logo: true, credit, url: FILE + file })
const CASINO = logo('Casino', '6/68/Logo_of_Casino_Supermarch%C3%A9s.svg/330px-Logo_of_Casino_Supermarch%C3%A9s.svg.png', 'Logo_of_Casino_Supermarch%C3%A9s.svg')
// Logos fournis pour le site (public/images/enseignes : copies recadrées et allégées des originaux).
const own = (nom, file, extra = {}) => ({ src: 'images/enseignes/' + file, alt: `Logo ${nom}`, logo: true, credit: `Logo © ${nom}`, ...extra })
const CARREFOUR = own('Carrefour', 'Logo_Carrefour.svg')
const IMAGES = {
  'Le Café Mélanésien': [own('Le Café Mélanésien', 'logo_cafe_melanesien.webp')],
  'Royal Motors': [own('Royal Motors', 'royal_motors.webp')],
  'Auto Point': [own('Autopoint', 'auto_point.webp')],
  'Autopoint Koné': [own('Autopoint', 'auto_point.webp')],
  'Maxi Pneu': [own('Maxi Pneu', 'maxiPneu.webp')],
  Calebam: [own('Calebam', 'calebam.webp')],
  'Minoterie de Saint-Vincent': [own('Groupe Saint-Vincent', 'groupe_saint_vincent.webp')],
  'SMT (Société des Mines de la Tontouta)': [own('SMT (Société des Mines de la Tontouta)', 'SMT.webp')],
  'Carrefour Market': [CARREFOUR],
  'Carrefour Express': [CARREFOUR],
  Champion: [own('Champion', 'Champion.webp')],
  Ménard: [own('Ménard Automobiles', 'menard_automobiles_nc_logo.webp')],
  'Prestige Motors': [own('Prestige Motors', 'prestige.webp')],
  Almameto: [own('Almameto', 'almameto.webp')],
  'Magenta Bazar': [own('Discount (Magenta Bazar)', 'discount.webp')],
  Arizona: [own('Arizona', 'arizona_logo.webp')],
  'NC Motors': [own('NC Motors', 'nc_motors.webp')],
  'Espace Surveillance': [own('Espace Surveillance', 'espace_surveillance.webp')],
  Supercal: [own('Supercal', 'se.webp')],
  'Le Tablier Blanc': [own('Le Tablier Blanc', 'Le_Tablier_Blanc.webp')],
  Socalog: [own('Socalog', 'Logo-Socalog-HD-jpg-1024x217.webp')],
  Costentin: [own('Costentin', 'costentin.webp')],
  Intermed: [own('Groupe Intermed', 'groupe_intermed_nc_logo.webp')],
  'Nouméa Crédit': [own('Nouméa Crédit', 'noumea_credit.webp')],
  'Nouméa Gros': [own('Nouméa Gros', 'nea_gros.webp')],
  'Nouméa Renting': [own('Nouméa Renting', 'nr.webp')],
  Satcar: [own('Satcar', 'satcar.webp')],
  'Scie Distribution': [own('Scie Distribution', 'scie_dist.webp')],
  'Maison Ballande': [own('La Maison Ballande', 'maisonB.webp')],
  'Sodima Géant': [logo('Géant', '1/17/G%C3%A9ant_logo_%282023%29.jpg/330px-G%C3%A9ant_logo_%282023%29.jpg', 'G%C3%A9ant_logo_(2023).jpg')],
  'Leader Price': [logo('Leader Price', '2/2d/Logo_Leader_Price_-_2017.svg/330px-Logo_Leader_Price_-_2017.svg.png', 'Logo_Leader_Price_-_2017.svg')],
  Casino: [CASINO],
  'Johnston Distribution Casino': [CASINO],
  'Bamyr Yves Rocher': [logo('Yves Rocher', 'a/a5/Logo_Yves_Rocher.svg/330px-Logo_Yves_Rocher.svg.png', 'Logo_Yves_Rocher.svg')],
  Speedy: [
    {
      src: 'https://upload.wikimedia.org/wikipedia/commons/f/f2/Speedy-logo-onblue.jpg',
      alt: 'Logo Speedy',
      logo: true,
      credit: 'Logo : SpeedyatRocket, CC BY-SA 4.0 (Wikimedia Commons)',
      url: FILE + 'Speedy-logo-onblue.jpg',
    },
  ],
  Celio: [logo('Celio', '1/1e/Celio%27s_logo.svg/330px-Celio%27s_logo.svg.png', 'Celio%27s_logo.svg')],
  Thiriet: [logo('Thiriet', '6/60/THIRIET-logo-060521-01.jpg/330px-THIRIET-logo-060521-01.jpg', 'THIRIET-logo-060521-01.jpg', 'Logo : Eloyaz, CC BY-SA 4.0 (Wikimedia Commons)')],
  Vival: [logo('Vival', 'b/bd/Vival_by_Casino_logo.png/330px-Vival_by_Casino_logo.png', 'Vival_by_Casino_logo.png')],
  'Sorena McDonald’s': [logo('McDonald’s', '3/36/McDonald%27s_Golden_Arches.svg/250px-McDonald%27s_Golden_Arches.svg.png', 'McDonald%27s_Golden_Arches.svg')],
  Decathlon: [logo('Decathlon', 'b/bc/Decathlon_-_logo_%28France%2C_2024%29.svg/330px-Decathlon_-_logo_%28France%2C_2024%29.svg.png', 'Decathlon_-_logo_(France,_2024).svg')],
}
// Photo d'un lieu précis, par objet OpenStreetMap.
const PHOTOS = {
  n1445861189: [
    {
      src: COMMONS + '7/7a/Carrefour_Noum%C3%A9a.jpg/500px-Carrefour_Noum%C3%A9a.jpg',
      alt: 'Façade du supermarché Carrefour à Nouméa',
      credit: 'Photo : Austellmere, 2026, CC BY 4.0 (Wikimedia Commons)',
      url: FILE + 'Carrefour_Noum%C3%A9a.jpg',
    },
  ],
}
// « 12 rue Jules Ferry » ; site internet sans paramètres de suivi
function adresse(t) {
  const rue = t['addr:street'] || t['addr:place']
  return rue ? [t['addr:housenumber'], rue].filter(Boolean).join(' ') : undefined
}
const site = (t) => (t.website || t['contact:website'] || '').replace(/[?#].*$/, '') || undefined

// Noms d'objets OpenStreetMap peu parlants ou mal écrits
const LABELS = { w43450021: 'Casino Johnston', n4516764992: 'NC Motors', n4716947017: 'Le Tablier Blanc', n5457736021: 'Scie Distribution', w106847403: 'Champion' }
const mines = db.prepare("SELECT nom, sigle, commune, lat, lon FROM mines WHERE type = 'centre'").all()
function lieux(o = {}) {
  const list = (o.osm || []).map((id) => {
    const e = osm.get(id)
    const c = e.center || { lat: e.lat, lon: e.lon }
    const coords = [+c.lat.toFixed(5), +c.lon.toFixed(5)]
    return { nom: LABELS[id] || e.tags.name, commune: communeOf(coords), coords, adresse: adresse(e.tags), site: site(e.tags), photos: PHOTOS[id] }
  })
  if (o.mines) for (const m of mines.filter((x) => x.sigle === o.mines)) list.push({ nom: `centre minier ${m.nom}`, commune: m.commune, coords: [m.lat, m.lon] })
  return list.length ? list : null
}

db.exec(`CREATE TABLE IF NOT EXISTS groupes (
  id       TEXT PRIMARY KEY,
  nom      TEXT NOT NULL,
  court    TEXT NOT NULL,
  couleur  TEXT NOT NULL,
  logo     TEXT,
  position INTEGER NOT NULL
) STRICT`)
// Bases créées avant les logos de groupe
if (!db.prepare('PRAGMA table_info(groupes)').all().some((c) => c.name === 'logo')) db.exec('ALTER TABLE groupes ADD COLUMN logo TEXT')
db.exec(`CREATE TABLE IF NOT EXISTS groupe_entreprises (
  groupe_id TEXT NOT NULL REFERENCES groupes(id) ON DELETE CASCADE,
  position  INTEGER NOT NULL,
  nom       TEXT NOT NULL,
  via       TEXT,
  note      TEXT,
  lieux     TEXT,
  images    TEXT,
  PRIMARY KEY (groupe_id, position)
) STRICT`)
// Bases créées avant les images
if (!db.prepare('PRAGMA table_info(groupe_entreprises)').all().some((c) => c.name === 'images')) db.exec('ALTER TABLE groupe_entreprises ADD COLUMN images TEXT')
let placed = 0
let total = 0
transaction(db, () => {
  db.exec('DELETE FROM groupe_entreprises')
  db.exec('DELETE FROM groupes')
  const insGroupe = db.prepare('INSERT INTO groupes (id, nom, court, couleur, logo, position) VALUES (?, ?, ?, ?, ?, ?)')
  const insEntreprise = db.prepare('INSERT INTO groupe_entreprises (groupe_id, position, nom, via, note, lieux, images) VALUES (?, ?, ?, ?, ?, ?, ?)')
  GROUPES.forEach((g, i) => {
    insGroupe.run(g.id, g.nom, g.court, g.couleur, g.logo || null, i)
    g.entreprises.forEach(([nom, o], j) => {
      const l = lieux(o)
      total++
      if (l) placed++
      insEntreprise.run(g.id, j, nom, o?.via || null, o?.note || null, l && JSON.stringify(l), IMAGES[nom] ? JSON.stringify(IMAGES[nom]) : null)
    })
  })
})
db.close()
console.log(`${GROUPES.length} groupes, ${total} entreprises dont ${placed} avec au moins un emplacement`)
