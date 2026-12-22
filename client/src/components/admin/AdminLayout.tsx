import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart3,
  ClipboardList,
  CreditCard,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Menu as MenuIcon,
  QrCode,
  Settings,
  Tags,
  TicketPercent,
  Users,
  UtensilsCrossed,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { usePublicSettings } from '../../context/SettingsContext';
import { useToast } from '../../context/ToastContext';
import { cn, getInitials } from '../../lib/format';
import { Logo } from '../ui/Logo';

interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  end?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', to: '/admin', icon: LayoutDashboard, end: true },
  { label: 'Orders', to: '/admin/orders', icon: ClipboardList },
  { label: 'Menu', to: '/admin/menu', icon: UtensilsCrossed },
  { label: 'Categories', to: '/admin/categories', icon: Tags },
  { label: 'Tables & QR', to: '/admin/tables', icon: QrCode },
  { label: 'Payments', to: '/admin/payments', icon: CreditCard },
  { label: 'Reports', to: '/admin/reports', icon: BarChart3 },
  { label: 'Staff', to: '/admin/staff', icon: Users },
  { label: 'Coupons', to: '/admin/coupons', icon: TicketPercent },
  { label: 'Settings', to: '/admin/settings', icon: Settings },
];

const SECTION_TITLES: Record<string, string> = {
  '/admin': 'Dashboard',
  '/admin/orders': 'Orders',
  '/admin/menu': 'Menu management',
  '/admin/categories': 'Categories',
  '/admin/tables': 'Tables & QR codes',
  '/admin/payments': 'Payments',
  '/admin/reports': 'Reports & analytics',
  '/admin/staff': 'Staff management',
  '/admin/coupons': 'Coupons',
  '/admin/settings': 'Cafe settings',
};

function SidebarContent({ onNavigate, onLogout }: { onNavigate?: () => void; onLogout: () => void }) {
  const { user } = useAuth();
  const { settings } = usePublicSettings();
  return (
    <div className="flex h-full flex-col bg-gradient-to-b from-espresso-800 via-espresso-900 to-espresso-950 text-porcelain">
      <div className="px-6 pb-5 pt-7">
        <Logo
          onDark
          to="/admin"
          compact
          cafeName={settings?.cafeName}
          tagline={settings?.tagline}
          imageUrl={settings?.logoUrl}
        />
      </div>

      <div className="px-5 pb-2">
        <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-porcelain/35">Workspace</p>
      </div>
      <nav className="thin-scrollbar flex-1 space-y-1 overflow-y-auto px-4 pb-4" aria-label="Admin navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onNavigate}
              className={({ isActive }) =>
                cn(
                  'group flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold transition-all duration-200',
                  isActive
                    ? 'bg-caramel text-espresso-950 shadow-[0_10px_24px_-14px_rgba(197,139,85,0.95)]'
                    : 'text-porcelain/60 hover:bg-white/[0.06] hover:text-porcelain',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <Icon className={cn('h-[18px] w-[18px] shrink-0', isActive ? 'text-espresso-950' : 'text-porcelain/45 group-hover:text-caramel-200')} strokeWidth={2} />
                  <span>{item.label}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-4">
        <div className="flex items-center gap-3 rounded-2xl bg-white/[0.06] p-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-caramel font-display text-sm font-bold text-espresso-950">
            {getInitials(user?.name ?? 'Admin')}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-porcelain">{user?.name}</p>
            <p className="truncate text-[11px] text-porcelain/45">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            aria-label="Sign out"
            title="Sign out"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-porcelain/50 transition hover:bg-white/10 hover:text-porcelain"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AdminLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const { logout, user } = useAuth();
  const { settings } = usePublicSettings();
  const [mobileOpen, setMobileOpen] = useState(false);
  const sectionTitle = SECTION_TITLES[location.pathname] ?? 'Admin';

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [mobileOpen]);

  const handleLogout = async () => {
    try {
      await logout();
    } finally {
      toast.info('Signed out', 'See you at the next shift.');
      navigate('/login', { replace: true });
    }
  };

  const today = new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

  return (
    <div className="min-h-screen bg-[#F5F1EB]">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[264px] lg:block">
        <SidebarContent onLogout={() => void handleLogout()} />
      </aside>

      <AnimatePresence>
        {mobileOpen ? (
          <div className="fixed inset-0 z-[120] lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="absolute inset-0 bg-espresso-950/60 backdrop-blur-sm"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 340, damping: 36 }}
              className="absolute inset-y-0 left-0 w-[280px] shadow-lift"
            >
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation"
                className="absolute right-3 top-4 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-porcelain"
              >
                <X className="h-4 w-4" />
              </button>
              <SidebarContent onNavigate={() => setMobileOpen(false)} onLogout={() => void handleLogout()} />
            </motion.aside>
          </div>
        ) : null}
      </AnimatePresence>

      <div className="lg:pl-[264px]">
        <header className="sticky top-0 z-30 flex h-[68px] items-center justify-between gap-3 border-b border-espresso/[0.06] bg-porcelain/85 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-espresso/10 bg-white text-espresso lg:hidden"
            >
              <MenuIcon className="h-[18px] w-[18px]" />
            </button>
            <div className="min-w-0">
              <p className="hidden text-[10px] font-semibold uppercase tracking-[0.18em] text-coffee/40 sm:block">
                {settings?.cafeName ?? 'Brew Haven'} · Admin
              </p>
              <h1 className="truncate text-[15px] font-bold text-espresso sm:text-base">{sectionTitle}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <span className="hidden items-center gap-1.5 rounded-full border border-espresso/10 bg-white px-3 py-1.5 text-[11px] font-semibold text-espresso md:inline-flex">
              <span className={cn('h-1.5 w-1.5 rounded-full', settings?.acceptOrders === false ? 'bg-tomato' : 'bg-fresh')} />
              {settings?.acceptOrders === false ? 'Orders paused' : 'Accepting orders'}
            </span>
            <span className="hidden text-xs font-medium text-coffee/45 xl:block">{today}</span>
            <a
              href="/order"
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-espresso/10 bg-white px-3 text-xs font-semibold text-espresso transition hover:border-caramel/60"
            >
              <ExternalLink className="h-3.5 w-3.5" /> <span className="hidden sm:inline">View site</span>
            </a>
            <span
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-espresso font-display text-xs font-bold text-cream"
              title={`${user?.name} · ${user?.role}`}
            >
              {getInitials(user?.name ?? 'Admin')}
            </span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
