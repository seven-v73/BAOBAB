import { useEffect, useMemo, useRef, useState } from 'react'
import { Card } from '../../components/Card/Card'
import { Button } from '../../components/Button/Button'
import { Input } from '../../components/Input/Input'
import { cityService, uploadService } from '../../services/api'
import { useNotifications } from '../../hooks/useNotifications'
import { useConfirmDialog } from '../../components/UX/ConfirmDialog'
import { allAfricanCountries } from '../../data/allAfricanCountries'
import { normalize } from '../../utils/afrique'
import { CheckCircle, Edit, ImagePlus, Search, Trash2 } from 'lucide-react'
import { AudioField, type AudioValue } from './AudioField'
import './ProvenanceFields.css'

// Fiches de villes de la carte des pays : description et photos, publiées une à une.
// Les villes (nom, position) viennent de public/geo/pays/<code>.json ; ce que l'équipe saisit
// ici vit en base (modèle City, /api/cities) et passe devant le texte du fichier.

interface GeoCity {
  id: string
  name: string
  type: string
  capital?: boolean
  region?: string
  description?: string
}

interface CityImage {
  url: string
  caption?: string
  credit?: string
}

interface CityDoc {
  cityId: string
  name?: string
  description?: string
  images?: CityImage[]
  audio?: AudioValue
  published?: boolean
}

interface Draft {
  cityId: string
  geoName: string
  name: string
  description: string
  images: CityImage[]
  audio: AudioValue
  published: boolean
}

const COUNTRIES = [...allAfricanCountries].sort((a, b) => a.nameFr.localeCompare(b.nameFr, 'fr'))
const TYPE_LABELS: Record<string, string> = {
  capital: 'Capitale',
  economic: 'Économie',
  historic: 'Histoire',
  cultural: 'Culture',
  natural: 'Nature',
  port: 'Port',
  regional: 'Chef-lieu',
  city: 'Ville',
}

