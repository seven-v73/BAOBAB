import { lienContenu } from '../utils/liens'
import { useEffect, useState } from 'react'
import type { CSSProperties, FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight, Search } from 'lucide-react'
import { Layout } from '../components/Layout/Layout'
import { TypeChips } from '../components/UX/TypeChips'
import { ficheService, searchService } from '../services/api'
import { joinMeta, listFrom } from '../utils'
import { FICHE_TYPE_LABELS } from '../components/Fiches/FichesPubliees'
import { findCountryCodes, formatHistoricalDate, placeOf, REGION_COLORS, type Place } from '../utils/afrique'
import './Rubriques.css'
import './SearchResults.css'

// Recherche, regroupée selon les rubriques de la refonte : Pays, Récits, Repères, Sources.
// Boutique, cercles et quiz sont en pause : leurs résultats ne sont pas proposés.

interface Hit {
  key: string
  kind: string
  title: string
  text?: string
  to: string
  place: Place
}

// Les quatre axes de la plateforme : des lieux aux peuples, de l'histoire aux paroles
const GROUPS = [
  { key: 'tout', label: 'Tout' },
  { key: 'territoires', label: 'Territoires' },
  { key: 'civilisations', label: 'Civilisations' },
  { key: 'histoire', label: 'Histoire' },
  { key: 'expressions', label: 'Expressions' },
  { key: 'sources', label: 'Sources' },
] as const
const AXE_TEXTS: Record<string, string> = {
  territoires: 'Pays, villes et sites',
  civilisations: 'Peuples, langues et traditions',
  histoire: 'Dates, personnalités et événements',
  expressions: 'Récits, articles, dossiers et proverbes',
  sources: 'Ouvrages, archives et sites cités',
}
type GroupKey = (typeof GROUPS)[number]['key']

// Villes de la carte des pays (index généré par scripts/generer-cartes-pays.mjs)
type CityEntry = { c: string; id: string; n: string; t: string; r?: string }
const CITY_TYPES: Record<string, string> = { capital: 'Capitale', economic: 'Économie', historic: 'Histoire', cultural: 'Culture', natural: 'Nature', port: 'Port', regional: 'Chef-lieu', city: 'Ville' }
let cityIndex: Promise<CityEntry[]> | null = null
const loadCities = (): Promise<CityEntry[]> => (cityIndex ??= fetch('/geo/villes.json').then((r) => (r.ok ? (r.json() as Promise<CityEntry[]>) : [])).catch(() => []))
const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const findCities = async (query: string): Promise<Hit[]> => {
  const q = fold(query.trim())
  if (q.length < 2) return []
  const all = await loadCities()
  return all
    .filter((city) => fold(city.n).includes(q))
    .sort((a, b) => Number(fold(b.n).startsWith(q)) - Number(fold(a.n).startsWith(q)) || Number(b.t === 'capital') - Number(a.t === 'capital'))
    .slice(0, 9)
    .map((city) => ({
      key: `ville-${city.c}-${city.id}`,
      kind: joinMeta('Ville', CITY_TYPES[city.t] ?? 'Ville'),
      title: city.n,
      text: city.r,
      to: `/country/${city.c.toLowerCase()}?ville=${city.id}#carte`,
      place: placeOf([city.c]),
    }))
}

// Fiches publiées de la base de connaissances
const ficheHit = (f: any): Hit => ({
  key: `fiche-${f.ficheId}`,
  kind: joinMeta(FICHE_TYPE_LABELS[f.type] || 'Fiche', f.periode),
  title: f.titre,
  text: f.description,
  to: `/fiche/${f.ficheId}`,
  place: placeOf([f.pays]),
})

const toHits = (data: any, fiches: any[] = [], cities: Hit[] = []): Record<Exclude<GroupKey, 'tout'>, Hit[]> => {
  const list = (key: string) => (Array.isArray(data?.[key]) ? data[key] : [])
  const fichesOf = (...types: string[]) => fiches.filter((f) => types.includes(f.type)).map(ficheHit)
  return {
    territoires: [
      ...list('countries').map((c: any) => ({
        key: `country-${c.id}`,
        kind: 'Pays',
        title: c.nameFr || c.name,
        text: joinMeta(c.capital, c.region || c.subregion),
        to: `/country/${String(c.id).toLowerCase()}`,
        place: placeOf([String(c.id).toUpperCase()]),
      })),
      ...cities,
      ...fichesOf('pays', 'site'),
    ],
    civilisations: fichesOf('peuple', 'langue', 'tradition'),
    histoire: [
      ...list('events').map((e: any) => ({
        key: `event-${e._id}`,
        kind: joinMeta('Date', formatHistoricalDate(e.date)),
        title: e.title,
        text: e.shortDescription,
        to: lienContenu('timeline', e),
        place: placeOf(findCountryCodes(e.location?.region, e.title)),
      })),
      ...list('figures').map((f: any) => ({
        key: `figure-${f._id}`,
        kind: 'Personnalité',
        title: f.name,
        text: f.shortBiography,
        to: lienContenu('figures', f),
        place: placeOf(findCountryCodes(f.birthPlace?.location, f.shortBiography)),
      })),
      ...fichesOf('personnalite', 'evenement'),
    ],
    expressions: [
      ...list('stories').map((s: any) => ({
        key: `story-${s._id}`,
        kind: 'Histoire',
        title: s.title,
        text: s.subtitle || s.description,
        to: lienContenu('stories', s),
        place: placeOf(findCountryCodes(s.tags, s.title)),
      })),
      ...list('blogs').map((b: any) => ({
        key: `blog-${b._id}`,
        kind: b.kind === 'temoignage' ? 'Témoignage' : 'Article',
        title: b.title,
        text: b.excerpt,
        to: lienContenu('blog', b),
        place: placeOf([...new Set([b.country && String(b.country).toUpperCase(), ...findCountryCodes(b.title, b.tags)].filter(Boolean) as string[])]),
      })),
      ...list('collections').map((c: any) => ({
        key: `collection-${c._id}`,
        kind: 'Dossier',
        title: c.title,
        text: c.shortDescription,
        to: lienContenu('collections', c),
        place: placeOf(findCountryCodes(c.tags, c.title)),
      })),
      ...list('proverbs').map((p: any) => ({
        key: `proverb-${p._id}`,
        kind: joinMeta('Proverbe', p.language && p.language.toLowerCase()),
        title: `« ${p.text} »`,
        to: lienContenu('proverbs', p),
        place: placeOf(findCountryCodes(p.countryName)),
      })),
      ...fichesOf('oeuvre', 'proverbe'),
    ],
    sources: list('sources').map((s: any) => ({
      key: `source-${s._id}`,
      kind: joinMeta('Source', s.reliability && `fiabilité ${s.reliability}/5`),
      title: s.title,
      text: joinMeta(s.author, s.publisher, s.year),
      to: '/sources',
      place: placeOf([]),
    })),
  }
}

