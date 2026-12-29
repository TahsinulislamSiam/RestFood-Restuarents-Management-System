import type { AuthSession, AuthStaff } from '../middleware/auth.js';

declare global {
  namespace Express {
    interface Request {
      /** Set by the `authenticate` middleware for cookie-authenticated requests. */
      staff?: AuthStaff;
      authSession?: AuthSession;
      /** Parsed `req.query` produced by the `validate` middleware. */
      validatedQuery?: unknown;
    }
  }
}

export {};
