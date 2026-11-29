import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import gsap from 'gsap'
import { ArrowRight, Minus, Plus, Search, Share2, Volume2, X } from 'lucide-react'
import { cityService, decouverteService } from '../../services/api'
import { useConnexions } from '../../hooks/useConnexions'
import { noterVisite } from '../../utils/decouverte'
import { getCountryById } from '../../data/allAfricanCountries'
import './CountryMap.css'

// Carte d'un pays dans le style de la carte de l'Afrique (accueil, Explorer) : territoire vert forêt,
// courbes de niveau, contour sauge ; voisins en filigrane. Données : public/geo/pays/<code>.json,
// générées par scripts/generer-cartes-pays.mjs. Descriptions et photos ajoutées par l'équipe :
// /api/cities/<code> (modèle City), prioritaires sur celles du fichier.

export interface MapCity {
  id: string
  name: string
  x: number
  y: number
  lat: number
  lon: number
  type: string
  capital?: boolean
  population?: number
  region?: string
  description?: string
  highlight?: string
  images?: Array<{ url: string; caption?: string; credit?: string }>
  audio?: { url?: string; credit?: string }
}

interface CountryGeo {
  code: string
  viewBox: string
  country: string
  neighbours: Array<{ code: string | null; d: string }>
  cities: MapCity[]
}

const CITY_TYPES: Record<string, string> = {
  capital: 'Capitale',
  economic: 'Économie',
  historic: 'Histoire',
  cultural: 'Culture',
  natural: 'Nature',
  port: 'Port',
  regional: 'Chef-lieu',
  city: 'Ville',
}

const ZOOMS = [1, 1.8, 3]
const LABEL_FONT = 13 // px à l'écran

const compact = new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 })
const normalize = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

const parseViewBox = (viewBox: string) => {
  const [x, y, w, h] = viewBox.split(' ').map(Number)
  return { x, y, w, h }
}

interface CountryMapProps {
  code: string
  countryName: string
  selectedId: string
  onSelect: (id: string) => void
  /** Couleur du territoire sur la carte de l'Afrique (fiches enrichies), pour la ville choisie */
  accent?: string
}

