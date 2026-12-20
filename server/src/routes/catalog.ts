import { Router } from 'express';
import { z } from 'zod';
import { all, get, run } from '../db.js';
import { CATEGORY_LABELS, PRODUCT_CATEGORIES, SPECIES_CATEGORIES, SPECIES_LABELS } from '../constants.js';
import { AppError, clientIp, nowIso, randomToken, rateLimit, route, validate } from '../utils.js';
import { optionalAuth } from '../auth.js';
import { getPublicSettings } from '../settings.js';
import { getAvailable, listLowStock } from '../services/inventory.js';
import { getUnitPrice, type ProductRow } from '../services/pricing.js';
import { getBestSellers, getRecommendations } from '../services/recommendations.js';
import { buildCartView, parseImages } from '../services/cart.js';
import { buildEmail, sendEmail } from '../services/email.js';
import { buildPricingQuote, resolveCartForRequest } from './helpers.js';

export const catalogRouter = Router();

export function serializeProduct(p: ProductRow, opts?: { full?: boolean }) {
  const images = parseImages(p.images);
  const unit = getUnitPrice(p);
  const available = getAvailable(p.id);
  const base = {
    id: p.id,
    slug: p.slug,
    name: p.name,
    sku: p.sku,
    species: p.species,
    speciesName: SPECIES_LABELS[p.species] || p.species,
    category: p.category,
    categoryName: CATEGORY_LABELS[p.category] || p.category,
    subcategory: p.subcategory,
    brand: p.brand,
    image: images[0] ?? null,
    images,
    priceCents: unit,
    listPriceCents: p.price_cents,
    discountPercent: p.price_cents > unit ? Math.round(((p.price_cents - unit) / p.price_cents) * 100) : 0,
    stockAvailable: available,
    inStock: available > 0,
    isFeatured: !!p.is_featured,
    isSubscriptionEligible: !!p.is_subscription_eligible,
  };
  if (!opts?.full) return base;
  return {
    ...base,
    barcode: p.barcode,
    description: p.description,
    costCents: p.cost_cents,
    lowStockThreshold: p.low_stock_threshold,
    weightGrams: p.weight_grams,
    dimensionsMm: { length: p.length_mm, width: p.width_mm, height: p.height_mm },
    variations: JSON.parse(p.variations || '[]') as unknown[],
    status: p.status,
    createdAt: p.created_at,
    updatedAt: p.updated_at,
  };
}

catalogRouter.get('/categories', (_req, res) => {
  const counts = all<{ species: string; n: number }>(`SELECT species, COUNT(*) AS n FROM products WHERE status = 'active' GROUP BY species`);
  const catCounts = all<{ category: string; n: number }>(`SELECT category, COUNT(*) AS n FROM products WHERE status = 'active' GROUP BY category`);
  res.json({
    species: SPECIES_CATEGORIES.map((c) => ({ ...c, productCount: counts.find((x) => x.species === c.slug)?.n ?? 0 })),
    productCategories: PRODUCT_CATEGORIES.map((c) => ({ ...c, productCount: catCounts.find((x) => x.category === c.slug)?.n ?? 0 })),
  });
});

