import Country from '../models/Country.js'
import HistoricalFigure from '../models/HistoricalFigure.js'
import TimelineEvent from '../models/TimelineEvent.js'
import Story from '../models/Story.js'
import Blog from '../models/Blog.js'
import Proverb from '../models/Proverb.js'
import Fiche from '../models/Fiche.js'
import { catchAsync, AppError } from '../utils/errorHandler.js'
import { safeRegExp } from '../utils/regex.js'
import { countryTextRegExp } from '../utils/pays.js'

// Connaissance connectée : tout ce qui touche un territoire (un ou plusieurs pays, et
// éventuellement un lieu précis, une ville de la carte), rangé selon les quatre axes de la
// plateforme. Sert le bloc « Pour aller plus loin » des pages de lecture et la carte des villes.
//
//   GET /api/connexions?pays=BF,CI[&lieu=Bobo-Dioulasso][&exclure=figure:<id>][&limite=4]
//
// Réponse : { histoire: [...], expressions: [...], civilisations: [...] } ; chaque élément porte
// son type (figure, event, story, blog, proverb, fiche) et de quoi construire son lien.

const CODE = /^[A-Z]{2}$/
const TYPES = ['figure', 'event', 'story', 'blog', 'proverb', 'fiche']

export const getConnexions = catchAsync(async (req, res) => {
  const codes = [...new Set(String(req.query.pays || '').toUpperCase().split(',').map((c) => c.trim()))].filter((c) => CODE.test(c)).slice(0, 4)
  if (codes.length === 0) throw new AppError('Paramètre pays attendu (codes ISO, ex. BF,CI)', 400)
  const limit = Math.min(Math.max(Number(req.query.limite) || 4, 1), 8)
  const lieu = typeof req.query.lieu === 'string' && req.query.lieu.trim().length >= 2 ? safeRegExp(req.query.lieu, { fold: true, maxLength: 80 }) : null
  const [excludeType, excludeId] = String(req.query.exclure || '').split(':')
  const notSelf = (type) => {
    if (type !== excludeType || !excludeId) return {}
    if (type === 'fiche') return /^[\w-]{1,80}$/.test(excludeId) ? { ficheId: { $ne: excludeId } } : {}
    return /^[a-f0-9]{24}$/i.test(excludeId) ? { _id: { $ne: excludeId } } : {}
  }

  const countries = await Country.find({ id: { $in: codes } }).select('_id id nameFr').lean()
  const ids = countries.map((c) => c._id)
  // Liens structurés (relatedCountries…) encore rares : on cherche aussi le pays dans les textes
  // courts (lieu de naissance, région, mots-clés, titre), en mot entier et avec ses noms anciens
  const names = codes.map(countryTextRegExp).filter(Boolean)
  const inText = (...fields) => fields.map((field) => ({ [field]: { $in: names } }))

  // Avec un lieu : on garde ce qui le nomme ; sans lieu : tout le pays
  const where = (countryFilter, placeFields) => (lieu ? { $and: [countryFilter, { $or: placeFields.map((field) => ({ [field]: lieu })) }] } : countryFilter)

  const [figures, events, stories, blogs, proverbs, fiches] = await Promise.all([
    HistoricalFigure.find({
      isActive: true,
      ...notSelf('figure'),
      ...where({ $or: [{ relatedCountries: { $in: ids } }, { 'birthPlace.country': { $in: ids } }, ...inText('birthPlace.location', 'tags')] }, ['birthPlace.location', 'deathPlace.location', 'biography', 'shortBiography']),
    })
      .select('name slug shortBiography image birthDate deathDate')
      .sort({ verified: -1, views: -1 })
      .limit(limit)
      .lean(),
    TimelineEvent.find({
      isActive: true,
      ...notSelf('event'),
      ...where({ $or: [{ 'location.country': { $in: ids } }, { relatedCountries: { $in: ids } }, ...inText('location.region', 'tags', 'title')] }, ['title', 'description', 'location.region']),
    })
      .select('title slug date shortDescription images')
      .sort({ importance: -1, date: 1 })
      .limit(limit)
      .lean(),
    Story.find({
      published: true,
      ...notSelf('story'),
      ...where({ $or: [{ relatedCountries: { $in: ids } }, ...inText('tags', 'title')] }, ['title', 'description', 'chapters.content']),
    })
      .select('title slug subtitle description coverImage')
      .sort({ isFeatured: -1, views: -1 })
      .limit(limit)
      .lean(),
    Blog.find({
      published: true,
      ...notSelf('blog'),
      ...where({ $or: [{ country: { $in: codes } }, ...inText('tags', 'title')] }, ['title', 'excerpt', 'content']),
    })
      .select('title slug excerpt image kind')
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean(),
    Proverb.find({
      ...notSelf('proverb'),
      ...where({ $or: [{ country: { $in: ids } }, ...inText('countryName')] }, ['text', 'explanation', 'community']),
    })
      .select('text slug language community countryName')
      .sort({ isVerified: -1, likes: -1 })
      .limit(limit)
      .lean(),
    Fiche.find({
      statut: 'publie',
      ...notSelf('fiche'),
      ...where({ pays: { $in: codes } }, ['titre', 'description']),
    })
      .select('ficheId titre type description periode pays')
      .sort({ type: 1 })
      .limit(limit * 2)
      .lean(),
  ])

  const tag = (type) => (item) => ({ type, ...item })
  const histoire = [...events.map(tag('event')), ...figures.map(tag('figure')), ...fiches.filter((f) => ['evenement', 'personnalite', 'site'].includes(f.type)).map(tag('fiche'))]
  const civilisations = fiches.filter((f) => ['peuple', 'langue', 'tradition'].includes(f.type)).map(tag('fiche'))
  const expressions = [...stories.map(tag('story')), ...blogs.map(tag('blog')), ...proverbs.map(tag('proverb')), ...fiches.filter((f) => ['oeuvre', 'proverbe'].includes(f.type)).map(tag('fiche'))]

  res.set('Cache-Control', 'public, max-age=300')
  res.json({ success: true, data: { histoire, civilisations, expressions }, types: TYPES })
})
