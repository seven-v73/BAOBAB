import City from '../models/City.js'
import { catchAsync, AppError } from '../utils/errorHandler.js'
import logger from '../utils/logger.js'

const COUNTRY = /^[a-z]{2}$/i
const CITY_ID = /^[a-z0-9-]{1,80}$/
const PUBLIC_FIELDS = 'cityId name description images audio -_id'

const countryParam = (req) => {
  const country = String(req.params.country || '')
  if (!COUNTRY.test(country)) throw new AppError('Code pays invalide', 400)
  return country.toUpperCase()
}

const cityParam = (req) => {
  const cityId = String(req.params.cityId || '').toLowerCase()
  if (!CITY_ID.test(cityId)) throw new AppError('Identifiant de ville invalide', 400)
  return cityId
}

// Images : liens http(s) uniquement, au plus douze par ville
const cleanImages = (images) => {
  if (!Array.isArray(images)) return undefined
  return images
    .filter((image) => image && typeof image.url === 'string' && /^(https:\/\/|\/)/.test(image.url.trim()))
    .slice(0, 12)
    .map((image) => ({
      url: image.url.trim(),
      caption: typeof image.caption === 'string' ? image.caption.trim().slice(0, 300) : '',
      credit: typeof image.credit === 'string' ? image.credit.trim().slice(0, 200) : '',
    }))
}

// Public : villes enrichies et publiées d'un pays
export const getCountryCities = catchAsync(async (req, res) => {
  const country = countryParam(req)
  const cities = await City.find({ country, published: true }).select(PUBLIC_FIELDS).lean()
  res.set('Cache-Control', 'public, max-age=300')
  res.json({ success: true, data: cities })
})

// Admin : toutes les villes enrichies d'un pays, publiées ou non
export const getCountryCitiesAdmin = catchAsync(async (req, res) => {
  const country = countryParam(req)
  const cities = await City.find({ country }).sort({ cityId: 1 }).lean()
  res.json({ success: true, data: cities })
})

// Admin : crée ou met à jour la fiche d'une ville
export const upsertCity = catchAsync(async (req, res) => {
  const country = countryParam(req)
  const cityId = cityParam(req)
  const { name, description, published } = req.body ?? {}
  const update = { updatedBy: req.user?.id }
  if (typeof name === 'string') update.name = name.trim().slice(0, 120)
  if (typeof description === 'string') update.description = description.trim()
  if (typeof published === 'boolean') update.published = published
  const images = cleanImages(req.body?.images)
  if (images) update.images = images
  const audio = req.body?.audio
  if (audio && typeof audio === 'object') {
    const url = typeof audio.url === 'string' && /^(https:\/\/|\/)/.test(audio.url.trim()) ? audio.url.trim() : ''
    update.audio = { url, credit: typeof audio.credit === 'string' ? audio.credit.trim().slice(0, 200) : '' }
  }

  const city = await City.findOneAndUpdate(
    { country, cityId },
    { $set: update, $setOnInsert: { country, cityId } },
    { new: true, upsert: true, runValidators: true }
  )
  logger.info(`Ville mise à jour : ${country}/${cityId} par ${req.user?.email}`)
  res.json({ success: true, data: city })
})

// Admin : retire la fiche d'une ville (la ville reste sur la carte)
export const deleteCity = catchAsync(async (req, res) => {
  const country = countryParam(req)
  const cityId = cityParam(req)
  const result = await City.deleteOne({ country, cityId })
  if (result.deletedCount === 0) throw new AppError('Ville non trouvée', 404)
  res.json({ success: true })
})
