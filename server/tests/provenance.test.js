import request from 'supertest'
import express from 'express'
import mongoose from 'mongoose'
import { jest } from '@jest/globals'
import proverbRoutes from '../src/routes/proverbs.js'
import cityRoutes from '../src/routes/cities.js'
import Proverb from '../src/models/Proverb.js'
import Country from '../src/models/Country.js'
import City from '../src/models/City.js'
import User from '../src/models/User.js'
import { generateToken } from '../src/utils/jwt.js'
import { errorHandler } from '../src/utils/errorHandler.js'
import { writeLimiter } from '../src/middleware/rateLimiter.js'

// Fiabilité documentaire : date de révision, nature, variantes, champs réservés à l'équipe ;
// fiches de villes de la carte des pays.
const testMongoUri = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/baobab_test_provenance'
jest.setTimeout(30000)

let app
let member
let admin
let country
const auth = (user) => ({ Authorization: `Bearer ${generateToken(user._id.toString())}` })

beforeAll(async () => {
  await mongoose.connect(testMongoUri)
  app = express()
  app.use(express.json())
  app.use('/api/proverbs', proverbRoutes)
  app.use('/api/cities', cityRoutes)
  app.use(errorHandler)
})

afterAll(async () => {
  await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
})

beforeEach(async () => {
  await Promise.all([Proverb.deleteMany({}), User.deleteMany({}), Country.deleteMany({}), City.deleteMany({})])
  await writeLimiter.resetKey('127.0.0.1')
  const make = (name, email, role) =>
    User.collection.insertOne({ name, email, password: 'x', role, isActive: true }).then(({ insertedId }) => ({ _id: insertedId }))
  member = await make('Awa', 'awa@example.com', 'user')
  admin = await make('Kofi', 'kofi@example.com', 'admin')
  country = await Country.create({ id: 'BF', name: 'Burkina Faso', nameFr: 'Burkina Faso', capital: 'Ouagadougou' })
})

describe('proverbes', () => {
  it('un membre propose un proverbe sans pouvoir le marquer relu ni mis en avant', async () => {
    const res = await request(app)
      .post('/api/proverbs')
      .set(auth(member))
      .send({
        text: 'La pluie ne tombe pas sur un seul toit.',
        explanation: 'Les épreuves touchent tout le monde.',
        country: country._id,
        community: 'Mossi',
        variants: [{ language: 'Mooré', text: 'Saag ka niid roog a yembr zug ye.' }],
        isVerified: true,
        isFeatured: true,
        likes: 500,
      })
    expect(res.status).toBe(201)
    const saved = await Proverb.findById(res.body.data._id).lean()
    expect(saved).toMatchObject({ isVerified: false, isFeatured: false, likes: 0, community: 'Mossi' })
    expect(saved.variants).toHaveLength(1)
  })

  it('une visite ne change pas la date de mise à jour ; une révision de l’équipe la date', async () => {
    const proverb = await Proverb.create({ text: 'Texte', explanation: 'Sens', country: country._id, countryName: 'Burkina Faso' })
    const before = (await Proverb.findById(proverb._id).lean()).updatedAt
    await new Promise((resolve) => setTimeout(resolve, 20))

    await request(app).get(`/api/proverbs/${proverb._id}`)
    const viewed = await Proverb.findById(proverb._id).lean()
    expect(viewed.views).toBe(1)
    expect(viewed.updatedAt.getTime()).toBe(before.getTime())
    expect(viewed.revisedAt).toBeNull()

    const res = await request(app).put(`/api/proverbs/${proverb._id}`).set(auth(admin)).send({ nature: 'tradition', community: 'Bobo' })
    expect(res.status).toBe(200)
    const revised = await Proverb.findById(proverb._id).lean()
    expect(revised.revisedAt).toBeInstanceOf(Date)
    expect(revised).toMatchObject({ nature: 'tradition', community: 'Bobo' })
  })

  it('refuse une nature inconnue', async () => {
    const proverb = await Proverb.create({ text: 'Texte', explanation: 'Sens', country: country._id, countryName: 'Burkina Faso' })
    const res = await request(app).put(`/api/proverbs/${proverb._id}`).set(auth(admin)).send({ nature: 'opinion' })
    expect(res.status).toBe(400)
  })
})

describe('villes de la carte des pays', () => {
  it('ne publie que les villes marquées publiées, et seul un admin écrit', async () => {
    expect((await request(app).put('/api/cities/bf/ouagadougou').set(auth(member)).send({ description: 'x' })).status).toBe(403)

    const brouillon = await request(app).put('/api/cities/bf/ouagadougou').set(auth(admin)).send({ description: 'Capitale.' })
    expect(brouillon.status).toBe(200)
    expect((await request(app).get('/api/cities/bf')).body.data).toHaveLength(0)

    await request(app)
      .put('/api/cities/bf/ouagadougou')
      .set(auth(admin))
      .send({ published: true, images: [{ url: 'https://upload.wikimedia.org/a.jpg', caption: 'Vue' }, { url: 'javascript:alert(1)' }] })
    const publiques = (await request(app).get('/api/cities/bf')).body.data
    expect(publiques).toHaveLength(1)
    expect(publiques[0]).toMatchObject({ cityId: 'ouagadougou', description: 'Capitale.' })
    expect(publiques[0].images).toHaveLength(1)
  })

  it('refuse un code pays ou un identifiant de ville invalide', async () => {
    expect((await request(app).get('/api/cities/bfa')).status).toBe(400)
    expect((await request(app).put('/api/cities/bf/Ouaga%20!').set(auth(admin)).send({})).status).toBe(400)
  })
})
