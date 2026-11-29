import { decouverteService } from '../services/api'
import { regionOfCode, type Region } from './afrique'

// Découverte : carnet (ce que le visiteur a déjà vu), « Surprends-moi », « Un jour, un lieu ».
// Le carnet vit dans le navigateur : pas de compte nécessaire, rien n'est envoyé au serveur.

// ---------- Index des villes (généré par scripts/generer-cartes-pays.mjs) ----------

export interface CityEntry {
  c: string // pays (ISO)
  id: string
  n: string // nom
  t: string // type
  la: number
  lo: number
  r?: string // région administrative
  d?: string // description rédigée
}

let cityIndex: Promise<CityEntry[]> | null = null
export const loadCityIndex = (): Promise<CityEntry[]> =>
  (cityIndex ??= fetch('/geo/villes.json')
    .then((r) => (r.ok ? (r.json() as Promise<CityEntry[]>) : []))
    .catch(() => []))

export const cityPath = (city: { c: string; id: string }) => `/country/${city.c.toLowerCase()}?ville=${city.id}#carte`

// ---------- Carnet de découvertes ----------

const KEY = 'mb:carnet'

export interface Carnet {
  pays: Record<string, number> // code → date de première visite
  villes: Record<string, number> // « CI/abidjan » → date
  contenus: Record<string, number> // « figure:<id> » → date
  derniereRegion?: Region
}

const empty = (): Carnet => ({ pays: {}, villes: {}, contenus: {} })

export const readCarnet = (): Carnet => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null')
    return raw && typeof raw === 'object' ? { ...empty(), ...raw } : empty()
  } catch {
    return empty()
  }
}

const write = (carnet: Carnet) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(carnet))
    window.dispatchEvent(new Event('mb:carnet'))
  } catch {
    // Navigation privée pleine : le carnet n'est simplement pas gardé
  }
}

/** Note une visite (pays, ville, contenu) et la dernière région parcourue */
export const noterVisite = ({ pays = [], ville, contenu }: { pays?: string[]; ville?: string; contenu?: string }) => {
  const carnet = readCarnet()
  const now = Date.now()
  for (const code of pays) if (code && !carnet.pays[code]) carnet.pays[code] = now
  if (ville && !carnet.villes[ville]) carnet.villes[ville] = now
  if (contenu && !carnet.contenus[contenu]) carnet.contenus[contenu] = now
  const region = regionOfCode(pays[0])
  if (region) carnet.derniereRegion = region
  write(carnet)
}

export const effacerCarnet = () => write(empty())

// ---------- Surprends-moi ----------

const PATHS: Record<string, string> = { figure: 'figures', event: 'timeline', story: 'stories', proverb: 'proverbs' }

/**
 * Une découverte au hasard, dans une autre région que la dernière visitée et pas encore vue
 * si possible : un contenu (personnalité, date, récit, proverbe) ou, une fois sur trois, une ville.
 */
export const surprise = async (): Promise<string> => {
  const carnet = readCarnet()
  const ailleurs = (codes: string[]) => {
    const region = regionOfCode(codes[0])
    return Boolean(region) && region !== carnet.derniereRegion
  }

  if (Math.random() < 0.34) {
    const cities = (await loadCityIndex()).filter((c) => c.d && ailleurs([c.c]) && !carnet.villes[`${c.c}/${c.id}`])
    if (cities.length) return cityPath(cities[Math.floor(Math.random() * cities.length)])
  }

  try {
    const { data } = await decouverteService.hasard()
    const items: Array<{ type: string; _id: string; slug?: string; codes: string[] }> = data?.data ?? []
    const nouveaux = items.filter((item) => !carnet.contenus[`${item.type}:${item._id}`])
    const pick =
      nouveaux.find((item) => ailleurs(item.codes)) ?? items.find((item) => ailleurs(item.codes)) ?? nouveaux[0] ?? items[0]
    if (pick) return `/${PATHS[pick.type]}/${pick.slug || pick._id}`
  } catch {
    // Pas de réseau vers l'API : on se rabat sur une ville
  }
  const cities = (await loadCityIndex()).filter((c) => c.d)
  return cities.length ? cityPath(cities[Math.floor(Math.random() * cities.length)]) : '/map'
}

// ---------- Un jour, un lieu ----------

const JOUR_MS = 24 * 60 * 60 * 1000

/** La même ville pour tout le monde, toute la journée (parmi les villes présentées) */
export const lieuDuJour = async (): Promise<CityEntry | null> => {
  const cities = (await loadCityIndex()).filter((c) => c.d).sort((a, b) => `${a.c}${a.id}`.localeCompare(`${b.c}${b.id}`))
  if (!cities.length) return null
  const jour = Math.floor(Date.now() / JOUR_MS)
  // Pas premier : on parcourt toutes les villes, en sautant d'une région à l'autre
  return cities[(jour * 7919) % cities.length]
}
