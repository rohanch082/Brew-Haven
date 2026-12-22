import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { AppError, asyncHandler } from '../lib/http.js';
import {
  completeDemoPayment,
  createOrder,
  createPaymentAttempt,
  getOrderByToken,
  verifyRazorpayPayment,
} from '../lib/orderService.js';
import { buildQuote, menuItemInclude } from '../lib/pricing.js';
import { prisma } from '../lib/prisma.js';
import { getGateway } from '../lib/razorpay.js';
import { serializeMenuItem, serializeOrder } from '../lib/serializers.js';
import { getSettings, publicSettings } from '../lib/settings.js';
import { createPublicOrderSchema, quoteSchema } from '../lib/validation.js';

const router = Router();

const orderLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 40,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many order attempts. Please wait a few minutes and try again.', code: 'RATE_LIMITED' },
});

const quoteLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 240,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down.', code: 'RATE_LIMITED' },
});

const paymentLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 80,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many payment attempts. Please wait a few minutes.', code: 'RATE_LIMITED' },
});

const demoPaymentSchema = z.object({
  paymentRef: z.string().trim().regex(/^demo_[a-f0-9]{16,64}$/i),
  outcome: z.enum(['success', 'failure']),
  method: z.enum(['UPI', 'CARD', 'NETBANKING']),
});

const verifyPaymentSchema = z.object({
  razorpayOrderId: z.string().trim().regex(/^order_[A-Za-z0-9]{6,60}$/),
  razorpayPaymentId: z.string().trim().regex(/^pay_[A-Za-z0-9]{6,60}$/),
  signature: z.string().trim().regex(/^[a-f0-9]{64}$/i),
});

const tokenParamSchema = z.string().regex(/^[a-f0-9]{24,96}$/i, 'Invalid order token');

router.get(
  '/settings',
  asyncHandler(async (_req, res) => {
    const settings = await getSettings();
    const gateway = getGateway(settings);
    res.json({
      settings: publicSettings(settings),
      paymentMode: gateway.mode,
    });
  }),
);

router.get(
  '/tables',
  asyncHandler(async (_req, res) => {
    const tables = await prisma.table.findMany({
      where: { isActive: true },
      orderBy: { number: 'asc' },
      select: { id: true, number: true, label: true },
    });
    res.json({ tables });
  }),
);

router.get(
  '/menu',
  asyncHandler(async (_req, res) => {
    const [categories, items] = await Promise.all([
      prisma.category.findMany({
        where: { isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        select: { id: true, name: true, slug: true, description: true, imageUrl: true, sortOrder: true },
      }),
      prisma.menuItem.findMany({
        where: { category: { isActive: true } },
        include: menuItemInclude,
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      }),
    ]);
    res.json({ categories, items: items.map(serializeMenuItem) });
  }),
);

router.post(
  '/quote',
  quoteLimiter,
  asyncHandler(async (req, res) => {
    const body = quoteSchema.parse(req.body);
    const settings = await getSettings();
    const quote = await buildQuote(prisma, body, settings);
    res.json(quote);
  }),
);

router.post(
  '/orders',
  orderLimiter,
  asyncHandler(async (req, res) => {
    const body = createPublicOrderSchema.parse(req.body);
    const { order, created } = await createOrder({
      ...body,
      source: 'QR',
    });
    res.status(created ? 201 : 200).json({
      order: { ...serializeOrder(order, 'public'), trackingToken: order.publicToken },
      paymentRequired: order.status === 'PENDING_PAYMENT',
    });
  }),
);

router.get(
  '/orders/:token',
  asyncHandler(async (req, res) => {
    const token = tokenParamSchema.parse(req.params.token);
    const order = await getOrderByToken(token);
    res.json({ order: serializeOrder(order, 'public') });
  }),
);

router.post(
  '/orders/:token/payment',
  paymentLimiter,
  asyncHandler(async (req, res) => {
    const token = tokenParamSchema.parse(req.params.token);
    const result = await createPaymentAttempt(token);
    if (result.alreadyPaid) {
      res.json({ alreadyPaid: true, order: serializeOrder(result.order, 'public') });
      return;
    }
    res.json(result);
  }),
);

router.post(
  '/orders/:token/payments/demo/complete',
  paymentLimiter,
  asyncHandler(async (req, res) => {
    const token = tokenParamSchema.parse(req.params.token);
    const body = demoPaymentSchema.parse(req.body);
    const order = await completeDemoPayment({ token, ...body });
    res.json({ order: serializeOrder(order, 'public') });
  }),
);

router.post(
  '/orders/:token/payments/verify',
  paymentLimiter,
  asyncHandler(async (req, res) => {
    const token = tokenParamSchema.parse(req.params.token);
    const body = verifyPaymentSchema.parse(req.body);
    const order = await verifyRazorpayPayment({ token, ...body });
    res.json({ order: serializeOrder(order, 'public') });
  }),
);

export default router;
