import mongoose from 'mongoose'
import { natureField, sourceRefSchema, revisedAtField } from './provenance.js'
import { slugPlugin } from '../utils/slug.js'

const proverbSchema = new mongoose.Schema({
  text: {
    type: String,
    required: true,
    trim: true,
    index: true,
  },
  translation: {
    type: String,
    default: '',
  },
  explanation: {
    type: String,
    required: true,
  },
  country: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Country',
    required: true,
    index: true,
  },
  countryName: {
    type: String,
    required: true,
    index: true,
  },
  language: {
    type: String,
    default: '',
    // Pas d'index pour éviter les conflits avec MongoDB Text Search
  },
  category: {
    type: String,
    enum: ['Sagesse', 'Famille', 'Travail', 'Nature', 'Relations', 'Spiritualité', 'Autre'],
    default: 'Sagesse',
    index: true,
  },
  tags: [{
    type: String,
    default: [],
  }],
  source: {
    type: String,
    default: '',
  },
  author: {
    type: String,
    default: '',
  },
  isVerified: {
    type: Boolean,
    default: false,
    index: true,
  },
  verifiedBy: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  }],
  views: {
    type: Number,
    default: 0,
  },
  likes: {
    type: Number,
    default: 0,
  },
  // Membres ayant aimé (un « j'aime » par compte) ; jamais renvoyé par défaut
  likedBy: {
    type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    default: [],
    select: false,
  },
  isFeatured: {
    type: Boolean,
    default: false,
    index: true,
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
  // Nature de l'information (voir provenance.js) ; vide = valeur par défaut du type
  nature: natureField,
  revisedAt: revisedAtField,
  // Sources citées
  sources: { type: [sourceRefSchema], default: [] },
  // Le proverbe dit dans sa langue (enregistrement d'un contributeur, droits vérifiés)
  audio: {
    url: { type: String, default: '', trim: true, maxlength: 600 },
    credit: { type: String, default: '', trim: true, maxlength: 200 },
    language: { type: String, default: '', trim: true, maxlength: 80 },
  },
  // Communauté d'origine (peuple, groupe) qui porte ce proverbe
  community: { type: String, default: '', trim: true, maxlength: 120 },
  // Le même proverbe dans d'autres langues ou d'autres communautés
  variants: {
    type: [
      new mongoose.Schema(
        {
          language: { type: String, required: true, trim: true, maxlength: 80 },
          text: { type: String, required: true, trim: true, maxlength: 600 },
          translation: { type: String, default: '', trim: true, maxlength: 600 },
          community: { type: String, default: '', trim: true, maxlength: 120 },
          country: { type: String, default: '', trim: true, maxlength: 80 },
        },
        { _id: false }
      ),
    ],
    default: [],
  },
}, {
  timestamps: true,
})

// Index pour recherche full-text (sans le champ language pour éviter les conflits avec MongoDB)
proverbSchema.index(
  { text: 'text', translation: 'text', explanation: 'text', tags: 'text' },
  { default_language: 'none', language_override: 'searchLanguage' }
)

// Index composés pour les requêtes fréquentes
proverbSchema.index({ country: 1, category: 1, isFeatured: 1 })
proverbSchema.index({ countryName: 1, isVerified: 1 })

// Adresse lisible (/proverbs/la-riviere-ne-se-moque-pas-de-la-source), attribuée à la création
proverbSchema.plugin(slugPlugin, { source: 'text' })

const Proverb = mongoose.model('Proverb', proverbSchema)

export default Proverb
