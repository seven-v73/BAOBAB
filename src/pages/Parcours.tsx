import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import gsap from 'gsap'
import { ArrowRight, Clock, MapPin } from 'lucide-react'
import { Layout } from '../components/Layout/Layout'
import { AfricaRelief } from '../components/AfricaRelief/AfricaRelief'
import { Provenance } from '../components/Lecture/Provenance'
import { AFRICA_VIEWBOX } from '../data/africaOutline'
import { projectOnAfrica } from '../data/africaGeo'
import { parcoursService } from '../services/api'
import { useAuthStore } from '../stores/authStore'
import { useSeo } from '../seo/useSeo'
import { REGION_COLORS, regionOfCode } from '../utils/afrique'
import { noterVisite } from '../utils/decouverte'
import { natureOf, type SourceRef } from '../utils/provenance'
import './RecitDetail.css'
import '../components/Lecture/Lecture.css'
import '../components/Decouverte/Decouverte.css'
import './Parcours.css'

// Parcours narratifs : un récit qui voyage de lieu en lieu. La carte reste à l'écran et suit la
// lecture ; chaque étape relie un lieu, une époque et des contenus de la plateforme.

interface Lien {
  type: string
  titre: string
  to: string
  kind: string
}

interface Etape {
  lieu: string
  pays?: string
  ville?: string
  lat: number
  lon: number
  periode?: string
  titre: string
  texte: string
  image?: { url?: string; credit?: string }
  liens: Lien[]
  liensResolus?: Lien[]
}

interface ParcoursData {
  _id: string
  slug: string
  titre: string
  sousTitre?: string
  intro?: string
  duree?: number
  couverture?: { url?: string; credit?: string }
  etapes: Etape[]
  nature?: string
  sources?: SourceRef[]
  statut?: string
  revisedAt?: string | null
  createdAt?: string
}

const [VB_X, VB_Y, VB_W, VB_H] = AFRICA_VIEWBOX.split(' ').map(Number)
const pointOf = (etape: Pick<Etape, 'lat' | 'lon'>) => projectOnAfrica([etape.lat, etape.lon])
const colorOf = (etape: Pick<Etape, 'pays'>) => {
  const region = regionOfCode(etape.pays)
  return region ? REGION_COLORS[region] : 'var(--brand-ambre)'
}

/** Cadre qui englobe tout le parcours (La Mecque dépasse du contour : le cadre s'élargit) */
const frameOf = (etapes: Etape[]) => {
  const points = etapes.map(pointOf)
  const xs = [VB_X, VB_X + VB_W, ...points.map((p) => p.x)]
  const ys = [VB_Y, VB_Y + VB_H, ...points.map((p) => p.y)]
  const x = Math.min(...xs) - 20
  const y = Math.min(...ys) - 20
  return { x, y, w: Math.max(...xs) + 20 - x, h: Math.max(...ys) + 20 - y }
}

