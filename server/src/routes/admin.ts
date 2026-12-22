import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router, type Request } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { Prisma, type PaymentMethod, type PaymentStatus } from '@prisma/client';
import QRCode from 'qrcode';
import { v2 as cloudinary } from 'cloudinary';
import { cloudinaryConfigured, env } from '../env.js';
import { getDashboardData, getReportData, toCsv, type ReportRange } from '../lib/analytics.js';
import { hashPassword, passwordIsStrong } from '../lib/auth.js';
import { AppError, asyncHandler } from '../lib/http.js';
import { menuItemInclude } from '../lib/pricing.js';
import { prisma } from '../lib/prisma.js';
import { getGateway } from '../lib/razorpay.js';
import {
  orderInclude,
  serializeMenuItem,
  serializeOrder,
  serializePayment,
  serializeTable,
} from '../lib/serializers.js';
import { fullSettings, getSettings } from '../lib/settings.js';
import { disconnectUser, emitMenuRefresh } from '../lib/sockets.js';
import { dateStringSchema, safeImageUrl } from '../lib/validation.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

if (cloudinaryConfigured) {
  cloudinary.config({
    cloud_name: env.cloudinaryCloudName,
    api_key: env.cloudinaryApiKey,
    api_secret: env.cloudinaryApiSecret,
    secure: true,
  });
}

const router = Router();
router.use(requireAuth, requireRole('ADMIN'));

const idParamSchema = z.coerce.number().int().positive();
const emptyToNull = (value: unknown) => (typeof value === 'string' && value.trim() === '' ? null : value);
const optionalText = (max: number) =>
  z.preprocess(emptyToNull, z.string().trim().max(max).nullable().optional());

const uploadDir = path.resolve(process.cwd(), 'uploads');
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (allowed.includes(file.mimetype)) return cb(null, true);
    return cb(new AppError(400, 'INVALID_FILE_TYPE', 'Upload a JPG, PNG, WEBP or GIF image.'));
  },
});

