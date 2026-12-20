import { Router } from 'express';
import { z } from 'zod';
import { all, get, run, tx } from '../db.js';
import { createAudit, hashPassword, requireAdmin, requireManager, requireStaff, type UserRow } from '../auth.js';
import { CATEGORY_LABELS, ORDER_STATUS_LABELS, SPECIES_LABELS, US_STATES } from '../constants.js';
import { AppError, formatCents, intParam, nowIso, route, validate } from '../utils.js';
import { getSetting, setSetting } from '../settings.js';
import { changeStock, getAvailable, getInventory, listLowStock, transferStock, MAIN_BRANCH_ID } from '../services/inventory.js';
import { getUnitPrice, type ProductRow } from '../services/pricing.js';
import { parseImages } from '../services/cart.js';
import { getOrderById, getOrderByNumber, refundOrder, serializeOrder, updateFulfillment, type OrderRow } from '../services/orders.js';
import { getDashboard, getInventoryReport, getProductPerformance, getSalesReport, inventoryCsv, productsCsv, reportPdf, resolveRange, salesCsv } from '../services/reports.js';
import { publicUser } from '../auth.js';
import { buildEmail, sendEmail } from '../services/email.js';

export const adminRouter = Router();
adminRouter.use(requireStaff);

const stateEnum = z.enum(US_STATES as [string, ...string[]]);
const imageUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v.startsWith('https://') || v.startsWith('/images/'), 'Image URLs must start with https:// or /images/.');

function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}

function uniqueSlug(base: string, excludeId?: number): string {
  let slug = base || 'product';
  let n = 1;
  for (;;) {
    const row = get<{ id: number }>('SELECT id FROM products WHERE slug = ?', slug);
    if (!row || row.id === excludeId) return slug;
    n += 1;
    slug = `${base}-${n}`;
  }
}

// ============================================================ DASHBOARD & REPORTS
adminRouter.get(
  '/dashboard',
  route(async (req, res) => {
    const q = validate(z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }), req.query);
    let range: { fromIso: string; toIso: string };
    try {
      range = resolveRange(q.from, q.to);
    } catch {
      throw new AppError(400, 'Enter valid dates in YYYY-MM-DD format.', 'INVALID_DATE');
    }
    res.json({ ...getDashboard(range.fromIso, range.toIso), pendingPaymentNote: 'Unpaid, cancelled and refunded orders are not counted as revenue.' });
  }),
);

adminRouter.get(
  '/reports/sales',
  route(async (req, res) => {
    const q = validate(
      z.object({
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        groupBy: z.enum(['day', 'week', 'month', 'year']).optional(),
      }),
      req.query,
    );
    let range: { fromIso: string; toIso: string };
    try {
      range = resolveRange(q.from, q.to);
    } catch {
      throw new AppError(400, 'Enter valid dates in YYYY-MM-DD format.', 'INVALID_DATE');
    }
    res.json({ range, ...getSalesReport(range.fromIso, range.toIso, q.groupBy || 'day') });
  }),
);

adminRouter.get(
  '/reports/products',
  route(async (req, res) => {
    const q = validate(z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }), req.query);
    const range = resolveRange(q.from, q.to);
    res.json({ range, rows: getProductPerformance(range.fromIso, range.toIso) });
  }),
);

adminRouter.get('/reports/inventory', route(async (_req, res) => {
  res.json(getInventoryReport());
}));

adminRouter.get(
  '/reports/export',
  route(async (req, res) => {
    const q = validate(
      z.object({
        type: z.enum(['sales', 'products', 'inventory']),
        format: z.enum(['csv', 'pdf']).default('csv'),
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        groupBy: z.enum(['day', 'week', 'month', 'year']).optional(),
      }),
      req.query,
    );
    const range = resolveRange(q.from, q.to);
    const stamp = `${range.fromIso.slice(0, 10)}_to_${range.toIso.slice(0, 10)}`;
    if (q.format === 'csv') {
      const csv = q.type === 'sales' ? salesCsv(range.fromIso, range.toIso) : q.type === 'products' ? productsCsv(range.fromIso, range.toIso) : inventoryCsv();
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="pawhaven_${q.type}_${stamp}.csv"`);
      res.send(csv);
      return;
    }
    const pdf = await reportPdf(range.fromIso, range.toIso, q.groupBy || 'month');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="pawhaven_report_${stamp}.pdf"`);
    res.send(pdf);
  }),
);

// ============================================================ PRODUCTS
const productInput = z.object({
  name: z.string().trim().min(2, 'Name is required.').max(140),
  slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and dashes.').max(120).optional(),
  sku: z.string().trim().min(2, 'SKU is required.').max(40),
  barcode: z.string().trim().max(40).optional().nullable().or(z.literal('')),
  species: z.enum(['dogs', 'cats', 'birds', 'fish', 'small-pets']),
  category: z.enum(['pet-food', 'toys-accessories', 'grooming-hygiene', 'health-wellness']),
  subcategory: z.string().trim().min(2, 'Subcategory is required.').max(60),
  brand: z.string().trim().max(80).optional().nullable().or(z.literal('')),
  supplierId: z.coerce.number().int().positive().optional().nullable(),
  description: z.string().trim().min(10, 'Description must be at least 10 characters.').max(5000),
  images: z.array(imageUrl).max(8).default([]),
  costCents: z.coerce.number().int().min(0).max(100000000),
  priceCents: z.coerce.number().int().min(0).max(100000000),
  discountPriceCents: z.coerce.number().int().min(0).max(100000000).optional().nullable(),
  lowStockThreshold: z.coerce.number().int().min(0).max(100000).default(5),
  weightGrams: z.coerce.number().int().min(0).max(10000000).optional().nullable(),
  lengthMm: z.coerce.number().int().min(0).max(100000).optional().nullable(),
  widthMm: z.coerce.number().int().min(0).max(100000).optional().nullable(),
  heightMm: z.coerce.number().int().min(0).max(100000).optional().nullable(),
  variations: z.array(z.object({ name: z.string().trim().min(1).max(40), options: z.array(z.string().trim().min(1).max(40)).min(1).max(20) })).max(10).default([]),
  status: z.enum(['active', 'draft', 'archived']).default('active'),
  isFeatured: z.boolean().default(false),
  isSubscriptionEligible: z.boolean().default(false),
});

function adminProductView(p: ProductRow) {
  const inv = getInventory(p.id, MAIN_BRANCH_ID);
  const images = parseImages(p.images);
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    sku: p.sku,
    barcode: p.barcode,
    species: p.species,
    speciesName: SPECIES_LABELS[p.species] || p.species,
    category: p.category,
    categoryName: CATEGORY_LABELS[p.category] || p.category,
    subcategory: p.subcategory,
    brand: p.brand,
    supplierId: p.supplier_id,
    description: p.description,
    images,
    image: images[0] ?? null,
    costCents: p.cost_cents,
    priceCents: p.price_cents,
    discountPriceCents: p.discount_price_cents,
    unitPriceCents: getUnitPrice(p),
    lowStockThreshold: p.low_stock_threshold,
    weightGrams: p.weight_grams,
    lengthMm: p.length_mm,
    widthMm: p.width_mm,
    heightMm: p.height_mm,
    variations: JSON.parse(p.variations || '[]') as unknown[],
    status: p.status,
    isFeatured: !!p.is_featured,
    isSubscriptionEligible: !!p.is_subscription_eligible,
    quantity: inv.quantity,
    reserved: inv.reserved,
    available: inv.quantity - inv.reserved,
    createdAt: p.created_at,
    updatedAt: p.updated_at,
  };
}

adminRouter.get(
  '/products',
  route(async (req, res) => {
    const q = validate(
      z.object({
        q: z.string().trim().max(100).optional(),
        status: z.enum(['all', 'active', 'draft', 'archived']).optional(),
        page: z.coerce.number().int().min(1).max(10000).optional(),
        pageSize: z.coerce.number().int().min(1).max(100).optional(),
      }),
      req.query,
    );
    const page = q.page || 1;
    const pageSize = q.pageSize || 20;
    const where: string[] = [];
    const params: unknown[] = [];
    if (q.q) {
      where.push('(p.name LIKE ? OR p.sku LIKE ? OR p.brand LIKE ? OR p.barcode LIKE ?)');
      const like = `%${q.q.replace(/[%_]/g, '\\$&')}%`;
      params.push(like, like, like, like);
    }
    if (q.status && q.status !== 'all') {
      where.push('p.status = ?');
      params.push(q.status);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = get<{ n: number }>(`SELECT COUNT(*) AS n FROM products p ${whereSql}`, ...params)!.n;
    const rows = all<ProductRow>(`SELECT p.* FROM products p ${whereSql} ORDER BY p.id DESC LIMIT ? OFFSET ?`, ...params, pageSize, (page - 1) * pageSize);
    res.json({ items: rows.map(adminProductView), total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) });
  }),
);

