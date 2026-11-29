#!/usr/bin/env node
// Génère les cartes pays de MonBaobab : public/geo/pays/<code>.json (un fichier léger par pays).
//
// Chaque fichier contient, déjà projetés en coordonnées SVG :
//   - le contour du pays et celui de ses voisins (pour situer) ;
//   - toutes ses villes (Natural Earth « populated places », noms français), fusionnées avec les
//     lieux rédigés à la main dans src/data/countryMapPlaces.ts (type, description, repère).
//
// Sources (domaine public, Natural Earth) :
//   https://cdn.jsdelivr.net/npm/world-atlas@2/countries-10m.json
//   https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_populated_places.geojson
//
//   https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_1_states_provinces.geojson
//     (facultatif : noms français des régions administratives)
//
// Usage : node scripts/generer-cartes-pays.mjs <countries-10m.json> <ne_10m_populated_places.geojson> [<admin_1.geojson>]
// Les images et descriptions ajoutées plus tard par ville vivent en base (modèle City), pas ici :
// ce script peut donc être relancé sans rien écraser de ce que l'équipe aura saisi.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { geoMercator, geoPath, geoDistance, geoArea, geoCentroid, geoContains } from 'd3-geo'
import { feature, merge } from 'topojson-client'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const [countriesFile, placesFile, admin1File] = process.argv.slice(2)
if (!countriesFile || !placesFile) {
  console.error('Usage : node scripts/generer-cartes-pays.mjs <countries-10m.json> <ne_10m_populated_places.geojson>')
  process.exit(1)
}

// Codes ISO numériques (Natural Earth / world-atlas) des 55 territoires de la plateforme
const ISO_NUM = {
  DZ: '012', AO: '024', BJ: '204', BW: '072', BF: '854', BI: '108', CV: '132', CM: '120', CF: '140', TD: '148',
  KM: '174', CG: '178', CD: '180', CI: '384', DJ: '262', EG: '818', GQ: '226', ER: '232', SZ: '748', ET: '231',
  GA: '266', GM: '270', GH: '288', GN: '324', GW: '624', KE: '404', LS: '426', LR: '430', LY: '434', MG: '450',
  MW: '454', ML: '466', MR: '478', MU: '480', MA: '504', MZ: '508', NA: '516', NE: '562', NG: '566', RW: '646',
  ST: '678', SN: '686', SC: '690', SL: '694', SO: '706', ZA: '710', SS: '728', SD: '729', TZ: '834', TG: '768',
  TN: '788', UG: '800', EH: '732', ZM: '894', ZW: '716',
}
const CODE_OF_NUM = Object.fromEntries(Object.entries(ISO_NUM).map(([code, num]) => [num, code]))

// Sahara occidental : Natural Earth suit les lignes de contrôle de fait et compte la partie
// administrée du territoire avec le Maroc (son polygone « W. Sahara » n'en couvre qu'une partie).
// La plateforme donne une fiche au Sahara occidental : on le découpe sur sa limite reconnue, le
// parallèle 27°40′ N (une droite horizontale en projection Mercator), à l'ouest de 8°40′ O.
const SAHARA_LAT = 27 + 40 / 60
const SAHARA_LON = -(8 + 40 / 60)
const inSahara = ([lon, lat]) => lat < SAHARA_LAT && lon < SAHARA_LON

const SIZE = 800 // côté du cadre de calcul, en unités SVG
const PAD = 28
const MARGIN = 0.18 // part du cadre montrée autour du pays (voisins)
const TOLERANCE = 0.45 // simplification du tracé du pays, en unités SVG
const NEIGHBOUR_TOLERANCE = 1.5 // voisins : en filigrane, un tracé plus simple suffit

// ---------- Lecture des sources ----------

