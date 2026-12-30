import type { AuthSession, AuthStaff } from '../middleware/auth.js';
import type { GuestSession } from '../middleware/guestAuth.js';

declare global {
  namespace Express {
    interface Request {
      /** Set by the `authenticate` middleware for cookie-authenticated requests. */
      staff?: AuthStaff;
      authSession?: AuthSession;
      /** Set by the `authenticateGuest` middleware for customer table sessions. */
      guest?: GuestSession;
      /** Parsed `req.query` produced by the `validate` middleware. */
      validatedQuery?: unknown;
    }
  }
}

export {};
