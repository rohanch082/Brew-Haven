import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Logo } from '../components/ui/Logo';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ApiError, getErrorMessage } from '../lib/api';
import { usePublicSettings } from '../context/SettingsContext';
import type { AuthUser } from '../types';

const PORTAL_IMAGE =
  'https://images.unsplash.com/photo-1554118811-1e0d58224f24?auto=format&fit=crop&w=1600&q=85';

function destinationFor(user: AuthUser, next: string | null): string {
  if (next && next.startsWith('/') && !next.startsWith('//')) {
    if (next.startsWith('/admin') && user.role !== 'ADMIN') return '/staff';
    return next;
  }
  return user.role === 'ADMIN' ? '/admin' : '/staff';
}

export default function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextParam = searchParams.get('next');
  const { user, loading: authLoading, login } = useAuth();
  const { settings } = usePublicSettings();
  const toast = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const isLocalHost = typeof window !== 'undefined' && ['localhost', '127.0.0.1'].includes(window.location.hostname);

  useEffect(() => {
    if (!authLoading && user) {
      navigate(destinationFor(user, nextParam), { replace: true });
    }
  }, [authLoading, user, nextParam, navigate]);

  const validate = () => {
    const next: { email?: string; password?: string } = {};
    if (!email.trim()) next.email = 'Email is required.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = 'Enter a valid email address.';
    if (!password) next.password = 'Password is required.';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    if (!validate() || submitting) return;
    setSubmitting(true);
    try {
      const loggedIn = await login(email.trim(), password);
      toast.success(`Welcome back, ${loggedIn.name.split(' ')[0]}`, loggedIn.role === 'ADMIN' ? 'Opening your cafe dashboard.' : 'Opening the live order screen.');
      navigate(destinationFor(loggedIn, nextParam), { replace: true });
    } catch (error) {
      const message = error instanceof ApiError ? error.message : getErrorMessage(error);
      setFormError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (role: 'admin' | 'staff') => {
    setEmail(role === 'admin' ? 'admin@brewhaven.cafe' : 'staff@brewhaven.cafe');
    setPassword(role === 'admin' ? 'Admin@1234' : 'Staff@1234');
    setErrors({});
    setFormError(null);
  };

  return (
    <div className="min-h-[100dvh] bg-porcelain lg:grid lg:grid-cols-[1.05fr_0.95fr]">
      <aside className="relative hidden overflow-hidden bg-espresso-950 text-porcelain lg:flex lg:flex-col lg:justify-between lg:p-10 xl:p-12">
        <img
          src={PORTAL_IMAGE}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full object-cover"
          onError={(event) => {
            event.currentTarget.style.display = 'none';
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-br from-espresso-950/95 via-espresso-950/80 to-espresso-900/50" />
        <div className="absolute inset-0 bg-gradient-to-t from-espresso-950 via-transparent to-espresso-950/40" />
        <div className="pointer-events-none absolute -right-16 top-1/4 h-72 w-72 rounded-full bg-caramel/20 blur-3xl" />

        <div className="relative">
          <Logo onDark to="/" cafeName={settings?.cafeName} tagline={settings?.tagline} imageUrl={settings?.logoUrl} />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
          className="relative max-w-lg"
        >
          <p className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.2em] text-caramel-100 backdrop-blur">
            <Sparkles className="h-3.5 w-3.5 text-caramel-300" /> Team Portal
          </p>
          <h1 className="mt-5 font-display text-[46px] font-bold leading-[1.02] tracking-[-0.025em] text-porcelain xl:text-[54px]">
            Where great mornings <span className="italic text-caramel-300">are made.</span>
          </h1>
          <p className="mt-4 text-[15px] leading-relaxed text-porcelain/70">
            One calm place for live orders, the menu, tables, payments and the little details that make every guest feel
            looked after.
          </p>
          <ul className="mt-7 space-y-3 text-sm text-porcelain/75">
            {[
              'New orders appear the moment they are confirmed',
              'Menu, stock, tables and QR codes in one place',
              'Payments verified securely before the kitchen starts',
            ].map((line) => (
              <li key={line} className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-caramel/25 text-caramel-200">
                  <Check className="h-3 w-3" strokeWidth={3} />
                </span>
                {line}
              </li>
            ))}
          </ul>
        </motion.div>

        <div className="relative flex items-center gap-2 text-xs text-porcelain/45">
          <ShieldCheck className="h-4 w-4 text-caramel-300" />
          Protected by role-based access and secure session cookies
        </div>
      </aside>

      <main className="flex min-h-[100dvh] flex-col bg-warm-radial">
        <div className="flex items-center justify-between px-5 pt-5 sm:px-8 lg:justify-end">
          <div className="lg:hidden">
            <Logo cafeName={settings?.cafeName} tagline={settings?.tagline} imageUrl={settings?.logoUrl} compact />
          </div>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-full border border-espresso/10 bg-white/70 px-3.5 py-2 text-xs font-semibold text-espresso transition hover:border-caramel/60 hover:bg-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Customer site
          </Link>
        </div>

        <div className="flex flex-1 items-center justify-center px-5 py-8 sm:px-8">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-[430px]"
          >
            <p className="eyebrow">Staff & Admin</p>
            <h2 className="mt-2 font-display text-[40px] font-bold leading-[1.03] tracking-[-0.02em] text-espresso">
              Welcome back.
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-coffee/55">
              Sign in with your team account to manage live orders and keep the cafe running smoothly.
            </p>

            {formError ? (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                className="mt-5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
                role="alert"
              >
                {formError}
              </motion.div>
            ) : null}

            <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4" autoComplete="on">
              <div>
                <label htmlFor="login-email" className="field-label">
                  Email address
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-4 top-1/2 h-[17px] w-[17px] -translate-y-1/2 text-coffee/40" />
                  <input
                    id="login-email"
                    type="email"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      if (errors.email) setErrors((previous) => ({ ...previous, email: undefined }));
                      setFormError(null);
                    }}
                    autoComplete="username"
                    placeholder="you@brewhaven.cafe"
                    className={`field-input h-[52px] pl-11 ${errors.email ? 'border-tomato/70' : ''}`}
                    aria-invalid={Boolean(errors.email)}
                  />
                </div>
                {errors.email ? <p className="mt-1.5 text-xs font-medium text-tomato">{errors.email}</p> : null}
              </div>

              <div>
                <label htmlFor="login-password" className="field-label">
                  Password
                </label>
                <div className="relative">
                  <LockKeyhole className="pointer-events-none absolute left-4 top-1/2 h-[17px] w-[17px] -translate-y-1/2 text-coffee/40" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      if (errors.password) setErrors((previous) => ({ ...previous, password: undefined }));
                      setFormError(null);
                    }}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    className={`field-input h-[52px] pl-11 pr-12 ${errors.password ? 'border-tomato/70' : ''}`}
                    aria-invalid={Boolean(errors.password)}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    className="absolute right-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xl text-coffee/45 transition hover:bg-espresso/5 hover:text-espresso"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-[17px] w-[17px]" /> : <Eye className="h-[17px] w-[17px]" />}
                  </button>
                </div>
                {errors.password ? <p className="mt-1.5 text-xs font-medium text-tomato">{errors.password}</p> : null}
              </div>

              <Button
                type="submit"
                size="lg"
                fullWidth
                loading={submitting}
                rightIcon={<ArrowRight className="h-4 w-4" />}
                className="mt-1"
              >
                {submitting ? 'Signing in…' : 'Sign In'}
              </Button>
            </form>

            {isLocalHost ? (
              <div className="mt-6 rounded-2xl border border-dashed border-espresso/15 bg-white/60 p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-coffee/45">Demo access · local only</p>
                  <span className="rounded-full bg-caramel-50 px-2 py-0.5 text-[10px] font-semibold text-caramel-700">Dev</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-coffee/50">
                  Seeded accounts for trying both dashboards. These helpers are hidden outside localhost.
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => fillDemo('admin')}
                    className="rounded-xl border border-espresso/10 bg-white px-3 py-2.5 text-left transition hover:border-caramel/60"
                  >
                    <span className="block text-xs font-bold text-espresso">Admin</span>
                    <span className="mt-0.5 block truncate text-[10.5px] text-coffee/45">admin@brewhaven.cafe</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fillDemo('staff')}
                    className="rounded-xl border border-espresso/10 bg-white px-3 py-2.5 text-left transition hover:border-caramel/60"
                  >
                    <span className="block text-xs font-bold text-espresso">Staff</span>
                    <span className="mt-0.5 block truncate text-[10.5px] text-coffee/45">staff@brewhaven.cafe</span>
                  </button>
                </div>
              </div>
            ) : null}

            <p className="mt-6 text-center text-xs leading-relaxed text-coffee/45">
              Just here for coffee?{' '}
              <Link to="/order" className="font-semibold text-espresso underline underline-offset-4">
                Order without signing in
              </Link>
            </p>
          </motion.div>
        </div>
      </main>
    </div>
  );
}
