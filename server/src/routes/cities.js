import express from 'express'
import { deleteCity, getCountryCities, getCountryCitiesAdmin, upsertCity } from '../controllers/cityController.js'
import { authenticate, authorize } from '../middleware/auth.js'

const router = express.Router()

// Public : descriptions et photos publiées des villes d'un pays (carte de la fiche pays)
router.get('/:country', getCountryCities)

// Admin : préparer et publier les fiches de villes
router.get('/:country/admin', authenticate, authorize('admin'), getCountryCitiesAdmin)
router.put('/:country/:cityId', authenticate, authorize('admin'), upsertCity)
router.delete('/:country/:cityId', authenticate, authorize('admin'), deleteCity)

export default router
