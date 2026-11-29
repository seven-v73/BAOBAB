import Product from '../models/Product.js'
import Blog from '../models/Blog.js'
import TimelineEvent from '../models/TimelineEvent.js'
import HistoricalFigure from '../models/HistoricalFigure.js'
import Story from '../models/Story.js'
import Collection from '../models/Collection.js'
import Country from '../models/Country.js'
import Proverb from '../models/Proverb.js'
import Community from '../models/Community.js'
import Quiz from '../models/Quiz.js'
import Source from '../models/Source.js'
import Contribution from '../models/Contribution.js'
import logger from '../utils/logger.js'
import { catchAsync } from '../utils/errorHandler.js'
import { safeRegExp } from '../utils/regex.js'

// Rubriques en pause (voir clean.md) : plus dans la navigation, donc plus dans la recherche.
// Les clés restent dans la réponse (listes vides) pour ne rien casser côté client.
const EN_PAUSE = new Set(['products', 'communities', 'quizzes'])

// GET /api/search - Recherche unifiée
export const searchAll = catchAsync(async (req, res) => {
  const { type } = req.query
  // ?q=a&q=b donne un tableau : on ne garde qu'un texte
  const q = typeof req.query.q === 'string' ? req.query.q : ''
  const limit = Math.min(Math.max(Number(req.query.limit) || 10, 1), 30)

  if (!q || q.trim().length === 0) {
    return res.json({
      products: [],
      blogs: [],
      events: [],
      figures: [],
      stories: [],
      collections: [],
      countries: [],
      proverbs: [],
      communities: [],
      quizzes: [],
      sources: [],
      contributions: [],
    })
  }

  const searchQuery = q.trim()
  const searchRegex = safeRegExp(searchQuery, { fold: true })

  const results = {
    products: [],
    blogs: [],
    events: [],
    figures: [],
    stories: [],
    collections: [],
    countries: [],
    proverbs: [],
    communities: [],
    quizzes: [],
    sources: [],
    contributions: [],
  }

  // Recherche dans les pays : en début de mot (« mali » trouve le Mali, pas la Somalie)
  if (!EN_PAUSE.has('countries') && (!type || type === 'countries')) {
    const debutDeMot = new RegExp(`(?<![\\p{L}])(?:${searchRegex.source})`, 'i')
    results.countries = await Country.find({
      isActive: { $ne: false },
      $or: [
        { nameFr: debutDeMot },
        { name: debutDeMot },
        { capital: debutDeMot },
        { region: debutDeMot },
        { subregion: debutDeMot },
        { languages: { $in: [debutDeMot] } },
        { culture: debutDeMot },
        { description: debutDeMot },
      ],
    })
      .limit(Number(limit))
      .select('id nameFr capital population area region subregion color description')
      .lean()
  }

  // Recherche dans les produits
  if (!EN_PAUSE.has('products') && (!type || type === 'products')) {
    results.products = await Product.find({
      isActive: true,
      $or: [
        { name: searchRegex },
        { description: searchRegex },
        { category: searchRegex },
        { country: searchRegex },
      ],
    })
      .limit(Number(limit))
      .select('name price currency images category rating views')
      .lean()
  }

  // Recherche dans les blogs
  if (!EN_PAUSE.has('blogs') && (!type || type === 'blogs')) {
    results.blogs = await Blog.find({
      published: true,
      $or: [
        { title: searchRegex },
        { excerpt: searchRegex },
        { content: searchRegex },
        { category: searchRegex },
      ],
    })
      .limit(Number(limit))
      .select('title excerpt image category views createdAt slug')
      .lean()
  }

  // Recherche dans les événements
  if (!EN_PAUSE.has('events') && (!type || type === 'events')) {
    results.events = await TimelineEvent.find({
      isActive: { $ne: false },
      $or: [
        { title: searchRegex },
        { description: searchRegex },
        { shortDescription: searchRegex },
        { period: searchRegex },
      ],
    })
      .populate('location.country', 'nameFr id color')
      .limit(Number(limit))
      .select('title shortDescription date period location category views images slug')
      .lean()
  }

  // Recherche dans les figures historiques
  if (!EN_PAUSE.has('figures') && (!type || type === 'figures')) {
    results.figures = await HistoricalFigure.find({
      isActive: { $ne: false },
      $or: [
        { name: searchRegex },
        { nameNative: searchRegex },
        { shortBiography: searchRegex },
        { role: { $in: [searchRegex] } },
      ],
    })
      .populate('birthPlace.country', 'nameFr id')
      .limit(Number(limit))
      .select('name nameNative shortBiography image role views slug')
      .lean()
  }

  // Recherche dans les récits
  if (!EN_PAUSE.has('stories') && (!type || type === 'stories')) {
    results.stories = await Story.find({
      published: true,
      $or: [
        { title: searchRegex },
        { subtitle: searchRegex },
        { description: searchRegex },
        { category: searchRegex },
      ],
    })
      .limit(Number(limit))
      .select('title subtitle description coverImage category views slug')
      .lean()
  }

  // Recherche dans les collections
  if (!EN_PAUSE.has('collections') && (!type || type === 'collections')) {
    results.collections = await Collection.find({
      isActive: { $ne: false },
      $or: [
        { title: searchRegex },
        { description: searchRegex },
        { shortDescription: searchRegex },
        { theme: { $in: [searchRegex] } },
      ],
    })
      .limit(Number(limit))
      .select('title shortDescription coverImage theme views rating slug')
      .lean()
  }

  // Recherche dans les proverbes
  if (!EN_PAUSE.has('proverbs') && (!type || type === 'proverbs')) {
    results.proverbs = await Proverb.find({
      $or: [
        { text: searchRegex },
        { translation: searchRegex },
        { explanation: searchRegex },
        { countryName: searchRegex },
        { language: searchRegex },
        { category: searchRegex },
        { tags: { $in: [searchRegex] } },
      ],
    })
      .limit(Number(limit))
      .select('text slug translation explanation countryName language category likes views')
      .lean()
  }

  // Recherche dans les communautés
  if (!EN_PAUSE.has('communities') && (!type || type === 'communities')) {
    results.communities = await Community.find({
      isActive: true,
      $or: [
        { name: searchRegex },
        { description: searchRegex },
        { culture: searchRegex },
        { tags: { $in: [searchRegex] } },
      ],
    })
      .limit(Number(limit))
      .select('name description type culture image coverImage memberCount postCount tags')
      .lean()
  }

  // Recherche dans les quiz
  if (!EN_PAUSE.has('quizzes') && (!type || type === 'quizzes')) {
    results.quizzes = await Quiz.find({
      isActive: true,
      $or: [
        { title: searchRegex },
        { description: searchRegex },
        { tags: { $in: [searchRegex] } },
      ],
    })
      .limit(Number(limit))
      .select('title description difficulty totalPoints attempts averageScore tags slug')
      .lean()
  }

  if (!EN_PAUSE.has('sources') && (!type || type === 'sources')) {
    results.sources = await Source.find({
      isActive: true,
      $or: [
        { title: searchRegex },
        { author: searchRegex },
        { publisher: searchRegex },
        { description: searchRegex },
        { abstract: searchRegex },
        { keywords: { $in: [searchRegex] } },
        { relatedTopics: { $in: [searchRegex] } },
      ],
    })
      .populate('relatedCountries', 'nameFr id')
      .limit(Number(limit))
      .select('type title author publisher year url reliability description keywords relatedCountries')
      .lean()
  }

  if (!EN_PAUSE.has('contributions') && (!type || type === 'contributions')) {
    results.contributions = await Contribution.find({
      status: 'approved',
      visibility: 'public',
      $or: [
        { title: searchRegex },
        { content: searchRegex },
        { countryName: searchRegex },
        { language: searchRegex },
        { tags: { $in: [searchRegex] } },
      ],
    })
      .limit(Number(limit))
      .select('type title content countryName language tags createdAt')
      .lean()
  }

  res.json(results)
})

