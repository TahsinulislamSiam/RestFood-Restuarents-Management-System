import { createApp } from './app.js';
import { env } from './config/env.js';
import { db } from './prisma/db.js';

const app = createApp();

// Vercel e listen lagbe na, shudhu local e cholbe
if (!process.env.VERCEL) {
  const server = app.listen(env.PORT, () => {
    console.log(`RestFood API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  });

  const shutdown = (signal: string) => {
    console.log(`\n${signal} received, shutting down…`);
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
    // Force exit if connections do not drain in time.
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

export default app;