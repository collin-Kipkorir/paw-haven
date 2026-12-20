import { all, get, run } from '../db.js';
import { AppError, nowIso } from '../utils.js';

export const MAIN_BRANCH_ID = 1;
export const ONLINE_BRANCH_ID = 1;

export type MovementType =
  | 'receive'
  | 'sale_online'
  | 'adjustment'
  | 'return'
  | 'reserve'
  | 'release'
  | 'refund_restock'
  | 'transfer_out'
  | 'transfer_in';

export interface InventoryRow {
  product_id: number;
  branch_id: number;
  quantity: number;
  reserved: number;
}

export function ensureInventoryRow(productId: number, branchId: number): void {
  run('INSERT OR IGNORE INTO inventory (product_id, branch_id, quantity, reserved) VALUES (?, ?, 0, 0)', productId, branchId);
}

export function getInventory(productId: number, branchId = MAIN_BRANCH_ID): InventoryRow {
  const row = get<InventoryRow>('SELECT * FROM inventory WHERE product_id = ? AND branch_id = ?', productId, branchId);
  return row ?? { product_id: productId, branch_id: branchId, quantity: 0, reserved: 0 };
}

export function getAvailable(productId: number, branchId = MAIN_BRANCH_ID): number {
  const inv = getInventory(productId, branchId);
  return Math.max(0, inv.quantity - inv.reserved);
}

interface MovementInput {
  productId: number;
  branchId?: number;
  type: MovementType;
  delta: number;
  reason?: string | null;
  userId?: number | null;
  referenceType?: string | null;
  referenceId?: string | number | null;
}

