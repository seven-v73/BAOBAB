/**
 * Crée un premier parcours narratif, « Sur les pas de Mansa Musa », en BROUILLON.
 * Il n'apparaît pas sur le site : l'équipe le relit dans l'admin (Parcours), le corrige et le publie.
 *
 *   node server/src/scripts/parcoursExemple.js              # simulation : montre ce qui serait créé
 *   node server/src/scripts/parcoursExemple.js --appliquer  # crée le brouillon (une seule fois)
 *
 * Les étapes renvoient aux contenus existants (Mansa Musa, Soundiata Keïta, dates, récit) retrouvés
 * par leur titre ; un contenu introuvable est simplement omis.
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import mongoose from 'mongoose'
import Parcours from '../models/Parcours.js'
import HistoricalFigure from '../models/HistoricalFigure.js'
import TimelineEvent from '../models/TimelineEvent.js'
import Story from '../models/Story.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: path.resolve(__dirname, '../../.env') })
const APPLIQUER = process.argv.includes('--appliquer')

const TITRE = 'Sur les pas de Mansa Musa'

const fold = (t) => new RegExp(String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[’']/g, "['’]"), 'i')
const figure = async (nom) => {
  const d = await HistoricalFigure.findOne({ name: fold(nom) }).select('_id').lean()
  return d && { type: 'figure', ref: String(d._id) }
}
const date = async (titre) => {
  const d = await TimelineEvent.findOne({ title: fold(titre) }).select('_id').lean()
  return d && { type: 'event', ref: String(d._id) }
}
const recit = async (titre) => {
  const d = await Story.findOne({ title: fold(titre) }).select('_id').lean()
  return d && { type: 'story', ref: String(d._id) }
}

const main = async () => {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 })
  if (await Parcours.exists({ titre: TITRE })) {
    console.log(`« ${TITRE} » existe déjà : rien à faire.`)
    return
  }

  const liens = async (...promesses) => (await Promise.all(promesses)).filter(Boolean)

  const parcours = {
    titre: TITRE,
    sousTitre: 'De Niani à La Mecque, puis de Gao à Tombouctou : le pèlerinage de 1324 qui fit connaître l’empire du Mali bien au-delà du Sahara.',
    intro:
      'Au début du XIVe siècle, Mansa Musa règne sur l’empire du Mali, l’un des plus vastes États de l’Afrique de l’Ouest. En 1324, il part en pèlerinage vers La Mecque avec une suite nombreuse. ' +
      'Les chroniqueurs arabes, surtout al-Umari, qui recueille au Caire des témoignages une douzaine d’années plus tard, décrivent son passage et l’or qu’il y dépense. ' +
      'Ce parcours suit le voyage étape par étape. Les chiffres transmis par ces sources sont rapportés comme tels : ils disent l’impression laissée, pas une comptabilité.',
    duree: 8,
    nature: 'interpretation',
    statut: 'brouillon',
    etapes: [
      {
        lieu: 'Niani',
        pays: 'GN',
        lat: 11.37,
        lon: -8.38,
        periode: 'Début du XIVe siècle',
        titre: 'Au cœur de l’empire',
        texte:
          'Mansa Musa accède au pouvoir au début du XIVe siècle. L’empire, fondé selon la tradition par Soundiata Keïta au XIIIe siècle, tient alors les routes de l’or entre la savane et le Sahara. ' +
          'La tradition désigne Niani, dans l’actuelle Guinée, comme sa capitale ; l’emplacement exact de la capitale reste discuté par les historiens.',
        liens: await liens(figure('Mansa Musa'), figure('Soundiata'), date('Fondation de l’empire du Mali')),
      },
      {
        lieu: 'Le Caire',
        pays: 'EG',
        ville: 'le-caire',
        lat: 30.04,
        lon: 31.24,
        periode: '1324',
        titre: 'L’or au Caire',
        texte:
          'En 1324, la caravane arrive au Caire, alors capitale du sultanat mamelouk. Selon al-Umari, Mansa Musa y dépense et distribue tant d’or que son cours baisse durablement sur le marché de la ville. ' +
          'Les récits de ce séjour font connaître le Mali jusqu’en Méditerranée : quelques décennies plus tard, l’Atlas catalan (1375) le représente, couronné, tenant une pépite d’or.',
        liens: await liens(date('Pèlerinage de Mansa Musa'), recit('pèlerinage de Mansa Musa')),
      },
      {
        lieu: 'La Mecque',
        lat: 21.42,
        lon: 39.83,
        periode: '1324-1325',
        titre: 'Le pèlerinage',
        texte:
          'Mansa Musa accomplit le pèlerinage. Il en revient accompagné de lettrés et d’artisans, parmi lesquels, selon la tradition, le poète et architecte andalou Abu Ishaq es-Sahéli.',
        liens: [],
      },
      {
        lieu: 'Gao',
        pays: 'ML',
        ville: 'gao',
        lat: 16.27,
        lon: -0.04,
        periode: 'Vers 1325',
        titre: 'Gao, sur le Niger',
        texte:
          'Vers cette époque, Gao, grande ville du Niger, passe sous l’autorité du Mali. La tradition rapporte que Mansa Musa y fait bâtir une mosquée. Un siècle et demi plus tard, Gao sera la capitale de l’empire songhaï.',
        liens: await liens(date('Apogée de l’empire songhaï')),
      },
      {
        lieu: 'Tombouctou',
        pays: 'ML',
        ville: 'tombouctou',
        lat: 16.77,
        lon: -3.01,
        periode: 'Vers 1327',
        titre: 'Tombouctou, ville de savoir',
        texte:
          'À Tombouctou, la mosquée Djingareyber est attribuée à es-Sahéli et datée du retour de Mansa Musa. La ville devient un grand centre d’enseignement, dont les manuscrits sont aujourd’hui étudiés et protégés. ' +
          'Ses mosquées et mausolées sont inscrits au patrimoine mondial de l’UNESCO depuis 1988.',
        liens: [{ type: 'country', ref: 'ML' }],
      },
    ],
    sources: [
      { type: 'book', title: 'Masālik al-abṣār fī mamālik al-amṣār (trad. M. Gaudefroy-Demombynes, L’Afrique moins l’Égypte)', author: 'Ibn Faḍl Allāh al-ʿUmarī', year: 1927 },
      { type: 'book', title: 'Corpus of Early Arabic Sources for West African History', author: 'N. Levtzion et J. F. P. Hopkins (dir.)', year: 1981 },
      { type: 'book', title: 'Le Soudan occidental au temps des grands empires, XIe-XVIe siècle', author: 'Djibril Tamsir Niane', year: 1975 },
      { type: 'website', title: 'Tombouctou, patrimoine mondial', author: 'UNESCO', year: 1988, url: 'https://whc.unesco.org/fr/list/119' },
    ],
  }

  console.log(`${APPLIQUER ? 'Création' : 'Simulation'} : « ${parcours.titre} » (brouillon), ${parcours.etapes.length} étapes`)
  for (const e of parcours.etapes) console.log(`  · ${e.periode} — ${e.lieu} : ${e.titre} (${e.liens.length} lien(s))`)
  if (!APPLIQUER) {
    console.log('\nRien n’est écrit ; ajoutez --appliquer. Le parcours restera en brouillon jusqu’à sa relecture dans l’admin.')
    return
  }
  const doc = new Parcours(parcours)
  await doc.save()
  console.log(`\nBrouillon créé : /parcours/${doc.slug} (visible seulement dans l’admin tant qu’il n’est pas publié).`)
}

main()
  .then(() => mongoose.disconnect())
  .catch(async (error) => {
    console.error(error)
    await mongoose.disconnect().catch(() => {})
    process.exit(1)
  })
