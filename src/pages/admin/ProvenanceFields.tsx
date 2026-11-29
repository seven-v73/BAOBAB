import { Plus, Trash2 } from 'lucide-react'
import { emptySource, NATURES, type Nature, type SourceRef } from '../../utils/provenance'
import './ProvenanceFields.css'

// Fiabilité dans les formulaires d'administration : nature de l'information et sources citées.
// Partagé par les proverbes, la chronologie et les dossiers.

const SOURCE_TYPES: Array<[string, string]> = [
  ['', 'Type'],
  ['book', 'Livre'],
  ['article', 'Article'],
  ['document', 'Document'],
  ['archive', 'Archive'],
  ['testimony', 'Témoignage'],
  ['museum', 'Musée'],
  ['video', 'Audio et vidéo'],
  ['website', 'Site'],
]

interface ProvenanceFieldsProps {
  nature: Nature | ''
  onNature: (nature: Nature | '') => void
  /** Nature retenue quand le champ est vide (selon le type de contenu) */
  defaultNature: Nature
  sources?: SourceRef[]
  onSources?: (sources: SourceRef[]) => void
}

export const ProvenanceFields = ({ nature, onNature, defaultNature, sources, onSources }: ProvenanceFieldsProps) => {
  const update = (index: number, patch: Partial<SourceRef>) =>
    onSources?.((sources ?? []).map((source, i) => (i === index ? { ...source, ...patch } : source)))

  return (
    <fieldset className="mba-prov">
      <legend>Fiabilité</legend>
      <div className="form-group">
        <label htmlFor="mba-prov-nature">Nature de l’information</label>
        <select id="mba-prov-nature" className="form-select" value={nature} onChange={(event) => onNature(event.target.value as Nature | '')}>
          <option value="">Par défaut : {NATURES[defaultNature].label}</option>
          {(Object.keys(NATURES) as Nature[]).map((key) => (
            <option key={key} value={key}>
              {NATURES[key].label}
            </option>
          ))}
        </select>
        <p className="mba-prov-hint">{NATURES[nature || defaultNature].text}</p>
      </div>

      {onSources && (
        <div className="form-group">
          <label>Sources citées</label>
          {(sources ?? []).length === 0 && <p className="mba-prov-hint">Aucune source pour l’instant.</p>}
          <ul className="mba-prov-sources">
            {(sources ?? []).map((source, index) => (
              <li key={index}>
                <input
                  aria-label="Titre de la source"
                  placeholder="Titre *"
                  value={source.title ?? ''}
                  onChange={(event) => update(index, { title: event.target.value })}
                />
                <input aria-label="Auteur" placeholder="Auteur" value={source.author ?? ''} onChange={(event) => update(index, { author: event.target.value })} />
                <input
                  aria-label="Année"
                  placeholder="Année"
                  inputMode="numeric"
                  value={source.year ?? ''}
                  onChange={(event) => update(index, { year: event.target.value.replace(/[^\d-]/g, '') })}
                />
                <select aria-label="Type de source" value={source.type ?? ''} onChange={(event) => update(index, { type: event.target.value })}>
                  {SOURCE_TYPES.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                <input
                  aria-label="Lien"
                  placeholder="https://…"
                  type="url"
                  value={source.url ?? ''}
                  onChange={(event) => update(index, { url: event.target.value })}
                />
                <button
                  type="button"
                  className="mba-prov-remove"
                  aria-label="Retirer cette source"
                  onClick={() => onSources((sources ?? []).filter((_, i) => i !== index))}
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="mba-prov-add" onClick={() => onSources([...(sources ?? []), emptySource()])}>
            <Plus size={16} aria-hidden="true" /> Ajouter une source
          </button>
        </div>
      )}
    </fieldset>
  )
}
