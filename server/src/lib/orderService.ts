import crypto from 'node:crypto';
import { Prisma, type OrderPaymentStatus, type OrderStatus, type PaymentMethod } from '@prisma/client';
import { env } from '../env.js';
import { AppError } from './http.js';
import {
  buildQuote,
  ICE_OPTIONS,
  SUGAR_OPTIONS,
  toPaise,
  type IcePreference,
  type QuoteItemInput,
  type SugarPreference,
} from './pricing.js';
import { prisma } from './prisma.js';
import {
  createRazorpayOrder,
  fetchRazorpayPayment,
  getGateway,
  makeCounterTransactionId,
  mapRazorpayMethod,
  refundRazorpayPayment,
  verifyCheckoutSignature,
  verifyWebhookSignature,
} from './razorpay.js';
import { orderInclude, serializeOrder, type FullOrder } from './serializers.js';
import { dateKeyInTz, getSettings } from './settings.js';
import { emitOrderNew, emitOrderUpdate } from './sockets.js';

export interface CreateOrderItemInput extends QuoteItemInput {
  sugarPreference?: string | null;
  icePreference?: string | null;
  specialInstructions?: string | null;
}

export interface CreateOrderParams {
  items: CreateOrderItemInput[];
  orderType: 'DINE_IN' | 'PARCEL';
  tableId?: number | null;
  tableNumber?: number | null;
  customerName?: string | null;
  customerPhone?: string | null;
  pickupInstructions?: string | null;
  notes?: string | null;
  couponCode?: string | null;
  paymentChoice: 'ONLINE' | 'COUNTER';
  idempotencyKey?: string | null;
  source?: 'QR' | 'POS';
  placedById?: number | null;
  paidNow?: boolean;
  posPaymentMethod?: PaymentMethod;
}

const STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING_PAYMENT: 'Awaiting payment',
  NEW: 'New',
  PREPARING: 'Preparing',
  READY: 'Ready',
  SERVED: 'Served',
  COLLECTED: 'Collected',
  CANCELLED: 'Cancelled',
};

function cleanText(value: string | null | undefined, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}

export function normalizeIndianPhone(value: string | null | undefined): string | null {
  if (!value) return null;
  let digits = value.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (!/^[6-9]\d{9}$/.test(digits)) return null;
  return digits;
}

function normalizeSugar(value: string | null | undefined): SugarPreference | null {
  return SUGAR_OPTIONS.includes(value as SugarPreference) ? (value as SugarPreference) : null;
}

function normalizeIce(value: string | null | undefined, isIced: boolean): IcePreference | null {
  if (!isIced) return null;
  return ICE_OPTIONS.includes(value as IcePreference) ? (value as IcePreference) : null;
}

export async function getOrderByToken(token: string): Promise<FullOrder> {
  const order = await prisma.order.findUnique({ where: { publicToken: token }, include: orderInclude });
  if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'We could not find this order.');
  return order;
}

export async function getOrderById(id: number): Promise<FullOrder> {
  const order = await prisma.order.findUnique({ where: { id }, include: orderInclude });
  if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  return order;
}

async function findByIdempotencyKey(key: string): Promise<FullOrder | null> {
  return prisma.order.findUnique({ where: { idempotencyKey: key }, include: orderInclude });
}

