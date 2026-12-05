import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, CalendarDays, Check, Compass, Map as MapIcon, Quote, RotateCcw, Share2, Shuffle, X } from 'lucide-react'
import { Layout } from '../components/Layout/Layout'
import { AfricaRelief } from '../components/AfricaRelief/AfricaRelief'
import { allAfricanCountries } from '../data/allAfricanCountries'
import { CAPITAL_COORDS, projectOnAfrica } from '../data/africaGeo'
import { getCountryDiscoveryDefault } from '../data/countryDiscoveryDefaults'
import { proverbService } from '../services/api'
import { useSeo } from '../seo/useSeo'
import { findCountryCodes, normalize, REGION_COLORS, REGION_LABELS, REGION_ORDER, regionOfCode, type Region } from '../utils/afrique'
import { loadCityIndex, noterVisite, readCarnet } from '../utils/decouverte'
import '../components/Decouverte/Decouverte.css'

// « Devine le pays ». Deux façons de jouer :
// - le défi du jour : cinq questions, les mêmes pour tout le monde ce jour-là (tirage fixé par la date),
//   un résultat à partager, une série de jours joués (sans pénalité si on en manque un) ;
// - la partie libre : dix questions, sur tout le continent ou une seule région.
// Après chaque réponse, le pays se situe sur la carte et se présente en une phrase : on apprend en jouant.

type Mode = 'silhouette' | 'proverbe' | 'ville'
type Kind = 'defi' | 'libre'

interface Question {
  mode: Mode
  answer: string // code ISO
  choices: string[]
  prompt: string
  // Indice montré seulement après la réponse (la langue d'un proverbe trahirait souvent le pays)
  detail?: string
  // Silhouette : contour du pays (unités du fichier /geo/pays/<code>.json)
  shape?: { d: string; viewBox: string }
}

interface Partie {
  kind: Kind
  region: Region | null
  date: string
  questions: Question[]
}

interface Resultat {
  code: string
  mode: Mode
  ok: boolean
}

const BEST_KEY = 'mb:jeu:meilleur'
const DEFI_KEY = 'mb:jeu:defi'
const SERIE_KEY = 'mb:jeu:serie'
const CODES = allAfricanCountries.map((c) => c.id.toUpperCase())
const nameOf = (code: string) => allAfricanCountries.find((c) => c.id.toUpperCase() === code)?.nameFr ?? code

// ---------- Hasard (reproductible pour le défi du jour) ----------

type Rng = () => number
const mulberry32 =
  (seed: number): Rng =>
  () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
