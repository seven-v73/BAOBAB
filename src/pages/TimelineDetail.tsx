import { useAdresseLisible } from '../hooks/useAdresseLisible'
import { lienContenu } from '../utils/liens'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { Lecture, LectureCard, LectureEmpty, LectureSkeleton, LectureIndisponible } from '../components/Lecture/Lecture'
import { progressService, timelineService } from '../services/api'
import { useAuthStore } from '../stores/authStore'
import { useSeo } from '../seo/useSeo'
import { joinMeta } from '../utils'
import { natureOf } from '../utils/provenance'
import { findCountryCodes, formatHistoricalDate, placeOf } from '../utils/afrique'

// Fiche d'une date de la chronologie (Repères) dans le gabarit de lecture de la refonte.

interface TimelineEvent {
  slug?: string
  _id: string
  title: string
  description?: string
  shortDescription?: string
  date: string
  endDate?: string | null
  period?: string
  location?: { region?: string; country?: { nameFr?: string; id?: string } | null }
  category?: string[]
  tags?: string[]
  sources?: Array<{ type?: string; title?: string; url?: string; author?: string; year?: number }>
  images?: string[]
  relatedEvents?: Array<{ _id: string; title: string; date: string; shortDescription?: string }>
  relatedFigures?: Array<{ _id: string; name: string; shortBiography?: string }>
  verified?: boolean
  nature?: string
  revisedAt?: string | null
  createdAt?: string
}

const back = { to: '/reperes?type=dates', label: 'Retour aux repères' }
const paragraphs = (text = '') => text.split(/\n+/).map((p) => p.trim()).filter(Boolean)

