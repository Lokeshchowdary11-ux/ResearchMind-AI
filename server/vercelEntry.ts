import type { IncomingMessage, ServerResponse } from 'http';
import app from '../server.ts';

/**
 * Vercel Serverless Function entry point (bundled to api/index.mjs by `npm run build:api`).
 * Handles every /api/* route through the shared Express app without opening a TCP listener.
 */
export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.url && !req.url.startsWith('/api')) {
    req.url = `/api${req.url.startsWith('/') ? '' : '/'}${req.url}`;
  }
  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
