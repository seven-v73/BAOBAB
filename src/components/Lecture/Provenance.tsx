import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { sourceTypeLabel } from '../../utils/sources'
import { joinMeta } from '../../utils'
import { datingOf, NATURES, usableSources, type ProvenanceInfo } from '../../utils/provenance'

// Fiabilité documentaire d'un contenu : nature de l'information, date de mise à jour, sources.
// Natures et outils : src/utils/provenance.ts.

/** Ligne d'en-tête : nature, date, nombre de sources (lien vers le bloc complet) */
export const ProvenanceLine = ({ info }: { info: ProvenanceInfo }) => {
  const nature = NATURES[info.nature]
  const count = usableSources(info.sources).length
  const dating = datingOf(info)
  return (
    <p className="mrd-prov-line">
      <span className={`mrd-nature mrd-nature--${info.nature}`}>
        <nature.icon size={14} strokeWidth={1.8} aria-hidden="true" />
        {nature.label}
      </span>
      {dating && <span>{dating.short}</span>}
      <a href="#sources">{count > 0 ? `${count} source${count > 1 ? 's' : ''}` : 'Sources'}</a>
    </p>
  )
}

/** Bloc complet, en fin de contenu */
export const Provenance = ({ info }: { info: ProvenanceInfo }) => {
  const nature = NATURES[info.nature]
  const sources = usableSources(info.sources)
  const dating = datingOf(info)
  return (
    <section id="sources" className="mrd-provenance" aria-labelledby="mrd-provenance-titre">
      <h2 id="mrd-provenance-titre">Sources et mise à jour</h2>

      <div className="mrd-prov-card">
        <span className={`mrd-prov-picto mrd-nature--${info.nature}`} aria-hidden="true">
          <nature.icon size={20} strokeWidth={1.8} />
        </span>
        <div>
          <p className="mrd-kicker">Nature de l’information</p>
          <h3>{nature.label}</h3>
          <p>{nature.text}</p>
          <dl className="mrd-prov-facts">
            {info.community && (
              <div>
                <dt>Communauté d’origine</dt>
                <dd>{info.community}</dd>
              </div>
            )}
            {dating && (
              <div>
                <dt>{dating.label === 'Revu le' ? 'Dernière révision' : 'En ligne depuis le'}</dt>
                <dd>{dating.date}</dd>
              </div>
            )}
            <div>
              <dt>Relecture</dt>
              <dd>{info.reviewed ? 'Relu par l’équipe' : 'En attente de relecture'}</dd>
            </div>
          </dl>
        </div>
      </div>

      {sources.length > 0 ? (
        <div className="mrd-sources">
          <ul>
            {sources.map((source, index) => (
              <li key={`${source.title}-${index}`}>
                <span className="mrd-num">{index + 1}</span>
                <span className="mrd-source-text">
                  <p className="mrd-kicker">{joinMeta(sourceTypeLabel(source.type), source.publisher, source.year ? String(source.year) : '')}</p>
                  <p>
                    {source.url ? (
                      <a href={source.url} target="_blank" rel="noopener noreferrer nofollow">
                        {source.title || source.url}
                      </a>
                    ) : (
                      source.title
                    )}
                    {source.author && `, ${source.author}`}
                  </p>
                  {source.note && <p className="mrd-source-note">{source.note}</p>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="mrd-prov-empty">
          {info.nature === 'tradition'
            ? 'Ce contenu vient de la tradition orale : aucune source écrite n’est encore associée.'
            : 'Aucune source n’est encore citée pour ce contenu.'}
        </p>
      )}

      <Link to="/contribute" className="mrd-prov-action">
        Proposer une source ou signaler une erreur <ArrowRight size={16} strokeWidth={1.6} aria-hidden="true" />
      </Link>
    </section>
  )
}
