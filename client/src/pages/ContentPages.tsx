import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Mail, MessageSquare, PawPrint, Phone, Send, ShieldCheck, Truck } from 'lucide-react';
import { Seo } from '../components/Seo';
import { Alert, Button, EmptyState, Field, Input, LoadingBlock, Select, Textarea, buttonClass } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { formatDate } from '../lib/format';
import type { HomeData, PublicSettings } from '../lib/types';

function PageHero({ eyebrow, title, description }: { eyebrow?: string; title: string; description?: string }) {
  return (
    <section className="border-b border-charcoal/8 bg-sage/40">
      <div className="container-x py-10 sm:py-14">
        {eyebrow ? <p className="mb-1.5 text-xs font-semibold uppercase tracking-widest text-orange-dark">{eyebrow}</p> : null}
        <h1 className="font-heading text-3xl font-semibold tracking-tight text-charcoal sm:text-4xl">{title}</h1>
        {description ? <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted sm:text-base">{description}</p> : null}
      </div>
    </section>
  );
}

function Prose({ children }: { children: React.ReactNode }) {
  return <div className="container-x max-w-3xl space-y-4 py-10 text-[15px] leading-relaxed text-charcoal/85 [&_h2]:pt-2 [&_h2]:font-heading [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-charcoal [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1 [&_ul]:space-y-1.5">{children}</div>;
}

// ============================================================ ABOUT
export function AboutPage() {
  return (
    <>
      <Seo title="About Us" description="Learn about Paw Haven Pet Store: an online-only California pet supply shop for dogs, cats, birds, fish and small pets." />
      <PageHero
        eyebrow="About Paw Haven"
        title="An online pet supply shop, built around your pet"
        description="Paw Haven Pet Store sells pet supplies online to customers in California and across the United States. There is no walk-in shop: every order is packed and shipped."
      />
      <div className="container-x grid gap-10 py-12 lg:grid-cols-2 lg:items-center">
        <div className="space-y-4 text-[15px] leading-relaxed text-charcoal/85">
          <p>
            We sell the everyday things pets need: food, treats, toys, beds, collars, litter, cages, aquarium supplies and care essentials for dogs, cats, birds, fish and small pets.
          </p>
          <p>
            The catalogue, prices and stock counts on this website are the full range we sell. When an order is placed, stock is held for that order, so two customers cannot buy the last bag of food at the same time.
          </p>
          <p>
            We do not publish made-up reviews, awards or statistics. Every number on this site, from product counts to best sellers, comes from records in our store system.
          </p>
        </div>
        <img src="/images/dog.jpg" alt="A happy dog at home with its owner" className="aspect-[16/10] w-full rounded-[2rem] object-cover shadow-lg" />
      </div>
      <div className="container-x grid gap-5 pb-14 sm:grid-cols-3">
        {[
          { icon: Truck, title: 'Online only', text: 'You order and pay on this website. We ship every order to your address; there is no store counter or pickup.' },
          { icon: PawPrint, title: 'Every kind of family', text: 'Dogs, cats, birds, fish and aquatic pets, and small pets such as rabbits and guinea pigs.' },
          { icon: ShieldCheck, title: 'Clear information', text: 'Shipping costs, tax notes and delivery estimates are shown before payment. Policies are published in full.' },
        ].map((c) => (
          <div key={c.title} className="card p-6">
            <c.icon className="h-6 w-6 text-forest" aria-hidden="true" />
            <h2 className="mt-3 font-heading text-base font-semibold">{c.title}</h2>
            <p className="mt-1.5 text-sm text-muted">{c.text}</p>
          </div>
        ))}
      </div>
    </>
  );
}

// ============================================================ CONTACT
export function ContactPage() {
  const { data } = useQuery({ queryKey: ['home'], queryFn: () => api<HomeData>('/api/home') });
  const store = data?.settings.store;
  const [form, setForm] = useState({ name: '', email: '', type: 'contact', orderNumber: '', subject: '', message: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<{ ticketNumber: string; message: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await api<{ ticketNumber: string; message: string }>('/api/support/tickets', {
        method: 'POST',
        body: { ...form, orderNumber: form.orderNumber.trim() || null },
      });
      setCreated(res);
      setForm({ name: '', email: '', type: 'contact', orderNumber: '', subject: '', message: '' });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Seo title="Contact Us" description="Contact Paw Haven Pet Store. Send a message about an order, a product, or a return request." />
      <PageHero eyebrow="We are here to help" title="Contact us" description="Send a message and we will reply by email. You can follow the whole conversation with your ticket number." />
      <div className="container-x grid gap-10 py-12 lg:grid-cols-[1fr_360px]">
        <div className="card p-6 sm:p-8">
          {created ? (
            <div className="space-y-4">
              <Alert tone="success" title={`Message sent (${created.ticketNumber})`}>
                {created.message}
              </Alert>
              <p className="text-sm text-muted">Keep your ticket number. You can view the conversation and reply at any time:</p>
              <Link to={`/support/${created.ticketNumber}?email=${encodeURIComponent(form.email || '')}`} className={buttonClass('outline', 'sm')}>
                Open ticket {created.ticketNumber}
              </Link>
              <div>
                <Button variant="ghost" size="sm" onClick={() => setCreated(null)}>
                  Send another message
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              {error ? <Alert tone="error">{error}</Alert> : null}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Your name" htmlFor="contact-name">
                  <Input id="contact-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                </Field>
                <Field label="Email address" htmlFor="contact-email">
                  <Input id="contact-email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="What is your message about?" htmlFor="contact-type">
                  <Select id="contact-type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                    <option value="contact">General question</option>
                    <option value="order">Order enquiry</option>
                    <option value="product">Product enquiry</option>
                    <option value="returns">Returns enquiry</option>
                  </Select>
                </Field>
                <Field label="Order number (optional)" htmlFor="contact-order">
                  <Input id="contact-order" placeholder="PH-100001" value={form.orderNumber} onChange={(e) => setForm({ ...form, orderNumber: e.target.value })} />
                </Field>
              </div>
              <Field label="Subject" htmlFor="contact-subject">
                <Input id="contact-subject" required minLength={3} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
              </Field>
              <Field label="Message" htmlFor="contact-message">
                <Textarea id="contact-message" required minLength={10} rows={6} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="Tell us how we can help." />
              </Field>
              <Button type="submit" loading={busy} size="lg">
                <Send className="h-4 w-4" aria-hidden="true" /> Send message
              </Button>
              <p className="text-xs text-muted">We use your details only to answer this request. Do not send full card numbers or passwords.</p>
            </form>
          )}
        </div>
        <aside className="space-y-4">
          <div className="card p-6 text-sm">
            <h2 className="font-heading text-lg font-semibold">Contact details</h2>
            {store?.phone || store?.email ? (
              <ul className="mt-3 space-y-2 text-charcoal/80">
                {store?.phone ? (
                  <li className="flex items-center gap-2">
                    <Phone className="h-4 w-4 text-forest" aria-hidden="true" /> <a className="hover:underline" href={`tel:${store.phone}`}>{store.phone}</a>
                  </li>
                ) : null}
                {store?.email ? (
                  <li className="flex items-center gap-2">
                    <Mail className="h-4 w-4 text-forest" aria-hidden="true" /> <a className="hover:underline" href={`mailto:${store.email}`}>{store.email}</a>
                  </li>
                ) : null}
              </ul>
            ) : (
              <p className="mt-2 text-muted">Phone and email have not been published yet. Use the form to reach the team.</p>
            )}
            {store?.supportHours ? <p className="mt-3 text-muted">Support hours: {store.supportHours}</p> : null}
            <p className="mt-4 text-muted">We do not have a walk-in shop. All orders are placed online and shipped.</p>
          </div>
          <div className="card p-6 text-sm">
            <h2 className="flex items-center gap-2 font-heading font-semibold">
              <MessageSquare className="h-4 w-4 text-forest" aria-hidden="true" /> Already have a ticket?
            </h2>
            <p className="mt-1.5 text-muted">Open the link from your confirmation (it includes your ticket number and email), or sign in to see your tickets in your account.</p>
            <Link to="/account?tab=support" className="mt-2 inline-block font-medium text-forest hover:underline">
              Go to support tickets →
            </Link>
          </div>
        </aside>
      </div>
    </>
  );
}

// ============================================================ FAQ
const FAQS = [
  { q: 'How do I place an order?', a: 'Add products to your cart, go to checkout, enter your contact and shipping details, and choose a delivery method. Your order is saved and stock is held for a short time while payment is confirmed.' },
  { q: 'When is my order marked as paid?', a: 'Only after the payment provider confirms the payment to our server. If card payment is not available, the order stays in Pending Payment and no money is taken. You can cancel it from the order page.' },
  { q: 'Which delivery options are available?', a: 'Checkout shows the options that are enabled and available for your address: home delivery, and local delivery for selected ZIP codes when the store offers it. Unavailable options are shown as "Not available".' },
  { q: 'How is sales tax calculated?', a: 'Sales tax uses the rate configured for your shipping jurisdiction (state, city or ZIP prefix). The rate and a note appear at checkout. If no rate is configured for your address yet, checkout says so clearly.' },
  { q: 'Can I collect my order from a shop?', a: 'No. Paw Haven is online-only. Every order is shipped or delivered to the address you enter at checkout. There is no shop counter or collection point.' },
  { q: 'How do returns work?', a: 'After delivery, sign in and open the order to request a return within 30 days. See the Returns & Refunds page for conditions and timelines.' },
  { q: 'How do loyalty points work?', a: 'When rewards are enabled, you earn points on eligible paid purchases. Points can be redeemed at checkout from the minimum threshold. Points earned on a refunded order are reversed. Points are not money and have no cash value.' },
  { q: 'What happens with recurring orders?', a: 'Recurring orders are reminder-based. We email you on the renewal date with a one-click reorder. You confirm payment at checkout each time, so no charge is made without your authorization. You can pause, resume or cancel from your account.' },
  { q: 'How do I track my order?', a: 'Use the Track an order page with your order number and the email used at checkout. The order page lists all recorded events. Tracking numbers appear when the store team adds them.' },
  { q: 'Do you provide veterinary advice?', a: 'No. Product information is general. Health and wellness products are not medicines and do not replace advice from your veterinarian.' },
];

export function FaqPage() {
  return (
    <>
      <Seo title="FAQ" description="Answers to common questions about ordering, payments, delivery, returns, loyalty points and recurring orders at Paw Haven Pet Store." />
      <PageHero eyebrow="Help centre" title="Frequently asked questions" description="Short, clear answers about how our store works." />
      <div className="container-x max-w-3xl py-10">
        <div className="space-y-3">
          {FAQS.map((f) => (
            <details key={f.q} className="card group p-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-heading text-base font-medium text-charcoal">
                {f.q}
                <span className="text-forest transition-transform group-open:rotate-45" aria-hidden="true">
                  +
                </span>
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-charcoal/80">{f.a}</p>
            </details>
          ))}
        </div>
        <div className="card mt-8 flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-heading text-lg font-semibold">Still have a question?</h2>
            <p className="mt-1 text-sm text-muted">Send us a message and we will reply by email.</p>
          </div>
          <Link to="/contact" className={buttonClass('primary')}>
            Contact us
          </Link>
        </div>
      </div>
    </>
  );
}

// ============================================================ SHIPPING
export function ShippingPage() {
  return (
    <>
      <Seo title="Shipping & Delivery" description="Paw Haven Pet Store shipping and delivery options: home delivery, local delivery, processing and tracking." />
      <PageHero eyebrow="Policies" title="Shipping & Delivery" description="How Paw Haven orders get from our packing team to you." />
      <Prose>
        <h2>Delivery options</h2>
        <ul>
          <li><strong>Home delivery</strong> — we ship to addresses in the United States. The shipping cost, and any free-delivery threshold, are calculated at checkout from the store's current settings.</li>
          <li><strong>Local delivery</strong> — when the store enables local delivery for selected ZIP codes, checkout shows it only for addresses in those ZIP codes.</li>
        </ul>
        <p>Paw Haven is an online-only shop. There is no pickup, collection point or walk-in counter.</p>
        <h2>Processing and delivery estimates</h2>
        <p>Delivery windows shown at checkout are estimates set by the store. They are not carrier guarantees. After payment is confirmed, your order moves to Processing, then Packed, Shipped, In Transit and Delivered as the team updates it.</p>
        <h2>Tracking</h2>
        <p>Open your order from your account or the Track an order page to see every recorded event and any tracking number added by the store. Live carrier scans and carrier delivery estimates appear only when a carrier integration is connected. We do not show invented tracking events.</p>
        <h2>Stock and order holds</h2>
        <p>Placing an order holds the stock for a limited time while payment is pending. If payment is not confirmed in time, the order is cancelled and the held stock is released. The stock count on the website is the only stock count we sell from.</p>
        <h2>Taxes</h2>
        <p>Sales tax is calculated from the rate the store has configured for your shipping jurisdiction. It is not a single fixed national or state rate. The tax rate and any note appear at checkout before you place your order.</p>
        <h2>Questions</h2>
        <p>Use the <Link to="/contact" className="font-medium text-forest hover:underline">contact form</Link> and include your order number so we can help faster.</p>
      </Prose>
    </>
  );
}

// ============================================================ RETURNS
export function ReturnsPage() {
  return (
    <>
      <Seo title="Returns & Refunds" description="Paw Haven Pet Store return and refund policy: 30-day return requests, how to submit a request, and refund timelines." />
      <PageHero eyebrow="Policies" title="Returns & Refunds" description="Simple, clear steps if something is not right with your order." />
      <Prose>
        <h2>Return window</h2>
        <p>You can request a return within 30 days of the delivery date. Sign in, open the order, and select <strong>Request a return</strong>. If you checked out as a guest, create an account with the same email so the order appears in your account.</p>
        <h2>Conditions</h2>
        <ul>
          <li>Items should be unused, in their original packaging, and with all included parts.</li>
          <li>For hygiene reasons, opened food, treats, litter, bedding and grooming items cannot be returned unless they arrived damaged or incorrect.</li>
          <li>If an item arrived damaged or you received the wrong product, contact us through the contact form with your order number. Do not use the item.</li>
          <li>The store team reviews each request and tells you the decision. Some items may not be eligible for return.</li>
        </ul>
        <h2>How a return is processed</h2>
        <ol className="space-y-1.5">
          <li>1. You submit a return request from the order page.</li>
          <li>2. The store team reviews it and updates the status (approved, denied, received).</li>
          <li>3. If approved, follow the return instructions in the store's reply and send the items as directed.</li>
          <li>4. When the return is accepted, the store issues a refund to the original payment method.</li>
        </ol>
        <h2>Refund timing</h2>
        <p>Refunds are recorded against the order, and you can see each refund in your account. Card refunds are sent to the payment provider and can take 5–10 business days to appear on your statement. Loyalty points earned on a fully refunded order are reversed.</p>
        <h2>Stock restocking</h2>
        <p>Returned stock is only added back to inventory after the store team confirms the items were received in sellable condition.</p>
      </Prose>
    </>
  );
}

// ============================================================ PRIVACY
export function PrivacyPage() {
  return (
    <>
      <Seo title="Privacy Policy" description="How Paw Haven Pet Store collects, uses, stores and protects personal information, including California privacy rights." />
      <PageHero eyebrow="Legal" title="Privacy Policy" description="How we handle personal information at Paw Haven Pet Store." />
      <Prose>
        <p><em>Last updated: {new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</em></p>
        <h2>Information we collect</h2>
        <ul>
          <li><strong>Account details</strong>: name, email address, phone number (if you give it), and a securely hashed password.</li>
          <li><strong>Order and delivery details</strong>: items, totals, shipping details, delivery instructions, and order history.</li>
          <li><strong>Pet profiles</strong>: pet name, category, breed, date of birth, optional photo link and preferences that you choose to add.</li>
          <li><strong>Support messages</strong>: the content of contact forms and ticket conversations.</li>
          <li><strong>Preferences</strong>: wishlist, saved addresses, notification settings and newsletter consent.</li>
          <li><strong>Technical data</strong>: security logs and rate-limit counters. We do not run advertising trackers.</li>
        </ul>
        <h2>How we use it</h2>
        <ul>
          <li>To create and manage your account and process orders, payments and deliveries.</li>
          <li>To provide order updates, receipts and support replies.</li>
          <li>To show product recommendations based on your pet profiles, purchases and browsing history, with the reason shown.</li>
          <li>To operate loyalty rewards and recurring-order reminders when enabled.</li>
          <li>To prevent fraud, abuse and unauthorized access.</li>
          <li>To send marketing email only when you have given consent. You can unsubscribe at any time.</li>
        </ul>
        <h2>Payments</h2>
        <p>Card payments are processed by Stripe, our payment provider. Paw Haven does not receive or store raw card numbers.</p>
        <h2>What is stored in your browser</h2>
        <p>We use browser storage to keep you signed in and to remember your cart between visits. We do not use third-party advertising cookies.</p>
        <h2>Sharing</h2>
        <p>We share information only with service providers needed to run the store (for example the payment provider, email delivery, and hosting), or when required by law. We do not sell personal information.</p>
        <h2>Retention</h2>
        <p>We keep account and order records while your account is active and as needed for tax, accounting and legal obligations. You can ask us to delete your account, and we will remove or de-identify personal details that we are not required to keep.</p>
        <h2>Your choices and California privacy rights</h2>
        <p>If you are a California resident, you have the right to know what personal information we collect, to request access or correction, to request deletion, and to opt out of the sale or sharing of personal information. We do not sell or share personal information for cross-context advertising. To make a request, contact us through the contact form. We will verify your request using your account and order details.</p>
        <h2>Children</h2>
        <p>Our store is not directed to children under 13, and we do not knowingly collect personal information from them.</p>
        <h2>Changes</h2>
        <p>We may update this policy. The updated date at the top shows when it changed.</p>
      </Prose>
    </>
  );
}

// ============================================================ TERMS
export function TermsPage() {
  return (
    <>
      <Seo title="Terms & Conditions" description="Terms and conditions for using the Paw Haven Pet Store website and placing orders." />
      <PageHero eyebrow="Legal" title="Terms & Conditions" description="The rules for using the Paw Haven website and buying from us." />
      <Prose>
        <p><em>Last updated: {new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</em></p>
        <h2>1. About these terms</h2>
        <p>These terms apply when you use the Paw Haven Pet Store website or buy products from us online. By placing an order you agree to these terms, our Privacy Policy and our Returns & Refunds policy.</p>
        <h2>2. Accounts</h2>
        <p>You are responsible for keeping your password private and for activity under your account. Tell us at once if you think someone else has access to your account. Staff accounts are provided by the store and have restricted permissions.</p>
        <h2>3. Products and availability</h2>
        <p>We describe products as accurately as possible. Stock counts on the website may change as other customers shop. Placing an order holds stock only until the payment window expires. If we cannot fulfill a paid order, we will contact you and refund it.</p>
        <h2>4. Prices and payment</h2>
        <p>All prices are in US dollars (USD). Sales tax is calculated from the rate configured for your shipping jurisdiction. We may correct pricing errors before an order is paid. Card payments are processed by our payment provider and an order is treated as paid only after the provider confirms it. We never store raw card details.</p>
        <h2>5. Delivery</h2>
        <p>Paw Haven is an online-only shop. All orders are shipped or delivered to the address you enter at checkout; there is no pickup or collection. Delivery options and costs shown at checkout depend on your address and the store's current settings. Delivery windows are estimates. Please check your order page for updates and any tracking number we add.</p>
        <h2>6. Cancellation and refunds</h2>
        <p>Unpaid orders can be cancelled from the order page. Paid orders are changed or refunded by the store team according to our Returns & Refunds policy. Refunds are made to the original payment method.</p>
        <h2>7. Loyalty rewards</h2>
        <p>Loyalty points are a store benefit, not money. They have no cash value, cannot be sold or transferred, and may be earned or redeemed only under the rules shown in your account. Points earned on a refunded order are reversed. The store may change reward rules with notice on this site.</p>
        <h2>8. Recurring order reminders</h2>
        <p>Recurring orders are reminders. We send an email on the renewal date so you can reorder. No charge is made without a new payment authorization from you. You can pause, resume or cancel from your account at any time.</p>
        <h2>9. Product information and pet care</h2>
        <p>Product descriptions and recommendations are general information. They are not veterinary or medical advice. Always read product labels and ask your veterinarian when you have health questions about your pet.</p>
        <h2>10. Acceptable use</h2>
        <p>Do not try to access other customers' accounts or data, disrupt the site, probe our systems, scrape content for competing services, or use our service for anything unlawful.</p>
        <h2>11. Limitation of liability</h2>
        <p>To the extent permitted by law, Paw Haven is not liable for indirect or consequential losses. Nothing in these terms limits rights that cannot be limited by law.</p>
        <h2>12. Governing law</h2>
        <p>These terms are governed by the laws of the State of California, United States, without regard to its conflict of law rules.</p>
        <h2>13. Contact</h2>
        <p>Questions about these terms? Use the contact form on our website.</p>
      </Prose>
    </>
  );
}

// ============================================================ COOKIE PREFERENCES
type CookiePrefs = { analytics: boolean; marketing: boolean };
const COOKIE_KEY = 'pawhaven.cookie-preferences';

function readCookiePrefs(): CookiePrefs {
  try {
    const raw = localStorage.getItem(COOKIE_KEY);
    if (!raw) return { analytics: false, marketing: false };
    const parsed = JSON.parse(raw) as Partial<CookiePrefs>;
    return { analytics: !!parsed.analytics, marketing: !!parsed.marketing };
  } catch {
    return { analytics: false, marketing: false };
  }
}

export function CookiePreferencesPage() {
  const [prefs, setPrefs] = useState<CookiePrefs>(readCookiePrefs);
  const [saved, setSaved] = useState(false);

  function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      localStorage.setItem(COOKIE_KEY, JSON.stringify(prefs));
      setSaved(true);
    } catch {
      setSaved(false);
    }
  }

  return (
    <>
      <Seo title="Cookie Preferences" description="Choose which optional cookies and browser storage Paw Haven may use. Essential storage keeps you signed in and keeps your cart." />
      <PageHero eyebrow="Your choices" title="Cookie preferences" description="You decide which optional browser storage we may use. Essential storage is always on because the shop cannot work without it." />
      <Prose>
        <h2>Essential storage (always on)</h2>
        <p>We keep your sign-in session and your cart in browser storage. These are needed to place an order and to keep you signed in. They do not track you on other websites.</p>
        <h2>Optional storage</h2>
        <form onSubmit={save} className="card space-y-4 p-5">
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-forest" checked readOnly disabled />
            <span><strong>Essential</strong> — sign-in session and cart. Always on.</span>
          </label>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-forest" checked={prefs.analytics} onChange={(e) => { setPrefs({ ...prefs, analytics: e.target.checked }); setSaved(false); }} />
            <span><strong>Analytics</strong> — allow measurement of page use to improve the shop. Off by default.</span>
          </label>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-forest" checked={prefs.marketing} onChange={(e) => { setPrefs({ ...prefs, marketing: e.target.checked }); setSaved(false); }} />
            <span><strong>Marketing</strong> — allow marketing measurement and offers. Off by default.</span>
          </label>
          <Button type="submit">Save preferences</Button>
          {saved ? <Alert tone="success">Your cookie preferences were saved in this browser.</Alert> : null}
          <p className="text-xs text-muted">The shop currently sets no analytics or marketing cookies. Your choice is saved and will apply when such tools are added.</p>
        </form>
        <h2>More information</h2>
        <p>The <Link to="/privacy" className="font-medium text-forest hover:underline">Privacy Policy</Link> explains what we collect and how we use it.</p>
      </Prose>
    </>
  );
}

// ============================================================ SUPPORT TICKET
export function SupportTicketPage() {
  const { ticketNumber } = useParams();
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState(searchParams.get('email') || '');
  const [appliedEmail, setAppliedEmail] = useState(searchParams.get('email') || '');
  const [reply, setReply] = useState('');
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['ticket', ticketNumber, appliedEmail],
    queryFn: () =>
      api<{ ticket: { ticketNumber: string; name: string; email: string; type: string; orderNumber: string | null; subject: string; status: string; createdAt: string }; messages: { sender: string; message: string; createdAt: string }[] }>(
        `/api/support/tickets/${ticketNumber}${appliedEmail ? `?email=${encodeURIComponent(appliedEmail)}` : ''}`,
      ),
    enabled: !!ticketNumber,
    retry: false,
  });

  useEffect(() => {
    document.title = `Support ticket ${ticketNumber || ''} | Paw Haven`;
  }, [ticketNumber]);

  const needsEmail = !!error && !data;

  async function sendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!reply.trim()) return;
    setBusy(true);
    setMessage(null);
    try {
      await api(`/api/support/tickets/${ticketNumber}/messages`, { method: 'POST', body: { message: reply, email: appliedEmail || undefined } });
      setReply('');
      setMessage({ tone: 'success', text: 'Your reply was sent.' });
      await refetch();
    } catch (err) {
      setMessage({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  if (isLoading) return <LoadingBlock />;

  if (needsEmail || !data) {
    return (
      <>
        <Seo title="Support Ticket" noindex />
        <div className="container-x py-16">
          <div className="mx-auto max-w-md">
            <EmptyState title="View your support ticket" description="Enter the email address you used when you sent the message." />
            <form
              className="card mt-4 space-y-4 p-6"
              onSubmit={(e) => {
                e.preventDefault();
                setAppliedEmail(email.trim().toLowerCase());
              }}
            >
              <Field label="Email address" htmlFor="ticket-email">
                <Input id="ticket-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </Field>
              <Button type="submit" className="w-full">
                Open ticket {ticketNumber}
              </Button>
              {error && errorMessage(error) ? <p className="text-xs text-muted">If this ticket belongs to your account, signing in lets you open it from the dashboard.</p> : null}
            </form>
          </div>
        </div>
      </>
    );
  }

  const ticket = data.ticket;
  return (
    <>
      <Seo title={`Support Ticket ${ticket.ticketNumber}`} noindex />
      <div className="container-x max-w-3xl py-10">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-orange-dark">Support ticket {ticket.ticketNumber}</p>
            <h1 className="mt-1 font-heading text-2xl font-semibold">{ticket.subject}</h1>
            <p className="mt-1 text-sm text-muted">
              Opened {formatDate(ticket.createdAt, true)} · {ticket.orderNumber ? `Order ${ticket.orderNumber} · ` : ''}Status: <span className="font-medium text-charcoal capitalize">{ticket.status}</span>
            </p>
          </div>
          <Link to="/contact" className={buttonClass('outline', 'sm')}>
            New message
          </Link>
        </div>

        <div className="mt-6 space-y-3">
          {data.messages.map((m, i) => (
            <div key={i} className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm ${m.sender === 'staff' ? 'bg-sage text-charcoal' : 'ml-auto bg-forest text-cream'}`}>
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide opacity-70">{m.sender === 'staff' ? 'Paw Haven team' : 'You'}</p>
              <p className="whitespace-pre-line leading-relaxed">{m.message}</p>
              <p className="mt-1.5 text-[11px] opacity-60">{formatDate(m.createdAt, true)}</p>
            </div>
          ))}
        </div>

        <form onSubmit={sendReply} className="card mt-6 space-y-3 p-5">
          {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
          <Field label="Reply to this ticket" htmlFor="ticket-reply">
            <Textarea id="ticket-reply" required value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Write your reply..." />
          </Field>
          <Button type="submit" loading={busy}>
            <Send className="h-4 w-4" aria-hidden="true" /> Send reply
          </Button>
        </form>
      </div>
    </>
  );
}

export type { PublicSettings };