export const AdminVilles = () => {
  const { success, showError } = useNotifications()
  const { confirm, Dialog } = useConfirmDialog()
  const [country, setCountry] = useState('bf')
  const [cities, setCities] = useState<GeoCity[]>([])
  const [docs, setDocs] = useState<Record<string, CityDoc>>({})
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const current = useRef(country)

  const load = async (code: string) => {
    current.current = code
    setLoading(true)
    try {
      const [geo, saved] = await Promise.all([
        fetch(`/geo/pays/${code}.json`).then((r) => (r.ok ? r.json() : { cities: [] })),
        cityService.getByCountryAdmin(code).then((r) => (r.data?.data ?? []) as CityDoc[]),
      ])
      // Pays changé entre-temps : on ignore cette réponse
      if (current.current !== code) return
      setCities(geo.cities ?? [])
      setDocs(Object.fromEntries(saved.map((doc) => [doc.cityId, doc])))
    } catch {
      if (current.current === code) showError('Impossible de charger les villes de ce pays')
    } finally {
      if (current.current === code) setLoading(false)
    }
  }

  useEffect(() => {
    setDraft(null)
    load(country)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [country])

  const visible = useMemo(() => {
    // Sans accents ni majuscules : « segou » trouve Ségou
    const q = normalize(search.trim())
    const list = q ? cities.filter((c) => normalize(`${docs[c.id]?.name ?? ''} ${c.name} ${c.region ?? ''}`).includes(q)) : cities
    // Villes déjà travaillées d'abord, puis la capitale, puis l'ordre alphabétique
    return [...list].sort(
      (a, b) => Number(Boolean(docs[b.id])) - Number(Boolean(docs[a.id])) || Number(Boolean(b.capital)) - Number(Boolean(a.capital)) || a.name.localeCompare(b.name, 'fr')
    )
  }, [cities, docs, search])

  const published = Object.values(docs).filter((d) => d.published).length

  const open = (city: GeoCity) => {
    const doc = docs[city.id]
    setDraft({
      cityId: city.id,
      geoName: city.name,
      name: doc?.name ?? '',
      // Point de départ : le texte déjà rédigé pour la carte, à reprendre
      description: doc?.description ?? city.description ?? '',
      images: doc?.images ?? [],
      audio: doc?.audio?.url ? doc.audio : {},
      published: Boolean(doc?.published),
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const set = (patch: Partial<Draft>) => setDraft((current) => (current ? { ...current, ...patch } : current))

  const addImage = async (file?: File) => {
    if (!file || !draft) return
    setUploading(true)
    try {
      const response = await uploadService.uploadImage(file)
      const url = response.data?.url
      if (!url) throw new Error('url')
      set({ images: [...draft.images, { url, caption: '', credit: '' }] })
    } catch {
      showError('L’envoi de la photo a échoué')
    } finally {
      setUploading(false)
    }
  }

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!draft) return
    if (draft.published && draft.audio.url && !draft.audio.credit?.trim()) {
      showError('Indiquez le crédit de l’ambiance sonore avant de publier.')
      return
    }
    if (draft.published && draft.images.some((image) => !image.credit?.trim())) {
      showError('Chaque photo publiée doit avoir son crédit (auteur, licence).')
      return
    }
    setSaving(true)
    try {
      await cityService.save(country, draft.cityId, {
        name: draft.name.trim() && draft.name.trim() !== draft.geoName ? draft.name.trim() : '',
        description: draft.description.trim(),
        images: draft.images.filter((image) => image.url),
        audio: draft.audio.url ? { url: draft.audio.url, credit: draft.audio.credit ?? '' } : { url: '', credit: '' },
        published: draft.published,
      })
      success(draft.published ? 'Ville publiée sur la carte' : 'Brouillon enregistré')
      setDraft(null)
      load(country)
    } catch (error: any) {
      showError(error.response?.data?.error || 'Erreur lors de l’enregistrement')
    } finally {
      setSaving(false)
    }
  }

  const remove = async (cityId: string, name: string) => {
    const accepted = await confirm({
      title: `Retirer la fiche de ${name} ?`,
      message: 'La description et les photos saisies ici seront supprimées. La ville reste sur la carte.',
      confirmLabel: 'Retirer',
      tone: 'danger',
    })
    if (!accepted) return
    try {
      await cityService.remove(country, cityId)
      success('Fiche retirée')
      setDraft(null)
      load(country)
    } catch (error: any) {
      showError(error.response?.data?.error || 'Erreur lors de la suppression')
    }
  }

  return (
    <div className="admin-villes">
      <div className="admin-section-header">
        <div>
          <h2>Villes</h2>
          <p>Description et photos des villes de la carte de chaque pays. Rien n’apparaît sur le site avant publication.</p>
        </div>
        <select className="form-select" aria-label="Pays" value={country} onChange={(event) => setCountry(event.target.value)}>
          {COUNTRIES.map((c) => (
            <option key={c.id} value={c.id.toLowerCase()}>
              {c.nameFr}
            </option>
          ))}
        </select>
      </div>

      {draft && (
        <Card className="form-card">
          <h3>{draft.geoName}</h3>
          <form onSubmit={save}>
            <div className="form-group">
              <label htmlFor="mba-ville-nom">Nom affiché</label>
              <Input id="mba-ville-nom" value={draft.name} placeholder={draft.geoName} onChange={(e) => set({ name: e.target.value })} />
              <p className="mba-prov-hint">À remplir seulement pour corriger le nom de la carte (orthographe, nom en usage).</p>
            </div>
            <div className="form-group">
              <label htmlFor="mba-ville-desc">Présentation</label>
              <textarea
                id="mba-ville-desc"
                className="form-textarea"
                rows={5}
                value={draft.description}
                onChange={(e) => set({ description: e.target.value })}
                placeholder="Ce qui fait la ville : son histoire, ses savoir-faire, ses lieux."
              />
            </div>

            <fieldset className="mba-prov">
              <legend>Photos</legend>
              <p className="mba-prov-hint">Photos libres de droits ou dont vous avez l’autorisation. Le crédit (auteur, licence) est obligatoire pour publier.</p>
              <ul className="mba-prov-sources">
                {draft.images.map((image, index) => (
                  <li key={`${image.url}-${index}`} className="mba-ville-photo">
                    <img src={image.url} alt="" />
                    <input
                      aria-label="Légende"
                      placeholder="Légende"
                      value={image.caption ?? ''}
                      onChange={(e) => set({ images: draft.images.map((im, i) => (i === index ? { ...im, caption: e.target.value } : im)) })}
                    />
                    <input
                      aria-label="Crédit"
                      placeholder="Crédit : auteur, licence *"
                      value={image.credit ?? ''}
                      onChange={(e) => set({ images: draft.images.map((im, i) => (i === index ? { ...im, credit: e.target.value } : im)) })}
                    />
                    <button
                      type="button"
                      className="mba-prov-remove"
                      aria-label="Retirer cette photo"
                      onClick={() => set({ images: draft.images.filter((_, i) => i !== index) })}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
              <label className="mba-prov-add">
                <ImagePlus size={16} aria-hidden="true" /> {uploading ? 'Envoi…' : 'Ajouter une photo'}
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  disabled={uploading}
                  onChange={(e) => {
                    addImage(e.target.files?.[0])
                    e.target.value = ''
                  }}
                />
              </label>
            </fieldset>

            <AudioField
              label="Ambiance sonore"
              hint="Un son de la ville (marché, port, musique de rue…), enregistré par vous ou avec l’accord de son auteur."
              value={draft.audio}
              onChange={(audio) => set({ audio })}
            />

            <label className="form-checkbox">
              <input type="checkbox" checked={draft.published} onChange={(e) => set({ published: e.target.checked })} />
              Publier sur la carte du pays
            </label>

            <div className="form-actions">
              <Button type="submit" disabled={saving || uploading}>
                {saving ? 'Enregistrement…' : 'Enregistrer'}
              </Button>
              <Button type="button" variant="outline" onClick={() => setDraft(null)}>
                Annuler
              </Button>
              {docs[draft.cityId] && (
                <Button type="button" variant="outline" onClick={() => remove(draft.cityId, draft.geoName)}>
                  <Trash2 size={16} /> Retirer la fiche
                </Button>
              )}
            </div>
          </form>
        </Card>
      )}

      <p className="mba-prov-hint">
        {cities.length} villes sur la carte · {Object.keys(docs).length} fiches commencées · {published} publiées
      </p>

      <div className="admin-search">
        <Search size={20} />
        <Input placeholder="Rechercher une ville ou une région…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      {loading ? (
        <div className="admin-loading">Chargement…</div>
      ) : (
        <div className="admin-table-container">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Ville</th>
                <th>Type</th>
                <th>Région</th>
                <th>Photos</th>
                <th>État</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((city) => {
                const doc = docs[city.id]
                return (
                  <tr key={city.id}>
                    <td>{doc?.name || city.name}</td>
                    <td>{TYPE_LABELS[city.type] ?? 'Ville'}</td>
                    <td>{city.region || '-'}</td>
                    <td>{doc?.images?.length || '-'}</td>
                    <td>
                      {doc?.published ? (
                        <span className="verified-badge">
                          <CheckCircle size={16} /> Publiée
                        </span>
                      ) : doc ? (
                        <span className="not-verified">Brouillon</span>
                      ) : (
                        <span className="not-verified">{city.description ? 'Texte de la carte' : 'À présenter'}</span>
                      )}
                    </td>
                    <td>
                      <div className="table-actions">
                        <Button size="small" variant="outline" aria-label={`Modifier ${city.name}`} onClick={() => open(city)}>
                          <Edit size={16} />
                        </Button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {Dialog}
    </div>
  )
}
