import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Check, RotateCcw, Share2, X } from 'lucide-react'
import { Layout } from '../components/Layout/Layout'
import { allAfricanCountries } from '../data/allAfricanCountries'
import { getCountryDiscoveryDefault } from '../data/countryDiscoveryDefaults'
import { proverbService } from '../services/api'
import { useSeo } from '../seo/useSeo'
import { findCountryCodes, normalize, REGION_COLORS, REGION_LABELS, regionOfCode } from '../utils/afrique'
import { loadCityIndex, noterVisite } from '../utils/decouverte'
import '../components/Decouverte/Decouverte.css'

// « Devine le pays » : dix questions (silhouette, proverbe, ville), des choix souvent voisins.
// Après chaque réponse, le pays se présente en une phrase : on apprend en jouant.

type Mode = 'silhouette' | 'proverbe' | 'ville'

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

const ROUNDS = 10
const BEST_KEY = 'mb:jeu:meilleur'
const CODES = allAfricanCountries.map((c) => c.id.toUpperCase())
const nameOf = (code: string) => allAfricanCountries.find((c) => c.id.toUpperCase() === code)?.nameFr ?? code

// Ville qui porte le nom de son pays (Djibouti, Tunis, Alger, São Tomé…) : la question serait donnée
const tropFacile = (ville: string, code: string) => {
  const v = normalize(ville).replace(/[^a-z]/g, '')
  const p = normalize(nameOf(code)).replace(/[^a-z]/g, '')
  return v.length >= 4 && (p.includes(v) || v.includes(p))
}

const shuffle = <T,>(list: T[]) => {
  const copy = [...list]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

/** Trois mauvaises réponses : deux de la même région (plus difficile, plus instructif), une d'ailleurs */
const distractors = (answer: string) => {
  const region = regionOfCode(answer)
  const same = shuffle(CODES.filter((c) => c !== answer && regionOfCode(c) === region)).slice(0, 2)
  const other = shuffle(CODES.filter((c) => c !== answer && !same.includes(c))).slice(0, 3 - same.length)
  return shuffle([answer, ...same, ...other])
}

const buildGame = async (): Promise<Question[]> => {
  const [cities, proverbs] = await Promise.all([
    loadCityIndex(),
    proverbService
      .getAll({ limit: 200 })
      .then((r) => (r.data?.data ?? []) as Array<{ text: string; countryName?: string; language?: string }>)
      .catch(() => []),
  ])
  const proverbPool = shuffle(
    proverbs
      .map((p) => ({ text: p.text.replace(/^[«"\s]+|[»"\s]+$/g, ''), code: findCountryCodes(p.countryName)[0], language: p.language }))
      .filter((p) => p.code && CODES.includes(p.code))
  )
  const cityPool = shuffle(cities.filter((c) => (c.t === 'capital' || c.d) && !tropFacile(c.n, c.c)))
  const shapePool = shuffle(CODES.filter((c) => c !== 'EH'))

  const modes: Mode[] = shuffle(['silhouette', 'silhouette', 'silhouette', 'silhouette', 'proverbe', 'proverbe', 'proverbe', 'ville', 'ville', 'ville'])
  const used = new Set<string>()
  const planned: Array<Question | { mode: 'silhouette'; answer: string }> = []
  for (const mode of modes) {
    if (mode === 'proverbe') {
      const p = proverbPool.find((x) => !used.has(x.code))
      if (p) {
        used.add(p.code)
        planned.push({ mode, answer: p.code, choices: distractors(p.code), prompt: `« ${p.text} »`, detail: p.language ? `Proverbe en ${p.language.toLowerCase()}` : undefined })
        continue
      }
    }
    if (mode === 'ville') {
      const c = cityPool.find((x) => !used.has(x.c))
      if (c) {
        used.add(c.c)
        planned.push({ mode, answer: c.c, choices: distractors(c.c), prompt: c.n })
        continue
      }
    }
    const code = shapePool.find((x) => !used.has(x))
    if (!code) continue
    used.add(code)
    planned.push({ mode: 'silhouette', answer: code })
  }
  // Les silhouettes se chargent en même temps plutôt qu'une à une
  const questions = (
    await Promise.all(
      planned.map(async (q): Promise<Question | null> => {
        if ('choices' in q) return q
        const geo = await fetch(`/geo/pays/${q.answer.toLowerCase()}.json`)
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null)
        return geo ? { mode: 'silhouette', answer: q.answer, choices: distractors(q.answer), prompt: '', shape: { d: geo.country, viewBox: geo.viewBox } } : null
      })
    )
  ).filter((q): q is Question => q !== null)
  return questions.slice(0, ROUNDS)
}

const QUESTIONS: Record<Mode, string> = {
  silhouette: 'Quel pays a cette silhouette ?',
  proverbe: 'De quel pays vient ce proverbe ?',
  ville: 'Dans quel pays se trouve cette ville ?',
}

