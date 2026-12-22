import { Prisma } from '@prisma/client';
import type { MenuItemFull } from './pricing.js';

export const orderInclude = {
  items: { orderBy: { id: 'asc' as const }, include: { addOns: { orderBy: { id: 'asc' as const } } } },
  payments: { orderBy: { createdAt: 'desc' as const } },
  table: { select: { id: true, number: true, label: true } },
  placedBy: { select: { id: true, name: true } },
  coupon: { select: { id: true, code: true } },
} satisfies Prisma.OrderInclude;

export type FullOrder = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;
export type OrderScope = 'public' | 'staff' | 'admin';

const num = (value: Prisma.Decimal | number | string) => Number(value);

export function serializeMenuItem(item: MenuItemFull) {
  return {
    id: item.id,
    categoryId: item.categoryId,
    categoryName: item.category.name,
    name: item.name,
    description: item.description,
    imageUrl: item.imageUrl,
    basePrice: num(item.basePrice),
    isVeg: item.isVeg,
    isBestseller: item.isBestseller,
    isRecommended: item.isRecommended,
    isAvailable: item.isAvailable,
    isIced: item.isIced,
    prepTimeMinutes: item.prepTimeMinutes,
    sortOrder: item.sortOrder,
    sizes: item.sizes.map((size) => ({
      id: size.id,
      name: size.name,
      price: num(size.price),
      isDefault: size.isDefault,
      sortOrder: size.sortOrder,
    })),
    addOns: item.addOns.map((addOn) => ({
      id: addOn.id,
      name: addOn.name,
      price: num(addOn.price),
      isActive: addOn.isActive,
      sortOrder: addOn.sortOrder,
    })),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

export function serializePayment(payment: FullOrder['payments'][number]) {
  return {
    id: payment.id,
    orderId: payment.orderId,
    provider: payment.provider,
    providerOrderId: payment.providerOrderId,
    providerPaymentId: payment.providerPaymentId,
    transactionId: payment.transactionId,
    method: payment.method,
    amount: num(payment.amount),
    currency: payment.currency,
    status: payment.status,
    signatureVerified: payment.signatureVerified,
    failureReason: payment.failureReason,
    verifiedAt: payment.verifiedAt,
    createdAt: payment.createdAt,
    updatedAt: payment.updatedAt,
  };
}

export function serializeOrder(order: FullOrder, scope: OrderScope) {
  const items = order.items.map((item) => ({
    id: item.id,
    menuItemId: item.menuItemId,
    itemName: item.itemName,
    imageUrl: item.imageUrl,
    sizeName: item.sizeName,
    basePrice: num(item.basePrice),
    sizePrice: num(item.sizePrice),
    addOnsPrice: num(item.addOnsPrice),
    unitPrice: num(item.unitPrice),
    quantity: item.quantity,
    lineTotal: num(item.lineTotal),
    sugarPreference: item.sugarPreference,
    icePreference: item.icePreference,
    specialInstructions: item.specialInstructions,
    addOns: item.addOns.map((addOn) => ({ id: addOn.id, addOnId: addOn.addOnId, name: addOn.name, price: num(addOn.price) })),
  }));

  const base = {
    id: order.id,
    orderNumber: order.orderNumber,
    orderType: order.orderType,
    status: order.status,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod,
    tableNumber: order.tableNumber,
    tableLabel: order.table?.label ?? null,
    customerName: order.customerName,
    pickupInstructions: order.pickupInstructions,
    notes: order.notes,
    items,
    subtotal: num(order.subtotal),
    discount: num(order.discount),
    couponCode: order.couponCode,
    gstPercent: num(order.gstPercent),
    gstAmount: num(order.gstAmount),
    packagingCharge: num(order.packagingCharge),
    totalAmount: num(order.totalAmount),
    currency: order.currency,
    estimatedPrepMinutes: order.estimatedPrepMinutes,
    cancelReason: order.cancelReason,
    confirmedAt: order.confirmedAt,
    cancelledAt: order.cancelledAt,
    completedAt: order.completedAt,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };

  if (scope === 'public') return base;

  return {
    ...base,
    source: order.source,
    tableId: order.tableId,
    customerPhone: order.customerPhone,
    couponId: order.couponId,
    placedById: order.placedBy?.id ?? null,
    placedByName: order.placedBy?.name ?? null,
    itemCount: order.items.reduce((sum, item) => sum + item.quantity, 0),
    payments: order.payments.map(serializePayment),
  };
}

export function serializeTable(table: {
  id: number;
  number: number;
  label: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}) {
  return { ...table };
}