const RouteMap = ({ etapes, active, id, zoom = true }: { etapes: Etape[]; active: number; id: string; zoom?: boolean }) => {
  const svgRef = useRef<SVGSVGElement>(null)
  const frame = useMemo(() => frameOf(etapes), [etapes])
  const points = etapes.map(pointOf)

  // La carte se resserre sur l'étape lue, sans sortir du cadre du parcours
  useEffect(() => {
    if (!zoom || !svgRef.current || !points[active]) return
    const scale = active < 0 ? 1 : 1.9
    const w = frame.w / scale
    const h = frame.h / scale
    const c = active < 0 ? { x: frame.x + frame.w / 2, y: frame.y + frame.h / 2 } : points[active]
    const x = Math.min(Math.max(c.x - w / 2, frame.x), frame.x + frame.w - w)
    const y = Math.min(Math.max(c.y - h / 2, frame.y), frame.y + frame.h - h)
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    gsap.to(svgRef.current, { attr: { viewBox: `${x} ${y} ${w} ${h}` }, duration: reduce ? 0 : 0.9, ease: 'power3.inOut' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, frame, zoom])

  const path = points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('')
  return (
    <AfricaRelief id={id} svgRef={svgRef} viewBox={`${frame.x} ${frame.y} ${frame.w} ${frame.h}`} className="mpa-map">
      <path d={path} className="mpa-route" />
      {points.map((p, i) => {
        const done = i <= active
        return (
          <g key={i}>
            {i === active && <circle cx={p.x} cy={p.y} r="20" fill={colorOf(etapes[i])} opacity="0.3" />}
            <circle
              cx={p.x}
              cy={p.y}
              r={i === active ? 8 : 5.5}
              fill={done ? colorOf(etapes[i]) : 'var(--brand-creme)'}
              stroke={done ? 'var(--brand-blanc)' : 'var(--brand-sauge)'}
              strokeWidth={done ? 2.5 : 1.6}
            />
            {zoom && i === active && (
              <text x={p.x} y={p.y - 16} className="mpa-label">
                {etapes[i].lieu}
              </text>
            )}
          </g>
        )
      })}
    </AfricaRelief>
  )
}

// ---------- Liste ----------

export const ParcoursListe = () => {
  const [parcours, setParcours] = useState<ParcoursData[] | null>(null)
  useSeo({ path: '/parcours', title: 'Parcours : l’Afrique de lieu en lieu', description: 'Des récits qui voyagent sur la carte : suivez une histoire de ville en ville, d’une époque à l’autre.' })

  useEffect(() => {
    parcoursService
      .getAll()
      .then((r) => setParcours(r.data?.data ?? []))
      .catch(() => setParcours([]))
  }, [])

  return (
    <Layout>
      <div className="mpa-liste">
        <header className="mdc-jeu-head">
          <p className="mdc-kicker">Parcours</p>
          <h1>L’Afrique de lieu en lieu</h1>
          <p>Des récits qui voyagent sur la carte. Suivez une histoire de ville en ville, d’une époque à l’autre.</p>
        </header>
        {parcours === null && <p className="mdc-jeu-wait">Chargement…</p>}
        {parcours?.length === 0 && (
          <div className="mpa-vide">
            <p>Les premiers parcours sont en cours de relecture par l’équipe. En attendant :</p>
            <div className="mdc-actions">
              <Link to="/frise" className="mdc-btn">
                Remonter le temps sur la frise <ArrowRight size={18} aria-hidden="true" />
              </Link>
              <Link to="/jeu" className="mdc-link">
                Jouer à « Devine le pays »
              </Link>
            </div>
          </div>
        )}
        <ul className="mpa-cards">
          {parcours?.map((p) => (
            <li key={p._id}>
              <Link to={`/parcours/${p.slug}`} className="mpa-card">
                <span className="mpa-card-map">
                  <RouteMap etapes={p.etapes} active={p.etapes.length - 1} id={`mpa-${p._id}`} zoom={false} />
                </span>
                <span className="mpa-card-body">
                  <span className="mdc-kicker">
                    {p.etapes.length} étapes · {p.duree ?? 10} min
                  </span>
                  <strong>{p.titre}</strong>
                  {p.sousTitre && <span>{p.sousTitre}</span>}
                  <span className="mpa-card-route">{p.etapes.map((e) => e.lieu).join(' → ')}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </Layout>
  )
}

// ---------- Un parcours ----------

export const ParcoursDetail = () => {
  const { slug = '' } = useParams<{ slug: string }>()
  const [params] = useSearchParams()
  const { user } = useAuthStore()
  const apercu = params.get('apercu') === '1' && user?.role === 'admin'
  const [parcours, setParcours] = useState<ParcoursData | null>(null)
  const [status, setStatus] = useState<'chargement' | 'pret' | 'introuvable'>('chargement')
  const [active, setActive] = useState(-1)
  const stepsRef = useRef<HTMLOListElement>(null)

  useSeo(
    parcours
      ? { path: `/parcours/${parcours.slug}`, title: parcours.titre, description: parcours.sousTitre || parcours.intro || '', noindex: parcours.statut !== 'publie' }
      : null
  )

  useEffect(() => {
    let cancelled = false
    setStatus('chargement')
    const load = apercu ? parcoursService.getAdmin(slug) : parcoursService.get(slug)
    load
      .then((r) => {
        if (cancelled) return
        const data: ParcoursData = r.data?.data
        // L'aperçu de l'équipe renvoie les liens résolus à part
        data.etapes = data.etapes.map((e) => ({ ...e, liens: e.liensResolus ?? e.liens ?? [] }))
        setParcours(data)
        setStatus('pret')
      })
      .catch(() => !cancelled && setStatus('introuvable'))
    return () => {
      cancelled = true
    }
  }, [slug, apercu])

  // L'étape lue est celle qui occupe le milieu de l'écran
  useEffect(() => {
    const list = stepsRef.current
    if (!list) return
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) setActive(Number((entry.target as HTMLElement).dataset.index))
      },
      { rootMargin: '-45% 0px -45% 0px' }
    )
    list.querySelectorAll('[data-index]').forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [parcours])

  // Carnet : les pays du parcours lus
  useEffect(() => {
    const etape = parcours?.etapes[active]
    if (etape?.pays) noterVisite({ pays: [etape.pays], ...(etape.ville ? { ville: `${etape.pays}/${etape.ville}` } : {}) })
  }, [active, parcours])

  if (status === 'chargement') {
    return (
      <Layout>
        <p className="mdc-jeu-wait mpa-etat">Chargement du parcours…</p>
      </Layout>
    )
  }
  if (!parcours) {
    return (
      <Layout>
        <div className="mpa-etat">
          <h1>Ce parcours n’existe pas, ou pas encore.</h1>
          <Link to="/parcours" className="mdc-link">
            Voir les parcours
          </Link>
        </div>
      </Layout>
    )
  }

  return (
    <Layout fullWidth>
      <div className="mpa">
        {parcours.statut !== 'publie' && (
          <p className="mpa-brouillon" role="status">
            Brouillon : aperçu réservé à l’équipe. Il n’est pas visible sur le site avant sa publication.
          </p>
        )}
        <header className="mpa-head">
          <Link to="/parcours" className="mdc-link">
            Tous les parcours
          </Link>
          <p className="mdc-kicker">Parcours</p>
          <h1>{parcours.titre}</h1>
          {parcours.sousTitre && <p className="mpa-sous-titre">{parcours.sousTitre}</p>}
          <p className="mpa-meta">
            <span>
              <MapPin size={16} aria-hidden="true" /> {parcours.etapes.length} étapes
            </span>
            <span>
              <Clock size={16} aria-hidden="true" /> {parcours.duree ?? 10} min
            </span>
          </p>
        </header>

        <div className="mpa-body">
          <div className="mpa-stage">
            <RouteMap etapes={parcours.etapes} active={active} id="mpa-carte" />
          </div>

          <div className="mpa-text">
            {parcours.intro && <p className="mpa-intro">{parcours.intro}</p>}
            <ol className="mpa-steps" ref={stepsRef}>
              {parcours.etapes.map((etape, i) => (
                <li
                  key={i}
                  data-index={i}
                  data-active={i === active || undefined}
                  className="mpa-step"
                  style={{ '--mdc-region': colorOf(etape) } as CSSProperties}
                >
                  <p className="mdc-kicker">
                    <span className="mpa-num">{i + 1}</span> {[etape.periode, etape.lieu].filter(Boolean).join(' · ')}
                  </p>
                  <h2>{etape.titre}</h2>
                  {etape.image?.url && (
                    <figure>
                      <img src={etape.image.url} alt="" loading="lazy" />
                      {etape.image.credit && <figcaption>{etape.image.credit}</figcaption>}
                    </figure>
                  )}
                  <p>{etape.texte}</p>
                  {(etape.liens.length > 0 || (etape.pays && etape.ville)) && (
                    <ul className="mpa-liens">
                      {etape.pays && etape.ville && (
                        <li>
                          <Link to={`/country/${etape.pays.toLowerCase()}?ville=${etape.ville}#carte`}>
                            <span>Ville</span>
                            {etape.lieu} sur la carte
                          </Link>
                        </li>
                      )}
                      {etape.liens.map((lien) => (
                        <li key={lien.to}>
                          <Link to={lien.to}>
                            <span>{lien.kind}</span>
                            {lien.titre}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ol>

            <div className="mrd-text mpa-sources">
              <Provenance
                info={{
                  nature: natureOf(parcours.nature, 'interpretation'),
                  sources: parcours.sources,
                  revisedAt: parcours.revisedAt,
                  createdAt: parcours.createdAt,
                  reviewed: parcours.statut === 'publie',
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </Layout>
  )
}