export async function createOrder(
  params: CreateOrderParams,
): Promise<{ order: FullOrder; created: boolean }> {
  const isPos = params.source === 'POS';
  const key = cleanText(params.idempotencyKey, 80);

  if (key) {
    const existing = await findByIdempotencyKey(key);
    if (existing) return { order: existing, created: false };
  }

  let attempt = 0;
  while (attempt < 3) {
    attempt += 1;
    try {
      const order = await prisma.$transaction(
        async (tx) => {
          const settings = await getSettings(tx);
          const now = new Date();

          if (!settings.acceptOrders && !isPos) {
            throw new AppError(503, 'ORDERS_PAUSED', 'We are not accepting new orders right now. Please try again shortly.');
          }
          if (params.orderType === 'DINE_IN' && !settings.dineInEnabled) {
            throw new AppError(409, 'DINE_IN_DISABLED', 'Dine-in ordering is currently unavailable.');
          }
          if (params.orderType === 'PARCEL' && !settings.parcelEnabled) {
            throw new AppError(409, 'PARCEL_DISABLED', 'Parcel ordering is currently unavailable.');
          }

          if (params.paymentChoice === 'ONLINE') {
            if (isPos) throw new AppError(400, 'INVALID_REQUEST', 'POS orders cannot use online checkout.');
            if (!settings.onlinePaymentEnabled) {
              throw new AppError(409, 'ONLINE_PAYMENTS_DISABLED', 'Online payment is currently unavailable. Please pay at the counter.');
            }
            if (getGateway(settings).mode === 'unavailable') {
              throw new AppError(503, 'PAYMENTS_UNAVAILABLE', 'Online payment is not configured right now. Please choose pay at counter or try again later.');
            }
          } else if (!isPos) {
            if (params.orderType !== 'DINE_IN') {
              throw new AppError(400, 'PARCEL_PREPAID_ONLY', 'Parcel orders must be paid online before pickup.');
            }
            if (!settings.payAtCounterEnabled) {
              throw new AppError(409, 'COUNTER_PAYMENT_DISABLED', 'Pay at counter is not available right now. Please pay online.');
            }
          }

          let tableId: number | null = null;
          let tableNumber: number | null = null;
          if (params.orderType === 'DINE_IN') {
            const table = params.tableId
              ? await tx.table.findUnique({ where: { id: params.tableId } })
              : params.tableNumber
                ? await tx.table.findUnique({ where: { number: params.tableNumber } })
                : null;
            if (!table || !table.isActive) {
              throw new AppError(400, 'TABLE_REQUIRED', 'Please select an active table for your dine-in order.');
            }
            tableId = table.id;
            tableNumber = table.number;
          }

          const customerName = cleanText(params.customerName, 80);
          const rawPhone = cleanText(params.customerPhone, 20);
          const customerPhone = normalizeIndianPhone(rawPhone);
          if (rawPhone && !customerPhone) {
            throw new AppError(400, 'INVALID_PHONE', 'Enter a valid 10-digit Indian mobile number.');
          }
          if (params.orderType === 'PARCEL' && params.paymentChoice === 'ONLINE' && !customerPhone) {
            throw new AppError(400, 'PHONE_REQUIRED', 'A mobile number is required for parcel order updates.');
          }
          const pickupInstructions = params.orderType === 'PARCEL' ? cleanText(params.pickupInstructions, 200) : null;
          const notes = cleanText(params.notes, 300);
          const couponCode = cleanText(params.couponCode, 40)?.toUpperCase() ?? null;

          const quote = await buildQuote(
            tx,
            { items: params.items.map(({ lineId, menuItemId, sizeId, addOnIds, quantity }) => ({ lineId, menuItemId, sizeId, addOnIds, quantity })), orderType: params.orderType, couponCode },
            settings,
          );

          if (couponCode && !quote.coupon.valid) {
            throw new AppError(400, 'COUPON_INVALID', quote.coupon.message || 'This coupon code is not valid.');
          }
          if (quote.total <= 0) throw new AppError(400, 'INVALID_TOTAL', 'The order total must be greater than zero.');

          if (quote.coupon.valid && quote.coupon.id) {
            const updated = await tx.$executeRaw`
              UPDATE "Coupon"
              SET "usedCount" = "usedCount" + 1, "updatedAt" = NOW()
              WHERE "id" = ${quote.coupon.id}
                AND "isActive" = true
                AND ("usageLimit" IS NULL OR "usedCount" < "usageLimit")
            `;
            if (updated !== 1) {
              throw new AppError(409, 'COUPON_EXHAUSTED', 'This coupon has just reached its usage limit.');
            }
          }

          const sequenceRows = await tx.$queryRaw<{ value: bigint | number | string }[]>`
            SELECT nextval('order_number_seq') AS value
          `;
          const sequence = Number(sequenceRows[0]?.value ?? 0);
          const datePart = dateKeyInTz(now, settings.timezone).replace(/-/g, '').slice(2);
          const orderNumber = `BH-${datePart}-${String(sequence).padStart(5, '0')}`;
          const publicToken = crypto.randomBytes(24).toString('hex');

          const isOnline = params.paymentChoice === 'ONLINE';
          const paidNow = !isOnline && isPos && Boolean(params.paidNow);
          const posMethod: PaymentMethod =
            params.posPaymentMethod && ['CASH', 'UPI', 'CARD'].includes(params.posPaymentMethod)
              ? params.posPaymentMethod
              : 'CASH';
          const status: OrderStatus = isOnline ? 'PENDING_PAYMENT' : 'NEW';
          const paymentStatus: OrderPaymentStatus = isOnline ? 'PENDING' : paidNow ? 'PAID' : 'UNPAID';
          const paymentMethod: PaymentMethod | null = isOnline ? null : paidNow ? posMethod : 'COUNTER';

          const estimatedPrepMinutes = Math.min(
            120,
            Math.max(settings.prepTimeMinutes, ...quote.lines.map((line) => line.prepTimeMinutes)),
          );

          const created = await tx.order.create({
            data: {
              orderNumber,
              publicToken,
              idempotencyKey: key,
              orderType: params.orderType,
              source: isPos ? 'POS' : 'QR',
              status,
              paymentStatus,
              paymentMethod,
              tableId,
              tableNumber,
              customerName,
              customerPhone,
              pickupInstructions,
              notes,
              placedById: isPos ? params.placedById ?? null : null,
              subtotal: quote.subtotal,
              discount: quote.discount,
              couponId: quote.coupon.valid ? quote.coupon.id : null,
              couponCode: quote.coupon.valid ? quote.coupon.code : null,
              gstPercent: quote.gstPercent,
              gstAmount: quote.gstAmount,
              packagingCharge: quote.packagingCharge,
              totalAmount: quote.total,
              currency: 'INR',
              estimatedPrepMinutes,
              confirmedAt: isOnline ? null : now,
              items: {
                create: quote.lines.map((line, index) => {
                  const input = params.items[index];
                  return {
                    menuItemId: line.menuItemId,
                    itemName: line.itemName,
                    imageUrl: line.imageUrl,
                    sizeName: line.sizeName,
                    basePrice: line.basePrice,
                    sizePrice: line.sizePrice,
                    addOnsPrice: line.addOnsPrice,
                    unitPrice: line.unitPrice,
                    quantity: line.quantity,
                    lineTotal: line.lineTotal,
                    sugarPreference: normalizeSugar(input?.sugarPreference),
                    icePreference: normalizeIce(input?.icePreference, line.isIced),
                    specialInstructions: cleanText(input?.specialInstructions, 200),
                    addOns: {
                      create: line.addOns.map((addOn) => ({
                        addOnId: addOn.id,
                        name: addOn.name,
                        price: addOn.price,
                      })),
                    },
                  };
                }),
              },
              ...(isOnline
                ? {}
                : {
                    payments: {
                      create: {
                        provider: 'counter',
                        method: paymentMethod ?? 'COUNTER',
                        amount: quote.total,
                        currency: 'INR',
                        status: paidNow ? 'PAID' : 'CREATED',
                        transactionId: paidNow ? makeCounterTransactionId() : null,
                        verifiedAt: paidNow ? now : null,
                      },
                    },
                  }),
            },
            include: orderInclude,
          });

          return created;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20000 },
      );

      // Online orders stay hidden from the kitchen until payment is verified.
      if (order.status !== 'PENDING_PAYMENT') emitOrderNew(order);
      return { order, created: true };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2034' && attempt < 3) continue;
        if (error.code === 'P2002' && key) {
          const existing = await findByIdempotencyKey(key);
          if (existing) return { order: existing, created: false };
        }
      }
      throw error;
    }
  }
  throw new AppError(503, 'ORDER_BUSY', 'The cafe is receiving a lot of orders. Please try again.');
}

