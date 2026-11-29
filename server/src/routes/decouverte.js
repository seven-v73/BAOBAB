import express from 'express'
import { getHasard, getPartageProverbe, getPartageVille } from '../controllers/decouverteController.js'

const router = express.Router()

// « Surprends-moi » : quelques contenus au hasard, le site choisit selon la dernière région visitée
router.get('/hasard', getHasard)
// Images de partage (1200 × 630) aux couleurs de la charte
router.get('/partage/proverbe/:id.png', getPartageProverbe)
router.get('/partage/ville/:pays/:ville.png', getPartageVille)

export default router
