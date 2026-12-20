import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, KeyRound, Lock, MailCheck, PawPrint } from 'lucide-react';
import { Seo } from '../components/Seo';
import { Alert, Button, Field, Input } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { api, errorMessage } from '../lib/api';

function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="container-x flex justify-center py-14">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-forest text-cream">
            <PawPrint className="h-7 w-7" aria-hidden="true" />
          </span>
          <h1 className="font-heading text-2xl font-semibold tracking-tight text-charcoal">{title}</h1>
          {subtitle ? <p className="mt-1.5 text-sm text-muted">{subtitle}</p> : null}
        </div>
        <div className="card p-6 sm:p-8">{children}</div>
      </div>
    </div>
  );
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next') || '/account';
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(form.email.trim(), form.password);
      navigate(next.startsWith('/') ? next : '/account', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Seo title="Sign In" description="Sign in to your Paw Haven account to manage orders, pet profiles, wishlist and rewards." />
      <AuthShell title="Welcome back" subtitle="Sign in to manage your orders, pet profiles, wishlist and rewards.">
        <form onSubmit={submit} className="space-y-4" noValidate>
          {error ? <Alert tone="error">{error}</Alert> : null}
          <Field label="Email address" htmlFor="login-email">
            <Input id="login-email" type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label="Password" htmlFor="login-password">
            <Input id="login-password" type="password" autoComplete="current-password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </Field>
          <div className="text-right">
            <Link to="/forgot-password" className="text-xs font-medium text-forest hover:underline">
              Forgot your password?
            </Link>
          </div>
          <Button type="submit" loading={busy} className="w-full" size="lg">
            Sign in
          </Button>
          <p className="text-center text-sm text-muted">
            New to Paw Haven?{' '}
            <Link to="/register" className="font-medium text-forest hover:underline">
              Create an account
            </Link>
          </p>
        </form>
      </AuthShell>
    </>
  );
}

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next') || '/account';
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirm) {
      setError('The passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await register(form.name.trim(), form.email.trim(), form.password);
      navigate(next.startsWith('/') ? next : '/account', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Seo title="Create Account" description="Create a Paw Haven account for faster checkout, order tracking, wishlists, pet profiles and rewards." />
      <AuthShell title="Create your account" subtitle="Faster checkout, order tracking, wishlist, pet profiles and rewards.">
        <form onSubmit={submit} className="space-y-4" noValidate>
          {error ? <Alert tone="error">{error}</Alert> : null}
          <Field label="Full name" htmlFor="reg-name">
            <Input id="reg-name" autoComplete="name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="Email address" htmlFor="reg-email">
            <Input id="reg-email" type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label="Password" htmlFor="reg-password" hint="At least 8 characters, including a letter and a number.">
            <Input id="reg-password" type="password" autoComplete="new-password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </Field>
          <Field label="Confirm password" htmlFor="reg-confirm">
            <Input id="reg-confirm" type="password" autoComplete="new-password" required value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} />
          </Field>
          <Button type="submit" loading={busy} className="w-full" size="lg">
            Create account
          </Button>
          <p className="text-center text-xs text-muted">
            By creating an account you agree to our <Link to="/terms" className="font-medium text-forest hover:underline">Terms</Link> and{' '}
            <Link to="/privacy" className="font-medium text-forest hover:underline">Privacy Policy</Link>.
          </p>
          <p className="text-center text-sm text-muted">
            Already have an account?{' '}
            <Link to="/login" className="font-medium text-forest hover:underline">
              Sign in
            </Link>
          </p>
        </form>
      </AuthShell>
    </>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api('/api/auth/forgot-password', { method: 'POST', body: { email: email.trim() }, auth: false });
      setSent(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Seo title="Forgot Password" noindex />
      <AuthShell title="Reset your password" subtitle="Enter your account email and we will send a reset link if an account exists.">
        {sent ? (
          <div className="space-y-4 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-forest" aria-hidden="true" />
            <p className="text-sm text-charcoal">If an account exists for that email, a password reset link has been sent. The link is valid for 1 hour.</p>
            <p className="text-xs text-muted">Email delivery depends on the store's email provider. If no email arrives, contact the store through the contact page.</p>
            <Link to="/login" className="inline-block text-sm font-medium text-forest hover:underline">
              Back to sign in
            </Link>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4" noValidate>
            {error ? <Alert tone="error">{error}</Alert> : null}
            <Field label="Email address" htmlFor="forgot-email">
              <Input id="forgot-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Button type="submit" loading={busy} className="w-full" size="lg">
              <KeyRound className="h-4 w-4" aria-hidden="true" /> Send reset link
            </Button>
            <p className="text-center text-sm text-muted">
              <Link to="/login" className="font-medium text-forest hover:underline">
                Back to sign in
              </Link>
            </p>
          </form>
        )}
      </AuthShell>
    </>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [form, setForm] = useState({ password: '', confirm: '' });
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirm) {
      setError('The passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await api('/api/auth/reset-password', { method: 'POST', body: { token, password: form.password }, auth: false });
      setDone(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Seo title="Choose a New Password" noindex />
      <AuthShell title="Choose a new password" subtitle="Your new password must be at least 8 characters and include a letter and a number.">
        {!token ? (
          <Alert tone="error">This reset link is incomplete. Request a new one from the forgot password page.</Alert>
        ) : done ? (
          <div className="space-y-4 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-forest" aria-hidden="true" />
            <p className="text-sm">Your password was updated. You can now sign in with your new password.</p>
            <Link to="/login" className="font-medium text-forest hover:underline">
              Sign in
            </Link>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4" noValidate>
            {error ? <Alert tone="error">{error}</Alert> : null}
            <Field label="New password" htmlFor="reset-password">
              <Input id="reset-password" type="password" autoComplete="new-password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </Field>
            <Field label="Confirm new password" htmlFor="reset-confirm">
              <Input id="reset-confirm" type="password" autoComplete="new-password" required value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} />
            </Field>
            <Button type="submit" loading={busy} className="w-full" size="lg">
              <Lock className="h-4 w-4" aria-hidden="true" /> Update password
            </Button>
          </form>
        )}
      </AuthShell>
    </>
  );
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [status, setStatus] = useState<'loading' | 'ok' | 'error'>('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setMessage('This verification link is incomplete.');
      return;
    }
    api<{ message: string }>('/api/auth/verify-email', { method: 'POST', body: { token }, auth: false })
      .then((res) => {
        setStatus('ok');
        setMessage(res.message);
      })
      .catch((err) => {
        setStatus('error');
        setMessage(errorMessage(err));
      });
  }, [token]);

  return (
    <>
      <Seo title="Verify Email" noindex />
      <AuthShell title="Email verification">
        <div className="space-y-4 text-center">
          {status === 'loading' ? <p className="text-sm text-muted">Checking your verification link...</p> : null}
          {status === 'ok' ? (
            <>
              <MailCheck className="mx-auto h-10 w-10 text-forest" aria-hidden="true" />
              <p className="text-sm">{message}</p>
              <Link to="/account" className="font-medium text-forest hover:underline">
                Go to your account
              </Link>
            </>
          ) : null}
          {status === 'error' ? (
            <>
              <Alert tone="error">{message}</Alert>
              <p className="text-xs text-muted">Sign in and request a new verification email from your account dashboard.</p>
              <Link to="/login" className="font-medium text-forest hover:underline">
                Sign in
              </Link>
            </>
          ) : null}
        </div>
      </AuthShell>
    </>
  );
}
