import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Facebook, Instagram, Mail, PawPrint, Phone, Send } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import type { PublicSettings } from '../lib/types';
import { Alert, Button, Input } from './ui';

export function Footer({ settings }: { settings?: PublicSettings }) {
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);
  const [sending, setSending] = useState(false);

  async function subscribe(e: React.FormEvent) {
    e.preventDefault();
    setState(null);
    if (!consent) {
      setState({ tone: 'error', message: 'Please tick the consent box to subscribe.' });
      return;
    }
    setSending(true);
    try {
      const res = await api<{ message: string }>('/api/newsletter', { method: 'POST', body: { email, consent: true }, auth: false });
      setState({ tone: 'success', message: res.message });
      setEmail('');
      setConsent(false);
    } catch (err) {
      setState({ tone: 'error', message: errorMessage(err) });
    } finally {
      setSending(false);
    }
  }

  const store = settings?.store;
  const social = settings?.seo?.social;

  return (
    <footer className="mt-20 bg-forest text-cream/90">
      <div className="container-x grid gap-10 py-14 md:grid-cols-2 lg:grid-cols-5">
        <div className="lg:col-span-2">
          <Link to="/" className="flex items-center gap-2.5 text-cream">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-cream text-forest">
              <PawPrint className="h-6 w-6" aria-hidden="true" />
            </span>
            <span className="font-heading text-xl font-semibold">Paw Haven Pet Store</span>
          </Link>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-cream/75">
            Food, toys, accessories and everyday essentials for dogs, cats, birds, fish and small pets. We are an online-only shop: every order is shipped to your address.
          </p>
          <div className="mt-5 space-y-2 text-sm text-cream/80">
            {store?.phone ? (
              <p className="flex items-center gap-2">
                <Phone className="h-4 w-4 text-orange" aria-hidden="true" />
                <a href={`tel:${store.phone}`} className="hover:underline">
                  {store.phone}
                </a>
              </p>
            ) : null}
            {store?.email ? (
              <p className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-orange" aria-hidden="true" />
                <a href={`mailto:${store.email}`} className="hover:underline">
                  {store.email}
                </a>
              </p>
            ) : null}
            {!store?.phone && !store?.email ? <p className="text-cream/60">Contact details are not published yet.</p> : null}
          </div>
          {social && (social.instagram || social.facebook || social.x || social.yelp) ? (
            <div className="mt-5 flex gap-3">
              {social.instagram ? (
                <a href={social.instagram} target="_blank" rel="noreferrer noopener" aria-label="Instagram" className="rounded-full bg-cream/10 p-2 hover:bg-cream/20">
                  <Instagram className="h-4 w-4" aria-hidden="true" />
                </a>
              ) : null}
              {social.facebook ? (
                <a href={social.facebook} target="_blank" rel="noreferrer noopener" aria-label="Facebook" className="rounded-full bg-cream/10 p-2 hover:bg-cream/20">
                  <Facebook className="h-4 w-4" aria-hidden="true" />
                </a>
              ) : null}
            </div>
          ) : null}
        </div>

        <div>
          <h3 className="font-heading text-sm font-semibold uppercase tracking-wider text-orange">Shop</h3>
          <ul className="mt-4 space-y-2 text-sm">
            <li><Link to="/shop" className="hover:text-white hover:underline">Shop All Products</Link></li>
            <li><Link to="/category/dogs" className="hover:text-white hover:underline">Dogs</Link></li>
            <li><Link to="/category/cats" className="hover:text-white hover:underline">Cats</Link></li>
            <li><Link to="/category/birds" className="hover:text-white hover:underline">Birds</Link></li>
            <li><Link to="/category/fish" className="hover:text-white hover:underline">Fish &amp; Aquatic Pets</Link></li>
            <li><Link to="/category/small-pets" className="hover:text-white hover:underline">Small Pets</Link></li>
            <li><Link to="/category/pet-food" className="hover:text-white hover:underline">Pet Food</Link></li>
            <li><Link to="/category/toys-accessories" className="hover:text-white hover:underline">Toys &amp; Accessories</Link></li>
            <li><Link to="/category/grooming-hygiene" className="hover:text-white hover:underline">Grooming &amp; Hygiene</Link></li>
            <li><Link to="/category/health-wellness" className="hover:text-white hover:underline">Health &amp; Wellness</Link></li>
          </ul>
        </div>

        <div>
          <h3 className="font-heading text-sm font-semibold uppercase tracking-wider text-orange">Support</h3>
          <ul className="mt-4 space-y-2 text-sm">
            <li><Link to="/contact" className="hover:text-white hover:underline">Contact Us</Link></li>
            <li><Link to="/faq" className="hover:text-white hover:underline">FAQ</Link></li>
            <li><Link to="/order" className="hover:text-white hover:underline">Order Tracking</Link></li>
            <li><Link to="/shipping" className="hover:text-white hover:underline">Shipping &amp; Delivery</Link></li>
            <li><Link to="/returns" className="hover:text-white hover:underline">Returns &amp; Refunds</Link></li>
            <li><Link to="/account?tab=support" className="hover:text-white hover:underline">Support Tickets</Link></li>
          </ul>
          <h3 className="mt-8 font-heading text-sm font-semibold uppercase tracking-wider text-orange">Company</h3>
          <ul className="mt-4 space-y-2 text-sm">
            <li><Link to="/about" className="hover:text-white hover:underline">About Us</Link></li>
            <li><Link to="/privacy" className="hover:text-white hover:underline">Privacy Policy</Link></li>
            <li><Link to="/cookies" className="hover:text-white hover:underline">Cookie Preferences</Link></li>
            <li><Link to="/terms" className="hover:text-white hover:underline">Terms &amp; Conditions</Link></li>
          </ul>
        </div>

        <div>
          <h3 className="font-heading text-sm font-semibold uppercase tracking-wider text-orange">Newsletter</h3>
          <p className="mt-4 text-sm text-cream/75">Join our list for product news and offers. We only send email when you say yes.</p>
          <form onSubmit={subscribe} className="mt-4 space-y-3">
            <label htmlFor="footer-newsletter-email" className="sr-only">
              Email address
            </label>
            <Input id="footer-newsletter-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className="border-cream/20 bg-cream/10 text-cream placeholder:text-cream/40" />
            <label className="flex items-start gap-2 text-xs text-cream/75">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-cream/40 accent-orange" />
              <span>I agree to receive emails from Paw Haven Pet Store. I can unsubscribe at any time.</span>
            </label>
            <Button type="submit" variant="secondary" size="sm" loading={sending} className="w-full">
              {sending ? 'Subscribing...' : 'Subscribe'} {!sending ? <Send className="h-3.5 w-3.5" aria-hidden="true" /> : null}
            </Button>
            {state ? (
              <Alert tone={state.tone} className="border-cream/20 bg-cream/10 text-cream">
                <span className="flex items-center gap-1.5">
                  {state.tone === 'success' ? <Check className="h-4 w-4" aria-hidden="true" /> : null}
                  {state.message}
                </span>
              </Alert>
            ) : null}
          </form>
        </div>
      </div>

      {settings?.catalog?.demoNotice ? (
        <div className="border-t border-cream/10">
          <div className="container-x py-3 text-xs text-cream/70">
            <strong className="font-semibold text-cream/90">Notice:</strong> {settings.catalog.demoNotice}
          </div>
        </div>
      ) : null}

      <div className="border-t border-cream/10">
        <div className="container-x flex flex-col items-center justify-between gap-2 py-5 text-xs text-cream/60 sm:flex-row">
          <p>© {new Date().getFullYear()} Paw Haven Pet Store. All prices are in US dollars (USD).</p>
          <p>California, United States</p>
        </div>
      </div>
    </footer>
  );
}