export type PaymentAttemptResult =
  | { alreadyPaid: true; order: FullOrder }
  | {
      alreadyPaid: false;
      mode: 'razorpay';
      keyId: string;
      razorpayOrderId: string;
      amount: number;
      currency: string;
      orderNumber: string;
      customerName: string;
      customerPhone: string;
      cafeName: string;
    }
  | {
      alreadyPaid: false;
      mode: 'demo';
      paymentRef: string;
      amount: number;
      total: number;
      currency: string;
      orderNumber: string;
    };

export async function createPaymentAttempt(token: string): Promise<PaymentAttemptResult> {
  const order = await getOrderByToken(token);
  if (order.paymentStatus === 'PAID') return { alreadyPaid: true, order };
  if (order.status !== 'PENDING_PAYMENT') {
    throw new AppError(
      409,
      'ORDER_NOT_PAYABLE',
      order.status === 'CANCELLED' ? 'This order was cancelled.' : 'This order is not awaiting payment.',
    );
  }

  const settings = await getSettings();
  if (!settings.onlinePaymentEnabled) {
    throw new AppError(409, 'ONLINE_PAYMENTS_DISABLED', 'Online payment is currently unavailable.');
  }
  const gateway = getGateway(settings);
  if (gateway.mode === 'unavailable') {
    throw new AppError(503, 'PAYMENTS_UNAVAILABLE', 'Online payments are not configured. Please choose pay at counter or contact the cafe.');
  }

  const amountPaise = toPaise(order.totalAmount);

  if (gateway.mode === 'razorpay') {
    const existing = await prisma.payment.findFirst({
      where: { orderId: order.id, provider: 'razorpay', status: 'CREATED', providerOrderId: { not: null } },
      orderBy: { createdAt: 'desc' },
    });

    let providerOrderId = existing?.providerOrderId ?? null;
    let responseAmount = amountPaise;
    let responseCurrency = 'INR';
    if (!providerOrderId) {
      const rzpOrder = await createRazorpayOrder(
        {
          amountPaise,
          receipt: order.orderNumber,
          notes: { orderId: String(order.id), orderNumber: order.orderNumber },
        },
        gateway.keyId,
        gateway.keySecret,
      );
      if (rzpOrder.amount !== amountPaise || rzpOrder.currency !== 'INR') {
        throw new AppError(502, 'PAYMENT_GATEWAY_ERROR', 'The payment gateway returned an unexpected amount.');
      }
      providerOrderId = rzpOrder.id;
      responseAmount = rzpOrder.amount;
      responseCurrency = rzpOrder.currency;
      await prisma.$transaction([
        prisma.payment.create({
          data: {
            orderId: order.id,
            provider: 'razorpay',
            providerOrderId,
            amount: order.totalAmount,
            currency: 'INR',
            status: 'CREATED',
          },
        }),
        prisma.order.update({ where: { id: order.id }, data: { paymentStatus: 'PENDING' } }),
      ]);
    } else {
      responseAmount = toPaise(existing?.amount ?? order.totalAmount);
      responseCurrency = existing?.currency ?? 'INR';
    }

    return {
      alreadyPaid: false,
      mode: 'razorpay',
      keyId: gateway.keyId,
      razorpayOrderId: providerOrderId,
      amount: responseAmount,
      currency: responseCurrency,
      orderNumber: order.orderNumber,
      customerName: order.customerName ?? '',
      customerPhone: order.customerPhone ?? '',
      cafeName: settings.cafeName,
    };
  }

  // Development sandbox. Never enabled when NODE_ENV=production.
  const existing = await prisma.payment.findFirst({
    where: { orderId: order.id, provider: 'demo', status: 'CREATED', providerOrderId: { not: null } },
    orderBy: { createdAt: 'desc' },
  });
  let paymentRef = existing?.providerOrderId ?? null;
  if (!paymentRef) {
    paymentRef = `demo_${crypto.randomBytes(12).toString('hex')}`;
    await prisma.$transaction([
      prisma.payment.create({
        data: {
          orderId: order.id,
          provider: 'demo',
          providerOrderId: paymentRef,
          amount: order.totalAmount,
          currency: 'INR',
          status: 'CREATED',
        },
      }),
      prisma.order.update({ where: { id: order.id }, data: { paymentStatus: 'PENDING' } }),
    ]);
  }

  return {
    alreadyPaid: false,
    mode: 'demo',
    paymentRef,
    amount: amountPaise,
    total: Number(order.totalAmount),
    currency: 'INR',
    orderNumber: order.orderNumber,
  };
}