const topology = JSON.parse(fs.readFileSync(countriesFile, 'utf8'))
const geometries = topology.objects.countries.geometries
// Le Somaliland est compté avec la Somalie, comme sur le reste de la plateforme
const somalia = geometries.filter((g) => g.id === ISO_NUM.SO || g.properties?.name === 'Somaliland')
// Quelques contours sont orientés à l'envers dans la source (les Maldives couvrent alors tout le
// globe) : on retourne tout polygone dont l'aire dépasse une demi-sphère.
const rewind = (geo) => {
  const fix = (coordinates) =>
    geoArea({ type: 'Polygon', coordinates }) > 2 * Math.PI ? coordinates.map((ring) => [...ring].reverse()) : coordinates
  const geom = geo.geometry
  if (geom?.type === 'Polygon') geom.coordinates = fix(geom.coordinates)
  if (geom?.type === 'MultiPolygon') geom.coordinates = geom.coordinates.map(fix)
  return geo
}

const world = geometries
  .filter((g) => !somalia.includes(g))
  .map((g) => ({ code: CODE_OF_NUM[g.id] ?? null, name: g.properties?.name ?? '', geo: rewind(feature(topology, g)) }))
world.push({ code: 'SO', name: 'Somalia', geo: rewind({ type: 'Feature', properties: {}, geometry: merge(topology, somalia) }) })

const places = JSON.parse(fs.readFileSync(placesFile, 'utf8')).features