catalogRouter.get(
  '/products',
  route(async (req, res) => {
    const q = z
      .object({
        q: z.string().trim().max(100).optional(),
        species: z.string().trim().max(40).optional(),
        category: z.string().trim().max(40).optional(),
        brand: z.string().trim().max(80).optional(),
        minPrice: z.coerce.number().min(0).max(100000).optional(),
        maxPrice: z.coerce.number().min(0).max(100000).optional(),
        availability: z.enum(['all', 'in_stock', 'out_of_stock']).optional(),
        sort: z.enum(['newest', 'price_asc', 'price_desc', 'name', 'featured', 'best_selling']).optional(),
        featured: z.enum(['true', 'false']).optional(),
        page: z.coerce.number().int().min(1).max(10000).optional(),
        pageSize: z.coerce.number().int().min(1).max(48).optional(),
      })
      .parse(req.query);

    const page = q.page || 1;
    const pageSize = q.pageSize || 12;
    const where: string[] = [`p.status = 'active'`];
    const params: unknown[] = [];
    if (q.q) {
      where.push(`(p.name LIKE ? OR p.description LIKE ? OR p.sku LIKE ? OR p.brand LIKE ? OR p.subcategory LIKE ?)`);
      const like = `%${q.q.replace(/[%_]/g, '\\$&')}%`;
      params.push(like, like, like, like, like);
    }
    if (q.species) {
      where.push('p.species = ?');
      params.push(q.species);
    }
    if (q.category) {
      where.push('p.category = ?');
      params.push(q.category);
    }
    if (q.brand) {
      where.push('p.brand = ?');
      params.push(q.brand);
    }
    if (q.featured === 'true') where.push('p.is_featured = 1');
    if (q.minPrice !== undefined) {
      where.push('COALESCE(p.discount_price_cents, p.price_cents) >= ?');
      params.push(Math.round(q.minPrice * 100));
    }
    if (q.maxPrice !== undefined) {
      where.push('COALESCE(p.discount_price_cents, p.price_cents) <= ?');
      params.push(Math.round(q.maxPrice * 100));
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    let orderSql = 'ORDER BY p.is_featured DESC, p.id DESC';
    if (q.sort === 'price_asc') orderSql = 'ORDER BY COALESCE(p.discount_price_cents, p.price_cents) ASC, p.name ASC';
    else if (q.sort === 'price_desc') orderSql = 'ORDER BY COALESCE(p.discount_price_cents, p.price_cents) DESC, p.name ASC';
    else if (q.sort === 'name') orderSql = 'ORDER BY p.name ASC';
    else if (q.sort === 'newest') orderSql = 'ORDER BY p.created_at DESC, p.id DESC';
    else if (q.sort === 'featured') orderSql = 'ORDER BY p.is_featured DESC, p.id ASC';
    else if (q.sort === 'best_selling') orderSql = 'ORDER BY (SELECT COALESCE(SUM(oi.quantity),0) FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.product_id = p.id AND o.payment_status IN (\'paid\',\'partially_refunded\')) DESC, p.id ASC';

    let rows = all<ProductRow>(`SELECT p.* FROM products p ${whereSql} ${orderSql}`, ...params);
    if (q.availability === 'in_stock') rows = rows.filter((p) => getAvailable(p.id) > 0);
    else if (q.availability === 'out_of_stock') rows = rows.filter((p) => getAvailable(p.id) <= 0);
    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const paged = rows.slice((page - 1) * pageSize, page * pageSize);

    const brands = all<{ brand: string }>(`SELECT DISTINCT brand FROM products WHERE status = 'active' AND brand IS NOT NULL AND brand != '' ORDER BY brand ASC`).map((r) => r.brand);
    const priceRange = get<{ minP: number | null; maxP: number | null }>(
      `SELECT MIN(COALESCE(discount_price_cents, price_cents)) AS minP, MAX(COALESCE(discount_price_cents, price_cents)) AS maxP FROM products WHERE status = 'active'`,
    );

    res.json({
      items: paged.map((p) => serializeProduct(p)),
      total,
      page,
      pageSize,
      totalPages,
      brands,
      priceRangeCents: { min: priceRange?.minP ?? 0, max: priceRange?.maxP ?? 0 },
    });
  }),
);

catalogRouter.get(
  '/products/:slug',
  route(async (req, res) => {
    const slug = String(req.params.slug);
    const product = get<ProductRow>('SELECT * FROM products WHERE slug = ?', slug);
    if (!product) throw new AppError(404, 'Product not found.', 'NOT_FOUND');
    const isStaff = !!req.user && req.user.role !== 'customer';
    if (product.status !== 'active' && !isStaff) throw new AppError(404, 'Product not found.', 'NOT_FOUND');
    const related = all<ProductRow>(
      `SELECT * FROM products WHERE status = 'active' AND id != ? AND (species = ? OR category = ?) ORDER BY (species = ?) DESC, is_featured DESC, id ASC LIMIT 4`,
      product.id,
      product.species,
      product.category,
      product.species,
    );
    res.json({
      product: serializeProduct(product, { full: true }),
      related: related.map((p) => serializeProduct(p)),
    });
  }),
);

catalogRouter.post(
  '/products/:id/view',
  optionalAuth,
  route(async (req, res) => {
    if (!req.user) {
      res.json({ ok: true });
      return;
    }
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw new AppError(400, 'Invalid product.', 'INVALID_PARAM');
    run(
      `INSERT INTO recent_views (user_id, product_id, viewed_at) VALUES (?, ?, ?)
       ON CONFLICT(user_id, product_id) DO UPDATE SET viewed_at = excluded.viewed_at`,
      req.user.id,
      id,
      nowIso(),
    );
    res.json({ ok: true });
  }),
);

catalogRouter.get('/recommendations', optionalAuth, route(async (req, res) => {
  res.json({ items: getRecommendations(req.user?.id ?? null, 8) });
}));

catalogRouter.get('/home', optionalAuth, route(async (req, res) => {
  const featured = all<ProductRow>(`SELECT * FROM products WHERE status = 'active' AND is_featured = 1 ORDER BY id ASC LIMIT 8`);
  const stock = listLowStock();
  const featuredIds = new Set(featured.map((p) => p.id));
  const featuredList = featured.filter((p) => getAvailable(p.id) > 0).map((p) => serializeProduct(p));
  // Fill the featured rail with other in-stock products when fewer than 4 products are flagged as featured.
  if (featuredList.length < 4) {
    const extra = all<ProductRow>(`SELECT * FROM products WHERE status = 'active' AND is_featured = 0 ORDER BY id ASC LIMIT 12`).filter(
      (p) => !featuredIds.has(p.id) && getAvailable(p.id) > 0,
    );
    for (const p of extra) {
      if (featuredList.length >= 8) break;
      featuredList.push(serializeProduct(p));
    }
  }
  const catalogStats = get<{ products: number; active: number }>(`SELECT COUNT(*) AS products, COALESCE(SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END),0) AS active FROM products WHERE status != 'archived'`)!;
  res.json({
    settings: getPublicSettings(),
    species: SPECIES_CATEGORIES,
    productCategories: PRODUCT_CATEGORIES,
    featuredProducts: featuredList,
    bestSellers: getBestSellers(8),
    recommendations: getRecommendations(req.user?.id ?? null, 4),
    catalogStats: { products: catalogStats.active, lowStockCount: stock.lowStock.length, outOfStockCount: stock.outOfStock.length },
  });
}));

const newsletterLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, key: (req) => clientIp(req) });

