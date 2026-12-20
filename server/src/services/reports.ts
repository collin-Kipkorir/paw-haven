import PDFDocument from 'pdfkit';
import { all, get } from '../db.js';
import { getSetting } from '../settings.js';
import { toCsv } from '../utils.js';
import { listLowStock } from './inventory.js';
import { formatCents } from '../utils.js';

export function resolveRange(from?: string | null, to?: string | null): { fromIso: string; toIso: string } {
  const now = new Date();
  const defaultFrom = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 29));
  const toDate = to ? new Date(`${to}T23:59:59.999Z`) : now;
  const fromDate = from ? new Date(`${from}T00:00:00.000Z`) : defaultFrom;
  if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
    throw new Error('INVALID_DATE');
  }
  return { fromIso: fromDate.toISOString(), toIso: toDate.toISOString() };
}

const PAID_STATUSES = `('paid','partially_refunded','refunded')`;

export function getDashboard(fromIso: string, toIso: string) {
  const paid = get<{ gross: number; refunds: number; orders: number }>(
    `SELECT COALESCE(SUM(total_cents),0) AS gross, COALESCE(SUM(refunded_cents),0) AS refunds, COUNT(*) AS orders
     FROM orders WHERE payment_status IN ${PAID_STATUSES} AND created_at >= ? AND created_at <= ?`,
    fromIso,
    toIso,
  )!;

  const unpaid = get<{ total: number; count: number }>(
    `SELECT COALESCE(SUM(total_cents),0) AS total, COUNT(*) AS count FROM orders
     WHERE payment_status IN ('unpaid','failed') AND status NOT IN ('cancelled','refunded') AND created_at >= ? AND created_at <= ?`,
    fromIso,
    toIso,
  )!;

  const allOrders = get<{ count: number; cancelled: number }>(
    `SELECT COUNT(*) AS count, COALESCE(SUM(CASE WHEN status='cancelled' THEN 1 ELSE 0 END),0) AS cancelled FROM orders WHERE created_at >= ? AND created_at <= ?`,
    fromIso,
    toIso,
  )!;

  const today = new Date().toISOString().slice(0, 10);
  const todayStart = `${today}T00:00:00.000Z`;
  const todayEnd = `${today}T23:59:59.999Z`;
  const todaySales = get<{ gross: number; refunds: number; orders: number }>(
    `SELECT COALESCE(SUM(total_cents),0) AS gross, COALESCE(SUM(refunded_cents),0) AS refunds, COUNT(*) AS orders FROM orders
     WHERE payment_status IN ${PAID_STATUSES} AND created_at >= ? AND created_at <= ?`,
    todayStart,
    todayEnd,
  )!;

  const monthStart = `${new Date().toISOString().slice(0, 7)}-01T00:00:00.000Z`;
  const monthSales = get<{ gross: number; refunds: number; orders: number }>(
    `SELECT COALESCE(SUM(total_cents),0) AS gross, COALESCE(SUM(refunded_cents),0) AS refunds, COUNT(*) AS orders FROM orders
     WHERE payment_status IN ${PAID_STATUSES} AND created_at >= ?`,
    monthStart,
  )!;

  const counts = get<{ customers: number; staff: number; products: number }>(
    `SELECT (SELECT COUNT(*) FROM users WHERE role='customer' AND active=1) AS customers,
            (SELECT COUNT(*) FROM users WHERE role IN ('employee','manager','admin') AND active=1) AS staff,
            (SELECT COUNT(*) FROM products WHERE status != 'archived') AS products`,
  )!;

  const pendingFulfillment = get<{ count: number }>(
    `SELECT COUNT(*) AS count FROM orders WHERE status IN ('paid','processing','packed') AND payment_status IN ${PAID_STATUSES}`,
  )!.count;
  const pendingPayment = get<{ count: number }>(
    `SELECT COUNT(*) AS count FROM orders WHERE status='pending_payment' AND payment_status='unpaid'`,
  )!.count;

  const series = all<{ day: string; revenue: number; refunds: number; orders: number }>(
    `SELECT substr(created_at, 1, 10) AS day,
            COALESCE(SUM(CASE WHEN payment_status IN ${PAID_STATUSES} THEN total_cents ELSE 0 END),0) AS revenue,
            COALESCE(SUM(CASE WHEN payment_status IN ${PAID_STATUSES} THEN refunded_cents ELSE 0 END),0) AS refunds,
            COALESCE(SUM(CASE WHEN payment_status IN ${PAID_STATUSES} THEN 1 ELSE 0 END),0) AS orders
     FROM orders WHERE created_at >= ? AND created_at <= ? GROUP BY day ORDER BY day ASC`,
    fromIso,
    toIso,
  ).map((r) => ({ ...r, netRevenueCents: r.revenue - r.refunds }));

  const topProducts = all<{ productId: number; name: string; units: number; revenueCents: number }>(
    `SELECT oi.product_id AS productId, p.name AS name, SUM(oi.quantity) AS units, SUM(oi.line_total_cents) AS revenueCents
     FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN products p ON p.id = oi.product_id
     WHERE o.payment_status IN ${PAID_STATUSES} AND o.created_at >= ? AND o.created_at <= ?
     GROUP BY oi.product_id ORDER BY revenueCents DESC LIMIT 8`,
    fromIso,
    toIso,
  );

  const recentOrders = all<{ order_number: string; status: string; payment_status: string; total_cents: number; customer_name: string; created_at: string }>(
    `SELECT order_number, status, payment_status, total_cents, customer_name, created_at FROM orders ORDER BY id DESC LIMIT 8`,
  ).map((o) => ({
    orderNumber: o.order_number,
    status: o.status,
    paymentStatus: o.payment_status,
    totalCents: o.total_cents,
    customerName: o.customer_name,
    createdAt: o.created_at,
  }));

  const stock = listLowStock();
  const grossCents = paid.gross;
  const refundsCents = paid.refunds;

  return {
    range: { from: fromIso, to: toIso },
    verified: {
      grossSalesCents: grossCents,
      refundsCents,
      netRevenueCents: grossCents - refundsCents,
      paidOrders: paid.orders,
    },
    unverified: {
      unpaidOrdersTotalCents: unpaid.total,
      unpaidOrdersCount: unpaid.count,
      cancelledOrdersCount: allOrders.cancelled,
      totalOrdersCount: allOrders.count,
    },
    today: { grossCents: todaySales.gross, refundsCents: todaySales.refunds, netCents: todaySales.gross - todaySales.refunds, paidOrders: todaySales.orders },
    month: { grossCents: monthSales.gross, refundsCents: monthSales.refunds, netCents: monthSales.gross - monthSales.refunds, paidOrders: monthSales.orders },
    counts: { ...counts, lowStock: stock.lowStock.length, outOfStock: stock.outOfStock.length, pendingPaymentOrders: pendingPayment, pendingFulfillmentOrders: pendingFulfillment },
    series,
    topProducts,
    recentOrders,
    lowStock: stock.lowStock.slice(0, 10),
    outOfStock: stock.outOfStock.slice(0, 10),
  };
}

