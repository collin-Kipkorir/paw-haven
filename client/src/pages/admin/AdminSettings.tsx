import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Save, Trash2 } from 'lucide-react';
import { Alert, Badge, Button, Field, Input, LoadingBlock, Select, Textarea } from '../../components/ui';
import { api, errorMessage } from '../../lib/api';
import { dollarsToCents, formatCentsInput } from '../../lib/format';
import type { StoreInfo } from '../../lib/types';
import { AdminPageTitle } from './AdminLayout';

const US_STATES = ['AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY'];

interface Announcement { enabled: boolean; text: string }
interface ShipMethod { enabled: boolean; flatCents?: number; freeOverCents?: number; etaMinDays?: number; etaMaxDays?: number; zipPrefixes?: string[]; note?: string }
interface ShippingSettings { methods: { home_delivery: ShipMethod; local_delivery: ShipMethod } }
interface LoyaltySettings { enabled: boolean; earnPointsPerDollar: number; redeemPointsPerDollar: number; minRedeemPoints: number; expiryDays: number }
interface SeoSettings { title: string; description: string; ogImage: string; social: { instagram: string; facebook: string; x: string; yelp: string } }
interface CatalogSettings { demoData: boolean; demoNotice: string }
interface SettingsData {
  settings: { store: StoreInfo; announcement: Announcement; shipping: ShippingSettings; loyalty: LoyaltySettings; seo: SeoSettings; reservations: { holdMinutes: number }; catalog: CatalogSettings };
  integrationStatus: { stripeConfigured: boolean; stripeWebhookConfigured: boolean; emailConfigured: boolean; emailFrom: string };
}
interface TaxRate { id: number; state: string; city: string | null; zip_prefix: string | null; rate_bps: number; source: string | null; verified: boolean; active: boolean }

function useSaveSetting() {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [version, setVersion] = useState(0);
  async function save(key: string, value: unknown, label: string) {
    setBusy(key);
    setMessage(null);
    try {
      await api(`/api/admin/settings/${key}`, { method: 'PUT', body: { value } });
      setMessage({ tone: 'success', text: `${label} saved.` });
      setVersion((v) => v + 1);
      await queryClient.invalidateQueries({ queryKey: ['admin-settings'] });
      await queryClient.invalidateQueries({ queryKey: ['home'] });
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusy('');
    }
  }
  return { save, busy, message, version };
}

