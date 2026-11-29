import request from 'supertest'
import express from 'express'
import mongoose from 'mongoose'
import { jest } from '@jest/globals'
import decouverteRoutes from '../src/routes/decouverte.js'
import parcoursRoutes from '../src/routes/parcours.js'
import Proverb from '../src/models/Proverb.js'
import Parcours from '../src/models/Parcours.js'
import HistoricalFigure from '../src/models/HistoricalFigure.js'
import User from '../src/models/User.js'
import { generateToken } from '../src/utils/jwt.js'
import { errorHandler } from '../src/utils/errorHandler.js'

// Découverte (« Surprends-moi », images de partage) et parcours narratifs
const testMongoUri = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/baobab_test_decouverte'
jest.setTimeout(30000)

let app
let admin
let member
const auth = (user) => ({ Authorization: `Bearer ${generateToken(user._id.toString())}` })
const binary = (res, cb) => {
  const chunks = []
  res.on('data', (c) => chunks.push(c))
  res.on('end', () => cb(null, Buffer.concat(chunks)))
}

const etape = (lieu, lat, lon, extra = {}) => ({ lieu, lat, lon, titre: `À ${lieu}`, texte: 'Récit de l’étape.', ...extra })

beforeAll(async () => {
  await mongoose.connect(testMongoUri)
  app = express()
  app.use(express.json())
  app.use('/api/decouverte', decouverteRoutes)
  app.use('/api/parcours', parcoursRoutes)
  app.use(errorHandler)
})

afterAll(async () => {
  await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
})

beforeEach(async () => {
  await Promise.all([Proverb.deleteMany({}), Parcours.deleteMany({}), HistoricalFigure.deleteMany({}), User.deleteMany({})])
  const make = (name, email, role) => User.collection.insertOne({ name, email, password: 'x', role, isActive: true }).then(({ insertedId }) => ({ _id: insertedId }))
  admin = await make('Kofi', 'kofi@example.com', 'admin')
  member = await make('Awa', 'awa@example.com', 'user')
})

describe('découverte', () => {
  it('« Surprends-moi » renvoie des contenus avec leurs pays', async () => {
    await HistoricalFigure.create({ name: 'Thomas Sankara', biography: 'Président.', birthPlace: { location: 'Yako, Haute-Volta' } })
    const { body } = await request(app).get('/api/decouverte/hasard')
    expect(body.data).toEqual([expect.objectContaining({ type: 'figure', title: 'Thomas Sankara', codes: ['BF'] })])
  })

  it('génère l’image de partage d’un proverbe et d’une ville', async () => {
    const proverb = await Proverb.create({ text: 'La parole est comme l’eau.', explanation: 'Sens', country: new mongoose.Types.ObjectId(), countryName: 'Burkina Faso', language: 'Mooré' })
    const image = await request(app).get(`/api/decouverte/partage/proverbe/${proverb._id}.png`).buffer(true).parse(binary)
    expect(image.status).toBe(200)
    expect(image.headers['content-type']).toBe('image/png')
    expect(image.body.subarray(1, 4).toString()).toBe('PNG')

    const ville = await request(app).get('/api/decouverte/partage/ville/ml/tombouctou.png').buffer(true).parse(binary)
    expect(ville.status).toBe(200)
    expect((await request(app).get('/api/decouverte/partage/ville/ml/inconnue.png')).status).toBe(404)
    expect((await request(app).get('/api/decouverte/partage/ville/xyz/abc.png')).status).toBe(400)
  })
})

describe('parcours', () => {
  const nouveau = { titre: 'Sur les pas de Mansa Musa', etapes: [etape('Niani', 11.37, -8.38, { pays: 'GN' }), etape('Le Caire', 30.04, 31.24, { pays: 'EG', liens: [{ type: 'country', ref: 'EG' }] })] }

  it('seule l’équipe crée un parcours, qui naît en brouillon et reste invisible', async () => {
    expect((await request(app).post('/api/parcours').set(auth(member)).send(nouveau)).status).toBe(403)
    const created = await request(app).post('/api/parcours').set(auth(admin)).send({ ...nouveau, statut: 'brouillon' })
    expect(created.status).toBe(201)
    expect(created.body.data.slug).toBe('sur-les-pas-de-mansa-musa')
    expect((await request(app).get('/api/parcours')).body.data).toHaveLength(0)
    expect((await request(app).get('/api/parcours/sur-les-pas-de-mansa-musa')).status).toBe(404)
  })

  it('publié, il se lit avec ses liens résolus', async () => {
    const created = await request(app).post('/api/parcours').set(auth(admin)).send(nouveau)
    await request(app).put(`/api/parcours/${created.body.data._id}`).set(auth(admin)).send({ statut: 'publie' })
    const { body } = await request(app).get('/api/parcours/sur-les-pas-de-mansa-musa')
    expect(body.data.etapes[1].liens).toEqual([expect.objectContaining({ kind: 'Pays', titre: 'Égypte', to: '/country/eg' })])
    expect(body.data.revisedAt).toBeTruthy()
  })

  it('refuse une étape sans position', async () => {
    const res = await request(app).post('/api/parcours').set(auth(admin)).send({ titre: 'Incomplet', etapes: [{ lieu: 'Quelque part', titre: 'x', texte: 'y' }] })
    expect(res.status).toBe(400)
  })
})
