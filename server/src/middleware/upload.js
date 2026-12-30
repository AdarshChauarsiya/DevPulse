import multer from 'multer';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads');

const storage = multer.diskStorage({
  destination: UPLOAD_DIR,
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().slice(0, 10);
    cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`);
  },
});

const BLOCKED = ['.exe', '.bat', '.cmd', '.sh', '.msi', '.com', '.scr', '.js', '.html', '.htm', '.svg'];

export const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(BLOCKED.includes(ext) ? new Error('This file type is not allowed') : null, !BLOCKED.includes(ext));
  },
});

export const imageUpload = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ok = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.mimetype);
    cb(ok ? null : new Error('Only PNG, JPEG, WEBP or GIF images are allowed'), ok);
  },
});

export const fileUrl = (filename) => `${config.publicApiUrl}/uploads/${filename}`;

export const toAttachment = (file, userId) => ({
  name: file.originalname,
  url: fileUrl(file.filename),
  size: file.size,
  mimeType: file.mimetype,
  uploadedBy: userId,
  uploadedAt: new Date(),
});
