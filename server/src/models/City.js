import mongoose from 'mongoose'

// Ce que l'équipe ajoute à une ville de la carte d'un pays : description, photos.
// La position et le nom viennent des fichiers générés (public/geo/pays/<code>.json, script
// scripts/generer-cartes-pays.mjs) ; une ville est retrouvée par son code pays et son identifiant
// (« abidjan », « bobo-dioulasso »…). Rien n'est publié tant que `published` reste faux.
const imageSchema = new mongoose.Schema(
  {
    url: { type: String, required: true, trim: true },
    caption: { type: String, default: '', trim: true },
    credit: { type: String, default: '', trim: true },
  },
  { _id: false }
)

const citySchema = new mongoose.Schema(
  {
    country: { type: String, required: true, uppercase: true, trim: true, match: /^[A-Z]{2}$/ },
    cityId: { type: String, required: true, lowercase: true, trim: true, match: /^[a-z0-9-]{1,80}$/ },
    name: { type: String, default: '', trim: true },
    description: { type: String, default: '', trim: true, maxlength: 4000 },
    images: { type: [imageSchema], default: [] },
    // Ambiance sonore (marché, port, musique…), droits vérifiés
    audio: {
      url: { type: String, default: '', trim: true, maxlength: 600 },
      credit: { type: String, default: '', trim: true, maxlength: 200 },
    },
    published: { type: Boolean, default: false },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
)

citySchema.index({ country: 1, cityId: 1 }, { unique: true })

export default mongoose.model('City', citySchema)