const hash = (text: string) => {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

const shuffle = <T,>(list: T[], rng: Rng) => {
  const copy = [...list]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

// ---------- Dates locales ----------

const pad = (n: number) => String(n).padStart(2, '0')
const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const yesterdayKey = () => {
  const d = new Date()
  d.setDate(d.getDate() - 1)
  return dayKey(d)
}
const dateFr = (key: string) => new Date(`${key}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })
const untilMidnight = () => {
  const now = new Date()
  const next = new Date(now)
  next.setHours(24, 0, 0, 0)
  const minutes = Math.max(1, Math.round((next.getTime() - now.getTime()) / 60000))
  const h = Math.floor(minutes / 60)
  return h > 0 ? `${h} h ${pad(minutes % 60)}` : `${minutes} min`
}

// ---------- Mémoire du navigateur ----------

const readJson = <T,>(key: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') as T | null
  } catch {
    return null
  }
}
const writeJson = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Navigation privée pleine : rien n'est gardé, le jeu reste jouable
  }
}
type DefiSave = { date: string; results: Resultat[] }
type SerieSave = { last: string; count: number }
const readDefi = () => {
  const saved = readJson<DefiSave>(DEFI_KEY)
  return saved?.date === dayKey() && Array.isArray(saved.results) ? saved : null
}
const readSerie = () => {
  const saved = readJson<SerieSave>(SERIE_KEY)
  // Une série s'arrête sans reproche : elle repart simplement au prochain défi
  return saved && (saved.last === dayKey() || saved.last === yesterdayKey()) ? saved.count : 0
}

// ---------- Fabrication d'une partie ----------

// Ville qui porte le nom de son pays (Djibouti, Tunis, Alger, São Tomé…) : la question serait donnée
const tropFacile = (ville: string, code: string) => {
  const v = normalize(ville).replace(/[^a-z]/g, '')
  const p = normalize(nameOf(code)).replace(/[^a-z]/g, '')
  return v.length >= 4 && (p.includes(v) || v.includes(p))
}

/** Trois mauvaises réponses, surtout des voisins de la même région : plus difficile, plus instructif */
const distractors = (answer: string, rng: Rng, regionOnly: boolean) => {
  const region = regionOfCode(answer)
  const same = shuffle(
    CODES.filter((c) => c !== answer && c !== 'EH' && regionOfCode(c) === region),
    rng
  ).slice(0, regionOnly ? 3 : 2)
  const other = shuffle(
    CODES.filter((c) => c !== answer && c !== 'EH' && !same.includes(c)),
    rng
  ).slice(0, 3 - same.length)
  return shuffle([answer, ...same, ...other], rng)
}

const buildGame = async ({ kind, region, rng }: { kind: Kind; region: Region | null; rng: Rng }): Promise<Question[]> => {
  const [cities, proverbs] = await Promise.all([
    loadCityIndex(),
    proverbService
      .getAll({ limit: 200 })
      .then((r) => (r.data?.data ?? []) as Array<{ text: string; countryName?: string; language?: string }>)
      .catch(() => []),
  ])
  const inRegion = (code?: string) => Boolean(code && CODES.includes(code) && (!region || regionOfCode(code) === region))
  // Listes triées avant le tirage : même ordre de départ pour tout le monde, donc même défi
  const proverbPool = shuffle(
    proverbs
      .map((p) => ({ text: p.text.replace(/^[«"\s]+|[»"\s]+$/g, ''), code: findCountryCodes(p.countryName)[0], language: p.language }))
      .filter((p) => inRegion(p.code))
      .sort((a, b) => a.text.localeCompare(b.text)),
    rng
  )
  const cityPool = shuffle(
    cities
      .filter((c) => (c.t === 'capital' || c.d) && inRegion(c.c) && !tropFacile(c.n, c.c))
      .sort((a, b) => `${a.c}/${a.id}`.localeCompare(`${b.c}/${b.id}`)),
    rng
  )
  const shapePool = shuffle(
    CODES.filter((c) => c !== 'EH' && inRegion(c)),
    rng
  )

  const modes: Mode[] = shuffle(
    kind === 'defi'
      ? ['silhouette', 'silhouette', 'proverbe', 'ville', 'ville']
      : ['silhouette', 'silhouette', 'silhouette', 'silhouette', 'proverbe', 'proverbe', 'proverbe', 'ville', 'ville', 'ville'],
    rng
  )
  const used = new Set<string>()
  // Tout le tirage se fait ici, dans l'ordre : les chargements qui suivent ne touchent plus au hasard
  const planned: Question[] = []
  for (const mode of modes) {
    if (mode === 'proverbe') {
      const p = proverbPool.find((x) => !used.has(x.code))
      if (p) {
        used.add(p.code)
        planned.push({ mode, answer: p.code, choices: distractors(p.code, rng, Boolean(region)), prompt: p.text, detail: p.language ? `Proverbe en ${p.language.toLowerCase()}` : undefined })
        continue
      }
    }
    if (mode === 'ville') {
      const c = cityPool.find((x) => !used.has(x.c))
      if (c) {
        used.add(c.c)
        planned.push({ mode, answer: c.c, choices: distractors(c.c, rng, Boolean(region)), prompt: c.n, detail: c.r ? `Région : ${c.r}` : undefined })
        continue
      }
    }
    const code = shapePool.find((x) => !used.has(x))
    if (!code) continue
    used.add(code)
    planned.push({ mode: 'silhouette', answer: code, choices: distractors(code, rng, Boolean(region)), prompt: '' })
  }
  // Les silhouettes se chargent en même temps
  const questions = await Promise.all(
    planned.map(async (q): Promise<Question | null> => {
      if (q.mode !== 'silhouette') return q
      const geo = await fetch(`/geo/pays/${q.answer.toLowerCase()}.json`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
      return geo ? { ...q, shape: { d: geo.country, viewBox: geo.viewBox } } : null
    })
  )
  return questions.filter((q): q is Question => q !== null)
}

// ---------- Textes ----------

const QUESTIONS: Record<Mode, string> = {
  silhouette: 'Quel pays a cette silhouette ?',
  proverbe: 'De quel pays vient ce proverbe ?',
  ville: 'Dans quel pays se trouve cette ville ?',
}
const MODE_LABELS: Record<Mode, string> = { silhouette: 'Silhouette', proverbe: 'Proverbe', ville: 'Ville' }
const MODE_ICONS = { silhouette: MapIcon, proverbe: Quote, ville: Compass }

const verdict = (score: number, total: number) => {
  const ratio = total ? score / total : 0
  if (ratio === 1) return 'Sans faute : un vrai voyageur du continent.'
  if (ratio >= 0.7) return 'Très beau parcours. Il reste quelques pays à apprivoiser.'
  if (ratio >= 0.4) return 'Une belle exploration : chaque réponse vous rapproche du continent.'
  return 'Chaque partie fait découvrir de nouveaux pays : les fiches ci-dessous sont là pour ça.'
}

const regionColor = (region: Region | null) => (region ? REGION_COLORS[region] : 'var(--brand-sauge)')

// ---------- Page ----------

export const Jeu = () => {
  const [params, setParams] = useSearchParams()
  const paramRegion = params.get('region') as Region | null
  const linkedRegion = paramRegion && REGION_ORDER.includes(paramRegion) ? paramRegion : null

  const [region, setRegion] = useState<Region | null>(linkedRegion)
  const [partie, setPartie] = useState<Partie | null>(null)
  const [loading, setLoading] = useState(false)
  const [index, setIndex] = useState(0)
  const [chosen, setChosen] = useState<string | null>(null)
  const [results, setResults] = useState<Resultat[]>([])
  const [best, setBest] = useState(() => Number(localStorage.getItem(BEST_KEY) || 0))
  const [defi, setDefi] = useState<DefiSave | null>(readDefi)
  const [serie, setSerie] = useState(readSerie)
  const [countdown, setCountdown] = useState(untilMidnight)
  const [copied, setCopied] = useState(false)
  const token = useRef(0)
  const titre = useRef<HTMLHeadingElement>(null)

  useSeo({
    path: '/jeu',
    title: 'Devine le pays : le jeu de MonBaobab',
    description: 'Un défi par jour et des parties libres : silhouettes, proverbes et villes pour (re)découvrir les 55 pays d’Afrique.',
  })

  const focusTitre = () => window.requestAnimationFrame(() => titre.current?.focus())

  const lancer = useCallback((kind: Kind, regionChoisie: Region | null) => {
    // Une partie relancée avant la fin du chargement ne doit pas être écrasée par la précédente
    const id = ++token.current
    const date = dayKey()
    setLoading(true)
    setPartie(null)
    setIndex(0)
    setChosen(null)
    setResults([])
    setCopied(false)
    const rng = kind === 'defi' ? mulberry32(hash(`monbaobab-defi-${date}`)) : Math.random
    const zone = kind === 'defi' ? null : regionChoisie
    buildGame({ kind, region: zone, rng }).then((questions) => {
      if (id !== token.current) return
      setPartie({ kind, region: zone, date, questions })
      setLoading(false)
      window.scrollTo({ top: 0, behavior: 'smooth' })
      focusTitre()
    })
  }, [])

  // Arrivée depuis une fiche pays (« /jeu?region=ouest ») : la partie de la région démarre directement
  useEffect(() => {
    if (linkedRegion) lancer('libre', linkedRegion)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const quitter = () => {
    token.current++
    setPartie(null)
    setLoading(false)
    setChosen(null)
    if (params.has('region')) setParams({}, { replace: true })
    setDefi(readDefi())
    setSerie(readSerie())
    focusTitre()
  }

  const questions = partie?.questions ?? []
  const question = partie ? questions[index] : undefined
  const finished = Boolean(partie && questions.length > 0 && index >= questions.length)
  const score = results.filter((r) => r.ok).length

  // Fin de partie : meilleur score, défi du jour et série gardés dans le navigateur
  useEffect(() => {
    if (!finished || !partie || results.length !== questions.length) return
    if (partie.kind === 'libre' && !partie.region && score > best) {
      localStorage.setItem(BEST_KEY, String(score))
      setBest(score)
    }
    if (partie.kind === 'defi' && readDefi() === null && partie.date === dayKey()) {
      const save = { date: partie.date, results }
      writeJson(DEFI_KEY, save)
      setDefi(save)
      const prev = readJson<SerieSave>(SERIE_KEY)
      const count = prev?.last === partie.date ? prev.count : prev?.last === yesterdayKey() ? prev.count + 1 : 1
      writeJson(SERIE_KEY, { last: partie.date, count })
      setSerie(count)
    }
  }, [finished, partie, results, questions.length, score, best])

  // Compte à rebours du prochain défi, mis à jour chaque minute sur l'accueil du jeu
  useEffect(() => {
    if (partie) return
    const timer = window.setInterval(() => setCountdown(untilMidnight()), 60000)
    return () => window.clearInterval(timer)
  }, [partie])

  const answer = useCallback(
    (code: string) => {
      if (!question || chosen) return
      setChosen(code)
      setResults((r) => [...r, { code: question.answer, mode: question.mode, ok: code === question.answer }])
      noterVisite({ pays: [question.answer] })
    },
    [question, chosen]
  )

  const next = useCallback(() => {
    setChosen(null)
    setIndex((i) => i + 1)
    focusTitre()
  }, [])

  // Clavier : 1 à 4 pour répondre, Entrée ou → pour continuer
  useEffect(() => {
    if (!question) return
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return
      if (!chosen && /^[1-4]$/.test(event.key)) {
        const code = question.choices[Number(event.key) - 1]
        if (code) {
          event.preventDefault()
          answer(code)
        }
      } else if (chosen && (event.key === 'ArrowRight' || (event.key === 'Enter' && !(target && /^(BUTTON|A)$/.test(target.tagName))))) {
        event.preventDefault()
        next()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [question, chosen, answer, next])

  const shareText = useMemo(() => {
    const origin = window.location.origin
    if (partie?.kind === 'defi' || (!partie && defi)) {
      const list = partie?.kind === 'defi' ? results : defi?.results ?? []
      const date = partie?.date ?? defi?.date ?? dayKey()
      const grid = list.map((r) => (r.ok ? '🟩' : '🟥')).join('')
      return `MonBaobab · Défi du ${dateFr(date)} : ${list.filter((r) => r.ok).length}/${list.length}\n${grid}\nÀ vous : ${origin}/jeu`
    }
    const zone = partie?.region ? ` (${REGION_LABELS[partie.region]})` : ''
    return `J’ai trouvé ${score} pays sur ${questions.length} au jeu « Devine le pays » de MonBaobab${zone}. À vous : ${origin}/jeu`
  }, [partie, defi, results, score, questions.length])

  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'Devine le pays', text: shareText })
      else {
        await navigator.clipboard.writeText(shareText)
        setCopied(true)
      }
    } catch {
      // Partage annulé
    }
  }

  const carnetPays = useMemo(() => Object.keys(readCarnet().pays).length, [partie, finished]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Rendu ----------

  const answerRegion = question ? regionOfCode(question.answer) : null
  const cardStyle = { '--mdc-region': regionColor(answerRegion) } as CSSProperties

  if (loading || (partie && questions.length === 0)) {
    return (
      <Layout>
        <div className="mdc-jeu">
          <p className="mdc-jeu-wait" role="status">
            {loading ? 'Préparation de la partie…' : 'Impossible de préparer une partie pour le moment.'}
          </p>
          {!loading && (
            <button type="button" className="mdc-btn mdc-btn--pale" onClick={quitter}>
              <ArrowLeft size={18} aria-hidden="true" /> Retour
            </button>
          )}
        </div>
      </Layout>
    )
  }

  // Accueil du jeu
  if (!partie) {
    const defiScore = defi ? defi.results.filter((r) => r.ok).length : 0
    return (
      <Layout>
        <div className="mdc-jeu">
          <header className="mdc-jeu-head">
            <p className="mdc-kicker">Jouer</p>
            <h1 ref={titre} tabIndex={-1}>
              Devine le pays
            </h1>
            <p>Une silhouette, un proverbe, une ville : saurez-vous situer les 55 pays d’Afrique ? Après chaque réponse, le pays se montre sur la carte et se présente en une phrase.</p>
          </header>

          <div className="mdc-jeu-modes">
            <article className="mdc-jeu-mode mdc-jeu-mode--defi">
              <span className="mdc-jeu-mode-icon" aria-hidden="true">
                <CalendarDays size={22} />
              </span>
              <p className="mdc-kicker">Défi du jour · {dateFr(dayKey())}</p>
              <h2>Cinq pays, les mêmes pour tout le monde</h2>
              {defi ? (
                <>
                  <p className="mdc-jeu-defi-score">
                    {defiScore}
                    <span>/{defi.results.length}</span>
                  </p>
                  <ol className="mdc-jeu-dots" aria-label={`${defiScore} bonnes réponses sur ${defi.results.length}`}>
                    {defi.results.map((r, i) => (
                      <li key={i} data-state={r.ok ? 'ok' : 'ko'} title={nameOf(r.code)} />
                    ))}
                  </ol>
                  <p>Prochain défi dans {countdown}.</p>
                  <div className="mdc-actions">
                    <button type="button" className="mdc-btn" onClick={share}>
                      <Share2 size={18} aria-hidden="true" /> {copied ? 'Résultat copié' : 'Partager mon résultat'}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p>Un nouveau défi chaque jour à minuit. Comparez votre résultat avec vos proches, sans rien dévoiler des réponses.</p>
                  <div className="mdc-actions">
                    <button type="button" className="mdc-btn" onClick={() => lancer('defi', null)}>
                      Relever le défi <ArrowRight size={18} aria-hidden="true" />
                    </button>
                  </div>
                </>
              )}
            </article>

            <article className="mdc-jeu-mode">
              <span className="mdc-jeu-mode-icon" aria-hidden="true">
                <Shuffle size={22} />
              </span>
              <p className="mdc-kicker">Partie libre</p>
              <h2>Dix questions, autant de parties que vous voulez</h2>
              <fieldset className="mdc-jeu-regions">
                <legend>Où voyager ?</legend>
                {[null, ...REGION_ORDER].map((r) => (
                  <label key={r ?? 'tout'} style={{ '--mdc-region': regionColor(r) } as CSSProperties}>
                    <input type="radio" name="mdc-jeu-region" checked={region === r} onChange={() => setRegion(r)} />
                    <span>
                      <i aria-hidden="true" />
                      {r ? REGION_LABELS[r] : 'Tout le continent'}
                    </span>
                  </label>
                ))}
              </fieldset>
              <div className="mdc-actions">
                <button type="button" className="mdc-btn" onClick={() => lancer('libre', region)}>
                  Lancer la partie <ArrowRight size={18} aria-hidden="true" />
                </button>
              </div>
            </article>
          </div>

          <ul className="mdc-jeu-stats">
            <li>
              <strong>{best}/10</strong>
              <span>Meilleur score (tout le continent)</span>
            </li>
            <li>
              <strong>{serie}</strong>
              <span>{serie > 1 ? 'Défis relevés d’affilée' : 'Défi relevé d’affilée'}</span>
            </li>
            <li>
              <strong>{carnetPays}/55</strong>
              <span>
                Pays rencontrés · <Link to="/carnet">mon carnet</Link>
              </span>
            </li>
          </ul>

          <section className="mdc-jeu-how" aria-labelledby="mdc-jeu-how-titre">
            <h2 id="mdc-jeu-how-titre">Trois sortes de questions</h2>
            <ul>
              {(['silhouette', 'proverbe', 'ville'] as Mode[]).map((m) => {
                const Icon = MODE_ICONS[m]
                return (
                  <li key={m}>
                    <Icon size={20} aria-hidden="true" />
                    <strong>{MODE_LABELS[m]}</strong>
                    <span>
                      {m === 'silhouette'
                        ? 'Reconnaître un pays à la forme de ses frontières.'
                        : m === 'proverbe'
                          ? 'Retrouver d’où vient une parole transmise de génération en génération.'
                          : 'Situer une capitale ou une ville qui compte.'}
                    </span>
                  </li>
                )
              })}
            </ul>
            <p className="mdc-jeu-keys">
              Au clavier : touches <kbd>1</kbd> à <kbd>4</kbd> pour répondre, <kbd>Entrée</kbd> pour continuer.
            </p>
          </section>
        </div>
      </Layout>
    )
  }

  const badge = partie.kind === 'defi' ? `Défi du ${dateFr(partie.date)}` : partie.region ? REGION_LABELS[partie.region] : 'Tout le continent'
  const last = results[results.length - 1]

  return (
    <Layout>
      <div className="mdc-jeu">
        {question && (
          <section className="mdc-jeu-card" style={cardStyle} aria-labelledby="mdc-jeu-question">
            <div className="mdc-jeu-top">
              <button type="button" className="mdc-jeu-quit" onClick={quitter}>
                <ArrowLeft size={16} aria-hidden="true" /> Quitter
              </button>
              <span className="mdc-jeu-badge">{badge}</span>
              <span className="mdc-jeu-score">Score : {score}</span>
            </div>

            <ol className="mdc-jeu-steps" aria-hidden="true">
              {questions.map((_, i) => (
                <li key={i} data-state={i < results.length ? (results[i].ok ? 'ok' : 'ko') : i === index ? 'current' : undefined} />
              ))}
            </ol>

            <h2 id="mdc-jeu-question" ref={titre} tabIndex={-1}>
              <span className="mdc-jeu-count">
                Question {index + 1} sur {questions.length}
              </span>
              {QUESTIONS[question.mode]}
            </h2>

            <div className="mdc-jeu-prompt" data-mode={question.mode}>
              {question.mode === 'silhouette' && question.shape ? (
                <svg viewBox={question.shape.viewBox} role="img" aria-label="Silhouette d’un pays africain">
                  <path d={question.shape.d} className="mdc-jeu-shape" />
                </svg>
              ) : question.mode === 'ville' ? (
                <p className="mdc-jeu-ville">{question.prompt}</p>
              ) : (
                <blockquote className="mdc-jeu-proverbe">« {question.prompt} »</blockquote>
              )}
            </div>

            <ul className="mdc-jeu-choices">
              {question.choices.map((code, i) => {
                const state = !chosen ? '' : code === question.answer ? 'juste' : code === chosen ? 'faux' : 'neutre'
                return (
                  <li key={code}>
                    <button type="button" data-state={state || undefined} disabled={Boolean(chosen)} onClick={() => answer(code)}>
                      <kbd aria-hidden="true">{i + 1}</kbd>
                      <span>{nameOf(code)}</span>
                      {state === 'juste' && <Check size={18} aria-label="bonne réponse" />}
                      {state === 'faux' && <X size={18} aria-label="votre réponse, fausse" />}
                    </button>
                  </li>
                )
              })}
            </ul>

            {/* Annonce pour les lecteurs d'écran : le verdict, sans relire toute la carte */}
            <p className="sr-only" aria-live="assertive">
              {chosen && last ? (last.ok ? `Bonne réponse : ${nameOf(question.answer)}.` : `Raté. C’était ${nameOf(question.answer)}.`) : ''}
            </p>

            {chosen && (
              <div className="mdc-jeu-reveal">
                {CAPITAL_COORDS[question.answer] && (
                  <div className="mdc-jeu-situer" aria-hidden="true">
                    <AfricaRelief id="mdc-jeu-carte">
                      {(() => {
                        const p = projectOnAfrica(CAPITAL_COORDS[question.answer])
                        return (
                          <>
                            <circle cx={p.x} cy={p.y} r="46" fill="var(--mdc-region)" opacity="0.35" />
                            <circle cx={p.x} cy={p.y} r="17" fill="var(--mdc-region)" stroke="var(--brand-blanc)" strokeWidth="7" />
                          </>
                        )
                      })()}
                    </AfricaRelief>
                  </div>
                )}
                <div className="mdc-jeu-reveal-text">
                  <p className="mdc-jeu-verdict" data-ok={chosen === question.answer || undefined}>
                    {chosen === question.answer ? 'Bien vu !' : 'Pas cette fois.'}
                  </p>
                  <h3>
                    {nameOf(question.answer)}
                    <span>{answerRegion ? REGION_LABELS[answerRegion] : ''}</span>
                  </h3>
                  {question.detail && <p className="mdc-jeu-detail">{question.detail}</p>}
                  {getCountryDiscoveryDefault(question.answer)?.oneSentenceSummary && <p>{getCountryDiscoveryDefault(question.answer)?.oneSentenceSummary}</p>}
                </div>
                <div className="mdc-actions mdc-jeu-reveal-actions">
                    <button type="button" className="mdc-btn" onClick={next}>
                      {index + 1 < questions.length ? 'Question suivante' : 'Voir mon résultat'} <ArrowRight size={18} aria-hidden="true" />
                    </button>
                    <Link to={`/country/${question.answer.toLowerCase()}`} className="mdc-link">
                      Découvrir {nameOf(question.answer)}
                    </Link>
                </div>
              </div>
            )}
          </section>
        )}

        {finished && (
          <section className="mdc-jeu-card mdc-jeu-fin" aria-labelledby="mdc-jeu-fin-titre">
            <p className="mdc-kicker">{partie.kind === 'defi' ? `Défi du ${dateFr(partie.date)} terminé` : `Partie terminée · ${badge}`}</p>
            <h2 id="mdc-jeu-fin-titre" ref={titre} tabIndex={-1}>
              {score}
              <span>/{questions.length}</span>
            </h2>
            <ol className="mdc-jeu-dots" aria-hidden="true">
              {results.map((r, i) => (
                <li key={i} data-state={r.ok ? 'ok' : 'ko'} />
              ))}
            </ol>
            <p>{verdict(score, questions.length)}</p>
            {partie.kind === 'defi' ? (
              <p className="mdc-jeu-fin-meta">
                {serie > 1 ? `${serie} défis relevés d’affilée. ` : ''}Prochain défi dans {untilMidnight()}.
              </p>
            ) : (
              !partie.region && <p className="mdc-jeu-fin-meta">Meilleur score : {Math.max(best, score)}/10.</p>
            )}

            <div className="mdc-actions">
              {partie.kind === 'libre' ? (
                <button type="button" className="mdc-btn" onClick={() => lancer('libre', partie.region)}>
                  <RotateCcw size={18} aria-hidden="true" /> Rejouer
                </button>
              ) : (
                <button type="button" className="mdc-btn" onClick={() => lancer('libre', null)}>
                  <Shuffle size={18} aria-hidden="true" /> Une partie libre
                </button>
              )}
              <button type="button" className="mdc-btn mdc-btn--pale" onClick={share}>
                <Share2 size={18} aria-hidden="true" /> {copied ? 'Résultat copié' : partie.kind === 'defi' ? 'Partager mon résultat' : 'Défier quelqu’un'}
              </button>
              <button type="button" className="mdc-link mdc-jeu-linkbtn" onClick={quitter}>
                Accueil du jeu
              </button>
            </div>

            <div className="mdc-jeu-recap">
              <h3>Les pays de cette partie</h3>
              <ol>
                {results.map((r, i) => {
                  const Icon = MODE_ICONS[r.mode]
                  return (
                    <li key={i} data-ok={r.ok || undefined} style={{ '--mdc-region': regionColor(regionOfCode(r.code)) } as CSSProperties}>
                      <span className="mdc-jeu-recap-mark">{r.ok ? <Check size={16} aria-label="trouvé" /> : <X size={16} aria-label="manqué" />}</span>
                      <Icon size={16} aria-label={MODE_LABELS[r.mode]} />
                      <Link to={`/country/${r.code.toLowerCase()}`}>{nameOf(r.code)}</Link>
                    </li>
                  )
                })}
              </ol>
            </div>
          </section>
        )}
      </div>
    </Layout>
  )
}
