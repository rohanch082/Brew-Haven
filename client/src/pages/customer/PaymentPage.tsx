import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CreditCard,
  Landmark,
  Loader2,
  LockKeyhole,
  Phone,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  XCircle,
} from 'lucide-react';
import { CustomerNav } from '../../components/customer/CustomerNav';
import { Button } from '../../components/ui/Button';
import { ErrorPanel, FullPageLoader, ImageWithFallback, Skeleton } from '../../components/ui/Feedback';
import { usePublicSettings } from '../../context/SettingsContext';
import { useToast } from '../../context/ToastContext';
import { api, getErrorMessage } from '../../lib/api';
import { cn, formatINR, lineCustomizationSummary, tableLabel } from '../../lib/format';
import { getSocket } from '../../lib/socket';
import type { Order, PaymentAttemptResponse, PaymentMethod } from '../../types';

interface RazorpayResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open: () => void;
  on: (event: string, handler: (...args: unknown[]) => void) => void;
}

type RazorpayConstructor = new (options: Record<string, unknown>) => RazorpayInstance;

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

let razorpayScriptPromise: Promise<void> | null = null;

function loadRazorpayScript(): Promise<void> {
  if (typeof window !== 'undefined' && window.Razorpay) return Promise.resolve();
  if (!razorpayScriptPromise) {
    razorpayScriptPromise = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>('script[data-razorpay-checkout="true"]');
      if (existing) {
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', () => reject(new Error('Could not load Razorpay Checkout.')), { once: true });
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.dataset.razorpayCheckout = 'true';
      script.onload = () => resolve();
      script.onerror = () => {
        razorpayScriptPromise = null;
        script.remove();
        reject(new Error('Could not load Razorpay Checkout. Check your connection or disable ad blockers and try again.'));
      };
      document.body.appendChild(script);
    });
  }
  return razorpayScriptPromise;
}

const DEMO_METHODS: { id: 'UPI' | 'CARD' | 'NETBANKING'; label: string; description: string; icon: typeof Smartphone }[] = [
  { id: 'UPI', label: 'UPI', description: 'GPay, PhonePe, Paytm & more', icon: Smartphone },
  { id: 'CARD', label: 'Card', description: 'Debit or credit card', icon: CreditCard },
  { id: 'NETBANKING', label: 'Net Banking', description: 'All major Indian banks', icon: Landmark },
];