catalogRouter.post(
  '/newsletter',
  newsletterLimiter,
  route(async (req, res) => {
    const data = validate(
      z.object({
        email: z.string().trim().email('Enter a valid email address.').max(254),
        consent: z.literal(true, { errorMap: () => ({ message: 'Consent is required to subscribe.' }) }),
      }),
      req.body,
    );
    const existing = get<{ id: number; unsubscribed_at: string | null }>('SELECT id, unsubscribed_at FROM newsletter_subscribers WHERE email = ? COLLATE NOCASE', data.email);
    if (existing) {
      if (existing.unsubscribed_at) {
        run('UPDATE newsletter_subscribers SET unsubscribed_at = NULL, consent = 1, source = ? WHERE id = ?', 'website', existing.id);
      }
      res.json({ ok: true, message: 'You are subscribed to Paw Haven news.' });
      return;
    }
    run('INSERT INTO newsletter_subscribers (email, consent, source, unsubscribe_token, created_at) VALUES (?, 1, ?, ?, ?)', data.email, 'website', randomToken(24), nowIso());
    const content = buildEmail('Welcome to Paw Haven news', [
      'Thank you for subscribing. You will receive occasional news about products, offers and store updates.',
      'You can unsubscribe at any time using the link in each email.',
    ]);
    void sendEmail({ to: data.email, subject: 'You are subscribed to Paw Haven news', body: content.body, html: content.html, template: 'newsletter_welcome' });
    res.status(201).json({ ok: true, message: 'Thank you for subscribing.' });
  }),
);

catalogRouter.post(
  '/newsletter/unsubscribe',
  route(async (req, res) => {
    const data = validate(z.object({ token: z.string().min(10).max(200) }), req.body);
    run('UPDATE newsletter_subscribers SET unsubscribed_at = ?, consent = 0 WHERE unsubscribe_token = ?', nowIso(), data.token);
    res.json({ ok: true, message: 'You have been unsubscribed.' });
  }),
);

/** Returns delivery options and totals for the current cart with an optional destination. */
catalogRouter.post(
  '/checkout/preview',
  optionalAuth,
  route(async (req, res) => {
    const data = validate(
      z.object({
        state: z.string().trim().max(2).optional().nullable(),
        city: z.string().trim().max(80).optional().nullable(),
        zip: z.string().trim().max(10).optional().nullable(),
      }),
      req.body ?? {},
    );
    const cart = resolveCartForRequest(req, false);
    const view = buildCartView(cart, { address: { state: data.state, city: data.city, zip: data.zip } });
    res.json({ cart: view });
  }),
);

export { buildPricingQuote };
