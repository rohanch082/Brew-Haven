import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BellRing,
  Check,
  Clock3,
  Coffee,
  MapPin,
  PackageCheck,
  Phone,
  RefreshCw,
  ReceiptText,
  ShoppingBag,
  Sparkles,
  UtensilsCrossed,
  Wallet,
  XCircle,
} from 'lucide-react';
import { CustomerNav } from '../../components/customer/CustomerNav';
import { OrderTimeline, SuccessBadge } from '../../components/customer/OrderProgress';
import { Button } from '../../components/ui/Button';
import { ErrorPanel, ImageWithFallback, PaymentBadge, Skeleton } from '../../components/ui/Feedback';
import { usePublicSettings } from '../../context/SettingsContext';
import { useToast } from '../../context/ToastContext';
import { api, getErrorMessage } from '../../lib/api';
import { cn, formatINR, formatTime, lineCustomizationSummary, paymentMethodLabel, tableLabel } from '../../lib/format';
import { getSocket } from '../../lib/socket';
import type { Order } from '../../types';

function statusCopy(order: Order): { title: string; subtitle: string } {
  switch (order.status) {
    case 'NEW':
      return {
        title: 'Your order is in!',
        subtitle: 'We’ve received it. The kitchen is next — sit tight, something good is happening.',
      };
    case 'PREPARING':
      return {
        title: 'Freshly being prepared',
        subtitle: 'Our kitchen is making everything just the way you like it. Good things take a little time.',
      };
    case 'READY':
      return order.orderType === 'DINE_IN'
        ? { title: 'Ready — coming to your table', subtitle: 'Everything is plated and on its way to you now.' }
        : { title: 'Your order is ready for pickup', subtitle: 'Please collect your order when your number is displayed.' };
    case 'SERVED':
      return { title: 'Enjoy every sip & bite!', subtitle: 'Your order has been served. Thank you for spending a little time with us.' };
    case 'COLLECTED':
      return { title: 'Collected — enjoy!', subtitle: 'We hope every sip and bite hits the spot. See you again soon.' };
    default:
      return { title: 'Your order', subtitle: 'Track your order live right here.' };
  }
}