// GET /api/search/suggestions - Suggestions de recherche
export const getSearchSuggestions = catchAsync(async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : ''
  const limit = Math.min(Math.max(Number(req.query.limit) || 5, 1), 15)

  if (!q || q.trim().length < 2) {
    return res.json([])
  }

  const searchQuery = q.trim()
  const searchRegex = safeRegExp(searchQuery, { fold: true })

  const [products, blogs, events, figures, countries, proverbs, communities, quizzes, sources, contributions] = await Promise.all([
    [], // produits : en pause
    Blog.find({
      published: true,
      title: searchRegex,
    })
      .limit(Number(limit))
      .select('title slug')
      .lean(),
    TimelineEvent.find({
      title: searchRegex,
    })
      .limit(Number(limit))
      .select('title slug')
      .lean(),
    HistoricalFigure.find({
      $or: [
        { name: searchRegex },
        { nameNative: searchRegex },
      ],
    })
      .limit(Number(limit))
      .select('name nameNative slug')
      .lean(),
    Country.find({
      $or: [
        { nameFr: searchRegex },
        { capital: searchRegex },
      ],
    })
      .limit(Number(limit))
      .select('nameFr id capital')
      .lean(),
    Proverb.find({
      $or: [
        { text: searchRegex },
        { countryName: searchRegex },
        { tags: { $in: [searchRegex] } },
      ],
    })
      .limit(Number(limit))
      .select('text slug countryName')
      .lean(),
    [], // cercles : en pause
    [], // quiz : en pause
    Source.find({
      isActive: true,
      title: searchRegex,
    })
      .limit(Number(limit))
      .select('title slug')
      .lean(),
    Contribution.find({
      status: 'approved',
      visibility: 'public',
      title: searchRegex,
    })
      .limit(Number(limit))
      .select('title slug')
      .lean(),
  ])

  const suggestions = []
  
  products.forEach((p) => {
    suggestions.push({ type: 'product', text: p.name, id: p._id })
  })
  blogs.forEach((b) => {
    suggestions.push({ type: 'blog', text: b.title, id: b._id })
  })
  events.forEach((e) => {
    suggestions.push({ type: 'event', text: e.title, id: e._id })
  })
  figures.forEach((f) => {
    suggestions.push({ type: 'figure', text: f.name, id: f._id })
    if (f.nameNative && f.nameNative !== f.name) {
      suggestions.push({ type: 'figure', text: f.nameNative, id: f._id })
    }
  })
  countries.forEach((country) => {
    suggestions.push({ type: 'country', text: country.nameFr, id: country.id })
    if (country.capital && searchRegex.test(country.capital)) {
      suggestions.push({ type: 'country', text: country.capital, id: country.id })
    }
  })
  proverbs.forEach((proverb) => {
    suggestions.push({ type: 'proverb', text: proverb.text, id: proverb._id })
  })
  communities.forEach((community) => {
    suggestions.push({ type: 'community', text: community.name, id: community._id })
  })
  quizzes.forEach((quiz) => {
    suggestions.push({ type: 'quiz', text: quiz.title, id: quiz._id })
  })
  sources.forEach((source) => {
    suggestions.push({ type: 'source', text: source.title, id: source._id })
  })
  contributions.forEach((contribution) => {
    suggestions.push({ type: 'contribution', text: contribution.title, id: contribution._id })
  })

  // Les plus pertinentes d'abord : texte qui commence par la saisie, puis pays et personnalités
  const debut = safeRegExp(searchQuery, { fold: true, exact: false })
  const commencePar = new RegExp(`^${debut.source}`, 'i')
  const ordreType = ['country', 'figure', 'blog', 'event', 'proverb', 'source', 'contribution']
  const rang = (s) => (commencePar.test(s.text) ? 0 : 10) + Math.max(ordreType.indexOf(s.type), 0)
  const vues = new Set()
  const ordonnees = suggestions
    .sort((a, b) => rang(a) - rang(b))
    .filter((s) => (vues.has(s.text) ? false : vues.add(s.text)))
    .slice(0, Number(limit))

  res.json(ordonnees)
})