export const CountryMap = ({ code, countryName, selectedId, onSelect, accent = 'var(--brand-sauge)' }: CountryMapProps) => {
  const navigate = useNavigate()
  const [geo, setGeo] = useState<CountryGeo | null>(null)
  const [failed, setFailed] = useState(false)
  const [extras, setExtras] = useState<Record<string, Partial<MapCity>>>({})
  const [zoom, setZoom] = useState(0)
  const [query, setQuery] = useState('')
  const [pxPerUnit, setPxPerUnit] = useState(0.7)
  const svgRef = useRef<SVGSVGElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const lower = code.toLowerCase()
  const clipId = `mbcm-clip-${lower}`

  // Contour et villes du pays
  useEffect(() => {
    let cancelled = false
    setGeo(null)
    setFailed(false)
    setZoom(0)
    fetch(`/geo/pays/${lower}.json`)
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then((data: CountryGeo) => !cancelled && setGeo(data))
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
  }, [lower])

  // Descriptions et photos publiées par l'équipe (facultatives : la carte s'affiche sans)
  useEffect(() => {
    let cancelled = false
    setExtras({})
    cityService
      .getByCountry(lower)
      .then((response) => {
        if (cancelled) return
        const list: Array<{ cityId: string; name?: string; description?: string; images?: MapCity['images']; audio?: MapCity['audio'] }> = response.data?.data ?? []
        setExtras(
          Object.fromEntries(
            list.map((city) => [
              city.cityId,
              {
                ...(city.name ? { name: city.name } : {}),
                ...(city.description ? { description: city.description } : {}),
                ...(city.images?.length ? { images: city.images } : {}),
                ...(city.audio?.url ? { audio: city.audio } : {}),
              },
            ])
          )
        )
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [lower])

  const view = useMemo(() => (geo ? parseViewBox(geo.viewBox) : null), [geo])
  const cities = useMemo(() => (geo?.cities ?? []).map((city) => ({ ...city, ...extras[city.id] })), [geo, extras])
  const selected = cities.find((city) => city.id === selectedId)
  // Contenus qui nomment la ville choisie (dates, personnalités, récits, proverbes…)
  const { connexions: autourDeLaVille } = useConnexions(selected ? [code.toUpperCase()] : [], { lieu: selected?.name, limite: 3 })
  const liesALaVille = [...autourDeLaVille.histoire, ...autourDeLaVille.expressions, ...autourDeLaVille.civilisations].slice(0, 5)

  // Échelle réelle (px par unité du viewBox), pour garder des repères et étiquettes de taille fixe à l'écran
  useLayoutEffect(() => {
    const svg = svgRef.current
    if (!svg || !view) return
    const measure = () => {
      const { width, height } = svg.getBoundingClientRect()
      if (width > 0) setPxPerUnit(Math.min(width / view.w, height / view.h) * ZOOMS[zoom])
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(svg)
    return () => observer.disconnect()
  }, [view, zoom])

  // Zoom : le cadre se resserre autour de la ville choisie (ou du centre du pays)
  useEffect(() => {
    if (!view || !svgRef.current) return
    const scale = ZOOMS[zoom]
    const w = view.w / scale
    const h = view.h / scale
    const center = selected && zoom > 0 ? { x: selected.x, y: selected.y } : { x: view.x + view.w / 2, y: view.y + view.h / 2 }
    const x = Math.min(Math.max(center.x - w / 2, view.x), view.x + view.w - w)
    const y = Math.min(Math.max(center.y - h / 2, view.y), view.y + view.h - h)
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    gsap.to(svgRef.current, { attr: { viewBox: `${x} ${y} ${w} ${h}` }, duration: reduce ? 0 : 0.6, ease: 'power3.out' })
  }, [zoom, selected, view])

  // Carnet de découvertes : ville ouverte
  useEffect(() => {
    if (selected) noterVisite({ pays: [code.toUpperCase()], ville: `${code.toUpperCase()}/${selected.id}` })
  }, [selected, code])

  // Ville choisie ailleurs (liste « Lieux à situer ») : on la fait défiler dans la liste
  useEffect(() => {
    if (!selectedId || !listRef.current) return
    const item = listRef.current.querySelector<HTMLElement>(`[data-city="${selectedId}"]`)
    item?.scrollIntoView({ block: 'nearest' })
  }, [selectedId])

  const u = (px: number) => px / pxPerUnit // px à l'écran → unités du viewBox

  // Étiquettes : capitale, lieux décrits puis villes les plus peuplées, sans chevauchement
  const labelled = useMemo(() => {
    const boxes: Array<[number, number, number, number]> = []
    const shown = new Set<string>()
    const max = [9, 18, 40][zoom]
    for (const city of cities) {
      if (shown.size >= max) break
      const isSelected = city.id === selectedId
      const w = (city.name.length * LABEL_FONT * 0.58 + 8) / pxPerUnit
      const h = (LABEL_FONT + 6) / pxPerUnit
      const box: [number, number, number, number] = [city.x - w / 2, city.y - h - 10 / pxPerUnit, w, h]
      const hit = boxes.some(([x, y, bw, bh]) => box[0] < x + bw && box[0] + box[2] > x && box[1] < y + bh && box[1] + box[3] > y)
      if (hit && !isSelected) continue
      boxes.push(box)
      shown.add(city.id)
    }
    if (selectedId) shown.add(selectedId)
    return shown
  }, [cities, zoom, pxPerUnit, selectedId])

  const visibleList = useMemo(() => {
    const q = normalize(query.trim())
    const list = q ? cities.filter((city) => normalize(city.name).includes(q) || normalize(city.region ?? '').includes(q)) : cities
    return [...list].sort((a, b) => Number(!!b.capital) - Number(!!a.capital) || a.name.localeCompare(b.name, 'fr'))
  }, [cities, query])

  const select = (id: string) => onSelect(id === selectedId ? '' : id)

  if (failed) return null

  const markerColor = (city: MapCity) =>
    city.capital ? 'var(--brand-ambre)' : city.description || city.images?.length ? accent : 'var(--brand-creme)'

  return (
    <div className="mbcm">
      <div
        className="mbcm-map"
        // Mobile : le cadre suit les proportions du pays (borné entre paysage 4/3 et portrait 3/4)
        style={view ? ({ '--mbcm-ratio': `${Math.min(Math.max(view.w / view.h, 0.75), 1.34)}` } as CSSProperties) : undefined}
      >
        {!geo || !view ? (
          <p className="mbcm-loading">Chargement de la carte…</p>
        ) : (
          <svg
            ref={svgRef}
            viewBox={geo.viewBox}
            className="mbcm-svg"
            preserveAspectRatio="xMidYMid meet"
            role="img"
            aria-label={`Carte de ${countryName} et de ses villes`}
          >
            <defs>
              <clipPath id={clipId}>
                <path d={geo.country} />
              </clipPath>
            </defs>
            <g className="mbcm-neighbours">
              {geo.neighbours.map((neighbour, index) => {
                const african = neighbour.code ? getCountryById(neighbour.code) : undefined
                return african ? (
                  <path
                    key={`${neighbour.code}-${index}`}
                    d={neighbour.d}
                    className="mbcm-neighbour mbcm-neighbour--link"
                    onClick={() => navigate(`/country/${african.id.toLowerCase()}`)}
                  >
                    <title>{`${african.nameFr} : ouvrir la fiche`}</title>
                  </path>
                ) : (
                  <path key={`autre-${index}`} d={neighbour.d} className="mbcm-neighbour" />
                )
              })}
            </g>
            {/* Contour sous le territoire : seul le bord extérieur reste visible (pas de trait aux jonctions internes) */}
            <path d={geo.country} className="mbcm-outline" />
            <path d={geo.country} className="mbcm-land" />
            <image
              href="/Motifs/Fichier%2062.svg"
              x={view.x}
              y={view.y}
              width={view.w}
              height={view.h}
              preserveAspectRatio="xMidYMid slice"
              clipPath={`url(#${clipId})`}
              opacity="0.14"
              aria-hidden="true"
            />

            {/* Villes : les moins importantes d'abord, pour que la capitale reste au-dessus */}
            {[...cities].reverse().map((city) => {
              const active = city.id === selectedId
              const rich = city.capital || city.description || city.images?.length
              const r = city.capital ? 7 : rich ? 5.5 : 3.6
              return (
                <g key={city.id} className="mbcm-city" onClick={() => select(city.id)}>
                  <title>{city.name}</title>
                  {active && <circle cx={city.x} cy={city.y} r={u(20)} fill={markerColor(city) === 'var(--brand-creme)' ? accent : markerColor(city)} opacity="0.3" />}
                  <circle cx={city.x} cy={city.y} r={u(12)} fill="transparent" />
                  <circle
                    cx={city.x}
                    cy={city.y}
                    r={u(active ? r + 2.5 : r)}
                    fill={active && !rich ? accent : markerColor(city)}
                    stroke={rich || active ? 'var(--brand-blanc)' : 'var(--brand-sauge)'}
                    strokeWidth={u(rich || active ? 2.2 : 1.4)}
                  />
                </g>
              )
            })}
            {cities
              .filter((city) => labelled.has(city.id))
              .map((city) => (
                <text
                  key={city.id}
                  x={city.x}
                  y={city.y - u(12)}
                  className={`mbcm-label${city.id === selectedId ? ' mbcm-label--active' : ''}${city.capital ? ' mbcm-label--capital' : ''}`}
                  fontSize={u(city.capital || city.id === selectedId ? LABEL_FONT + 1 : LABEL_FONT)}
                  strokeWidth={u(2.6)}
                  onClick={() => select(city.id)}
                >
                  {city.name}
                </text>
              ))}
          </svg>
        )}
        <div className="mbcm-zoom">
          <button type="button" aria-label="Agrandir la carte" disabled={!geo || zoom === ZOOMS.length - 1} onClick={() => setZoom((z) => z + 1)}>
            <Plus size={18} strokeWidth={1.6} aria-hidden="true" />
          </button>
          <button type="button" aria-label="Réduire la carte" disabled={!geo || zoom === 0} onClick={() => setZoom((z) => z - 1)}>
            <Minus size={18} strokeWidth={1.6} aria-hidden="true" />
          </button>
        </div>
        <div className="mbcm-legend" aria-hidden="true">
          <span>
            <i className="mbcm-legend-capital" /> Capitale
          </span>
          <span>
            <i className="mbcm-legend-rich" style={{ background: accent }} /> Ville présentée
          </span>
          <span>
            <i className="mbcm-legend-city" /> Ville
          </span>
        </div>
      </div>

      <aside className="mbcm-side">
        {selected ? (
          <article className="mbcm-card" aria-live="polite">
            {selected.images?.[0] && (
              <figure className="mbcm-photo">
                <img src={selected.images[0].url} alt={selected.images[0].caption ?? ''} loading="lazy" />
                {(selected.images[0].caption || selected.images[0].credit) && (
                  <figcaption>{[selected.images[0].caption, selected.images[0].credit].filter(Boolean).join(' · ')}</figcaption>
                )}
              </figure>
            )}
            <div className="mbcm-card-body">
              <button type="button" className="mbcm-close" aria-label="Fermer la fiche de la ville" onClick={() => onSelect('')}>
                <X size={18} aria-hidden="true" />
              </button>
              <p className="mbcm-kicker">{[CITY_TYPES[selected.type] ?? 'Ville', selected.region && normalize(selected.region) !== normalize(selected.name) ? selected.region : ''].filter(Boolean).join(' · ')}</p>
              <h3>{selected.name}</h3>
              {selected.description ? (
                <p className="mbcm-desc">{selected.description}</p>
              ) : (
                <p className="mbcm-desc mbcm-desc--empty">La présentation de cette ville est en préparation.</p>
              )}
              {selected.highlight && <p className="mbcm-highlight">{selected.highlight}</p>}
              <dl className="mbcm-facts">
                {selected.population ? (
                  <div>
                    <dt>Population</dt>
                    <dd>≈ {compact.format(selected.population)} hab.</dd>
                  </div>
                ) : null}
                <div>
                  <dt>Coordonnées</dt>
                  <dd>
                    {Math.abs(selected.lat).toFixed(2)}° {selected.lat >= 0 ? 'N' : 'S'}, {Math.abs(selected.lon).toFixed(2)}°{' '}
                    {selected.lon >= 0 ? 'E' : 'O'}
                  </dd>
                </div>
              </dl>
              {liesALaVille.length > 0 && (
                <div className="mbcm-related">
                  <p className="mbcm-kicker">Liés à {selected.name}</p>
                  <ul>
                    {liesALaVille.map((item) => (
                      <li key={item.key}>
                        <Link to={item.to}>
                          <span>{item.kind}</span>
                          <strong>{item.title}</strong>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {selected.audio?.url && (
                <div className="mbcm-audio">
                  <p className="mbcm-kicker">
                    <Volume2 size={14} aria-hidden="true" /> L’ambiance de {selected.name}
                  </p>
                  <audio controls preload="none" src={selected.audio.url} />
                  {selected.audio.credit && <p className="mbcm-credit">{selected.audio.credit}</p>}
                </div>
              )}
              <div className="mbcm-card-actions">
                <Link
                  to={`/contribute?type=story&pays=${code.toLowerCase()}&lieu=${encodeURIComponent(selected.name)}`}
                  className="mbcm-more"
                >
                  {selected.description ? `Racontez votre ${selected.name}` : `Vous connaissez ${selected.name} ? Racontez-la`}{' '}
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
                <a href={decouverteService.imageVille(code, selected.id)} className="mbcm-more" target="_blank" rel="noopener" download={`${selected.id}-monbaobab.png`}>
                  <Share2 size={15} aria-hidden="true" /> Image à partager
                </a>
              </div>
            </div>
          </article>
        ) : (
          <div className="mbcm-hint">
            <p className="mbcm-kicker">{cities.length > 0 ? `${cities.length} villes sur la carte` : 'Carte du pays'}</p>
            <p>Choisissez une ville sur la carte ou dans la liste pour la découvrir.</p>
          </div>
        )}

        <label className="mbcm-search">
          <Search size={18} strokeWidth={1.6} aria-hidden="true" />
          <span className="sr-only">Rechercher une ville</span>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher une ville" />
        </label>
        <ul className="mbcm-list" ref={listRef}>
          {visibleList.length === 0 && geo && <li className="mbcm-empty">Aucune ville ne correspond à « {query.trim()} ».</li>}
          {visibleList.map((city) => (
            <li key={city.id}>
              <button
                type="button"
                data-city={city.id}
                aria-pressed={city.id === selectedId}
                className="mbcm-row"
                onClick={() => select(city.id)}
              >
                <i
                  aria-hidden="true"
                  className={city.capital || city.description || city.images?.length ? 'mbcm-dot mbcm-dot--rich' : 'mbcm-dot'}
                  style={{ background: markerColor(city) }}
                />
                <strong>{city.name}</strong>
                <span>{CITY_TYPES[city.type] ?? 'Ville'}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  )
}
