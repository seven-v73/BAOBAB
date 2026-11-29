import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Share2 } from 'lucide-react'
import { AfricaRelief } from '../AfricaRelief/AfricaRelief'
import { projectOnAfrica } from '../../data/africaGeo'
import { cityService, decouverteService, proverbService } from '../../services/api'
import { countryNameOf, REGION_COLORS, REGION_LABELS, regionOfCode } from '../../utils/afrique'
import { cityPath, lieuDuJour, type CityEntry } from '../../utils/decouverte'
import { lienContenu } from '../../utils/liens'
import './Decouverte.css'

// « Un jour, un lieu » : la même ville pour tout le monde, chaque jour, avec un proverbe de son pays.

const today = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })

interface Extra {
  description?: string
  image?: { url: string; caption?: string; credit?: string }
}

export const LieuDuJour = () => {
  const [city, setCity] = useState<CityEntry | null>(null)
  const [extra, setExtra] = useState<Extra>({})
  const [proverb, setProverb] = useState<{ _id: string; slug?: string; text: string; language?: string } | null>(null)

  useEffect(() => {
    let cancelled = false
    lieuDuJour().then(async (picked) => {
      if (cancelled || !picked) return
      setCity(picked)
      const code = picked.c.toLowerCase()
      const [villes, proverbes] = await Promise.all([
        cityService.getByCountry(code).then((r) => r.data?.data ?? []).catch(() => []),
        proverbService
          .getAll({ countryName: countryNameOf(picked.c), limit: 30 })
          .then((r) => r.data?.data ?? [])
          .catch(() => []),
      ])
      if (cancelled) return
      const fiche = villes.find((v: { cityId: string }) => v.cityId === picked.id)
      // La recherche par nom est large (« Niger » trouve « Nigeria ») : on garde le pays exact
      const fold = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
      const nom = fold(countryNameOf(picked.c))
      const duPays = proverbes.filter((p: { countryName?: string }) => fold(p.countryName ?? '') === nom)
      setExtra({ description: fiche?.description, image: fiche?.images?.[0] })
      if (duPays.length) setProverb(duPays[Math.floor(Date.now() / 86400000) % duPays.length])
    })
    return () => {
      cancelled = true
    }
  }, [])

  if (!city) return null
  const region = regionOfCode(city.c)
  const point = projectOnAfrica([city.la, city.lo])
  const color = region ? REGION_COLORS[region] : 'var(--brand-sauge)'

  return (
    <section className="mbd-jour" aria-labelledby="mbd-jour-titre" style={{ '--mbd-region': color } as CSSProperties}>
      <div className="mbd-jour-media">
        {extra.image?.url ? (
          <figure>
            <img src={extra.image.url} alt={extra.image.caption || city.n} loading="lazy" />
            {extra.image.credit && <figcaption>{extra.image.credit}</figcaption>}
          </figure>
        ) : (
          <AfricaRelief id="mbd-jour-carte" className="mbd-jour-carte">
            <circle cx={point.x} cy={point.y} r="34" fill={color} opacity="0.3" />
            <circle cx={point.x} cy={point.y} r="12" fill={color} stroke="var(--brand-blanc)" strokeWidth="6" />
          </AfricaRelief>
        )}
      </div>
      <div className="mbd-jour-text">
        <p className="mbd-kicker">Un jour, un lieu · {today.format(new Date())}</p>
        <h2 id="mbd-jour-titre">{city.n}</h2>
        <p className="mbd-place">
          <i aria-hidden="true" />
          {[countryNameOf(city.c), region && REGION_LABELS[region]].filter(Boolean).join(' · ')}
        </p>
        <p className="mbd-desc">{extra.description || city.d}</p>
        {proverb && (
          <Link to={lienContenu('proverbs', proverb)} className="mbd-proverbe">
            <span className="mbd-kicker">Un proverbe d’ici{proverb.language ? ` · ${proverb.language}` : ''}</span>
            <q>{proverb.text.replace(/^[«"\s]+|[»"\s]+$/g, '')}</q>
          </Link>
        )}
        <div className="mbd-actions">
          <Link to={cityPath(city)} className="mbd-btn">
            Découvrir {city.n} <ArrowRight size={18} aria-hidden="true" />
          </Link>
          <a href={decouverteService.imageVille(city.c, city.id)} className="mbd-link" target="_blank" rel="noopener" download={`${city.id}-monbaobab.png`}>
            <Share2 size={16} aria-hidden="true" /> Image à partager
          </a>
        </div>
      </div>
    </section>
  )
}

/** Trois façons de voyager : parcours, frise, jeu (accueil) */
export const FaconsDeVoyager = () => (
  <section className="mbd-facons" aria-labelledby="mbd-facons-titre">
    <h2 id="mbd-facons-titre">Trois façons de voyager</h2>
    <ul>
      <li>
        <Link to="/parcours" className="mbd-facon mbd-facon--parcours">
          <span className="mbd-kicker">Parcours</span>
          <strong>Suivre une histoire de ville en ville</strong>
          <span>La carte avance avec le récit, étape par étape.</span>
          <ArrowRight size={18} aria-hidden="true" />
        </Link>
      </li>
      <li>
        <Link to="/frise" className="mbd-facon mbd-facon--frise">
          <span className="mbd-kicker">Frise</span>
          <strong>5 000 ans en un geste</strong>
          <span>De Kerma aux indépendances, le continent s’allume époque par époque.</span>
          <ArrowRight size={18} aria-hidden="true" />
        </Link>
      </li>
      <li>
        <Link to="/jeu" className="mbd-facon mbd-facon--jeu">
          <span className="mbd-kicker">Jouer</span>
          <strong>Devine le pays</strong>
          <span>Une silhouette, un proverbe, une ville : saurez-vous les situer ?</span>
          <ArrowRight size={18} aria-hidden="true" />
        </Link>
      </li>
    </ul>
  </section>
)
