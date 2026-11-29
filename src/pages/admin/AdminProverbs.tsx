import { useEffect, useMemo, useState } from 'react'
import { Card } from '../../components/Card/Card'
import { Button } from '../../components/Button/Button'
import { Input } from '../../components/Input/Input'
import { proverbService } from '../../services/api'
import { useNotifications } from '../../hooks/useNotifications'
import { useConfirmDialog } from '../../components/UX/ConfirmDialog'
import { CheckCircle, Edit, Plus, Search, Trash2 } from 'lucide-react'
import { ProvenanceFields } from './ProvenanceFields'
import { AudioField, type AudioValue } from './AudioField'
import { cleanSources, type Nature, type SourceRef } from '../../utils/provenance'
import './ProvenanceFields.css'

// Proverbes : relecture, communauté d'origine, variantes (autres langues, autres communautés),
// nature et sources. Les proverbes arrivent par la page Contribuer ; ils se relisent ici.

interface Variant {
  language: string
  text: string
  translation?: string
  community?: string
  country?: string
}

interface Proverb {
  _id: string
  text: string
  translation?: string
  explanation?: string
  language?: string
  countryName?: string
  category?: string
  community?: string
  source?: string
  isVerified?: boolean
  nature?: Nature | ''
  sources?: SourceRef[]
  variants?: Variant[]
  audio?: AudioValue
}

type Filter = 'tous' | 'a-relire' | 'sans-source' | 'sans-communaute'

const FILTERS: Array<[Filter, string]> = [
  ['tous', 'Tous'],
  ['a-relire', 'À relire'],
  ['sans-source', 'Sans source'],
  ['sans-communaute', 'Sans communauté'],
]

const CATEGORIES = ['Sagesse', 'Famille', 'Travail', 'Nature', 'Relations', 'Spiritualité', 'Autre']

const emptyVariant = (): Variant => ({ language: '', text: '', translation: '', community: '', country: '' })

const hasSource = (p: Proverb) => (p.sources?.length ?? 0) > 0 || Boolean(p.source && !/à contextualiser/i.test(p.source))