function recordMovement(input: MovementInput, prevQty: number, newQty: number): void {
  run(
    `INSERT INTO inventory_movements (product_id, branch_id, type, quantity_delta, prev_qty, new_qty, reason, reference_type, reference_id, user_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    input.productId,
    input.branchId ?? MAIN_BRANCH_ID,
    input.type,
    input.delta,
    prevQty,
    newQty,
    input.reason ?? null,
    input.referenceType ?? null,
    input.referenceId !== undefined && input.referenceId !== null ? String(input.referenceId) : null,
    input.userId ?? null,
    nowIso(),
  );
}

/** Change on-hand stock (receiving, adjustments, returns). Must be called inside tx() for multi-step operations. */
export function changeStock(input: MovementInput): { prevQty: number; newQty: number } {
  const branchId = input.branchId ?? MAIN_BRANCH_ID;
  ensureInventoryRow(input.productId, branchId);
  const inv = getInventory(input.productId, branchId);
  const newQty = inv.quantity + input.delta;
  if (newQty < 0) throw new AppError(409, 'Stock cannot go below zero.', 'INSUFFICIENT_STOCK');
  if (newQty < inv.reserved) {
    throw new AppError(409, 'Stock is reserved for open orders and cannot be reduced below the reserved quantity.', 'STOCK_RESERVED');
  }
  const res = run('UPDATE inventory SET quantity = ? WHERE product_id = ? AND branch_id = ? AND quantity = ?', newQty, input.productId, branchId, inv.quantity);
  if (res.changes !== 1) throw new AppError(409, 'Stock update conflict. Try again.', 'STOCK_CONFLICT');
  recordMovement(input, inv.quantity, newQty);
  return { prevQty: inv.quantity, newQty };
}

/** Reserve stock for an order that is waiting for payment. Fails when available stock is too low (prevents overselling). */
export function reserveStock(productId: number, quantity: number, opts: { orderNumber: string; userId?: number | null; branchId?: number; reason?: string }): void {
  const branchId = opts.branchId ?? MAIN_BRANCH_ID;
  ensureInventoryRow(productId, branchId);
  const inv = getInventory(productId, branchId);
  const available = inv.quantity - inv.reserved;
  if (available < quantity) {
    const p = get<{ name: string }>('SELECT name FROM products WHERE id = ?', productId);
    throw new AppError(409, `Not enough stock for ${p?.name ?? 'a product'} (available: ${available}).`, 'INSUFFICIENT_STOCK');
  }
  const res = run(
    'UPDATE inventory SET reserved = reserved + ? WHERE product_id = ? AND branch_id = ? AND reserved = ? AND quantity - reserved >= ?',
    quantity,
    productId,
    branchId,
    inv.reserved,
    quantity,
  );
  if (res.changes !== 1) throw new AppError(409, 'Stock changed while placing the order. Try again.', 'STOCK_CONFLICT');
  recordMovement(
    { productId, branchId, type: 'reserve', delta: 0, reason: opts.reason ?? `Reserved ${quantity} unit(s) for ${opts.orderNumber}`, userId: opts.userId, referenceType: 'order', referenceId: opts.orderNumber },
    inv.quantity,
    inv.quantity,
  );
}

/** Release reserved stock (cancelled or expired orders). */
export function releaseStock(productId: number, quantity: number, opts: { orderNumber: string; userId?: number | null; branchId?: number }): void {
  const branchId = opts.branchId ?? MAIN_BRANCH_ID;
  const inv = getInventory(productId, branchId);
  const release = Math.min(quantity, inv.reserved);
  if (release <= 0) return;
  run('UPDATE inventory SET reserved = reserved - ? WHERE product_id = ? AND branch_id = ?', release, productId, branchId);
  recordMovement(
    { productId, branchId, type: 'release', delta: 0, reason: `Released ${release} reserved unit(s) for ${opts.orderNumber}`, userId: opts.userId, referenceType: 'order', referenceId: opts.orderNumber },
    inv.quantity,
    inv.quantity,
  );
}

/**
 * Commit a reservation into a sale: reduces on-hand quantity and reserved quantity.
 * If the reservation was released earlier (expired hold) but stock is still available, it sells from available stock.
 * If stock is not available at all, it throws INSUFFICIENT_STOCK so the caller can handle the payment (for example refund it).
 */
export function commitReservedStock(productId: number, quantity: number, opts: { orderNumber: string; userId?: number | null; branchId?: number; type: 'sale_online' }): void {
  const branchId = opts.branchId ?? MAIN_BRANCH_ID;
  ensureInventoryRow(productId, branchId);
  const inv = getInventory(productId, branchId);
  const reservedUsed = Math.min(quantity, inv.reserved);
  const available = inv.quantity - inv.reserved;
  const fromAvailable = quantity - reservedUsed;
  if (available < fromAvailable) {
    const p = get<{ name: string }>('SELECT name FROM products WHERE id = ?', productId);
    throw new AppError(409, `Stock for ${p?.name ?? 'a product'} is no longer available.`, 'INSUFFICIENT_STOCK');
  }
  const newQty = inv.quantity - quantity;
  run('UPDATE inventory SET quantity = ?, reserved = reserved - ? WHERE product_id = ? AND branch_id = ?', newQty, reservedUsed, productId, branchId);
  recordMovement(
    { productId, branchId, type: opts.type, delta: -quantity, reason: `Online sale ${opts.orderNumber}`, userId: opts.userId, referenceType: 'order', referenceId: opts.orderNumber },
    inv.quantity,
    newQty,
  );
}

export function transferStock(input: { productId: number; fromBranchId: number; toBranchId: number; quantity: number; userId?: number | null; reason?: string }): void {
  if (input.fromBranchId === input.toBranchId) throw new AppError(400, 'Source and destination branches must be different.', 'INVALID_TRANSFER');
  if (!Number.isInteger(input.quantity) || input.quantity <= 0) throw new AppError(400, 'Transfer quantity must be a positive whole number.', 'INVALID_TRANSFER');
  const from = get<{ id: number }>('SELECT id FROM branches WHERE id = ? AND is_active = 1', input.fromBranchId);
  const to = get<{ id: number }>('SELECT id FROM branches WHERE id = ? AND is_active = 1', input.toBranchId);
  if (!from || !to) throw new AppError(404, 'Branch not found.', 'NOT_FOUND');
  const inv = getInventory(input.productId, input.fromBranchId);
  if (inv.quantity - inv.reserved < input.quantity) throw new AppError(409, 'Not enough unreserved stock at the source branch.', 'INSUFFICIENT_STOCK');
  changeStock({ productId: input.productId, branchId: input.fromBranchId, type: 'transfer_out', delta: -input.quantity, reason: input.reason ?? `Transfer to branch ${input.toBranchId}`, userId: input.userId, referenceType: 'transfer', referenceId: `${input.fromBranchId}->${input.toBranchId}` });
  changeStock({ productId: input.productId, branchId: input.toBranchId, type: 'transfer_in', delta: input.quantity, reason: input.reason ?? `Transfer from branch ${input.fromBranchId}`, userId: input.userId, referenceType: 'transfer', referenceId: `${input.fromBranchId}->${input.toBranchId}` });
}

export interface LowStockRow {
  id: number;
  name: string;
  sku: string;
  low_stock_threshold: number;
  quantity: number;
  reserved: number;
  available: number;
  status: string;
}

export function listLowStock(branchId = MAIN_BRANCH_ID): { lowStock: LowStockRow[]; outOfStock: LowStockRow[] } {
  const rows = all<LowStockRow>(
    `SELECT p.id, p.name, p.sku, p.low_stock_threshold, COALESCE(i.quantity, 0) AS quantity, COALESCE(i.reserved, 0) AS reserved,
            COALESCE(i.quantity, 0) - COALESCE(i.reserved, 0) AS available, p.status
     FROM products p LEFT JOIN inventory i ON i.product_id = p.id AND i.branch_id = ?
     WHERE p.status != 'archived' ORDER BY available ASC, p.name ASC`,
    branchId,
  );
  const outOfStock = rows.filter((r) => r.available <= 0);
  const lowStock = rows.filter((r) => r.available > 0 && r.available <= r.low_stock_threshold);
  return { lowStock, outOfStock };
}
