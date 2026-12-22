import { Router } from 'express';
import { z } from 'zod';
import { AppError, asyncHandler } from '../lib/http.js';
import {
  cancelOrder,
  createOrder,
  getOrderById,
  markCounterPaid,
  updateOrderStatus,
} from '../lib/orderService.js';
import { prisma } from '../lib/prisma.js';
import { menuItemInclude } from '../lib/pricing.js';
import { orderInclude, serializeMenuItem, serializeOrder } from '../lib/serializers.js';
import { emitMenuAvailability } from '../lib/sockets.js';
import { createPosOrderSchema } from '../lib/validation.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireRole('ADMIN', 'STAFF'));

const idParamSchema = z.coerce.number().int().positive();

const statusSchema = z.object({
  status: z.enum(['PREPARING', 'READY', 'SERVED', 'COLLECTED', 'CANCELLED']),
  reason: z.string().trim().max(200).optional(),
});

const markPaidSchema = z.object({
  method: z.enum(['UPI', 'CARD', 'CASH', 'COUNTER']),
});

const availabilitySchema = z.object({
  isAvailable: z.boolean(),
});

router.get(
  '/orders',
  asyncHandler(async (_req, res) => {
    const orders = await prisma.order.findMany({
      where: { status: { not: 'PENDING_PAYMENT' } },
      include: orderInclude,
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
    res.json({ orders: orders.map((order) => serializeOrder(order, 'staff')) });
  }),
);

router.patch(
  '/orders/:id/status',
  asyncHandler(async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const body = statusSchema.parse(req.body);
    const order =
      body.status === 'CANCELLED'
        ? await cancelOrder(id, body.reason)
        : await updateOrderStatus(id, body.status);
    res.json({ order: serializeOrder(order, 'staff') });
  }),
);

router.post(
  '/orders/:id/mark-paid',
  asyncHandler(async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const body = markPaidSchema.parse(req.body);
    const order = await markCounterPaid(id, body.method);
    res.json({ order: serializeOrder(order, 'staff') });
  }),
);

router.get(
  '/menu-items',
  asyncHandler(async (_req, res) => {
    const items = await prisma.menuItem.findMany({
      include: menuItemInclude,
      orderBy: [{ category: { sortOrder: 'asc' } }, { sortOrder: 'asc' }, { name: 'asc' }],
    });
    res.json({ items: items.map(serializeMenuItem) });
  }),
);

router.patch(
  '/menu-items/:id/availability',
  asyncHandler(async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const body = availabilitySchema.parse(req.body);
    const existing = await prisma.menuItem.findUnique({ where: { id }, include: menuItemInclude });
    if (!existing) throw new AppError(404, 'ITEM_NOT_FOUND', 'Menu item not found.');
    const updated = await prisma.menuItem.update({
      where: { id },
      data: { isAvailable: body.isAvailable },
      include: menuItemInclude,
    });
    emitMenuAvailability({
      menuItemId: updated.id,
      isAvailable: updated.isAvailable,
      categoryId: updated.categoryId,
      name: updated.name,
    });
    res.json({ item: serializeMenuItem(updated) });
  }),
);

router.post(
  '/pos/orders',
  asyncHandler(async (req, res) => {
    const body = createPosOrderSchema.parse(req.body);
    const { order, created } = await createOrder({
      ...body,
      source: 'POS',
      paymentChoice: 'COUNTER',
      placedById: req.user!.id,
      paidNow: Boolean(body.paidNow),
      posPaymentMethod: body.posPaymentMethod ?? 'CASH',
    });
    res.status(created ? 201 : 200).json({ order: serializeOrder(order, 'staff') });
  }),
);

router.get(
  '/orders/:id',
  asyncHandler(async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const order = await getOrderById(id);
    res.json({ order: serializeOrder(order, 'staff') });
  }),
);

export default router;
