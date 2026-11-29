import express from 'express'
import { getConnexions } from '../controllers/connexionController.js'

const router = express.Router()

// Public : contenus liés à un territoire (bloc « Pour aller plus loin », carte des villes)
router.get('/', getConnexions)

export default router