export const SearchResults = () => {
  const [searchParams, setSearchParams] = useSearchParams()
  const query = searchParams.get('q') || ''
  const [draft, setDraft] = useState(query)
  const [group, setGroup] = useState<GroupKey>('tout')
  const [hits, setHits] = useState<ReturnType<typeof toHits> | null>(null)
  const [status, setStatus] = useState<'idle' | 'chargement' | 'pret' | 'erreur'>('idle')

  useEffect(() => setDraft(query), [query])

  useEffect(() => {
    if (!query.trim()) {
      setHits(null)
      setStatus('idle')
      return
    }
    let cancelled = false
    setStatus('chargement')
    Promise.all([
      searchService.search({ q: query, limit: 12 }),
      ficheService.getAll({ q: query, limit: 24 }).then((r) => listFrom(r.data, 'fiches')).catch(() => []),
      findCities(query),
    ])
      .then(([response, fiches, cities]) => {
        if (cancelled) return
        setHits(toHits(response.data, fiches, cities))
        setStatus('pret')
      })
      .catch(() => !cancelled && setStatus('erreur'))
    return () => {
      cancelled = true
    }
  }, [query])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const next = draft.trim()
    if (next) setSearchParams({ q: next })
  }

  const keys = GROUPS.map((g) => g.key).filter((k) => k !== 'tout') as Array<Exclude<GroupKey, 'tout'>>
  const counts: Partial<Record<GroupKey, number>> = hits
    ? { tout: keys.reduce((n, k) => n + hits[k].length, 0), ...Object.fromEntries(keys.map((k) => [k, hits[k].length])) }
    : {}
  const sections = hits
    ? (GROUPS.filter((g) => g.key !== 'tout' && (group === 'tout' || group === g.key)) as Array<{ key: Exclude<GroupKey, 'tout'>; label: string }>).filter((g) => hits[g.key].length > 0)
    : []

  return (
    <Layout fullWidth>
      <div className="mse">
        <header className="mse-intro">
          <h1>{query ? <>Résultats pour « {query} »</> : 'Rechercher sur MonBaobab'}</h1>
          <form className="mse-form" onSubmit={submit} role="search">
            <Search size={18} strokeWidth={1.6} aria-hidden="true" />
            <input type="search" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Un pays, une ville, une personnalité, un proverbe…" aria-label="Rechercher" />
            <button type="submit" className="mbr-button">
              Rechercher
            </button>
          </form>
        </header>

        {hits && (counts.tout ?? 0) > 0 && (
          <div className="mse-filters">
            <TypeChips label="Rubrique" options={GROUPS} counts={counts} active={group} onChange={setGroup} />
          </div>
        )}

        {status === 'chargement' && <p className="mse-state">Recherche en cours…</p>}
        {status === 'erreur' && <p className="mse-state">La recherche n’a pas abouti. Vérifiez votre connexion, puis réessayez.</p>}
        {status === 'pret' && counts.tout === 0 && (
          <p className="mse-state">
            Aucun résultat pour « {query} ». Essayez un nom de pays, une personnalité ou un thème, ou <Link to="/contribute">proposez un contenu</Link>.
          </p>
        )}

        {sections.map((section) => (
          <section key={section.key} className="mse-section">
            <h2>
              {section.label} <span>{hits![section.key].length}</span>
            </h2>
            <p className="mse-axe-text">{AXE_TEXTS[section.key]}</p>
            <ul className="mse-grid">
              {hits![section.key].map((hit) => (
                <li key={hit.key}>
                  <Link to={hit.to} className="mse-card" style={{ '--mse-region': hit.place.region ? REGION_COLORS[hit.place.region] : 'var(--brand-sauge)' } as CSSProperties}>
                    <span className="mse-kicker">{hit.kind}</span>
                    <strong>{hit.title}</strong>
                    {hit.text && <span className="mse-text">{hit.text}</span>}
                    <span className="mse-place">
                      <i aria-hidden="true" />
                      {hit.place.pays}
                    </span>
                    <ArrowRight className="mse-arrow" size={18} strokeWidth={1.6} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Layout>
  )
}
