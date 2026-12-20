import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { APP_URL, CLIENT_DIST, IS_PRODUCTION } from './env.js';
import { AppError, clientIp, rateLimit } from './utils.js';
import { optionalAuth } from './auth.js';
import { PRODUCT_CATEGORIES, SPECIES_CATEGORIES } from './constants.js';
import { all } from './db.js';
import { authRouter } from './routes/auth.js';
import { catalogRouter } from './routes/catalog.js';
import { cartRouter } from './routes/cart.js';
import { ordersRouter } from './routes/orders.js';
import { accountRouter, supportRouter } from './routes/account.js';
import { adminRouter } from './routes/admin.js';
import { stripeWebhookHandler } from './routes/webhooks.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    if (IS_PRODUCTION) res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
    next();
  });

  // Stripe needs the raw request body for signature verification, so this route is mounted before express.json().
  app.post('/api/webhooks/stripe', express.raw({ type: 'application/json', limit: '1mb' }), (req, res) => {
    void stripeWebhookHandler(req, res);
  });

  app.use(express.json({ limit: '256kb' }));

  // CORS: the Vite dev server proxies /api on the same origin. Allow configured origins only.
  const allowedOrigins = new Set([APP_URL, process.env.CORS_ORIGIN || ''].filter(Boolean));
  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || allowedOrigins.has(origin)) return cb(null, true);
        return cb(null, false);
      },
      credentials: false,
      allowedHeaders: ['Content-Type', 'Authorization', 'x-cart-id', 'x-order-email', 'x-ticket-email'],
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    }),
  );

  // General API rate limit
  app.use('/api', rateLimit({ windowMs: 5 * 60 * 1000, max: 1200, key: (req) => clientIp(req) }), optionalAuth);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, time: new Date().toISOString(), service: 'paw-haven-api' });
  });

  app.use('/api/auth', authRouter);
  app.use('/api', catalogRouter);
  app.use('/api/cart', cartRouter);
  app.use('/api/orders', ordersRouter);
  app.use('/api/account', accountRouter);
  app.use('/api/support', supportRouter);
  app.use('/api/admin', adminRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: { message: 'API endpoint not found.', code: 'NOT_FOUND' } });
  });

  // SEO files built from the real catalog
  app.get('/robots.txt', (_req, res) => {
    res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /account\nDisallow: /checkout\nDisallow: /api\n\nSitemap: ${APP_URL}/sitemap.xml\n`);
  });

  app.get('/sitemap.xml', (_req, res) => {
    const products = all<{ slug: string; updated_at: string }>(`SELECT slug, updated_at FROM products WHERE status = 'active' ORDER BY id ASC`);
    const staticPaths = ['/', '/shop', '/about', '/contact', '/faq', '/shipping', '/returns', '/privacy', '/terms', '/cookies', '/login', '/register'];
    const urls: { loc: string; lastmod?: string; priority: string }[] = staticPaths.map((p) => ({ loc: `${APP_URL}${p}`, priority: p === '/' ? '1.0' : '0.6' }));
    for (const c of [...SPECIES_CATEGORIES, ...PRODUCT_CATEGORIES]) {
      urls.push({ loc: `${APP_URL}/category/${c.slug}`, priority: '0.8' });
    }
    for (const p of products) urls.push({ loc: `${APP_URL}/product/${p.slug}`, lastmod: p.updated_at.slice(0, 10), priority: '0.7' });
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
      .map((u) => `  <url><loc>${u.loc}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}<priority>${u.priority}</priority></url>`)
      .join('\n')}\n</urlset>\n`;
    res.type('application/xml').send(xml);
  });

  // Production static hosting of the built client, with SPA fallback.
  const indexHtml = path.join(CLIENT_DIST, 'index.html');
  if (fs.existsSync(indexHtml)) {
    app.use(express.static(CLIENT_DIST, { index: false, maxAge: '1h' }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path === '/robots.txt' || req.path === '/sitemap.xml') return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(indexHtml);
    });
  }

  // 404
  app.use((_req, res) => {
    res.status(404).json({ error: { message: 'Resource not found.', code: 'NOT_FOUND' } });
  });

  // Error handler
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.status).json({ error: { message: err.message, code: err.code, details: err.details } });
      return;
    }
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: { message: 'The request body is not valid JSON.', code: 'INVALID_JSON' } });
      return;
    }
    if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.too.large') {
      res.status(413).json({ error: { message: 'The request body is too large.', code: 'PAYLOAD_TOO_LARGE' } });
      return;
    }
    if (err && typeof err === 'object' && 'sqlite' in err) {
      console.error('[db-error]', req.method, req.path, (err as unknown as Error).message);
      res.status(409).json({ error: { message: 'The request could not be saved because of a data constraint.', code: 'DATA_CONFLICT' } });
      return;
    }
    console.error('[server-error]', req.method, req.path, err);
    res.status(500).json({ error: { message: 'Something went wrong on our side. Please try again.', code: 'INTERNAL_ERROR' } });
  });

  return app;
}