export function getSalesReport(fromIso: string, toIso: string, groupBy: 'day' | 'week' | 'month' | 'year') {
  const fmt: Record<string, string> = { day: '%Y-%m-%d', week: '%Y-W%W', month: '%Y-%m', year: '%Y' };
  const period = `strftime('${fmt[groupBy] || fmt.day}', created_at)`;
  const rows = all<{ period: string; orders: number; grossCents: number; refundsCents: number; taxCents: number }>(
    `SELECT ${period} AS period, COUNT(*) AS orders, COALESCE(SUM(total_cents),0) AS grossCents, COALESCE(SUM(refunded_cents),0) AS refundsCents,
            COALESCE(SUM(tax_cents),0) AS taxCents
     FROM orders WHERE payment_status IN ${PAID_STATUSES} AND created_at >= ? AND created_at <= ?
     GROUP BY period ORDER BY period ASC`,
    fromIso,
    toIso,
  ).map((r) => ({ ...r, netCents: r.grossCents - r.refundsCents, averageOrderCents: r.orders > 0 ? Math.round(r.grossCents / r.orders) : 0 }));
  return { groupBy, rows };
}

export function getProductPerformance(fromIso: string, toIso: string) {
  return all<{ productId: number; name: string; sku: string; unitsSold: number; revenueCents: number; orders: number }>(
    `SELECT oi.product_id AS productId, p.name AS name, p.sku AS sku, SUM(oi.quantity) AS unitsSold,
            SUM(oi.line_total_cents) AS revenueCents, COUNT(DISTINCT o.id) AS orders
     FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN products p ON p.id = oi.product_id
     WHERE o.payment_status IN ${PAID_STATUSES} AND o.created_at >= ? AND o.created_at <= ?
     GROUP BY oi.product_id ORDER BY revenueCents DESC`,
    fromIso,
    toIso,
  );
}

