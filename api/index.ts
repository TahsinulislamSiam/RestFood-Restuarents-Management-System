/**
 * Vercel serverless entry point.
 *
 * Every /api/* and /uploads/* request is rewritten here (see vercel.json), and
 * this module simply hands the request to the same Express app the local
 * server uses — no separate API code for production.
 */
import { createApp } from '../server/src/app.js';

const app = createApp();

export default app;
