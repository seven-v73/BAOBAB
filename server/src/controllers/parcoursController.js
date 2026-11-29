import mongoose from 'mongoose'
import Parcours from '../models/Parcours.js'
import HistoricalFigure from '../models/HistoricalFigure.js'
import TimelineEvent from '../models/TimelineEvent.js'
import Story from '../models/Story.js'
import Proverb from '../models/Proverb.js'
import Blog from '../models/Blog.js'
import Fiche from '../models/Fiche.js'
import { catchAsync, AppError } from '../utils/errorHandler.js'
import { COUNTRY_NAMES } from '../utils/pays.js'
import logger from '../utils/logger.js'

// Parcours narratifs : lecture publique des parcours publiés, édition par l'équipe.

const LIST_FIELDS = 'titre slug sousTitre couverture duree etapes.lieu etapes.pays etapes.lat etapes.lon etapes.periode ordre'
const EDITABLE = ['titre', 'sousTitre', 'intro', 'couverture', 'duree', 'etapes', 'nature', 'sources', 'statut', 'ordre']

const byIdOrSlug = (Model, ref, extra = {}) =>
  Model.findOne({ ...(mongoose.isValidObjectId(ref) ? { _id: ref } : { slug: String(ref).toLowerCase() }), ...extra })

// Contenu lié à une étape → titre et adresse à jour (un lien vers un contenu retiré disparaît)
const resolveLien = async (lien) => {
  const ref = String(lien.ref || '')
  const make = (title, to, kind) => ({ type: lien.type, titre: title, to, kind })
  switch (lien.type) {
    case 'figure': {
      const d = await byIdOrSlug(HistoricalFigure, ref, { isActive: true }).select('name slug').lean()
      return d && make(d.name, `/figures/${d.slug || d._id}`, 'Personnalité')
    }
    case 'event': {
      const d = await byIdOrSlug(TimelineEvent, ref, { isActive: true }).select('title slug').lean()
      return d && make(d.title, `/timeline/${d.slug || d._id}`, 'Date')
    }
    case 'story': {
      const d = await byIdOrSlug(Story, ref, { published: true }).select('title slug').lean()
      return d && make(d.title, `/stories/${d.slug || d._id}`, 'Histoire')
    }
    case 'proverb': {
      const d = await byIdOrSlug(Proverb, ref).select('text slug').lean()
      return d && make(`« ${String(d.text).replace(/^[«"\s]+|[»"\s]+$/g, '')} »`, `/proverbs/${d.slug || d._id}`, 'Proverbe')
    }
    case 'blog': {
      const d = await byIdOrSlug(Blog, ref, { published: true }).select('title slug').lean()
      return d && make(d.title, `/blog/${d.slug || d._id}`, 'Article')
    }
    case 'fiche': {
      const d = await Fiche.findOne({ ficheId: ref, statut: 'publie' }).select('titre ficheId').lean()
      return d && make(d.titre, `/fiche/${d.ficheId}`, 'Fiche')
    }
    case 'country': {
      const code = ref.toUpperCase()
      return COUNTRY_NAMES[code] ? make(COUNTRY_NAMES[code], `/country/${code.toLowerCase()}`, 'Pays') : null
    }
    default:
      return null
  }
}

// ---------- Public ----------

export const listParcours = catchAsync(async (req, res) => {
  const parcours = await Parcours.find({ statut: 'publie' }).select(LIST_FIELDS).sort({ ordre: 1, createdAt: -1 }).lean()
  res.set('Cache-Control', 'public, max-age=300')
  res.json({ success: true, data: parcours })
})

export const getParcours = catchAsync(async (req, res) => {
  const parcours = await byIdOrSlug(Parcours, req.params.slug, { statut: 'publie' }).lean()
  if (!parcours) throw new AppError('Parcours introuvable', 404)
  for (const etape of parcours.etapes) etape.liens = (await Promise.all((etape.liens || []).map(resolveLien))).filter(Boolean)
  res.set('Cache-Control', 'public, max-age=300')
  res.json({ success: true, data: parcours })
})

// ---------- Équipe ----------

export const listParcoursAdmin = catchAsync(async (req, res) => {
  const parcours = await Parcours.find({}).sort({ ordre: 1, createdAt: -1 }).lean()
  res.json({ success: true, data: parcours })
})

/** Aperçu d'un brouillon par l'équipe, liens résolus comme sur le site */
export const getParcoursAdmin = catchAsync(async (req, res) => {
  const parcours = await byIdOrSlug(Parcours, req.params.id).lean()
  if (!parcours) throw new AppError('Parcours introuvable', 404)
  for (const etape of parcours.etapes) etape.liensResolus = (await Promise.all((etape.liens || []).map(resolveLien))).filter(Boolean)
  res.json({ success: true, data: parcours })
})

const pick = (body) => Object.fromEntries(Object.entries(body || {}).filter(([key]) => EDITABLE.includes(key)))

export const createParcours = catchAsync(async (req, res) => {
  const parcours = new Parcours({ ...pick(req.body), updatedBy: req.user?.id })
  await parcours.save()
  logger.info(`Parcours créé : ${parcours.slug} par ${req.user?.email}`)
  res.status(201).json({ success: true, data: parcours })
})

export const updateParcours = catchAsync(async (req, res) => {
  const parcours = await Parcours.findById(req.params.id)
  if (!parcours) throw new AppError('Parcours introuvable', 404)
  Object.assign(parcours, pick(req.body), { updatedBy: req.user?.id, revisedAt: new Date() })
  await parcours.save()
  res.json({ success: true, data: parcours })
})

export const deleteParcours = catchAsync(async (req, res) => {
  const result = await Parcours.deleteOne({ _id: req.params.id })
  if (result.deletedCount === 0) throw new AppError('Parcours introuvable', 404)
  res.json({ success: true })
})