export function getInventoryReport() {
  const rows = all<{ productId: number; name: string; sku: string; species: string; costCents: number; priceCents: number; quantity: number; reserved: number; lowStockThreshold: number }>(
    `SELECT p.id AS productId, p.name AS name, p.sku AS sku, p.species AS species, p.cost_cents AS costCents, p.price_cents AS priceCents,
            COALESCE(i.quantity,0) AS quantity, COALESCE(i.reserved,0) AS reserved, p.low_stock_threshold AS lowStockThreshold
     FROM products p LEFT JOIN inventory i ON i.product_id = p.id AND i.branch_id = 1
     WHERE p.status != 'archived' ORDER BY p.name ASC`,
  ).map((r) => ({
    ...r,
    available: r.quantity - r.reserved,
    costValueCents: r.quantity * r.costCents,
    retailValueCents: r.quantity * r.priceCents,
  }));
  const totals = rows.reduce(
    (acc, r) => {
      acc.totalUnits += r.quantity;
      acc.costValueCents += r.costValueCents;
      acc.retailValueCents += r.retailValueCents;
      return acc;
    },
    { totalUnits: 0, costValueCents: 0, retailValueCents: 0 },
  );
  const stock = listLowStock();
  return { rows, totals, lowStock: stock.lowStock, outOfStock: stock.outOfStock };
}

export function salesCsv(fromIso: string, toIso: string): string {
  const rows = all<{ order_number: string; created_at: string; channel: string; status: string; payment_status: string; customer_name: string; customer_email: string; payment_method: string | null; subtotal_cents: number; discount_cents: number; tax_cents: number; shipping_cents: number; total_cents: number; refunded_cents: number }>(
    `SELECT order_number, created_at, channel, status, payment_status, customer_name, customer_email, payment_method,
            subtotal_cents, discount_cents, tax_cents, shipping_cents, total_cents, refunded_cents
     FROM orders WHERE created_at >= ? AND created_at <= ? ORDER BY id ASC`,
    fromIso,
    toIso,
  );
  return toCsv(
    ['Order Number', 'Created At (UTC)', 'Channel', 'Status', 'Payment Status', 'Customer', 'Email', 'Payment Method', 'Subtotal', 'Discount', 'Tax', 'Shipping', 'Total', 'Refunded', 'Verified'],
    rows.map((r) => [
      r.order_number,
      r.created_at,
      r.channel,
      r.status,
      r.payment_status,
      r.customer_name,
      r.customer_email,
      r.payment_method || '',
      (r.subtotal_cents / 100).toFixed(2),
      (r.discount_cents / 100).toFixed(2),
      (r.tax_cents / 100).toFixed(2),
      (r.shipping_cents / 100).toFixed(2),
      (r.total_cents / 100).toFixed(2),
      (r.refunded_cents / 100).toFixed(2),
      ['paid', 'partially_refunded', 'refunded'].includes(r.payment_status) ? 'yes' : 'no',
    ]),
  );
}

