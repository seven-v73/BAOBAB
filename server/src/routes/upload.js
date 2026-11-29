import express from 'express'
import { upload, uploadPDF, uploadVideo, uploadAudio, uploadDocument, uploadToCloudinary } from '../middleware/upload.js'
import { authenticate, authorize } from '../middleware/auth.js'
import { catchAsync } from '../utils/errorHandler.js'
import { AppError } from '../utils/errorHandler.js'
import logger from '../utils/logger.js'
import path from 'path'
import { fileURLToPath } from 'url'
import { uploadLimiter } from '../middleware/rateLimiter.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const router = express.Router()

const getBaseUrl = (req) => {
  let baseUrl = process.env.API_BASE_URL || process.env.BACKEND_URL

  if (!baseUrl) {
    const host = req.get('host')
    const protocol = req.protocol || (req.secure ? 'https' : 'http')
    baseUrl = `${protocol}://${host}`
  }

  return baseUrl.replace(/\/$/, '')
}

const publicUploadUrl = (req, filenameOrUrl) => {
  if (!filenameOrUrl) return ''
  if (/^https?:\/\//i.test(filenameOrUrl)) return filenameOrUrl

  const filename = filenameOrUrl.split('/').pop()
  return `${getBaseUrl(req)}/api/upload/uploads/${filename}`
}

// Route pour upload d'images
router.post('/image', authenticate, uploadLimiter, upload.single('image'), catchAsync(async (req, res, next) => {
  if (!req.file) {
    return next(new AppError('Aucun fichier uploadé', 400))
  }

  try {
    // Upload vers Cloudinary (qui gère aussi le traitement)
    const cloudinaryResult = await uploadToCloudinary(req.file)
    
    logger.info('Image uploadée', {
      url: cloudinaryResult.url,
      userId: req.user._id
    })
    
    res.json({
      url: publicUploadUrl(req, cloudinaryResult.secure_url || cloudinaryResult.url),
      public_id: cloudinaryResult.public_id,
      filename: req.file.originalname,
      size: cloudinaryResult.bytes || req.file.size,
    })
  } catch (error) {
    logger.error('Erreur lors du traitement de l\'image', {
      error: error.message,
      stack: error.stack
    })
    return next(new AppError('Erreur lors du traitement de l\'image', 500))
  }
}))

// Route pour upload de PDFs
router.post('/pdf', authenticate, uploadLimiter, uploadPDF.single('pdf'), catchAsync(async (req, res, next) => {
  if (!req.file) {
    return next(new AppError('Aucun fichier uploadé', 400))
  }

  const pdfUrl = publicUploadUrl(req, req.file.filename)
  
  logger.info('PDF uploadé', {
    filename: req.file.filename,
    size: req.file.size,
    url: pdfUrl,
    userId: req.user._id
  })
  
  res.json({
    url: pdfUrl,
    filename: req.file.filename,
    size: req.file.size,
  })
}))

// Route pour upload de vidéos
router.post('/video', authenticate, uploadLimiter, uploadVideo.single('video'), catchAsync(async (req, res, next) => {
  if (!req.file) {
    return next(new AppError('Aucun fichier uploadé', 400))
  }

  const videoUrl = publicUploadUrl(req, req.file.filename)
  
  logger.info('Vidéo uploadée', {
    filename: req.file.filename,
    size: req.file.size,
    url: videoUrl,
    userId: req.user._id
  })
  
  res.json({
    url: videoUrl,
    filename: req.file.filename,
    size: req.file.size,
  })
}))

// Audio (proverbes dits, ambiances de villes) : réservé à l'équipe, qui en vérifie les droits
router.post('/audio', authenticate, authorize('admin'), uploadLimiter, uploadAudio.single('audio'), catchAsync(async (req, res, next) => {
  if (!req.file) {
    return next(new AppError('Aucun fichier uploadé', 400))
  }
  const audioUrl = publicUploadUrl(req, req.file.filename)
  logger.info('Audio uploadé', { filename: req.file.filename, size: req.file.size, userId: req.user._id })
  res.json({ url: audioUrl, filename: req.file.filename, size: req.file.size })
}))

// Route pour upload de documents
router.post('/document', authenticate, uploadLimiter, uploadDocument.single('document'), catchAsync(async (req, res, next) => {
  if (!req.file) {
    return next(new AppError('Aucun fichier uploadé', 400))
  }

  const documentUrl = publicUploadUrl(req, req.file.filename)
  
  logger.info('Document uploadé', {
    filename: req.file.filename,
    size: req.file.size,
    url: documentUrl,
    userId: req.user._id
  })
  
  res.json({
    url: documentUrl,
    filename: req.file.filename,
    size: req.file.size,
  })
}))

// Servir les fichiers uploadés
router.use('/uploads', express.static(path.join(__dirname, '../../uploads')))

export default router
