import mongoose from 'mongoose'
import { slugPlugin } from '../utils/slug.js'
import { natureField, revisedAtField, sourceRefSchema } from './provenance.js'

// Parcours narratif : un récit qui voyage de lieu en lieu sur la carte de l'Afrique
// (« Sur les pas de Mansa Musa », « La route du sel »). Chaque étape relie un lieu, une époque
// et des contenus de la plateforme. Rien n'est visible tant que le statut n'est pas « publie ».

const lienSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['figure', 'event', 'story', 'proverb', 'blog', 'fiche', 'country'], required: true },
    // Identifiant, slug ou code (pays) du contenu lié
    ref: { type: String, required: true, trim: true, maxlength: 120 },
    titre: { type: String, default: '', trim: true, maxlength: 200 },
  },
  { _id: false }
)

const etapeSchema = new mongoose.Schema(
  {
    lieu: { type: String, required: true, trim: true, maxlength: 120 },
    // Pays (ISO) et ville de la carte des pays, quand l'étape est en Afrique
    pays: { type: String, default: '', uppercase: true, trim: true, match: /^([A-Z]{2})?$/ },
    ville: { type: String, default: '', lowercase: true, trim: true, maxlength: 80 },
    lat: { type: Number, required: true, min: -90, max: 90 },
    lon: { type: Number, required: true, min: -180, max: 180 },
    periode: { type: String, default: '', trim: true, maxlength: 60 },
    titre: { type: String, required: true, trim: true, maxlength: 160 },
    texte: { type: String, required: true, trim: true, maxlength: 3000 },
    image: { url: { type: String, default: '' }, credit: { type: String, default: '' } },
    liens: { type: [lienSchema], default: [] },
  },
  { _id: false }
)

const parcoursSchema = new mongoose.Schema(
  {
    titre: { type: String, required: true, trim: true, maxlength: 160 },
    sousTitre: { type: String, default: '', trim: true, maxlength: 240 },
    intro: { type: String, default: '', trim: true, maxlength: 3000 },
    couverture: { url: { type: String, default: '' }, credit: { type: String, default: '' } },
    duree: { type: Number, default: 10, min: 1, max: 240 }, // minutes de lecture
    etapes: { type: [etapeSchema], default: [], validate: (v) => v.length <= 30 },
    nature: natureField,
    sources: { type: [sourceRefSchema], default: [] },
    statut: { type: String, enum: ['brouillon', 'publie'], default: 'brouillon', index: true },
    ordre: { type: Number, default: 0 },
    revisedAt: revisedAtField,
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
)

parcoursSchema.plugin(slugPlugin, { source: 'titre' })

export default mongoose.model('Parcours', parcoursSchema)