export const TimelineDetail = () => {
  const { id } = useParams<{ id: string }>()
  const { isAuthenticated } = useAuthStore()
  const [event, setEvent] = useState<TimelineEvent | null>(null)
  const [loading, setLoading] = useState(true)
  const [indispo, setIndispo] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useAdresseLisible('timeline', event)
  useSeo(event ? { path: lienContenu('timeline', event), title: `${event.title} (${formatHistoricalDate(event.date)})`, description: event.shortDescription || event.description, image: event.images?.[0] } : null)

  useEffect(() => {
    if (!id) return
    let cancelled = false
    setLoading(true)
    setIndispo(false)
    timelineService
      .getById(id)
      .then((response) => !cancelled && setEvent(response.data))
      .catch((err: { response?: { status?: number } }) => {
        if (cancelled) return
        setEvent(null)
        // 404 : vraiment introuvable. Sinon (réseau, 429, 500) : on propose de réessayer
        setIndispo(err.response?.status !== 404)
      })
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [id, attempt])

  // « Pendant ce temps, ailleurs en Afrique » : dates du même siècle, dans d'autres régions
  const [contemporains, setContemporains] = useState<Array<TimelineEvent & { ecart: number; regionLabel: string }>>([])
  useEffect(() => {
    if (!event) return
    let cancelled = false
    const annee = (d: string) => new Date(d).getUTCFullYear()
    const ici = placeOf(findCountryCodes(event.location?.region, event.title)).region
    timelineService
      .getAll({ limit: 200 })
      .then((response) => {
        if (cancelled) return
        const all: TimelineEvent[] = response.data?.events ?? []
        const reference = annee(event.date)
        setContemporains(
          all
            .filter((e) => e._id !== event._id && Math.abs(annee(e.date) - reference) <= 100)
            .map((e) => {
              const place = placeOf(findCountryCodes(e.location?.region, e.title))
              return { ...e, ecart: Math.abs(annee(e.date) - reference), regionLabel: place.regionLabel, region: place.region }
            })
            .filter((e) => e.region && e.region !== ici)
            .sort((a, b) => a.ecart - b.ecart)
            .slice(0, 3)
        )
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [event])

  // Lecture comptée dans la progression du membre
  useEffect(() => {
    if (event && isAuthenticated && id) {
      progressService.recordActivity({ activityType: 'read-event', itemType: 'event', itemId: id }).catch(() => undefined)
    }
  }, [event, isAuthenticated, id])

  if (loading) return <LectureSkeleton />
  if (indispo) return <LectureIndisponible back={back} onRetry={() => setAttempt((n) => n + 1)} />
  if (!event) {
    return (
      <LectureEmpty back={back}>
        <h1>Cette date est introuvable</h1>
        <p>Elle a peut-être été retirée ou déplacée.</p>
      </LectureEmpty>
    )
  }

  const place = placeOf(
    findCountryCodes(event.location?.country?.nameFr, event.location?.region, event.title, event.tags),
    /afrique/i.test(event.location?.region || '') ? 'Tout le continent' : 'Afrique et monde',
  )
  const when = event.endDate ? `${formatHistoricalDate(event.date)} – ${formatHistoricalDate(event.endDate)}` : formatHistoricalDate(event.date)
  const sources = (event.sources || []).filter((source) => source.title)
  const related = [...(event.relatedEvents || []).map((e) => ({ to: lienContenu('timeline', e), kicker: formatHistoricalDate(e.date), title: e.title, text: e.shortDescription })), ...(event.relatedFigures || []).map((f) => ({ to: lienContenu('figures', f), kicker: 'Personnalité', title: f.name, text: f.shortBiography }))]

  return (
    <Lecture
      back={back}
      kicker={joinMeta(when, event.period && event.period !== 'Autre' ? event.period : '', place.pays)}
      title={event.title}
      lead={event.shortDescription && event.shortDescription !== event.description ? event.shortDescription : undefined}
      byline={{ detail: event.verified ? 'Fiche relue par l’équipe' : undefined }}
      bookmark={{ itemType: 'event', itemId: event._id }}
      shareUrl={lienContenu('timeline', event)}
      image={event.images?.[0] ? { src: event.images[0] } : undefined}
      place={place.codes.length ? place : undefined}
      toc={[
        { id: 'recit', label: 'Ce qui s’est passé' },
        ...(related.length ? [{ id: 'liens', label: 'Dates liées' }] : []),
        ...(contemporains.length ? [{ id: 'ailleurs', label: 'Pendant ce temps, ailleurs' }] : []),
      ]}
      tocLabel="Dans cette fiche"
      connexionKey={`event:${event._id}`}
      provenance={{ nature: natureOf(event.nature, 'fait'), sources, revisedAt: event.revisedAt, createdAt: event.createdAt, reviewed: event.verified }}
      aside={
        <LectureCard kicker="Repère">
          <dl className="mrl-facts">
            <dt>Date</dt>
            <dd>{when}</dd>
            {event.period && event.period !== 'Autre' && (
              <>
                <dt>Époque</dt>
                <dd>{event.period}</dd>
              </>
            )}
            <dt>Lieu</dt>
            <dd>{event.location?.region || place.pays}</dd>
          </dl>
          {event.category && event.category.length > 0 && (
            <ul className="mrl-tags">
              {event.category.map((category) => (
                <li key={category}>{category}</li>
              ))}
            </ul>
          )}
        </LectureCard>
      }
    >
      <section id="recit">
        {paragraphs(event.description || event.shortDescription).map((text, index) => (
          <p key={index}>{text}</p>
        ))}
      </section>

      {related.length > 0 && (
        <section id="liens">
          <h2>Dates liées</h2>
          <ul className="mrl-steps">
            {related.map((item) => (
              <li key={item.to}>
                <Link to={item.to} className="mrl-step">
                  <span className="mrl-step-text">
                    <span className="mrd-kicker">{item.kicker}</span>
                    <strong>{item.title}</strong>
                    {item.text && <span>{item.text}</span>}
                  </span>
                  <ArrowRight size={18} strokeWidth={1.6} aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {contemporains.length > 0 && (
        <section id="ailleurs">
          <h2>Pendant ce temps, ailleurs en Afrique</h2>
          <p>Le même siècle, d’autres régions : l’histoire du continent se lit aussi en parallèle.</p>
          <ul className="mrl-steps">
            {contemporains.map((item) => (
              <li key={item._id}>
                <Link to={lienContenu('timeline', item)} className="mrl-step">
                  <span className="mrl-step-text">
                    <span className="mrd-kicker">{joinMeta(formatHistoricalDate(item.date), item.regionLabel)}</span>
                    <strong>{item.title}</strong>
                    {item.shortDescription && <span>{item.shortDescription}</span>}
                  </span>
                  <ArrowRight size={18} strokeWidth={1.6} aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Lecture>
  )
}
