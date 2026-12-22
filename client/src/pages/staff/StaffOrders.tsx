import { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  BellRing,
  ChefHat,
  CheckCircle2,
  Coffee,
  PackageCheck,
  RefreshCw,
  StickyNote,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { EmptyState, ErrorPanel, PaymentBadge, Skeleton, StatusBadge } from '../../components/ui/Feedback';
import { Modal } from '../../components/ui/Modal';
import { useToast } from '../../context/ToastContext';
import { api, getErrorMessage } from '../../lib/api';
import {
  cn,
  elapsedLabel,
  formatINR,
  formatTime,
  isActiveStatus,
  lineCustomizationSummary,
  minutesSince,
  paymentMethodLabel,
} from '../../lib/format';
import type { Order } from '../../types';

type OrderFilter = 'ACTIVE' | 'NEW' | 'PREPARING' | 'READY' | 'DINE_IN' | 'PARCEL' | 'COMPLETED';
type PayMethod = 'CASH' | 'UPI' | 'CARD';

interface StaffOrdersProps {
  orders: Order[];
  loading: boolean;
  error: string | null;
  refreshing: boolean;
  onRefresh: () => void;
  onUpsert: (order: Order) => void;
}

const FILTERS: { key: OrderFilter; label: string }[] = [
  { key: 'ACTIVE', label: 'Active' },
  { key: 'NEW', label: 'New' },
  { key: 'PREPARING', label: 'Preparing' },
  { key: 'READY', label: 'Ready' },
  { key: 'DINE_IN', label: 'Dine-In' },
  { key: 'PARCEL', label: 'Parcel' },
  { key: 'COMPLETED', label: 'Completed' },
];

const STATUS_STRIP: Record<string, string> = {
  NEW: 'bg-caramel',
  PREPARING: 'bg-orange-400',
  READY: 'bg-fresh',
  SERVED: 'bg-espresso-300',
  COLLECTED: 'bg-espresso-300',
  CANCELLED: 'bg-tomato',
};

const CARD_ACCENT: Record<string, string> = {
  NEW: 'border-caramel/45 shadow-[0_18px_40px_-26px_rgba(197,139,85,0.75)]',
  PREPARING: 'border-orange-200',
  READY: 'border-fresh/60 ring-2 ring-fresh/15',
  SERVED: 'border-espresso/10',
  COLLECTED: 'border-espresso/10',
  CANCELLED: 'border-red-200 opacity-80',
};

function matchesFilter(order: Order, filter: OrderFilter): boolean {
  const active = isActiveStatus(order.status);
  switch (filter) {
    case 'ACTIVE':
      return active;
    case 'NEW':
      return order.status === 'NEW';
    case 'PREPARING':
      return order.status === 'PREPARING';
    case 'READY':
      return order.status === 'READY';
    case 'DINE_IN':
      return active && order.orderType === 'DINE_IN';
    case 'PARCEL':
      return active && order.orderType === 'PARCEL';
    case 'COMPLETED':
      return order.status === 'SERVED' || order.status === 'COLLECTED';
    default:
      return true;
  }
}

export function StaffOrders({ orders, loading, error, refreshing, onRefresh, onUpsert }: StaffOrdersProps) {
  const toast = useToast();
  const [filter, setFilter] = useState<OrderFilter>('ACTIVE');
  const [now, setNow] = useState(() => new Date());
  const [busyOrderId, setBusyOrderId] = useState<number | null>(null);
  const [busyStatus, setBusyStatus] = useState<string | null>(null);
  const [payTarget, setPayTarget] = useState<Order | null>(null);
  const [payMethod, setPayMethod] = useState<PayMethod>('CASH');
  const [payBusy, setPayBusy] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const counts = useMemo(() => {
    const map: Record<OrderFilter, number> = {
      ACTIVE: 0,
      NEW: 0,
      PREPARING: 0,
      READY: 0,
      DINE_IN: 0,
      PARCEL: 0,
      COMPLETED: 0,
    };
    orders.forEach((order) => {
      FILTERS.forEach(({ key }) => {
        if (matchesFilter(order, key)) map[key] += 1;
      });
    });
    return map;
  }, [orders]);

  const filtered = useMemo(() => {
    const list = orders.filter((order) => matchesFilter(order, filter));
    return list.sort((a, b) => {
      if (filter === 'COMPLETED') {
        return new Date(b.completedAt ?? b.createdAt).getTime() - new Date(a.completedAt ?? a.createdAt).getTime();
      }
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });
  }, [orders, filter]);

  const advance = async (order: Order, nextStatus: 'PREPARING' | 'READY' | 'SERVED' | 'COLLECTED') => {
    if (busyOrderId !== null) return;
    setBusyOrderId(order.id);
    setBusyStatus(nextStatus);
    try {
      const data = await api<{ order: Order }>(`/staff/orders/${order.id}/status`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      onUpsert(data.order);
      const messages: Record<typeof nextStatus, [string, string]> = {
        PREPARING: ['Preparing started', `${order.orderNumber} is now being prepared.`],
        READY: ['Order is ready', order.orderType === 'DINE_IN' ? `${order.orderNumber} is ready to serve at ${order.tableNumber ? `Table ${order.tableNumber}` : 'the table'}.` : `${order.orderNumber} is ready for pickup at the counter.`],
        SERVED: ['Order served', `${order.orderNumber} was served. Enjoy the moment!`],
        COLLECTED: ['Order collected', `${order.orderNumber} was collected by the guest.`],
      };
      const [title, description] = messages[nextStatus];
      toast.success(title, description);
    } catch (err) {
      toast.error('Could not update order', getErrorMessage(err));
    } finally {
      setBusyOrderId(null);
      setBusyStatus(null);
    }
  };

  const openPay = (order: Order) => {
    setPayTarget(order);
    setPayMethod('CASH');
    setPayError(null);
    setPayBusy(false);
  };

  const confirmPay = async () => {
    if (!payTarget || payBusy) return;
    setPayBusy(true);
    setPayError(null);
    try {
      const data = await api<{ order: Order }>(`/staff/orders/${payTarget.id}/mark-paid`, {
        method: 'POST',
        body: { method: payMethod },
      });
      onUpsert(data.order);
      toast.success('Payment recorded', `${formatINR(payTarget.totalAmount)} collected via ${paymentMethodLabel(payMethod)} for ${payTarget.orderNumber}.`);
      setPayTarget(null);
    } catch (err) {
      const message = getErrorMessage(err);
      setPayError(message);
      toast.error('Could not record payment', message);
    } finally {
      setPayBusy(false);
    }
  };

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="thin-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1.5">
          {FILTERS.map((entry) => {
            const active = filter === entry.key;
            return (
              <button
                key={entry.key}
                type="button"
                onClick={() => setFilter(entry.key)}
                aria-pressed={active}
                className={cn(
                  'inline-flex h-11 shrink-0 items-center gap-2 rounded-2xl border px-4 text-sm font-semibold transition-all duration-200',
                  active
                    ? 'border-espresso bg-espresso text-cream shadow-[0_12px_24px_-16px_rgba(59,36,28,0.95)]'
                    : 'border-espresso/10 bg-white text-coffee/60 hover:border-caramel/60 hover:text-espresso',
                )}
              >
                {entry.label}
                <span
                  className={cn(
                    'inline-flex min-w-[22px] items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold',
                    active
                      ? entry.key === 'READY' && counts[entry.key] > 0
                        ? 'bg-fresh text-white'
                        : 'bg-white/15 text-cream'
                      : entry.key === 'READY' && counts[entry.key] > 0
                        ? 'bg-fresh/15 text-emerald-800'
                        : 'bg-espresso/[0.06] text-coffee/55',
                  )}
                >
                  {counts[entry.key]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <span className="hidden text-xs font-medium text-coffee/45 sm:block">
            {filtered.length} order{filtered.length === 1 ? '' : 's'} · oldest first
          </span>
          <Button variant="secondary" onClick={onRefresh} loading={refreshing} leftIcon={<RefreshCw className="h-4 w-4" />}>
            Refresh
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="space-y-4 rounded-3xl border border-espresso/[0.07] bg-white p-5">
              <div className="flex justify-between gap-3">
                <div className="space-y-2">
                  <Skeleton className="h-5 w-16" />
                  <Skeleton className="h-7 w-28" />
                  <Skeleton className="h-3 w-24" />
                </div>
                <div className="space-y-2">
                  <Skeleton className="h-6 w-20 rounded-full" />
                  <Skeleton className="h-6 w-16 rounded-full" />
                </div>
              </div>
              <Skeleton className="h-px w-full" />
              {Array.from({ length: 3 }).map((__, row) => (
                <div key={row} className="flex gap-3">
                  <Skeleton className="h-7 w-7 rounded-lg" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                </div>
              ))}
              <Skeleton className="h-12 w-full rounded-2xl" />
            </div>
          ))}
        </div>
      ) : error && orders.length === 0 ? (
        <ErrorPanel title="Orders could not load" message={error} onRetry={onRefresh} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={filter === 'ACTIVE' ? Coffee : UtensilsCrossed}
          title={filter === 'ACTIVE' ? 'All caught up!' : filter === 'COMPLETED' ? 'No completed orders yet' : `No ${FILTERS.find((entry) => entry.key === filter)?.label.toLowerCase()} orders`}
          description={
            filter === 'ACTIVE'
              ? 'There are no orders waiting right now. New orders appear here the moment they are confirmed, with a chime.'
              : 'Try another filter, or wait for new orders to arrive.'
          }
          action={
            filter !== 'ACTIVE' ? (
              <Button variant="secondary" size="sm" onClick={() => setFilter('ACTIVE')}>
                View active orders
              </Button>
            ) : undefined
          }
          className="card-surface"
        />
      ) : (
        <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {filtered.map((order) => {
            const active = isActiveStatus(order.status);
            const orderBusy = busyOrderId === order.id;
            const minutes = minutesSince(order.createdAt, now);
            const elapsedClass = minutes >= 20 ? 'font-semibold text-red-600' : minutes >= 10 ? 'font-semibold text-amber-700' : '';
            const nextStatus = order.status === 'NEW' ? 'PREPARING' : order.status === 'PREPARING' ? 'READY' : order.status === 'READY' ? (order.orderType === 'DINE_IN' ? 'SERVED' : 'COLLECTED') : null;
            const actionLabel =
              nextStatus === 'PREPARING'
                ? 'Start Preparing'
                : nextStatus === 'READY'
                  ? 'Mark Ready'
                  : nextStatus === 'SERVED'
                    ? 'Mark Served'
                    : nextStatus === 'COLLECTED'
                      ? 'Mark Collected'
                      : '';
            const ActionIcon = nextStatus === 'PREPARING' ? ChefHat : nextStatus === 'READY' ? BellRing : order.orderType === 'DINE_IN' ? UtensilsCrossed : PackageCheck;

            return (
              <article
                key={order.id}
                className={cn(
                  'flex flex-col overflow-hidden rounded-3xl border bg-white shadow-card transition-shadow duration-300',
                  CARD_ACCENT[order.status] ?? 'border-espresso/10',
                  order.status === 'READY' && active && 'animate-none',
                )}
              >
                <div className={cn('h-1.5 w-full shrink-0', STATUS_STRIP[order.status] ?? 'bg-espresso/20')} />

                <div className="p-4 pb-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold',
                            order.orderType === 'DINE_IN' ? 'bg-espresso text-cream' : 'bg-caramel text-espresso-950',
                          )}
                        >
                          {order.orderType === 'DINE_IN' ? `Table ${order.tableNumber ?? '—'}` : 'PARCEL'}
                        </span>
                        {order.source === 'POS' ? (
                          <span className="rounded-lg border border-espresso/10 bg-cream px-2 py-1 text-[10.5px] font-bold uppercase tracking-wide text-coffee/60">
                            Counter
                          </span>
                        ) : null}
                      </div>
                      <h3 className="mt-2 font-display text-[26px] font-bold leading-none tracking-[-0.01em] text-espresso">{order.orderNumber}</h3>
                      <p className="mt-1.5 text-[11.5px] text-coffee/50">
                        Placed {formatTime(order.createdAt)}
                        {active ? (
                          <>
                            {' · '}
                            <span className={elapsedClass}>{elapsedLabel(order.createdAt, now)}</span>
                          </>
                        ) : null}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <StatusBadge status={order.status} />
                      <PaymentBadge status={order.paymentStatus} />
                    </div>
                  </div>

                  {(order.customerName || order.customerPhone || order.pickupInstructions) && (
                    <div className="mt-3 space-y-0.5 rounded-xl bg-cream/70 px-3 py-2 text-[11.5px] leading-relaxed text-coffee/60">
                      {order.customerName || order.customerPhone ? (
                        <p className="font-semibold text-espresso">
                          {order.customerName || 'Guest'}
                          {order.customerPhone ? <span className="ml-1.5 font-normal text-coffee/50">{order.customerPhone}</span> : null}
                        </p>
                      ) : null}
                      {order.pickupInstructions ? <p className="italic">Pickup: “{order.pickupInstructions}”</p> : null}
                    </div>
                  )}

                  {order.notes ? (
                    <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium leading-relaxed text-amber-900">
                      <StickyNote className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>
                        <span className="font-bold">Order note:</span> {order.notes}
                      </span>
                    </div>
                  ) : null}
                </div>

                <div className="flex-1 px-4 pb-4">
                  <ul className="space-y-3 border-t border-dashed border-espresso/10 pt-3.5">
                    {order.items.map((item) => (
                      <li key={item.id} className="flex gap-2.5">
                        <span className="mt-0.5 flex h-7 min-w-7 shrink-0 items-center justify-center rounded-lg bg-cream px-1.5 text-sm font-bold text-espresso">
                          {item.quantity}×
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[15px] font-semibold leading-snug text-espresso">{item.itemName}</p>
                          <p className="mt-0.5 text-xs leading-relaxed text-coffee/55">{lineCustomizationSummary(item) || item.sizeName}</p>
                          {item.specialInstructions ? (
                            <p
                              className={cn(
                                'mt-1.5 inline-block rounded-lg px-2.5 py-1 text-xs font-semibold leading-snug',
                                item.sugarPreference || item.icePreference ? 'bg-caramel-50 text-caramel-900' : 'bg-cream text-coffee/70',
                              )}
                            >
                              “{item.specialInstructions}”
                            </p>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-3 border-t border-espresso/[0.07] bg-cream/25 p-4">
                  {order.paymentStatus === 'UNPAID' && order.status !== 'CANCELLED' && order.status !== 'PENDING_PAYMENT' ? (
                    <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2.5">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-amber-700">
                          <Banknote className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-bold leading-tight text-amber-900">Collect {formatINR(order.totalAmount)}</p>
                          <p className="text-[10.5px] text-amber-800/70">Pay at counter</p>
                        </div>
                      </div>
                      <Button size="sm" variant="secondary" onClick={() => openPay(order)} disabled={orderBusy || payBusy}>
                        Mark Paid
                      </Button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2 text-xs text-coffee/50">
                      <span className="inline-flex items-center gap-1.5">
                        <Wallet className="h-3.5 w-3.5" /> {order.paymentMethod ? paymentMethodLabel(order.paymentMethod) : order.paymentStatus === 'PAID' ? 'Paid' : 'Payment'}
                      </span>
                      <span className="font-display text-[19px] font-bold leading-none text-espresso">{formatINR(order.totalAmount)}</span>
                    </div>
                  )}

                  {active && nextStatus ? (
                    <Button
                      variant={nextStatus === 'PREPARING' ? 'primary' : 'success'}
                      size="lg"
                      fullWidth
                      loading={orderBusy && busyStatus === nextStatus}
                      disabled={busyOrderId !== null || payBusy}
                      leftIcon={<ActionIcon className="h-[18px] w-[18px]" />}
                      onClick={() => void advance(order, nextStatus)}
                    >
                      {actionLabel}
                    </Button>
                  ) : order.status === 'SERVED' || order.status === 'COLLECTED' ? (
                    <div className="flex items-center justify-center gap-2 rounded-2xl border border-espresso/10 bg-white py-3 text-sm font-semibold text-coffee/60">
                      <CheckCircle2 className="h-4 w-4 text-fresh" />
                      {order.status === 'SERVED' ? 'Served' : 'Collected'}
                      {order.completedAt ? ` · ${formatTime(order.completedAt)}` : ''}
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal open={Boolean(payTarget)} onClose={() => (payBusy ? undefined : setPayTarget(null))} className="sm:max-w-md" ariaLabel="Record counter payment">
        {payTarget ? (
          <>
            <div className="border-b border-espresso/[0.07] bg-gradient-to-br from-cream to-porcelain px-5 py-5 pr-14 sm:px-6">
              <p className="eyebrow">Counter payment</p>
              <h2 className="mt-1 font-display text-[26px] font-bold leading-tight text-espresso">Collect {formatINR(payTarget.totalAmount)}</h2>
              <p className="mt-1 text-xs text-coffee/50">
                {payTarget.orderNumber} · {payTarget.orderType === 'DINE_IN' ? `Table ${payTarget.tableNumber ?? '—'}` : 'Parcel'}
              </p>
            </div>
            <div className="thin-scrollbar flex-1 overflow-y-auto px-5 py-5 sm:px-6">
              {payError ? (
                <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700" role="alert">
                  {payError}
                </div>
              ) : null}
              <p className="field-label">How did the guest pay?</p>
              <div className="grid grid-cols-3 gap-2">
                {(['CASH', 'UPI', 'CARD'] as PayMethod[]).map((method) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setPayMethod(method)}
                    className={cn(
                      'flex h-14 flex-col items-center justify-center rounded-2xl border text-sm font-bold transition',
                      payMethod === method
                        ? 'border-espresso bg-espresso text-cream shadow-soft'
                        : 'border-espresso/10 bg-white text-coffee/60 hover:border-caramel',
                    )}
                  >
                    {paymentMethodLabel(method)}
                  </button>
                ))}
              </div>
              <p className="mt-4 rounded-xl bg-cream/70 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-coffee/50">
                This records the payment against {payTarget.orderNumber}. It does not charge a card or open a payment app.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-espresso/[0.07] bg-white/95 px-5 py-4 sm:px-6">
              <Button variant="ghost" onClick={() => setPayTarget(null)} disabled={payBusy}>
                Cancel
              </Button>
              <Button variant="success" loading={payBusy} onClick={() => void confirmPay()} leftIcon={<Banknote className="h-4 w-4" />}>
                {payBusy ? 'Recording…' : `Record ${formatINR(payTarget.totalAmount)}`}
              </Button>
            </div>
          </>
        ) : null}
      </Modal>
    </div>
  );
}
