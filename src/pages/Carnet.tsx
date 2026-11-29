import { useEffect, useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Award, Shuffle } from 'lucide-react'
import { Layout } from '../components/Layout/Layout'
import { AfricaRelief } from '../components/AfricaRelief/AfricaRelief'
import { allAfricanCountries } from '../data/allAfricanCountries'
import { CAPITAL_COORDS, projectOnAfrica } from '../data/africaGeo'
import { useSeo } from '../seo/useSeo'
import { REGION_COLORS, REGION_LABELS, regionOfCode, type Region } from '../utils/afrique'
import { effacerCarnet, loadCityIndex, readCarnet, surprise, cityPath, type Carnet as CarnetData, type CityEntry } from '../utils/decouverte'
import '../components/Decouverte/Decouverte.css'

// Carnet de découvertes : les pays, villes et contenus déjà parcourus, gardés dans ce navigateur.

const REGIONS = Object.keys(REGION_LABELS) as Region[]
const COUNTRIES = allAfricanCountries.map((c) => ({ code: c.id.toUpperCase(), name: c.nameFr, region: regionOfCode(c.id) }))

const BADGES = (c: { pays: number; villes: number; contenus: number; regions: number }) => [
  { id: 'premiers-pas', label: 'Premiers pas', text: 'Un premier pays ouvert.', ok: c.pays >= 1 },
  { id: 'cinq-regions', label: 'Cinq horizons', text: 'Au moins un pays dans chaque région.', ok: c.regions >= 5 },
  { id: 'vingt-pays', label: 'Grand voyage', text: 'Vingt pays parcourus.', ok: c.pays >= 20 },
  { id: 'continent', label: 'Tout le continent', text: 'Les 55 pays et territoires.', ok: c.pays >= 55 },
  { id: 'villes', label: 'Arpenteur de villes', text: 'Dix villes ouvertes sur les cartes.', ok: c.villes >= 10 },
  { id: 'lecteur', label: 'Lecteur curieux', text: 'Vingt récits, dates, personnalités ou proverbes lus.', ok: c.contenus >= 20 },
]