interface ConfirmPaymentParams {
  providerOrderId: string;
  providerPaymentId: string;
  transactionId: string;
  method: PaymentMethod | null;
  rawPayload?: unknown;
  signatureVerified: boolean;
  expectedAmountPaise: number;
}

/** Marks a payment PAID and only then releases the order to the kitchen. Idempotent. */
export async function confirmPaymentSuccess(params: ConfirmPaymentParams): Promise<{ order: FullOrder; newlyConfirmed: boolean }> {
  const result = await prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findFirst({
      where: { providerOrderId: params.providerOrderId },
      include: { order: true },
    });
    if (!payment) throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment attempt not found.');
    if (payment.provider !== 'razorpay' && payment.provider !== 'demo') {
      throw new AppError(409, 'PAYMENT_NOT_PAYABLE', 'This payment attempt cannot be completed online.');
    }
    if (toPaise(payment.amount) !== params.expectedAmountPaise) {
      throw new AppError(400, 'AMOUNT_MISMATCH', 'Paid amount does not match the order total.');
    }

    if (payment.status === 'PAID') {
      if (payment.providerPaymentId && payment.providerPaymentId !== params.providerPaymentId) {
        throw new AppError(409, 'PAYMENT_CONFLICT', 'A different payment has already been recorded for this order.');
      }
      const order = await tx.order.findUniqueOrThrow({ where: { id: payment.orderId }, include: orderInclude });
      return { order, newlyConfirmed: false };
    }
    if (payment.status !== 'CREATED') {
      throw new AppError(409, 'PAYMENT_NOT_PAYABLE', 'This payment attempt is no longer active.');
    }
    if (payment.order.status !== 'PENDING_PAYMENT') {
      throw new AppError(
        409,
        'ORDER_NOT_PAYABLE',
        payment.order.paymentStatus === 'PAID' ? 'This order is already paid.' : 'This order is no longer awaiting payment.',
      );
    }

    const now = new Date();
    const payChanged = await tx.payment.updateMany({
      where: { id: payment.id, status: 'CREATED' },
      data: {
        status: 'PAID',
        providerPaymentId: params.providerPaymentId,
        transactionId: params.transactionId,
        method: params.method,
        signatureVerified: params.signatureVerified,
        verifiedAt: now,
        failureReason: null,
        ...(params.rawPayload !== undefined
          ? { rawPayload: params.rawPayload as Prisma.InputJsonValue }
          : {}),
      },
    });
    if (payChanged.count !== 1) {
      throw new AppError(409, 'PAYMENT_NOT_PAYABLE', 'This payment attempt was already processed.');
    }

    const orderChanged = await tx.order.updateMany({
      where: { id: payment.orderId, status: 'PENDING_PAYMENT' },
      data: {
        status: 'NEW',
        paymentStatus: 'PAID',
        paymentMethod: params.method,
        confirmedAt: now,
      },
    });
    if (orderChanged.count !== 1) {
      throw new AppError(409, 'ORDER_NOT_PAYABLE', 'This order is no longer awaiting payment.');
    }

    const order = await tx.order.findUniqueOrThrow({ where: { id: payment.orderId }, include: orderInclude });
    return { order, newlyConfirmed: true };
  });

  if (result.newlyConfirmed) emitOrderNew(result.order);
  return result;
}