export default function OrderTrackingPage() {
  const { token = '' } = useParams();
  const [searchParams] = useSearchParams();
  const justPlaced = searchParams.get('success') === '1';
  const navigate = useNavigate();
  const toast = useToast();
  const { settings } = usePublicSettings();

  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [refreshing, setRefreshing] = useState(false);

  const loadOrder = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const data = await api<{ order: Order }>(`/public/orders/${token}`);
        setOrder(data.order);
        setError(null);
        if (data.order.status === 'PENDING_PAYMENT') {
          navigate(`/payment/${token}`, { replace: true });
        }
      } catch (err) {
        if (!silent) setError(getErrorMessage(err));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [navigate, token],
  );

  useEffect(() => {
    void loadOrder();
  }, [loadOrder]);

  useEffect(() => {
    const socket = getSocket();
    const subscribe = () => {
      socket.emit('order:subscribe', { token }, () => undefined);
    };
    const handleConnect = () => {
      setLive(true);
      subscribe();
    };
    const handleDisconnect = () => setLive(false);
    const handleUpdated = (updated: Order) => {
      if (!updated?.orderNumber) return;
      setOrder(updated);
      if (updated.status === 'PENDING_PAYMENT') navigate(`/payment/${token}`, { replace: true });
    };
    if (socket.connected) {
      setLive(true);
      subscribe();
    }
    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('order:updated', handleUpdated);
    return () => {
      socket.emit('order:unsubscribe', { token });
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('order:updated', handleUpdated);
    };
  }, [navigate, token]);

  useEffect(() => {
    const clock = window.setInterval(() => setNow(new Date()), 30000);
    const poll = window.setInterval(() => void loadOrder(true), 15000);
    return () => {
      window.clearInterval(clock);
      window.clearInterval(poll);
    };
  }, [loadOrder]);

  const manualRefresh = async () => {
    setRefreshing(true);
    await loadOrder(true);
    setRefreshing(false);
    toast.info('Order refreshed', 'Showing the latest status from our kitchen.');
  };

  const eta = useMemo(() => {
    if (!order) return null;
    if (order.completedAt) return { label: 'Completed', detail: formatTime(order.completedAt), minutesLeft: 0 };
    const readyAt = new Date(new Date(order.createdAt).getTime() + order.estimatedPrepMinutes * 60000);
    if (order.status === 'READY') return { label: 'Ready now', detail: `Ready at ${formatTime(readyAt)}`, minutesLeft: 0 };
    const minutesLeft = Math.max(0, Math.ceil((readyAt.getTime() - now.getTime()) / 60000));
    return {
      label: minutesLeft > 0 ? `About ${minutesLeft} min` : 'Any moment now',
      detail: `Estimated by ${formatTime(readyAt)}`,
      minutesLeft,
    };
  }, [order, now]);

  if (loading && !order) {
    return (
      <div className="min-h-[100dvh] bg-warm-radial">
        <CustomerNav showCart={false} showContext={false} />
        <div className="container-page max-w-6xl py-8">
          <Skeleton className="h-[280px] w-full rounded-[32px]" />
          <div className="mt-6 grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
            <div className="space-y-6">
              <Skeleton className="h-56 w-full rounded-3xl" />
              <Skeleton className="h-80 w-full rounded-3xl" />
            </div>
            <div className="space-y-6">
              <Skeleton className="h-72 w-full rounded-3xl" />
              <Skeleton className="h-44 w-full rounded-3xl" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error && !order) {
    return (
      <div className="min-h-[100dvh] bg-warm-radial">
        <CustomerNav showCart={false} showContext={false} />
        <div className="container-page py-16">
          <ErrorPanel
            title="We couldn’t find this order"
            message={error}
            onRetry={() => void loadOrder()}
            className="mx-auto max-w-xl"
          />
          <div className="mt-5 text-center">
            <Link to="/menu" className="text-sm font-semibold text-espresso underline underline-offset-4">
              Back to menu
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!order) return null;

  const cancelled = order.status === 'CANCELLED';
  const isFinal = order.status === 'SERVED' || order.status === 'COLLECTED';
  const copy = statusCopy(order);
  const parcelNote = 'Please collect your order when your number is displayed.';
  const dineInNote = 'Sit back and relax. We’ll serve your order at your table.';
  const serviceNote = order.orderType === 'PARCEL' ? parcelNote : dineInNote;
  const readyHighlight = order.status === 'READY';
  const paymentLine = (() => {
    if (order.paymentStatus === 'PAID') {
      return order.paymentMethod
        ? `Paid via ${paymentMethodLabel(order.paymentMethod)}`
        : 'Paid online';
    }
    if (order.paymentStatus === 'UNPAID') return 'Pay at the counter when you finish';
    if (order.paymentStatus === 'REFUNDED') return 'Refunded to your original payment method';
    if (order.paymentStatus === 'FAILED') return 'Payment was not completed';
    return 'Awaiting payment confirmation';
  })();

  return (
    <div className="min-h-[100dvh] bg-warm-radial pb-20">
      <CustomerNav showCart={false} showContext={false} />

      <div className="container-page max-w-6xl py-6 sm:py-9">
        <motion.section
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="relative overflow-hidden rounded-[32px] bg-gradient-to-br from-espresso-700 via-espresso-800 to-espresso-950 p-6 text-porcelain shadow-lift sm:p-9"
        >
          <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-caramel/25 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-caramel-600/20 blur-3xl" />
          <div className="pointer-events-none absolute right-8 top-8 hidden h-44 w-44 rounded-full border border-white/[0.06] sm:block" />
          <div className="pointer-events-none absolute right-20 top-20 hidden h-64 w-64 rounded-full border border-white/[0.04] sm:block" />

          <div className="relative grid items-center gap-8 lg:grid-cols-[1.1fr_0.9fr]">
            <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
              {cancelled ? (
                <motion.span
                  initial={{ scale: 0.7, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className="flex h-24 w-24 shrink-0 items-center justify-center rounded-full bg-red-500/15 text-red-200 ring-4 ring-red-400/15"
                >
                  <XCircle className="h-11 w-11" />
                </motion.span>
              ) : (
                <SuccessBadge compact={!justPlaced && !readyHighlight} />
              )}
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.18em] text-caramel-100 backdrop-blur">
                    {cancelled ? 'Order cancelled' : justPlaced ? 'Order confirmed' : 'Live order tracking'}
                  </span>
                  {!cancelled ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[10.5px] font-medium text-porcelain/65">
                      <span className={cn('h-1.5 w-1.5 rounded-full', live ? 'animate-pulse bg-emerald-400' : 'bg-caramel-300')} />
                      {live ? 'Live updates on' : 'Auto-refreshing'}
                    </span>
                  ) : null}
                </div>
                <h1 className="mt-3 font-display text-[36px] font-bold leading-[1.03] tracking-[-0.02em] text-porcelain sm:text-[46px]">
                  {cancelled ? 'This order was cancelled.' : copy.title}
                </h1>
                <p className="mt-2.5 max-w-xl text-[14.5px] leading-relaxed text-porcelain/70">
                  {cancelled
                    ? order.cancelReason || 'Please contact our team if you need help with this order.'
                    : copy.subtitle}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-3xl border border-white/10 bg-white/[0.07] p-4 backdrop-blur-md sm:gap-3.5 sm:p-5">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-porcelain/45">Order number</p>
                <p className="mt-1 font-display text-[21px] font-bold leading-tight text-porcelain">{order.orderNumber}</p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-porcelain/45">Your order</p>
                <p className="mt-1 flex items-center gap-1.5 text-[15px] font-semibold text-porcelain">
                  {order.orderType === 'DINE_IN' ? (
                    <UtensilsCrossed className="h-4 w-4 text-caramel-300" />
                  ) : (
                    <ShoppingBag className="h-4 w-4 text-caramel-300" />
                  )}
                  {tableLabel(order)}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-porcelain/45">
                  {order.paymentStatus === 'PAID' ? 'Amount paid' : 'Amount due'}
                </p>
                <p className="mt-1 font-display text-[21px] font-bold leading-tight text-porcelain">{formatINR(order.totalAmount)}</p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-porcelain/45">
                  {isFinal ? 'Completed' : order.status === 'READY' ? 'Status' : 'Estimated time'}
                </p>
                <p className="mt-1 flex items-center gap-1.5 text-[15px] font-semibold text-porcelain">
                  <Clock3 className="h-4 w-4 text-caramel-300" />
                  {cancelled ? '—' : eta?.label}
                </p>
                {!cancelled && eta?.detail ? (
                  <p className="mt-0.5 text-[11px] text-porcelain/45">{eta.detail}</p>
                ) : null}
              </div>
            </div>
          </div>
        </motion.section>

        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="space-y-5">
            {!cancelled ? (
              <motion.section
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.08, duration: 0.42 }}
                className="card-surface p-5 sm:p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="eyebrow">Order progress</p>
                    <h2 className="mt-1 font-display text-[24px] font-bold leading-tight text-espresso">
                      {isFinal ? 'All done — enjoy!' : order.status === 'READY' ? 'Ready for you' : 'We’re on it'}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => void manualRefresh()}
                    disabled={refreshing}
                    className="inline-flex items-center gap-1.5 rounded-full border border-espresso/10 bg-white px-3 py-1.5 text-[11px] font-semibold text-espresso transition hover:border-caramel/60 disabled:opacity-50"
                  >
                    <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} /> Refresh
                  </button>
                </div>

                <div className="mt-6">
                  <OrderTimeline order={order} />
                </div>

                {order.status === 'PREPARING' && eta && eta.minutesLeft === 0 ? (
                  <p className="mt-5 rounded-2xl bg-cream/70 px-4 py-3 text-center text-xs leading-relaxed text-coffee/55">
                    Taking a little longer than usual — our kitchen is finishing the last touches. Thank you for your patience.
                  </p>
                ) : null}
              </motion.section>
            ) : null}

            <motion.section
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.14, duration: 0.42 }}
              className={cn(
                'overflow-hidden rounded-3xl border p-5 sm:p-6',
                readyHighlight
                  ? 'border-caramel/40 bg-caramel-50 shadow-[0_18px_40px_-26px_rgba(197,139,85,0.85)]'
                  : 'border-espresso/[0.07] bg-white shadow-card',
              )}
            >
              <div className="flex items-start gap-3.5">
                <span
                  className={cn(
                    'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl',
                    readyHighlight ? 'bg-caramel text-espresso-950' : 'bg-cream text-caramel-700',
                  )}
                >
                  {order.orderType === 'PARCEL' ? <BellRing className="h-5 w-5" /> : <UtensilsCrossed className="h-5 w-5" />}
                </span>
                <div>
                  <p className="eyebrow">{order.orderType === 'PARCEL' ? 'Pickup' : 'Table service'}</p>
                  <p className="mt-1 font-display text-[21px] font-bold leading-snug text-espresso">
                    {cancelled ? 'Need help with this order?' : serviceNote}
                  </p>
                  <p className="mt-1 text-[13px] leading-relaxed text-coffee/55">
                    {order.orderType === 'PARCEL'
                      ? `Your order number is ${order.orderNumber}. Show it at the pickup counter when you arrive.`
                      : `We’ll bring everything to Table ${order.tableNumber ?? '—'}. No need to queue anywhere.`}
                  </p>
                </div>
              </div>
            </motion.section>

            <motion.section
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2, duration: 0.42 }}
              className="card-surface overflow-hidden"
            >
              <div className="flex items-center justify-between border-b border-espresso/[0.07] px-5 py-4 sm:px-6">
                <div>
                  <p className="eyebrow">Ordered items</p>
                  <h2 className="mt-0.5 font-display text-[22px] font-bold leading-none text-espresso">
                    {order.items.reduce((sum, item) => sum + item.quantity, 0)} items
                  </h2>
                </div>
                <ReceiptText className="h-5 w-5 text-caramel-700" />
              </div>
              <div className="divide-y divide-espresso/[0.06] px-5 sm:px-6">
                {order.items.map((item) => (
                  <div key={item.id} className="flex gap-3.5 py-4">
                    <div className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl bg-caramel-100">
                      <ImageWithFallback src={item.imageUrl} alt={item.itemName} className="h-full w-full object-cover" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="text-[15px] font-semibold text-espresso">
                            <span className="mr-1.5 text-coffee/45">{item.quantity}×</span>
                            {item.itemName}
                          </h3>
                          <p className="mt-1 text-xs leading-relaxed text-coffee/50">
                            {lineCustomizationSummary(item) || item.sizeName}
                          </p>
                          {item.specialInstructions ? (
                            <p className="mt-1.5 inline-block rounded-lg bg-caramel-50 px-2 py-1 text-[11px] italic leading-snug text-caramel-800">
                              “{item.specialInstructions}”
                            </p>
                          ) : null}
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-[15px] font-bold text-espresso">{formatINR(item.lineTotal)}</p>
                          <p className="mt-0.5 text-[10.5px] text-coffee/40">{formatINR(item.unitPrice)} each</p>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </motion.section>
          </div>

          <div className="space-y-5 lg:sticky lg:top-[96px]">
            <motion.section
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1, duration: 0.42 }}
              className="card-surface overflow-hidden"
            >
              <div className="flex items-center justify-between border-b border-espresso/[0.07] px-5 py-4 sm:px-6">
                <div>
                  <p className="eyebrow">Bill details</p>
                  <h2 className="mt-0.5 font-display text-[22px] font-bold leading-none text-espresso">Payment summary</h2>
                </div>
                <Wallet className="h-5 w-5 text-caramel-700" />
              </div>
              <div className="space-y-2.5 px-5 py-5 text-sm sm:px-6">
                <div className="flex justify-between text-coffee/60">
                  <span>Subtotal</span>
                  <span className="font-medium text-espresso">{formatINR(order.subtotal)}</span>
                </div>
                {order.discount > 0 ? (
                  <div className="flex justify-between font-medium text-fresh">
                    <span>Discount {order.couponCode ? `(${order.couponCode})` : ''}</span>
                    <span>− {formatINR(order.discount)}</span>
                  </div>
                ) : null}
                <div className="flex justify-between text-coffee/60">
                  <span>GST ({order.gstPercent}%)</span>
                  <span className="font-medium text-espresso">{formatINR(order.gstAmount)}</span>
                </div>
                {order.orderType === 'PARCEL' ? (
                  <div className="flex justify-between text-coffee/60">
                    <span>Packaging</span>
                    <span className="font-medium text-espresso">
                      {order.packagingCharge > 0 ? formatINR(order.packagingCharge) : 'Free'}
                    </span>
                  </div>
                ) : null}
                <div className="flex items-baseline justify-between border-t border-dashed border-espresso/15 pt-3">
                  <span className="font-bold text-espresso">Total</span>
                  <span className="font-display text-[28px] font-bold leading-none text-espresso">{formatINR(order.totalAmount)}</span>
                </div>
              </div>
              <div
                className={cn(
                  'flex items-start gap-3 border-t px-5 py-4 sm:px-6',
                  order.paymentStatus === 'UNPAID'
                    ? 'border-amber-200 bg-amber-50'
                    : order.paymentStatus === 'PAID'
                      ? 'border-emerald-100 bg-emerald-50/60'
                      : 'border-espresso/[0.06] bg-cream/50',
                )}
              >
                <span
                  className={cn(
                    'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl',
                    order.paymentStatus === 'UNPAID'
                      ? 'bg-amber-100 text-amber-700'
                      : order.paymentStatus === 'PAID'
                        ? 'bg-emerald-100 text-fresh'
                        : 'bg-white text-coffee/50',
                  )}
                >
                  {order.paymentStatus === 'PAID' ? <Check className="h-4 w-4" strokeWidth={3} /> : order.paymentStatus === 'UNPAID' ? <Wallet className="h-4 w-4" /> : <Clock3 className="h-4 w-4" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-bold text-espresso">{paymentLine}</p>
                    <PaymentBadge status={order.paymentStatus} />
                  </div>
                  {order.paymentStatus === 'UNPAID' ? (
                    <p className="mt-1 text-[12.5px] leading-relaxed text-amber-800/80">
                      Please pay {formatINR(order.totalAmount)} at the counter. You can show order {order.orderNumber} — our
                      team will mark it paid.
                    </p>
                  ) : order.paymentStatus === 'REFUNDED' ? (
                    <p className="mt-1 text-[12.5px] leading-relaxed text-coffee/55">
                      Refunds usually reflect in your account within 5–7 working days.
                    </p>
                  ) : order.paymentStatus === 'PAID' ? (
                    <p className="mt-1 text-[12.5px] leading-relaxed text-coffee/50">
                      Payment verified securely. A receipt reference is available with our team if you need one.
                    </p>
                  ) : null}
                </div>
              </div>
            </motion.section>

            <motion.section
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.16, duration: 0.42 }}
              className="rounded-3xl border border-espresso/[0.07] bg-gradient-to-br from-cream to-porcelain p-5 shadow-soft sm:p-6"
            >
              <div className="flex items-center gap-2">
                <Coffee className="h-4 w-4 text-caramel-700" />
                <p className="eyebrow">Here if you need us</p>
              </div>
              <h2 className="mt-2 font-display text-[22px] font-bold text-espresso">
                {cancelled ? 'Let’s get you something delicious.' : 'Questions about your order?'}
              </h2>
              <p className="mt-1.5 text-[13px] leading-relaxed text-coffee/55">
                Quote order <span className="font-semibold text-espresso">{order.orderNumber}</span> and our team will help
                right away.
              </p>
              <div className="mt-4 space-y-2.5 text-[13px]">
                {settings?.phone ? (
                  <a href={`tel:${settings.phone.replace(/\s+/g, '')}`} className="flex items-center gap-2.5 font-medium text-espresso transition hover:text-caramel-700">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white text-caramel-700 shadow-sm">
                      <Phone className="h-3.5 w-3.5" />
                    </span>
                    {settings.phone}
                  </a>
                ) : null}
                <p className="flex items-start gap-2.5 font-medium text-coffee/60">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-caramel-700 shadow-sm">
                    <MapPin className="h-3.5 w-3.5" />
                  </span>
                  <span className="pt-1.5 leading-snug">{settings?.address ?? 'Ask our team for directions.'}</span>
                </p>
              </div>
              <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
                <Button fullWidth onClick={() => navigate('/menu')} rightIcon={<ArrowRight className="h-4 w-4" />}>
                  {cancelled ? 'Browse Menu' : 'Order Again'}
                </Button>
                <Link
                  to="/"
                  className="inline-flex h-11 items-center justify-center rounded-xl border border-espresso/15 px-4 text-sm font-semibold text-espresso transition hover:bg-white"
                >
                  Home
                </Link>
              </div>
              {!cancelled ? (
                <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] font-medium text-coffee/40">
                  {order.orderType === 'PARCEL' ? <PackageCheck className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
                  {order.orderType === 'PARCEL' ? 'Keep this page open for live pickup updates.' : 'Keep this page open for live updates.'}
                </p>
              ) : null}
            </motion.section>
          </div>
        </div>
      </div>
    </div>
  );
}
