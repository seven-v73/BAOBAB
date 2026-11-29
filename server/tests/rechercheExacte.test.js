import request from 'supertest'
import express from 'express'
import mongoose from 'mongoose'
import { jest } from '@jest/globals'
import proverbRoutes from '../src/routes/proverbs.js'
import searchRoutes from '../src/routes/search.js'
import Proverb from '../src/models/Proverb.js'
import Country from '../src/models/Country.js'
import { errorHandler } from '../src/utils/errorHandler.js'

// Noms proches : « Niger » / « Nigeria », « Mali » / « Somalie »
const testMongoUri = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/baobab_test_recherche_exacte'
jest.setTimeout(30000)

let app

beforeAll(async () => {
  await mongoose.connect(testMongoUri)
  app = express()
  app.use(express.json())
  app.use('/api/proverbs', proverbRoutes)
  app.use('/api/search', searchRoutes)
  app.use(errorHandler)
  await Promise.all([Proverb.deleteMany({}), Country.deleteMany({})])
  const id = new mongoose.Types.ObjectId()
  await Proverb.create([
    { text: 'Proverbe du Niger', explanation: 'Sens', country: id, countryName: 'Niger' },
    { text: 'Proverbe du Nigeria', explanation: 'Sens', country: id, countryName: 'Nigeria' },
  ])
  await Country.create([
    { id: 'ML', name: 'Mali', nameFr: 'Mali', capital: 'Bamako', description: 'Pays du Sahel' },
    { id: 'SO', name: 'Somalia', nameFr: 'Somalie', capital: 'Mogadiscio', description: 'Corne de l’Afrique' },
  ])
})

afterAll(async () => {
  await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
})

it('les proverbes d’un pays ne ramènent pas ceux d’un pays au nom proche', async () => {
  const { body } = await request(app).get('/api/proverbs?countryName=niger')
  expect(body.data.map((p) => p.countryName)).toEqual(['Niger'])
})

it('la recherche de pays part du début des mots', async () => {
  const { body } = await request(app).get('/api/search?q=mali')
  expect(body.countries.map((c) => c.nameFr)).toEqual(['Mali'])
})