export async function completeDemoPayment(params: {
  token: string;
  paymentRef: string;
  outcome: 'success' | 'failure';
  method: PaymentMethod;
}): Promise<FullOrder> {
  const settings = await getSettings();
  const gateway = getGateway(settings);
  if (gateway.mode !== 'demo') {
    throw new AppError(403, 'DEMO_PAYMENTS_DISABLED', 'The sandbox payment simulator is not available.');
  }
  if (!['UPI', 'CARD', 'NETBANKING'].includes(params.method)) {
    throw new AppError(400, 'INVALID_PAYMENT_METHOD', 'Choose UPI, card or net banking.');
  }

  const order = await getOrderByToken(params.token);
  const payment = await prisma.payment.findFirst({
    where: { providerOrderId: params.paymentRef, provider: 'demo', orderId: order.id },
  });
  if (!payment) throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment attempt not found.');
  if (payment.status !== 'CREATED') throw new AppError(409, 'PAYMENT_NOT_PAYABLE', 'This payment attempt is no longer active.');

  if (params.outcome === 'failure') {
    await prisma.$transaction([
      prisma.payment.update({
        where: { id: payment.id },
        data: { status: 'FAILED', method: params.method, failureReason: 'Sandbox payment declined by customer.' },
      }),
      prisma.order.updateMany({
        where: { id: order.id, status: 'PENDING_PAYMENT' },
        data: { paymentStatus: 'FAILED' },
      }),
    ]);
    return getOrderByToken(params.token);
  }

  const providerPaymentId = `pay_demo_${crypto.randomBytes(10).toString('hex')}`;
  const result = await confirmPaymentSuccess({
    providerOrderId: params.paymentRef,
    providerPaymentId,
    transactionId: `DEMO-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    method: params.method,
    rawPayload: { mode: 'demo', outcome: 'success', method: params.method },
    signatureVerified: false,
    expectedAmountPaise: toPaise(payment.amount),
  });
  return result.order;
}

export async function verifyRazorpayPayment(params: {
  token: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  signature: string;
}): Promise<FullOrder> {
  const settings = await getSettings();
  const gateway = getGateway(settings);
  if (gateway.mode !== 'razorpay') {
    throw new AppError(403, 'GATEWAY_NOT_CONFIGURED', 'Razorpay is not configured on this server.');
  }
  const order = await getOrderByToken(params.token);
  const payment = await prisma.payment.findFirst({
    where: { providerOrderId: params.razorpayOrderId, orderId: order.id, provider: 'razorpay' },
  });
  if (!payment) throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment attempt not found for this order.');
  if (
    !verifyCheckoutSignature({
      razorpayOrderId: params.razorpayOrderId,
      razorpayPaymentId: params.razorpayPaymentId,
      signature: params.signature,
      keySecret: gateway.keySecret,
    })
  ) {
    throw new AppError(400, 'PAYMENT_VERIFICATION_FAILED', 'Payment signature verification failed.');
  }
  if (payment.status === 'PAID') {
    if (payment.providerPaymentId === params.razorpayPaymentId) return getOrderByToken(params.token);
    throw new AppError(409, 'PAYMENT_CONFLICT', 'A different payment is already recorded for this order.');
  }

  const gatewayPayment = await fetchRazorpayPayment(params.razorpayPaymentId, gateway.keyId, gateway.keySecret);
  if (gatewayPayment.order_id !== params.razorpayOrderId) {
    throw new AppError(400, 'PAYMENT_MISMATCH', 'Payment does not belong to this order.');
  }
  if (gatewayPayment.amount !== toPaise(payment.amount) || gatewayPayment.currency !== 'INR') {
    throw new AppError(400, 'AMOUNT_MISMATCH', 'Paid amount does not match the order total.');
  }
  if (gatewayPayment.status !== 'captured') {
    throw new AppError(409, 'PAYMENT_NOT_CAPTURED', 'Payment is not captured yet. Please wait a moment and try again.');
  }

  const result = await confirmPaymentSuccess({
    providerOrderId: params.razorpayOrderId,
    providerPaymentId: params.razorpayPaymentId,
    transactionId: params.razorpayPaymentId,
    method: mapRazorpayMethod(gatewayPayment.method),
    rawPayload: gatewayPayment,
    signatureVerified: true,
    expectedAmountPaise: gatewayPayment.amount,
  });
  return result.order;
}

export async function processRazorpayWebhook(
  rawBody: Buffer,
  signature: string | undefined,
  event: { event?: string; payload?: Record<string, { entity?: Record<string, unknown> }> },
): Promise<{ processed: boolean; reason?: string }> {
  if (!env.razorpayWebhookSecret) {
    throw new AppError(503, 'WEBHOOK_NOT_CONFIGURED', 'Razorpay webhook secret is not configured.');
  }
  if (!signature || !verifyWebhookSignature(rawBody, signature, env.razorpayWebhookSecret)) {
    throw new AppError(400, 'INVALID_WEBHOOK_SIGNATURE', 'Invalid webhook signature.');
  }

  const eventName = event?.event;
  const paymentEntity = event?.payload?.payment?.entity as
    | {
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
        status?: string;
        method?: string;
        error_description?: string;
        error_reason?: string;
      }
    | undefined;

  if (eventName === 'payment.captured' || eventName === 'order.paid') {
    const orderId = paymentEntity?.order_id;
    const paymentId = paymentEntity?.id;
    const amount = Number(paymentEntity?.amount);
    if (!orderId || !paymentId || !Number.isFinite(amount)) return { processed: false, reason: 'missing_fields' };

    const payment = await prisma.payment.findFirst({ where: { providerOrderId: orderId, provider: 'razorpay' } });
    if (!payment) return { processed: false, reason: 'unknown_order' };
    if (toPaise(payment.amount) !== amount || payment.currency !== (paymentEntity?.currency || 'INR')) {
      console.warn(`[webhook] Amount mismatch for ${orderId}`);
      return { processed: false, reason: 'amount_mismatch' };
    }

    try {
      await confirmPaymentSuccess({
        providerOrderId: orderId,
        providerPaymentId: paymentId,
        transactionId: paymentId,
        method: mapRazorpayMethod(paymentEntity?.method),
        rawPayload: paymentEntity,
        signatureVerified: true,
        expectedAmountPaise: amount,
      });
      return { processed: true };
    } catch (error) {
      if (error instanceof AppError) return { processed: false, reason: error.code };
      throw error;
    }
  }

  if (eventName === 'payment.failed') {
    const orderId = paymentEntity?.order_id;
    if (!orderId) return { processed: false, reason: 'missing_fields' };
    const payment = await prisma.payment.findFirst({ where: { providerOrderId: orderId, provider: 'razorpay' } });
    if (payment && payment.status === 'CREATED') {
      const reason = paymentEntity?.error_description || paymentEntity?.error_reason || 'Payment failed at gateway.';
      await prisma.$transaction([
        prisma.payment.update({
          where: { id: payment.id },
          data: {
            status: 'FAILED',
            providerPaymentId: paymentEntity?.id ?? null,
            failureReason: reason,
            rawPayload: (paymentEntity ?? {}) as Prisma.InputJsonValue,
          },
        }),
        prisma.order.updateMany({
          where: { id: payment.orderId, status: 'PENDING_PAYMENT' },
          data: { paymentStatus: 'FAILED' },
        }),
      ]);
    }
    return { processed: true };
  }

  return { processed: false, reason: 'ignored_event' };
}

export async function updateOrderStatus(orderId: number, target: OrderStatus): Promise<FullOrder> {
  const order = await getOrderById(orderId);
  if (target === 'CANCELLED') return cancelOrder(orderId, 'Cancelled by cafe staff');
  if (target === 'PENDING_PAYMENT' || target === 'NEW') {
    throw new AppError(400, 'INVALID_STATUS', 'That status cannot be set manually.');
  }
  if (order.status === target) return order;

  const allowed: Partial<Record<OrderStatus, OrderStatus[]>> = {
    NEW: ['PREPARING', 'CANCELLED'],
    PREPARING: ['READY', 'CANCELLED'],
    READY: [order.orderType === 'DINE_IN' ? 'SERVED' : 'COLLECTED', 'CANCELLED'],
  };
  if (!allowed[order.status]?.includes(target)) {
    throw new AppError(
      409,
      'INVALID_STATUS_TRANSITION',
      `Cannot move this order from ${STATUS_LABELS[order.status]} to ${STATUS_LABELS[target]}.`,
    );
  }
  if (target === 'SERVED' && order.orderType !== 'DINE_IN') {
    throw new AppError(400, 'INVALID_STATUS', 'Parcel orders are marked as collected, not served.');
  }
  if (target === 'COLLECTED' && order.orderType !== 'PARCEL') {
    throw new AppError(400, 'INVALID_STATUS', 'Dine-in orders are marked as served, not collected.');
  }

  const isFinal = target === 'SERVED' || target === 'COLLECTED';
  const changed = await prisma.order.updateMany({
    where: { id: orderId, status: order.status },
    data: { status: target, ...(isFinal ? { completedAt: new Date() } : {}) },
  });
  if (changed.count !== 1) {
    throw new AppError(409, 'ORDER_CHANGED', 'This order was updated by someone else. Please refresh.');
  }
  const updated = await getOrderById(orderId);
  emitOrderUpdate(updated);
  return updated;
}

export async function cancelOrder(orderId: number, reason?: string | null): Promise<FullOrder> {
  const existing = await getOrderById(orderId);
  if (existing.status === 'CANCELLED') return existing;
  if (existing.status === 'SERVED' || existing.status === 'COLLECTED') {
    throw new AppError(409, 'CANNOT_CANCEL', 'Completed orders cannot be cancelled.');
  }

  // Refund online payments at the gateway before changing local state.
  if (existing.paymentStatus === 'PAID') {
    const paidPayment = existing.payments.find((payment) => payment.status === 'PAID');
    if (paidPayment?.provider === 'razorpay') {
      const settings = await getSettings();
      const gateway = getGateway(settings);
      if (gateway.mode !== 'razorpay' || !paidPayment.providerPaymentId) {
        throw new AppError(409, 'REFUND_UNAVAILABLE', 'Online refund is not available right now. The order was not cancelled.');
      }
      await refundRazorpayPayment(
        paidPayment.providerPaymentId,
        toPaise(paidPayment.amount),
        gateway.keyId,
        gateway.keySecret,
      );
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const now = new Date();
    const changed = await tx.order.updateMany({
      where: { id: orderId, status: existing.status },
      data: {
        status: 'CANCELLED',
        cancelledAt: now,
        cancelReason: cleanText(reason, 200) ?? 'Cancelled by cafe staff',
        ...(existing.paymentStatus === 'PAID' ? { paymentStatus: 'REFUNDED' } : {}),
      },
    });
    if (changed.count !== 1) {
      throw new AppError(409, 'ORDER_CHANGED', 'This order was updated by someone else. Please refresh.');
    }

    if (existing.paymentStatus === 'PAID') {
      await tx.payment.updateMany({ where: { orderId, status: 'PAID' }, data: { status: 'REFUNDED' } });
    } else {
      await tx.payment.updateMany({
        where: { orderId, status: 'CREATED' },
        data: { status: 'FAILED', failureReason: 'Order cancelled before payment' },
      });
      if (existing.paymentStatus === 'PENDING' || existing.paymentStatus === 'FAILED') {
        await tx.order.update({ where: { id: orderId }, data: { paymentStatus: 'FAILED' } });
      }
    }

    if (existing.couponId) {
      await tx.$executeRaw`
        UPDATE "Coupon" SET "usedCount" = GREATEST("usedCount" - 1, 0), "updatedAt" = NOW() WHERE "id" = ${existing.couponId}
      `;
    }

    return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: orderInclude });
  });

  emitOrderUpdate(updated);
  return updated;
}

export async function markCounterPaid(orderId: number, method: PaymentMethod): Promise<FullOrder> {
  if (!['UPI', 'CARD', 'CASH', 'COUNTER'].includes(method)) {
    throw new AppError(400, 'INVALID_PAYMENT_METHOD', 'Choose a valid counter payment method.');
  }
  const updated = await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: orderId }, include: { payments: { orderBy: { createdAt: 'desc' } } } });
    if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');
    if (order.status === 'CANCELLED') throw new AppError(409, 'ORDER_CANCELLED', 'Cancelled orders cannot be marked paid.');
    if (order.status === 'PENDING_PAYMENT') {
      throw new AppError(409, 'ORDER_NOT_CONFIRMED', 'This online order is awaiting payment confirmation.');
    }
    if (order.paymentStatus === 'PAID') throw new AppError(409, 'ALREADY_PAID', 'This order is already marked as paid.');

    const now = new Date();
    const transactionId = makeCounterTransactionId();
    const pendingCounter = order.payments.find((payment) => payment.provider === 'counter' && payment.status === 'CREATED');
    if (pendingCounter) {
      await tx.payment.update({
        where: { id: pendingCounter.id },
        data: { status: 'PAID', method, transactionId, verifiedAt: now, failureReason: null },
      });
    } else {
      await tx.payment.create({
        data: {
          orderId: order.id,
          provider: 'counter',
          method,
          amount: order.totalAmount,
          currency: order.currency,
          status: 'PAID',
          transactionId,
          verifiedAt: now,
        },
      });
    }
    await tx.order.update({ where: { id: order.id }, data: { paymentStatus: 'PAID', paymentMethod: method } });
    return tx.order.findUniqueOrThrow({ where: { id: order.id }, include: orderInclude });
  });

  emitOrderUpdate(updated);
  return updated;
}

/** Payment status shown on admin payment pages stays in sync with the latest attempt. */
export function serializeForScope(order: FullOrder, scope: 'public' | 'staff' | 'admin') {
  return serializeOrder(order, scope);
}
