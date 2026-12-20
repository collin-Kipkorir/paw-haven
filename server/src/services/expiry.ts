import { get, run } from '../db.js';
import { nowIso } from '../utils.js';

/** Returns redeemed loyalty points to a customer when an unpaid order is cancelled, expires or fails payment. Idempotent. */
export function reverseRedemptionOnExpiry(orderId: number): void {
  const order = get<{ id: number; order_number: string; user_id: number | null; loyalty_points_redeemed: number }>(
    'SELECT id, order_number, user_id, loyalty_points_redeemed FROM orders WHERE id = ?',
    orderId,
  );
  if (!order || !order.user_id || order.loyalty_points_redeemed <= 0) return;
  const already = get<{ id: number }>(
    `SELECT id FROM loyalty_transactions WHERE order_id = ? AND user_id = ? AND type = 'adjust' AND note LIKE 'Points returned%'`,
    order.id,
    order.user_id,
  );
  if (already) return;
  run('UPDATE users SET loyalty_points = loyalty_points + ?, updated_at = ? WHERE id = ?', order.loyalty_points_redeemed, nowIso(), order.user_id);
  run(
    `INSERT INTO loyalty_transactions (user_id, order_id, points, type, note, created_at) VALUES (?, ?, ?, 'adjust', ?, ?)`,
    order.user_id,
    order.id,
    order.loyalty_points_redeemed,
    `Points returned for cancelled order ${order.order_number}`,
    nowIso(),
  );
}
