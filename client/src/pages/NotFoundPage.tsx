import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Coffee, Compass, UtensilsCrossed } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Logo } from '../components/ui/Logo';
import { useAuth } from '../context/AuthContext';
import { usePublicSettings } from '../context/SettingsContext';

export default function NotFoundPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { settings } = usePublicSettings();

  const dashboardPath = user?.role === 'ADMIN' ? '/admin' : user ? '/staff' : '/login';

  return (
    <div className="relative flex min-h-[100dvh] flex-col overflow-hidden bg-warm-radial">
      <div className="pointer-events-none absolute -left-24 top-10 h-72 w-72 rounded-full bg-caramel/10 blur-3xl" />
      <div className="pointer-events-none absolute -right-16 bottom-0 h-80 w-80 rounded-full bg-espresso/10 blur-3xl" />

      <header className="container-page relative flex h-[76px] items-center justify-between">
        <Logo cafeName={settings?.cafeName} tagline={settings?.tagline} imageUrl={settings?.logoUrl} compact />
        <Link
          to={dashboardPath}
          className="inline-flex items-center gap-1.5 rounded-full border border-espresso/10 bg-white/70 px-4 py-2 text-xs font-semibold text-espresso transition hover:border-caramel/60 hover:bg-white"
        >
          {user ? 'Open dashboard' : 'Team sign in'} <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </header>

      <main className="container-page relative flex flex-1 items-center justify-center py-10">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-xl text-center"
        >
          <div className="relative mx-auto flex h-24 w-24 items-center justify-center rounded-[28px] bg-espresso text-cream shadow-lift">
            <Coffee className="h-10 w-10" strokeWidth={1.5} />
            <span className="absolute -right-2 -top-2 flex h-8 w-8 items-center justify-center rounded-full bg-caramel text-espresso-950 shadow-soft">
              <Compass className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-7 font-display text-[76px] font-bold leading-none tracking-[-0.04em] text-espresso sm:text-[96px]">404</p>
          <h1 className="mt-3 font-display text-[32px] font-bold leading-tight tracking-[-0.02em] text-espresso sm:text-[40px]">
            This page slipped off the <span className="italic text-caramel-600">saucer.</span>
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-coffee/55">
            The link may be old, or the page may have moved. Let’s get you back to something good.
          </p>
          <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button size="lg" onClick={() => navigate('/order')} leftIcon={<UtensilsCrossed className="h-4 w-4" />} rightIcon={<ArrowRight className="h-4 w-4" />}>
              Start an order
            </Button>
            <Button size="lg" variant="secondary" onClick={() => navigate('/')} leftIcon={<ArrowLeft className="h-4 w-4" />}>
              Back to home
            </Button>
          </div>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-xs text-coffee/45">
            <Link to="/menu" className="font-semibold text-espresso underline underline-offset-4">
              Browse the menu
            </Link>
            <span className="hidden h-1 w-1 rounded-full bg-coffee/20 sm:block" />
            <Link to="/login" className="font-semibold text-espresso underline underline-offset-4">
              Staff &amp; admin sign in
            </Link>
          </div>
        </motion.div>
      </main>

      <footer className="container-page relative pb-6 text-center text-[11px] text-coffee/35">
        {settings?.cafeName ?? 'Brew Haven'} · {settings?.address ?? 'Good coffee, great moments.'}
      </footer>
    </div>
  );
}
