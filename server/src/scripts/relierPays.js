/**
 * Relie les contenus à leurs pays (P2, connaissance connectée).
 *
 * Personnalités, dates et récits ne sont rattachés à leur pays que par du texte (« Niani, Mali »,
 * mots-clés « Ghana »…) : les champs prévus pour cela sont vides. Ce script les remplit à partir de
 * ces textes, avec la même reconnaissance des pays que le site (server/src/utils/pays.js) :
 *   - personnalités : birthPlace.country (lieu de naissance) et relatedCountries (lieu, mots-clés) ;
 *   - dates         : location.country (région, titre) et relatedCountries ;
 *   - récits        : relatedCountries (mots-clés, titre).
 *
 *   node server/src/scripts/relierPays.js              # simulation : liste ce qui serait relié
 *   node server/src/scripts/relierPays.js --appliquer  # écrit dans la base
 *   node server/src/scripts/relierPays.js --annuler    # retire les liens posés par --appliquer
 *
 * Seuls les champs vides sont remplis : un lien saisi dans l'admin n'est jamais remplacé.
 * Les dates de mise à jour et de révision ne bougent pas (écriture directe, sans horodatage).
 * Journal des liens posés : server/data/relier-pays-journal.json (sert à --annuler).
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import mongoose from 'mongoose'
import { findCountryCodes } from '../utils/pays.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const serverDir = path.resolve(__dirname, '../..')
dotenv.config({ path: path.join(serverDir, '.env') })

const APPLIQUER = process.argv.includes('--appliquer')
const ANNULER = process.argv.includes('--annuler')
const JOURNAL = path.join(serverDir, 'data/relier-pays-journal.json')

const vide = (value) => value == null || (Array.isArray(value) && value.length === 0)

// Ce qu'on lit pour chaque type de contenu, et les champs à remplir
const PLAN = [
  {
    collection: 'historicalfigures',
    libelle: 'Personnalité',
    nom: (d) => d.name,
    principal: (d) => findCountryCodes(d.birthPlace?.location),
    tous: (d) => findCountryCodes(d.birthPlace?.location, d.deathPlace?.location, d.tags),
    champPrincipal: 'birthPlace.country',
  },
  {
    collection: 'timelineevents',
    libelle: 'Date',
    nom: (d) => d.title,
    principal: (d) => findCountryCodes(d.location?.region, d.title),
    tous: (d) => findCountryCodes(d.location?.region, d.title, d.tags),
    champPrincipal: 'location.country',
  },
  {
    collection: 'stories',
    libelle: 'Récit',
    nom: (d) => d.title,
    principal: () => [],
    tous: (d) => findCountryCodes(d.tags, d.title),
    champPrincipal: null,
  },
]

const lire = (doc, chemin) => chemin.split('.').reduce((v, k) => (v == null ? v : v[k]), doc)

const annuler = async (db) => {
  if (!fs.existsSync(JOURNAL)) {
    console.log('Aucun journal : rien à annuler.')
    return
  }
  const journal = JSON.parse(fs.readFileSync(JOURNAL, 'utf8'))
  let n = 0
  for (const e of journal) {
    const unset = {}
    const set = {}
    for (const champ of e.champs) {
      if (champ === 'relatedCountries') set.relatedCountries = []
      else set[champ] = null
    }
    const res = await db.collection(e.collection).updateOne({ _id: new mongoose.Types.ObjectId(e._id) }, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) })
    n += res.modifiedCount
  }
  fs.renameSync(JOURNAL, JOURNAL.replace(/\.json$/, `.annule-${Date.now()}.json`))
  console.log(`Annulé : ${n} contenu(s) remis sans lien.`)
}

const main = async () => {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 })
  const db = mongoose.connection.db
  if (ANNULER) return annuler(db)

  const pays = await db.collection('countries').find({}, { projection: { id: 1, nameFr: 1 } }).toArray()
  const idDe = new Map(pays.map((p) => [String(p.id).toUpperCase(), p._id]))
  const journal = []
  const bilan = { relies: 0, deja: 0, sansPays: 0, paysAbsentsDeLaBase: new Set() }

  for (const plan of PLAN) {
    const docs = await db.collection(plan.collection).find({}).toArray()
    for (const doc of docs) {
      const set = {}
      const champs = []
      const codes = plan.tous(doc).filter((c) => (idDe.has(c) ? true : (bilan.paysAbsentsDeLaBase.add(c), false)))
      if (vide(doc.relatedCountries) && codes.length) {
        set.relatedCountries = codes.map((c) => idDe.get(c))
        champs.push('relatedCountries')
      }
      if (plan.champPrincipal && vide(lire(doc, plan.champPrincipal))) {
        const principal = plan.principal(doc).find((c) => idDe.has(c))
        if (principal) {
          set[plan.champPrincipal] = idDe.get(principal)
          champs.push(plan.champPrincipal)
        }
      }
      if (champs.length === 0) {
        if (codes.length) bilan.deja += 1
        else {
          bilan.sansPays += 1
          console.log(`·  ${plan.libelle} « ${plan.nom(doc)} » : aucun pays reconnu`)
        }
        continue
      }
      bilan.relies += 1
      console.log(`${APPLIQUER ? '✓' : '→'}  ${plan.libelle} « ${plan.nom(doc)} » : ${codes.join(', ')}${set[plan.champPrincipal] ? ` (principal ${plan.principal(doc).find((c) => idDe.has(c))})` : ''}`)
      if (APPLIQUER) {
        await db.collection(plan.collection).updateOne({ _id: doc._id }, { $set: set })
        journal.push({ collection: plan.collection, _id: String(doc._id), champs })
      }
    }
  }

  if (APPLIQUER && journal.length) {
    fs.mkdirSync(path.dirname(JOURNAL), { recursive: true })
    const precedent = fs.existsSync(JOURNAL) ? JSON.parse(fs.readFileSync(JOURNAL, 'utf8')) : []
    fs.writeFileSync(JOURNAL, JSON.stringify([...precedent, ...journal], null, 2))
  }
  console.log(
    `\n${APPLIQUER ? 'Appliqué' : 'Simulation (rien n’est écrit ; ajoutez --appliquer)'} : ` +
      `${bilan.relies} à relier, ${bilan.deja} déjà reliés, ${bilan.sansPays} sans pays reconnu.` +
      (bilan.paysAbsentsDeLaBase.size ? `\nPays reconnus mais absents de la collection countries : ${[...bilan.paysAbsentsDeLaBase].join(', ')}` : '')
  )
}

main()
  .then(() => mongoose.disconnect())
  .catch(async (error) => {
    console.error(error)
    await mongoose.disconnect().catch(() => {})
    process.exit(1)
  })
