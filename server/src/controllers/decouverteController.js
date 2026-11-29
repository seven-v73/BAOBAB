import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import mongoose from 'mongoose'
import HistoricalFigure from '../models/HistoricalFigure.js'
import TimelineEvent from '../models/TimelineEvent.js'
import Story from '../models/Story.js'
import Proverb from '../models/Proverb.js'
import City from '../models/City.js'
import { catchAsync, AppError } from '../utils/errorHandler.js'
import { findCountryCodes, COUNTRY_NAMES } from '../utils/pays.js'

// Découverte : un contenu au hasard (« Surprends-moi ») et images de partage (proverbe, ville)
// aux couleurs de la charte, pour WhatsApp, Instagram, Facebook.

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const GEO_DIR = path.resolve(__dirname, '../../../public/geo/pays')

// ---------- Surprends-moi ----------

/**
 * GET /api/decouverte/hasard : quelques contenus tirés au sort, chacun avec ses pays (codes ISO).
 * Le site choisit celui d'une autre région que la dernière visitée.
 */
export const getHasard = catchAsync(async (req, res) => {
  const sample = (Model, match, project) => Model.aggregate([{ $match: match }, { $sample: { size: 3 } }, { $project: project }])
  const [figures, events, stories, proverbs] = await Promise.all([
    sample(HistoricalFigure, { isActive: true }, { name: 1, slug: 1, shortBiography: 1, 'birthPlace.location': 1, tags: 1 }),
    sample(TimelineEvent, { isActive: true }, { title: 1, slug: 1, shortDescription: 1, 'location.region': 1, tags: 1 }),
    sample(Story, { published: true }, { title: 1, slug: 1, subtitle: 1, tags: 1 }),
    sample(Proverb, {}, { text: 1, slug: 1, countryName: 1, language: 1 }),
  ])
  const items = [
    ...figures.map((f) => ({ type: 'figure', _id: f._id, slug: f.slug, title: f.name, codes: findCountryCodes(f.birthPlace?.location, f.tags) })),
    ...events.map((e) => ({ type: 'event', _id: e._id, slug: e.slug, title: e.title, codes: findCountryCodes(e.location?.region, e.title, e.tags) })),
    ...stories.map((s) => ({ type: 'story', _id: s._id, slug: s.slug, title: s.title, codes: findCountryCodes(s.tags, s.title) })),
    ...proverbs.map((p) => ({ type: 'proverb', _id: p._id, slug: p.slug, title: p.text, codes: findCountryCodes(p.countryName) })),
  ]
  res.set('Cache-Control', 'no-store')
  res.json({ success: true, data: items })
})

// ---------- Images de partage ----------

const W = 1200
const H = 630
const FORET = '#174123'
const CREME = '#f7f6f2'
const SAUGE = '#77a162'
const AMBRE = '#e2b52f'
// Symbole de la marque, repris de src/data/brandMark.ts
const MARK_VIEWBOX = '0 0 228.02 218.1'
const MARK_PATH =
  'M226.54,59.83C202.28,22.75,159.71-.04,113.93,0,68.18.04,25.74,22.79,1.51,59.83c-2.27,3.46-1.95,7.96.72,11.06,9.67,11.35,34.63,36.55,73.6,47.44,3.59,1,5.18,5.3,2.92,8.26-9.89,12.96-16.12,30.01-16.06,44.02.2,26.93,23.67,49.05,51.24,47.38,27.85,1.91,51.59-20.33,51.75-47.38.1-14.05-6.16-31.09-16.14-44.07-2.27-2.96-.69-7.26,2.9-8.27,38.84-10.92,63.71-36.04,73.34-47.39,2.66-3.1,2.98-7.6.76-11.06ZM114.09,185.49c-11.46.72-21.24-8.51-21.32-19.69-.08-11.3,9.75-27.33,21.36-26.61,11.66-.8,21.56,15.28,21.48,26.61-.08,11.22-9.94,20.49-21.52,19.69ZM168.03,66.19c-6.05,7.08-24.54,25.46-54.06,25.42-29.48,0-47.93-18.34-53.98-25.42-1.27-1.51-1.43-3.7-.36-5.37,11.73-17.9,32.26-28.88,54.34-28.88,22.12-.04,42.68,10.98,54.42,28.88,1.07,1.67.91,3.86-.36,5.37Z'

const esc = (text) => String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Coupe un texte en lignes d'environ `max` caractères, sans couper les mots */
const wrap = (text, max, maxLines) => {
  const words = String(text).replace(/\s+/g, ' ').trim().split(' ')
  const lines = []
  let line = ''
  for (const word of words) {
    if ((line + ' ' + word).trim().length > max && line) {
      lines.push(line)
      line = word
    } else line = (line + ' ' + word).trim()
  }
  if (line) lines.push(line)
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines)
    kept[maxLines - 1] = kept[maxLines - 1].replace(/[\s,;:.]*\S*$/, '') + '…'
    return kept
  }
  return lines
}

// Courbes de niveau en filigrane, comme les fonds de la charte
const contours = (cx, cy) =>
  Array.from({ length: 9 }, (_, i) => `<ellipse cx="${cx}" cy="${cy}" rx="${90 + i * 70}" ry="${60 + i * 52}" fill="none" stroke="${SAUGE}" stroke-opacity="0.16" stroke-width="2"/>`).join('')

