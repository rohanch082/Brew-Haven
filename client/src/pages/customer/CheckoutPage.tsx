import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Banknote,
  Check,
  CreditCard,
  Landmark,
  Loader2,
  LockKeyhole,
  MapPin,
  MessageSquare,
  Pencil,
  Phone,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  UserRound,
  UtensilsCrossed,
} from 'lucide-react';
import { CustomerNav } from '../../components/customer/CustomerNav';
import { Button } from '../../components/ui/Button';
import { EmptyState, ErrorPanel, FullPageLoader, ImageWithFallback, Skeleton, VegBadge } from '../../components/ui/Feedback';
import { useCart } from '../../context/CartContext';
import { usePublicSettings } from '../../context/SettingsContext';
import { useToast } from '../../context/ToastContext';
import { ApiError, api, getErrorMessage } from '../../lib/api';
import { cn, formatINR, lineCustomizationSummary } from '../../lib/format';
import type { CreatedOrderResponse, OrderType, TableOption } from '../../types';

type PaymentChoice = 'ONLINE' | 'COUNTER';

function makeIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `order-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function normalizePhone(value: string): string {
  let digits = value.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  return digits;
}

function CheckoutSteps() {
  const steps = [
    { label: 'Your bag', state: 'done' as const },
    { label: 'Details', state: 'current' as const },
    { label: 'Payment', state: 'upcoming' as const },
  ];
  return (
    <ol className="flex items-center gap-1.5 text-xs font-semibold sm:gap-2.5">
      {steps.map((step, index) => (
        <li key={step.label} className="flex items-center gap-1.5 sm:gap-2.5">
          <span
            className={cn(
              'flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold',
              step.state === 'done' && 'bg-espresso text-cream',
              step.state === 'current' && 'bg-caramel text-espresso-950',
              step.state === 'upcoming' && 'border border-espresso/15 bg-white text-coffee/40',
            )}
          >
            {step.state === 'done' ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : index + 1}
          </span>
          <span className={step.state === 'upcoming' ? 'text-coffee/40' : 'text-espresso'}>{step.label}</span>
          {index < steps.length - 1 ? <span className="mx-0.5 h-px w-4 bg-espresso/15 sm:w-7" /> : null}
        </li>
      ))}
    </ol>
  );
}

export default function CheckoutPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { settings, paymentMode, loading: settingsLoading, error: settingsError, refresh: refreshSettings } = usePublicSettings();
  const {
    lines,
    orderContext,
    couponCode,
    quote,
    quoteLoading,
    quoteError,
    refreshQuote,
    setOrderContext,
    openCart,
    clearCart,
  } = useCart();

  const [tables, setTables] = useState<TableOption[]>([]);
  const [tablesLoading, setTablesLoading] = useState(true);
  const [tablesError, setTablesError] = useState<string | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [pickupInstructions, setPickupInstructions] = useState('');
  const [paymentChoice, setPaymentChoice] = useState<PaymentChoice>('ONLINE');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string>(makeIdempotencyKey());

  const loadTables = useCallback(async () => {
    setTablesLoading(true);
    setTablesError(null);
    try {
      const data = await api<{ tables: TableOption[] }>('/public/tables');
      setTables(data.tables);
    } catch (error) {
      setTablesError(getErrorMessage(error));
    } finally {
      setTablesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTables();
  }, [loadTables]);

  const onlineAvailable = Boolean(settings?.onlinePaymentEnabled && paymentMode !== 'unavailable');
  const counterAvailable = Boolean(settings?.payAtCounterEnabled);
  const isParcel = orderContext?.orderType === 'PARCEL';
  const effectiveChoice: PaymentChoice | null = isParcel
    ? onlineAvailable
      ? 'ONLINE'
      : null
    : onlineAvailable && counterAvailable
      ? paymentChoice
      : onlineAvailable
        ? 'ONLINE'
        : counterAvailable
          ? 'COUNTER'
          : null;

  useEffect(() => {
    if (!orderContext) return;
    if (orderContext.orderType === 'PARCEL') {
      setPaymentChoice('ONLINE');
      return;
    }
    setPaymentChoice((current) => {
      if (current === 'ONLINE' && onlineAvailable) return 'ONLINE';
      if (current === 'COUNTER' && counterAvailable) return 'COUNTER';
      if (onlineAvailable) return 'ONLINE';
      if (counterAvailable) return 'COUNTER';
      return current;
    });
  }, [orderContext, onlineAvailable, counterAvailable]);

  const pricedFingerprint = useMemo(
    () =>
      JSON.stringify({
        items: lines.map((line) => ({
          lineId: line.lineId,
          menuItemId: line.menuItemId,
          sizeId: line.sizeId,
          addOnIds: line.addOns.map((addOn) => addOn.id),
          quantity: line.quantity,
        })),
        context: orderContext,
        couponCode: couponCode || null,
        effectiveChoice,
        customerPhone: normalizePhone(customerPhone),
        pickupInstructions: pickupInstructions.trim(),
      }),
    [lines, orderContext, couponCode, effectiveChoice, customerPhone, pickupInstructions],
  );

  useEffect(() => {
    idempotencyKeyRef.current = makeIdempotencyKey();
  }, [pricedFingerprint]);

  const selectedTable = useMemo(
    () => (orderContext?.orderType === 'DINE_IN' ? tables.find((table) => table.id === orderContext.tableId) ?? null : null),
    [orderContext, tables],
  );
  const tableIsValid =
    orderContext?.orderType !== 'DINE_IN' || Boolean(orderContext.tableId && selectedTable);

  const chooseType = (type: OrderType) => {
    if (!settings) return;
    if (type === 'DINE_IN' && !settings.dineInEnabled) return;
    if (type === 'PARCEL' && !settings.parcelEnabled) return;
    setErrors((previous) => ({ ...previous, context: '' }));
    if (type === 'PARCEL') {
      setOrderContext({ orderType: 'PARCEL', tableId: null, tableNumber: null });
    } else {
      const existing = tables.find((table) => table.id === orderContext?.tableId);
      setOrderContext({ orderType: 'DINE_IN', tableId: existing?.id ?? null, tableNumber: existing?.number ?? null });
    }
  };

  const chooseTable = (table: TableOption) => {
    setErrors((previous) => ({ ...previous, context: '' }));
    setOrderContext({ orderType: 'DINE_IN', tableId: table.id, tableNumber: table.number });
  };

  const clearError = (field: string) => {
    setErrors((previous) => (previous[field] ? { ...previous, [field]: '' } : previous));
    setSubmitError(null);
  };

  const validate = (): Record<string, string> => {
    const next: Record<string, string> = {};
    if (!settings?.acceptOrders) next.context = 'We’re not accepting new orders right now.';
    if (!orderContext) {
      next.context = 'Choose Dine-In or Parcel to continue.';
    } else if (orderContext.orderType === 'DINE_IN') {
      if (!selectedTable) next.context = 'Please select your table for dine-in.';
    } else if (orderContext.orderType === 'PARCEL' && !settings?.parcelEnabled) {
      next.context = 'Parcel ordering is currently unavailable.';
    }
    if (orderContext?.orderType === 'DINE_IN' && !settings?.dineInEnabled) {
      next.context = 'Dine-in ordering is currently unavailable.';
    }
    if (customerName.trim().length > 80) next.name = 'Name must be 80 characters or less.';
    const phone = normalizePhone(customerPhone);
    if (phone && !/^[6-9]\d{9}$/.test(phone)) {
      next.phone = 'Enter a valid 10-digit Indian mobile number.';
    } else if (orderContext?.orderType === 'PARCEL' && !phone) {
      next.phone = 'A mobile number is required for parcel order updates.';
    }
    if (pickupInstructions.trim().length > 200) next.pickup = 'Pickup instructions must be 200 characters or less.';
    if (!quote && !quoteLoading) next.cart = 'We could not price your bag. Please review it and try again.';
    if (couponCode && quote && !quote.coupon.valid) next.cart = 'Remove or fix the coupon in your bag to continue.';
    if (!effectiveChoice) next.payment = 'No payment method is available right now. Please try again shortly.';
    if (lines.length === 0) next.cart = 'Your bag is empty.';
    return next;
  };

  const canSubmit = Boolean(
    lines.length > 0 &&
      orderContext &&
      tableIsValid &&
      quote &&
      !quoteLoading &&
      !quoteError &&
      !(couponCode && quote && !quote.coupon.valid) &&
      effectiveChoice &&
      settings?.acceptOrders &&
      ((orderContext.orderType === 'DINE_IN' && settings.dineInEnabled) || (orderContext.orderType === 'PARCEL' && settings.parcelEnabled)),
  );

  const placeOrder = async () => {
    if (submitting) return;
    const validationErrors = validate();
    const realErrors = Object.fromEntries(Object.entries(validationErrors).filter(([, value]) => Boolean(value)));
    setErrors(validationErrors);
    setSubmitError(null);
    setErrorCode(null);
    if (Object.keys(realErrors).length > 0) {
      toast.error('Please check the highlighted details', Object.values(realErrors)[0]);
      return;
    }
    if (!orderContext || !quote || !effectiveChoice) return;

    setSubmitting(true);
    try {
      const response = await api<CreatedOrderResponse>('/public/orders', {
        method: 'POST',
        body: {
          idempotencyKey: idempotencyKeyRef.current,
          items: lines.map((line) => ({
            lineId: line.lineId,
            menuItemId: line.menuItemId,
            sizeId: line.sizeId,
            addOnIds: line.addOns.map((addOn) => addOn.id),
            quantity: line.quantity,
            sugarPreference: line.sugarPreference || null,
            icePreference: line.icePreference || null,
            specialInstructions: line.specialInstructions.trim() || null,
          })),
          orderType: orderContext.orderType,
          tableId: orderContext.orderType === 'DINE_IN' ? orderContext.tableId : null,
          tableNumber: orderContext.orderType === 'DINE_IN' ? orderContext.tableNumber : null,
          customerName: customerName.trim() || null,
          customerPhone: normalizePhone(customerPhone) || null,
          pickupInstructions: orderContext.orderType === 'PARCEL' ? pickupInstructions.trim() || null : null,
          couponCode: couponCode && quote.coupon.valid ? couponCode : null,
          paymentChoice: effectiveChoice,
        },
      });
      const token = response.order.trackingToken;
      toast.success(
        response.paymentRequired ? 'Order saved — complete your payment' : 'Order placed successfully',
        response.paymentRequired ? 'Your order goes to the kitchen once payment is confirmed.' : `Order ${response.order.orderNumber} is on its way to the kitchen.`,
      );
      clearCart();
      if (response.paymentRequired) navigate(`/payment/${token}`, { replace: true });
      else navigate(`/order/${token}?success=1`, { replace: true });
    } catch (error) {
      const message = getErrorMessage(error);
      setSubmitError(message);
      if (error instanceof ApiError) {
        setErrorCode(error.code);
        if (error.code === 'ITEM_UNAVAILABLE' || error.code === 'COUPON_INVALID' || error.code === 'COUPON_EXHAUSTED') {
          refreshQuote();
        }
      }
      toast.error('Could not place your order', message);
    } finally {
      setSubmitting(false);
    }
  };

  if (settingsLoading && !settings) {
    return (
      <div className="min-h-[100dvh] bg-warm-radial">
        <CustomerNav showContext={false} />
        <FullPageLoader label="Setting the table…" />
      </div>
    );
  }

  if (settingsError && !settings) {
    return (
      <div className="min-h-[100dvh] bg-warm-radial">
        <CustomerNav showContext={false} />
        <div className="container-page py-16">
          <ErrorPanel
            title="Checkout is unavailable"
            message={settingsError}
            onRetry={() => void refreshSettings()}
            className="mx-auto max-w-xl"
          />
        </div>
      </div>
    );
  }

  if (lines.length === 0) {
    return (
      <div className="min-h-[100dvh] bg-warm-radial">
        <CustomerNav showContext={false} />
        <div className="container-page py-16">
          <EmptyState
            icon={ShoppingBag}
            title="Your bag is empty"
            description="Add something delicious from the menu, then come back here to check out."
            action={
              <Button onClick={() => navigate('/menu')} rightIcon={<ArrowRight className="h-4 w-4" />}>
                Browse Menu
              </Button>
            }
            className="mx-auto max-w-xl"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-warm-radial pb-20">
      <CustomerNav showContext={false} />

      <div className="container-page py-6 sm:py-9">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Link
              to="/menu"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-coffee/50 transition hover:text-espresso"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to menu
            </Link>
            <p className="eyebrow mt-4">Checkout</p>
            <h1 className="mt-1.5 font-display text-[38px] font-bold leading-[1.03] tracking-[-0.02em] text-espresso sm:text-[46px]">
              Almost there.
            </h1>
            <p className="mt-2 max-w-lg text-sm leading-relaxed text-coffee/55">
              Tell us where to bring your order. No account or sign-up needed.
            </p>
          </div>
          <CheckoutSteps />
        </div>

        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1.12fr_0.88fr]">
          <div className="space-y-5">
            {/* 1 · Order type and table */}
            <motion.section
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.05, duration: 0.4 }}
              className="card-surface p-5 sm:p-6"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-espresso font-display text-base font-bold text-cream">
                  1
                </span>
                <div>
                  <h2 className="font-display text-[23px] font-bold leading-tight text-espresso">How should we serve you?</h2>
                  <p className="mt-1 text-[13px] text-coffee/55">Choose dine-in at your table, or pick up a parcel at the counter.</p>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3">
                {(
                  [
                    { type: 'DINE_IN' as OrderType, title: 'Dine-In', subtitle: 'We’ll serve it at your table', icon: UtensilsCrossed, enabled: Boolean(settings?.dineInEnabled) },
                    { type: 'PARCEL' as OrderType, title: 'Parcel', subtitle: 'Pay online, collect at counter', icon: ShoppingBag, enabled: Boolean(settings?.parcelEnabled) },
                  ]
                ).map((option) => {
                  const active = orderContext?.orderType === option.type;
                  const Icon = option.icon;
                  return (
                    <motion.button
                      key={option.type}
                      type="button"
                      whileTap={option.enabled ? { scale: 0.98 } : undefined}
                      onClick={() => chooseType(option.type)}
                      disabled={!option.enabled || !settings?.acceptOrders}
                      aria-pressed={active}
                      className={cn(
                        'relative flex items-center gap-3 rounded-2xl border p-3.5 text-left transition disabled:cursor-not-allowed disabled:opacity-45',
                        active ? 'border-caramel bg-caramel-50 ring-2 ring-caramel/20' : 'border-espresso/10 bg-white hover:border-caramel/50',
                      )}
                    >
                      <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', active ? 'bg-espresso text-cream' : 'bg-cream text-espresso')}>
                        <Icon className="h-[18px] w-[18px]" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-bold text-espresso">{option.title}</span>
                        <span className="mt-0.5 block text-[11.5px] leading-snug text-coffee/50">{option.subtitle}</span>
                      </span>
                      {active ? (
                        <span className="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-caramel text-espresso-950">
                          <Check className="h-3 w-3" strokeWidth={3} />
                        </span>
                      ) : null}
                    </motion.button>
                  );
                })}
              </div>

              <AnimatePresence mode="wait" initial={false}>
                {orderContext?.orderType === 'DINE_IN' ? (
                  <motion.div
                    key="checkout-table"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2 }}
                    className="mt-5"
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-bold text-espresso">Table number</p>
                      {selectedTable ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-caramel-700">
                          <MapPin className="h-3.5 w-3.5" /> Table {selectedTable.number} selected
                        </span>
                      ) : (
                        <span className="text-xs text-coffee/45">Pick your table below</span>
                      )}
                    </div>
                    {tablesLoading ? (
                      <div className="mt-3 grid grid-cols-5 gap-2 sm:grid-cols-6">
                        {Array.from({ length: 12 }).map((_, index) => (
                          <Skeleton key={index} className="h-[52px] w-full" />
                        ))}
                      </div>
                    ) : tablesError ? (
                      <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-3">
                        <p className="text-xs font-medium text-red-700">Could not load tables. {tablesError}</p>
                        <button type="button" onClick={() => void loadTables()} className="shrink-0 text-xs font-bold text-red-700 underline">
                          Retry
                        </button>
                      </div>
                    ) : tables.length === 0 ? (
                      <p className="mt-3 rounded-2xl border border-espresso/10 bg-cream/70 px-4 py-3 text-sm text-coffee/55">
                        No tables are active right now. Please choose Parcel or ask our team.
                      </p>
                    ) : (
                      <div className="thin-scrollbar mt-3 grid max-h-[190px] grid-cols-4 gap-2 overflow-y-auto pr-1 sm:grid-cols-6">
                        {tables.map((table) => {
                          const active = orderContext.tableId === table.id;
                          return (
                            <motion.button
                              key={table.id}
                              type="button"
                              whileTap={{ scale: 0.93 }}
                              onClick={() => chooseTable(table)}
                              aria-pressed={active}
                              title={table.label ?? `Table ${table.number}`}
                              className={cn(
                                'flex h-[52px] flex-col items-center justify-center rounded-xl border text-center transition',
                                active
                                  ? 'border-espresso bg-espresso text-cream shadow-soft'
                                  : 'border-espresso/10 bg-white text-espresso hover:border-caramel/60 hover:bg-caramel-50',
                              )}
                            >
                              <span className={cn('text-[9px] font-semibold uppercase tracking-[0.14em]', active ? 'text-cream/55' : 'text-coffee/40')}>
                                Table
                              </span>
                              <span className="text-lg font-bold leading-none">{table.number}</span>
                            </motion.button>
                          );
                        })}
                      </div>
                    )}
                  </motion.div>
                ) : orderContext?.orderType === 'PARCEL' ? (
                  <motion.div
                    key="checkout-parcel"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2 }}
                    className="mt-5 flex items-start gap-3 rounded-2xl border border-espresso/10 bg-cream/70 px-4 py-3.5"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-caramel-700 shadow-sm">
                      <ShoppingBag className="h-[17px] w-[17px]" />
                    </span>
                    <p className="text-[12.5px] leading-relaxed text-coffee/60">
                      <span className="font-semibold text-espresso">Pay-first pickup.</span> Parcel orders are confirmed only
                      after online payment. We’ll prepare everything fresh and keep it ready at the counter.
                    </p>
                  </motion.div>
                ) : null}
              </AnimatePresence>

              {errors.context ? (
                <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-tomato">
                  <AlertCircle className="h-3.5 w-3.5" /> {errors.context}
                </p>
              ) : null}
            </motion.section>

            {/* 2 · Customer details */}
            <motion.section
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1, duration: 0.4 }}
              className="card-surface p-5 sm:p-6"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-espresso font-display text-base font-bold text-cream">
                  2
                </span>
                <div>
                  <h2 className="font-display text-[23px] font-bold leading-tight text-espresso">Your details</h2>
                  <p className="mt-1 text-[13px] text-coffee/55">
                    Just the essentials — no account, no passwords, no fuss.
                  </p>
                </div>
              </div>

              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="customer-name" className="field-label">
                    Your name <span className="ml-1 text-xs font-normal text-coffee/40">Optional</span>
                  </label>
                  <div className="relative">
                    <UserRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-coffee/40" />
                    <input
                      id="customer-name"
                      type="text"
                      value={customerName}
                      onChange={(event) => {
                        setCustomerName(event.target.value);
                        clearError('name');
                      }}
                      maxLength={80}
                      autoComplete="name"
                      placeholder={orderContext?.orderType === 'DINE_IN' ? 'So we can greet you by name' : 'Name for your order'}
                      className={cn('field-input pl-11', errors.name && 'border-tomato/70')}
                      aria-invalid={Boolean(errors.name)}
                    />
                  </div>
                  {errors.name ? <p className="mt-1.5 text-xs font-medium text-tomato">{errors.name}</p> : null}
                </div>

                <div>
                  <label htmlFor="customer-phone" className="field-label">
                    Mobile number{' '}
                    {orderContext?.orderType === 'DINE_IN' ? (
                      <span className="ml-1 text-xs font-normal text-coffee/40">Optional</span>
                    ) : (
                      <span className="ml-1 text-xs font-normal text-caramel-700">Required for updates</span>
                    )}
                  </label>
                  <div className="relative">
                    <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-coffee/40" />
                    <span className="pointer-events-none absolute left-10 top-1/2 -translate-y-1/2 text-sm font-medium text-coffee/40">
                      +91
                    </span>
                    <input
                      id="customer-phone"
                      type="tel"
                      inputMode="numeric"
                      value={customerPhone}
                      onChange={(event) => {
                        setCustomerPhone(event.target.value);
                        clearError('phone');
                      }}
                      maxLength={14}
                      autoComplete="tel-national"
                      placeholder="98765 43210"
                      className={cn('field-input pl-[68px]', errors.phone && 'border-tomato/70')}
                      aria-invalid={Boolean(errors.phone)}
                    />
                  </div>
                  {errors.phone ? (
                    <p className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-tomato">
                      <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" /> {errors.phone}
                    </p>
                  ) : (
                    <p className="mt-1.5 text-xs text-coffee/45">
                      {orderContext?.orderType === 'PARCEL'
                        ? 'We’ll use it only for pickup updates.'
                        : 'Optional — helps us find you if needed.'}
                    </p>
                  )}
                </div>
              </div>

              <AnimatePresence initial={false}>
                {orderContext?.orderType === 'PARCEL' ? (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="pt-4">
                      <label htmlFor="pickup-instructions" className="field-label">
                        Pickup instructions <span className="ml-1 text-xs font-normal text-coffee/40">Optional</span>
                      </label>
                      <div className="relative">
                        <MessageSquare className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-coffee/40" />
                        <textarea
                          id="pickup-instructions"
                          rows={2}
                          value={pickupInstructions}
                          onChange={(event) => {
                            setPickupInstructions(event.target.value);
                            clearError('pickup');
                          }}
                          maxLength={200}
                          placeholder="e.g. I’ll wait near the pickup counter, no cutlery needed…"
                          className={cn('field-input resize-none pl-11 text-sm', errors.pickup && 'border-tomato/70')}
                        />
                      </div>
                      {errors.pickup ? <p className="mt-1.5 text-xs font-medium text-tomato">{errors.pickup}</p> : null}
                    </div>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </motion.section>

            {/* 3 · Payment */}
            <motion.section
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.15, duration: 0.4 }}
              className="card-surface p-5 sm:p-6"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-espresso font-display text-base font-bold text-cream">
                  3
                </span>
                <div>
                  <h2 className="font-display text-[23px] font-bold leading-tight text-espresso">Payment</h2>
                  <p className="mt-1 text-[13px] text-coffee/55">
                    {orderContext?.orderType === 'PARCEL'
                      ? 'Parcel orders are paid online before pickup.'
                      : 'Pay securely online now, or settle at the counter.'}
                  </p>
                </div>
              </div>

              {!effectiveChoice ? (
                <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3.5 text-sm text-red-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>
                    {isParcel
                      ? 'Online payment is currently unavailable, so parcel ordering is paused. Switch to Dine-In to pay at the counter, or try again shortly.'
                      : 'No payment method is available right now. Please try again shortly.'}
                  </p>
                </div>
              ) : orderContext?.orderType === 'PARCEL' ? (
                <div className="mt-5 rounded-2xl border border-caramel/35 bg-caramel-50 p-4">
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-caramel-700 shadow-sm">
                      <LockKeyhole className="h-[18px] w-[18px]" />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-espresso">Pay online to confirm your parcel</p>
                      <p className="mt-1 text-[12.5px] leading-relaxed text-coffee/60">
                        Choose UPI, debit/credit card or net banking on the next step. Your order goes to the kitchen only
                        after the payment is verified.
                      </p>
                      <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-coffee/60">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1"><Smartphone className="h-3.5 w-3.5 text-caramel-700" /> UPI</span>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1"><CreditCard className="h-3.5 w-3.5 text-caramel-700" /> Cards</span>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1"><Landmark className="h-3.5 w-3.5 text-caramel-700" /> Net Banking</span>
                      </div>
                      {paymentMode === 'demo' ? (
                        <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11.5px] font-medium text-amber-800">
                          Sandbox mode is on: you’ll test the payment flow on the next step. No real money is charged.
                        </p>
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="mt-5 space-y-3">
                  {onlineAvailable ? (
                    <button
                      type="button"
                      onClick={() => setPaymentChoice('ONLINE')}
                      aria-pressed={effectiveChoice === 'ONLINE'}
                      className={cn(
                        'flex w-full items-start gap-3 rounded-2xl border p-4 text-left transition',
                        effectiveChoice === 'ONLINE'
                          ? 'border-caramel bg-caramel-50 ring-2 ring-caramel/20'
                          : 'border-espresso/10 bg-white hover:border-caramel/50',
                      )}
                    >
                      <span className={cn('mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', effectiveChoice === 'ONLINE' ? 'bg-espresso text-cream' : 'bg-cream text-espresso')}>
                        <LockKeyhole className="h-[18px] w-[18px]" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-espresso">Pay Online</span>
                          <span className={cn('flex h-5 w-5 items-center justify-center rounded-full border', effectiveChoice === 'ONLINE' ? 'border-caramel bg-caramel text-espresso-950' : 'border-espresso/20 bg-white')}>
                            {effectiveChoice === 'ONLINE' ? <Check className="h-3 w-3" strokeWidth={3} /> : null}
                          </span>
                        </span>
                        <span className="mt-1 block text-[12.5px] leading-relaxed text-coffee/55">
                          UPI, debit/credit cards and net banking.{' '}
                          {paymentMode === 'razorpay' ? 'Secured by Razorpay.' : 'Secure server-side verification.'}
                        </span>
                        <span className="mt-2 flex flex-wrap gap-1.5 text-[10.5px] font-semibold text-coffee/55">
                          <span className="rounded-full bg-white px-2 py-0.5">UPI</span>
                          <span className="rounded-full bg-white px-2 py-0.5">Cards</span>
                          <span className="rounded-full bg-white px-2 py-0.5">Net Banking</span>
                        </span>
                        {paymentMode === 'demo' ? (
                          <span className="mt-2 block text-[11px] font-medium text-amber-700">
                            Sandbox mode: a test payment screen follows. No real money is charged.
                          </span>
                        ) : null}
                      </span>
                    </button>
                  ) : null}

                  {counterAvailable ? (
                    <button
                      type="button"
                      onClick={() => setPaymentChoice('COUNTER')}
                      aria-pressed={effectiveChoice === 'COUNTER'}
                      className={cn(
                        'flex w-full items-start gap-3 rounded-2xl border p-4 text-left transition',
                        effectiveChoice === 'COUNTER'
                          ? 'border-caramel bg-caramel-50 ring-2 ring-caramel/20'
                          : 'border-espresso/10 bg-white hover:border-caramel/50',
                      )}
                    >
                      <span className={cn('mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', effectiveChoice === 'COUNTER' ? 'bg-espresso text-cream' : 'bg-cream text-espresso')}>
                        <Banknote className="h-[18px] w-[18px]" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-espresso">Pay at Counter</span>
                          <span className={cn('flex h-5 w-5 items-center justify-center rounded-full border', effectiveChoice === 'COUNTER' ? 'border-caramel bg-caramel text-espresso-950' : 'border-espresso/20 bg-white')}>
                            {effectiveChoice === 'COUNTER' ? <Check className="h-3 w-3" strokeWidth={3} /> : null}
                          </span>
                        </span>
                        <span className="mt-1 block text-[12.5px] leading-relaxed text-coffee/55">
                          For dine-in only. Your order goes to the kitchen right away and stays marked{' '}
                          <span className="font-semibold text-espresso">unpaid</span> until you settle at the counter.
                        </span>
                      </span>
                    </button>
                  ) : null}
                </div>
              )}

              {errors.payment ? (
                <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-tomato">
                  <AlertCircle className="h-3.5 w-3.5" /> {errors.payment}
                </p>
              ) : null}
            </motion.section>
          </div>

          {/* Order summary */}
          <motion.aside
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.12, duration: 0.42 }}
            className="lg:sticky lg:top-[96px]"
          >
            <div className="card-surface overflow-hidden">
              <div className="flex items-center justify-between border-b border-espresso/[0.07] px-5 py-4">
                <div>
                  <p className="eyebrow">Your order</p>
                  <h2 className="mt-0.5 font-display text-[22px] font-bold leading-none text-espresso">
                    {lines.length} {lines.length === 1 ? 'item' : 'items'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={openCart}
                  className="inline-flex items-center gap-1.5 rounded-full border border-espresso/12 bg-white px-3 py-1.5 text-xs font-semibold text-espresso transition hover:border-caramel/60"
                >
                  <Pencil className="h-3.5 w-3.5" /> Edit bag
                </button>
              </div>

              <div className="thin-scrollbar max-h-[310px] overflow-y-auto px-5 py-4">
                <div className="space-y-3.5">
                  {lines.map((line) => {
                    const quoted = quote?.lines.find((entry) => entry.lineId === line.lineId);
                    const lineTotal = quoted?.lineTotal ?? Math.round(line.unitPrice * line.quantity * 100) / 100;
                    return (
                      <div key={line.lineId} className="flex gap-3">
                        <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-caramel-100">
                          <ImageWithFallback src={line.imageUrl} alt={line.name} className="h-full w-full object-cover" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <VegBadge isVeg={line.isVeg} />
                                <p className="truncate text-[13.5px] font-semibold text-espresso">
                                  <span className="mr-1 text-coffee/45">{line.quantity}×</span>
                                  {line.name}
                                </p>
                              </div>
                              <p className="mt-0.5 text-[11px] leading-relaxed text-coffee/50">
                                {lineCustomizationSummary(line) || line.sizeName}
                              </p>
                              {line.specialInstructions.trim() ? (
                                <p className="mt-1 text-[11px] italic leading-snug text-caramel-700">
                                  “{line.specialInstructions.trim()}”
                                </p>
                              ) : null}
                            </div>
                            <p className="shrink-0 text-[13.5px] font-bold text-espresso">{formatINR(lineTotal)}</p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-espresso/[0.07] bg-cream/40 px-5 py-4">
                {quoteError ? (
                  <ErrorPanel title="Could not price your bag" message={quoteError} onRetry={refreshQuote} className="border-0 bg-transparent py-4" />
                ) : quoteLoading && !quote ? (
                  <div className="space-y-2.5">
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-4/5" />
                    <Skeleton className="h-6 w-1/2" />
                  </div>
                ) : quote ? (
                  <div className="space-y-2.5 text-sm">
                    <div className="flex justify-between text-coffee/60">
                      <span>Subtotal</span>
                      <span className="font-medium text-espresso">{formatINR(quote.subtotal)}</span>
                    </div>
                    {quote.discount > 0 ? (
                      <div className="flex justify-between font-medium text-fresh">
                        <span>Discount {quote.coupon.code ? `(${quote.coupon.code})` : ''}</span>
                        <span>− {formatINR(quote.discount)}</span>
                      </div>
                    ) : null}
                    <div className="flex justify-between text-coffee/60">
                      <span>GST ({quote.gstPercent}%)</span>
                      <span className="font-medium text-espresso">{formatINR(quote.gstAmount)}</span>
                    </div>
                    {orderContext?.orderType === 'PARCEL' ? (
                      <div className="flex justify-between text-coffee/60">
                        <span>Packaging</span>
                        <span className="font-medium text-espresso">
                          {quote.packagingCharge > 0 ? formatINR(quote.packagingCharge) : 'Free'}
                        </span>
                      </div>
                    ) : null}
                    <div className="flex items-baseline justify-between border-t border-dashed border-espresso/15 pt-3">
                      <span className="font-bold text-espresso">Total payable</span>
                      <span className="font-display text-[26px] font-bold leading-none text-espresso">{formatINR(quote.total)}</span>
                    </div>
                    {quoteLoading ? (
                      <p className="flex items-center gap-1.5 text-[11px] text-coffee/40">
                        <Loader2 className="h-3 w-3 animate-spin" /> Updating total…
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div className="px-5 pb-5 pt-4">
                {submitError ? (
                  <div className="mb-3.5 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs leading-relaxed text-red-700">
                    <p className="flex items-start gap-1.5 font-semibold">
                      <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" /> {submitError}
                    </p>
                    {errorCode === 'NETWORK_ERROR' || errorCode === 'ORDER_BUSY' ? (
                      <p className="mt-1 pl-5 text-red-600/80">You can safely tap the button again — we won’t create a duplicate order.</p>
                    ) : null}
                  </div>
                ) : null}

                <Button
                  size="lg"
                  fullWidth
                  loading={submitting}
                  disabled={!canSubmit}
                  onClick={() => void placeOrder()}
                  rightIcon={<ArrowRight className="h-4 w-4" />}
                >
                  {effectiveChoice === 'ONLINE'
                    ? quote
                      ? `Continue to Payment · ${formatINR(quote.total)}`
                      : 'Continue to Payment'
                    : quote
                      ? `Place Order · Pay ${formatINR(quote.total)} at Counter`
                      : 'Place Order at Counter'}
                </Button>
                <p className="mt-2.5 text-center text-[11.5px] leading-relaxed text-coffee/45">
                  {effectiveChoice === 'ONLINE'
                    ? 'You’ll choose UPI, card or net banking on the next step.'
                    : 'Your order goes to the kitchen now and stays marked unpaid until you pay.'}
                </p>
                {!canSubmit && !submitting ? (
                  <p className="mt-2 text-center text-[11px] font-medium text-caramel-700">
                    Complete the order type, table (for dine-in) and details above to continue.
                  </p>
                ) : null}
                <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] font-medium text-coffee/40">
                  <ShieldCheck className="h-3.5 w-3.5 text-fresh" /> Secure checkout · Server-verified payment
                </p>
              </div>
            </div>
          </motion.aside>
        </div>
      </div>
    </div>
  );
}
