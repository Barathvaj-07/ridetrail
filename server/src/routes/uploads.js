import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { v2 as cloudinary } from 'cloudinary';
import { requireAuth } from '../middleware/auth.js';
import { uploadLimiter } from '../middleware/rateLimit.js';
import { getEnvConfig } from '../config/env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.resolve(__dirname, '../../uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const router = express.Router();

const ALLOWED_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024, // 15MB max per file
    files: 6,
  },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIMES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type. Upload JPEG, PNG, WebP, MP4, or WebM.'));
    }
  },
});

function uploadToCloudinary(buffer, resourceType) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: 'ridetrail',
        resource_type: resourceType,
      },
      (error, result) => {
        if (error) return reject(error);
        resolve(result);
      }
    );
    stream.end(buffer);
  });
}

// POST /api/uploads
router.post('/', requireAuth, uploadLimiter, upload.array('files', 6), async (req, res) => {
  try {
    const files = req.files || [];
    if (files.length === 0) {
      return res.status(400).json({ error: 'No files uploaded.' });
    }

    const { cloudinaryCloudName, cloudinaryApiKey, cloudinaryApiSecret } = getEnvConfig();
    const useCloud = Boolean(cloudinaryCloudName && cloudinaryApiKey && cloudinaryApiSecret);

    if (useCloud) {
      cloudinary.config({
        cloud_name: cloudinaryCloudName,
        api_key: cloudinaryApiKey,
        api_secret: cloudinaryApiSecret,
      });
    }

    const uploaded = [];
    for (const file of files) {
      const isVideo = file.mimetype.startsWith('video/');
      if (useCloud) {
        const result = await uploadToCloudinary(file.buffer, isVideo ? 'video' : 'image');
        const thumbUrl = isVideo
          ? result.secure_url.replace(/\.[^.]+$/, '.jpg')
          : result.secure_url;
        uploaded.push({
          url: result.secure_url,
          thumbUrl,
          type: isVideo ? 'video' : 'image',
          sizeBytes: file.size,
        });
      } else {
        const ext = path.extname(file.originalname) || (isVideo ? '.mp4' : '.jpg');
        const safeName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
        const dest = path.join(UPLOADS_DIR, safeName);
        fs.writeFileSync(dest, file.buffer);
        const publicUrl = `/uploads/${safeName}`;
        uploaded.push({
          url: publicUrl,
          thumbUrl: publicUrl,
          type: isVideo ? 'video' : 'image',
          sizeBytes: file.size,
        });
      }
    }

    return res.status(201).json({ files: uploaded, storage: useCloud ? 'cloudinary' : 'local' });
  } catch (err) {
    console.error('Upload error:', err);
    return res.status(400).json({ error: err.message || 'File upload failed.' });
  }
});

export default router;
