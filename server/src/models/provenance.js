// Fiabilité documentaire, partagée par tous les contenus (récits, proverbes, dates, personnalités,
// dossiers, articles) : nature de l'information et sources citées.
//
// nature : distingue ce qui est établi de ce qui est transmis ou interprété.
//   fait           : fait documenté (dates, lieux, personnes), appuyé sur des sources ;
//   tradition      : tradition orale, présentée avec son contexte et sa communauté ;
//   interpretation : récit ou analyse, une lecture appuyée sur des faits ;
//   temoignage     : point de vue personnel, publié tel que son auteur l'a partagé.
// Vide = valeur par défaut du type de contenu (fait pour une date, tradition pour un proverbe…).
import mongoose from 'mongoose'

export const NATURES = ['fait', 'tradition', 'interpretation', 'temoignage']

export const natureField = { type: String, enum: [...NATURES, ''], default: '' }

export const sourceRefSchema = new mongoose.Schema(
  {
    type: { type: String, default: '', trim: true, maxlength: 40 },
    title: { type: String, required: true, trim: true, maxlength: 300 },
    author: { type: String, default: '', trim: true, maxlength: 200 },
    year: { type: Number, default: null },
    url: { type: String, default: '', trim: true, maxlength: 600 },
  },
  { _id: false }
)

// Date de la dernière révision du contenu par l'équipe. Distincte de updatedAt, que les compteurs
// (vues, « j'aime ») faisaient bouger : le site affiche revisedAt, ou à défaut la date de création.
export const revisedAtField = { type: Date, default: null }