export default function PaymentPage() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { settings } = usePublicSettings();

  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<PaymentAttemptResponse | null>(null);
  const [attemptLoading, setAttemptLoading] = useState(false);
  const [attemptError, setAttemptError] = useState<string | null>(null);
  const [selectedMethod, setSelectedMethod] = useState<'UPI' | 'CARD' | 'NETBANKING'>('UPI');
  const [processing, setProcessing] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [errorAction, setErrorAction] = useState<'retry' | 'refresh' | null>(null);
  const [checking, setChecking] = useState(false);

  const goToSuccess = useCallback(() => {
    navigate(`/order/${token}?success=1`, { replace: true });
  }, [navigate, token]);

  const startAttempt = useCallback(async () => {
    setAttemptLoading(true);
    setAttemptError(null);
    setPaymentError(null);
    setErrorAction(null);
    setAttempt(null);
    try {
      const result = await api<PaymentAttemptResponse>(`/public/orders/${token}/payment`, { method: 'POST' });
      if (result.alreadyPaid) {
        toast.success('Payment already confirmed');
        goToSuccess();
        return;
      }
      setAttempt(result);
    } catch (error) {
      setAttemptError(getErrorMessage(error));
    } finally {
      setAttemptLoading(false);
    }
  }, [goToSuccess, toast, token]);

  // Load the order, then create (or reuse) a payment attempt only if payment is still pending.
  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const data = await api<{ order: Order }>(`/public/orders/${token}`);
        if (!active) return;
        setOrder(data.order);
        if (data.order.paymentStatus === 'PAID' && data.order.status !== 'PENDING_PAYMENT') {
          goToSuccess();
          return;
        }
        if (data.order.status === 'CANCELLED') return;
        if (data.order.status !== 'PENDING_PAYMENT') {
          navigate(`/order/${token}`, { replace: true });
          return;
        }
        await startAttempt();
      } catch (error) {
        if (active) setLoadError(getErrorMessage(error));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // If the webhook confirms payment while this page is open, move straight to tracking.
  useEffect(() => {
    if (!token) return;
    const socket = getSocket();
    const subscribe = () => {
      socket.emit('order:subscribe', { token }, () => undefined);
    };
    const handleOrderUpdated = (updated: Order) => {
      if (!updated?.orderNumber) return;
      setOrder(updated);
      if (updated.paymentStatus === 'PAID' && updated.status !== 'PENDING_PAYMENT') {
        setProcessing(false);
        setVerifying(false);
        toast.success('Payment confirmed', 'Your order is now with the kitchen.');
        goToSuccess();
      }
    };
    if (socket.connected) subscribe();
    socket.on('connect', subscribe);
    socket.on('order:updated', handleOrderUpdated);
    return () => {
      socket.emit('order:unsubscribe', { token });
      socket.off('connect', subscribe);
      socket.off('order:updated', handleOrderUpdated);
    };
  }, [goToSuccess, toast, token]);

  const verifyRazorpayPayment = async (response: RazorpayResponse) => {
    setVerifying(true);
    setProcessing(true);
    setPaymentError(null);
    setErrorAction(null);
    try {
      const data = await api<{ order: Order }>(`/public/orders/${token}/payments/verify`, {
        method: 'POST',
        body: {
          razorpayOrderId: response.razorpay_order_id,
          razorpayPaymentId: response.razorpay_payment_id,
          signature: response.razorpay_signature,
        },
      });
      setOrder(data.order);
      if (data.order.paymentStatus === 'PAID' && data.order.status !== 'PENDING_PAYMENT') {
        toast.success('Payment successful', 'Your order is now with the kitchen.');
        goToSuccess();
      } else {
        setPaymentError('Payment is pending confirmation. Please refresh the status in a moment.');
        setErrorAction('refresh');
      }
    } catch (error) {
      const message = getErrorMessage(error);
      try {
        const check = await api<{ order: Order }>(`/public/orders/${token}`);
        setOrder(check.order);
        if (check.order.paymentStatus === 'PAID' && check.order.status !== 'PENDING_PAYMENT') {
          toast.success('Payment confirmed');
          goToSuccess();
          return;
        }
      } catch {
        /* keep the original verification error */
      }
      setPaymentError(
        `${message} If money was deducted, we’ll confirm automatically when the bank notifies us. Use “Refresh status” in a moment.`,
      );
      setErrorAction('refresh');
      toast.error('Verification pending', message);
    } finally {
      setVerifying(false);
      setProcessing(false);
    }
  };

  const payWithRazorpay = async () => {
    if (!attempt || attempt.mode !== 'razorpay' || !attempt.keyId || !attempt.razorpayOrderId) return;
    setProcessing(true);
    setPaymentError(null);
    setErrorAction(null);
    try {
      await loadRazorpayScript();
      const RazorpayCtor = window.Razorpay;
      if (!RazorpayCtor) throw new Error('Razorpay Checkout is not available.');
      const instance = new RazorpayCtor({
        key: attempt.keyId,
        amount: attempt.amount,
        currency: attempt.currency ?? 'INR',
        name: attempt.cafeName || settings?.cafeName || 'Brew Haven',
        description: `Order ${attempt.orderNumber ?? order?.orderNumber ?? ''}`,
        order_id: attempt.razorpayOrderId,
        prefill: {
          name: attempt.customerName || order?.customerName || '',
          contact: attempt.customerPhone || '',
        },
        notes: { orderNumber: attempt.orderNumber ?? order?.orderNumber ?? '' },
        theme: { color: '#3B241C' },
        modal: {
          escape: true,
          confirm_close: true,
          ondismiss: () => {
            setProcessing(false);
            setPaymentError('The payment window closed before completion. Your order is not confirmed yet and no money was captured.');
            setErrorAction('retry');
          },
        },
        handler: (response: RazorpayResponse) => {
          void verifyRazorpayPayment(response);
        },
      });
      instance.on('payment.failed', (response: unknown) => {
        const description = (response as { error?: { description?: string } })?.error?.description;
        setProcessing(false);
        setPaymentError(description || 'The payment failed at the gateway. No money was captured — you can try again.');
        setErrorAction('retry');
        toast.error('Payment failed', description || 'Please try again.');
      });
      instance.open();
    } catch (error) {
      const message = getErrorMessage(error);
      setProcessing(false);
      setPaymentError(message);
      setErrorAction('retry');
      toast.error('Could not open payment', message);
    }
  };

  const payWithDemo = async (outcome: 'success' | 'failure') => {
    if (!attempt || attempt.mode !== 'demo' || !attempt.paymentRef) return;
    setProcessing(true);
    setPaymentError(null);
    setErrorAction(null);
    try {
      const data = await api<{ order: Order }>(`/public/orders/${token}/payments/demo/complete`, {
        method: 'POST',
        body: { paymentRef: attempt.paymentRef, outcome, method: selectedMethod as PaymentMethod },
      });
      setOrder(data.order);
      if (outcome === 'success' && data.order.paymentStatus === 'PAID') {
        toast.success('Payment successful', 'Your order is now with the kitchen.');
        goToSuccess();
        return;
      }
      setPaymentError('The sandbox payment was declined. No money was charged and your order was not sent to the kitchen.');
      setErrorAction('retry');
      toast.error('Payment failed', 'Sandbox payment declined. You can try again.');
    } catch (error) {
      const message = getErrorMessage(error);
      setPaymentError(message);
      setErrorAction('retry');
      toast.error('Payment failed', message);
      setProcessing(false);
    } finally {
      setProcessing(false);
    }
  };

  const checkStatus = async () => {
    setChecking(true);
    try {
      const data = await api<{ order: Order }>(`/public/orders/${token}`);
      setOrder(data.order);
      if (data.order.paymentStatus === 'PAID' && data.order.status !== 'PENDING_PAYMENT') {
        toast.success('Payment confirmed');
        goToSuccess();
        return;
      }
      toast.info('Still waiting for confirmation', 'We have not received the bank confirmation yet. This page updates automatically.');
    } catch (error) {
      toast.error('Could not check status', getErrorMessage(error));
    } finally {
      setChecking(false);
    }
  };

  if (loading && !order) {
    return (
      <div className="min-h-[100dvh] bg-warm-radial">
        <CustomerNav showCart={false} showContext={false} />
        <FullPageLoader label="Preparing secure checkout…" />
      </div>
    );
  }

  if (loadError && !order) {
    return (
      <div className="min-h-[100dvh] bg-warm-radial">
        <CustomerNav showCart={false} showContext={false} />
        <div className="container-page py-16">
          <ErrorPanel
            title="We couldn’t open this payment"
            message={loadError}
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

  if (order.status === 'CANCELLED') {
    return (
      <div className="min-h-[100dvh] bg-warm-radial">
        <CustomerNav showCart={false} showContext={false} />
        <div className="container-page py-16">
          <div className="card-surface mx-auto max-w-lg p-8 text-center">
            <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-tomato">
              <XCircle className="h-7 w-7" />
            </span>
            <h1 className="font-display text-3xl font-bold text-espresso">This order was cancelled</h1>
            <p className="mt-2 text-sm leading-relaxed text-coffee/60">
              Order {order.orderNumber} is no longer awaiting payment. If you were charged, our team will process a refund.
            </p>
            <Button className="mt-6" onClick={() => navigate('/menu')} rightIcon={<ArrowRight className="h-4 w-4" />}>
              Back to Menu
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (order.status !== 'PENDING_PAYMENT' && order.paymentStatus === 'PAID') {
    return (
      <div className="min-h-[100dvh] bg-warm-radial">
        <CustomerNav showCart={false} showContext={false} />
        <FullPageLoader label="Taking you to your order…" />
      </div>
    );
  }

  const amount = attempt?.mode === 'demo' ? attempt.total ?? order.totalAmount : order.totalAmount;

  return (
    <div className="min-h-[100dvh] bg-warm-radial pb-20">
      <CustomerNav showCart={false} showContext={false} />

      <div className="container-page py-6 sm:py-9">
        <Link
          to="/menu"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-coffee/50 transition hover:text-espresso"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to menu
        </Link>

        <div className="mt-5 grid items-start gap-6 lg:grid-cols-[1.05fr_0.95fr]">
          <motion.section
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="card-surface overflow-hidden"
          >
            <div className="border-b border-espresso/[0.07] bg-gradient-to-br from-cream via-porcelain to-caramel-50 px-5 py-6 sm:px-7 sm:py-7">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="eyebrow flex items-center gap-1.5">
                    <LockKeyhole className="h-3.5 w-3.5" /> Secure Checkout
                  </p>
                  <h1 className="mt-2 font-display text-[32px] font-bold leading-[1.05] tracking-[-0.02em] text-espresso sm:text-[38px]">
                    Complete your payment
                  </h1>
                  <p className="mt-2 text-sm text-coffee/55">
                    Order <span className="font-semibold text-espresso">{order.orderNumber}</span> · {tableLabel(order)}
                  </p>
                </div>
                <span className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-espresso text-cream shadow-soft sm:flex">
                  <ShieldCheck className="h-5 w-5" />
                </span>
              </div>
              <div className="mt-5 flex items-baseline gap-2">
                <span className="font-display text-[42px] font-bold leading-none text-espresso sm:text-[46px]">
                  {formatINR(amount)}
                </span>
                <span className="text-xs font-medium text-coffee/45">payable now</span>
              </div>
            </div>

            <div className="p-5 sm:p-7">
              {attemptLoading && !attempt && !attemptError ? (
                <div className="space-y-4">
                  <Skeleton className="h-20 w-full rounded-2xl" />
                  <Skeleton className="h-24 w-full rounded-2xl" />
                  <Skeleton className="h-[52px] w-full rounded-2xl" />
                </div>
              ) : attemptError ? (
                <div>
                  <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-4">
                    <p className="flex items-start gap-2.5 text-sm font-semibold text-red-700">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> We couldn’t start the payment
                    </p>
                    <p className="mt-1.5 pl-6 text-[13px] leading-relaxed text-red-700/80">{attemptError}</p>
                  </div>
                  <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                    <Button onClick={() => void startAttempt()} loading={attemptLoading} leftIcon={<RefreshCw className="h-4 w-4" />}>
                      Try again
                    </Button>
                    {settings?.phone ? (
                      <a
                        href={`tel:${settings.phone.replace(/\s+/g, '')}`}
                        className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-espresso/15 px-4 text-sm font-semibold text-espresso transition hover:bg-espresso/[0.04]"
                      >
                        <Phone className="h-4 w-4" /> Call the cafe
                      </a>
                    ) : null}
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-coffee/45">
                    Your order is saved but not yet sent to the kitchen. Quote order {order.orderNumber} if you need help.
                  </p>
                </div>
              ) : verifying ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-caramel/30 bg-caramel-50 px-6 py-10 text-center">
                  <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-caramel-700 shadow-sm">
                    <Loader2 className="h-6 w-6 animate-spin" />
                  </span>
                  <h2 className="mt-4 font-display text-2xl font-bold text-espresso">Verifying your payment…</h2>
                  <p className="mt-2 max-w-sm text-sm leading-relaxed text-coffee/60">
                    Please keep this page open. We’re confirming the payment securely with the bank before sending your order
                    to the kitchen.
                  </p>
                </div>
              ) : paymentError && errorAction ? (
                <div>
                  <div className="flex flex-col items-center rounded-2xl border border-red-200 bg-red-50 px-5 py-7 text-center">
                    <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-tomato shadow-sm">
                      <AlertCircle className="h-5 w-5" />
                    </span>
                    <h2 className="mt-3 font-display text-[22px] font-bold text-espresso">
                      {errorAction === 'refresh' ? 'Payment confirmation is pending' : 'Payment not completed'}
                    </h2>
                    <p className="mt-2 max-w-md text-[13px] leading-relaxed text-coffee/60">{paymentError}</p>
                  </div>
                  <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                    {errorAction === 'refresh' ? (
                      <Button onClick={() => void checkStatus()} loading={checking} leftIcon={<RefreshCw className="h-4 w-4" />}>
                        Refresh status
                      </Button>
                    ) : (
                      <Button onClick={() => void startAttempt()} loading={attemptLoading} leftIcon={<RefreshCw className="h-4 w-4" />}>
                        Try payment again
                      </Button>
                    )}
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-coffee/45">
                    Your order stays safely saved as awaiting payment. It is sent to the kitchen only after payment is
                    verified. This page also updates automatically.
                  </p>
                </div>
              ) : attempt?.mode === 'razorpay' ? (
                <div>
                  <div className="flex items-start gap-3 rounded-2xl border border-espresso/10 bg-cream/60 px-4 py-3.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-caramel-700 shadow-sm">
                      <ShieldCheck className="h-[18px] w-[18px]" />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-espresso">Secured by Razorpay</p>
                      <p className="mt-1 text-[12.5px] leading-relaxed text-coffee/55">
                        Choose UPI, debit/credit card or net banking inside Razorpay’s secure window. We verify every payment
                        on our server before confirming your order.
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2.5">
                    {DEMO_METHODS.map((method) => {
                      const Icon = method.icon;
                      return (
                        <div key={method.id} className="rounded-2xl border border-espresso/10 bg-white px-3 py-3 text-center">
                          <Icon className="mx-auto h-5 w-5 text-caramel-700" />
                          <p className="mt-1.5 text-xs font-bold text-espresso">{method.label}</p>
                        </div>
                      );
                    })}
                  </div>

                  <Button
                    size="lg"
                    fullWidth
                    className="mt-5"
                    loading={processing}
                    onClick={() => void payWithRazorpay()}
                    leftIcon={<LockKeyhole className="h-4 w-4" />}
                  >
                    {processing ? 'Opening secure checkout…' : `Pay ${formatINR(amount)} securely`}
                  </Button>
                  <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] font-medium text-coffee/45">
                    <LockKeyhole className="h-3.5 w-3.5" /> A Razorpay payment window will open. Do not close this page.
                  </p>
                </div>
              ) : attempt?.mode === 'demo' ? (
                <div>
                  <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12.5px] leading-relaxed text-amber-800">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <p>
                      <span className="font-bold">Sandbox payment mode.</span> No real money is charged. Add Razorpay keys in
                      the server environment to switch to live payments; this simulator is disabled in production.
                    </p>
                  </div>

                  <p className="mt-5 text-sm font-bold text-espresso">Choose a payment method</p>
                  <div className="mt-2.5 grid gap-2.5 sm:grid-cols-3">
                    {DEMO_METHODS.map((method) => {
                      const active = selectedMethod === method.id;
                      const Icon = method.icon;
                      return (
                        <motion.button
                          key={method.id}
                          type="button"
                          whileTap={{ scale: 0.97 }}
                          onClick={() => setSelectedMethod(method.id)}
                          aria-pressed={active}
                          className={cn(
                            'relative rounded-2xl border px-3 py-3.5 text-center transition',
                            active ? 'border-caramel bg-caramel-50 ring-2 ring-caramel/20' : 'border-espresso/10 bg-white hover:border-caramel/50',
                          )}
                        >
                          <span className={cn('mx-auto flex h-10 w-10 items-center justify-center rounded-xl', active ? 'bg-espresso text-cream' : 'bg-cream text-espresso')}>
                            <Icon className="h-[18px] w-[18px]" />
                          </span>
                          <span className="mt-2 block text-[13px] font-bold text-espresso">{method.label}</span>
                          <span className="mt-0.5 block text-[10.5px] leading-snug text-coffee/50">{method.description}</span>
                          {active ? (
                            <span className="absolute right-2 top-2 flex h-4.5 w-4.5 h-[18px] w-[18px] items-center justify-center rounded-full bg-caramel text-espresso-950">
                              <Check className="h-3 w-3" strokeWidth={3} />
                            </span>
                          ) : null}
                        </motion.button>
                      );
                    })}
                  </div>

                  <Button
                    size="lg"
                    fullWidth
                    className="mt-5"
                    loading={processing}
                    onClick={() => void payWithDemo('success')}
                    leftIcon={<LockKeyhole className="h-4 w-4" />}
                  >
                    {processing ? 'Processing sandbox payment…' : `Pay ${formatINR(amount)} (Sandbox)`}
                  </Button>
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => void payWithDemo('failure')}
                    className="mt-3 w-full text-center text-xs font-semibold text-coffee/45 underline decoration-coffee/20 underline-offset-4 transition hover:text-tomato disabled:opacity-40"
                  >
                    Simulate a failed payment
                  </button>
                  <p className="mt-3 text-center text-[11px] font-medium text-coffee/40">
                    Server-side order release happens only after a successful sandbox payment.
                  </p>
                </div>
              ) : (
                <div className="rounded-2xl border border-espresso/10 bg-cream/60 px-4 py-4 text-sm text-coffee/60">
                  Preparing your payment options…
                </div>
              )}
            </div>
          </motion.section>

          <motion.aside
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="lg:sticky lg:top-[96px]"
          >
            <div className="card-surface overflow-hidden">
              <div className="flex items-center justify-between border-b border-espresso/[0.07] px-5 py-4">
                <div>
                  <p className="eyebrow">Order summary</p>
                  <h2 className="mt-0.5 font-display text-[22px] font-bold leading-none text-espresso">{order.orderNumber}</h2>
                </div>
                <span className="rounded-full border border-espresso/10 bg-cream px-3 py-1.5 text-[11px] font-semibold text-espresso">
                  {tableLabel(order)}
                </span>
              </div>

              <div className="thin-scrollbar max-h-[310px] overflow-y-auto px-5 py-4">
                <div className="space-y-3.5">
                  {order.items.map((item) => (
                    <div key={item.id} className="flex gap-3">
                      <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-caramel-100">
                        <ImageWithFallback src={item.imageUrl} alt={item.itemName} className="h-full w-full object-cover" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-[13.5px] font-semibold text-espresso">
                              <span className="mr-1 text-coffee/45">{item.quantity}×</span>
                              {item.itemName}
                            </p>
                            <p className="mt-0.5 text-[11px] leading-relaxed text-coffee/50">
                              {lineCustomizationSummary(item) || item.sizeName}
                            </p>
                            {item.specialInstructions ? (
                              <p className="mt-1 text-[11px] italic leading-snug text-caramel-700">“{item.specialInstructions}”</p>
                            ) : null}
                          </div>
                          <p className="shrink-0 text-[13.5px] font-bold text-espresso">{formatINR(item.lineTotal)}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="border-t border-espresso/[0.07] bg-cream/40 px-5 py-4">
                <div className="space-y-2.5 text-sm">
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
                    <span className="font-display text-[26px] font-bold leading-none text-espresso">{formatINR(order.totalAmount)}</span>
                  </div>
                </div>
              </div>

              <div className="space-y-2 px-5 py-4 text-[12px] text-coffee/55">
                <p className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-fresh" /> Your order reaches the kitchen only after
                  payment is verified on our server.
                </p>
                <p className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-fresh" /> Live order tracking opens right after payment.
                </p>
                {settings?.phone ? (
                  <p className="flex items-start gap-2">
                    <Phone className="mt-0.5 h-4 w-4 shrink-0 text-caramel-700" /> Need help? Call us at{' '}
                    <a href={`tel:${settings.phone.replace(/\s+/g, '')}`} className="font-semibold text-espresso underline underline-offset-2">
                      {settings.phone}
                    </a>
                  </p>
                ) : null}
              </div>
            </div>
          </motion.aside>
        </div>
      </div>
    </div>
  );
}
