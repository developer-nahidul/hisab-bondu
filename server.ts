import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { rateLimit } from './src/middleware/auth.ts';
import accountingRouter from './src/server/routes/accounting.ts';
import adminRouter from './src/server/routes/admin.ts';
import coreRouter from './src/server/routes/core.ts';
import socialRouter from './src/server/routes/social.ts';

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  // Basic security headers (iframe-friendly for AI Studio preview)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Serve uploaded media safely with path containment
  const uploadsDir = path.resolve(process.cwd(), 'uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  app.use('/uploads', express.static(uploadsDir, { fallthrough: false }));
  app.use('/uploads', (_err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(404).json({ error: 'Media not found.' });
  });

  // API Rate Limiting & Modular Routers
  app.use('/api', rateLimit(180, 60_000));
  app.use('/api', coreRouter);
  app.use('/api/accounting', accountingRouter);
  app.use('/api/social', socialRouter);
  app.use('/api/admin', adminRouter);

  // Healthcheck
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'hisab-bondhu' });
  });

  // Vite dev middleware or static production serving
  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Hisab Bondhu server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
