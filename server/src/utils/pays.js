// Reconnaître les pays cités dans un texte, côté serveur. Même logique et mêmes alias que
// src/utils/afrique.ts (findCountryCodes) : les deux doivent rester alignés.

/** Nom français des 55 territoires (repris de src/data/allAfricanCountries.ts) */
export const COUNTRY_NAMES = {
  'MA': 'Maroc',
  'SN': 'Sénégal',
  'GH': 'Ghana',
  'DZ': 'Algérie',
  'TN': 'Tunisie',
  'LY': 'Libye',
  'EG': 'Égypte',
  'SD': 'Soudan',
  'SS': 'Soudan du Sud',
  'EH': 'Sahara occidental',
  'MR': 'Mauritanie',
  'GM': 'Gambie',
  'GW': 'Guinée-Bissau',
  'GN': 'Guinée',
  'SL': 'Sierra Leone',
  'LR': 'Libéria',
  'CI': 'Côte d’Ivoire',
  'TG': 'Togo',
  'BJ': 'Bénin',
  'NG': 'Nigeria',
  'NE': 'Niger',
  'ML': 'Mali',
  'BF': 'Burkina Faso',
  'TD': 'Tchad',
  'CM': 'Cameroun',
  'CF': 'République centrafricaine',
  'GQ': 'Guinée équatoriale',
  'GA': 'Gabon',
  'CG': 'Congo',
  'CD': 'RD Congo',
  'AO': 'Angola',
  'ST': 'São Tomé-et-Príncipe',
  'CV': 'Cap-Vert',
  'ER': 'Érythrée',
  'ET': 'Éthiopie',
  'DJ': 'Djibouti',
  'SO': 'Somalie',
  'KE': 'Kenya',
  'UG': 'Ouganda',
  'RW': 'Rwanda',
  'BI': 'Burundi',
  'TZ': 'Tanzanie',
  'MW': 'Malawi',
  'ZM': 'Zambie',
  'ZW': 'Zimbabwe',
  'BW': 'Botswana',
  'MZ': 'Mozambique',
  'MG': 'Madagascar',
  'ZA': 'Afrique du Sud',
  'LS': 'Lesotho',
  'SZ': 'Eswatini',
  'NA': 'Namibie',
  'MU': 'Maurice',
  'SC': 'Seychelles',
  'KM': 'Comores'
}

// Noms anciens, régions historiques et grandes villes, rattachés au pays actuel
export const ALIASES = [
  ['republique democratique du congo', 'CD'],
  ['rdc', 'CD'],
  ['haute-volta', 'BF'],
  ['abyssinie', 'ET'],
  ['zaire', 'CD'],
  ['congo-kinshasa', 'CD'],
  ['congo-brazzaville', 'CG'],
  ['gold coast', 'GH'],
  ["cote-de-l'or", 'GH'],
  ['tanganyika', 'TZ'],
  ['liberia', 'LR'],
  ['swaziland', 'SZ'],
  ['carthage', 'TN'],
  ['koush', 'SD'],
  ['nubie', 'SD'],
  ['meroe', 'SD'],
  ['kerma', 'SD'],
  ['axoum', 'ET'],
  ['zanzibar', 'TZ'],
  ['dahomey', 'BJ'],
  ['abomey', 'BJ'],
  ['zazzau', 'NG'],
  ['zaria', 'NG'],
  ['tombouctou', 'ML'],
  ['djenne', 'ML'],
  ['dakar', 'SN'],
  ['saint-louis du senegal', 'SN'],
  ['abidjan', 'CI'],
  ['lagos', 'NG'],
  ['abuja', 'NG'],
  ['accra', 'GH'],
  ['kumasi', 'GH'],
  ['bamako', 'ML'],
  ['ouagadougou', 'BF'],
  ['niamey', 'NE'],
  ['lome', 'TG'],
  ['cotonou', 'BJ'],
  ['conakry', 'GN'],
  ['le caire', 'EG'],
  ['alexandrie', 'EG'],
  ['tunis', 'TN'],
  ['alger', 'DZ'],
  ['casablanca', 'MA'],
  ['marrakech', 'MA'],
  ['fes', 'MA'],
  ['kinshasa', 'CD'],
  ['brazzaville', 'CG'],
  ['douala', 'CM'],
  ['yaounde', 'CM'],
  ['libreville', 'GA'],
  ['luanda', 'AO'],
  ['nairobi', 'KE'],
  ['mombasa', 'KE'],
  ['addis-abeba', 'ET'],
  ['kigali', 'RW'],
  ['kampala', 'UG'],
  ['dar es salaam', 'TZ'],
  ['johannesburg', 'ZA'],
  ['le cap', 'ZA'],
  ['soweto', 'ZA'],
  ['maputo', 'MZ'],
  ['harare', 'ZW'],
  ['antananarivo', 'MG'],
]

