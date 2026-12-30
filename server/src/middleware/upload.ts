import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { env } from '../config/env.js';
import { AppError } from '../lib/errors.js';
import { detectImage, looksLikeText } from '../lib/images.js';
import { storage, type StoredFile } from '../services/storage.service.js';

/** MIME types a browser claims for the three formats we accept. */
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

const uploader = multer({
  // Files stay in memory: nothing touches disk until the bytes are verified.
  storage: multer.memoryStorage(),
  limits: { fileSize: env.UPLOAD_MAX_BYTES, files: 1, fields: 10 },
  fileFilter: (_req, file, callback) => {
    if (!ALLOWED_MIME.has(file.mimetype)) {
      callback(new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Only JPG, PNG or WebP images are allowed'));
      return;
    }
    callback(null, true);
  },
}).single('image');

/** Parses a single `image` part and normalises multer's errors into AppErrors. */
export function uploadImage(req: Request, res: Response, next: NextFunction) {
  uploader(req, res, (error: unknown) => {
    if (!error) return next();
    if (error instanceof AppError) return next(error);

    const code = (error as { code?: string }).code;
    if (code === 'LIMIT_FILE_SIZE') {
      const mb = Math.round((env.UPLOAD_MAX_BYTES / (1024 * 1024)) * 10) / 10;
      return next(new AppError(413, 'PAYLOAD_TOO_LARGE', `Image is too large (max ${mb} MB)`));
    }
    if (code === 'LIMIT_UNEXPECTED_FILE' || code === 'LIMIT_FILE_COUNT') {
      return next(AppError.badRequest('Send exactly one image in the "image" field'));
    }
    return next(AppError.badRequest('Upload failed'));
  });
}

/**
 * Verifies the uploaded bytes and stores them under a random name.
 *
 * Rejects: no file, non-bitmap content (SVG, HTML, scripts…), anything that is
 * not a real JPG/PNG/WebP according to its magic bytes.
 */
export async function storeImageUpload(req: Request, folder: string): Promise<StoredFile> {
  const file = req.file;
  if (!file) throw AppError.badRequest('No image was uploaded (field name must be "image")');

  if (looksLikeText(file.buffer)) {
    throw new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'SVG and text files are not accepted — use JPG, PNG or WebP');
  }

  const detected = detectImage(file.buffer);
  if (!detected) {
    throw new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'The file is not a valid JPG, PNG or WebP image');
  }

  return storage.save({ buffer: file.buffer, extension: detected.extension, folder });
}
