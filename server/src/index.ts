import { createApp } from './app.js';
import { IS_PRODUCTION, PORT, STRIPE_CONFIGURED, STRIPE_WEBHOOK_SECRET, EMAIL_CONFIGURED, DATABASE_PATH } from './env.js';
import { releaseExpiredReservations } from './services/orders.js';
import { all, run } from './db.js';
import { nowIso } from './utils.js';
import { buildEmail, sendEmail } from './services/email.js';

const app = createApp();

/** Sends renewal reminders for due subscriptions. Reminder-based renewals never charge a customer without a new payment authorization. */
function sendDueSubscriptionReminders(): void {
  const now = nowIso();
  const due = all<{ id: number; user_id: number; product_id: number; quantity: number; frequency: string; next_renewal_at: string; email: string; name: string; product_name: string }>(
    `SELECT s.id, s.user_id, s.product_id, s.quantity, s.frequency, s.next_renewal_at, s.last_reminder_at, u.email, u.name, p.name AS product_name
     FROM subscriptions s JOIN users u ON u.id = s.user_id JOIN products p ON p.id = s.product_id
     WHERE s.status = 'active' AND s.next_renewal_at IS NOT NULL AND s.next_renewal_at <= ?
       AND (s.last_reminder_at IS NULL OR s.last_reminder_at < s.next_renewal_at)`,
    now,
  );
  for (const sub of due) {
    run('UPDATE subscriptions SET last_reminder_at = ?, updated_at = ? WHERE id = ?', now, now, sub.id);
    const content = buildEmail(`Your Paw Haven subscription is due`, [
      `Hello ${sub.name},`,
      `Your recurring order for ${sub.product_name} (${sub.quantity} unit(s), ${sub.frequency}) is due.`,
      'Open your account and select "Renew now" to add the items to your cart. You will confirm payment at checkout. No charge is made without your payment authorization.',
    ]);
    void sendEmail({ to: sub.email, subject: `Paw Haven subscription renewal: ${sub.product_name}`, body: content.body, html: content.html, template: 'subscription_reminder' });
  }
}

function runMaintenance(): void {
  try {
    releaseExpiredReservations();
    sendDueSubscriptionReminders();
  } catch (err) {
    console.error('[maintenance] error', err instanceof Error ? err.message : err);
  }
}

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`Paw Haven API listening on http://0.0.0.0:${PORT}`);
  console.log(`Database: ${DATABASE_PATH}`);
  console.log(`Stripe payments: ${STRIPE_CONFIGURED ? 'configured' : 'NOT configured (online card payment and webhooks are disabled)'}`);
  if (STRIPE_CONFIGURED) console.log(`Stripe webhook signing secret: ${STRIPE_WEBHOOK_SECRET ? 'configured' : 'MISSING - webhooks will be rejected'}`);
  console.log(`Email delivery: ${EMAIL_CONFIGURED ? 'SMTP configured' : 'NOT configured (emails are queued in the outbox, not sent)'}`);
  console.log(`Mode: ${IS_PRODUCTION ? 'production' : 'development'}`);
});

const timer = setInterval(runMaintenance, 60 * 1000);
runMaintenance();

function shutdown() {
  clearInterval(timer);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