const normalize = (value) =>
  String(value)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’`]/g, "'")
    .toLowerCase()

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Les noms les plus longs d'abord : « soudan du sud » avant « soudan », « guinee-bissau » avant « guinee »
const MATCHERS = [...Object.entries(COUNTRY_NAMES).map(([code, name]) => [normalize(name), code]), ...ALIASES]
  .sort((a, b) => b[0].length - a[0].length)
  .map(([name, code]) => [new RegExp(`(^|[^a-z])${escapeRegExp(name)}(?![a-z])`), code])

/** Codes pays (ISO) cités dans les textes donnés, dans l'ordre d'apparition (même règle que le site). */
export const findCountryCodes = (...texts) => {
  const found = []
  for (const raw of texts.flat()) {
    if (!raw) continue
    let text = normalize(raw)
    const hits = []
    for (const [pattern, code] of MATCHERS) {
      const match = pattern.exec(text)
      if (match) {
        hits.push([match.index, code])
        // Masque le nom trouvé : « soudan » ne retrouve pas « soudan du sud »
        text = text.slice(0, match.index) + match[0].replace(/./g, ' ') + text.slice(match.index + match[0].length)
      }
    }
    for (const [, code] of hits.sort((a, b) => a[0] - b[0])) if (!found.includes(code)) found.push(code)
  }
  return found
}

// ---------- Recherche en base (MongoDB 7, PCRE) ----------

const VARIANTES = { a: 'aàâäáã', c: 'cç', e: 'eéèêë', i: 'iîïí', o: 'oôöó', u: 'uùûüú' }
const LETTRE = Object.fromEntries(Object.values(VARIANTES).flatMap((chars) => [...chars].map((char) => [char, chars])))
const fold = (name) =>
  [...normalize(name)]
    .map((char) => (LETTRE[char] ? `[${LETTRE[char]}]` : /[-' ]/.test(char) ? "[-‐–'’\\s]" : escapeRegExp(char)))
    .join('')

// Noms courts contenus dans des noms plus longs : on écarte la suite qui désigne un autre pays
const EXCLUSIONS = {
  SD: "(?![-‐–\\s]+du\\s+sud)",
  GN: "(?![-‐–\\s]+(?:bissau|[ée]quatoriale))",
  CG: "(?<!d[ée]mocratique du )",
}

/**
 * Expression pour retrouver un pays dans un champ texte en base : nom français et alias, insensible
 * aux accents, en mot entier (« Niger » ne trouve pas « Nigeria »).
 */
export const countryTextRegExp = (code) => {
  const names = [COUNTRY_NAMES[code], ...ALIASES.filter(([, c]) => c === code).map(([name]) => name)].filter(Boolean)
  if (names.length === 0) return null
  const before = code === 'CG' ? EXCLUSIONS.CG : ''
  const after = code === 'CG' ? '' : EXCLUSIONS[code] || ''
  return new RegExp(`(?<![\\p{L}])${before}(?:${names.map(fold).join('|')})(?![\\p{L}])${after}`, 'i')
}
