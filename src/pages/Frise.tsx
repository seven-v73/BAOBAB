import { useEffect, useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import { Layout } from '../components/Layout/Layout'
import { AfricaRelief } from '../components/AfricaRelief/AfricaRelief'
import { CAPITAL_COORDS, projectOnAfrica } from '../data/africaGeo'
import { AFRICA_VIEWBOX } from '../data/africaOutline'
import { timelineService } from '../services/api'
import { useSeo } from '../seo/useSeo'
import { findCountryCodes, formatHistoricalDate, REGION_COLORS, REGION_LABELS, regionOfCode } from '../utils/afrique'
import { lienContenu } from '../utils/liens'
import '../components/Decouverte/Decouverte.css'
import './Frise.css'

// Frise animée : on glisse d'une date à l'autre (ou on lance la lecture) et l'histoire s'allume sur
// la carte ; les dates de la même époque, ailleurs sur le continent, restent éclairées.

interface Evenement {
  _id: string
  slug?: string
  title: string
  date: string
  shortDescription?: string
  location?: { region?: string; coordinates?: { lat?: number | null; lng?: number | null }; country?: { id?: string } | null }
}

// Repères hors du cadre de la carte (Cannes, en Italie, pour Hannibal) : listés mais pas dessinés
const [VX, VY, VW, VH] = AFRICA_VIEWBOX.split(' ').map(Number)
const inFrame = (p: { x: number; y: number }) => p.x >= VX && p.x <= VX + VW && p.y >= VY && p.y <= VY + VH

const EPOQUE = 150 // années de part et d'autre : « la même époque »
const annee = (d: string) => new Date(d).getUTCFullYear()

export const Frise = () => {
  const [events, setEvents] = useState<Evenement[] | null>(null)
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)

  useSeo({
    path: '/frise',
    title: 'La frise de l’Afrique : 5 000 ans en un geste',
    description: 'De Kerma aux indépendances, les grandes dates du continent s’allument sur la carte, époque par époque.',
  })

  useEffect(() => {
    timelineService
      .getAll({ limit: 200, sort: 'date' })
      .then((r) => {
        const list: Evenement[] = (r.data?.events ?? []).filter((e: Evenement) => e.date)
        setEvents(list.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()))
      })
      .catch(() => setEvents([]))
  }, [])

  // Lecture automatique : une date toutes les quatre secondes
  useEffect(() => {
    if (!playing || !events) return
    if (index >= events.length - 1) {
      setPlaying(false)
      return
    }
    const timer = window.setTimeout(() => setIndex((i) => i + 1), 4000)
    return () => window.clearTimeout(timer)
  }, [playing, index, events])

  const placed = useMemo(
    () =>
      (events ?? []).map((e) => {
        const codes = e.location?.country?.id ? [e.location.country.id.toUpperCase()] : findCountryCodes(e.location?.region, e.title)
        const c = e.location?.coordinates
        const coords: [number, number] | undefined = c?.lat != null && c?.lng != null ? [c.lat, c.lng] : CAPITAL_COORDS[codes[0]]
        const region = regionOfCode(codes[0])
        return { ...e, year: annee(e.date), region, point: coords ? projectOnAfrica(coords) : null }
      }),
    [events]
  )

  const current = placed[index]
  if (!current) {
    return (
      <Layout>
        <div className="mfr">
          {events === null ? (
            <p className="mdc-jeu-wait">Chargement de la frise…</p>
          ) : (
            <p className="mdc-jeu-wait">
              La frise n’a pas pu être chargée. <Link to="/reperes?type=dates">Voir les dates dans Repères</Link> ou réessayer dans un instant.
            </p>
          )}
        </div>
      </Layout>
    )
  }
  const meme = placed.filter((e, i) => i !== index && Math.abs(e.year - current.year) <= EPOQUE)
  const color = current.region ? REGION_COLORS[current.region] : 'var(--brand-sauge)'
  const first = placed[0].year
  const last = placed[placed.length - 1].year

  return (
    <Layout fullWidth>
      <div className="mfr" style={{ '--mdc-region': color } as CSSProperties}>
        <header className="mfr-head">
          <p className="mdc-kicker">Frise</p>
          <h1>5 000 ans en un geste</h1>
          <p>Glissez d’une date à l’autre, ou lancez la lecture : l’histoire du continent s’allume sur la carte, époque par époque.</p>
        </header>

        <div className="mfr-body">
          <div className="mfr-map">
            <AfricaRelief id="mfr-carte">
              {placed.map((e, i) => {
                if (!e.point || !inFrame(e.point)) return null
                const isCurrent = i === index
                const isMeme = !isCurrent && Math.abs(e.year - current.year) <= EPOQUE
                const c = e.region ? REGION_COLORS[e.region] : 'var(--brand-sauge)'
                return (
                  <g key={e._id} className="mfr-point" onClick={() => setIndex(i)}>
                    <title>{`${formatHistoricalDate(e.date)} · ${e.title}`}</title>
                    {isCurrent && <circle cx={e.point.x} cy={e.point.y} r="30" fill={c} opacity="0.3" className="mfr-halo" />}
                    <circle
                      cx={e.point.x}
                      cy={e.point.y}
                      r={isCurrent ? 11 : isMeme ? 7.5 : 4}
                      fill={isCurrent || isMeme ? c : 'var(--brand-creme)'}
                      stroke={isCurrent || isMeme ? 'var(--brand-blanc)' : 'var(--brand-sauge)'}
                      strokeWidth={isCurrent ? 3.5 : 1.6}
                      opacity={isCurrent || isMeme ? 1 : 0.6}
                    />
                  </g>
                )
              })}
            </AfricaRelief>
          </div>

          <div className="mfr-panel">
            <p className="mfr-year" aria-live="polite">
              {formatHistoricalDate(current.date)}
            </p>
            <article className="mfr-card">
              <p className="mdc-kicker">{current.region ? REGION_LABELS[current.region] : 'Afrique'}</p>
              <h2>{current.title}</h2>
              {current.shortDescription && <p>{current.shortDescription}</p>}
              <Link to={lienContenu('timeline', current)} className="mdc-link">
                Lire cette date <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </article>
            {meme.length > 0 && (
              <div className="mfr-meme">
                <p className="mdc-kicker">À la même époque</p>
                <ul>
                  {meme.map((e) => (
                    <li key={e._id}>
                      <button type="button" onClick={() => setIndex(placed.indexOf(e))} style={{ '--mdc-region': e.region ? REGION_COLORS[e.region] : 'var(--brand-sauge)' } as CSSProperties}>
                        <i aria-hidden="true" />
                        <span>{formatHistoricalDate(e.date)}</span> {e.title}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>

        <div className="mfr-controls">
          <button type="button" className="mfr-round" aria-label="Date précédente" disabled={index === 0} onClick={() => setIndex((i) => Math.max(0, i - 1))}>
            <SkipBack size={18} aria-hidden="true" />
          </button>
          <button type="button" className="mfr-play" onClick={() => (index >= placed.length - 1 ? (setIndex(0), setPlaying(true)) : setPlaying((p) => !p))}>
            {playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
            {playing ? 'Pause' : index >= placed.length - 1 ? 'Revoir' : 'Lecture'}
          </button>
          <button
            type="button"
            className="mfr-round"
            aria-label="Date suivante"
            disabled={index === placed.length - 1}
            onClick={() => setIndex((i) => Math.min(placed.length - 1, i + 1))}
          >
            <SkipForward size={18} aria-hidden="true" />
          </button>
          <label className="mfr-range">
            <span className="sr-only">Choisir une date</span>
            <input
              type="range"
              min={0}
              max={placed.length - 1}
              value={index}
              onChange={(event) => {
                setPlaying(false)
                setIndex(Number(event.target.value))
              }}
              aria-valuetext={`${formatHistoricalDate(current.date)} : ${current.title}`}
            />
            <span className="mfr-ends" aria-hidden="true">
              <span>{formatHistoricalDate(placed[0].date) || first}</span>
              <span>{formatHistoricalDate(placed[placed.length - 1].date) || last}</span>
            </span>
          </label>
        </div>
      </div>
    </Layout>
  )
}
