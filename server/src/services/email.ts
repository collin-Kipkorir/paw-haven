import nodemailer, { type Transporter } from 'nodemailer';
import { EMAIL_CONFIGURED, EMAIL_FROM, SMTP_HOST, SMTP_PASS, SMTP_PORT, SMTP_SECURE, SMTP_USER } from '../env.js';
import { run } from '../db.js';
import { escapeHtml, nowIso } from '../utils.js';

let transporter: Transporter | null = null;

function getTransporter(): Transporter | null {
  if (!EMAIL_CONFIGURED) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: SMTP_PORT,
      secure: SMTP_SECURE,
      auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
    });
  }
  return transporter;
}

export function wrapEmailHtml(title: string, paragraphs: string[], cta?: { label: string; url: string }): string {
  const body = paragraphs.map((p) => `<p style="margin:0 0 12px;line-height:1.5;color:#292929">${escapeHtml(p)}</p>`).join('');
  const button = cta
    ? `<p style="margin:20px 0"><a href="${escapeHtml(cta.url)}" style="background:#245C45;color:#ffffff;padding:12px 20px;border-radius:999px;text-decoration:none;display:inline-block">${escapeHtml(cta.label)}</a></p>`
    : '';
  return `<!doctype html><html><body style="margin:0;background:#FFF8ED;padding:24px;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;padding:28px">
<div style="font-weight:700;color:#245C45;font-size:18px;margin-bottom:16px">Paw Haven Pet Store</div>
<h1 style="font-size:20px;color:#292929;margin:0 0 16px">${escapeHtml(title)}</h1>
${body}${button}
<p style="margin:24px 0 0;font-size:12px;color:#6b7280">This message was sent by Paw Haven Pet Store.</p>
</div></body></html>`;
}

export interface EmailInput {
  to: string;
  subject: string;
  body: string;
  html?: string;
  template?: string;
}

/**
 * Records the email in email_outbox, then attempts delivery when SMTP is configured.
 * Without SMTP configuration the email remains queued (NOT sent) with a clear note.
 */
export async function sendEmail(input: EmailInput): Promise<{ id: number; status: 'queued' | 'sent' | 'failed' }> {
  const now = nowIso();
  const res = run(
    'INSERT INTO email_outbox (to_email, subject, body, template, status, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    input.to,
    input.subject,
    input.body,
    input.template ?? null,
    'queued',
    now,
  );
  const tx = getTransporter();
  if (!tx) {
    run(`UPDATE email_outbox SET error = ? WHERE id = ?`, 'SMTP is not configured. Email was queued but not sent.', res.lastInsertRowid);
    if (process.env.NODE_ENV !== 'production') {
      console.log(`[email:queued] to=${input.to} subject=${input.subject}`);
    }
    return { id: res.lastInsertRowid, status: 'queued' };
  }
  try {
    await tx.sendMail({
      from: EMAIL_FROM,
      to: input.to,
      subject: input.subject,
      text: input.body,
      html: input.html ?? `<pre style="font-family:Arial,sans-serif;white-space:pre-wrap">${escapeHtml(input.body)}</pre>`,
    });
    run(`UPDATE email_outbox SET status = 'sent', sent_at = ?, error = NULL WHERE id = ?`, nowIso(), res.lastInsertRowid);
    return { id: res.lastInsertRowid, status: 'sent' };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown SMTP error';
    run(`UPDATE email_outbox SET status = 'failed', error = ? WHERE id = ?`, message, res.lastInsertRowid);
    return { id: res.lastInsertRowid, status: 'failed' };
  }
}

export function buildEmail(title: string, paragraphs: string[], cta?: { label: string; url: string }): { body: string; html: string } {
  return {
    body: [title, '', ...paragraphs, ...(cta ? ['', `${cta.label}: ${cta.url}`] : [])].join('\n'),
    html: wrapEmailHtml(title, paragraphs, cta),
  };
}
