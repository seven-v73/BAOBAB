import { useEffect, useState } from 'react'
import { connexionService } from '../services/api'
import { lienContenu } from '../utils/liens'
import { formatHistoricalDate } from '../utils/afrique'
import { joinMeta } from '../utils'
import { FICHE_TYPE_LABELS } from '../components/Fiches/FichesPubliees'

// Connaissance connectée : ce qui touche un territoire, rangé selon les axes de la plateforme
// (Histoire, Civilisations, Expressions ; les Territoires sont le point de départ). Source :
// GET /api/connexions (server/src/controllers/connexionController.js).

export type Axe = 'histoire' | 'civilisations' | 'expressions'

export interface Connexion {
  key: string
  kind: string
  title: string
  text?: string
  to: string
}

export type Connexions = Record<Axe, Connexion[]>

const EMPTY: Connexions = { histoire: [], civilisations: [], expressions: [] }

const toConnexion = (item: any): Connexion | null => {
  switch (item.type) {
    case 'figure':
      return { key: `figure-${item._id}`, kind: 'Personnalité', title: item.name, text: item.shortBiography, to: lienContenu('figures', item) }
    case 'event':
      return { key: `event-${item._id}`, kind: joinMeta('Date', formatHistoricalDate(item.date)), title: item.title, text: item.shortDescription, to: lienContenu('timeline', item) }
    case 'story':
      return { key: `story-${item._id}`, kind: 'Histoire', title: item.title, text: item.subtitle || item.description, to: lienContenu('stories', item) }
    case 'blog':
      return { key: `blog-${item._id}`, kind: item.kind === 'temoignage' ? 'Témoignage' : 'Article', title: item.title, text: item.excerpt, to: lienContenu('blog', item) }
    case 'proverb':
      return {
        key: `proverb-${item._id}`,
        kind: joinMeta('Proverbe', item.language && String(item.language).toLowerCase(), item.community),
        title: `« ${String(item.text).replace(/^[«"\s]+|[»"\s]+$/g, '')} »`,
        to: lienContenu('proverbs', item),
      }
    case 'fiche':
      return { key: `fiche-${item.ficheId}`, kind: joinMeta(FICHE_TYPE_LABELS[item.type] || 'Fiche', item.periode), title: item.titre, text: item.description, to: `/fiche/${item.ficheId}` }
    default:
      return null
  }
}

/**
 * Contenus liés à un ou plusieurs pays, ou à un lieu précis (ville) d'un pays.
 * `exclure` : le contenu affiché (« figure:<id> »), pour ne pas se suggérer lui-même.
 */
export const useConnexions = (codes: string[], { lieu, exclure, limite }: { lieu?: string; exclure?: string; limite?: number } = {}) => {
  const [data, setData] = useState<Connexions>(EMPTY)
  const [loading, setLoading] = useState(false)
  const pays = codes.slice(0, 4).join(',')

  useEffect(() => {
    if (!pays) {
      setData(EMPTY)
      return
    }
    let cancelled = false
    setLoading(true)
    connexionService
      .get({ pays, ...(lieu ? { lieu } : {}), ...(exclure ? { exclure } : {}), ...(limite ? { limite } : {}) })
      .then((response) => {
        if (cancelled) return
        const raw = response.data?.data ?? {}
        const pick = (axe: Axe) => ((raw[axe] ?? []) as unknown[]).map(toConnexion).filter(Boolean) as Connexion[]
        setData({ histoire: pick('histoire'), civilisations: pick('civilisations'), expressions: pick('expressions') })
      })
      .catch(() => !cancelled && setData(EMPTY))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [pays, lieu, exclure, limite])

  return { connexions: data, loading, total: data.histoire.length + data.civilisations.length + data.expressions.length }
}
