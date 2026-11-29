import { useEffect, useState } from 'react'
import { Card } from '../../components/Card/Card'
import { Button } from '../../components/Button/Button'
import { Input } from '../../components/Input/Input'
import { parcoursService } from '../../services/api'
import { useNotifications } from '../../hooks/useNotifications'
import { useConfirmDialog } from '../../components/UX/ConfirmDialog'
import { allAfricanCountries } from '../../data/allAfricanCountries'
import { ArrowDown, ArrowUp, CheckCircle, Edit, Eye, Plus, Trash2 } from 'lucide-react'
import { ProvenanceFields } from './ProvenanceFields'
import { cleanSources, type Nature, type SourceRef } from '../../utils/provenance'
import './ProvenanceFields.css'

// Parcours narratifs : écrire un récit qui voyage de lieu en lieu, le prévisualiser, le publier.

interface Lien {
  type: string
  ref: string
  titre?: string
}

interface Etape {
  lieu: string
  pays: string
  ville: string
  lat: number | ''
  lon: number | ''
  periode: string
  titre: string
  texte: string
  liens: Lien[]
}

interface Parcours {
  _id?: string
  slug?: string
  titre: string
  sousTitre: string
  intro: string
  duree: number
  statut: 'brouillon' | 'publie'
  nature: Nature | ''
  sources: SourceRef[]
  etapes: Etape[]
}

const COUNTRIES = [...allAfricanCountries].sort((a, b) => a.nameFr.localeCompare(b.nameFr, 'fr'))
const emptyEtape = (): Etape => ({ lieu: '', pays: '', ville: '', lat: '', lon: '', periode: '', titre: '', texte: '', liens: [] })
const emptyParcours = (): Parcours => ({ titre: '', sousTitre: '', intro: '', duree: 8, statut: 'brouillon', nature: '', sources: [], etapes: [emptyEtape(), emptyEtape()] })