export default function AdminSettings() {
  const { data, isLoading } = useQuery({ queryKey: ['admin-settings'], queryFn: () => api<SettingsData>('/api/admin/settings') });
  const { save, busy, message, version } = useSaveSetting();
  const [taxMsg, setTaxMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  if (isLoading || !data) return (<><AdminPageTitle title="Settings" /><LoadingBlock /></>);
  const s = data.settings;

  return (
    <>
      <AdminPageTitle title="Settings" description="Store-wide configuration. Changes are validated by the server and recorded in the audit log. Tax rates are managed by hand: nothing is hardcoded, so confirm each rate with the official state or local source before you enable it." />

      {message && !message.text.startsWith('__') ? <Alert tone={message.tone} className="mb-4">{message.text}</Alert> : null}

      <div className="mb-5 card p-4">
        <h3 className="font-heading text-base font-semibold">Integration status (read-only, from server environment)</h3>
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <Badge tone={data.integrationStatus.stripeConfigured ? 'sage' : 'orange'}>Stripe API key: {data.integrationStatus.stripeConfigured ? 'configured' : 'not configured'}</Badge>
          <Badge tone={data.integrationStatus.stripeWebhookConfigured ? 'sage' : 'orange'}>Stripe webhook secret: {data.integrationStatus.stripeWebhookConfigured ? 'configured' : 'not configured'}</Badge>
          <Badge tone={data.integrationStatus.emailConfigured ? 'sage' : 'orange'}>Email (SMTP): {data.integrationStatus.emailConfigured ? 'configured' : 'not configured — emails are queued only'}</Badge>
        </div>
        <p className="mt-2 text-xs text-muted">Keys are set as server environment variables, never in this screen. Without a Stripe key, online card checkout is disabled and orders stay unpaid.</p>
      </div>

      <div className="space-y-5">
        <StoreSection key={`store-${version}`} initial={s.store} save={save} busy={busy === 'store'} />
        <AnnouncementSection key={`ann-${version}`} initial={s.announcement} save={save} busy={busy === 'announcement'} />
        <ShippingSection key={`ship-${version}`} initial={s.shipping} save={save} busy={busy === 'shipping'} />
        <LoyaltySection key={`loy-${version}`} initial={s.loyalty} save={save} busy={busy === 'loyalty'} />
        <ReservationsCatalogSection key={`rc-${version}`} reservations={s.reservations} catalog={s.catalog} save={save} busy={busy} />
        <SeoSection key={`seo-${version}`} initial={s.seo} save={save} busy={busy === 'seo'} />
        <TaxRatesSection message={taxMsg} setMessage={setTaxMsg} />
      </div>
    </>
  );
}

type SaveFn = (key: string, value: unknown, label: string) => Promise<void>;

function Card({ title, description, children, onSubmit, busy, submitLabel = 'Save' }: { title: string; description?: string; children: React.ReactNode; onSubmit: (e: React.FormEvent) => void; busy: boolean; submitLabel?: string }) {
  return (
    <form onSubmit={onSubmit} className="card p-5">
      <h3 className="font-heading text-base font-semibold">{title}</h3>
      {description ? <p className="mt-1 text-xs text-muted">{description}</p> : null}
      <div className="mt-4 space-y-4">{children}</div>
      <div className="mt-4"><Button type="submit" size="sm" loading={busy}><Save className="h-4 w-4" aria-hidden="true" /> {submitLabel}</Button></div>
    </form>
  );
}

function StoreSection({ initial, save, busy }: { initial: StoreInfo; save: SaveFn; busy: boolean }) {
  const [f, setF] = useState<StoreInfo>(initial);
  return (
    <Card
      title="Business information"
      description="Shown in the website footer and on the contact page. Fields left empty are simply not shown. Do not guess real contact details: enter only confirmed information."
      busy={busy}
      onSubmit={(e) => {
        e.preventDefault();
        void save('store', f, 'Business information');
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Business name" htmlFor="st-name"><Input id="st-name" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Public email" htmlFor="st-email"><Input id="st-email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Public phone" htmlFor="st-phone"><Input id="st-phone" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Field label="Support hours (optional)" htmlFor="st-hours" hint="Example: Monday to Friday, 9:00 to 17:00. Leave empty until confirmed."><Input id="st-hours" maxLength={200} value={f.supportHours} onChange={(e) => setF({ ...f, supportHours: e.target.value })} /></Field>
      </div>
      <p className="text-xs text-muted">This shop is online-only. There is no street address, opening hours, map or pickup point to publish.</p>
    </Card>
  );
}

function AnnouncementSection({ initial, save, busy }: { initial: Announcement; save: SaveFn; busy: boolean }) {
  const [f, setF] = useState(initial);
  return (
    <Card
      title="Announcement bar"
      description="A short message at the top of the shop. When disabled, the bar shows only an automatic free-delivery message if a free-delivery threshold is configured in Shipping."
      busy={busy}
      onSubmit={(e) => {
        e.preventDefault();
        void save('announcement', f, 'Announcement');
      }}
    >
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-forest" checked={f.enabled} onChange={(e) => setF({ ...f, enabled: e.target.checked })} /> Show custom announcement</label>
      <Field label="Announcement text" htmlFor="ann-text" hint="Up to 200 characters. Announce only real offers or facts."><Input id="ann-text" maxLength={200} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} /></Field>
    </Card>
  );
}

function ShippingSection({ initial, save, busy }: { initial: ShippingSettings; save: SaveFn; busy: boolean }) {
  const m = initial.methods;
  const [home, setHome] = useState({ enabled: m.home_delivery.enabled, flat: formatCentsInput(m.home_delivery.flatCents ?? 0), freeOver: formatCentsInput(m.home_delivery.freeOverCents ?? 0), etaMin: String(m.home_delivery.etaMinDays ?? 0), etaMax: String(m.home_delivery.etaMaxDays ?? 0), note: m.home_delivery.note || '' });
  const [local, setLocal] = useState({ enabled: m.local_delivery.enabled, flat: formatCentsInput(m.local_delivery.flatCents ?? 0), etaMin: String(m.local_delivery.etaMinDays ?? 0), etaMax: String(m.local_delivery.etaMaxDays ?? 0), zipPrefixes: (m.local_delivery.zipPrefixes || []).join(', '), note: m.local_delivery.note || '' });
  return (
    <Card
      title="Shipping and fulfillment"
      description="Rates are in US dollars. Free delivery over $0 means no free-delivery threshold. Local delivery ZIP prefixes restrict that method to nearby areas."
      busy={busy}
      onSubmit={(e) => {
        e.preventDefault();
        const value = {
          methods: {
            home_delivery: { enabled: home.enabled, flatCents: dollarsToCents(home.flat), freeOverCents: dollarsToCents(home.freeOver), etaMinDays: Number(home.etaMin) || 0, etaMaxDays: Number(home.etaMax) || 0, note: home.note },
            local_delivery: { enabled: local.enabled, flatCents: dollarsToCents(local.flat), etaMinDays: Number(local.etaMin) || 0, etaMaxDays: Number(local.etaMax) || 0, zipPrefixes: local.zipPrefixes.split(',').map((z) => z.trim()).filter(Boolean), note: local.note },
          },
        };
        void save('shipping', value, 'Shipping settings');
      }}
    >
      <fieldset className="rounded-xl border border-charcoal/10 p-4">
        <legend className="px-1 text-sm font-semibold">Home delivery</legend>
        <label className="mb-3 flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-forest" checked={home.enabled} onChange={(e) => setHome({ ...home, enabled: e.target.checked })} /> Offer home delivery</label>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="Flat rate ($)" htmlFor="sh-flat"><Input id="sh-flat" type="number" min="0" step="0.01" value={home.flat} onChange={(e) => setHome({ ...home, flat: e.target.value })} /></Field>
          <Field label="Free over ($)" htmlFor="sh-free" hint="0 = no free threshold"><Input id="sh-free" type="number" min="0" step="0.01" value={home.freeOver} onChange={(e) => setHome({ ...home, freeOver: e.target.value })} /></Field>
          <Field label="Min days" htmlFor="sh-min"><Input id="sh-min" type="number" min="0" step="1" value={home.etaMin} onChange={(e) => setHome({ ...home, etaMin: e.target.value })} /></Field>
          <Field label="Max days" htmlFor="sh-max"><Input id="sh-max" type="number" min="0" step="1" value={home.etaMax} onChange={(e) => setHome({ ...home, etaMax: e.target.value })} /></Field>
          <Field label="Note shown at checkout" htmlFor="sh-note"><Input id="sh-note" maxLength={200} value={home.note} onChange={(e) => setHome({ ...home, note: e.target.value })} /></Field>
        </div>
      </fieldset>
      <fieldset className="rounded-xl border border-charcoal/10 p-4">
        <legend className="px-1 text-sm font-semibold">Local delivery</legend>
        <label className="mb-3 flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-forest" checked={local.enabled} onChange={(e) => setLocal({ ...local, enabled: e.target.checked })} /> Offer local delivery</label>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Flat rate ($)" htmlFor="sh-l-flat"><Input id="sh-l-flat" type="number" min="0" step="0.01" value={local.flat} onChange={(e) => setLocal({ ...local, flat: e.target.value })} /></Field>
          <Field label="Min days" htmlFor="sh-l-min"><Input id="sh-l-min" type="number" min="0" step="1" value={local.etaMin} onChange={(e) => setLocal({ ...local, etaMin: e.target.value })} /></Field>
          <Field label="Max days" htmlFor="sh-l-max"><Input id="sh-l-max" type="number" min="0" step="1" value={local.etaMax} onChange={(e) => setLocal({ ...local, etaMax: e.target.value })} /></Field>
          <Field label="ZIP prefixes" htmlFor="sh-l-zip" hint="Comma separated, e.g. 900, 902"><Input id="sh-l-zip" value={local.zipPrefixes} onChange={(e) => setLocal({ ...local, zipPrefixes: e.target.value })} /></Field>
          <Field label="Note shown at checkout" htmlFor="sh-l-note" className="sm:col-span-2 lg:col-span-4"><Input id="sh-l-note" maxLength={200} value={local.note} onChange={(e) => setLocal({ ...local, note: e.target.value })} /></Field>
        </div>
      </fieldset>
      <p className="text-xs text-muted">Every order is shipped or delivered. Pickup is not offered because the business is online-only. Carrier rates (UPS, USPS, FedEx) and label printing are not connected; these are flat store-defined rates.</p>
    </Card>
  );
}

function LoyaltySection({ initial, save, busy }: { initial: LoyaltySettings; save: SaveFn; busy: boolean }) {
  const [f, setF] = useState({ ...initial, earn: String(initial.earnPointsPerDollar), redeem: String(initial.redeemPointsPerDollar), min: String(initial.minRedeemPoints), expiry: String(initial.expiryDays) });
  return (
    <Card
      title="Rewards and loyalty"
      description="Points are awarded only after a payment is verified. Customers redeem points at checkout in set steps."
      busy={busy}
      onSubmit={(e) => {
        e.preventDefault();
        void save('loyalty', { enabled: f.enabled, earnPointsPerDollar: Number(f.earn), redeemPointsPerDollar: Number(f.redeem), minRedeemPoints: Number(f.min), expiryDays: Number(f.expiry) }, 'Loyalty settings');
      }}
    >
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-forest" checked={f.enabled} onChange={(e) => setF({ ...f, enabled: e.target.checked })} /> Loyalty program enabled</label>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Points earned per $1" htmlFor="ly-earn"><Input id="ly-earn" type="number" min="0" step="0.1" value={f.earn} onChange={(e) => setF({ ...f, earn: e.target.value })} /></Field>
        <Field label="Points needed for $1 off" htmlFor="ly-redeem"><Input id="ly-redeem" type="number" min="1" step="1" value={f.redeem} onChange={(e) => setF({ ...f, redeem: e.target.value })} /></Field>
        <Field label="Minimum points to redeem" htmlFor="ly-min"><Input id="ly-min" type="number" min="1" step="1" value={f.min} onChange={(e) => setF({ ...f, min: e.target.value })} /></Field>
        <Field label="Points expiry (days)" htmlFor="ly-exp"><Input id="ly-exp" type="number" min="1" step="1" value={f.expiry} onChange={(e) => setF({ ...f, expiry: e.target.value })} /></Field>
      </div>
    </Card>
  );
}

function ReservationsCatalogSection({ reservations, catalog, save, busy }: { reservations: { holdMinutes: number }; catalog: CatalogSettings; save: SaveFn; busy: string }) {
  const [hold, setHold] = useState(String(reservations.holdMinutes));
  const [cat, setCat] = useState(catalog);
  return (
    <>
      <Card
        title="Stock reservation hold"
        description="Online orders that are waiting for payment keep their stock reserved for this many minutes. After that the order is cancelled and stock is released."
        busy={busy === 'reservations'}
        onSubmit={(e) => {
          e.preventDefault();
          void save('reservations', { holdMinutes: Number(hold) }, 'Reservation hold');
        }}
      >
        <Field label="Hold time (minutes, 5–120)" htmlFor="rs-hold" className="max-w-48"><Input id="rs-hold" type="number" min="5" max="120" step="1" value={hold} onChange={(e) => setHold(e.target.value)} /></Field>
      </Card>
      <Card
        title="Demo catalog notice"
        description="The demo notice shows customers that products and content are sample data. Keep it on until you replace the seed data with real products, real photos and verified details."
        busy={busy === 'catalog'}
        onSubmit={(e) => {
          e.preventDefault();
          void save('catalog', cat, 'Catalog notice');
        }}
      >
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-forest" checked={cat.demoData} onChange={(e) => setCat({ ...cat, demoData: e.target.checked })} /> Catalog contains demo data (show notice in footer)</label>
        <Field label="Notice text" htmlFor="rc-notice"><Textarea id="rc-notice" rows={2} maxLength={300} value={cat.demoNotice} onChange={(e) => setCat({ ...cat, demoNotice: e.target.value })} /></Field>
      </Card>
    </>
  );
}

function SeoSection({ initial, save, busy }: { initial: SeoSettings; save: SaveFn; busy: boolean }) {
  const [f, setF] = useState(initial);
  return (
    <Card
      title="SEO and social links"
      description="The default title and description for pages that do not set their own. Social links appear in the footer only when filled."
      busy={busy}
      onSubmit={(e) => {
        e.preventDefault();
        void save('seo', f, 'SEO settings');
      }}
    >
      <Field label="Default page title" htmlFor="seo-title" hint="5–160 characters"><Input id="seo-title" minLength={5} maxLength={160} required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
      <Field label="Meta description" htmlFor="seo-desc" hint="20–300 characters"><Textarea id="seo-desc" rows={2} minLength={20} maxLength={300} required value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      <Field label="Social share image URL" htmlFor="seo-og"><Input id="seo-og" value={f.ogImage} onChange={(e) => setF({ ...f, ogImage: e.target.value })} /></Field>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Instagram URL" htmlFor="seo-ig"><Input id="seo-ig" type="url" placeholder="https://..." value={f.social.instagram} onChange={(e) => setF({ ...f, social: { ...f.social, instagram: e.target.value } })} /></Field>
        <Field label="Facebook URL" htmlFor="seo-fb"><Input id="seo-fb" type="url" placeholder="https://..." value={f.social.facebook} onChange={(e) => setF({ ...f, social: { ...f.social, facebook: e.target.value } })} /></Field>
        <Field label="X (Twitter) URL" htmlFor="seo-x"><Input id="seo-x" type="url" placeholder="https://..." value={f.social.x} onChange={(e) => setF({ ...f, social: { ...f.social, x: e.target.value } })} /></Field>
        <Field label="Yelp URL" htmlFor="seo-yelp"><Input id="seo-yelp" type="url" placeholder="https://..." value={f.social.yelp} onChange={(e) => setF({ ...f, social: { ...f.social, yelp: e.target.value } })} /></Field>
      </div>
    </Card>
  );
}

function TaxRatesSection({ message, setMessage }: { message: { tone: 'success' | 'error'; text: string } | null; setMessage: (m: { tone: 'success' | 'error'; text: string } | null) => void }) {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['admin-tax-rates'], queryFn: () => api<{ taxRates: TaxRate[] }>('/api/admin/tax-rates') });
  const empty = { state: 'CA', city: '', zipPrefix: '', percent: '', source: '', verified: false, active: true };
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      await api('/api/admin/tax-rates', { method: 'POST', body: { state: form.state, city: form.city || null, zipPrefix: form.zipPrefix || null, rateBps: Math.round(Number(form.percent) * 100), source: form.source || null, verified: form.verified, active: form.active } });
      setForm({ ...empty, state: form.state });
      setMessage({ tone: 'success', text: 'Tax rate added.' });
      await queryClient.invalidateQueries({ queryKey: ['admin-tax-rates'] });
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  async function toggle(t: TaxRate, patch: Partial<Pick<TaxRate, 'active' | 'verified'>>) {
    setMessage(null);
    try {
      await api(`/api/admin/tax-rates/${t.id}`, { method: 'PATCH', body: patch });
      await queryClient.invalidateQueries({ queryKey: ['admin-tax-rates'] });
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    }
  }

  async function remove(t: TaxRate) {
    if (!window.confirm(`Delete the ${t.state}${t.city ? ` / ${t.city}` : ''}${t.zip_prefix ? ` / ${t.zip_prefix}xxxxx` : ''} tax rate?`)) return;
    setMessage(null);
    try {
      await api(`/api/admin/tax-rates/${t.id}`, { method: 'DELETE' });
      setMessage({ tone: 'success', text: 'Tax rate deleted.' });
      await queryClient.invalidateQueries({ queryKey: ['admin-tax-rates'] });
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    }
  }

  return (
    <section className="card p-5">
      <h3 className="font-heading text-base font-semibold">Tax rates</h3>
      <p className="mt-1 text-xs text-muted">
        No tax rate is pre-filled. Checkout calculates tax only when an active rate matches the shipping state (and city or ZIP prefix when set). With no matching rate, tax is $0 and the customer sees a clear note. Enter the rate you confirmed from the official tax authority and record the source.
      </p>
      {message ? <Alert tone={message.tone} className="mt-3">{message.text}</Alert> : null}

      {isLoading ? <LoadingBlock /> : (
        <div className="mt-4 overflow-x-auto">
          <table className="table-base">
            <thead><tr><th>State</th><th>City</th><th>ZIP prefix</th><th className="text-right">Rate</th><th>Source</th><th>Verified</th><th>Active</th><th className="text-right">Actions</th></tr></thead>
            <tbody>
              {(data?.taxRates || []).map((t) => (
                <tr key={t.id}>
                  <td className="font-medium">{t.state}</td>
                  <td>{t.city || 'All cities'}</td>
                  <td>{t.zip_prefix ? `${t.zip_prefix}xxxxx` : 'All ZIPs'}</td>
                  <td className="text-right font-semibold">{(t.rate_bps / 100).toFixed(2)}%</td>
                  <td className="max-w-xs text-xs">{t.source || '—'}</td>
                  <td><Badge tone={t.verified ? 'sage' : 'orange'}>{t.verified ? 'Verified' : 'Not verified'}</Badge></td>
                  <td><Badge tone={t.active ? 'sage' : 'neutral'}>{t.active ? 'Active' : 'Inactive'}</Badge></td>
                  <td className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" onClick={() => void toggle(t, { verified: !t.verified })}>{t.verified ? 'Unverify' : 'Verify'}</Button>
                      <Button size="sm" variant="ghost" onClick={() => void toggle(t, { active: !t.active })}>{t.active ? 'Disable' : 'Enable'}</Button>
                      <Button size="sm" variant="ghost" className="text-red-600" onClick={() => void remove(t)} aria-label="Delete tax rate"><Trash2 className="h-4 w-4" aria-hidden="true" /></Button>
                    </div>
                  </td>
                </tr>
              ))}
              {(data?.taxRates.length ?? 0) === 0 ? <tr><td colSpan={8} className="py-4 text-center text-sm text-muted">No tax rates configured. Tax is $0 at checkout.</td></tr> : null}
            </tbody>
          </table>
        </div>
      )}

      <form onSubmit={create} className="mt-4 grid gap-3 rounded-xl border border-charcoal/10 p-4 sm:grid-cols-2 lg:grid-cols-7 lg:items-end">
        <Field label="State" htmlFor="tx-state"><Select id="tx-state" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })}>{US_STATES.map((st) => <option key={st} value={st}>{st}</option>)}</Select></Field>
        <Field label="City (optional)" htmlFor="tx-city"><Input id="tx-city" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></Field>
        <Field label="ZIP prefix (optional)" htmlFor="tx-zip" hint="1–5 digits"><Input id="tx-zip" value={form.zipPrefix} maxLength={5} onChange={(e) => setForm({ ...form, zipPrefix: e.target.value.replace(/\D/g, '') })} /></Field>
        <Field label="Rate %" htmlFor="tx-rate"><Input id="tx-rate" type="number" min="0" max="20" step="0.001" required value={form.percent} onChange={(e) => setForm({ ...form, percent: e.target.value })} placeholder="e.g. 7.25" /></Field>
        <Field label="Source" htmlFor="tx-source" className="sm:col-span-2"><Input id="tx-source" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} placeholder="Official source or note" /></Field>
        <div className="space-y-1.5 text-xs">
          <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-forest" checked={form.verified} onChange={(e) => setForm({ ...form, verified: e.target.checked })} /> Rate checked against official source</label>
          <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-forest" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Active now</label>
        </div>
        <div className="lg:col-span-7"><Button type="submit" size="sm" loading={busy}><Plus className="h-4 w-4" aria-hidden="true" /> Add tax rate</Button></div>
      </form>
    </section>
  );
}