const signature = `<g transform="translate(72 ${H - 92})"><svg width="44" height="42" viewBox="${MARK_VIEWBOX}"><path d="${MARK_PATH}" fill="${CREME}"/></svg><text x="58" y="31" font-family="Lato, sans-serif" font-size="26" font-weight="700" fill="${CREME}">MonBaobab</text><text x="${W - 144}" y="31" text-anchor="end" font-family="Lato, sans-serif" font-size="22" fill="${CREME}" fill-opacity="0.75">monbaobab.com</text></g>`

const toPng = (svg) => sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer()

// Petit cache en mémoire : les images ne changent qu'avec leur contenu
const cache = new Map()
const cached = async (key, build) => {
  if (cache.has(key)) return cache.get(key)
  const png = await build()
  if (cache.size > 300) cache.delete(cache.keys().next().value)
  cache.set(key, png)
  return png
}

const sendPng = (res, png) => {
  res.set('Content-Type', 'image/png')
  res.set('Cache-Control', 'public, max-age=86400')
  res.send(png)
}

/** GET /api/decouverte/partage/proverbe/:id.png */
export const getPartageProverbe = catchAsync(async (req, res) => {
  const id = String(req.params.id || '')
  const query = mongoose.isValidObjectId(id) ? { _id: id } : { slug: id }
  const proverb = await Proverb.findOne(query).select('text language countryName community updatedAt').lean()
  if (!proverb) throw new AppError('Proverbe introuvable', 404)

  const png = await cached(`p:${proverb._id}:${proverb.updatedAt?.getTime?.()}`, () => {
    const text = String(proverb.text).replace(/^[«"\s]+|[»"\s]+$/g, '')
    const size = text.length > 150 ? 44 : text.length > 90 ? 52 : 60
    const lines = wrap(`« ${text} »`, size === 60 ? 30 : size === 52 ? 36 : 42, 5)
    const kicker = ['Proverbe', proverb.language, proverb.community, proverb.countryName].filter(Boolean).join(' · ').toUpperCase()
    // Bloc (surtitre + texte) centré dans la hauteur disponible au-dessus de la signature
    const blockHeight = 46 + size + (lines.length - 1) * size * 1.22
    const kickerY = Math.round((H - 120) / 2 - blockHeight / 2 + 22)
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<rect width="${W}" height="${H}" fill="${FORET}"/>${contours(1040, 120)}
<text x="72" y="${kickerY}" font-family="Lato, sans-serif" font-size="22" font-weight="700" letter-spacing="3" fill="${SAUGE}">${esc(kicker)}</text>
${lines.map((line, i) => `<text x="72" y="${kickerY + 24 + size + i * size * 1.22}" font-family="DejaVu Serif, serif" font-size="${size}" font-weight="700" fill="${CREME}">${esc(line)}</text>`).join('\n')}
${signature}</svg>`
    return toPng(svg)
  })
  sendPng(res, png)
})

/** GET /api/decouverte/partage/ville/:pays/:ville.png */
export const getPartageVille = catchAsync(async (req, res) => {
  const code = String(req.params.pays || '').toUpperCase()
  const cityId = String(req.params.ville || '').toLowerCase()
  if (!/^[A-Z]{2}$/.test(code) || !/^[a-z0-9-]{1,80}$/.test(cityId)) throw new AppError('Ville invalide', 400)
  const file = path.join(GEO_DIR, `${code.toLowerCase()}.json`)
  if (!fs.existsSync(file)) throw new AppError('Pays introuvable', 404)
  const geo = JSON.parse(fs.readFileSync(file, 'utf8'))
  const city = geo.cities.find((c) => c.id === cityId)
  if (!city) throw new AppError('Ville introuvable', 404)
  const extra = await City.findOne({ country: code, cityId, published: true }).select('name description updatedAt').lean()
  const name = extra?.name || city.name
  const description = extra?.description || city.description || ''

  const png = await cached(`v:${code}:${cityId}:${extra?.updatedAt?.getTime?.() ?? 0}`, () => {
    const [vx, vy, vw, vh] = geo.viewBox.split(' ').map(Number)
    // Silhouette du pays à droite, la ville en point ambre
    const box = 440
    const scale = Math.min(box / vw, box / vh)
    const ox = W - 72 - box + (box - vw * scale) / 2
    const oy = 95 + (box - vh * scale) / 2
    const lines = description ? wrap(description, 38, 4) : []
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<rect width="${W}" height="${H}" fill="${FORET}"/>${contours(980, 300)}
<g transform="translate(${ox} ${oy}) scale(${scale}) translate(${-vx} ${-vy})">
  <path d="${geo.country}" fill="${CREME}" fill-opacity="0.12" stroke="${SAUGE}" stroke-width="${2 / scale}"/>
  <circle cx="${city.x}" cy="${city.y}" r="${26 / scale}" fill="${AMBRE}" fill-opacity="0.3"/>
  <circle cx="${city.x}" cy="${city.y}" r="${11 / scale}" fill="${AMBRE}" stroke="#ffffff" stroke-width="${4 / scale}"/>
</g>
<text x="72" y="150" font-family="Lato, sans-serif" font-size="22" font-weight="700" letter-spacing="3" fill="${SAUGE}">${esc(`VILLE · ${COUNTRY_NAMES[code] || code}`.toUpperCase())}</text>
<text x="72" y="${name.length > 14 ? 220 : 232}" font-family="DejaVu Serif, serif" font-size="${name.length > 14 ? 56 : 76}" font-weight="700" fill="${CREME}">${esc(name)}</text>
${lines.map((line, i) => `<text x="72" y="${300 + i * 40}" font-family="Lato, sans-serif" font-size="28" fill="${CREME}" fill-opacity="0.88">${esc(line)}</text>`).join('\n')}
${signature}</svg>`
    return toPng(svg)
  })
  sendPng(res, png)
})
