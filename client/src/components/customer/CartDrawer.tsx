import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  BadgePercent,
  Check,
  Loader2,
  MapPin,
  MessageSquare,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { formatINR, lineCustomizationSummary } from '../../lib/format';
import { Button } from '../ui/Button';
import { EmptyState, ErrorPanel, ImageWithFallback, VegBadge } from '../ui/Feedback';

export function CartDrawer() {
  const navigate = useNavigate();
  const {
    lines,
    orderContext,
    couponCode,
    isCartOpen,
    closeCart,
    cartCount,
    localSubtotal,
    quote,
    quoteLoading,
    quoteError,
    refreshQuote,
    updateQuantity,
    removeLine,
    updateNote,
    applyCoupon,
    removeCoupon,
    clearCart,
  } = useCart();
  const [couponInput, setCouponInput] = useState(couponCode);

  useEffect(() => {
    if (isCartOpen) setCouponInput(couponCode);
  }, [isCartOpen, couponCode]);

  useEffect(() => {
    if (!isCartOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeCart();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isCartOpen, closeCart]);

  if (typeof document === 'undefined') return null;

  const displayedTotal = quote?.total ?? localSubtotal;
  const couponInvalid = Boolean(couponCode && quote && !quote.coupon.valid);
  const contextReady = Boolean(orderContext && (orderContext.orderType === 'PARCEL' || orderContext.tableId));
  const canCheckout =
    lines.length > 0 && contextReady && !quoteLoading && !quoteError && Boolean(quote) && !couponInvalid;

  const handleApplyCoupon = (event: FormEvent) => {
    event.preventDefault();
    const cleaned = couponInput.trim().toUpperCase();
    setCouponInput(cleaned);
    if (cleaned) applyCoupon(cleaned);
    else removeCoupon();
  };

  const goToCheckout = () => {
    closeCart();
    if (!orderContext || !contextReady) {
      navigate(orderContext?.orderType === 'DINE_IN' ? '/order' : '/order');
      return;
    }
    navigate('/checkout');
  };

  return createPortal(
    <AnimatePresence>
      {isCartOpen ? (
        <div className="fixed inset-0 z-[140]">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            onClick={closeCart}
            className="absolute inset-0 bg-espresso-950/60 backdrop-blur-[3px]"
            aria-hidden="true"
          />
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 330, damping: 36 }}
            className="absolute right-0 top-0 flex h-full w-full max-w-[460px] flex-col bg-porcelain shadow-lift"
            role="dialog"
            aria-modal="true"
            aria-label="Shopping cart"
          >
            <div className="flex items-center justify-between border-b border-espresso/10 px-5 py-5 sm:px-6">
              <div>
                <p className="eyebrow">Your Order</p>
                <h2 className="mt-1 font-display text-[26px] font-bold leading-none text-espresso">
                  Your bag{cartCount > 0 ? <span className="ml-2 text-lg font-medium text-coffee/40">({cartCount})</span> : null}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeCart}
                aria-label="Close cart"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-espresso/10 bg-white text-espresso transition hover:border-caramel/60"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 border-b border-espresso/[0.07] bg-cream/70 px-5 py-3 sm:px-6">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-caramel-700 shadow-sm">
                  {orderContext?.orderType === 'DINE_IN' ? (
                    <UtensilsCrossed className="h-4 w-4" />
                  ) : (
                    <MapPin className="h-4 w-4" />
                  )}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-espresso">
                    {orderContext
                      ? orderContext.orderType === 'DINE_IN'
                        ? `Dine-In · Table ${orderContext.tableNumber ?? '—'}`
                        : 'Parcel / Takeaway'
                      : 'Choose how you’d like your order'}
                  </p>
                  <p className="truncate text-xs text-coffee/50">
                    {orderContext
                      ? orderContext.orderType === 'DINE_IN'
                        ? 'We’ll bring everything to your table'
                        : 'Pay online and collect at the counter'
                      : 'Dine-in needs a table · Parcel is prepaid'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  closeCart();
                  navigate(orderContext?.orderType === 'DINE_IN' && orderContext.tableNumber ? `/order?table=${orderContext.tableNumber}` : '/order');
                }}
                className="shrink-0 rounded-full border border-espresso/10 bg-white px-3 py-1.5 text-xs font-semibold text-espresso transition hover:border-caramel/60"
              >
                Edit
              </button>
            </div>

            <div className="thin-scrollbar flex-1 overflow-y-auto px-5 py-5 sm:px-6">
              {lines.length === 0 ? (
                <EmptyState
                  icon={ShoppingBag}
                  title="Your bag is empty"
                  description="Something smells amazing in the kitchen. Add a coffee, a bite or a little sweetness."
                  action={
                    <Button
                      onClick={() => {
                        closeCart();
                        navigate('/menu');
                      }}
                      rightIcon={<ArrowRight className="h-4 w-4" />}
                    >
                      Browse Menu
                    </Button>
                  }
                />
              ) : (
                <div className="space-y-4">
                  {lines.map((line) => {
                    const quoted = quote?.lines.find((entry) => entry.lineId === line.lineId);
                    const displayUnit = quoted?.unitPrice ?? line.unitPrice;
                    const displayTotal = quoted?.lineTotal ?? Math.round(displayUnit * line.quantity * 100) / 100;
                    return (
                      <motion.div
                        key={line.lineId}
                        layout
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, x: 20, height: 0 }}
                        className="rounded-2xl border border-espresso/[0.08] bg-white p-3.5 shadow-[0_6px_20px_-16px_rgba(59,36,28,0.3)]"
                      >
                        <div className="flex gap-3">
                          <div className="h-[76px] w-[76px] shrink-0 overflow-hidden rounded-xl bg-caramel-100">
                            <ImageWithFallback src={line.imageUrl} alt={line.name} className="h-full w-full object-cover" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <VegBadge isVeg={line.isVeg} />
                                  <h3 className="truncate text-[15px] font-semibold text-espresso">{line.name}</h3>
                                </div>
                                <p className="mt-1 text-xs leading-relaxed text-coffee/50">
                                  {lineCustomizationSummary(line) || line.sizeName}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => removeLine(line.lineId)}
                                className="rounded-lg p-1.5 text-coffee/35 transition hover:bg-red-50 hover:text-tomato"
                                aria-label={`Remove ${line.name}`}
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                            <div className="mt-2.5 flex items-center justify-between gap-2">
                              <div className="inline-flex items-center rounded-full border border-espresso/10 bg-cream/60">
                                <button
                                  type="button"
                                  onClick={() => updateQuantity(line.lineId, line.quantity - 1)}
                                  disabled={line.quantity <= 1}
                                  className="flex h-8 w-8 items-center justify-center rounded-full text-espresso transition hover:bg-white disabled:opacity-35"
                                  aria-label={`Decrease ${line.name} quantity`}
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <span className="w-7 text-center text-sm font-bold tabular-nums text-espresso">{line.quantity}</span>
                                <button
                                  type="button"
                                  onClick={() => updateQuantity(line.lineId, line.quantity + 1)}
                                  disabled={line.quantity >= 20}
                                  className="flex h-8 w-8 items-center justify-center rounded-full text-espresso transition hover:bg-white disabled:opacity-35"
                                  aria-label={`Increase ${line.name} quantity`}
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                              <div className="text-right">
                                <p className="text-[15px] font-bold text-espresso">{formatINR(displayTotal)}</p>
                                <p className="text-[10px] text-coffee/40">{formatINR(displayUnit)} each</p>
                              </div>
                            </div>
                          </div>
                        </div>
                        <div className="relative mt-3">
                          <MessageSquare className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-coffee/35" />
                          <input
                            type="text"
                            value={line.specialInstructions}
                            onChange={(event) => updateNote(line.lineId, event.target.value)}
                            maxLength={200}
                            placeholder="Add a note — Less Sugar, No Onion, Extra Crispy…"
                            aria-label={`Kitchen note for ${line.name}`}
                            className="w-full rounded-xl border border-espresso/[0.08] bg-cream/50 py-2 pl-8 pr-3 text-xs text-espresso transition placeholder:text-coffee/35 focus:border-caramel/60 focus:bg-white focus:ring-2 focus:ring-caramel/15"
                          />
                        </div>
                      </motion.div>
                    );
                  })}

                  <div className="flex items-center justify-between px-1 pt-1">
                    <p className="text-xs text-coffee/45">Prices update live with the menu.</p>
                    <button
                      type="button"
                      onClick={clearCart}
                      className="text-xs font-semibold text-tomato/80 transition hover:text-tomato"
                    >
                      Clear bag
                    </button>
                  </div>

                  <form onSubmit={handleApplyCoupon} className="rounded-2xl border border-espresso/[0.08] bg-white p-3.5">
                    <div className="flex items-center gap-2">
                      <BadgePercent className="h-4 w-4 text-caramel-700" />
                      <p className="text-sm font-semibold text-espresso">Have a coupon?</p>
                    </div>
                    <div className="mt-2.5 flex gap-2">
                      <input
                        type="text"
                        value={couponInput}
                        onChange={(event) => setCouponInput(event.target.value.toUpperCase())}
                        placeholder="e.g. WELCOME10"
                        aria-label="Coupon code"
                        className="min-w-0 flex-1 rounded-xl border border-espresso/12 bg-cream/40 px-3 py-2.5 text-sm font-semibold uppercase tracking-wide text-espresso placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-coffee/35 focus:border-caramel focus:bg-white focus:ring-2 focus:ring-caramel/15"
                      />
                      {couponCode ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            removeCoupon();
                            setCouponInput('');
                          }}
                          className="h-[42px]"
                        >
                          Remove
                        </Button>
                      ) : (
                        <Button type="submit" variant="secondary" size="sm" disabled={!couponInput.trim()} className="h-[42px]">
                          Apply
                        </Button>
                      )}
                    </div>
                    {couponCode ? (
                      quote?.coupon.valid ? (
                        <p className="mt-2 flex items-start gap-1.5 text-xs font-medium text-fresh">
                          <Check className="mt-px h-3.5 w-3.5 shrink-0" /> {quote.coupon.message}
                        </p>
                      ) : quoteLoading ? (
                        <p className="mt-2 flex items-center gap-1.5 text-xs text-coffee/45">
                          <Loader2 className="h-3 w-3 animate-spin" /> Checking {couponCode}…
                        </p>
                      ) : quote?.coupon.message ? (
                        <p className="mt-2 text-xs font-medium text-tomato">{quote.coupon.message}</p>
                      ) : null
                    ) : null}
                  </form>

                  {quoteError ? (
                    <ErrorPanel
                      title="Your bag needs a quick look"
                      message={quoteError}
                      onRetry={refreshQuote}
                      className="py-8"
                    />
                  ) : (
                    <div className="rounded-2xl border border-espresso/[0.08] bg-white p-4">
                      <p className="text-sm font-bold text-espresso">Bill summary</p>
                      {quoteLoading && !quote ? (
                        <div className="mt-3 space-y-2.5">
                          <div className="skeleton h-4 w-full" />
                          <div className="skeleton h-4 w-4/5" />
                          <div className="skeleton h-4 w-3/5" />
                        </div>
                      ) : quote ? (
                        <div className="mt-3 space-y-2.5 text-sm">
                          <div className="flex justify-between text-coffee/65">
                            <span>Subtotal</span>
                            <span className="font-medium text-espresso">{formatINR(quote.subtotal)}</span>
                          </div>
                          {quote.discount > 0 ? (
                            <div className="flex justify-between text-fresh">
                              <span>Discount {quote.coupon.code ? `(${quote.coupon.code})` : ''}</span>
                              <span className="font-semibold">− {formatINR(quote.discount)}</span>
                            </div>
                          ) : null}
                          <div className="flex justify-between text-coffee/65">
                            <span>GST ({quote.gstPercent}%)</span>
                            <span className="font-medium text-espresso">{formatINR(quote.gstAmount)}</span>
                          </div>
                          {orderContext?.orderType === 'PARCEL' ? (
                            <div className="flex justify-between text-coffee/65">
                              <span>Packaging</span>
                              <span className="font-medium text-espresso">
                                {quote.packagingCharge > 0 ? formatINR(quote.packagingCharge) : 'Free'}
                              </span>
                            </div>
                          ) : null}
                          <div className="mt-1 flex items-baseline justify-between border-t border-dashed border-espresso/15 pt-3">
                            <span className="font-bold text-espresso">Total payable</span>
                            <span className="font-display text-2xl font-bold text-espresso">{formatINR(quote.total)}</span>
                          </div>
                          {quoteLoading ? (
                            <p className="flex items-center gap-1.5 text-[11px] text-coffee/40">
                              <Loader2 className="h-3 w-3 animate-spin" /> Updating total…
                            </p>
                          ) : null}
                        </div>
                      ) : (
                        <p className="mt-3 text-sm text-coffee/50">Add your items to see the bill.</p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {lines.length > 0 ? (
              <div className="safe-bottom border-t border-espresso/10 bg-white/95 px-5 pb-5 pt-4 shadow-[0_-10px_30px_-24px_rgba(59,36,28,0.4)] backdrop-blur sm:px-6">
                <div className="mb-3 flex items-baseline justify-between">
                  <span className="text-sm font-medium text-coffee/55">Total</span>
                  <span className="font-display text-[26px] font-bold leading-none text-espresso">{formatINR(displayedTotal)}</span>
                </div>
                <Button
                  size="lg"
                  fullWidth
                  onClick={goToCheckout}
                  disabled={!canCheckout}
                  loading={quoteLoading && lines.length > 0}
                  rightIcon={<ArrowRight className="h-4 w-4" />}
                >
                  {!contextReady ? 'Choose order type to continue' : 'Proceed to Checkout'}
                </Button>
                {couponInvalid ? (
                  <p className="mt-2 text-center text-xs font-medium text-tomato">Remove or fix the coupon code to continue.</p>
                ) : null}
                <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] font-medium text-coffee/45">
                  <ShieldCheck className="h-3.5 w-3.5 text-fresh" /> Secure payment · UPI, Cards & Net Banking
                </p>
              </div>
            ) : null}
          </motion.aside>
        </div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
