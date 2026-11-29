import { Link } from 'react-router-dom'
import { ArrowRight, Landmark, Map as MapIcon, MessageCircle, Users } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useConnexions, type Axe } from '../../hooks/useConnexions'
import { countryNameOf } from '../../utils/afrique'

// « Pour aller plus loin » : relie un contenu au reste de la plateforme selon ses quatre axes.
// Territoires (le pays, sa carte ville par ville), Histoire, Civilisations, Expressions.

const AXES: Array<{ key: Axe; label: string; icon: LucideIcon }> = [
  { key: 'histoire', label: 'Histoire', icon: Landmark },
  { key: 'civilisations', label: 'Civilisations', icon: Users },
  { key: 'expressions', label: 'Expressions', icon: MessageCircle },
]

const listeDePays = (names: string[]) => (names.length <= 1 ? names[0] ?? '' : `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}`)

export const Connexions = ({ codes, exclure }: { codes: string[]; exclure?: string }) => {
  const pays = codes.slice(0, 3).filter((code) => countryNameOf(code))
  const { connexions, total } = useConnexions(pays, { exclure, limite: 4 })
  if (pays.length === 0) return null
  const names = pays.map(countryNameOf)

  return (
    <section className="mrd-cx" aria-labelledby="mrd-cx-titre">
      <header>
        <p className="mrd-kicker">{names.join(' · ')}</p>
        <h2 id="mrd-cx-titre">Pour aller plus loin</h2>
        <p>Des lieux aux personnes, des dates aux paroles : ce qui relie ce contenu au reste de MonBaobab.</p>
      </header>
      <div className="mrd-cx-grid">
        <div className="mrd-cx-col">
          <p className="mrd-cx-axe">
            <MapIcon size={16} strokeWidth={1.8} aria-hidden="true" /> Territoires
          </p>
          <ul>
            {pays.map((code) => (
              <li key={code}>
                <Link to={`/country/${code.toLowerCase()}`} className="mrd-cx-link">
                  <span className="mrd-kicker">Pays</span>
                  <strong>{countryNameOf(code)}</strong>
                </Link>
              </li>
            ))}
            {pays.map((code) => (
              <li key={`carte-${code}`}>
                <Link to={`/country/${code.toLowerCase()}#carte`} className="mrd-cx-link">
                  <span className="mrd-kicker">Carte</span>
                  <strong>{countryNameOf(code)}, ville par ville</strong>
                </Link>
              </li>
            ))}
          </ul>
        </div>
        {AXES.filter((axe) => connexions[axe.key].length > 0).map((axe) => (
          <div key={axe.key} className="mrd-cx-col">
            <p className="mrd-cx-axe">
              <axe.icon size={16} strokeWidth={1.8} aria-hidden="true" /> {axe.label}
            </p>
            <ul>
              {connexions[axe.key].slice(0, 4).map((item) => (
                <li key={item.key}>
                  <Link to={item.to} className="mrd-cx-link">
                    <span className="mrd-kicker">{item.kind}</span>
                    <strong>{item.title}</strong>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {total === 0 && (
        <p className="mrd-cx-empty">
          D’autres récits, dates et personnalités sur {listeDePays(names)} sont en préparation.{' '}
          <Link to="/contribute">
            Proposer un contenu <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </p>
      )}
    </section>
  )
}
