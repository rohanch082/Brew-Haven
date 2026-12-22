import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ClipboardList,
  ExternalLink,
  LogOut,
  Package,
  ShoppingBag,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { Logo } from '../../components/ui/Logo';
import { useAuth } from '../../context/AuthContext';
import { usePublicSettings } from '../../context/SettingsContext';
import { useToast } from '../../context/ToastContext';
import { api, getErrorMessage } from '../../lib/api';
import { cn, formatINR, getInitials, isActiveStatus, tableLabel } from '../../lib/format';
import { getSocket } from '../../lib/socket';
import { playChime, primeChime } from '../../lib/sound';
import type { Order } from '../../types';
import { StaffOrders } from './StaffOrders';
import { StaffPos } from './StaffPos';
import { StaffStock } from './StaffStock';

type StaffTab = 'orders' | 'pos' | 'stock';
const MUTE_KEY = 'brew_staff_alerts_muted_v1';

function readMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export default function StaffDashboard() {
  const navigate = useNavigate();
  const toast = useToast();
  const { user, logout } = useAuth();
  const { settings } = usePublicSettings();

  const [tab, setTab] = useState<StaffTab>('orders');
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [ordersRefreshing, setOrdersRefreshing] = useState(false);
  const [connected, setConnected] = useState(() => getSocket().connected);
  const [muted, setMuted] = useState(readMuted);
  const mutedRef = useRef(muted);
  const hadConnectedRef = useRef(false);

  const loadOrders = useCallback(async (silent = false) => {
    if (silent) setOrdersRefreshing(true);
    else setOrdersLoading(true);
    if (!silent) setOrdersError(null);
    try {
      const data = await api<{ orders: Order[] }>('/staff/orders');
      setOrders(data.orders);
      setOrdersError(null);
    } catch (err) {
      const message = getErrorMessage(err);
      if (!silent) setOrdersError(message);
      else toast.error('Could not refresh orders', message);
    } finally {
      setOrdersLoading(false);
      setOrdersRefreshing(false);
    }
  }, [toast]);

  const upsertOrder = useCallback((incoming: Order) => {
    setOrders((previous) => {
      const exists = previous.some((order) => order.id === incoming.id);
      const next = exists ? previous.map((order) => (order.id === incoming.id ? incoming : order)) : [incoming, ...previous];
      return next.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    });
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  useEffect(() => {
    mutedRef.current = muted;
    try {
      window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    } catch {
      /* storage can be blocked; the toggle still works for this session */
    }
  }, [muted]);

  useEffect(() => {
    const prime = () => primeChime();
    window.addEventListener('pointerdown', prime, { once: true, passive: true });
    window.addEventListener('keydown', prime, { once: true });
    return () => {
      window.removeEventListener('pointerdown', prime);
      window.removeEventListener('keydown', prime);
    };
  }, []);

  useEffect(() => {
    const socket = getSocket();
    setConnected(socket.connected);
    if (socket.connected) hadConnectedRef.current = true;

    const handleConnect = () => {
      setConnected(true);
      if (hadConnectedRef.current) void loadOrders(true);
      hadConnectedRef.current = true;
    };
    const handleDisconnect = () => setConnected(false);
    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
    };
  }, [loadOrders]);

  useEffect(() => {
    const socket = getSocket();

    const handleNewOrder = (order: Order) => {
      if (!order?.id) return;
      upsertOrder(order);
      if (!mutedRef.current) playChime();
      toast.info('New order', `${order.orderNumber} · ${tableLabel(order)} · ${formatINR(order.totalAmount)}`);
    };
    const handleOrderUpdated = (order: Order) => {
      if (!order?.id) return;
      upsertOrder(order);
    };

    socket.on('order:new', handleNewOrder);
    socket.on('order:updated', handleOrderUpdated);
    return () => {
      socket.off('order:new', handleNewOrder);
      socket.off('order:updated', handleOrderUpdated);
    };
  }, [toast, upsertOrder]);

  const toggleMuted = () => {
    const next = !muted;
    setMuted(next);
    if (!next) {
      primeChime();
      playChime();
      toast.info('Order alerts on', 'New orders will play a chime.');
    } else {
      toast.info('Order alerts muted', 'New orders will still appear on screen, without sound.');
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
    } finally {
      toast.info('Signed out', 'Thanks for your shift.');
      navigate('/login', { replace: true });
    }
  };

  const activeCount = orders.filter((order) => isActiveStatus(order.status)).length;

  const tabButton = (value: StaffTab, label: string, Icon: typeof ClipboardList, badge?: number, mobile = false) => {
    const active = tab === value;
    return (
      <button
        key={`${mobile ? 'm' : 'd'}-${value}`}
        type="button"
        onClick={() => setTab(value)}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'inline-flex items-center justify-center gap-2 font-semibold transition-all duration-200',
          mobile ? 'h-11 min-w-fit flex-1 rounded-xl px-4 text-sm' : 'h-10 rounded-xl px-4 text-sm',
          active
            ? 'bg-caramel text-espresso-950 shadow-[0_10px_24px_-14px_rgba(197,139,85,0.95)]'
            : mobile
              ? 'bg-white/[0.06] text-porcelain/70 hover:bg-white/10 hover:text-porcelain'
              : 'text-porcelain/65 hover:bg-white/[0.06] hover:text-porcelain',
        )}
      >
        <Icon className="h-4 w-4" />
        {label}
        {typeof badge === 'number' && badge > 0 ? (
          <span
            className={cn(
              'inline-flex min-w-[22px] items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold',
              active ? 'bg-espresso/15 text-espresso-950' : 'bg-white/10 text-cream',
            )}
          >
            {badge}
          </span>
        ) : null}
      </button>
    );
  };

  return (
    <div className="min-h-screen bg-[#F5F1EB]">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-gradient-to-r from-espresso-950 via-espresso-800 to-espresso-950 text-porcelain shadow-[0_16px_36px_-24px_rgba(30,17,13,0.95)]">
        <div className="mx-auto w-full max-w-[1600px] px-4 sm:px-6">
          <div className="flex h-[68px] items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3 sm:gap-4">
              <Logo
                onDark
                to="/staff"
                compact
                cafeName={settings?.cafeName}
                tagline={settings?.tagline}
                imageUrl={settings?.logoUrl}
              />
              <span className="hidden rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-porcelain/60 md:inline-flex">
                Staff
              </span>
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wide',
                  connected ? 'border-fresh/40 bg-fresh/15 text-emerald-100' : 'border-amber-400/40 bg-amber-400/10 text-amber-200',
                )}
                title={connected ? 'Connected for live updates' : 'Connection lost — trying to reconnect'}
              >
                {connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3 animate-pulse" />}
                <span className="hidden sm:inline">{connected ? 'Live' : 'Reconnecting…'}</span>
              </span>
            </div>

            <nav className="hidden items-center gap-1 rounded-2xl bg-white/[0.06] p-1 lg:flex" aria-label="Staff workspace">
              {tabButton('orders', 'Live Orders', ClipboardList, activeCount)}
              {tabButton('pos', 'Counter POS', ShoppingBag)}
              {tabButton('stock', 'Stock', Package)}
            </nav>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={toggleMuted}
                aria-pressed={muted}
                title={muted ? 'Unmute new-order chime' : 'Mute new-order chime'}
                className={cn(
                  'inline-flex h-10 items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition',
                  muted
                    ? 'border-white/10 bg-white/[0.04] text-porcelain/55 hover:bg-white/10 hover:text-porcelain'
                    : 'border-caramel/40 bg-caramel/15 text-caramel-100 hover:bg-caramel/25',
                )}
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                <span className="hidden sm:inline">{muted ? 'Muted' : 'Alerts on'}</span>
              </button>

              <a
                href="/order"
                target="_blank"
                rel="noreferrer"
                title="Open customer site"
                className="hidden h-10 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-semibold text-porcelain/65 transition hover:bg-white/10 hover:text-porcelain md:inline-flex"
              >
                <ExternalLink className="h-3.5 w-3.5" /> <span className="hidden xl:inline">View site</span>
              </a>

              <div className="hidden items-center gap-2 xl:flex">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-caramel font-display text-xs font-bold text-espresso-950">
                  {getInitials(user?.name ?? 'Staff')}
                </span>
                <div className="leading-tight">
                  <p className="max-w-[130px] truncate text-xs font-semibold text-porcelain">{user?.name}</p>
                  <p className="text-[10px] font-medium uppercase tracking-wide text-porcelain/40">{user?.role === 'ADMIN' ? 'Admin' : 'Staff'}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleLogout()}
                aria-label="Sign out"
                title="Sign out"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-porcelain/65 transition hover:bg-white/10 hover:text-porcelain"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>

          <nav className="thin-scrollbar flex gap-1.5 overflow-x-auto pb-3 lg:hidden" aria-label="Staff workspace">
            {tabButton('orders', 'Live Orders', ClipboardList, activeCount, true)}
            {tabButton('pos', 'Counter POS', ShoppingBag, undefined, true)}
            {tabButton('stock', 'Stock', Package, undefined, true)}
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1600px] px-4 py-5 sm:px-6 sm:py-6 lg:py-8">
        <div className={tab === 'orders' ? 'block' : 'hidden'}>
          <StaffOrders
            orders={orders}
            loading={ordersLoading}
            error={ordersError}
            refreshing={ordersRefreshing}
            onRefresh={() => void loadOrders(true)}
            onUpsert={upsertOrder}
          />
        </div>
        <div className={tab === 'pos' ? 'block' : 'hidden'}>
          <StaffPos onOrderPlaced={upsertOrder} onGoToOrders={() => setTab('orders')} />
        </div>
        <div className={tab === 'stock' ? 'block' : 'hidden'}>
          <StaffStock />
        </div>
      </main>
    </div>
  );
}