export const Carnet = () => {
  const navigate = useNavigate()
  const [carnet, setCarnet] = useState<CarnetData>(readCarnet)
  const [cities, setCities] = useState<CityEntry[]>([])

  useSeo({ path: '/carnet', title: 'Mon carnet de découvertes', description: 'Les pays, villes et récits d’Afrique que vous avez déjà parcourus sur MonBaobab.', noindex: true })

  useEffect(() => {
    const refresh = () => setCarnet(readCarnet())
    window.addEventListener('mb:carnet', refresh)
    window.addEventListener('storage', refresh)
    loadCityIndex().then(setCities)
    return () => {
      window.removeEventListener('mb:carnet', refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])

  const visited = useMemo(() => new Set(Object.keys(carnet.pays)), [carnet])
  const perRegion = REGIONS.map((region) => {
    const all = COUNTRIES.filter((c) => c.region === region)
    return { region, total: all.length, seen: all.filter((c) => visited.has(c.code)).length }
  })
  const villes = Object.entries(carnet.villes)
    .sort((a, b) => b[1] - a[1])
    .map(([key]) => {
      const [c, id] = key.split('/')
      return cities.find((city) => city.c === c && city.id === id)
    })
    .filter(Boolean) as CityEntry[]
  const counts = {
    pays: visited.size,
    villes: Object.keys(carnet.villes).length,
    contenus: Object.keys(carnet.contenus).length,
    regions: perRegion.filter((r) => r.seen > 0).length,
  }
  const badges = BADGES(counts)
  // Une suggestion par région (autre que la dernière parcourue), tirée parmi les pays pas encore ouverts
  const next = REGIONS.filter((r) => r !== carnet.derniereRegion)
    .map((r) => {
      const pool = COUNTRIES.filter((c) => c.region === r && !visited.has(c.code))
      return pool[(new Date().getDate() + pool.length) % Math.max(pool.length, 1)]
    })
    .filter(Boolean) as typeof COUNTRIES

  return (
    <Layout>
      <div className="mbd-carnet">
        <header className="mbd-jeu-head">
          <p className="mbd-kicker">Mon carnet</p>
          <h1>Mes découvertes</h1>
          <p>Les pays, villes et récits que vous avez parcourus. Le carnet est gardé dans ce navigateur, sans compte.</p>
        </header>

        <div className="mbd-carnet-grid">
          <div className="mbd-carnet-map">
            <AfricaRelief id="mbd-carnet-carte">
              {COUNTRIES.map((c) => {
                const coords = CAPITAL_COORDS[c.code]
                if (!coords) return null
                const { x, y } = projectOnAfrica(coords)
                const seen = visited.has(c.code)
                return (
                  <Link key={c.code} to={`/country/${c.code.toLowerCase()}`}>
                    <title>{`${c.name}${seen ? ' · découvert' : ''}`}</title>
                    {seen ? (
                      <circle cx={x} cy={y} r="9" fill={c.region ? REGION_COLORS[c.region] : 'var(--brand-sauge)'} stroke="var(--brand-blanc)" strokeWidth="3" />
                    ) : (
                      <circle cx={x} cy={y} r="5" fill="var(--brand-creme)" stroke="var(--brand-sauge)" strokeWidth="1.6" />
                    )}
                  </Link>
                )
              })}
            </AfricaRelief>
          </div>

          <div className="mbd-carnet-side">
            <dl className="mbd-carnet-stats">
              <div>
                <dt>Pays</dt>
                <dd>
                  {counts.pays}
                  <small> / {COUNTRIES.length}</small>
                </dd>
              </div>
              <div>
                <dt>Villes</dt>
                <dd>{counts.villes}</dd>
              </div>
              <div>
                <dt>Lectures</dt>
                <dd>{counts.contenus}</dd>
              </div>
            </dl>

            <ul className="mbd-carnet-regions">
              {perRegion.map((r) => (
                <li key={r.region} style={{ '--mbd-region': REGION_COLORS[r.region] } as CSSProperties}>
                  <span>{REGION_LABELS[r.region]}</span>
                  <span className="mbd-bar" aria-hidden="true">
                    <i style={{ width: `${(r.seen / r.total) * 100}%` }} />
                  </span>
                  <span>
                    {r.seen} / {r.total}
                  </span>
                </li>
              ))}
            </ul>

            <div className="mbd-actions">
              <button type="button" className="mbd-btn" onClick={async () => navigate(await surprise())}>
                <Shuffle size={18} aria-hidden="true" /> Surprends-moi
              </button>
              <Link to="/jeu" className="mbd-link">
                Jouer à « Devine le pays »
              </Link>
            </div>
          </div>
        </div>

        <section className="mbd-carnet-section">
          <h2>Badges</h2>
          <ul className="mbd-badges">
            {badges.map((b) => (
              <li key={b.id} data-ok={b.ok || undefined}>
                <Award size={22} aria-hidden="true" />
                <strong>{b.label}</strong>
                <span>{b.text}</span>
              </li>
            ))}
          </ul>
        </section>

        {next.length > 0 && (
          <section className="mbd-carnet-section">
            <h2>Et maintenant, ailleurs ?</h2>
            <ul className="mbd-chips">
              {next.map((c) => (
                <li key={c.code}>
                  <Link to={`/country/${c.code.toLowerCase()}`} style={{ '--mbd-region': c.region ? REGION_COLORS[c.region] : 'var(--brand-sauge)' } as CSSProperties}>
                    <i aria-hidden="true" />
                    {c.name} <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {villes.length > 0 && (
          <section className="mbd-carnet-section">
            <h2>Villes ouvertes</h2>
            <ul className="mbd-chips">
              {villes.slice(0, 24).map((v) => (
                <li key={`${v.c}-${v.id}`}>
                  <Link to={cityPath(v)}>{v.n}</Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {counts.pays + counts.villes + counts.contenus > 0 && (
          <p className="mbd-carnet-reset">
            <button
              type="button"
              onClick={() => {
                if (window.confirm('Effacer votre carnet de découvertes ? Cette action est définitive.')) effacerCarnet()
              }}
            >
              Effacer mon carnet
            </button>
          </p>
        )}
      </div>
    </Layout>
  )
}
