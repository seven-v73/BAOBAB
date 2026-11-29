import { BookOpenCheck, MessageCircle, PenLine, Quote } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

// Fiabilité documentaire : natures de l'information (mêmes valeurs que le serveur,
// server/src/models/provenance.js), dates et sources.

export type Nature = 'fait' | 'tradition' | 'interpretation' | 'temoignage'

export interface SourceRef {
  type?: string
  title?: string
  author?: string
  publisher?: string
  year?: number | string | null
  url?: string
  note?: string
}

export interface ProvenanceInfo {
  nature: Nature
  sources?: SourceRef[]
  /** Dernière révision par l'équipe (ISO) ; à défaut, la date de mise en ligne est affichée */
  revisedAt?: string | null
  /** Mise en ligne (ISO) */
  createdAt?: string
  /** Relu par l'équipe */
  reviewed?: boolean
  /** Communauté d'origine (proverbes, traditions) */
  community?: string
}

export const NATURES: Record<Nature, { label: string; text: string; icon: LucideIcon }> = {
  fait: {
    label: 'Fait documenté',
    text: 'Dates, lieux et personnes établis à partir des sources citées ci-dessous.',
    icon: BookOpenCheck,
  },
  tradition: {
    label: 'Tradition orale',
    text: 'Transmis de génération en génération. Présenté avec son contexte et sa communauté, sans prétendre à une version unique.',
    icon: MessageCircle,
  },
  interpretation: {
    label: 'Récit et interprétation',
    text: 'Une lecture appuyée sur des faits : elle propose un regard, que d’autres sources peuvent nuancer.',
    icon: PenLine,
  },
  temoignage: {
    label: 'Témoignage',
    text: 'Un point de vue personnel, publié tel que son auteur l’a partagé.',
    icon: Quote,
  },
}

const NATURE_KEYS = Object.keys(NATURES) as Nature[]

/** Nature enregistrée sur le contenu si elle est valide, sinon celle de son type */
export const natureOf = (value: unknown, fallback: Nature): Nature => (NATURE_KEYS.includes(value as Nature) ? (value as Nature) : fallback)

const dateFormat = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
export const formatUpdate = (iso?: string) => {
  if (!iso) return ''
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : dateFormat.format(date)
}

/** Sources lisibles : on écarte celles sans titre ni lien */
export const usableSources = (sources?: SourceRef[]) => (sources ?? []).filter((source) => source && (source.title || source.url))


/** « Revu le 12 novembre 2026 » si l'équipe a révisé le contenu, sinon « En ligne depuis le … » */
export const datingOf = (info: { revisedAt?: string | null; createdAt?: string }) => {
  const revised = formatUpdate(info.revisedAt ?? undefined)
  if (revised) return { label: 'Revu le', short: `Revu le ${revised}`, date: revised }
  const created = formatUpdate(info.createdAt)
  return created ? { label: 'En ligne depuis le', short: `En ligne depuis le ${created}`, date: created } : null
}

// ---------- Formulaires d'administration ----------

export const emptySource = (): SourceRef => ({ type: '', title: '', author: '', year: null, url: '' })

/** Sources prêtes à envoyer : titre obligatoire, année numérique, lien http(s) uniquement */
export const cleanSources = (sources: SourceRef[]) =>
  sources
    .map((source) => ({
      // Champs propres à un type de contenu (lien vers la bibliothèque de sources…) conservés
      ...source,
      type: source.type || '',
      title: (source.title || '').trim(),
      author: (source.author || '').trim(),
      year: source.year ? Number(source.year) || null : null,
      url: /^https?:\/\//.test((source.url || '').trim()) ? (source.url || '').trim() : '',
    }))
    .filter((source) => source.title)