export const AdminProverbs = () => {
  const { success, showError } = useNotifications()
  const { confirm, Dialog } = useConfirmDialog()
  const [proverbs, setProverbs] = useState<Proverb[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>('tous')
  const [editing, setEditing] = useState<Proverb | null>(null)
  const [saving, setSaving] = useState(false)

  const load = async () => {
    try {
      setLoading(true)
      const response = await proverbService.getAll({ limit: 200, sort: 'countryName' })
      setProverbs(response.data?.data || [])
    } catch {
      showError('Impossible de charger les proverbes')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const counts = useMemo(
    () => ({
      tous: proverbs.length,
      'a-relire': proverbs.filter((p) => !p.isVerified).length,
      'sans-source': proverbs.filter((p) => !hasSource(p)).length,
      'sans-communaute': proverbs.filter((p) => !p.community).length,
    }),
    [proverbs]
  )

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    return proverbs.filter((p) => {
      if (filter === 'a-relire' && p.isVerified) return false
      if (filter === 'sans-source' && hasSource(p)) return false
      if (filter === 'sans-communaute' && p.community) return false
      if (!q) return true
      return [p.text, p.countryName, p.language, p.community].some((value) => value?.toLowerCase().includes(q))
    })
  }, [proverbs, filter, search])

  const set = (patch: Partial<Proverb>) => setEditing((current) => (current ? { ...current, ...patch } : current))
  const setVariant = (index: number, patch: Partial<Variant>) =>
    set({ variants: (editing?.variants ?? []).map((v, i) => (i === index ? { ...v, ...patch } : v)) })

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!editing) return
    if (editing.audio?.url && !editing.audio.credit?.trim()) {
      showError('Indiquez le crédit de l’enregistrement (qui parle, avec son accord).')
      return
    }
    setSaving(true)
    try {
      await proverbService.update(editing._id, {
        text: editing.text,
        translation: editing.translation ?? '',
        explanation: editing.explanation ?? '',
        language: editing.language ?? '',
        category: editing.category || 'Autre',
        community: editing.community ?? '',
        isVerified: Boolean(editing.isVerified),
        nature: editing.nature ?? '',
        sources: cleanSources(editing.sources ?? []),
        audio: editing.audio?.url ? editing.audio : { url: '', credit: '', language: '' },
        variants: (editing.variants ?? [])
          .map((v) => ({
            language: v.language.trim(),
            text: v.text.trim(),
            translation: (v.translation ?? '').trim(),
            community: (v.community ?? '').trim(),
            country: (v.country ?? '').trim(),
          }))
          .filter((v) => v.language && v.text),
      })
      success('Proverbe enregistré')
      setEditing(null)
      load()
    } catch (error: any) {
      showError(error.response?.data?.error || 'Erreur lors de l’enregistrement')
    } finally {
      setSaving(false)
    }
  }

  const remove = async (proverb: Proverb) => {
    const accepted = await confirm({
      title: 'Supprimer ce proverbe ?',
      message: `« ${proverb.text} » sera retiré du site.`,
      confirmLabel: 'Supprimer',
      tone: 'danger',
    })
    if (!accepted) return
    try {
      await proverbService.delete(proverb._id)
      success('Proverbe supprimé')
      load()
    } catch (error: any) {
      showError(error.response?.data?.error || 'Erreur lors de la suppression')
    }
  }

  return (
    <div className="admin-proverbs">
      <div className="admin-section-header">
        <div>
          <h2>Proverbes</h2>
          <p>Relecture, communauté d’origine, variantes et sources. Les nouveaux proverbes arrivent par la page Contribuer.</p>
        </div>
      </div>

      {editing && (
        <Card className="form-card">
          <h3>Modifier le proverbe</h3>
          <form onSubmit={save}>
            <div className="form-group">
              <label htmlFor="mba-pv-text">Proverbe *</label>
              <textarea id="mba-pv-text" className="form-textarea" rows={2} required value={editing.text} onChange={(e) => set({ text: e.target.value })} />
            </div>
            <div className="form-row">
              <div className="form-group">
                <label htmlFor="mba-pv-lang">Langue d’origine</label>
                <Input id="mba-pv-lang" value={editing.language ?? ''} onChange={(e) => set({ language: e.target.value })} placeholder="Mooré, wolof, swahili…" />
              </div>
              <div className="form-group">
                <label htmlFor="mba-pv-community">Communauté d’origine</label>
                <Input
                  id="mba-pv-community"
                  value={editing.community ?? ''}
                  onChange={(e) => set({ community: e.target.value })}
                  placeholder="Mossi, Peuls, Bamiléké…"
                />
              </div>
              <div className="form-group">
                <label htmlFor="mba-pv-cat">Thème</label>
                <select id="mba-pv-cat" className="form-select" value={editing.category || 'Autre'} onChange={(e) => set({ category: e.target.value })}>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="form-group">
              <label htmlFor="mba-pv-translation">Texte dans la langue d’origine ou traduction</label>
              <Input id="mba-pv-translation" value={editing.translation ?? ''} onChange={(e) => set({ translation: e.target.value })} />
            </div>
            <div className="form-group">
              <label htmlFor="mba-pv-explanation">Ce qu’il veut dire</label>
              <textarea
                id="mba-pv-explanation"
                className="form-textarea"
                rows={3}
                value={editing.explanation ?? ''}
                onChange={(e) => set({ explanation: e.target.value })}
              />
            </div>

            <fieldset className="mba-prov">
              <legend>Variantes</legend>
              <p className="mba-prov-hint">Le même proverbe dans une autre langue ou une autre communauté. Langue et texte sont obligatoires.</p>
              <ul className="mba-prov-sources">
                {(editing.variants ?? []).map((variant, index) => (
                  <li key={index} className="mba-pv-variant">
                    <input aria-label="Langue" placeholder="Langue *" value={variant.language} onChange={(e) => setVariant(index, { language: e.target.value })} />
                    <input aria-label="Texte" placeholder="Texte original *" value={variant.text} onChange={(e) => setVariant(index, { text: e.target.value })} />
                    <input
                      aria-label="Traduction"
                      placeholder="Traduction"
                      value={variant.translation ?? ''}
                      onChange={(e) => setVariant(index, { translation: e.target.value })}
                    />
                    <input
                      aria-label="Communauté"
                      placeholder="Communauté"
                      value={variant.community ?? ''}
                      onChange={(e) => setVariant(index, { community: e.target.value })}
                    />
                    <input aria-label="Pays" placeholder="Pays" value={variant.country ?? ''} onChange={(e) => setVariant(index, { country: e.target.value })} />
                    <button
                      type="button"
                      className="mba-prov-remove"
                      aria-label="Retirer cette variante"
                      onClick={() => set({ variants: (editing.variants ?? []).filter((_, i) => i !== index) })}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" className="mba-prov-add" onClick={() => set({ variants: [...(editing.variants ?? []), emptyVariant()] })}>
                <Plus size={16} aria-hidden="true" /> Ajouter une variante
              </button>
            </fieldset>

            <AudioField
              label="Le proverbe dit dans sa langue"
              hint="Un enregistrement court, avec l’accord de la personne qui parle. Il s’affiche sur la page du proverbe."
              value={editing.audio ?? {}}
              onChange={(audio) => set({ audio })}
              withLanguage
            />

            <ProvenanceFields
              nature={editing.nature ?? ''}
              onNature={(nature) => set({ nature })}
              defaultNature="tradition"
              sources={editing.sources ?? []}
              onSources={(sources) => set({ sources })}
            />
            {editing.source && <p className="mba-prov-hint">Origine notée à la contribution : {editing.source}</p>}

            <label className="form-checkbox">
              <input type="checkbox" checked={Boolean(editing.isVerified)} onChange={(e) => set({ isVerified: e.target.checked })} />
              Relu par l’équipe
            </label>

            <div className="form-actions">
              <Button type="submit" disabled={saving}>
                {saving ? 'Enregistrement…' : 'Enregistrer'}
              </Button>
              <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                Annuler
              </Button>
            </div>
          </form>
        </Card>
      )}

      <div className="mba-pv-filters" role="group" aria-label="Filtrer les proverbes">
        {FILTERS.map(([key, label]) => (
          <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
            {label} <span>{counts[key]}</span>
          </button>
        ))}
      </div>

      <div className="admin-search">
        <Search size={20} />
        <Input placeholder="Rechercher un proverbe, un pays, une langue…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      {loading ? (
        <div className="admin-loading">Chargement…</div>
      ) : (
        <div className="admin-table-container">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Proverbe</th>
                <th>Pays</th>
                <th>Langue · communauté</th>
                <th>Variantes</th>
                <th>Sources</th>
                <th>Relecture</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((proverb) => (
                <tr key={proverb._id}>
                  <td>« {proverb.text.replace(/^[«"\s]+|[»"\s]+$/g, '')} »</td>
                  <td>{proverb.countryName || '-'}</td>
                  <td>{[proverb.language, proverb.community].filter(Boolean).join(' · ') || '-'}</td>
                  <td>{proverb.variants?.length || '-'}</td>
                  <td>{hasSource(proverb) ? (proverb.sources?.length || 1) : '-'}</td>
                  <td>
                    {proverb.isVerified ? (
                      <span className="verified-badge">
                        <CheckCircle size={16} /> Relu
                      </span>
                    ) : (
                      <span className="not-verified">À relire</span>
                    )}
                  </td>
                  <td>
                    <div className="table-actions">
                      <Button
                        size="small"
                        variant="outline"
                        aria-label="Modifier"
                        onClick={() => {
                          setEditing({ ...proverb, sources: proverb.sources ?? [], variants: proverb.variants ?? [] })
                          window.scrollTo({ top: 0, behavior: 'smooth' })
                        }}
                      >
                        <Edit size={16} />
                      </Button>
                      <Button size="small" variant="outline" aria-label="Supprimer" onClick={() => remove(proverb)}>
                        <Trash2 size={16} />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {visible.length === 0 && (
            <div className="admin-empty">
              <p>Aucun proverbe ne correspond.</p>
            </div>
          )}
        </div>
      )}
      {Dialog}
    </div>
  )
}