// Régions administratives en français (« Timbuktu » → « Tombouctou »). La région d'une ville se
// trouve d'abord par sa position (point dans le contour de la région), puis, à défaut, par son nom
// (certains noms de la source sont mal encodés : « BZchar », « Mekncs »).
const shortRegion = (nameFr) => {
  let court = String(nameFr)
    // « Gouvernorat du Caire », « Wilaya de Blida », « Région Doukkala Abda »
    .replace(/^(wilaya|province|r[ée]gion|gouvernorat|pr[ée]fecture|d[ée]partement|district|comt[ée])\s+(?=(de|du|des|d['’])\s?|[A-ZÀ-Ý])/i, '')
    .trim()
  // L'article contracté redevient article : « du Caire » → « Le Caire », « des Lacs » → « Les Lacs »
  court = court
    .replace(/^du\s+/i, 'Le ')
    .replace(/^des\s+/i, 'Les ')
    .replace(/^de la\s+/i, 'La ')
    .replace(/^de l['’]/i, '')
    .replace(/^d['’]/i, '')
    .replace(/^de\s+/i, '')
  return court.charAt(0).toUpperCase() + court.slice(1)
}
const normName = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const regionsByIso = new Map()
const regionFr = new Map()
if (admin1File) {
  for (const f of JSON.parse(fs.readFileSync(admin1File, 'utf8')).features) {
    const p = f.properties
    if (!p.iso_a2 || !p.name_fr || !f.geometry) continue
    const fr = shortRegion(p.name_fr)
    if (!regionsByIso.has(p.iso_a2)) regionsByIso.set(p.iso_a2, [])
    regionsByIso.get(p.iso_a2).push({ fr, geo: rewind(f) })
    for (const n of [p.name, p.name_en, p.woe_name, p.gn_name, p.gns_name, ...String(p.name_alt || '').split('|')]) {
      if (n) regionFr.set(`${p.iso_a2}:${normName(n)}`, fr)
    }
  }
}
const regionOf = (iso, lon, lat, name) => {
  const hit = (regionsByIso.get(iso) || []).find((r) => geoContains(r.geo, [lon, lat]))
  if (hit) return hit.fr
  return regionFr.get(`${iso}:${normName(name)}`) || name || undefined
}

// Lieux rédigés à la main (src/data/countryMapPlaces.ts) : lus sans compiler le TypeScript
const curatedSource = fs.readFileSync(path.join(ROOT, 'src/data/countryMapPlaces.ts'), 'utf8')
const curated = {}
for (const block of curatedSource.matchAll(/^ {2}([A-Z]{2}): \[([\s\S]*?)^ {2}\],/gm)) {
  curated[block[1]] = [...block[2].matchAll(/\{ name: '((?:[^'\\]|\\.)*)', type: '(\w+)', coordinates: \[([-\d.]+), ([-\d.]+)\], description: '((?:[^'\\]|\\.)*)'(?:, highlight: '((?:[^'\\]|\\.)*)')? \}/g)].map(
    (m) => ({
      name: m[1].replace(/\\'/g, "'"),
      type: m[2],
      lat: Number(m[3]),
      lon: Number(m[4]),
      description: m[5].replace(/\\'/g, "'"),
      highlight: m[6]?.replace(/\\'/g, "'"),
    })
  )
}

// ---------- Outils ----------

const normalize = (text) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
const slugify = (text) => normalize(text).replace(/ /g, '-')
const round = (n) => Math.round(n * 10) / 10
const KM = (a, b) => geoDistance(a, b) * 6371

// Douglas-Peucker sur un anneau déjà projeté
const simplify = (points, tolerance) => {
  if (points.length <= 4) return points
  const keep = new Uint8Array(points.length)
  keep[0] = keep[points.length - 1] = 1
  const stack = [[0, points.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()
    const [ax, ay] = points[a]
    const [bx, by] = points[b]
    const dx = bx - ax
    const dy = by - ay
    const len = Math.hypot(dx, dy)
    let max = 0
    let index = -1
    for (let i = a + 1; i < b; i++) {
      // Anneau fermé (premier point = dernier) : distance au point plutôt qu'au segment
      const d =
        len < 1e-9
          ? Math.hypot(points[i][0] - ax, points[i][1] - ay)
          : Math.abs(dy * points[i][0] - dx * points[i][1] + bx * ay - by * ax) / len
      if (d > max) {
        max = d
        index = i
      }
    }
    if (max > tolerance && index > 0) {
      keep[index] = 1
      stack.push([a, index], [index, b])
    }
  }
  return points.filter((_, i) => keep[i])
}

// Chemin SVG d3 (M/L/Z) → chemin simplifié et arrondi au dixième
const compactPath = (d, tolerance = TOLERANCE, minSize = 0) => {
  if (!d) return ''
  return d
    .split('M')
    .filter(Boolean)
    .map((sub) => {
      const closed = sub.endsWith('Z')
      const points = sub
        .replace(/Z$/, '')
        .split('L')
        .map((pair) => pair.split(',').map(Number))
      // Voisins : les îlots invisibles à cette échelle sont écartés
      if (minSize > 0) {
        const xs = points.map((p) => p[0])
        const ys = points.map((p) => p[1])
        if (Math.max(...xs) - Math.min(...xs) < minSize && Math.max(...ys) - Math.min(...ys) < minSize) return ''
      }
      const kept = simplify(points, tolerance).map(([x, y]) => [round(x), round(y)])
      if (closed && kept.length < 3) return ''
      return `M${kept.map(([x, y]) => `${x},${y}`).join('L')}${closed ? 'Z' : ''}`
    })
    .join('')
}

// Parties d'un pays à cadrer : on écarte les petites îles lointaines (îles du Prince-Édouard pour
// l'Afrique du Sud, Agaléga et Rodrigues pour Maurice, îles extérieures des Seychelles…).
const focusOf = (geo, capital) => {
  const geom = geo.geometry
  if (geom.type !== 'MultiPolygon') return geo
  const parts = geom.coordinates.map((coordinates) => {
    const polygon = { type: 'Polygon', coordinates }
    return { coordinates, area: geoArea(polygon), centroid: geoCentroid(polygon) }
  })
  const largest = Math.max(...parts.map((p) => p.area))
  const kept = parts.filter((p) => p.area > largest * 0.02 || !capital || KM(p.centroid, capital) < 600)
  return { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: kept.map((p) => p.coordinates) } }
}

// ---------- Génération ----------

const outDir = path.join(ROOT, 'public/geo/pays')
fs.mkdirSync(outDir, { recursive: true })
const summary = []
// Index léger de toutes les villes, pour la recherche du site (public/geo/villes.json)
const cityIndex = []

for (const code of Object.keys(ISO_NUM)) {
  const country = world.find((c) => c.code === code)
  if (!country) throw new Error(`Contour introuvable pour ${code}`)
  const ownPlaces = places.filter((f) => f.properties.ISO_A2 === code)
  const capitalPlace = ownPlaces.find((f) => f.properties.ADM0CAP === 1 || f.properties.FEATURECLA === 'Admin-0 capital')
  const capital = capitalPlace ? [capitalPlace.properties.LONGITUDE, capitalPlace.properties.LATITUDE] : null

  const morocco = world.find((c) => c.code === 'MA')
  const sahara = world.find((c) => c.code === 'EH')
  const vertices = (geo) => geo.geometry.coordinates.flat(geo.geometry.type === 'Polygon' ? 1 : 2)

  // Cadrage : le pays occupe le centre, le cadre suit ses proportions (pays haut → carte haute)
  let focus = focusOf(country.geo, capital)
  if (code === 'MA' || code === 'EH') {
    const points =
      code === 'MA' ? vertices(morocco.geo).filter((p) => !inSahara(p)) : [...vertices(sahara.geo), ...vertices(morocco.geo).filter(inSahara)]
    focus = { type: 'Feature', properties: {}, geometry: { type: 'MultiPoint', coordinates: points } }
  }
  const projection = geoMercator().fitExtent(
    [
      [PAD, PAD],
      [SIZE - PAD, SIZE - PAD],
    ],
    focus
  )
  const [[x0, y0], [x1, y1]] = geoPath(projection).bounds(focus)
  const mx = (x1 - x0) * MARGIN + PAD
  const my = (y1 - y0) * MARGIN + PAD
  const view = { x: round(x0 - mx), y: round(y0 - my), w: round(x1 - x0 + 2 * mx), h: round(y1 - y0 + 2 * my) }
  // Découpe large : le cadre affiché est souvent plus large que le pays (carte paysage, zoom),
  // les voisins doivent déborder sans laisser voir de bord droit
  const spread = Math.max(view.w, view.h) * 0.6
  projection.clipExtent([
    [view.x - spread, view.y - spread],
    [view.x + view.w + spread, view.y + view.h + spread],
  ])
  const draw = geoPath(projection).digits(2)
  const inside = ([x, y]) => x >= view.x && x <= view.x + view.w && y >= view.y && y <= view.y + view.h

  // Maroc et Sahara occidental : le contour source du Maroc est coupé sur le 27°40′ N
  const [[cx0, cy0], [cx1, cy1]] = projection.clipExtent()
  const limit = Math.min(Math.max(projection([SAHARA_LON, SAHARA_LAT])[1], cy0), cy1)
  const clipped = (extent) =>
    geoPath(geoMercator().scale(projection.scale()).translate(projection.translate()).clipExtent(extent)).digits(2)
  const northOfLimit = (geo) => (limit > cy0 ? clipped([[cx0, cy0], [cx1, limit]])(geo) : '')
  const southOfLimit = (geo) => (limit < cy1 ? clipped([[cx0, limit], [cx1, cy1]])(geo) : '')
  const shapeOf = (c, tolerance, minSize) => {
    if (c.code === 'MA') return compactPath(northOfLimit(c.geo), tolerance, minSize)
    if (c.code === 'EH') return compactPath(southOfLimit(morocco.geo), tolerance, minSize) + compactPath(draw(c.geo), tolerance, minSize)
    return compactPath(draw(c.geo), tolerance, minSize)
  }

  const neighbours = world
    .filter((c) => c !== country)
    .map((c) => ({ code: c.code, d: shapeOf(c, NEIGHBOUR_TOLERANCE, 3) }))
    .filter((c) => c.d)

  // Villes Natural Earth, puis fusion avec les lieux rédigés
  const saharaPlace = (f) => inSahara([f.properties.LONGITUDE, f.properties.LATITUDE]) && ['MA', 'EH'].includes(f.properties.ISO_A2)
  const cityPlaces =
    code === 'MA' ? ownPlaces.filter((f) => !saharaPlace(f)) : code === 'EH' ? places.filter(saharaPlace) : ownPlaces
  const cities = cityPlaces
    .map((f) => {
      const p = f.properties
      return {
        name: (p.NAME_FR || p.NAME).trim(),
        lat: p.LATITUDE,
        lon: p.LONGITUDE,
        population: Math.max(p.POP_MAX || 0, 0),
        capital: p.ADM0CAP === 1 || p.FEATURECLA === 'Admin-0 capital',
        regionCapital: p.FEATURECLA === 'Admin-1 capital',
        region: regionOf(p.ISO_A2, p.LONGITUDE, p.LATITUDE, p.ADM1NAME),
        wikidata: p.WIKIDATAID || undefined,
      }
    })
  // Capitale : celle des lieux rédigés fait foi (Natural Earth marque parfois aussi la capitale économique)
  if ((curated[code] ?? []).some((place) => place.type === 'capital')) for (const c of cities) c.capital = false
  for (const place of curated[code] ?? []) {
    const match =
      cities.find((c) => normalize(c.name) === normalize(place.name)) ??
      cities.find((c) => KM([c.lon, c.lat], [place.lon, place.lat]) < 20)
    const extra = { type: place.type, description: place.description, highlight: place.highlight }
    if (match) {
      Object.assign(match, extra, { name: place.name })
      if (place.type === 'capital') match.capital = true
    } else {
      cities.push({ name: place.name, lat: place.lat, lon: place.lon, population: 0, capital: place.type === 'capital', regionCapital: false, ...extra })
    }
  }

  const ids = new Set()
  const projected = cities
    .map((c) => {
      const point = projection([c.lon, c.lat])
      if (!point || !inside(point)) return null
      let id = slugify(c.name)
      for (let n = 2; ids.has(id); n++) id = `${slugify(c.name)}-${n}`
      ids.add(id)
      return {
        id,
        name: c.name,
        x: round(point[0]),
        y: round(point[1]),
        lat: Math.round(c.lat * 1e4) / 1e4,
        lon: Math.round(c.lon * 1e4) / 1e4,
        type: c.type ?? (c.capital ? 'capital' : c.regionCapital ? 'regional' : 'city'),
        capital: c.capital || undefined,
        population: c.population || undefined,
        region: c.region,
        description: c.description,
        highlight: c.highlight,
        wikidata: c.wikidata,
      }
    })
    .filter(Boolean)
    // Capitale d'abord, puis lieux rédigés, puis par population : l'ordre sert aussi au placement des étiquettes
    .sort((a, b) => Number(!!b.capital) - Number(!!a.capital) || Number(!!b.description) - Number(!!a.description) || (b.population ?? 0) - (a.population ?? 0))

  const data = {
    code,
    source: 'Natural Earth (domaine public) ; lieux décrits : MonBaobab',
    viewBox: `${view.x} ${view.y} ${view.w} ${view.h}`,
    country: shapeOf(country, TOLERANCE, 0),
    neighbours,
    cities: projected,
  }
  for (const c of projected) cityIndex.push({ c: code, id: c.id, n: c.name, t: c.type, la: c.lat, lo: c.lon, ...(c.region ? { r: c.region } : {}), ...(c.description ? { d: c.description } : {}) })
  const file = path.join(outDir, `${code.toLowerCase()}.json`)
  fs.writeFileSync(file, JSON.stringify(data))
  summary.push(`${code} ${String(projected.length).padStart(3)} villes  ${(fs.statSync(file).size / 1024).toFixed(0).padStart(4)} Ko`)
}

fs.writeFileSync(path.join(ROOT, 'public/geo/villes.json'), JSON.stringify(cityIndex))
console.log(summary.join('\n'))
console.log(`Index de recherche : ${cityIndex.length} villes`)
