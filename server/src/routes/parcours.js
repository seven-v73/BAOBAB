import express from 'express'
import {
  createParcours,
  deleteParcours,
  getParcours,
  getParcoursAdmin,
  listParcours,
  listParcoursAdmin,
  updateParcours,
} from '../controllers/parcoursController.js'
import { authenticate, authorize } from '../middleware/auth.js'
import { validateMongoId } from '../middleware/validation.js'

const router = express.Router()
const equipe = [authenticate, authorize('admin')]

// Équipe (avant /:slug)
router.get('/admin/tous', ...equipe, listParcoursAdmin)
router.get('/admin/:id', ...equipe, getParcoursAdmin)
router.post('/', ...equipe, createParcours)
router.put('/:id', ...equipe, validateMongoId, updateParcours)
router.delete('/:id', ...equipe, validateMongoId, deleteParcours)

// Public : parcours publiés
router.get('/', listParcours)
router.get('/:slug', getParcours)

export default router
