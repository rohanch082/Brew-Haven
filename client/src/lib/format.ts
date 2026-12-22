import clsx, { type ClassValue } from 'clsx';
import type { Order, OrderPaymentStatus, OrderStatus, PaymentMethod, PaymentStatus, CartLine, QuoteItemInput } from '../types';

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}

const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function formatINR(value: number): string {
  return inr.format(Number.isFinite(value) ? value : 0);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-IN').format(value);
}

export function formatTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  return `${formatDate(value)}, ${formatTime(value)}`;
}

export function formatShortDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ', ' + formatTime(date);
}

export function minutesSince(value: string | Date, now = new Date()): number {
  const date = typeof value === 'string' ? new Date(value) : value;
  return Math.max(0, Math.floor((now.getTime() - date.getTime()) / 60000));
}

export function elapsedLabel(value: string | Date, now = new Date()): string {
  const minutes = minutesSince(value, now);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function toLocalInputValue(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 16);
}

export function toIsoOrNull(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export const ORDER_STATUS_META: Record<OrderStatus, { label: string; badge: string; dot: string }> = {
  PENDING_PAYMENT: { label: 'Awaiting payment', badge: 'bg-amber-50 text-amber-800 border-amber-200', dot: 'bg-amber-500' },
  NEW: { label: 'New', badge: 'bg-caramel-50 text-caramel-800 border-caramel-200', dot: 'bg-caramel' },
  PREPARING: { label: 'Preparing', badge: 'bg-orange-50 text-orange-800 border-orange-200', dot: 'bg-orange-500' },
  READY: { label: 'Ready', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200', dot: 'bg-fresh' },
  SERVED: { label: 'Served', badge: 'bg-espresso-50 text-espresso-700 border-espresso-200', dot: 'bg-espresso-400' },
  COLLECTED: { label: 'Collected', badge: 'bg-espresso-50 text-espresso-700 border-espresso-200', dot: 'bg-espresso-400' },
  CANCELLED: { label: 'Cancelled', badge: 'bg-red-50 text-red-700 border-red-200', dot: 'bg-tomato' },
};

export const PAYMENT_STATUS_META: Record<OrderPaymentStatus, { label: string; badge: string }> = {
  UNPAID: { label: 'Unpaid', badge: 'bg-red-50 text-red-700 border-red-200' },
  PENDING: { label: 'Pending', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
  PAID: { label: 'Paid', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  FAILED: { label: 'Failed', badge: 'bg-red-50 text-red-700 border-red-200' },
  REFUNDED: { label: 'Refunded', badge: 'bg-sky-50 text-sky-800 border-sky-200' },
};

export const PAYMENT_RECORD_STATUS_META: Record<PaymentStatus, { label: string; badge: string }> = {
  CREATED: { label: 'Created', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
  PAID: { label: 'Paid', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  FAILED: { label: 'Failed', badge: 'bg-red-50 text-red-700 border-red-200' },
  REFUNDED: { label: 'Refunded', badge: 'bg-sky-50 text-sky-800 border-sky-200' },
};

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  UPI: 'UPI',
  CARD: 'Card',
  NETBANKING: 'Net Banking',
  COUNTER: 'Pay at Counter',
  CASH: 'Cash',
};

export function paymentMethodLabel(method: PaymentMethod | null | undefined): string {
  return method ? PAYMENT_METHOD_LABEL[method] ?? method : '—';
}

export function isCompletedStatus(status: OrderStatus): boolean {
  return status === 'SERVED' || status === 'COLLECTED';
}

export function isActiveStatus(status: OrderStatus): boolean {
  return status === 'NEW' || status === 'PREPARING' || status === 'READY';
}

export function tableLabel(order: Pick<Order, 'orderType' | 'tableNumber'>): string {
  if (order.orderType === 'PARCEL') return 'Parcel';
  return order.tableNumber ? `Table ${order.tableNumber}` : 'Dine-In';
}

export function cartLinesToQuoteItems(lines: CartLine[]): QuoteItemInput[] {
  return lines.map((line) => ({
    lineId: line.lineId,
    menuItemId: line.menuItemId,
    sizeId: line.sizeId,
    addOnIds: line.addOns.map((addOn) => addOn.id),
    quantity: line.quantity,
  }));
}

export function lineCustomizationSummary(line: {
  sizeName: string;
  addOns: { name: string }[];
  sugarPreference?: string | null;
  icePreference?: string | null;
}): string {
  return [
    line.sizeName,
    ...line.addOns.map((addOn) => addOn.name),
    line.sugarPreference,
    line.icePreference,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function orderItemPayload(order: Order) {
  return order.items.map((item) => ({
    menuItemId: item.menuItemId,
    itemName: item.itemName,
    quantity: item.quantity,
  }));
}

export function greeting(date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}
