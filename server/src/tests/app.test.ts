import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';

// Configure an isolated test database BEFORE importing the app modules.
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pawhaven-test-'));
process.env.DATA_DIR = tmpDir;
process.env.DATABASE_PATH = path.join(tmpDir, 'test.db');
process.env.JWT_SECRET = 'test-secret-value-0123456789abcdefghijklmnopqrstuvwxyz';
process.env.APP_URL = 'http://localhost:3000';
process.env.NODE_ENV = 'test';
delete process.env.STRIPE_SECRET_KEY;
delete process.env.STRIPE_WEBHOOK_SECRET;
delete process.env.SMTP_HOST;

const { createApp } = await import('../app.js');
const { all, get, run } = await import('../db.js');
const { hashPassword } = await import('../auth.js');
const ordersService = await import('../services/orders.js');
const { releaseExpiredReservations } = ordersService;

let server: Server;
let base = '';

async function api(method: string, url: string, opts: { token?: string; body?: unknown; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { ...(opts.headers || {}) };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  const res = await fetch(base + url, { method, headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  let json: any = null;
  const text = await res.text();
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json };
}

function makeUser(email: string, role: string, password = 'Password123'): number {
  const now = new Date().toISOString();
  return run(
    `INSERT INTO users (email, password_hash, name, role, active, email_verified, notification_prefs, loyalty_points, created_at, updated_at) VALUES (?, ?, ?, ?, 1, 1, '{}', 0, ?, ?)`,
    email,
    hashPassword(password),
    `${role} user`,
    role,
    now,
    now,
  ).lastInsertRowid;
}

async function login(email: string, password = 'Password123'): Promise<string> {
  const res = await api('POST', '/api/auth/login', { body: { email, password } });
  assert.equal(res.status, 200, `login failed: ${JSON.stringify(res.json)}`);
  return res.json.token;
}

function makeProduct(sku: string, priceCents: number, stock: number, over: Record<string, unknown> = {}): number {
  const now = new Date().toISOString();
  const id = run(
    `INSERT INTO products (slug, name, sku, species, category, subcategory, description, images, cost_cents, price_cents, low_stock_threshold, status, is_featured, is_subscription_eligible, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, '["/images/dog.jpg"]', ?, ?, 2, ?, 0, ?, ?, ?)`,
    sku.toLowerCase(),
    `Test ${sku}`,
    sku,
    (over.species as string) || 'dogs',
    (over.category as string) || 'pet-food',
    (over.subcategory as string) || 'dry-food',
    'Test product description for automated tests.',
    Math.round(priceCents / 2),
    priceCents,
    (over.status as string) || 'active',
    over.subscription ? 1 : 0,
    now,
    now,
  ).lastInsertRowid;
  run('INSERT INTO inventory (product_id, branch_id, quantity, reserved) VALUES (?, 1, ?, 0)', id, stock);
  return id;
}

let adminToken = '';
let managerToken = '';
let employeeToken = '';
let customerToken = '';
let customer2Token = '';
const ids: Record<string, number> = {};

before(async () => {
  const now = new Date().toISOString();
  run('INSERT INTO branches (id, name, code, is_active, created_at) VALUES (1, ?, ?, 1, ?)', 'Test Store', 'MAIN', now);
  ids.admin = makeUser('admin@test.example', 'admin');
  ids.manager = makeUser('manager@test.example', 'manager');
  ids.employee = makeUser('employee@test.example', 'employee');
  ids.customer = makeUser('customer@test.example', 'customer');
  ids.customer2 = makeUser('customer2@test.example', 'customer');
  ids.productA = makeProduct('T-DOG-FOOD', 2500, 5, { subscription: true });
  ids.productB = makeProduct('T-CAT-TOY', 1000, 2, { species: 'cats', category: 'toys-accessories' });
  ids.productC = makeProduct('T-DOG-BED', 5000, 3, { category: 'toys-accessories' });
  server = createApp().listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  adminToken = await login('admin@test.example');
  managerToken = await login('manager@test.example');
  employeeToken = await login('employee@test.example');
  customerToken = await login('customer@test.example');
  customer2Token = await login('customer2@test.example');
});

after(() => {
  server.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('registration validates input and creates a customer account', async () => {
  const weak = await api('POST', '/api/auth/register', { body: { name: 'New Person', email: 'new@test.example', password: 'short' } });
  assert.equal(weak.status, 400);
  assert.equal(weak.json.error.code, 'VALIDATION_ERROR');

  const ok = await api('POST', '/api/auth/register', { body: { name: 'New Person', email: 'new@test.example', password: 'Password123' } });
  assert.equal(ok.status, 201);
  assert.equal(ok.json.user.role, 'customer');
  assert.ok(ok.json.token);

  const dup = await api('POST', '/api/auth/register', { body: { name: 'New Person', email: 'new@test.example', password: 'Password123' } });
  assert.equal(dup.status, 409);

  const badLogin = await api('POST', '/api/auth/login', { body: { email: 'new@test.example', password: 'WrongPassword1' } });
  assert.equal(badLogin.status, 401);
});

test('role permissions are enforced on the backend', async () => {
  const anon = await api('GET', '/api/admin/products');
  assert.equal(anon.status, 401);
  const asCustomer = await api('GET', '/api/admin/products', { token: customerToken });
  assert.equal(asCustomer.status, 403);
  const employeeCreate = await api('POST', '/api/admin/products', { token: employeeToken, body: { name: 'Nope', sku: 'NOPE-1', species: 'dogs', category: 'pet-food', subcategory: 'dry-food', description: 'This should not be created.', costCents: 100, priceCents: 200 } });
  assert.equal(employeeCreate.status, 403);
  const employeeSettings = await api('PUT', '/api/admin/settings/announcement', { token: employeeToken, body: { enabled: true, text: 'Hack' } });
  assert.equal(employeeSettings.status, 403);
  const adminList = await api('GET', '/api/admin/products', { token: adminToken });
  assert.equal(adminList.status, 200);
});

test('catalog supports search, filters, sorting and pagination', async () => {
  const home = await api('GET', '/api/home');
  assert.equal(home.status, 200);
  assert.ok(home.json.featuredProducts.length >= 1);
  assert.deepEqual(home.json.bestSellers, [], 'best sellers must be empty without real paid sales');

  const search = await api('GET', '/api/products?q=cat&species=cats');
  assert.equal(search.status, 200);
  assert.equal(search.json.items.length, 1);
  assert.equal(search.json.items[0].sku, 'T-CAT-TOY');

  const sorted = await api('GET', '/api/products?sort=price_desc');
  assert.equal(sorted.json.items[0].sku, 'T-DOG-BED');

  const paged = await api('GET', '/api/products?pageSize=1&page=2');
  assert.equal(paged.json.items.length, 1);
  assert.equal(paged.json.total, 3);

  const detail = await api('GET', '/api/products/t-cat-toy');
  assert.equal(detail.status, 200);
  assert.equal(detail.json.product.stockAvailable, 2);
  assert.equal(detail.json.related.length >= 1, true);
});

test('cart handles guest carts, stock limits and discount codes', async () => {
  const cartId = 'guest-cart-12345678';
  const add = await api('POST', '/api/cart/items', { headers: { 'x-cart-id': cartId }, body: { productId: ids.productA, quantity: 2 } });
  assert.equal(add.status, 201);
  assert.equal(add.json.cart.lines.length, 1);
  assert.equal(add.json.cart.pricing.subtotalCents, 5000);

  const tooMany = await api('POST', '/api/cart/items', { headers: { 'x-cart-id': cartId }, body: { productId: ids.productB, quantity: 3 } });
  assert.equal(tooMany.status, 409);
  assert.equal(tooMany.json.error.code, 'INSUFFICIENT_STOCK');

  const badCode = await api('POST', '/api/cart/discount', { headers: { 'x-cart-id': cartId }, body: { code: 'NOTREAL' } });
  assert.equal(badCode.status, 400);

  run(`INSERT INTO discounts (code, name, type, value, scope, min_subtotal_cents, active, created_at) VALUES ('SAVE10', '10 percent', 'percentage', 1000, 'all', 0, 1, ?)`, new Date().toISOString());
  const goodCode = await api('POST', '/api/cart/discount', { headers: { 'x-cart-id': cartId }, body: { code: 'save10' } });
  assert.equal(goodCode.status, 200);
  assert.equal(goodCode.json.cart.pricing.discountCents, 500);
  assert.equal(goodCode.json.cart.pricing.totalCents, 4500);
});

test('online checkout reserves stock, prevents overselling, and payment verification is required', async () => {
  const cartId = 'guest-cart-checkout1';
  await api('POST', '/api/cart/items', { headers: { 'x-cart-id': cartId }, body: { productId: ids.productB, quantity: 2 } });

  const orderRes = await api('POST', '/api/orders', {
    headers: { 'x-cart-id': cartId },
    body: {
      contact: { name: 'Guest Buyer', email: 'guest@test.example', phone: '555-010-2000' },
      fulfillmentMethod: 'home_delivery',
      address: { line1: '100 Main St', city: 'Los Angeles', state: 'CA', zip: '90001' },
    },
  });
  assert.equal(orderRes.status, 201, JSON.stringify(orderRes.json));
  const order = orderRes.json.order;
  assert.equal(order.status, 'pending_payment');
  assert.equal(order.paymentStatus, 'unpaid');
  assert.equal(orderRes.json.paymentUrl, null);
  assert.match(order.orderNumber, /^PH-\d+$/);

  // Stock is reserved (not yet sold)
  const inv = get<{ quantity: number; reserved: number }>('SELECT quantity, reserved FROM inventory WHERE product_id = ?', ids.productB)!;
  assert.equal(inv.quantity, 2);
  assert.equal(inv.reserved, 2);

  // Second customer cannot buy the reserved stock
  const cart2 = 'guest-cart-checkout2';
  const blocked = await api('POST', '/api/cart/items', { headers: { 'x-cart-id': cart2 }, body: { productId: ids.productB, quantity: 1 } });
  assert.equal(blocked.status, 409);
  assert.equal(blocked.json.error.code, 'INSUFFICIENT_STOCK');

  // Guest must provide the order email to view the order
  const noEmail = await api('GET', `/api/orders/${order.orderNumber}`);
  assert.equal(noEmail.status, 401);
  const wrongEmail = await api('GET', `/api/orders/${order.orderNumber}?email=wrong@test.example`);
  assert.equal(wrongEmail.status, 403);
  const withEmail = await api('GET', `/api/orders/${order.orderNumber}?email=guest@test.example`);
  assert.equal(withEmail.status, 200);
  assert.equal(withEmail.json.order.status, 'pending_payment');

  // Frontend "success" cannot mark the order paid without Stripe configuration
  const verify = await api('POST', `/api/orders/${order.orderNumber}/verify-payment?email=guest@test.example`);
  assert.equal(verify.status, 200);
  assert.equal(verify.json.paid, false);
  const stillUnpaid = get<{ payment_status: string }>('SELECT payment_status FROM orders WHERE id = ?', order.id)!;
  assert.equal(stillUnpaid.payment_status, 'unpaid');

  // Dashboard must not count the unpaid order as revenue
  const dash = await api('GET', '/api/admin/dashboard', { token: adminToken });
  assert.equal(dash.status, 200);
  assert.equal(dash.json.verified.grossSalesCents, 0);
  assert.equal(dash.json.unverified.unpaidOrdersCount, 1);
});

test('verified payment commits reserved stock, awards loyalty points once, and is idempotent', async () => {
  const cartId = 'guest-cart-paid1';
  await api('POST', '/api/cart/items', { token: customerToken, headers: { 'x-cart-id': cartId }, body: { productId: ids.productA, quantity: 1 } });
  // merge guest cart into the signed-in customer's cart
  const merged = await api('POST', '/api/cart/merge', { token: customerToken, body: { cartId } });
  assert.equal(merged.status, 200);
  assert.equal(merged.json.cart.lines[0].productId, ids.productA);

  const orderRes = await api('POST', '/api/orders', {
    token: customerToken,
    body: {
      contact: { name: 'Customer One', email: 'customer@test.example', phone: '555-010-3000' },
      fulfillmentMethod: 'home_delivery',
      address: { line1: '100 Main St', city: 'Los Angeles', state: 'CA', zip: '90001' },
    },
  });
  assert.equal(orderRes.status, 201, JSON.stringify(orderRes.json));
  const orderId = orderRes.json.order.id;
  const total = orderRes.json.order.totalCents;
  assert.equal(total, 3495, '2500 merchandise + 995 home delivery');

  const result = ordersService.markOrderPaid(orderId, { provider: 'stripe', providerRef: 'pi_test_1', amountCents: total, paymentIntentId: 'pi_test_1', paymentMethod: 'card' });
  assert.equal(result.outcome, 'paid');
  assert.equal(result.order.status, 'paid');
  assert.equal(result.order.payment_status, 'paid');
  assert.equal(result.order.loyalty_points_earned, 25);

  const inv = get<{ quantity: number; reserved: number }>('SELECT quantity, reserved FROM inventory WHERE product_id = ?', ids.productA)!;
  assert.equal(inv.quantity, 4);
  assert.equal(inv.reserved, 0);
  const points = get<{ loyalty_points: number }>('SELECT loyalty_points FROM users WHERE id = ?', ids.customer)!.loyalty_points;
  assert.equal(points, 25);

  // Duplicate webhook delivery must not double-award or double-decrement
  const again = ordersService.markOrderPaid(orderId, { provider: 'stripe', providerRef: 'pi_test_1', amountCents: total, paymentIntentId: 'pi_test_1' });
  assert.equal(again.outcome, 'already_paid');
  assert.equal(get<{ quantity: number }>('SELECT quantity FROM inventory WHERE product_id = ?', ids.productA)!.quantity, 4);
  assert.equal(get<{ loyalty_points: number }>('SELECT loyalty_points FROM users WHERE id = ?', ids.customer)!.loyalty_points, 25);

  // Amount mismatch never marks an order paid
  const cartId2 = 'guest-cart-mismatch';
  await api('POST', '/api/cart/items', { headers: { 'x-cart-id': cartId2 }, body: { productId: ids.productC, quantity: 1 } });
  const order2 = await api('POST', '/api/orders', { headers: { 'x-cart-id': cartId2 }, body: { contact: { name: 'Guest Two', email: 'g2@test.example', phone: '555-010-4000' }, fulfillmentMethod: 'home_delivery', address: { line1: '100 Main St', city: 'Los Angeles', state: 'CA', zip: '90001' } } });
  const mismatch = ordersService.markOrderPaid(order2.json.order.id, { provider: 'stripe', providerRef: 'pi_wrong', amountCents: 100 });
  assert.equal(mismatch.outcome, 'amount_mismatch');
  assert.equal(get<{ payment_status: string }>('SELECT payment_status FROM orders WHERE id = ?', order2.json.order.id)!.payment_status, 'unpaid');

  // Customers can only see their own orders
  const otherView = await api('GET', `/api/orders/${orderRes.json.order.orderNumber}`, { token: customer2Token });
  assert.equal(otherView.status, 403);
  const ownView = await api('GET', `/api/account/orders/${orderRes.json.order.orderNumber}`, { token: customerToken });
  assert.equal(ownView.status, 200);
});

test('cancelled orders release stock and late payments are flagged for refund', async () => {
  const before = get<{ quantity: number; reserved: number }>('SELECT quantity, reserved FROM inventory WHERE product_id = ?', ids.productC)!;
  const cartId = 'guest-cart-cancel';
  await api('POST', '/api/cart/items', { headers: { 'x-cart-id': cartId }, body: { productId: ids.productC, quantity: 1 } });
  const orderRes = await api('POST', '/api/orders', { headers: { 'x-cart-id': cartId }, body: { contact: { name: 'Guest Three', email: 'g3@test.example', phone: '555-010-5000' }, fulfillmentMethod: 'home_delivery', address: { line1: '100 Main St', city: 'Los Angeles', state: 'CA', zip: '90001' } } });
  const order = orderRes.json.order;
  const reserved = get<{ quantity: number; reserved: number }>('SELECT quantity, reserved FROM inventory WHERE product_id = ?', ids.productC)!;
  assert.equal(reserved.reserved, before.reserved + 1);

  // Customer cannot cancel an order that belongs to another account
  const forbidden = await api('POST', `/api/orders/${order.orderNumber}/cancel`, { token: customerToken });
  assert.equal(forbidden.status, 403);

  // Expire the reservation and run the maintenance sweep
  run('UPDATE orders SET reservation_expires_at = ? WHERE id = ?', new Date(Date.now() - 60000).toISOString(), order.id);
  const released = releaseExpiredReservations();
  assert.ok(released >= 1);
  const afterCancel = get<{ quantity: number; reserved: number }>('SELECT quantity, reserved FROM inventory WHERE product_id = ?', ids.productC)!;
  assert.equal(afterCancel.reserved, before.reserved);
  assert.equal(get<{ status: string; payment_status: string }>('SELECT status, payment_status FROM orders WHERE id = ?', order.id)!.status, 'cancelled');

  // A verified payment arriving after cancellation is recorded as requiring a refund, never as a fulfilled sale
  const late = ordersService.markOrderPaid(order.id, { provider: 'stripe', providerRef: 'pi_late', amountCents: order.totalCents, paymentIntentId: 'pi_late', paymentMethod: 'card' });
  assert.equal(late.outcome, 'requires_refund');
  assert.equal(get<{ quantity: number }>('SELECT quantity FROM inventory WHERE product_id = ?', ids.productC)!.quantity, before.quantity);
});

test('the shop is online-only: no POS or pickup endpoints', async () => {
  const pos = await api('POST', '/api/pos/sales', { token: employeeToken, body: { items: [{ productId: ids.productA, quantity: 1 }], paymentMethod: 'cash' } });
  assert.equal(pos.status, 404, 'the POS API must not exist');

  const cartId = 'guest-cart-pickup-reject';
  await api('POST', '/api/cart/items', { headers: { 'x-cart-id': cartId }, body: { productId: ids.productB, quantity: 1 } });
  const pickup = await api('POST', '/api/orders', {
    headers: { 'x-cart-id': cartId },
    body: { contact: { name: 'Pickup Buyer', email: 'pickup@test.example', phone: '555-010-6000' }, fulfillmentMethod: 'in_store_pickup' },
  });
  assert.equal(pickup.status, 400, 'pickup must be rejected');

  const noAddress = await api('POST', '/api/orders', {
    headers: { 'x-cart-id': cartId },
    body: { contact: { name: 'No Address', email: 'noaddr@test.example', phone: '555-010-6001' }, fulfillmentMethod: 'home_delivery' },
  });
  assert.equal(noAddress.status, 400, 'a shipping address is required');
  assert.equal(noAddress.json.error.code, 'ADDRESS_REQUIRED');
});

test('purchase orders only add stock after confirmed receiving', async () => {
  const supplier = await api('POST', '/api/admin/suppliers', { token: managerToken, body: { name: 'Test Supplier', email: 'supplier@test.example' } });
  assert.equal(supplier.status, 201);
  const before = get<{ quantity: number }>('SELECT quantity FROM inventory WHERE product_id = ?', ids.productC)!.quantity;
  const po = await api('POST', '/api/admin/purchase-orders', {
    token: managerToken,
    body: { supplierId: supplier.json.supplier.id, items: [{ productId: ids.productC, quantity: 10, unitCostCents: 2400 }] },
  });
  assert.equal(po.status, 201, JSON.stringify(po.json));
  assert.equal(get<{ quantity: number }>('SELECT quantity FROM inventory WHERE product_id = ?', ids.productC)!.quantity, before, 'stock must not change when a PO is created');

  const itemId = po.json.purchaseOrder.items[0].id;
  const overReceive = await api('POST', `/api/admin/purchase-orders/${po.json.purchaseOrder.id}/receive`, { token: managerToken, body: { items: [{ itemId, quantityReceived: 11 }] } });
  assert.equal(overReceive.status, 400);

  const receive = await api('POST', `/api/admin/purchase-orders/${po.json.purchaseOrder.id}/receive`, { token: managerToken, body: { items: [{ itemId, quantityReceived: 4 }] } });
  assert.equal(receive.status, 200);
  assert.equal(receive.json.purchaseOrder.status, 'partially_received');
  assert.equal(get<{ quantity: number }>('SELECT quantity FROM inventory WHERE product_id = ?', ids.productC)!.quantity, before + 4);

  const finish = await api('POST', `/api/admin/purchase-orders/${po.json.purchaseOrder.id}/receive`, { token: managerToken, body: { items: [{ itemId, quantityReceived: 6 }] } });
  assert.equal(finish.json.purchaseOrder.status, 'received');
  assert.equal(get<{ quantity: number }>('SELECT quantity FROM inventory WHERE product_id = ?', ids.productC)!.quantity, before + 10);

  const movement = get<{ type: string; quantity_delta: number; prev_qty: number; new_qty: number }>(
    `SELECT type, quantity_delta, prev_qty, new_qty FROM inventory_movements WHERE product_id = ? AND type = 'receive' ORDER BY id DESC LIMIT 1`,
    ids.productC,
  )!;
  assert.equal(movement.quantity_delta, 6);
  assert.equal(movement.new_qty - movement.prev_qty, 6);
});

test('inventory adjustments require a reason and record history', async () => {
  const before = get<{ quantity: number }>('SELECT quantity FROM inventory WHERE product_id = ?', ids.productB)!.quantity;
  const noReason = await api('POST', '/api/admin/inventory/adjust', { token: managerToken, body: { productId: ids.productB, delta: 5, reason: '' } });
  assert.equal(noReason.status, 400);
  const negative = await api('POST', '/api/admin/inventory/adjust', { token: managerToken, body: { productId: ids.productB, newQuantity: 0, reason: 'Shrink test' } });
  // productB stock was fully reserved by the open guest order, so stock cannot drop below the reserved amount
  assert.equal(negative.status, 409);
  const ok = await api('POST', '/api/admin/inventory/adjust', { token: managerToken, body: { productId: ids.productB, delta: 3, reason: 'Cycle count correction' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.newQty, before + 3);
  const last = get<{ type: string; reason: string; prev_qty: number; new_qty: number }>('SELECT type, reason, prev_qty, new_qty FROM inventory_movements WHERE product_id = ? ORDER BY id DESC LIMIT 1', ids.productB)!;
  assert.equal(last.type, 'adjustment');
  assert.equal(last.reason, 'Cycle count correction');
});

test('product, promotion and settings management enforce validation', async () => {
  const created = await api('POST', '/api/admin/products', {
    token: managerToken,
    body: {
      name: 'Test Bird Mix',
      sku: 'T-BRD-001',
      species: 'birds',
      category: 'pet-food',
      subcategory: 'bird-food',
      description: 'A test bird seed mix for validation checks.',
      costCents: 300,
      priceCents: 900,
      discountPriceCents: 1200,
      images: ['/images/bird.jpg'],
    },
  });
  assert.equal(created.status, 400, 'discount above price must be rejected');

  const ok = await api('POST', '/api/admin/products', {
    token: managerToken,
    body: {
      name: 'Test Bird Mix',
      sku: 'T-BRD-001',
      species: 'birds',
      category: 'pet-food',
      subcategory: 'bird-food',
      description: 'A test bird seed mix for validation checks.',
      costCents: 300,
      priceCents: 900,
      discountPriceCents: 800,
      images: ['/images/bird.jpg'],
      initialStock: 7,
    },
  });
  assert.equal(ok.status, 201, JSON.stringify(ok.json));
  assert.equal(ok.json.product.quantity, 7);
  assert.equal(ok.json.product.slug, 'test-bird-mix');

  const duplicateSku = await api('POST', '/api/admin/products', {
    token: managerToken,
    body: { name: 'Other', sku: 'T-BRD-001', species: 'birds', category: 'pet-food', subcategory: 'bird-food', description: 'Duplicate SKU test product.', costCents: 300, priceCents: 900 },
  });
  assert.equal(duplicateSku.status, 409);

  const promo = await api('POST', '/api/admin/promotions', {
    token: managerToken,
    body: { code: 'AUTUMN15', name: 'Autumn 15%', type: 'percentage', value: 1500, scope: 'category', scopeValue: 'pet-food', active: true },
  });
  assert.equal(promo.status, 201, JSON.stringify(promo.json));
  const dupPromo = await api('POST', '/api/admin/promotions', { token: managerToken, body: { code: 'autumn15', name: 'Dup', type: 'fixed', value: 100 } });
  assert.equal(dupPromo.status, 409);

  const badTax = await api('POST', '/api/admin/tax-rates', { token: managerToken, body: { state: 'CA', rateBps: 725 } });
  assert.equal(badTax.status, 403, 'only admins manage tax rates');
  const goodTax = await api('POST', '/api/admin/tax-rates', { token: adminToken, body: { state: 'CA', zipPrefix: '900', rateBps: 950, source: 'Test configured rate', verified: true } });
  assert.equal(goodTax.status, 201);

  // Checkout tax now uses the admin-configured, jurisdiction-specific rate
  const cartId = 'guest-cart-tax';
  await api('POST', '/api/cart/items', { headers: { 'x-cart-id': cartId }, body: { productId: ids.productC, quantity: 1 } });
  const quote = await api('POST', '/api/orders/checkout/quote', {
    headers: { 'x-cart-id': cartId },
    body: { fulfillmentMethod: 'home_delivery', address: { line1: '100 Main St', city: 'Los Angeles', state: 'CA', zip: '90001' } },
  });
  assert.equal(quote.status, 200, JSON.stringify(quote.json));
  assert.equal(quote.json.cart.pricing.taxRateBps, 950);
  // 5000 subtotal - 500 auto promo (AUTUMN15 applies to pet-food only, productC is toys-accessories) => no auto discount
  assert.equal(quote.json.cart.pricing.discountCents, 0);
  assert.equal(quote.json.cart.pricing.taxCents, 475);
  assert.equal(quote.json.cart.pricing.shippingCents, 995);

  const badZip = await api('POST', '/api/orders', {
    headers: { 'x-cart-id': cartId },
    body: { contact: { name: 'Zip Tester', email: 'zip@test.example', phone: '555-000-1111' }, fulfillmentMethod: 'home_delivery', address: { line1: '100 Main St', city: 'Los Angeles', state: 'CA', zip: '900' } },
  });
  assert.equal(badZip.status, 400);

  const employeeSettings = await api('PUT', '/api/admin/settings/announcement', { token: adminToken, body: { enabled: true, text: 'Holiday hours posted soon' } });
  assert.equal(employeeSettings.status, 200);
  const home = await api('GET', '/api/home');
  assert.equal(home.json.settings.announcement.displayText, 'Holiday hours posted soon');
});

test('support tickets and staff replies are stored and protected', async () => {
  const ticket = await api('POST', '/api/support/tickets', { body: { name: 'Guest Person', email: 'guest@test.example', type: 'order', orderNumber: 'PH-999999', subject: 'Question', message: 'Where is my order, please help me.' } });
  assert.equal(ticket.status, 400, 'unknown order numbers are rejected');
  const ok = await api('POST', '/api/support/tickets', { body: { name: 'Guest Person', email: 'guest@test.example', type: 'contact', subject: 'Store hours', message: 'Do you open on Sunday? Thank you.' } });
  assert.equal(ok.status, 201, JSON.stringify(ok.json));
  const ticketNumber = ok.json.ticketNumber;

  const noEmail = await api('GET', `/api/support/tickets/${ticketNumber}`);
  assert.equal(noEmail.status, 403);
  const withEmail = await api('GET', `/api/support/tickets/${ticketNumber}?email=guest@test.example`);
  assert.equal(withEmail.status, 200);
  assert.equal(withEmail.json.messages.length, 1);

  const staffReply = await api('POST', `/api/admin/tickets/${ticketNumber}/reply`, { token: employeeToken, body: { message: 'We are open Sunday from 10 to 4.', status: 'resolved' } });
  assert.equal(staffReply.status, 201, JSON.stringify(staffReply.json));
  assert.equal(staffReply.json.emailStatus, 'queued', 'without SMTP the notification is queued, not sent');
  const afterReply = await api('GET', `/api/admin/tickets/${ticketNumber}`, { token: employeeToken });
  assert.equal(afterReply.json.ticket.status, 'resolved');
  assert.equal(afterReply.json.messages.length, 2);
});

test('reports export real data as CSV and PDF', async () => {
  const csv = await fetch(`${base}/api/admin/reports/export?type=sales&format=csv`, { headers: { Authorization: `Bearer ${adminToken}` } });
  assert.equal(csv.status, 200);
  const text = await csv.text();
  assert.match(text, /Order Number,Created At/);
  assert.match(text, /PH-/);
  const pdf = await fetch(`${base}/api/admin/reports/export?type=sales&format=pdf`, { headers: { Authorization: `Bearer ${adminToken}` } });
  assert.equal(pdf.status, 200);
  const buf = Buffer.from(await pdf.arrayBuffer());
  assert.equal(buf.subarray(0, 4).toString(), '%PDF');

  const dash = await api('GET', '/api/admin/dashboard', { token: adminToken });
  assert.ok(dash.json.verified.netRevenueCents > 0);
  assert.equal(dash.json.verified.netRevenueCents, dash.json.verified.grossSalesCents - dash.json.verified.refundsCents);
  assert.equal(dash.json.verified.onlineGrossCents, undefined, 'online and POS breakdowns are removed');
  assert.equal(all('SELECT * FROM audit_logs').length > 0, true);
});