export function inventoryCsv(): string {
  const report = getInventoryReport();
  return toCsv(
    ['Product', 'SKU', 'Species', 'On hand', 'Reserved', 'Available', 'Low stock threshold', 'Unit cost', 'Unit price', 'Cost value', 'Retail value'],
    report.rows.map((r) => [
      r.name,
      r.sku,
      r.species,
      r.quantity,
      r.reserved,
      r.available,
      r.lowStockThreshold,
      (r.costCents / 100).toFixed(2),
      (r.priceCents / 100).toFixed(2),
      (r.costValueCents / 100).toFixed(2),
      (r.retailValueCents / 100).toFixed(2),
    ]),
  );
}

export function productsCsv(fromIso: string, toIso: string): string {
  const perf = getProductPerformance(fromIso, toIso);
  return toCsv(
    ['Product', 'SKU', 'Units sold', 'Orders', 'Revenue'],
    perf.map((r) => [r.name, r.sku, r.unitsSold, r.orders, (r.revenueCents / 100).toFixed(2)]),
  );
}

/** Simple PDF report built from real database rows. Returns a Buffer. */
export function buildPdfReport(title: string, subtitle: string, sections: { heading: string; headers: string[]; rows: (string | number)[][] }[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 40 });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      doc.fillColor('#245C45').fontSize(20).text(title);
      doc.fillColor('#292929').fontSize(10).text(subtitle).moveDown(0.5);
      doc.fontSize(9).fillColor('#6b7280').text(`Generated: ${new Date().toISOString()}`).moveDown(1);
      for (const section of sections) {
        doc.fillColor('#245C45').fontSize(13).text(section.heading).moveDown(0.3);
        doc.fillColor('#292929').fontSize(8).text(section.headers.join(' | '));
        doc.moveTo(doc.x, doc.y).lineTo(555, doc.y).strokeColor('#E5EEE8').stroke().moveDown(0.2);
        if (section.rows.length === 0) {
          doc.fillColor('#6b7280').text('No records for this report.').moveDown(0.6);
        } else {
          for (const row of section.rows) {
            const line = row.map((c) => String(c)).join(' | ');
            if (doc.y > 770) doc.addPage();
            doc.fillColor('#292929').text(line, { width: 515 });
          }
          doc.moveDown(0.8);
        }
      }
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

export function reportPdf(fromIso: string, toIso: string, groupBy: 'day' | 'week' | 'month' | 'year'): Promise<Buffer> {
  const store = getSetting('store');
  const dash = getDashboard(fromIso, toIso);
  const sales = getSalesReport(fromIso, toIso, groupBy);
  const perf = getProductPerformance(fromIso, toIso);
  const inv = getInventoryReport();
  return buildPdfReport(
    `${store.name} - Sales and Inventory Report`,
    `Period: ${fromIso.slice(0, 10)} to ${toIso.slice(0, 10)} (UTC)`,
    [
      {
        heading: 'Verified revenue summary',
        headers: ['Metric', 'Value'],
        rows: [
          ['Gross verified sales', formatCents(dash.verified.grossSalesCents)],
          ['Refunds', formatCents(dash.verified.refundsCents)],
          ['Net verified revenue', formatCents(dash.verified.netRevenueCents)],
          ['Paid orders', dash.verified.paidOrders],
          ['Unpaid orders (not revenue)', formatCents(dash.unverified.unpaidOrdersTotalCents)],
          ['Cancelled orders', dash.unverified.cancelledOrdersCount],
        ],
      },
      {
        heading: 'Sales by period',
        headers: ['Period', 'Paid orders', 'Gross', 'Refunds', 'Net'],
        rows: sales.rows.map((r) => [r.period, r.orders, formatCents(r.grossCents), formatCents(r.refundsCents), formatCents(r.netCents)]),
      },
      {
        heading: 'Product performance',
        headers: ['Product', 'SKU', 'Units', 'Revenue'],
        rows: perf.slice(0, 25).map((r) => [r.name, r.sku, r.unitsSold, formatCents(r.revenueCents)]),
      },
      {
        heading: 'Inventory valuation',
        headers: ['Product', 'SKU', 'On hand', 'Cost value', 'Retail value'],
        rows: inv.rows.map((r) => [r.name, r.sku, r.quantity, formatCents(r.costValueCents), formatCents(r.retailValueCents)]),
      },
    ],
  );
}
