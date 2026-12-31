import cors from 'cors';
import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import helmet from 'helmet';
import compression from 'compression';
import { env } from './config/env.js';
import { AppError } from './lib/errors.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { apiRouter } from './routes/index.js';
import { uploadRoot } from './services/storage.service.js';

/** True when the browser called our own API from our own page (same host). */
export function isSameOrigin(origin: string | undefined, host: string | undefined): boolean {
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function createApp(): Express {
  const app = express();

  // Behind a reverse proxy (nginx, Render, Railway…) so rate limiting sees the real IP.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      // The API only returns JSON; a strict CSP keeps any accidental HTML inert.
      contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
      crossOriginResourcePolicy: { policy: 'same-site' },
    }),
  );

  app.use(
    cors((req, callback) => {
      const origin = req.header('origin');
      const options = {
        origin: true,
        methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
        // Session + CSRF cookies travel with the request, so the browser must be
        // allowed to send credentials — but only for allowed origins.
        credentials: true,
        maxAge: 600,
      };

      // Server-to-server requests have no Origin header.
      if (!origin) return callback(null, options);
      if (env.CORS_ORIGINS.includes(origin) || env.CORS_ORIGINS.includes('*')) {
        return callback(null, options);
      }
      // The deployed frontend calling its own /api on the same host.
      if (isSameOrigin(origin, req.get('host'))) return callback(null, options);

      return callback(AppError.forbidden(`Origin ${origin} is not allowed by CORS`));
    }),
  );

  app.use(compression());
  app.use(cookieParser());
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));

  // Uploaded images live here. Files are static and immutable once written
  // (the name contains a random UUID), so they can be cached aggressively.
  app.use(
    '/uploads',
    express.static(uploadRoot, {
      index: false,
      dotfiles: 'deny',
      fallthrough: false,
      maxAge: '7d',
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      },
    }),
  );

  app.get('/', (_req, res) => {
    res.json({ success: true, data: { name: 'RestFood API', version: 'v1', docs: '/api/v1/health' } });
  });

  app.use('/api/v1', apiLimiter, apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