export const Jeu = () => {
  const [questions, setQuestions] = useState<Question[] | null>(null)
  const [index, setIndex] = useState(0)
  const [chosen, setChosen] = useState<string | null>(null)
  const [score, setScore] = useState(0)
  const [best, setBest] = useState(() => Number(localStorage.getItem(BEST_KEY) || 0))
  const [copied, setCopied] = useState(false)
  const partie = useRef(0)
  const titre = useRef<HTMLHeadingElement>(null)

  useSeo({
    path: '/jeu',
    title: 'Devine le pays : le jeu de MonBaobab',
    description: 'Silhouettes, proverbes et villes : dix questions pour (re)découvrir les 55 pays d’Afrique.',
  })

  const start = useCallback(() => {
    setQuestions(null)
    setIndex(0)
    setChosen(null)
    setScore(0)
    setCopied(false)
    // Une partie relancée avant la fin du chargement ne doit pas être écrasée par la précédente
    const id = ++partie.current
    buildGame().then((list) => {
      if (id === partie.current) setQuestions(list)
    })
  }, [])

  useEffect(() => start(), [start])

  const question = questions?.[index]
  const finished = Boolean(questions && index >= questions.length)

  useEffect(() => {
    if (finished && score > best) {
      localStorage.setItem(BEST_KEY, String(score))
      setBest(score)
    }
  }, [finished, score, best])

  const answer = (code: string) => {
    if (!question || chosen) return
    setChosen(code)
    if (code === question.answer) setScore((s) => s + 1)
    noterVisite({ pays: [question.answer] })
  }

  const next = () => {
    setChosen(null)
    setIndex((i) => i + 1)
    // Le focus revient sur la question (il restait sur un bouton désactivé)
    window.requestAnimationFrame(() => titre.current?.focus())
  }

  const shareText = useMemo(
    () => `J’ai trouvé ${score} pays sur ${questions?.length ?? ROUNDS} au jeu « Devine le pays » de MonBaobab. À vous : ${window.location.origin}/jeu`,
    [score, questions]
  )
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

  const region = question ? regionOfCode(question.answer) : null
  const style = { '--mdc-region': region ? REGION_COLORS[region] : 'var(--brand-sauge)' } as CSSProperties

  return (
    <Layout>
      <div className="mdc-jeu">
        <header className="mdc-jeu-head">
          <p className="mdc-kicker">Jouer</p>
          <h1>Devine le pays</h1>
          <p>Dix questions : des silhouettes, des proverbes, des villes. Après chaque réponse, le pays se présente en une phrase.</p>
        </header>

        {!questions && <p className="mdc-jeu-wait">Préparation de la partie…</p>}

        {question && (
          <section className="mdc-jeu-card" style={style} aria-live="polite">
            <div className="mdc-jeu-progress">
              <span>
                Question {index + 1} / {questions!.length}
              </span>
              <span>Score : {score}</span>
            </div>
            <h2 ref={titre} tabIndex={-1}>
              {QUESTIONS[question.mode]}
            </h2>
            <div className="mdc-jeu-prompt">
              {question.mode === 'silhouette' && question.shape ? (
                <svg viewBox={question.shape.viewBox} role="img" aria-label="Silhouette d’un pays africain">
                  <path d={question.shape.d} className="mdc-jeu-shape" />
                </svg>
              ) : (
                <p className={question.mode === 'ville' ? 'mdc-jeu-ville' : 'mdc-jeu-proverbe'}>{question.prompt}</p>
              )}
            </div>
            <ul className="mdc-jeu-choices">
              {question.choices.map((code) => {
                const state = !chosen ? '' : code === question.answer ? 'juste' : code === chosen ? 'faux' : 'neutre'
                return (
                  <li key={code}>
                    <button type="button" data-state={state || undefined} disabled={Boolean(chosen)} onClick={() => answer(code)}>
                      {nameOf(code)}
                      {state === 'juste' && <Check size={18} aria-label="bonne réponse" />}
                      {state === 'faux' && <X size={18} aria-label="mauvaise réponse" />}
                    </button>
                  </li>
                )
              })}
            </ul>
            {chosen && (
              <div className="mdc-jeu-reveal">
                <p className="mdc-kicker">
                  {chosen === question.answer ? 'Bien vu' : `C’était : ${nameOf(question.answer)}`} · {region ? REGION_LABELS[region] : ''}
                </p>
                {question.detail && <p className="mdc-jeu-detail">{question.detail}</p>}
                <p>{getCountryDiscoveryDefault(question.answer)?.oneSentenceSummary}</p>
                <div className="mdc-actions">
                  <button type="button" className="mdc-btn" onClick={next}>
                    {index + 1 < questions!.length ? 'Question suivante' : 'Voir mon score'} <ArrowRight size={18} aria-hidden="true" />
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
          <section className="mdc-jeu-card mdc-jeu-fin">
            <p className="mdc-kicker">Partie terminée</p>
            <h2>
              {score} / {questions!.length}
            </h2>
            <p>
              {score >= 8 ? 'Un vrai voyageur du continent.' : score >= 5 ? 'Une belle exploration : encore quelques pays à découvrir.' : 'Chaque partie fait découvrir de nouveaux pays.'}{' '}
              Meilleur score : {Math.max(best, score)}.
            </p>
            <div className="mdc-actions">
              <button type="button" className="mdc-btn" onClick={start}>
                <RotateCcw size={18} aria-hidden="true" /> Rejouer
              </button>
              <button type="button" className="mdc-btn mdc-btn--pale" onClick={share}>
                <Share2 size={18} aria-hidden="true" /> {copied ? 'Lien copié' : 'Défier quelqu’un'}
              </button>
              <Link to="/carnet" className="mdc-link">
                Voir mon carnet de découvertes
              </Link>
            </div>
          </section>
        )}
      </div>
    </Layout>
  )
}
