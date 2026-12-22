import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Check,
  Clock3,
  Coffee,
  MapPin,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  UtensilsCrossed,
  WifiOff,
} from 'lucide-react';
import { CustomerNav } from '../../components/customer/CustomerNav';
import { Button } from '../../components/ui/Button';
import { ErrorPanel, Skeleton } from '../../components/ui/Feedback';
import { useCart } from '../../context/CartContext';
import { usePublicSettings } from '../../context/SettingsContext';
import { api, getErrorMessage } from '../../lib/api';
import { cn } from '../../lib/format';
import type { OrderType, TableOption } from '../../types';

const HERO_IMAGE =
  'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?auto=format&fit=crop&w=2000&q=85';

function formatClock(value: string): string {
  const [hourText, minuteText] = value.split(':');
  const hour = Number(hourText);
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour % 12 === 0 ? 12 : hour % 12;
  return `${displayHour}:${minuteText ?? '00'} ${suffix}`;
}

export default function WelcomePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const tableParam = searchParams.get('table');
  const orderPanelRef = useRef<HTMLDivElement>(null);

  const { settings, loading: settingsLoading, error: settingsError, refresh: refreshSettings } = usePublicSettings();
  const { orderContext, setOrderContext, cartCount, openCart } = useCart();

  const [tables, setTables] = useState<TableOption[]>([]);
  const [tablesLoading, setTablesLoading] = useState(true);
  const [tablesError, setTablesError] = useState<string | null>(null);
  const [orderType, setOrderType] = useState<OrderType>('DINE_IN');
  const [selectedTableId, setSelectedTableId] = useState<number | null>(null);
  const [paramState, setParamState] = useState<'none' | 'found' | 'invalid'>('none');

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

  useEffect(() => {
    if (!settings) return;
    let nextType: OrderType = orderContext?.orderType ?? 'DINE_IN';
    let nextTableId: number | null = orderContext?.tableId ?? null;
    let nextParamState: 'none' | 'found' | 'invalid' = 'none';

    if (tableParam !== null) {
      const number = Number(tableParam);
      const found = Number.isInteger(number) ? tables.find((table) => table.number === number) : undefined;
      if (found) {
        nextType = 'DINE_IN';
        nextTableId = found.id;
        nextParamState = 'found';
      } else if (!tablesLoading) {
        nextType = 'DINE_IN';
        nextTableId = null;
        nextParamState = 'invalid';
      }
    }

    if (nextType === 'DINE_IN' && !settings.dineInEnabled && settings.parcelEnabled) {
      nextType = 'PARCEL';
      nextTableId = null;
    } else if (nextType === 'PARCEL' && !settings.parcelEnabled && settings.dineInEnabled) {
      nextType = 'DINE_IN';
    }

    setOrderType(nextType);
    setSelectedTableId(nextType === 'DINE_IN' ? nextTableId : null);
    setParamState(nextParamState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tables, tablesLoading, tableParam, settings]);

  const selectedTable = useMemo(
    () => tables.find((table) => table.id === selectedTableId) ?? null,
    [tables, selectedTableId],
  );

  const bothModesDisabled = Boolean(settings && !settings.dineInEnabled && !settings.parcelEnabled);
  const ordersPaused = Boolean(settings && !settings.acceptOrders);
  const canStart = Boolean(
    settings &&
      settings.acceptOrders &&
      !bothModesDisabled &&
      ((orderType === 'DINE_IN' && settings.dineInEnabled && selectedTable) ||
        (orderType === 'PARCEL' && settings.parcelEnabled)),
  );

  const chooseOrderType = (type: OrderType) => {
    if (!settings) return;
    if (type === 'DINE_IN' && !settings.dineInEnabled) return;
    if (type === 'PARCEL' && !settings.parcelEnabled) return;
    setOrderType(type);
    if (type === 'DINE_IN' && paramState === 'invalid') setParamState('none');
  };

  const scrollToOrderPanel = () => {
    orderPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const startOrder = () => {
    if (!canStart) return;
    const table = orderType === 'DINE_IN' ? selectedTable : null;
    setOrderContext({
      orderType,
      tableId: table?.id ?? null,
      tableNumber: table?.number ?? null,
    });
    navigate(orderType === 'DINE_IN' && table ? `/menu?table=${table.number}` : '/menu');
  };

  const cafeName = settings?.cafeName ?? 'Brew Haven';

  return (
    <div className="relative min-h-[100dvh] overflow-hidden bg-espresso-950 text-porcelain">
      <img
        src={HERO_IMAGE}
        alt=""
        aria-hidden="true"
        className="absolute inset-0 h-full w-full object-cover"
        onError={(event) => {
          event.currentTarget.style.display = 'none';
        }}
      />
      <div className="absolute inset-0 bg-gradient-to-r from-espresso-950 via-espresso-950/88 to-espresso-900/35" />
      <div className="absolute inset-0 bg-gradient-to-t from-espresso-950 via-transparent to-espresso-950/45" />
      <div className="pointer-events-none absolute -left-24 top-1/4 h-72 w-72 rounded-full bg-caramel/20 blur-3xl" />
      <div className="pointer-events-none absolute -right-16 bottom-0 h-80 w-80 rounded-full bg-caramel-600/20 blur-3xl" />

      <CustomerNav transparent showContext={false} />

      <div className="container-page relative z-10 flex min-h-[100dvh] flex-col pb-8 pt-[92px] sm:pt-[104px]">
        <div className="grid flex-1 items-center gap-10 py-5 lg:grid-cols-[1.04fr_0.96fr] lg:gap-14 lg:py-9">
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            className="max-w-2xl"
          >
            <div className="inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-caramel-100 backdrop-blur-md">
              <Sparkles className="h-3.5 w-3.5 text-caramel-300" />
              {cafeName} · Specialty Coffee & Kitchen
            </div>

            <h1 className="mt-5 font-display text-[52px] font-bold leading-[0.98] tracking-[-0.025em] text-porcelain sm:text-[72px] lg:text-[84px]">
              Good Coffee.
              <span className="mt-1 block italic text-caramel-300">Great Moments.</span>
            </h1>

            <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-porcelain/75 sm:text-lg">
              Freshly brewed, freshly prepared, just for you. Browse our menu, customise every sip and bite, and we’ll
              bring it right to your table.
            </p>

            <div className="mt-7 hidden flex-wrap items-center gap-x-6 gap-y-3 text-[13px] font-medium text-porcelain/70 sm:flex">
              {['Small-batch roasts', 'Made fresh to order', 'No sign-up needed'].map((feature) => (
                <span key={feature} className="inline-flex items-center gap-2">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-caramel/25 text-caramel-200">
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </span>
                  {feature}
                </span>
              ))}
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button
                size="lg"
                variant="caramel"
                onClick={scrollToOrderPanel}
                rightIcon={<ArrowRight className="h-4 w-4" />}
                className="min-w-[210px]"
              >
                Start Your Order
              </Button>
              {cartCount > 0 ? (
                <button
                  type="button"
                  onClick={openCart}
                  className="inline-flex h-[52px] items-center gap-2 rounded-2xl border border-white/20 bg-white/10 px-5 text-sm font-semibold text-porcelain backdrop-blur-md transition hover:bg-white/15"
                >
                  <ShoppingBag className="h-4 w-4" /> View bag · {cartCount}
                </button>
              ) : null}
            </div>
          </motion.div>

          <motion.div
            ref={orderPanelRef}
            initial={{ opacity: 0, y: 30, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.7, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
            className="relative"
          >
            <div className="absolute -inset-4 -z-10 rounded-[38px] bg-caramel/15 blur-2xl" />
            <div className="rounded-[30px] border border-white/50 bg-porcelain p-5 text-espresso shadow-lift sm:p-7">
              {settingsLoading && !settings ? (
                <div className="space-y-4">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-9 w-3/4" />
                  <div className="grid grid-cols-2 gap-3">
                    <Skeleton className="h-28 w-full" />
                    <Skeleton className="h-28 w-full" />
                  </div>
                  <Skeleton className="h-28 w-full" />
                  <Skeleton className="h-13 h-[52px] w-full" />
                </div>
              ) : settingsError && !settings ? (
                <ErrorPanel
                  title="We couldn’t load the cafe"
                  message={settingsError}
                  onRetry={() => void refreshSettings()}
                  className="border-0 bg-transparent py-8"
                />
              ) : settings ? (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="eyebrow">Order in under a minute</p>
                      <h2 className="mt-1.5 font-display text-[27px] font-bold leading-[1.08] text-espresso sm:text-[30px]">
                        How would you like your order?
                      </h2>
                    </div>
                    <span
                      className={cn(
                        'mt-1 hidden shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold sm:inline-flex',
                        settings.isOpenNow
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-espresso/10 bg-cream text-coffee/55',
                      )}
                    >
                      <span className={cn('h-1.5 w-1.5 rounded-full', settings.isOpenNow ? 'bg-fresh' : 'bg-coffee/40')} />
                      {settings.isOpenNow ? 'Open now' : 'Closed now'}
                    </span>
                  </div>

                  <div className="mt-5 grid grid-cols-2 gap-3">
                    {(
                      [
                        {
                          type: 'DINE_IN' as OrderType,
                          title: 'Dine-In',
                          subtitle: 'Relax, we’ll serve you',
                          icon: UtensilsCrossed,
                          enabled: settings.dineInEnabled,
                        },
                        {
                          type: 'PARCEL' as OrderType,
                          title: 'Parcel',
                          subtitle: 'Pay online & pick up',
                          icon: ShoppingBag,
                          enabled: settings.parcelEnabled,
                        },
                      ]
                    ).map((option) => {
                      const active = orderType === option.type;
                      const Icon = option.icon;
                      return (
                        <motion.button
                          key={option.type}
                          type="button"
                          whileTap={option.enabled ? { scale: 0.975 } : undefined}
                          onClick={() => chooseOrderType(option.type)}
                          disabled={!option.enabled}
                          aria-pressed={active}
                          className={cn(
                            'relative flex flex-col items-start rounded-2xl border p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-45',
                            active
                              ? 'border-caramel bg-caramel-50 shadow-[0_10px_28px_-20px_rgba(197,139,85,0.9)] ring-2 ring-caramel/20'
                              : 'border-espresso/10 bg-white hover:border-caramel/50',
                          )}
                        >
                          <span
                            className={cn(
                              'flex h-10 w-10 items-center justify-center rounded-xl transition-colors',
                              active ? 'bg-espresso text-cream' : 'bg-cream text-espresso',
                            )}
                          >
                            <Icon className="h-[18px] w-[18px]" />
                          </span>
                          <span className="mt-3 text-[15px] font-bold text-espresso">{option.title}</span>
                          <span className="mt-0.5 text-[11.5px] leading-snug text-coffee/50">{option.subtitle}</span>
                          {active ? (
                            <motion.span
                              layoutId="order-type-check"
                              className="absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-full bg-caramel text-espresso-950"
                            >
                              <Check className="h-3 w-3" strokeWidth={3} />
                            </motion.span>
                          ) : null}
                          {!option.enabled ? (
                            <span className="mt-2 text-[10px] font-bold uppercase tracking-wider text-tomato">Unavailable</span>
                          ) : null}
                        </motion.button>
                      );
                    })}
                  </div>

                  <div className="mt-4">
                    <AnimatePresence mode="wait" initial={false}>
                      {paramState === 'found' && selectedTable && orderType === 'DINE_IN' ? (
                        <motion.div
                          key="table-found"
                          initial={{ opacity: 0, y: -6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0 }}
                          className="mb-3.5 flex items-center gap-3 rounded-2xl border border-caramel/30 bg-caramel-50 px-3.5 py-3"
                        >
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-caramel text-espresso-950">
                            <MapPin className="h-[18px] w-[18px]" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-bold leading-tight text-espresso">
                              You’re ordering from Table {selectedTable.number}
                            </p>
                            <p className="mt-0.5 text-[11.5px] text-coffee/55">Table detected from your QR code.</p>
                          </div>
                        </motion.div>
                      ) : null}
                      {paramState === 'invalid' && orderType === 'DINE_IN' ? (
                        <motion.div
                          key="table-invalid"
                          initial={{ opacity: 0, y: -6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0 }}
                          className="mb-3.5 flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700"
                        >
                          <WifiOff className="mt-0.5 h-4 w-4 shrink-0" />
                          <p>
                            <span className="font-semibold">Table {tableParam} isn’t available.</span> Pick your table below or
                            ask our team for help.
                          </p>
                        </motion.div>
                      ) : null}
                    </AnimatePresence>

                    <AnimatePresence mode="wait" initial={false}>
                      {orderType === 'DINE_IN' ? (
                        <motion.div
                          key="dine-in"
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.22 }}
                        >
                          <div className="flex items-center justify-between">
                            <p className="text-sm font-bold text-espresso">Select your table</p>
                            {selectedTable ? (
                              <span className="text-xs font-semibold text-caramel-700">Table {selectedTable.number} selected</span>
                            ) : (
                              <span className="text-xs text-coffee/45">Tap a table number</span>
                            )}
                          </div>

                          {tablesLoading ? (
                            <div className="mt-2.5 grid grid-cols-5 gap-2 sm:grid-cols-6">
                              {Array.from({ length: 12 }).map((_, index) => (
                                <Skeleton key={index} className="h-[54px] w-full" />
                              ))}
                            </div>
                          ) : tablesError ? (
                            <div className="mt-2.5 flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-3">
                              <p className="text-xs font-medium text-red-700">Could not load tables. {tablesError}</p>
                              <button
                                type="button"
                                onClick={() => void loadTables()}
                                className="shrink-0 text-xs font-bold text-red-700 underline underline-offset-2"
                              >
                                Retry
                              </button>
                            </div>
                          ) : tables.length === 0 ? (
                            <div className="mt-2.5 rounded-2xl border border-espresso/10 bg-cream/70 px-4 py-4 text-sm text-coffee/60">
                              No tables are active right now. Please choose Parcel or ask our team.
                            </div>
                          ) : (
                            <div className="thin-scrollbar mt-2.5 grid max-h-[196px] grid-cols-4 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-6">
                              {tables.map((table) => {
                                const active = selectedTableId === table.id;
                                return (
                                  <motion.button
                                    key={table.id}
                                    type="button"
                                    whileTap={{ scale: 0.93 }}
                                    onClick={() => {
                                      setSelectedTableId(table.id);
                                      if (paramState === 'invalid') setParamState('none');
                                    }}
                                    title={table.label ?? `Table ${table.number}`}
                                    aria-pressed={active}
                                    className={cn(
                                      'flex h-[54px] flex-col items-center justify-center rounded-xl border text-center transition',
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
                          <p className="mt-2.5 text-[11.5px] leading-relaxed text-coffee/45">
                            Not at a table? Switch to Parcel above and pick up at the counter.
                          </p>
                        </motion.div>
                      ) : (
                        <motion.div
                          key="parcel"
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.22 }}
                          className="rounded-2xl border border-espresso/10 bg-cream/70 px-4 py-4"
                        >
                          <div className="flex items-start gap-3">
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-caramel-700 shadow-sm">
                              <ShoppingBag className="h-[18px] w-[18px]" />
                            </span>
                            <div>
                              <p className="text-sm font-bold text-espresso">Packed with care, ready when you are.</p>
                              <p className="mt-1 text-[12.5px] leading-relaxed text-coffee/55">
                                Parcel orders are paid online before pickup. Enter your mobile number at checkout and collect
                                your order when your number is called.
                              </p>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  {ordersPaused || bothModesDisabled ? (
                    <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800">
                      {ordersPaused
                        ? 'We’re not accepting new orders right now. Please check back shortly.'
                        : 'Online ordering is paused. Please ask our team for help.'}
                    </div>
                  ) : null}

                  <Button
                    size="lg"
                    fullWidth
                    onClick={startOrder}
                    disabled={!canStart}
                    rightIcon={<ArrowRight className="h-4 w-4" />}
                    className="mt-5"
                  >
                    Start Your Order
                  </Button>

                  {cartCount > 0 ? (
                    <button
                      type="button"
                      onClick={openCart}
                      className="mt-3 block w-full text-center text-xs font-medium text-coffee/50 transition hover:text-espresso"
                    >
                      Your bag has {cartCount} {cartCount === 1 ? 'item' : 'items'} — tap to review it.
                    </button>
                  ) : null}

                  <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] font-medium text-coffee/45">
                    <ShieldCheck className="h-3.5 w-3.5 text-fresh" /> No sign-up needed · Pay online or at the counter
                  </p>
                </>
              ) : null}
            </div>
          </motion.div>
        </div>

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.45, duration: 0.6 }}
          className="mt-6 grid gap-3 border-t border-white/10 pt-6 text-[12.5px] text-porcelain/60 sm:grid-cols-3"
        >
          <div className="flex items-center gap-2.5">
            <Clock3 className="h-4 w-4 shrink-0 text-caramel-300" />
            {settings
              ? `Open daily · ${formatClock(settings.openingTime)} – ${formatClock(settings.closingTime)}`
              : 'Open daily'}
          </div>
          <div className="flex items-center gap-2.5">
            <MapPin className="h-4 w-4 shrink-0 text-caramel-300" />
            <span className="truncate">{settings?.address ?? 'Specialty coffee & kitchen'}</span>
          </div>
          <div className="flex items-center gap-2.5 sm:justify-end">
            <Coffee className="h-4 w-4 shrink-0 text-caramel-300" />
            Scan · Order · Relax
          </div>
        </motion.div>
      </div>
    </div>
  );
}
