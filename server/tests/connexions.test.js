import request from 'supertest'
import express from 'express'
import mongoose from 'mongoose'
import { jest } from '@jest/globals'
import connexionRoutes from '../src/routes/connexions.js'
import Country from '../src/models/Country.js'
import HistoricalFigure from '../src/models/HistoricalFigure.js'
import TimelineEvent from '../src/models/TimelineEvent.js'
import Proverb from '../src/models/Proverb.js'
import { errorHandler } from '../src/utils/errorHandler.js'
import { findCountryCodes } from '../src/utils/pays.js'

// Connaissance connectée : ce qui touche un pays ou une ville, rangé par axe
const testMongoUri = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/baobab_test_connexions'
jest.setTimeout(30000)

let app
const get = (query) => request(app).get(`/api/connexions?${query}`)
const titles = (list) => list.map((item) => item.name || item.title || item.text)

beforeAll(async () => {
  await mongoose.connect(testMongoUri)
  app = express()
  app.use('/api/connexions', connexionRoutes)
  app.use(errorHandler)
  await Promise.all([Country.deleteMany({}), HistoricalFigure.deleteMany({}), TimelineEvent.deleteMany({}), Proverb.deleteMany({})])
  const [bf, ne] = await Country.create([
    { id: 'BF', name: 'Burkina Faso', nameFr: 'Burkina Faso', capital: 'Ouagadougou' },
    { id: 'NE', name: 'Niger', nameFr: 'Niger', capital: 'Niamey' },
  ])
  await HistoricalFigure.create([
    { name: 'Thomas Sankara', biography: 'Président.', birthPlace: { location: 'Yako, Haute-Volta' } },
    { name: 'Nnamdi Azikiwe', biography: 'Président.', birthPlace: { location: 'Zungeru, Nigeria' } },
    { name: 'Personne au Niger', biography: 'Biographie.', relatedCountries: [ne._id] },
  ])
  await TimelineEvent.create({ title: 'Révolution à Ouagadougou', description: 'Août 1983.', date: new Date('1983-08-04'), location: { country: bf._id } })
  await Proverb.create({ text: 'Proverbe du Faso', explanation: 'Sens', country: bf._id, countryName: 'Burkina Faso' })
})

afterAll(async () => {
  await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
})

it('reconnaît les noms anciens et les mots entiers', () => {
  expect(findCountryCodes('Yako, Haute-Volta')).toEqual(['BF'])
  expect(findCountryCodes('Zungeru, Nigeria')).toEqual(['NG'])
  expect(findCountryCodes('Guinée-Bissau et Guinée')).toEqual(['GW', 'GN'])
})

it('relie un pays à ses dates, personnalités et proverbes, par lien ou par texte', async () => {
  const { body } = await get('pays=BF')
  expect(titles(body.data.histoire)).toEqual(expect.arrayContaining(['Révolution à Ouagadougou', 'Thomas Sankara']))
  expect(titles(body.data.expressions)).toContain('Proverbe du Faso')
})

it('« Niger » ne ramène pas le Nigeria', async () => {
  const { body } = await get('pays=NE')
  expect(titles(body.data.histoire)).toEqual(['Personne au Niger'])
})

it('se limite à un lieu et exclut le contenu affiché', async () => {
  const lieu = await get('pays=BF&lieu=Ouagadougou')
  expect(titles(lieu.body.data.histoire)).toEqual(['Révolution à Ouagadougou'])
  const sankara = await HistoricalFigure.findOne({ name: 'Thomas Sankara' })
  const sans = await get(`pays=BF&exclure=figure:${sankara._id}`)
  expect(titles(sans.body.data.histoire)).not.toContain('Thomas Sankara')
})

it('refuse une requête sans pays', async () => {
  expect((await get('pays=')).status).toBe(400)
})
