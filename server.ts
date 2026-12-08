import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { createServer as createViteServer } from 'vite';
import { config } from './server/config.ts';
import { seedDatabase } from './server/db/seed.ts';
import { adminRouter } from './server/routes/admin.ts';
import { publicRouter } from './server/routes/public.ts';
import {
  getProjectImagesDir,
  readMediaFromDbAndRehydrate,
} from './server/services/mediaStorage.ts';
import { getAllProducts } from './server/services/store.ts';

async function startServer() {
  await seedDatabase();

  const app = express();
  app.set('trust proxy', 1);

  // Security headers (frameguard disabled so AI Studio iframe and payment popups work seamlessly)
  app.use(
    helmet({
      contentSecurityPolicy: false,
      frameguard: false,
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  // Allow configured origins, same-host/forwarded-host requests, and AI Studio / Cloud Run preview domains
  const allowedOrigins = new Set(
    [config.appUrl, ...config.corsOrigin.split(',').map((s) => s.trim())].filter(Boolean)
  );
  app.use((req, res, next) => {
    const reqHost = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
    const middleware = cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (allowedOrigins.has(origin) || config.nodeEnv !== 'production') {
          return callback(null, true);
        }
        try {
          const parsedOrigin = new URL(origin);
          if (
            (reqHost && parsedOrigin.host === reqHost) ||
            parsedOrigin.hostname.endsWith('.run.app') ||
            parsedOrigin.hostname.endsWith('.aistudio.google.com') ||
            parsedOrigin.hostname === 'localhost' ||
            parsedOrigin.hostname === '127.0.0.1'
          ) {
            return callback(null, true);
          }
        } catch {
          // Invalid Origin header
        }
        return callback(null, false);
      },
      credentials: false,
    });
    middleware(req, res, next);
  });

  // Capture rawBody specifically for Razorpay webhook verification
  app.use(
    express.json({
      limit: '4mb',
      verify: (req, _res, buf) => {
        const reqPath = (req as express.Request).originalUrl.split('?')[0];
        if (reqPath === '/api/payments/razorpay/webhook') {
          (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
        }
      },
    })
  );

  // Rate limiting
  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 25,
    message: { error: 'Too many authentication attempts. Please try again in 15 minutes.' },
  });

  const orderLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    message: { error: 'Too many order requests. Please wait a few minutes.' },
  });

  app.use('/api', apiLimiter);
  app.use('/api/admin/auth', authLimiter);
  app.use('/api/orders', orderLimiter);

  // Serve product images from /src/assets/images (and dist/src/assets/images),
  // falling back to stored_media in DB if a file was cleared on container restart.
  const projectImagesDir = getProjectImagesDir();
  const distImagesDir = path.resolve(process.cwd(), 'dist/src/assets/images');
  const dbMediaHandler: express.RequestHandler = async (req, res, next) => {
    const filename = String(req.params.filename || '').trim();
    if (!filename) {
      next();
      return;
    }
    const media = await readMediaFromDbAndRehydrate(filename);
    if (!media) {
      next();
      return;
    }
    res.setHeader('Content-Type', media.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=604800');
    res.send(media.buffer);
  };

  app.use('/src/assets/images', express.static(projectImagesDir, { maxAge: '7d' }));
  if (fs.existsSync(distImagesDir)) {
    app.use('/src/assets/images', express.static(distImagesDir, { maxAge: '7d' }));
  }
  app.get('/src/assets/images/:filename', dbMediaHandler);

  // Backward-compatible /uploads serving (public/uploads + dist/uploads + stored_media DB fallback)
  const uploadsDir = path.resolve(process.cwd(), 'public/uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  app.use('/uploads', express.static(uploadsDir, { maxAge: '7d' }));
  const distUploadsDir = path.resolve(process.cwd(), 'dist/uploads');
  if (fs.existsSync(distUploadsDir)) {
    app.use('/uploads', express.static(distUploadsDir, { maxAge: '7d' }));
  }
  app.get('/uploads/:filename', dbMediaHandler);

  // REST APIs
  app.use('/api', publicRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Dynamic SEO endpoints
  app.get('/robots.txt', (req, res) => {
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    res.type('text/plain').send(
      [
        'User-agent: *',
        'Allow: /',
        'Disallow: /admin',
        'Disallow: /api/',
        `Sitemap: ${baseUrl}/sitemap.xml`,
      ].join('\n')
    );
  });

  app.get('/sitemap.xml', async (req, res) => {
    try {
      const baseUrl = `${req.protocol}://${req.get('host')}`;
      const products = await getAllProducts(false);
      const staticPaths = [
        '/',
        '/shop',
        '/track',
        '/about',
        '/contact',
        '/shipping-policy',
        '/return-policy',
        '/privacy-policy',
        '/terms',
      ];

      const urls = [
        ...staticPaths.map((p) => `${baseUrl}${p}`),
        ...products.map((p) => `${baseUrl}/product/${p.slug}`),
      ];

      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${u}</loc></url>`).join('\n')}
</urlset>`;
      res.type('application/xml').send(xml);
    } catch {
      res.status(500).send('Error generating sitemap');
    }
  });

  // Frontend Vite dev middleware or production static build
  if (config.nodeEnv !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = fs.existsSync(path.resolve(process.cwd(), 'dist/index.html'))
      ? path.resolve(process.cwd(), 'dist')
      : path.resolve(import.meta.dirname, 'dist');
    app.use(express.static(distDir, { maxAge: '1h' }));
    app.get(['/assets/*', '/src/assets/images/*', '/uploads/*'], (_req, res) => {
      res.status(404).send('Asset not found');
    });
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (!fs.existsSync(indexHtml)) {
        res.status(500).send('Production build not found. Run npm run build.');
        return;
      }
      res.sendFile(indexHtml);
    });
  }

  // Centralized error handler
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      console.error('[Server Error]', err);
      res.status(500).json({ error: 'Internal server error.' });
    }
  );

  const listenOnPort = (port: number, allowPort3000Fallback: boolean) => {
    const server = app.listen(port, '0.0.0.0', () => {
      console.log(`Gharzy server (${config.nodeEnv}) running on http://0.0.0.0:${port}`);
    });
    server.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EADDRINUSE' && allowPort3000Fallback && port !== 3000) {
        console.warn(
          `[Gharzy] Port ${port} is already in use (reverse proxy detected); falling back to port 3000.`
        );
        listenOnPort(3000, false);
        return;
      }
      console.error('Failed to bind Gharzy server port:', err);
      process.exit(1);
    });
  };

  listenOnPort(config.port, config.nodeEnv === 'production');
}

startServer().catch((err) => {
  console.error('Failed to start Gharzy server:', err);
  process.exit(1);
});
