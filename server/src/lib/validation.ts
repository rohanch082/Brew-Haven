import { z } from 'zod';
import { ICE_OPTIONS, SUGAR_OPTIONS } from './pricing.js';

export const safeImageUrl = z
  .string()
  .trim()
  .min(1, 'Image is required')
  .max(1000, 'Image URL is too long')
  .refine(
    (value) => /^https?:\/\//i.test(value) || value.startsWith('/uploads/') || value.startsWith('/images/'),
    'Use an http(s) URL or an uploaded image path',
  );

export const quoteItemSchema = z.object({
  lineId: z.string().trim().max(80).optional(),
  menuItemId: z.number().int().positive(),
  sizeId: z.number().int().positive().nullable().optional(),
  addOnIds: z.array(z.number().int().positive()).max(20).optional().default([]),
  quantity: z.number().int().min(1).max(20),
});

export const orderItemSchema = quoteItemSchema.extend({
  sugarPreference: z.enum(SUGAR_OPTIONS).nullable().optional(),
  icePreference: z.enum(ICE_OPTIONS).nullable().optional(),
  specialInstructions: z.string().trim().max(200, 'Special instructions must be 200 characters or less').nullable().optional(),
});

const orderBaseSchema = z.object({
  items: z.array(orderItemSchema).min(1, 'Add at least one item').max(40),
  orderType: z.enum(['DINE_IN', 'PARCEL']),
  tableId: z.number().int().positive().nullable().optional(),
  tableNumber: z.number().int().min(1).max(999).nullable().optional(),
  customerName: z.string().trim().max(80, 'Name must be 80 characters or less').nullable().optional(),
  customerPhone: z.string().trim().max(20).nullable().optional(),
  pickupInstructions: z.string().trim().max(200).nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
  couponCode: z.string().trim().max(40).nullable().optional(),
});

export const quoteSchema = z.object({
  items: z.array(quoteItemSchema).min(1).max(40),
  orderType: z.enum(['DINE_IN', 'PARCEL']),
  couponCode: z.string().trim().max(40).nullable().optional(),
});

export const createPublicOrderSchema = orderBaseSchema.extend({
  paymentChoice: z.enum(['ONLINE', 'COUNTER']),
  idempotencyKey: z.string().trim().min(8).max(80),
});

export const createPosOrderSchema = orderBaseSchema.extend({
  idempotencyKey: z.string().trim().min(8).max(80).optional(),
  paidNow: z.boolean().optional(),
  posPaymentMethod: z.enum(['CASH', 'UPI', 'CARD']).optional(),
});

export const dateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