function integrationInfo(settings: Awaited<ReturnType<typeof getSettings>>, req: Request) {
  const gateway = getGateway(settings);
  const baseUrl = (env.publicAppUrl || settings.publicBaseUrl || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
  return {
    paymentMode: gateway.mode,
    razorpayKeyIdInUse: settings.razorpayKeyId || env.razorpayKeyId || null,
    razorpaySecretConfigured: Boolean(env.razorpayKeySecret),
    webhookConfigured: Boolean(env.razorpayWebhookSecret),
    cloudinaryConfigured,
    demoPaymentsAvailable: !env.isProd && env.paymentDemoFlag && gateway.mode === 'demo',
    publicAppUrl: env.publicAppUrl || null,
    qrBaseUrl: baseUrl,
  };
}

/* ────────────────────────────── Dashboard & reports ────────────────────────────── */

router.get(
  '/dashboard',
  asyncHandler(async (_req, res) => {
    res.json(await getDashboardData());
  }),
);

const rangeSchema = z.enum(['daily', 'weekly', 'monthly']);

router.get(
  '/reports',
  asyncHandler(async (req, res) => {
    const range = rangeSchema.parse(req.query.range ?? 'daily') as ReportRange;
    res.json(await getReportData(range));
  }),
);

router.get(
  '/reports/export',
  asyncHandler(async (req, res) => {
    const query = z
      .object({
        range: rangeSchema.default('daily'),
        type: z.enum(['sales', 'bestsellers', 'category', 'payments', 'orders']).default('sales'),
      })
      .parse(req.query);
    const data = await getReportData(query.range as ReportRange);

    let csv = '';
    if (query.type === 'sales') {
      csv = toCsv(
        ['Period', 'Revenue (INR)', 'Orders', 'Paid Orders'],
        data.series.map((row) => [row.label, row.revenue.toFixed(2), row.orders, row.paidOrders]),
      );
    } else if (query.type === 'bestsellers') {
      csv = toCsv(
        ['Rank', 'Item', 'Quantity Sold', 'Revenue (INR)'],
        data.bestsellers.map((row, index) => [index + 1, row.name, row.quantity, row.revenue.toFixed(2)]),
      );
    } else if (query.type === 'category') {
      csv = toCsv(
        ['Category', 'Quantity Sold', 'Revenue (INR)'],
        data.categoryRevenue.map((row) => [row.name, row.quantity, row.revenue.toFixed(2)]),
      );
    } else if (query.type === 'payments') {
      csv = toCsv(
        ['Payment Method', 'Paid Orders', 'Revenue (INR)'],
        data.paymentBreakdown.map((row) => [row.label, row.orders, row.revenue.toFixed(2)]),
      );
    } else {
      csv = toCsv(
        [
          'Order Number', 'Date', 'Time', 'Order Type', 'Table', 'Customer', 'Status', 'Payment Status',
          'Payment Method', 'Subtotal (INR)', 'Discount (INR)', 'GST (INR)', 'Packaging (INR)', 'Total (INR)',
        ],
        data.orders.map((row) => [
          row.orderNumber, row.date, row.time, row.orderType, row.table, row.customer, row.status,
          row.paymentStatus, row.paymentMethod, row.subtotal.toFixed(2), row.discount.toFixed(2),
          row.gst.toFixed(2), row.packaging.toFixed(2), row.total.toFixed(2),
        ]),
      );
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="brew-haven-${query.type}-${query.range}-${data.periodEnd}.csv"`,
    );
    res.send(csv);
  }),
);

/* ────────────────────────────── Menu management ────────────────────────────── */

const menuSizeSchema = z.object({
  name: z.string().trim().min(1, 'Size name is required').max(30),
  price: z.number().min(0, 'Price cannot be negative').max(100000),
  isDefault: z.boolean().optional(),
});
const menuAddOnSchema = z.object({
  name: z.string().trim().min(1, 'Add-on name is required').max(60),
  price: z.number().min(0, 'Price cannot be negative').max(100000),
  isActive: z.boolean().optional(),
});
const menuItemSchema = z
  .object({
    categoryId: z.number().int().positive(),
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
    description: z.string().trim().min(3, 'Description must be at least 3 characters').max(600),
    imageUrl: safeImageUrl,
    basePrice: z.number().min(0).max(100000).optional(),
    isVeg: z.boolean(),
    isBestseller: z.boolean().optional(),
    isRecommended: z.boolean().optional(),
    isAvailable: z.boolean().optional(),
    isIced: z.boolean().optional(),
    prepTimeMinutes: z.number().int().min(1).max(120).optional(),
    sortOrder: z.number().int().min(0).max(100000).optional(),
    sizes: z.array(menuSizeSchema).min(1, 'Add at least one size').max(6),
    addOns: z.array(menuAddOnSchema).max(20).optional().default([]),
  })
  .superRefine((data, ctx) => {
    const sizeNames = data.sizes.map((size) => size.name.toLowerCase());
    if (new Set(sizeNames).size !== sizeNames.length) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['sizes'], message: 'Size names must be unique' });
    }
    if (data.sizes.filter((size) => size.isDefault).length > 1) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['sizes'], message: 'Only one size can be the default' });
    }
    const addOnNames = data.addOns.map((addOn) => addOn.name.toLowerCase());
    if (new Set(addOnNames).size !== addOnNames.length) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['addOns'], message: 'Add-on names must be unique' });
    }
  });

function normalizeMenuBody(body: z.infer<typeof menuItemSchema>) {
  let defaultIndex = body.sizes.findIndex((size) => size.isDefault);
  if (defaultIndex === -1) defaultIndex = 0;
  const sizes = body.sizes.map((size, index) => ({
    name: size.name,
    price: size.price,
    isDefault: index === defaultIndex,
    sortOrder: index,
  }));
  const addOns = body.addOns.map((addOn, index) => ({
    name: addOn.name,
    price: addOn.price,
    isActive: addOn.isActive ?? true,
    sortOrder: index,
  }));
  return { sizes, addOns, basePrice: sizes[defaultIndex]!.price };
}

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

router.post(
  '/menu-items',
  asyncHandler(async (req, res) => {
    const body = menuItemSchema.parse(req.body);
    const category = await prisma.category.findUnique({ where: { id: body.categoryId } });
    if (!category) throw new AppError(400, 'INVALID_CATEGORY', 'Selected category does not exist.');
    const { sizes, addOns, basePrice } = normalizeMenuBody(body);
    const maxSort = await prisma.menuItem.aggregate({ where: { categoryId: body.categoryId }, _max: { sortOrder: true } });
    const created = await prisma.menuItem.create({
      data: {
        categoryId: body.categoryId,
        name: body.name,
        description: body.description,
        imageUrl: body.imageUrl,
        basePrice,
        isVeg: body.isVeg,
        isBestseller: body.isBestseller ?? false,
        isRecommended: body.isRecommended ?? false,
        isAvailable: body.isAvailable ?? true,
        isIced: body.isIced ?? false,
        prepTimeMinutes: body.prepTimeMinutes ?? 8,
        sortOrder: body.sortOrder ?? (maxSort._max.sortOrder ?? 0) + 1,
        sizes: { create: sizes },
        addOns: { create: addOns },
      },
      include: menuItemInclude,
    });
    emitMenuRefresh('menu-item-created');
    res.status(201).json({ item: serializeMenuItem(created) });
  }),
);

router.put(
  '/menu-items/:id',
  asyncHandler(async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const body = menuItemSchema.parse(req.body);
    const category = await prisma.category.findUnique({ where: { id: body.categoryId } });
    if (!category) throw new AppError(400, 'INVALID_CATEGORY', 'Selected category does not exist.');
    const existing = await prisma.menuItem.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'ITEM_NOT_FOUND', 'Menu item not found.');
    const { sizes, addOns, basePrice } = normalizeMenuBody(body);

    const updated = await prisma.menuItem.update({
      where: { id },
      data: {
        categoryId: body.categoryId,
        name: body.name,
        description: body.description,
        imageUrl: body.imageUrl,
        basePrice,
        isVeg: body.isVeg,
        isBestseller: body.isBestseller ?? false,
        isRecommended: body.isRecommended ?? false,
        isAvailable: body.isAvailable ?? existing.isAvailable,
        isIced: body.isIced ?? false,
        prepTimeMinutes: body.prepTimeMinutes ?? existing.prepTimeMinutes,
        sortOrder: body.sortOrder ?? existing.sortOrder,
        sizes: { deleteMany: {}, create: sizes },
        addOns: { deleteMany: {}, create: addOns },
      },
      include: menuItemInclude,
    });
    emitMenuRefresh('menu-item-updated');
    res.json({ item: serializeMenuItem(updated) });
  }),
);

router.delete(
  '/menu-items/:id',
  asyncHandler(async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const existing = await prisma.menuItem.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'ITEM_NOT_FOUND', 'Menu item not found.');
    await prisma.menuItem.delete({ where: { id } });
    emitMenuRefresh('menu-item-deleted');
    res.json({ ok: true });
  }),
);

/* ────────────────────────────── Categories ────────────────────────────── */

const categorySchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60),
  description: optionalText(300),
  imageUrl: z.preprocess(emptyToNull, safeImageUrl.nullable().optional()),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(100000).optional(),
});

function slugify(value: string): string {
  return (
    value
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'category'
  );
}

async function uniqueCategorySlug(name: string, excludeId?: number): Promise<string> {
  const base = slugify(name);
  let candidate = base;
  let suffix = 2;
  while (true) {
    const existing = await prisma.category.findUnique({ where: { slug: candidate } });
    if (!existing || existing.id === excludeId) return candidate;
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
}

router.get(
  '/categories',
  asyncHandler(async (_req, res) => {
    const categories = await prisma.category.findMany({
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      include: { _count: { select: { menuItems: true } } },
    });
    res.json({
      categories: categories.map((category) => ({
        id: category.id,
        name: category.name,
        slug: category.slug,
        description: category.description,
        imageUrl: category.imageUrl,
        sortOrder: category.sortOrder,
        isActive: category.isActive,
        itemCount: category._count.menuItems,
        createdAt: category.createdAt,
        updatedAt: category.updatedAt,
      })),
    });
  }),
);

router.post(
  '/categories',
  asyncHandler(async (req, res) => {
    const body = categorySchema.parse(req.body);
    const slug = await uniqueCategorySlug(body.name);
    const maxSort = await prisma.category.aggregate({ _max: { sortOrder: true } });
    const created = await prisma.category.create({
      data: {
        name: body.name,
        slug,
        description: body.description ?? null,
        imageUrl: body.imageUrl ?? null,
        isActive: body.isActive ?? true,
        sortOrder: body.sortOrder ?? (maxSort._max.sortOrder ?? 0) + 1,
      },
    });
    emitMenuRefresh('category-created');
    res.status(201).json({ category: { ...created, itemCount: 0 } });
  }),
);

router.put(
  '/categories/:id',
  asyncHandler(async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const body = categorySchema.parse(req.body);
    const existing = await prisma.category.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Category not found.');
    const updated = await prisma.category.update({
      where: { id },
      data: {
        name: body.name,
        description: body.description ?? null,
        imageUrl: body.imageUrl ?? null,
        isActive: body.isActive ?? existing.isActive,
        sortOrder: body.sortOrder ?? existing.sortOrder,
      },
      include: { _count: { select: { menuItems: true } } },
    });
    emitMenuRefresh('category-updated');
    res.json({
      category: {
        id: updated.id,
        name: updated.name,
        slug: updated.slug,
        description: updated.description,
        imageUrl: updated.imageUrl,
        sortOrder: updated.sortOrder,
        isActive: updated.isActive,
        itemCount: updated._count.menuItems,
        createdAt: updated.createdAt,
        updatedAt: updated.updatedAt,
      },
    });
  }),
);

router.delete(
  '/categories/:id',
  asyncHandler(async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const existing = await prisma.category.findUnique({ where: { id }, include: { _count: { select: { menuItems: true } } } });
    if (!existing) throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Category not found.');
    if (existing._count.menuItems > 0) {
      throw new AppError(409, 'CATEGORY_NOT_EMPTY', 'This category still has menu items. Move or delete them first.');
    }
    await prisma.category.delete({ where: { id } });
    emitMenuRefresh('category-deleted');
    res.json({ ok: true });
  }),
);

router.post(
  '/categories/reorder',
  asyncHandler(async (req, res) => {
    const body = z.object({ ids: z.array(z.number().int().positive()).min(1).max(100) }).parse(req.body);
    await prisma.$transaction(
      body.ids.map((id, index) => prisma.category.update({ where: { id }, data: { sortOrder: index + 1 } })),
    );
    emitMenuRefresh('categories-reordered');
    res.json({ ok: true });
  }),
);

/* ────────────────────────────── Tables & QR ────────────────────────────── */

const tableSchema = z.object({
  number: z.number().int().min(1, 'Table number must be positive').max(999),
  label: optionalText(60),
  isActive: z.boolean().optional(),
});

async function resolveQrBaseUrl(req: Request): Promise<string> {
  const settings = await getSettings();
  return (env.publicAppUrl || settings.publicBaseUrl || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
}

router.get(
  '/tables',
  asyncHandler(async (req, res) => {
    const [tables, qrBaseUrl] = await Promise.all([
      prisma.table.findMany({ orderBy: { number: 'asc' } }),
      resolveQrBaseUrl(req),
    ]);
    res.json({ tables: tables.map(serializeTable), qrBaseUrl });
  }),
);

router.post(
  '/tables',
  asyncHandler(async (req, res) => {
    const body = tableSchema.parse(req.body);
    const created = await prisma.table.create({
      data: { number: body.number, label: body.label ?? null, isActive: body.isActive ?? true },
    });
    res.status(201).json({ table: serializeTable(created) });
  }),
);

router.put(
  '/tables/:id',
  asyncHandler(async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const body = tableSchema.parse(req.body);
    const existing = await prisma.table.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'TABLE_NOT_FOUND', 'Table not found.');
    const updated = await prisma.table.update({
      where: { id },
      data: { number: body.number, label: body.label ?? null, isActive: body.isActive ?? existing.isActive },
    });
    emitMenuRefresh('table-updated');
    res.json({ table: serializeTable(updated) });
  }),
);

router.delete(
  '/tables/:id',
  asyncHandler(async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const existing = await prisma.table.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'TABLE_NOT_FOUND', 'Table not found.');
    await prisma.table.delete({ where: { id } });
    emitMenuRefresh('table-deleted');
    res.json({ ok: true });
  }),
);

router.get(
  '/tables/:id/qr',
  asyncHandler(async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const table = await prisma.table.findUnique({ where: { id } });
    if (!table) throw new AppError(404, 'TABLE_NOT_FOUND', 'Table not found.');
    const format = req.query.format === 'svg' ? 'svg' : 'png';
    const download = req.query.download === '1';
    const base = await resolveQrBaseUrl(req);
    const targetUrl = `${base}/order?table=${table.number}`;
    const options = {
      errorCorrectionLevel: 'M' as const,
      margin: 2,
      width: 720,
      color: { dark: '#3B241C', light: '#FCFAF7' },
    };
    res.setHeader('Cache-Control', 'no-store');
    if (format === 'svg') {
      const svg = await QRCode.toString(targetUrl, { ...options, type: 'svg' });
      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
      res.setHeader('Content-Disposition', `${download ? 'attachment' : 'inline'}; filename="table-${table.number}-qr.svg"`);
      res.send(svg);
      return;
    }
    const png = await QRCode.toBuffer(targetUrl, { ...options, type: 'png' });
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', `${download ? 'attachment' : 'inline'}; filename="table-${table.number}-qr.png"`);
    res.send(png);
  }),
);

/* ────────────────────────────── Orders & payments ────────────────────────────── */

const ordersQuerySchema = z.object({
  status: z.enum(['PENDING_PAYMENT', 'NEW', 'PREPARING', 'READY', 'SERVED', 'COLLECTED', 'CANCELLED']).optional(),
  paymentStatus: z.enum(['UNPAID', 'PENDING', 'PAID', 'FAILED', 'REFUNDED']).optional(),
  orderType: z.enum(['DINE_IN', 'PARCEL']).optional(),
  from: dateStringSchema.optional(),
  to: dateStringSchema.optional(),
});

router.get(
  '/orders',
  asyncHandler(async (req, res) => {
    const query = ordersQuerySchema.parse(req.query);
    const where: Prisma.OrderWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.paymentStatus) where.paymentStatus = query.paymentStatus;
    if (query.orderType) where.orderType = query.orderType;
    if (query.from || query.to) {
      where.createdAt = {
        ...(query.from ? { gte: new Date(`${query.from}T00:00:00.000Z`) } : {}),
        ...(query.to ? { lte: new Date(`${query.to}T23:59:59.999Z`) } : {}),
      };
    }
    const orders = await prisma.order.findMany({
      where,
      include: orderInclude,
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
    res.json({ orders: orders.map((order) => serializeOrder(order, 'admin')) });
  }),
);

const paymentsQuerySchema = z.object({
  status: z.enum(['CREATED', 'PAID', 'FAILED', 'REFUNDED']).optional(),
  method: z.enum(['UPI', 'CARD', 'NETBANKING', 'COUNTER', 'CASH']).optional(),
});

router.get(
  '/payments',
  asyncHandler(async (req, res) => {
    const query = paymentsQuerySchema.parse(req.query);
    const where: Prisma.PaymentWhereInput = {};
    if (query.status) where.status = query.status as PaymentStatus;
    if (query.method) where.method = query.method as PaymentMethod;
    const payments = await prisma.payment.findMany({
      where,
      include: { order: { select: { orderNumber: true, orderType: true, tableNumber: true, status: true } } },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
    res.json({
      payments: payments.map((payment) => ({
        ...serializePayment(payment),
        orderNumber: payment.order.orderNumber,
        orderType: payment.order.orderType,
        tableNumber: payment.order.tableNumber,
        orderStatus: payment.order.status,
      })),
    });
  }),
);

/* ────────────────────────────── Staff management ────────────────────────────── */

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(100)
  .refine(passwordIsStrong, 'Use 8+ characters with upper case, lower case and a number');

const staffCreateSchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(80),
  email: z.string().trim().email('Enter a valid email').max(200),
  password: passwordSchema,
  role: z.enum(['ADMIN', 'STAFF']),
});

const staffUpdateSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  role: z.enum(['ADMIN', 'STAFF']).optional(),
  isActive: z.boolean().optional(),
});

function publicUser(user: {
  id: number;
  name: string;
  email: string;
  isActive: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
  role: { id: number; name: string };
}) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role.name,
    roleId: user.role.id,
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
  };
}

router.get(
  '/staff',
  asyncHandler(async (_req, res) => {
    const users = await prisma.user.findMany({ include: { role: true }, orderBy: { createdAt: 'asc' } });
    res.json({ staff: users.map(publicUser) });
  }),
);

router.post(
  '/staff',
  asyncHandler(async (req, res) => {
    const body = staffCreateSchema.parse(req.body);
    const role = await prisma.role.findUnique({ where: { name: body.role } });
    if (!role) throw new AppError(500, 'ROLE_MISSING', 'That role is not configured. Run the database seed.');
    const existing = await prisma.user.findUnique({ where: { email: body.email.toLowerCase() } });
    if (existing) throw new AppError(409, 'EMAIL_IN_USE', 'An account with this email already exists.');
    const created = await prisma.user.create({
      data: {
        name: body.name,
        email: body.email.toLowerCase(),
        passwordHash: await hashPassword(body.password),
        roleId: role.id,
        isActive: true,
      },
      include: { role: true },
    });
    res.status(201).json({ user: publicUser(created) });
  }),
);

router.put(
  '/staff/:id',
  asyncHandler(async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const body = staffUpdateSchema.parse(req.body);
    const target = await prisma.user.findUnique({ where: { id }, include: { role: true } });
    if (!target) throw new AppError(404, 'USER_NOT_FOUND', 'Account not found.');

    const newRoleName = body.role ?? target.role.name;
    const newActive = body.isActive ?? target.isActive;

    if (id === req.user!.id && (newRoleName !== target.role.name || !newActive)) {
      throw new AppError(409, 'SELF_CHANGE_NOT_ALLOWED', 'You cannot deactivate your own account or change your own role.');
    }

    const removingActiveAdmin = target.role.name === 'ADMIN' && target.isActive && (newRoleName !== 'ADMIN' || !newActive);
    if (removingActiveAdmin) {
      const roleAdmin = await prisma.role.findUnique({ where: { name: 'ADMIN' } });
      const otherAdmins = await prisma.user.count({
        where: { id: { not: id }, isActive: true, roleId: roleAdmin?.id ?? -1 },
      });
      if (otherAdmins === 0) throw new AppError(409, 'LAST_ADMIN', 'At least one active admin account must remain.');
    }

    let roleId = target.roleId;
    if (newRoleName !== target.role.name) {
      const newRole = await prisma.role.findUnique({ where: { name: newRoleName } });
      if (!newRole) throw new AppError(500, 'ROLE_MISSING', 'That role is not configured.');
      roleId = newRole.id;
    }

    const accessChanged = newRoleName !== target.role.name || newActive !== target.isActive;
    const updated = await prisma.user.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: body.name } : {}),
        roleId,
        isActive: newActive,
        ...(accessChanged ? { tokenVersion: { increment: 1 } } : {}),
      },
      include: { role: true },
    });
    if (!newActive || newRoleName !== target.role.name) disconnectUser(id);
    res.json({ user: publicUser(updated) });
  }),
);

router.post(
  '/staff/:id/reset-password',
  asyncHandler(async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const body = z.object({ newPassword: passwordSchema }).parse(req.body);
    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) throw new AppError(404, 'USER_NOT_FOUND', 'Account not found.');
    await prisma.user.update({
      where: { id },
      data: { passwordHash: await hashPassword(body.newPassword), tokenVersion: { increment: 1 } },
    });
    disconnectUser(id);
    res.json({ ok: true, message: 'Password reset. The account must sign in again.' });
  }),
);

/* ────────────────────────────── Coupons ────────────────────────────── */

const couponSchema = z
  .object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,24}$/, 'Use 3–24 letters, numbers, - or _'),
    description: optionalText(160),
    type: z.enum(['PERCENT', 'FIXED']),
    value: z.number().positive('Value must be greater than zero').max(100000),
    minOrderAmount: z.number().min(0).max(100000).optional(),
    maxDiscount: z.number().positive().max(100000).nullable().optional(),
    isActive: z.boolean().optional(),
    startsAt: z.string().datetime({ offset: true }).nullable().optional(),
    expiresAt: z.string().datetime({ offset: true }).nullable().optional(),
    usageLimit: z.number().int().positive().max(1000000).nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.type === 'PERCENT' && data.value > 100) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['value'], message: 'Percentage discount cannot exceed 100%' });
    }
    if (data.startsAt && data.expiresAt && new Date(data.startsAt) >= new Date(data.expiresAt)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['expiresAt'], message: 'Expiry must be after the start date' });
    }
  });

function couponData(body: z.infer<typeof couponSchema>) {
  return {
    code: body.code,
    description: body.description ?? null,
    type: body.type,
    value: body.value,
    minOrderAmount: body.minOrderAmount ?? 0,
    maxDiscount: body.type === 'PERCENT' ? body.maxDiscount ?? null : null,
    isActive: body.isActive ?? true,
    startsAt: body.startsAt ? new Date(body.startsAt) : null,
    expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
    usageLimit: body.usageLimit ?? null,
  };
}

router.get(
  '/coupons',
  asyncHandler(async (_req, res) => {
    const coupons = await prisma.coupon.findMany({ orderBy: { createdAt: 'desc' } });
    res.json({
      coupons: coupons.map((coupon) => ({
        ...coupon,
        value: Number(coupon.value),
        minOrderAmount: Number(coupon.minOrderAmount),
        maxDiscount: coupon.maxDiscount === null ? null : Number(coupon.maxDiscount),
      })),
    });
  }),
);

router.post(
  '/coupons',
  asyncHandler(async (req, res) => {
    const body = couponSchema.parse(req.body);
    const created = await prisma.coupon.create({ data: couponData(body) });
    res.status(201).json({ coupon: { ...created, value: Number(created.value), minOrderAmount: Number(created.minOrderAmount), maxDiscount: created.maxDiscount === null ? null : Number(created.maxDiscount) } });
  }),
);

router.put(
  '/coupons/:id',
  asyncHandler(async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const body = couponSchema.parse(req.body);
    const existing = await prisma.coupon.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'COUPON_NOT_FOUND', 'Coupon not found.');
    const updated = await prisma.coupon.update({ where: { id }, data: couponData(body) });
    res.json({ coupon: { ...updated, value: Number(updated.value), minOrderAmount: Number(updated.minOrderAmount), maxDiscount: updated.maxDiscount === null ? null : Number(updated.maxDiscount) } });
  }),
);

router.delete(
  '/coupons/:id',
  asyncHandler(async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const existing = await prisma.coupon.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'COUPON_NOT_FOUND', 'Coupon not found.');
    await prisma.coupon.delete({ where: { id } });
    res.json({ ok: true });
  }),
);

/* ────────────────────────────── Cafe settings ────────────────────────────── */

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24-hour)');
const timezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: value }).format();
      return true;
    } catch {
      return false;
    }
  }, 'Enter a valid IANA timezone, for example Asia/Kolkata');

const settingsSchema = z.object({
  cafeName: z.string().trim().min(2, 'Cafe name is required').max(80),
  tagline: optionalText(120),
  logoUrl: z.preprocess(emptyToNull, safeImageUrl.nullable().optional()),
  address: z.string().trim().min(5, 'Address is required').max(300),
  phone: z.string().trim().min(6, 'Phone number is required').max(30),
  email: z.preprocess(emptyToNull, z.string().trim().email('Enter a valid email').max(120).nullable().optional()),
  gstNumber: optionalText(30),
  gstPercent: z.number().min(0, 'GST cannot be negative').max(28, 'GST cannot exceed 28%'),
  packagingCharge: z.number().min(0).max(500),
  packagingEnabled: z.boolean(),
  openingTime: timeSchema,
  closingTime: timeSchema,
  timezone: timezoneSchema,
  prepTimeMinutes: z.number().int().min(1).max(120),
  dineInEnabled: z.boolean(),
  parcelEnabled: z.boolean(),
  payAtCounterEnabled: z.boolean(),
  onlinePaymentEnabled: z.boolean(),
  acceptOrders: z.boolean(),
  couponsEnabled: z.boolean(),
  razorpayKeyId: z.preprocess(
    emptyToNull,
    z.string().trim().regex(/^rzp_(test|live)_[A-Za-z0-9]+$/, 'Razorpay Key ID starts with rzp_test_ or rzp_live_').max(100).nullable().optional(),
  ),
  publicBaseUrl: z.preprocess(emptyToNull, z.string().trim().url('Enter a valid URL').max(300).nullable().optional()),
});

router.get(
  '/settings',
  asyncHandler(async (req, res) => {
    const settings = await getSettings();
    res.json({ settings: fullSettings(settings), integrations: integrationInfo(settings, req) });
  }),
);

router.put(
  '/settings',
  asyncHandler(async (req, res) => {
    const body = settingsSchema.parse(req.body);
    const current = await getSettings();
    const updated = await prisma.cafeSettings.update({
      where: { id: current.id },
      data: {
        cafeName: body.cafeName,
        tagline: body.tagline ?? null,
        logoUrl: body.logoUrl ?? null,
        address: body.address,
        phone: body.phone,
        email: body.email ?? null,
        gstNumber: body.gstNumber ? body.gstNumber.toUpperCase() : null,
        gstPercent: body.gstPercent,
        packagingCharge: body.packagingCharge,
        packagingEnabled: body.packagingEnabled,
        openingTime: body.openingTime,
        closingTime: body.closingTime,
        timezone: body.timezone,
        prepTimeMinutes: body.prepTimeMinutes,
        dineInEnabled: body.dineInEnabled,
        parcelEnabled: body.parcelEnabled,
        payAtCounterEnabled: body.payAtCounterEnabled,
        onlinePaymentEnabled: body.onlinePaymentEnabled,
        acceptOrders: body.acceptOrders,
        couponsEnabled: body.couponsEnabled,
        razorpayKeyId: body.razorpayKeyId || null,
        publicBaseUrl: body.publicBaseUrl ? body.publicBaseUrl.replace(/\/+$/, '') : null,
      },
    });
    emitMenuRefresh('settings-updated');
    res.json({ settings: fullSettings(updated), integrations: integrationInfo(updated, req) });
  }),
);

/* ────────────────────────────── Image upload ────────────────────────────── */

const MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

router.post(
  '/upload',
  upload.single('image'),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new AppError(400, 'NO_FILE', 'Choose an image to upload.');
    const file = req.file;

    if (cloudinaryConfigured) {
      try {
        const result = await new Promise<{ secure_url: string }>((resolve, reject) => {
          const stream = cloudinary.uploader.upload_stream(
            { folder: 'brew-haven/menu', resource_type: 'image' },
            (error, uploadResult) => {
              if (error || !uploadResult) reject(error ?? new Error('Cloudinary upload failed'));
              else resolve(uploadResult as { secure_url: string });
            },
          );
          stream.end(file.buffer);
        });
        res.status(201).json({ url: result.secure_url, storage: 'cloudinary' });
      } catch (error) {
        console.error('[upload] Cloudinary failed', error);
        throw new AppError(502, 'UPLOAD_FAILED', 'Image upload failed. Please try again.');
      }
      return;
    }

    fs.mkdirSync(uploadDir, { recursive: true });
    const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${MIME_EXT[file.mimetype] ?? 'jpg'}`;
    fs.writeFileSync(path.join(uploadDir, filename), file.buffer);
    res.status(201).json({ url: `/uploads/${filename}`, storage: 'local' });
  }),
);

export default router;