// Adresse d'un contenu du site → lien d'étape (« /figures/mansa-musa » → personnalité)
const SECTIONS: Record<string, string> = { figures: 'figure', timeline: 'event', stories: 'story', proverbs: 'proverb', blog: 'blog', fiche: 'fiche', country: 'country' }
const TYPE_LABELS: Record<string, string> = { figure: 'Personnalité', event: 'Date', story: 'Histoire', proverb: 'Proverbe', blog: 'Article', fiche: 'Fiche', country: 'Pays' }
const lienDepuisAdresse = (adresse: string): Lien | null => {
  const match = adresse.trim().replace(/^https?:\/\/[^/]+/, '').match(/^\/(figures|timeline|stories|proverbs|blog|fiche|country)\/([^/?#]+)/)
  return match ? { type: SECTIONS[match[1]], ref: decodeURIComponent(match[2]) } : null
}

const villesCache = new Map<string, Promise<Array<{ id: string; name: string; lat: number; lon: number }>>>()
const villesDe = (code: string) => {
  if (!villesCache.has(code))
    villesCache.set(
      code,
      fetch(`/geo/pays/${code.toLowerCase()}.json`)
        .then((r) => (r.ok ? r.json() : { cities: [] }))
        .then((geo) => geo.cities ?? [])
        .catch(() => [])
    )
  return villesCache.get(code)!
}

const EtapeForm = ({ etape, index, total, onChange, onMove, onRemove }: {
  etape: Etape
  index: number
  total: number
  onChange: (etape: Etape) => void
  onMove: (delta: number) => void
  onRemove: () => void
}) => {
  const [villes, setVilles] = useState<Array<{ id: string; name: string; lat: number; lon: number }>>([])
  const [adresse, setAdresse] = useState('')
  useEffect(() => {
    if (etape.pays) villesDe(etape.pays).then(setVilles)
    else setVilles([])
  }, [etape.pays])

  const set = (patch: Partial<Etape>) => onChange({ ...etape, ...patch })
  const choisirVille = (id: string) => {
    const ville = villes.find((v) => v.id === id)
    set(ville ? { ville: id, lat: ville.lat, lon: ville.lon, lieu: etape.lieu || ville.name } : { ville: '' })
  }
  const ajouterLien = () => {
    const lien = lienDepuisAdresse(adresse)
    if (lien) {
      set({ liens: [...etape.liens, lien] })
      setAdresse('')
    }
  }

  return (
    <fieldset className="mba-prov mba-etape">
      <legend>
        Étape {index + 1}
        <span className="mba-etape-tools">
          <button type="button" aria-label="Monter" disabled={index === 0} onClick={() => onMove(-1)}>
            <ArrowUp size={15} />
          </button>
          <button type="button" aria-label="Descendre" disabled={index === total - 1} onClick={() => onMove(1)}>
            <ArrowDown size={15} />
          </button>
          <button type="button" aria-label="Retirer l’étape" onClick={onRemove}>
            <Trash2 size={15} />
          </button>
        </span>
      </legend>
      <div className="form-row">
        <div className="form-group">
          <label>Pays</label>
          <select className="form-select" value={etape.pays} onChange={(e) => set({ pays: e.target.value, ville: '' })}>
            <option value="">Hors Afrique (saisir les coordonnées)</option>
            {COUNTRIES.map((c) => (
              <option key={c.id} value={c.id.toUpperCase()}>
                {c.nameFr}
              </option>
            ))}
          </select>
        </div>
        {etape.pays && (
          <div className="form-group">
            <label>Ville de la carte</label>
            <select className="form-select" value={etape.ville} onChange={(e) => choisirVille(e.target.value)}>
              <option value="">Autre lieu (coordonnées à saisir)</option>
              {villes.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="form-group">
          <label>Lieu affiché *</label>
          <Input value={etape.lieu} onChange={(e) => set({ lieu: e.target.value })} placeholder="Tombouctou" required />
        </div>
      </div>
      <div className="form-row">
        <div className="form-group">
          <label>Latitude *</label>
          <Input type="number" step="0.01" value={etape.lat} onChange={(e) => set({ lat: e.target.value === '' ? '' : Number(e.target.value) })} required />
        </div>
        <div className="form-group">
          <label>Longitude *</label>
          <Input type="number" step="0.01" value={etape.lon} onChange={(e) => set({ lon: e.target.value === '' ? '' : Number(e.target.value) })} required />
        </div>
        <div className="form-group">
          <label>Époque</label>
          <Input value={etape.periode} onChange={(e) => set({ periode: e.target.value })} placeholder="Vers 1327" />
        </div>
      </div>
      <div className="form-group">
        <label>Titre de l’étape *</label>
        <Input value={etape.titre} onChange={(e) => set({ titre: e.target.value })} required />
      </div>
      <div className="form-group">
        <label>Récit *</label>
        <textarea className="form-textarea" rows={4} value={etape.texte} onChange={(e) => set({ texte: e.target.value })} required />
      </div>
      <div className="form-group">
        <label>Contenus liés</label>
        <ul className="mba-liens">
          {etape.liens.map((lien, i) => (
            <li key={`${lien.type}-${lien.ref}`}>
              <span>{TYPE_LABELS[lien.type] ?? lien.type}</span> {lien.titre || lien.ref}
              <button type="button" className="mba-prov-remove" aria-label="Retirer ce lien" onClick={() => set({ liens: etape.liens.filter((_, j) => j !== i) })}>
                <Trash2 size={14} />
              </button>
            </li>
          ))}
        </ul>
        <div className="mba-lien-add">
          <input
            value={adresse}
            onChange={(e) => setAdresse(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), ajouterLien())}
            placeholder="Coller l’adresse d’un contenu du site : /figures/mansa-musa, /country/ml…"
          />
          <button type="button" className="mba-prov-add" disabled={!lienDepuisAdresse(adresse)} onClick={ajouterLien}>
            <Plus size={15} /> Lier
          </button>
        </div>
      </div>
    </fieldset>
  )
}

export const AdminParcours = () => {
  const { success, showError } = useNotifications()
  const { confirm, Dialog } = useConfirmDialog()
  const [list, setList] = useState<Parcours[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<Parcours | null>(null)
  const [saving, setSaving] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      setList((await parcoursService.getAllAdmin()).data?.data ?? [])
    } catch {
      showError('Impossible de charger les parcours')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const set = (patch: Partial<Parcours>) => setEditing((current) => (current ? { ...current, ...patch } : current))
  const setEtape = (index: number, etape: Etape) => set({ etapes: editing!.etapes.map((e, i) => (i === index ? etape : e)) })
  const moveEtape = (index: number, delta: number) => {
    const etapes = [...editing!.etapes]
    ;[etapes[index], etapes[index + delta]] = [etapes[index + delta], etapes[index]]
    set({ etapes })
  }

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!editing) return
    if (editing.etapes.length < 2) return showError('Un parcours compte au moins deux étapes.')
    if (editing.etapes.some((e) => e.lat === '' || e.lon === '')) return showError('Chaque étape a besoin d’une position (choisissez une ville ou saisissez les coordonnées).')
    if (editing.statut === 'publie' && cleanSources(editing.sources).length === 0) return showError('Ajoutez au moins une source avant de publier.')
    setSaving(true)
    try {
      const payload = {
        ...editing,
        sources: cleanSources(editing.sources),
        etapes: editing.etapes.map(({ liens, ...e }) => ({ ...e, liens: liens.map(({ type, ref }) => ({ type, ref })) })),
      }
      if (editing._id) await parcoursService.update(editing._id, payload)
      else await parcoursService.create(payload)
      success(editing.statut === 'publie' ? 'Parcours publié' : 'Brouillon enregistré')
      setEditing(null)
      load()
    } catch (error: any) {
      showError(error.response?.data?.error || 'Erreur lors de l’enregistrement')
    } finally {
      setSaving(false)
    }
  }

  const open = async (p: Parcours) => {
    try {
      const { data } = await parcoursService.getAdmin(p._id!)
      const full = data.data
      setEditing({
        ...emptyParcours(),
        ...full,
        nature: full.nature ?? '',
        etapes: full.etapes.map((e: any) => ({
          ...emptyEtape(),
          ...e,
          // Titre à jour des contenus liés, pour s'y retrouver
          liens: (e.liens ?? []).map((l: Lien, i: number) => ({ ...l, titre: e.liensResolus?.[i]?.titre })),
        })),
      })
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch {
      showError('Impossible d’ouvrir ce parcours')
    }
  }

  const remove = async (p: Parcours) => {
    const accepted = await confirm({ title: `Supprimer « ${p.titre} » ?`, message: 'Le parcours et ses étapes seront supprimés.', confirmLabel: 'Supprimer', tone: 'danger' })
    if (!accepted) return
    try {
      await parcoursService.remove(p._id!)
      success('Parcours supprimé')
      load()
    } catch {
      showError('Erreur lors de la suppression')
    }
  }

  return (
    <div className="admin-parcours">
      <div className="admin-section-header">
        <div>
          <h2>Parcours</h2>
          <p>Des récits qui voyagent de lieu en lieu sur la carte. Un parcours reste en brouillon tant qu’il n’est pas publié.</p>
        </div>
        <Button onClick={() => setEditing(emptyParcours())}>
          <Plus size={20} /> Nouveau parcours
        </Button>
      </div>

      {editing && (
        <Card className="form-card">
          <h3>{editing._id ? 'Modifier le parcours' : 'Nouveau parcours'}</h3>
          <form onSubmit={save}>
            <div className="form-group">
              <label>Titre *</label>
              <Input value={editing.titre} onChange={(e) => set({ titre: e.target.value })} required placeholder="Sur les pas de…" />
            </div>
            <div className="form-group">
              <label>Sous-titre</label>
              <Input value={editing.sousTitre} onChange={(e) => set({ sousTitre: e.target.value })} />
            </div>
            <div className="form-group">
              <label>Introduction</label>
              <textarea className="form-textarea" rows={4} value={editing.intro} onChange={(e) => set({ intro: e.target.value })} />
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>Durée de lecture (min)</label>
                <Input type="number" min={1} value={editing.duree} onChange={(e) => set({ duree: Number(e.target.value) || 1 })} />
              </div>
              <div className="form-group">
                <label>Statut</label>
                <select className="form-select" value={editing.statut} onChange={(e) => set({ statut: e.target.value as Parcours['statut'] })}>
                  <option value="brouillon">Brouillon (invisible sur le site)</option>
                  <option value="publie">Publié</option>
                </select>
              </div>
            </div>

            {editing.etapes.map((etape, i) => (
              <EtapeForm
                key={i}
                etape={etape}
                index={i}
                total={editing.etapes.length}
                onChange={(next) => setEtape(i, next)}
                onMove={(delta) => moveEtape(i, delta)}
                onRemove={() => set({ etapes: editing.etapes.filter((_, j) => j !== i) })}
              />
            ))}
            <button type="button" className="mba-prov-add" onClick={() => set({ etapes: [...editing.etapes, emptyEtape()] })}>
              <Plus size={16} /> Ajouter une étape
            </button>

            <ProvenanceFields
              nature={editing.nature}
              onNature={(nature) => set({ nature })}
              defaultNature="interpretation"
              sources={editing.sources}
              onSources={(sources) => set({ sources })}
            />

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

      {loading ? (
        <div className="admin-loading">Chargement…</div>
      ) : (
        <div className="admin-table-container">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Parcours</th>
                <th>Étapes</th>
                <th>État</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {list.map((p) => (
                <tr key={p._id}>
                  <td>{p.titre}</td>
                  <td>{p.etapes.map((e) => e.lieu).join(' → ')}</td>
                  <td>
                    {p.statut === 'publie' ? (
                      <span className="verified-badge">
                        <CheckCircle size={16} /> Publié
                      </span>
                    ) : (
                      <span className="not-verified">Brouillon</span>
                    )}
                  </td>
                  <td>
                    <div className="table-actions">
                      <Button size="small" variant="outline" aria-label="Modifier" onClick={() => open(p)}>
                        <Edit size={16} />
                      </Button>
                      <a className="btn btn-outline btn-small" href={`/parcours/${p.slug}?apercu=1`} target="_blank" rel="noopener" aria-label="Aperçu">
                        <Eye size={16} />
                      </a>
                      <Button size="small" variant="outline" aria-label="Supprimer" onClick={() => remove(p)}>
                        <Trash2 size={16} />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {list.length === 0 && (
            <div className="admin-empty">
              <p>Aucun parcours pour l’instant.</p>
            </div>
          )}
        </div>
      )}
      {Dialog}
    </div>
  )
}