adminRouter.get(
  '/products/:id',
  route(async (req, res) => {
    const product = get<ProductRow>('SELECT * FROM products WHERE id = ?', intParam(req.params.id));
    if (!product) throw new AppError(404, 'Product not found.', 'NOT_FOUND');
    res.json({ product: adminProductView(product) });
  }),
);

adminRouter.post(
  '/products',
  requireManager,
  route(async (req, res) => {
    const data = validate(productInput, req.body);
    const initialStock = validate(z.object({ initialStock: z.coerce.number().int().min(0).max(1000000).optional() }), req.body).initialStock ?? 0;
    if (data.discountPriceCents !== null && data.discountPriceCents !== undefined && data.discountPriceCents >= data.priceCents) {
      throw new AppError(400, 'Discount price must be lower than the selling price.', 'INVALID_PRICE');
    }
    if (data.supplierId) {
      const supplier = get<{ id: number }>('SELECT id FROM suppliers WHERE id = ?', data.supplierId);
      if (!supplier) throw new AppError(400, 'Supplier not found.', 'INVALID_SUPPLIER');
    }
    const now = nowIso();
    const id = tx(() => {
      const slug = uniqueSlug(data.slug || slugify(data.name));
      let sku = data.sku;
      if (get<{ id: number }>('SELECT id FROM products WHERE sku = ?', sku)) throw new AppError(409, 'A product with this SKU already exists.', 'DUPLICATE_SKU');
      if (data.barcode && get<{ id: number }>('SELECT id FROM products WHERE barcode = ?', data.barcode)) throw new AppError(409, 'A product with this barcode already exists.', 'DUPLICATE_BARCODE');
      const ins = run(
        `INSERT INTO products (slug, name, sku, barcode, species, category, subcategory, brand, supplier_id, description, images, cost_cents, price_cents, discount_price_cents,
          low_stock_threshold, weight_grams, length_mm, width_mm, height_mm, variations, status, is_featured, is_subscription_eligible, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        slug,
        data.name,
        sku,
        data.barcode || null,
        data.species,
        data.category,
        data.subcategory,
        data.brand || null,
        data.supplierId || null,
        data.description,
        JSON.stringify(data.images),
        data.costCents,
        data.priceCents,
        data.discountPriceCents ?? null,
        data.lowStockThreshold,
        data.weightGrams ?? null,
        data.lengthMm ?? null,
        data.widthMm ?? null,
        data.heightMm ?? null,
        JSON.stringify(data.variations),
        data.status,
        data.isFeatured ? 1 : 0,
        data.isSubscriptionEligible ? 1 : 0,
        now,
        now,
      );
      run('INSERT OR IGNORE INTO inventory (product_id, branch_id, quantity, reserved) VALUES (?, ?, 0, 0)', ins.lastInsertRowid, MAIN_BRANCH_ID);
      if (initialStock > 0) {
        changeStock({ productId: ins.lastInsertRowid, branchId: MAIN_BRANCH_ID, type: 'receive', delta: initialStock, reason: 'Initial stock when product was created', userId: req.user!.id, referenceType: 'product', referenceId: ins.lastInsertRowid });
      }
      return ins.lastInsertRowid;
    });
    createAudit(req.user!.id, 'product.create', 'product', id, { name: data.name, sku: data.sku });
    res.status(201).json({ product: adminProductView(get<ProductRow>('SELECT * FROM products WHERE id = ?', id)!) });
  }),
);

adminRouter.patch(
  '/products/:id',
  requireManager,
  route(async (req, res) => {
    const id = intParam(req.params.id);
    const existing = get<ProductRow>('SELECT * FROM products WHERE id = ?', id);
    if (!existing) throw new AppError(404, 'Product not found.', 'NOT_FOUND');
    const schema = productInput.partial().extend({ initialStock: z.coerce.number().int().min(0).optional() });
    const data = validate(schema, req.body);
    const nextPrice = data.priceCents ?? existing.price_cents;
    const nextDiscount = data.discountPriceCents === undefined ? existing.discount_price_cents : data.discountPriceCents;
    if (nextDiscount !== null && nextDiscount !== undefined && nextDiscount >= nextPrice) {
      throw new AppError(400, 'Discount price must be lower than the selling price.', 'INVALID_PRICE');
    }
    if (data.sku && data.sku !== existing.sku && get<{ id: number }>('SELECT id FROM products WHERE sku = ? AND id != ?', data.sku, id)) {
      throw new AppError(409, 'A product with this SKU already exists.', 'DUPLICATE_SKU');
    }
    if (data.barcode && data.barcode !== existing.barcode && get<{ id: number }>('SELECT id FROM products WHERE barcode = ? AND id != ?', data.barcode, id)) {
      throw new AppError(409, 'A product with this barcode already exists.', 'DUPLICATE_BARCODE');
    }
    if (data.supplierId) {
      if (!get<{ id: number }>('SELECT id FROM suppliers WHERE id = ?', data.supplierId)) throw new AppError(400, 'Supplier not found.', 'INVALID_SUPPLIER');
    }
    if (data.initialStock !== undefined) {
      throw new AppError(400, 'Use the inventory adjustment screen to change stock. This keeps the stock history accurate.', 'USE_INVENTORY_ADJUSTMENT');
    }
    const now = nowIso();
    run(
      `UPDATE products SET slug = ?, name = ?, sku = ?, barcode = ?, species = ?, category = ?, subcategory = ?, brand = ?, supplier_id = ?, description = ?, images = ?,
        cost_cents = ?, price_cents = ?, discount_price_cents = ?, low_stock_threshold = ?, weight_grams = ?, length_mm = ?, width_mm = ?, height_mm = ?, variations = ?,
        status = ?, is_featured = ?, is_subscription_eligible = ?, updated_at = ? WHERE id = ?`,
      data.slug ? uniqueSlug(data.slug, id) : existing.slug,
      data.name ?? existing.name,
      data.sku ?? existing.sku,
      data.barcode === undefined ? existing.barcode : data.barcode || null,
      data.species ?? existing.species,
      data.category ?? existing.category,
      data.subcategory ?? existing.subcategory,
      data.brand === undefined ? existing.brand : data.brand || null,
      data.supplierId === undefined ? existing.supplier_id : data.supplierId || null,
      data.description ?? existing.description,
      data.images ? JSON.stringify(data.images) : existing.images,
      data.costCents ?? existing.cost_cents,
      data.priceCents ?? existing.price_cents,
      data.discountPriceCents === undefined ? existing.discount_price_cents : data.discountPriceCents,
      data.lowStockThreshold ?? existing.low_stock_threshold,
      data.weightGrams === undefined ? existing.weight_grams : data.weightGrams,
      data.lengthMm === undefined ? existing.length_mm : data.lengthMm,
      data.widthMm === undefined ? existing.width_mm : data.widthMm,
      data.heightMm === undefined ? existing.height_mm : data.heightMm,
      data.variations ? JSON.stringify(data.variations) : existing.variations,
      data.status ?? existing.status,
      data.isFeatured === undefined ? existing.is_featured : data.isFeatured ? 1 : 0,
      data.isSubscriptionEligible === undefined ? existing.is_subscription_eligible : data.isSubscriptionEligible ? 1 : 0,
      now,
      id,
    );
    createAudit(req.user!.id, 'product.update', 'product', id, { fields: Object.keys(req.body || {}) });
    res.json({ product: adminProductView(get<ProductRow>('SELECT * FROM products WHERE id = ?', id)!) });
  }),
);

adminRouter.delete(
  '/products/:id',
  requireAdmin,
  route(async (req, res) => {
    const id = intParam(req.params.id);
    const existing = get<ProductRow>('SELECT * FROM products WHERE id = ?', id);
    if (!existing) throw new AppError(404, 'Product not found.', 'NOT_FOUND');
    run(`UPDATE products SET status = 'archived', updated_at = ? WHERE id = ?`, nowIso(), id);
    createAudit(req.user!.id, 'product.archive', 'product', id, { name: existing.name });
    res.json({ ok: true, message: 'Product archived. Historical orders and stock records are kept.' });
  }),
);

// ============================================================ INVENTORY
adminRouter.get(
  '/inventory',
  route(async (req, res) => {
    const q = validate(z.object({ productId: z.coerce.number().int().positive().optional(), limit: z.coerce.number().int().min(1).max(200).optional() }), req.query);
    const report = getInventoryReport();
    const movements = all<Record<string, unknown>>(
      `SELECT m.id, m.product_id, p.name AS product_name, p.sku, m.branch_id, b.name AS branch_name, m.type, m.quantity_delta, m.prev_qty, m.new_qty, m.reason,
              m.reference_type, m.reference_id, m.created_at, u.name AS user_name
       FROM inventory_movements m JOIN products p ON p.id = m.product_id JOIN branches b ON b.id = m.branch_id LEFT JOIN users u ON u.id = m.user_id
       ${q.productId ? 'WHERE m.product_id = ?' : ''} ORDER BY m.id DESC LIMIT ?`,
      ...(q.productId ? [q.productId, q.limit || 50] : [q.limit || 50]),
    );
    res.json({ ...report, movements });
  }),
);

adminRouter.post(
  '/inventory/adjust',
  requireManager,
  route(async (req, res) => {
    const data = validate(
      z.object({
        productId: z.coerce.number().int().positive(),
        delta: z.coerce.number().int().optional(),
        newQuantity: z.coerce.number().int().min(0).max(1000000).optional(),
        reason: z.string().trim().min(3, 'A reason is required for every stock adjustment.').max(300),
        branchId: z.coerce.number().int().positive().optional(),
      }),
      req.body,
    );
    if (data.delta === undefined && data.newQuantity === undefined) throw new AppError(400, 'Provide a quantity change or a new quantity.', 'INVALID_ADJUSTMENT');
    if (data.delta !== undefined && data.newQuantity !== undefined) throw new AppError(400, 'Provide either a quantity change or a new quantity, not both.', 'INVALID_ADJUSTMENT');
    const branchId = data.branchId || MAIN_BRANCH_ID;
    const product = get<ProductRow>('SELECT * FROM products WHERE id = ?', data.productId);
    if (!product) throw new AppError(404, 'Product not found.', 'NOT_FOUND');
    const result = tx(() => {
      const current = getInventory(data.productId, branchId);
      const delta = data.newQuantity !== undefined ? data.newQuantity - current.quantity : data.delta!;
      if (delta === 0) throw new AppError(400, 'The new quantity is the same as the current quantity.', 'NO_CHANGE');
      return changeStock({ productId: data.productId, branchId, type: 'adjustment', delta, reason: data.reason, userId: req.user!.id, referenceType: 'manual_adjustment' });
    });
    createAudit(req.user!.id, 'inventory.adjust', 'product', data.productId, { ...result, reason: data.reason });
    res.json({ ok: true, ...result, product: adminProductView(product) });
  }),
);

adminRouter.post(
  '/inventory/transfer',
  requireAdmin,
  route(async (req, res) => {
    const data = validate(
      z.object({
        productId: z.coerce.number().int().positive(),
        fromBranchId: z.coerce.number().int().positive(),
        toBranchId: z.coerce.number().int().positive(),
        quantity: z.coerce.number().int().positive().max(1000000),
        reason: z.string().trim().max(300).optional(),
      }),
      req.body,
    );
    tx(() => transferStock({ ...data, userId: req.user!.id }));
    createAudit(req.user!.id, 'inventory.transfer', 'product', data.productId, data);
    res.json({ ok: true });
  }),
);

adminRouter.get(
  '/branches',
  route(async (_req, res) => {
    res.json({ branches: all('SELECT * FROM branches ORDER BY id ASC') });
  }),
);

adminRouter.post(
  '/branches',
  requireAdmin,
  route(async (req, res) => {
    const data = validate(z.object({ name: z.string().trim().min(2).max(80), code: z.string().trim().min(2).max(20).regex(/^[A-Za-z0-9-]+$/), address: z.string().trim().max(300).optional().nullable() }), req.body);
    if (get<{ id: number }>('SELECT id FROM branches WHERE code = ?', data.code)) throw new AppError(409, 'A branch with this code exists.', 'DUPLICATE_CODE');
    const ins = run('INSERT INTO branches (name, code, address, is_active, created_at) VALUES (?, ?, ?, 1, ?)', data.name, data.code.toUpperCase(), data.address || null, nowIso());
    createAudit(req.user!.id, 'branch.create', 'branch', ins.lastInsertRowid, data);
    res.status(201).json({ branch: get('SELECT * FROM branches WHERE id = ?', ins.lastInsertRowid) });
  }),
);

// ============================================================ SUPPLIERS & PURCHASING
const supplierInput = z.object({
  name: z.string().trim().min(2).max(140),
  contactPerson: z.string().trim().max(120).optional().nullable().or(z.literal('')),
  email: z.string().trim().email().max(254).optional().nullable().or(z.literal('')),
  phone: z.string().trim().max(30).optional().nullable().or(z.literal('')),
  address: z.string().trim().max(300).optional().nullable().or(z.literal('')),
  paymentTerms: z.string().trim().max(200).optional().nullable().or(z.literal('')),
  notes: z.string().trim().max(1000).optional().nullable().or(z.literal('')),
});

function supplierView(s: Record<string, unknown>) {
  return {
    id: s.id,
    name: s.name,
    contactPerson: s.contact_person,
    email: s.email,
    phone: s.phone,
    address: s.address,
    paymentTerms: s.payment_terms,
    notes: s.notes,
    createdAt: s.created_at,
    updatedAt: s.updated_at,
  };
}

adminRouter.get('/suppliers', route(async (_req, res) => {
  const rows = all<Record<string, unknown>>(
    `SELECT s.*, (SELECT COUNT(*) FROM products p WHERE p.supplier_id = s.id) AS product_count FROM suppliers s ORDER BY s.name ASC`,
  );
  res.json({ suppliers: rows.map((s) => ({ ...supplierView(s), productCount: s.product_count })) });
}));

adminRouter.post(
  '/suppliers',
  requireManager,
  route(async (req, res) => {
    const data = validate(supplierInput, req.body);
    const now = nowIso();
    const ins = run(
      `INSERT INTO suppliers (name, contact_person, email, phone, address, payment_terms, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      data.name,
      data.contactPerson || null,
      data.email || null,
      data.phone || null,
      data.address || null,
      data.paymentTerms || null,
      data.notes || null,
      now,
      now,
    );
    createAudit(req.user!.id, 'supplier.create', 'supplier', ins.lastInsertRowid, { name: data.name });
    res.status(201).json({ supplier: supplierView(get<Record<string, unknown>>('SELECT * FROM suppliers WHERE id = ?', ins.lastInsertRowid)!) });
  }),
);

adminRouter.patch(
  '/suppliers/:id',
  requireManager,
  route(async (req, res) => {
    const id = intParam(req.params.id);
    const existing = get<Record<string, unknown>>('SELECT * FROM suppliers WHERE id = ?', id);
    if (!existing) throw new AppError(404, 'Supplier not found.', 'NOT_FOUND');
    const data = validate(supplierInput.partial(), req.body);
    run(
      `UPDATE suppliers SET name = ?, contact_person = ?, email = ?, phone = ?, address = ?, payment_terms = ?, notes = ?, updated_at = ? WHERE id = ?`,
      data.name ?? existing.name,
      data.contactPerson === undefined ? existing.contact_person : data.contactPerson || null,
      data.email === undefined ? existing.email : data.email || null,
      data.phone === undefined ? existing.phone : data.phone || null,
      data.address === undefined ? existing.address : data.address || null,
      data.paymentTerms === undefined ? existing.payment_terms : data.paymentTerms || null,
      data.notes === undefined ? existing.notes : data.notes || null,
      nowIso(),
      id,
    );
    createAudit(req.user!.id, 'supplier.update', 'supplier', id);
    res.json({ supplier: supplierView(get<Record<string, unknown>>('SELECT * FROM suppliers WHERE id = ?', id)!) });
  }),
);

adminRouter.delete(
  '/suppliers/:id',
  requireAdmin,
  route(async (req, res) => {
    const id = intParam(req.params.id);
    const existing = get<{ id: number }>('SELECT id FROM suppliers WHERE id = ?', id);
    if (!existing) throw new AppError(404, 'Supplier not found.', 'NOT_FOUND');
    const orders = get<{ n: number }>('SELECT COUNT(*) AS n FROM purchase_orders WHERE supplier_id = ?', id)!.n;
    if (orders > 0) throw new AppError(409, 'This supplier has purchase orders and cannot be deleted.', 'SUPPLIER_IN_USE');
    run('UPDATE products SET supplier_id = NULL WHERE supplier_id = ?', id);
    run('DELETE FROM suppliers WHERE id = ?', id);
    createAudit(req.user!.id, 'supplier.delete', 'supplier', id);
    res.json({ ok: true });
  }),
);

function poView(id: number) {
  const po = get<Record<string, unknown>>(
    `SELECT po.*, s.name AS supplier_name FROM purchase_orders po JOIN suppliers s ON s.id = po.supplier_id WHERE po.id = ?`,
    id,
  );
  if (!po) return null;
  const items = all<Record<string, unknown>>(
    `SELECT poi.*, p.name AS product_name, p.sku FROM purchase_order_items poi JOIN products p ON p.id = poi.product_id WHERE poi.po_id = ? ORDER BY poi.id ASC`,
    id,
  );
  const totalCostCents = items.reduce((s, i) => s + Number(i.quantity_ordered) * Number(i.unit_cost_cents), 0);
  return {
    id: po.id,
    poNumber: po.po_number,
    supplierId: po.supplier_id,
    supplierName: po.supplier_name,
    status: po.status,
    notes: po.notes,
    expectedAt: po.expected_at,
    receivedAt: po.received_at,
    createdAt: po.created_at,
    updatedAt: po.updated_at,
    totalCostCents,
    items: items.map((i) => ({
      id: i.id,
      productId: i.product_id,
      productName: i.product_name,
      sku: i.sku,
      quantityOrdered: i.quantity_ordered,
      quantityReceived: i.quantity_received,
      unitCostCents: i.unit_cost_cents,
    })),
  };
}

adminRouter.get(
  '/purchase-orders',
  route(async (_req, res) => {
    const rows = all<{ id: number }>('SELECT id FROM purchase_orders ORDER BY id DESC LIMIT 200');
    res.json({ purchaseOrders: rows.map((r) => poView(r.id)) });
  }),
);

adminRouter.get(
  '/purchase-orders/:id',
  route(async (req, res) => {
    const po = poView(intParam(req.params.id));
    if (!po) throw new AppError(404, 'Purchase order not found.', 'NOT_FOUND');
    res.json({ purchaseOrder: po });
  }),
);

adminRouter.post(
  '/purchase-orders',
  requireManager,
  route(async (req, res) => {
    const data = validate(
      z.object({
        supplierId: z.coerce.number().int().positive(),
        expectedAt: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD.').optional().nullable().or(z.literal('')),
        notes: z.string().trim().max(1000).optional().nullable(),
        items: z
          .array(z.object({ productId: z.coerce.number().int().positive(), quantity: z.coerce.number().int().min(1).max(1000000), unitCostCents: z.coerce.number().int().min(0).max(100000000) }))
          .min(1, 'Add at least one item.')
          .max(200),
      }),
      req.body,
    );
    if (!get<{ id: number }>('SELECT id FROM suppliers WHERE id = ?', data.supplierId)) throw new AppError(400, 'Supplier not found.', 'INVALID_SUPPLIER');
    for (const item of data.items) {
      if (!get<{ id: number }>('SELECT id FROM products WHERE id = ?', item.productId)) throw new AppError(400, `Product ${item.productId} not found.`, 'INVALID_PRODUCT');
    }
    const now = nowIso();
    const id = tx(() => {
      const ins = run(
        `INSERT INTO purchase_orders (po_number, supplier_id, status, notes, expected_at, created_by, created_at, updated_at) VALUES (?, ?, 'ordered', ?, ?, ?, ?, ?)`,
        `TMP-${now}-${Math.random().toString(36).slice(2, 8)}`,
        data.supplierId,
        data.notes || null,
        data.expectedAt || null,
        req.user!.id,
        now,
        now,
      );
      const poId = ins.lastInsertRowid;
      run('UPDATE purchase_orders SET po_number = ? WHERE id = ?', `PO-${100000 + poId}`, poId);
      for (const item of data.items) {
        run('INSERT INTO purchase_order_items (po_id, product_id, quantity_ordered, quantity_received, unit_cost_cents) VALUES (?, ?, ?, 0, ?)', poId, item.productId, item.quantity, item.unitCostCents);
      }
      return poId;
    });
    createAudit(req.user!.id, 'purchase_order.create', 'purchase_order', id, { supplierId: data.supplierId });
    res.status(201).json({ purchaseOrder: poView(id) });
  }),
);

adminRouter.post(
  '/purchase-orders/:id/receive',
  requireManager,
  route(async (req, res) => {
    const id = intParam(req.params.id);
    const data = validate(
      z.object({
        items: z.array(z.object({ itemId: z.coerce.number().int().positive(), quantityReceived: z.coerce.number().int().min(0).max(1000000) })).min(1).max(200),
        note: z.string().trim().max(300).optional().nullable(),
      }),
      req.body,
    );
    tx(() => {
      const po = get<Record<string, unknown>>('SELECT * FROM purchase_orders WHERE id = ?', id);
      if (!po) throw new AppError(404, 'Purchase order not found.', 'NOT_FOUND');
      if (!['ordered', 'partially_received'].includes(String(po.status))) {
        throw new AppError(400, 'This purchase order cannot receive more stock in its current status.', 'INVALID_STATE');
      }
      let anyReceived = false;
      for (const line of data.items) {
        const item = get<{ id: number; po_id: number; product_id: number; quantity_ordered: number; quantity_received: number; unit_cost_cents: number }>(
          'SELECT * FROM purchase_order_items WHERE id = ? AND po_id = ?',
          line.itemId,
          id,
        );
        if (!item) throw new AppError(400, 'Purchase order item not found.', 'INVALID_ITEM');
        const remaining = item.quantity_ordered - item.quantity_received;
        if (line.quantityReceived > remaining) {
          throw new AppError(400, `Received quantity for item ${item.id} is more than the outstanding quantity of ${remaining}.`, 'OVER_RECEIPT');
        }
        if (line.quantityReceived <= 0) continue;
        anyReceived = true;
        run('UPDATE purchase_order_items SET quantity_received = quantity_received + ? WHERE id = ? AND quantity_received + ? <= quantity_ordered', line.quantityReceived, item.id, line.quantityReceived);
        changeStock({
          productId: item.product_id,
          branchId: MAIN_BRANCH_ID,
          type: 'receive',
          delta: line.quantityReceived,
          reason: `Received against ${String(po.po_number)}${data.note ? `: ${data.note}` : ''}`,
          userId: req.user!.id,
          referenceType: 'purchase_order',
          referenceId: String(po.po_number),
        });
        run('UPDATE products SET cost_cents = ?, updated_at = ? WHERE id = ?', item.unit_cost_cents, nowIso(), item.product_id);
      }
      if (!anyReceived) throw new AppError(400, 'Enter the received quantity for at least one item.', 'NOTHING_RECEIVED');
      const outstanding = get<{ n: number }>('SELECT COUNT(*) AS n FROM purchase_order_items WHERE po_id = ? AND quantity_received < quantity_ordered', id)!.n;
      const now = nowIso();
      if (outstanding === 0) run(`UPDATE purchase_orders SET status = 'received', received_at = ?, updated_at = ? WHERE id = ?`, now, now, id);
      else run(`UPDATE purchase_orders SET status = 'partially_received', updated_at = ? WHERE id = ?`, now, id);
    });
    createAudit(req.user!.id, 'purchase_order.receive', 'purchase_order', id, data);
    res.json({ purchaseOrder: poView(id) });
  }),
);

adminRouter.post(
  '/purchase-orders/:id/cancel',
  requireManager,
  route(async (req, res) => {
    const id = intParam(req.params.id);
    const po = get<{ id: number; status: string; po_number: string }>('SELECT id, status, po_number FROM purchase_orders WHERE id = ?', id);
    if (!po) throw new AppError(404, 'Purchase order not found.', 'NOT_FOUND');
    if (!['draft', 'ordered'].includes(po.status)) throw new AppError(400, 'Only orders with no received stock can be cancelled.', 'INVALID_STATE');
    run(`UPDATE purchase_orders SET status = 'cancelled', updated_at = ? WHERE id = ?`, nowIso(), id);
    createAudit(req.user!.id, 'purchase_order.cancel', 'purchase_order', id);
    res.json({ purchaseOrder: poView(id) });
  }),
);

// ============================================================ ORDERS & REFUNDS
adminRouter.get(
  '/orders',
  route(async (req, res) => {
    const q = validate(
      z.object({
        status: z.string().trim().max(40).optional(),
        paymentStatus: z.string().trim().max(40).optional(),
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        search: z.string().trim().max(100).optional(),
        page: z.coerce.number().int().min(1).max(10000).optional(),
        pageSize: z.coerce.number().int().min(1).max(100).optional(),
      }),
      req.query,
    );
    const page = q.page || 1;
    const pageSize = q.pageSize || 20;
    const where: string[] = ['1=1'];
    const params: unknown[] = [];
    if (q.status && q.status !== 'all') {
      where.push('status = ?');
      params.push(q.status);
    }
    if (q.paymentStatus && q.paymentStatus !== 'all') {
      where.push('payment_status = ?');
      params.push(q.paymentStatus);
    }
    if (q.from) {
      where.push('created_at >= ?');
      params.push(`${q.from}T00:00:00.000Z`);
    }
    if (q.to) {
      where.push('created_at <= ?');
      params.push(`${q.to}T23:59:59.999Z`);
    }
    if (q.search) {
      where.push('(order_number LIKE ? OR customer_name LIKE ? OR customer_email LIKE ?)');
      const like = `%${q.search.replace(/[%_]/g, '\\$&')}%`;
      params.push(like, like, like);
    }
    const whereSql = where.join(' AND ');
    const total = get<{ n: number }>(`SELECT COUNT(*) AS n FROM orders WHERE ${whereSql}`, ...params)!.n;
    const rows = all<OrderRow>(`SELECT * FROM orders WHERE ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`, ...params, pageSize, (page - 1) * pageSize);
    res.json({
      orders: rows.map((o) => ({
        id: o.id,
        orderNumber: o.order_number,
        status: o.status,
        statusLabel: ORDER_STATUS_LABELS[o.status] || o.status,
        paymentStatus: o.payment_status,
        fulfillmentMethod: o.fulfillment_method,
        customerName: o.customer_name,
        customerEmail: o.customer_email,
        totalCents: o.total_cents,
        refundedCents: o.refunded_cents,
        paymentMethod: o.payment_method,
        createdAt: o.created_at,
        paidAt: o.paid_at,
      })),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    });
  }),
);

adminRouter.get(
  '/orders/:orderNumber',
  route(async (req, res) => {
    const order = getOrderByNumber(String(req.params.orderNumber));
    if (!order) throw new AppError(404, 'Order not found.', 'NOT_FOUND');
    res.json({ order: serializeOrder(order) });
  }),
);

adminRouter.post(
  '/orders/:orderNumber/fulfillment',
  route(async (req, res) => {
    const data = validate(
      z.object({
        status: z.enum(['processing', 'packed', 'shipped', 'in_transit', 'delivered']),
        trackingNumber: z.string().trim().max(80).optional().nullable(),
        carrier: z.string().trim().max(80).optional().nullable(),
        message: z.string().trim().max(400).optional().nullable(),
      }),
      req.body,
    );
    const order = await updateFulfillment(String(req.params.orderNumber), data, req.user!);
    createAudit(req.user!.id, 'order.fulfillment', 'order', order.orderNumber, { status: data.status });
    res.json({ order });
  }),
);

adminRouter.post(
  '/orders/:orderNumber/refund',
  requireManager,
  route(async (req, res) => {
    const order = getOrderByNumber(String(req.params.orderNumber));
    if (!order) throw new AppError(404, 'Order not found.', 'NOT_FOUND');
    const data = validate(
      z.object({
        amountCents: z.coerce.number().int().positive(),
        reason: z.string().trim().min(3, 'Add a refund reason.').max(500),
        restock: z.boolean().optional(),
      }),
      req.body,
    );
    const updated = await refundOrder({ orderId: order.id, amountCents: data.amountCents, reason: data.reason, restock: !!data.restock, actor: req.user! });
    createAudit(req.user!.id, 'order.refund', 'order', order.order_number, { amountCents: data.amountCents, restock: !!data.restock });
    res.json({ order: updated });
  }),
);

adminRouter.get(
  '/refunds',
  route(async (_req, res) => {
    const rows = all<Record<string, unknown>>(
      `SELECT r.id, r.order_id, o.order_number, r.amount_cents, r.reason, r.restock, r.stripe_refund_id, r.created_at, u.name AS created_by_name
       FROM refunds r JOIN orders o ON o.id = r.order_id LEFT JOIN users u ON u.id = r.created_by ORDER BY r.id DESC LIMIT 100`,
    );
    res.json({
      refunds: rows.map((r) => ({
        id: r.id,
        orderNumber: r.order_number,
        amountCents: r.amount_cents,
        reason: r.reason,
        restock: !!r.restock,
        stripeRefundId: r.stripe_refund_id,
        createdByName: r.created_by_name,
        createdAt: r.created_at,
      })),
    });
  }),
);

// ============================================================ CUSTOMERS
adminRouter.get(
  '/customers',
  requireManager,
  route(async (req, res) => {
    const q = validate(z.object({ search: z.string().trim().max(100).optional(), page: z.coerce.number().int().min(1).optional(), pageSize: z.coerce.number().int().min(1).max(100).optional() }), req.query);
    const page = q.page || 1;
    const pageSize = q.pageSize || 25;
    const where = [`role = 'customer'`];
    const params: unknown[] = [];
    if (q.search) {
      where.push('(name LIKE ? OR email LIKE ? OR phone LIKE ?)');
      const like = `%${q.search.replace(/[%_]/g, '\\$&')}%`;
      params.push(like, like, like);
    }
    const whereSql = where.join(' AND ');
    const total = get<{ n: number }>(`SELECT COUNT(*) AS n FROM users WHERE ${whereSql}`, ...params)!.n;
    const rows = all<UserRow & { order_count: number; paid_total: number; last_order_at: string | null }>(
      `SELECT u.*, (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS order_count,
              (SELECT COALESCE(SUM(o.total_cents - o.refunded_cents),0) FROM orders o WHERE o.user_id = u.id AND o.payment_status IN ('paid','partially_refunded','refunded')) AS paid_total,
              (SELECT MAX(o.created_at) FROM orders o WHERE o.user_id = u.id) AS last_order_at
       FROM users u WHERE ${whereSql} ORDER BY u.id DESC LIMIT ? OFFSET ?`,
      ...params,
      pageSize,
      (page - 1) * pageSize,
    );
    res.json({
      customers: rows.map((c) => ({
        id: c.id,
        name: c.name,
        email: c.email,
        phone: c.phone,
        emailVerified: !!c.email_verified,
        active: !!c.active,
        loyaltyPoints: c.loyalty_points,
        orderCount: c.order_count,
        netSpentCents: c.paid_total,
        lastOrderAt: c.last_order_at,
        createdAt: c.created_at,
      })),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    });
  }),
);

adminRouter.get(
  '/customers/:id',
  requireManager,
  route(async (req, res) => {
    const id = intParam(req.params.id);
    const user = get<UserRow>('SELECT * FROM users WHERE id = ?', id);
    if (!user) throw new AppError(404, 'Customer not found.', 'NOT_FOUND');
    const orders = all<OrderRow>(`SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 50`, id);
    const pets = all<{ name: string; species: string; breed: string | null; birth_date: string | null }>('SELECT name, species, breed, birth_date FROM pets WHERE user_id = ?', id);
    const addresses = all<{ label: string; full_name: string; line1: string; city: string; state: string; zip: string }>('SELECT label, full_name, line1, city, state, zip FROM addresses WHERE user_id = ?', id);
    res.json({
      customer: { ...publicUser(user), createdAt: user.created_at },
      orders: orders.map((o) => ({ orderNumber: o.order_number, channel: o.channel, status: o.status, paymentStatus: o.payment_status, totalCents: o.total_cents, refundedCents: o.refunded_cents, createdAt: o.created_at })),
      pets,
      addresses,
    });
  }),
);

// ============================================================ EMPLOYEES
adminRouter.get(
  '/employees',
  requireAdmin,
  route(async (_req, res) => {
    const rows = all<UserRow>(`SELECT * FROM users WHERE role IN ('employee','manager','admin') ORDER BY id ASC`);
    res.json({ employees: rows.map((u) => ({ ...publicUser(u), createdAt: u.created_at })) });
  }),
);

const staffPassword = z.string().min(8, 'Password must be at least 8 characters.').max(128).regex(/[A-Za-z]/, 'Password must include a letter.').regex(/[0-9]/, 'Password must include a number.');

adminRouter.post(
  '/employees',
  requireAdmin,
  route(async (req, res) => {
    const data = validate(
      z.object({
        name: z.string().trim().min(1).max(120),
        email: z.string().trim().email().max(254),
        password: staffPassword,
        role: z.enum(['employee', 'manager', 'admin']),
      }),
      req.body,
    );
    if (get<{ id: number }>('SELECT id FROM users WHERE email = ? COLLATE NOCASE', data.email.toLowerCase())) {
      throw new AppError(409, 'An account with this email already exists.', 'EMAIL_TAKEN');
    }
    const now = nowIso();
    const ins = run(
      `INSERT INTO users (email, password_hash, name, role, active, email_verified, notification_prefs, created_at, updated_at) VALUES (?, ?, ?, ?, 1, 1, '{}', ?, ?)`,
      data.email.toLowerCase(),
      hashPassword(data.password),
      data.name,
      data.role,
      now,
      now,
    );
    createAudit(req.user!.id, 'employee.create', 'user', ins.lastInsertRowid, { role: data.role });
    const user = get<UserRow>('SELECT * FROM users WHERE id = ?', ins.lastInsertRowid)!;
    res.status(201).json({ employee: publicUser(user) });
  }),
);

adminRouter.patch(
  '/employees/:id',
  requireAdmin,
  route(async (req, res) => {
    const id = intParam(req.params.id);
    const target = get<UserRow>('SELECT * FROM users WHERE id = ?', id);
    if (!target || target.role === 'customer') throw new AppError(404, 'Employee account not found.', 'NOT_FOUND');
    const data = validate(z.object({ role: z.enum(['employee', 'manager', 'admin']).optional(), active: z.boolean().optional(), name: z.string().trim().min(1).max(120).optional() }), req.body);
    if (id === req.user!.id && (data.active === false || (data.role && data.role !== target.role))) {
      throw new AppError(400, 'You cannot change your own role or deactivate your own account.', 'SELF_CHANGE');
    }
    const nextRole = data.role ?? target.role;
    const nextActive = data.active === undefined ? !!target.active : data.active;
    if (target.role === 'admin' && (nextRole !== 'admin' || !nextActive)) {
      const otherAdmins = get<{ n: number }>(`SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1 AND id != ?`, id)!.n;
      if (otherAdmins === 0) throw new AppError(400, 'At least one active administrator must remain.', 'LAST_ADMIN');
    }
    run(
      'UPDATE users SET role = ?, active = ?, name = COALESCE(?, name), token_version = CASE WHEN ? = 0 OR role != ? THEN token_version + 1 ELSE token_version END, updated_at = ? WHERE id = ?',
      nextRole,
      nextActive ? 1 : 0,
      data.name ?? null,
      nextActive ? 1 : 0,
      nextRole,
      nowIso(),
      id,
    );
    createAudit(req.user!.id, 'employee.update', 'user', id, { role: nextRole, active: nextActive });
    res.json({ employee: publicUser(get<UserRow>('SELECT * FROM users WHERE id = ?', id)!) });
  }),
);

// ============================================================ PROMOTIONS
const promotionInput = z.object({
  code: z.string().trim().max(30).regex(/^[A-Za-z0-9_-]*$/, 'Codes can use letters, numbers, dashes and underscores.').optional().nullable(),
  name: z.string().trim().min(2).max(120),
  type: z.enum(['percentage', 'fixed', 'free_shipping']),
  value: z.coerce.number().int().min(0).max(100000000),
  scope: z.enum(['all', 'category', 'species', 'product']).default('all'),
  scopeValue: z.string().trim().max(60).optional().nullable(),
  minSubtotalCents: z.coerce.number().int().min(0).max(100000000).default(0),
  startsAt: z.string().trim().max(30).optional().nullable().or(z.literal('')),
  endsAt: z.string().trim().max(30).optional().nullable().or(z.literal('')),
  active: z.boolean().default(true),
  usageLimit: z.coerce.number().int().min(1).max(1000000).optional().nullable(),
});

function validatePromotion(data: z.infer<typeof promotionInput>) {
  if (data.type === 'percentage' && (data.value < 1 || data.value > 10000)) throw new AppError(400, 'Percentage value must be between 0.01% and 100% (stored in basis points, e.g. 1000 = 10%).', 'INVALID_PROMOTION');
  if (data.type === 'fixed' && data.value < 1) throw new AppError(400, 'Fixed discount value must be at least 1 cent.', 'INVALID_PROMOTION');
  if (data.type === 'free_shipping' && data.value !== 0) throw new AppError(400, 'Free shipping promotions do not use a value.', 'INVALID_PROMOTION');
  if (data.scope !== 'all' && !data.scopeValue) throw new AppError(400, 'Select the category, species or product for this promotion.', 'INVALID_PROMOTION');
  if (data.scope === 'category' && !CATEGORY_LABELS[data.scopeValue || '']) throw new AppError(400, 'Unknown product category.', 'INVALID_PROMOTION');
  if (data.scope === 'species' && !SPECIES_LABELS[data.scopeValue || '']) throw new AppError(400, 'Unknown species category.', 'INVALID_PROMOTION');
  if (data.scope === 'product' && !get<{ id: number }>('SELECT id FROM products WHERE id = ?', Number(data.scopeValue))) throw new AppError(400, 'Product not found for this promotion.', 'INVALID_PROMOTION');
  if (data.startsAt && data.endsAt && data.startsAt > data.endsAt) throw new AppError(400, 'The end date must be after the start date.', 'INVALID_PROMOTION');
}

function promotionView(d: Record<string, unknown>) {
  return {
    id: d.id,
    code: d.code,
    name: d.name,
    type: d.type,
    value: d.value,
    scope: d.scope,
    scopeValue: d.scope_value,
    minSubtotalCents: d.min_subtotal_cents,
    startsAt: d.starts_at,
    endsAt: d.ends_at,
    active: !!d.active,
    usageLimit: d.usage_limit,
    usedCount: d.used_count,
    createdAt: d.created_at,
  };
}

adminRouter.get(
  '/promotions',
  route(async (_req, res) => {
    const rows = all<Record<string, unknown>>('SELECT * FROM discounts ORDER BY id DESC');
    res.json({ promotions: rows.map(promotionView) });
  }),
);

adminRouter.post(
  '/promotions',
  requireManager,
  route(async (req, res) => {
    const data = validate(promotionInput, req.body);
    validatePromotion(data);
    const code = data.code ? data.code.trim().toUpperCase() : null;
    if (code && get<{ id: number }>('SELECT id FROM discounts WHERE code = ? COLLATE NOCASE', code)) throw new AppError(409, 'This discount code already exists.', 'DUPLICATE_CODE');
    const ins = run(
      `INSERT INTO discounts (code, name, type, value, scope, scope_value, min_subtotal_cents, starts_at, ends_at, active, usage_limit, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      code,
      data.name,
      data.type,
      data.value,
      data.scope,
      data.scope === 'all' ? null : data.scopeValue || null,
      data.minSubtotalCents,
      data.startsAt || null,
      data.endsAt || null,
      data.active ? 1 : 0,
      data.usageLimit ?? null,
      nowIso(),
    );
    createAudit(req.user!.id, 'promotion.create', 'discount', ins.lastInsertRowid, { code, name: data.name });
    res.status(201).json({ promotion: promotionView(get<Record<string, unknown>>('SELECT * FROM discounts WHERE id = ?', ins.lastInsertRowid)!) });
  }),
);

adminRouter.patch(
  '/promotions/:id',
  requireManager,
  route(async (req, res) => {
    const id = intParam(req.params.id);
    const existing = get<Record<string, unknown>>('SELECT * FROM discounts WHERE id = ?', id);
    if (!existing) throw new AppError(404, 'Promotion not found.', 'NOT_FOUND');
    const data = validate(promotionInput.partial(), req.body);
    const merged = {
      code: data.code === undefined ? (existing.code as string | null) : data.code || null,
      name: (data.name ?? existing.name) as string,
      type: (data.type ?? existing.type) as 'percentage' | 'fixed' | 'free_shipping',
      value: data.value ?? (existing.value as number),
      scope: (data.scope ?? existing.scope) as 'all' | 'category' | 'species' | 'product',
      scopeValue: data.scopeValue === undefined ? (existing.scope_value as string | null) : data.scopeValue || null,
      minSubtotalCents: data.minSubtotalCents ?? (existing.min_subtotal_cents as number),
      startsAt: data.startsAt === undefined ? (existing.starts_at as string | null) : data.startsAt || null,
      endsAt: data.endsAt === undefined ? (existing.ends_at as string | null) : data.endsAt || null,
      active: data.active ?? !!existing.active,
      usageLimit: data.usageLimit === undefined ? (existing.usage_limit as number | null) : data.usageLimit ?? null,
    };
    validatePromotion(merged);
    const code = merged.code ? merged.code.trim().toUpperCase() : null;
    if (code && get<{ id: number }>('SELECT id FROM discounts WHERE code = ? COLLATE NOCASE AND id != ?', code, id)) throw new AppError(409, 'This discount code already exists.', 'DUPLICATE_CODE');
    run(
      `UPDATE discounts SET code = ?, name = ?, type = ?, value = ?, scope = ?, scope_value = ?, min_subtotal_cents = ?, starts_at = ?, ends_at = ?, active = ?, usage_limit = ? WHERE id = ?`,
      code,
      merged.name,
      merged.type,
      merged.value,
      merged.scope,
      merged.scope === 'all' ? null : merged.scopeValue,
      merged.minSubtotalCents,
      merged.startsAt,
      merged.endsAt,
      merged.active ? 1 : 0,
      merged.usageLimit,
      id,
    );
    createAudit(req.user!.id, 'promotion.update', 'discount', id);
    res.json({ promotion: promotionView(get<Record<string, unknown>>('SELECT * FROM discounts WHERE id = ?', id)!) });
  }),
);

// ============================================================ TAX RATES
const taxInput = z.object({
  state: stateEnum,
  city: z.string().trim().max(80).optional().nullable().or(z.literal('')),
  zipPrefix: z.string().trim().regex(/^(\d{1,5})?$/, 'ZIP prefix must be 1 to 5 digits.').optional().nullable().or(z.literal('')),
  rateBps: z.coerce.number().int().min(0).max(2000, 'Rate looks too high. Use basis points (e.g. 725 = 7.25%).'),
  source: z.string().trim().max(200).optional().nullable().or(z.literal('')),
  verified: z.boolean().default(false),
  active: z.boolean().default(true),
});

adminRouter.get(
  '/tax-rates',
  route(async (_req, res) => {
    res.json({ taxRates: all<Record<string, unknown>>('SELECT * FROM tax_rates ORDER BY state, city, zip_prefix') });
  }),
);

adminRouter.post(
  '/tax-rates',
  requireAdmin,
  route(async (req, res) => {
    const data = validate(taxInput, req.body);
    const now = nowIso();
    const ins = run(
      'INSERT INTO tax_rates (state, city, zip_prefix, rate_bps, source, verified, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      data.state,
      data.city || null,
      data.zipPrefix || null,
      data.rateBps,
      data.source || null,
      data.verified ? 1 : 0,
      data.active ? 1 : 0,
      now,
      now,
    );
    createAudit(req.user!.id, 'tax_rate.create', 'tax_rate', ins.lastInsertRowid, data);
    res.status(201).json({ taxRate: get('SELECT * FROM tax_rates WHERE id = ?', ins.lastInsertRowid) });
  }),
);

adminRouter.patch(
  '/tax-rates/:id',
  requireAdmin,
  route(async (req, res) => {
    const id = intParam(req.params.id);
    const existing = get<Record<string, unknown>>('SELECT * FROM tax_rates WHERE id = ?', id);
    if (!existing) throw new AppError(404, 'Tax rate not found.', 'NOT_FOUND');
    const data = validate(taxInput.partial(), req.body);
    run(
      'UPDATE tax_rates SET state = ?, city = ?, zip_prefix = ?, rate_bps = ?, source = ?, verified = ?, active = ?, updated_at = ? WHERE id = ?',
      data.state ?? existing.state,
      data.city === undefined ? existing.city : data.city || null,
      data.zipPrefix === undefined ? existing.zip_prefix : data.zipPrefix || null,
      data.rateBps ?? existing.rate_bps,
      data.source === undefined ? existing.source : data.source || null,
      data.verified === undefined ? existing.verified : data.verified ? 1 : 0,
      data.active === undefined ? existing.active : data.active ? 1 : 0,
      nowIso(),
      id,
    );
    createAudit(req.user!.id, 'tax_rate.update', 'tax_rate', id);
    res.json({ taxRate: get('SELECT * FROM tax_rates WHERE id = ?', id) });
  }),
);

adminRouter.delete(
  '/tax-rates/:id',
  requireAdmin,
  route(async (req, res) => {
    const id = intParam(req.params.id);
    const existing = get<{ id: number }>('SELECT id FROM tax_rates WHERE id = ?', id);
    if (!existing) throw new AppError(404, 'Tax rate not found.', 'NOT_FOUND');
    run('DELETE FROM tax_rates WHERE id = ?', id);
    createAudit(req.user!.id, 'tax_rate.delete', 'tax_rate', id);
    res.json({ ok: true });
  }),
);

// ============================================================ SETTINGS
const shipMethodSchema = z.object({
  enabled: z.boolean(),
  flatCents: z.coerce.number().int().min(0).max(1000000).optional(),
  freeOverCents: z.coerce.number().int().min(0).max(10000000).optional(),
  etaMinDays: z.coerce.number().int().min(0).max(60).optional(),
  etaMaxDays: z.coerce.number().int().min(0).max(60).optional(),
  zipPrefixes: z.array(z.string().regex(/^\d{1,5}$/, 'ZIP prefixes are digits only.')).max(100).optional(),
  note: z.string().trim().max(200).optional(),
});

const settingSchemas: Record<string, z.ZodTypeAny> = {
  store: z.object({
    name: z.string().trim().min(1).max(120),
    email: z.string().trim().email('Enter a valid email address.').max(254).or(z.literal('')),
    phone: z.string().trim().max(30),
    supportHours: z.string().trim().max(200),
  }),
  announcement: z.object({ enabled: z.boolean(), text: z.string().trim().max(200) }),
  shipping: z.object({
    methods: z.object({
      home_delivery: shipMethodSchema,
      local_delivery: shipMethodSchema,
    }),
  }),
  loyalty: z.object({
    enabled: z.boolean(),
    earnPointsPerDollar: z.coerce.number().min(0).max(100),
    redeemPointsPerDollar: z.coerce.number().min(1).max(100000),
    minRedeemPoints: z.coerce.number().int().min(1).max(1000000),
    expiryDays: z.coerce.number().int().min(1).max(3650),
  }),
  seo: z.object({
    title: z.string().trim().min(5).max(160),
    description: z.string().trim().min(20).max(300),
    ogImage: imageUrl,
    social: z.object({ instagram: z.string().trim().max(300), facebook: z.string().trim().max(300), x: z.string().trim().max(300), yelp: z.string().trim().max(300) }),
  }),
  reservations: z.object({ holdMinutes: z.coerce.number().int().min(5).max(120) }),
  catalog: z.object({ demoData: z.boolean(), demoNotice: z.string().trim().max(300) }),
};

adminRouter.get(
  '/settings',
  route(async (_req, res) => {
    const keys = Object.keys(settingSchemas);
    const settings: Record<string, unknown> = {};
    for (const key of keys) settings[key] = getSetting(key as 'store');
    res.json({ settings, integrationStatus: { stripeConfigured: !!process.env.STRIPE_SECRET_KEY, stripeWebhookConfigured: !!(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET), emailConfigured: !!process.env.SMTP_HOST, emailFrom: process.env.EMAIL_FROM || '' } });
  }),
);

adminRouter.put(
  '/settings/:key',
  requireAdmin,
  route(async (req, res) => {
    const key = String(req.params.key);
    const schema = settingSchemas[key];
    if (!schema) throw new AppError(404, 'Unknown setting.', 'NOT_FOUND');
    const value = validate(schema, (req.body as { value?: unknown })?.value ?? req.body);
    setSetting(key, value, req.user!.id);
    createAudit(req.user!.id, 'settings.update', 'setting', key);
    res.json({ ok: true, key, value });
  }),
);

// ============================================================ SUPPORT TICKETS & RETURNS
adminRouter.get(
  '/tickets',
  route(async (req, res) => {
    const q = validate(z.object({ status: z.enum(['all', 'open', 'pending', 'resolved', 'closed']).optional(), search: z.string().trim().max(100).optional() }), req.query);
    const where: string[] = ['1=1'];
    const params: unknown[] = [];
    if (q.status && q.status !== 'all') {
      where.push('status = ?');
      params.push(q.status);
    }
    if (q.search) {
      where.push('(ticket_number LIKE ? OR subject LIKE ? OR email LIKE ? OR name LIKE ?)');
      const like = `%${q.search.replace(/[%_]/g, '\\$&')}%`;
      params.push(like, like, like, like);
    }
    const rows = all<Record<string, unknown>>(`SELECT * FROM support_tickets WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT 100`, ...params);
    res.json({
      tickets: rows.map((t) => ({
        id: t.id,
        ticketNumber: t.ticket_number,
        name: t.name,
        email: t.email,
        type: t.type,
        orderNumber: t.order_number,
        subject: t.subject,
        status: t.status,
        createdAt: t.created_at,
        updatedAt: t.updated_at,
      })),
    });
  }),
);

adminRouter.get(
  '/tickets/:ticketNumber',
  route(async (req, res) => {
    const ticket = get<Record<string, unknown>>('SELECT * FROM support_tickets WHERE ticket_number = ?', String(req.params.ticketNumber));
    if (!ticket) throw new AppError(404, 'Ticket not found.', 'NOT_FOUND');
    const messages = all<Record<string, unknown>>(
      `SELECT m.sender, m.message, m.created_at, u.name AS user_name FROM support_messages m LEFT JOIN users u ON u.id = m.user_id WHERE m.ticket_id = ? ORDER BY m.id ASC`,
      ticket.id,
    );
    res.json({
      ticket: {
        ticketNumber: ticket.ticket_number,
        name: ticket.name,
        email: ticket.email,
        type: ticket.type,
        orderNumber: ticket.order_number,
        subject: ticket.subject,
        message: ticket.message,
        status: ticket.status,
        createdAt: ticket.created_at,
        updatedAt: ticket.updated_at,
      },
      messages: messages.map((m) => ({ sender: m.sender, message: m.message, createdAt: m.created_at, userName: m.user_name })),
    });
  }),
);

adminRouter.patch(
  '/tickets/:ticketNumber',
  route(async (req, res) => {
    const data = validate(z.object({ status: z.enum(['open', 'pending', 'resolved', 'closed']) }), req.body);
    const ticket = get<{ id: number }>('SELECT id FROM support_tickets WHERE ticket_number = ?', String(req.params.ticketNumber));
    if (!ticket) throw new AppError(404, 'Ticket not found.', 'NOT_FOUND');
    run('UPDATE support_tickets SET status = ?, updated_at = ? WHERE id = ?', data.status, nowIso(), ticket.id);
    createAudit(req.user!.id, 'ticket.status', 'support_ticket', ticket.id, { status: data.status });
    res.json({ ok: true });
  }),
);

adminRouter.post(
  '/tickets/:ticketNumber/reply',
  route(async (req, res) => {
    const data = validate(z.object({ message: z.string().trim().min(1, 'Write a reply.').max(4000), status: z.enum(['open', 'pending', 'resolved', 'closed']).optional() }), req.body);
    const ticket = get<{ id: number; email: string; ticket_number: string; subject: string }>('SELECT * FROM support_tickets WHERE ticket_number = ?', String(req.params.ticketNumber));
    if (!ticket) throw new AppError(404, 'Ticket not found.', 'NOT_FOUND');
    const now = nowIso();
    run('INSERT INTO support_messages (ticket_id, sender, user_id, message, created_at) VALUES (?, ?, ?, ?, ?)', ticket.id, 'staff', req.user!.id, data.message, now);
    run('UPDATE support_tickets SET status = ?, updated_at = ? WHERE id = ?', data.status || 'pending', now, ticket.id);
    const content = buildEmail(`Reply to your Paw Haven ticket ${ticket.ticket_number}`, [
      'Hello,',
      `The Paw Haven team replied to your request "${ticket.subject}":`,
      data.message,
      'You can reply from the support section of your account, or answer this email.',
    ]);
    const emailResult = await sendEmail({ to: ticket.email, subject: `Paw Haven support reply - ${ticket.ticket_number}`, body: content.body, html: content.html, template: 'support_reply' });
    createAudit(req.user!.id, 'ticket.reply', 'support_ticket', ticket.id, { emailStatus: emailResult.status });
    res.status(201).json({ ok: true, emailStatus: emailResult.status, emailNote: emailResult.status === 'sent' ? 'Reply sent and customer notified by email.' : 'Reply saved. Email delivery is not configured (SMTP missing), so the customer was not notified by email.' });
  }),
);

adminRouter.get(
  '/returns',
  route(async (_req, res) => {
    const rows = all<Record<string, unknown>>(
      `SELECT r.*, o.order_number, o.total_cents, o.status AS order_status, u.name AS customer_name, u.email AS customer_email
       FROM return_requests r JOIN orders o ON o.id = r.order_id JOIN users u ON u.id = r.user_id ORDER BY r.id DESC LIMIT 100`,
    );
    res.json({
      returns: rows.map((r) => ({
        id: r.id,
        orderNumber: r.order_number,
        orderStatus: r.order_status,
        orderTotalCents: r.total_cents,
        customerName: r.customer_name,
        customerEmail: r.customer_email,
        reason: r.reason,
        status: r.status,
        staffNote: r.staff_note,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      })),
    });
  }),
);

adminRouter.patch(
  '/returns/:id',
  requireManager,
  route(async (req, res) => {
    const id = intParam(req.params.id);
    const existing = get<Record<string, unknown>>('SELECT r.*, o.order_number FROM return_requests r JOIN orders o ON o.id = r.order_id WHERE r.id = ?', id);
    if (!existing) throw new AppError(404, 'Return request not found.', 'NOT_FOUND');
    const data = validate(z.object({ status: z.enum(['requested', 'approved', 'denied', 'received', 'refunded']), staffNote: z.string().trim().max(1000).optional().nullable() }), req.body);
    run('UPDATE return_requests SET status = ?, staff_note = COALESCE(?, staff_note), updated_at = ? WHERE id = ?', data.status, data.staffNote || null, nowIso(), id);
    createAudit(req.user!.id, 'return.update', 'return_request', id, { status: data.status });
    const content = buildEmail(`Return request update for order ${String(existing.order_number)}`, [
      'Hello,',
      `Your return request for order ${String(existing.order_number)} is now: ${data.status}.`,
      ...(data.staffNote ? [`Note from the store: ${data.staffNote}`] : []),
    ]);
    void sendEmail({ to: String(existing.customer_email || ''), subject: `Paw Haven return request update - ${String(existing.order_number)}`, body: content.body, html: content.html, template: 'return_update' });
    res.json({ ok: true });
  }),
);

// ============================================================ AUDIT LOGS
adminRouter.get(
  '/audit-logs',
  requireAdmin,
  route(async (_req, res) => {
    const rows = all<Record<string, unknown>>(
      `SELECT a.id, a.action, a.entity, a.entity_id, a.meta, a.created_at, u.name AS user_name, u.email AS user_email
       FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 100`,
    );
    res.json({
      logs: rows.map((r) => ({ id: r.id, action: r.action, entity: r.entity, entityId: r.entity_id, meta: r.meta ? JSON.parse(String(r.meta)) : null, createdAt: r.created_at, userName: r.user_name, userEmail: r.user_email })),
    });
  }),
);

export { formatCents, getAvailable };
