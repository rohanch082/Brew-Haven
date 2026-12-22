import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Ban,
  Banknote,
  BellRing,
  ChefHat,
  PackageCheck,
  ReceiptText,
  UtensilsCrossed,
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { api, getErrorMessage } from '../../lib/api';
import {
  cn,
  formatDateTime,
  formatINR,
  lineCustomizationSummary,
  paymentMethodLabel,
  tableLabel,
} from '../../lib/format';
import type { Order, PaymentMethod } from '../../types';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ImageWithFallback, PaymentBadge, StatusBadge } from '../ui/Feedback';
import { Modal } from '../ui/Modal';

interface OrderDetailModalProps {
  order: Order | null;
  onClose: () => void;
  onUpdated: (order: Order) => void;
}

export function OrderDetailModal({ order, onClose, onUpdated }: OrderDetailModalProps) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [payMethod, setPayMethod] = useState<'CASH' | 'UPI' | 'CARD'>('CASH');
  const [cancelOpen, setCancelOpen] = useState(false);

  useEffect(() => {
    setBusy(null);
    setError(null);
    setPayMethod('CASH');
    setCancelOpen(false);
  }, [order?.id]);

  const performStatus = async (status: 'PREPARING' | 'READY' | 'SERVED' | 'COLLECTED' | 'CANCELLED') => {
    if (!order || busy) return;
    setBusy(status);
    setError(null);
    try {
      const data = await api<{ order: Order }>(`/staff/orders/${order.id}/status`, {
        method: 'PATCH',
        body: { status },
      });
      onUpdated(data.order);
      setCancelOpen(false);
      toast.success(
        status === 'CANCELLED' ? 'Order cancelled' : 'Order updated',
        status === 'CANCELLED' ? `${order.orderNumber} was cancelled.` : `${order.orderNumber} is now marked ${status.toLowerCase()}.`,
      );
    } catch (err) {
      const message = getErrorMessage(err);
      setError(message);
      setCancelOpen(false);
      toast.error('Could not update order', message);
    } finally {
      setBusy(null);
    }
  };

  const markPaid = async () => {
    if (!order || busy) return;
    setBusy('PAID');
    setError(null);
    try {
      const data = await api<{ order: Order }>(`/staff/orders/${order.id}/mark-paid`, {
        method: 'POST',
        body: { method: payMethod },
      });
      onUpdated(data.order);
      toast.success('Payment recorded', `${formatINR(order.totalAmount)} received via ${paymentMethodLabel(payMethod as PaymentMethod)}.`);
    } catch (err) {
      const message = getErrorMessage(err);
      setError(message);
      toast.error('Could not record payment', message);
    } finally {
      setBusy(null);
    }
  };

  const footer = order ? (
    <div className="space-y-3">
      {error ? (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
          <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" /> {error}
        </div>
      ) : null}

      {order.paymentStatus === 'UNPAID' && order.status !== 'CANCELLED' && order.status !== 'PENDING_PAYMENT' ? (
        <div className="flex flex-col gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-amber-700">
              <Banknote className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-amber-900">Collect {formatINR(order.totalAmount)}</p>
              <p className="text-[11px] text-amber-800/70">Record how the guest paid.</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={payMethod}
              onChange={(event) => setPayMethod(event.target.value as 'CASH' | 'UPI' | 'CARD')}
              aria-label="Payment method"
              className="h-9 rounded-xl border border-amber-300/70 bg-white px-2.5 text-xs font-semibold text-espresso focus:border-caramel"
            >
              <option value="CASH">Cash</option>
              <option value="UPI">UPI</option>
              <option value="CARD">Card</option>
            </select>
            <Button size="sm" variant="caramel" loading={busy === 'PAID'} disabled={Boolean(busy)} onClick={() => void markPaid()}>
              Mark Paid
            </Button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {order.status === 'NEW' ? (
          <Button
            size="sm"
            leftIcon={<ChefHat className="h-4 w-4" />}
            loading={busy === 'PREPARING'}
            disabled={Boolean(busy)}
            onClick={() => void performStatus('PREPARING')}
          >
            Start Preparing
          </Button>
        ) : null}
        {order.status === 'PREPARING' ? (
          <Button
            size="sm"
            leftIcon={<BellRing className="h-4 w-4" />}
            loading={busy === 'READY'}
            disabled={Boolean(busy)}
            onClick={() => void performStatus('READY')}
          >
            Mark Ready
          </Button>
        ) : null}
        {order.status === 'READY' ? (
          <Button
            size="sm"
            leftIcon={order.orderType === 'DINE_IN' ? <UtensilsCrossed className="h-4 w-4" /> : <PackageCheck className="h-4 w-4" />}
            loading={busy === 'SERVED' || busy === 'COLLECTED'}
            disabled={Boolean(busy)}
            onClick={() => void performStatus(order.orderType === 'DINE_IN' ? 'SERVED' : 'COLLECTED')}
          >
            {order.orderType === 'DINE_IN' ? 'Mark Served' : 'Mark Collected'}
          </Button>
        ) : null}
        {order.status !== 'CANCELLED' && order.status !== 'SERVED' && order.status !== 'COLLECTED' ? (
          <Button
            size="sm"
            variant="outline"
            leftIcon={<Ban className="h-4 w-4" />}
            disabled={Boolean(busy)}
            onClick={() => setCancelOpen(true)}
            className="text-tomato hover:bg-red-50"
          >
            Cancel Order
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" onClick={onClose} className="ml-auto">
          Close
        </Button>
      </div>
    </div>
  ) : null;

  return (
    <>
      <Modal open={Boolean(order)} onClose={onClose} className="sm:max-w-2xl" ariaLabel={order ? `Order ${order.orderNumber}` : 'Order details'}>
        {order ? (
          <>
            <div className="border-b border-espresso/[0.07] bg-gradient-to-br from-cream to-porcelain px-5 py-5 pr-14 sm:px-6">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={order.status} />
                <PaymentBadge status={order.paymentStatus} />
                <span className="rounded-full border border-espresso/10 bg-white px-2.5 py-1 text-[11px] font-semibold text-coffee/60">
                  {tableLabel(order)}
                </span>
                {order.source === 'POS' ? (
                  <span className="rounded-full border border-caramel/30 bg-caramel-50 px-2.5 py-1 text-[11px] font-semibold text-caramel-800">
                    Counter POS
                  </span>
                ) : null}
              </div>
              <h2 className="mt-2.5 font-display text-[28px] font-bold leading-none text-espresso">{order.orderNumber}</h2>
              <p className="mt-1.5 text-xs text-coffee/50">Placed {formatDateTime(order.createdAt)}</p>
            </div>

            <div className="thin-scrollbar flex-1 overflow-y-auto px-5 py-5 sm:px-6">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-espresso/[0.07] bg-cream/45 p-4">
                  <p className="eyebrow">Guest</p>
                  <p className="mt-1.5 text-sm font-semibold text-espresso">{order.customerName || 'Guest'}</p>
                  <p className="mt-0.5 text-xs text-coffee/50">{order.customerPhone || 'No phone number provided'}</p>
                  {order.source === 'POS' && order.placedByName ? (
                    <p className="mt-1.5 text-[11px] text-coffee/45">Entered by {order.placedByName}</p>
                  ) : null}
                </div>
                <div className="rounded-2xl border border-espresso/[0.07] bg-cream/45 p-4">
                  <p className="eyebrow">Service</p>
                  <p className="mt-1.5 text-sm font-semibold text-espresso">
                    {order.orderType === 'DINE_IN' ? `Dine-In · Table ${order.tableNumber ?? '—'}` : 'Parcel / Takeaway'}
                  </p>
                  <p className="mt-0.5 text-xs text-coffee/50">
                    {order.orderType === 'DINE_IN' ? order.tableLabel || 'Table service' : 'Pickup at the counter'}
                  </p>
                  {order.pickupInstructions ? (
                    <p className="mt-1.5 rounded-lg bg-white px-2.5 py-1.5 text-[11.5px] italic text-coffee/60">
                      “{order.pickupInstructions}”
                    </p>
                  ) : null}
                </div>
              </div>

              {order.notes ? (
                <div className="mt-3 rounded-2xl border border-caramel/25 bg-caramel-50 px-4 py-3 text-xs leading-relaxed text-caramel-900">
                  <span className="font-bold">Order note:</span> {order.notes}
                </div>
              ) : null}

              <div className="mt-5">
                <div className="flex items-center gap-2">
                  <ReceiptText className="h-4 w-4 text-caramel-700" />
                  <h3 className="text-sm font-bold text-espresso">Items ({order.items.reduce((sum, item) => sum + item.quantity, 0)})</h3>
                </div>
                <div className="mt-2.5 divide-y divide-espresso/[0.06] rounded-2xl border border-espresso/[0.07] bg-white px-4">
                  {order.items.map((item) => (
                    <div key={item.id} className="flex gap-3 py-3">
                      <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-caramel-100">
                        <ImageWithFallback src={item.imageUrl} alt={item.itemName} className="h-full w-full object-cover" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-espresso">
                              <span className="mr-1 text-coffee/45">{item.quantity}×</span>
                              {item.itemName}
                            </p>
                            <p className="mt-0.5 text-[11.5px] leading-relaxed text-coffee/50">
                              {lineCustomizationSummary(item) || item.sizeName}
                            </p>
                            {item.specialInstructions ? (
                              <p className="mt-1 inline-block rounded-md bg-caramel-50 px-2 py-0.5 text-[11px] italic text-caramel-800">
                                {item.specialInstructions}
                              </p>
                            ) : null}
                          </div>
                          <p className="shrink-0 text-sm font-bold text-espresso">{formatINR(item.lineTotal)}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <div className="rounded-2xl border border-espresso/[0.07] bg-white p-4">
                  <p className="text-sm font-bold text-espresso">Bill</p>
                  <div className="mt-3 space-y-2 text-xs">
                    <div className="flex justify-between text-coffee/55">
                      <span>Subtotal</span>
                      <span className="font-medium text-espresso">{formatINR(order.subtotal)}</span>
                    </div>
                    {order.discount > 0 ? (
                      <div className="flex justify-between font-medium text-fresh">
                        <span>Discount {order.couponCode ? `(${order.couponCode})` : ''}</span>
                        <span>− {formatINR(order.discount)}</span>
                      </div>
                    ) : null}
                    <div className="flex justify-between text-coffee/55">
                      <span>GST ({order.gstPercent}%)</span>
                      <span className="font-medium text-espresso">{formatINR(order.gstAmount)}</span>
                    </div>
                    {order.orderType === 'PARCEL' ? (
                      <div className="flex justify-between text-coffee/55">
                        <span>Packaging</span>
                        <span className="font-medium text-espresso">{formatINR(order.packagingCharge)}</span>
                      </div>
                    ) : null}
                    <div className="flex items-baseline justify-between border-t border-dashed border-espresso/15 pt-2">
                      <span className="font-bold text-espresso">Total</span>
                      <span className="font-display text-lg font-bold text-espresso">{formatINR(order.totalAmount)}</span>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-espresso/[0.07] bg-white p-4">
                  <p className="text-sm font-bold text-espresso">Payment</p>
                  {order.payments && order.payments.length > 0 ? (
                    <div className="mt-3 space-y-3">
                      {order.payments.slice(0, 3).map((payment) => (
                        <div key={payment.id} className="rounded-xl bg-cream/60 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-espresso">{paymentMethodLabel(payment.method)}</span>
                            <PaymentBadge status={payment.status} kind="record" />
                          </div>
                          <p className="mt-1.5 break-all text-[11px] text-coffee/55">
                            {payment.transactionId || payment.providerOrderId || 'No transaction ID yet'}
                          </p>
                          <p className="mt-0.5 text-[10.5px] text-coffee/40">
                            {payment.provider} · {formatDateTime(payment.createdAt)}
                            {payment.signatureVerified ? ' · signature verified' : ''}
                          </p>
                          {payment.failureReason ? (
                            <p className="mt-1 text-[11px] font-medium text-red-600">{payment.failureReason}</p>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-2.5 text-xs leading-relaxed text-coffee/50">
                      No payment attempts yet. Online attempts appear here after checkout.
                    </p>
                  )}
                  {order.completedAt ? (
                    <p className="mt-3 text-[11px] text-coffee/45">Completed {formatDateTime(order.completedAt)}</p>
                  ) : null}
                  {order.cancelledAt ? (
                    <p className="mt-3 text-[11px] font-medium text-red-600">
                      Cancelled {formatDateTime(order.cancelledAt)}
                      {order.cancelReason ? ` · ${order.cancelReason}` : ''}
                    </p>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="border-t border-espresso/[0.07] bg-white/95 px-5 py-4 sm:px-6">{footer}</div>
          </>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={cancelOpen}
        title="Cancel this order?"
        description={
          order
            ? `Order ${order.orderNumber} (${formatINR(order.totalAmount)}) will be cancelled${
                order.paymentStatus === 'PAID' ? ' and any online payment will be refunded' : ''
              }. This cannot be undone.`
            : ''
        }
        confirmLabel="Yes, cancel order"
        cancelLabel="Keep order"
        danger
        loading={busy === 'CANCELLED'}
        onClose={() => setCancelOpen(false)}
        onConfirm={() => void performStatus('CANCELLED')}
      />
    </>
  );
}

export function AdminOrderItemsSummary({ order }: { order: Order }) {
  const names = order.items.map((item) => `${item.quantity}× ${item.itemName}`);
  return (
    <span className={cn('block max-w-[260px] truncate text-xs text-coffee/60')} title={names.join(', ')}>
      {names.join(', ')}
    </span>
  );
}
