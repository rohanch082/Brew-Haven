import { Prisma } from '@prisma/client';
import type { CafeSettings, Coupon, PrismaClient } from '@prisma/client';
import { AppError } from './http.js';

export type Db = PrismaClient | Prisma.TransactionClient;

export const SUGAR_OPTIONS = ['Regular Sugar', 'Less Sugar', 'No Sugar', 'Extra Sugar'] as const;
export const ICE_OPTIONS = ['Normal Ice', 'Less Ice', 'No Ice', 'Extra Ice'] as const;

export type SugarPreference = (typeof SUGAR_OPTIONS)[number];
export type IcePreference = (typeof ICE_OPTIONS)[number];

export const menuItemInclude = {
  category: { select: { id: true, name: true, isActive: true } },
  sizes: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] },
  addOns: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] },
} satisfies Prisma.MenuItemInclude;

export type MenuItemFull = Prisma.MenuItemGetPayload<{ include: typeof menuItemInclude }>;

export interface QuoteItemInput {
  lineId?: string;
  menuItemId: number;
  sizeId?: number | null;
  addOnIds?: number[];
  quantity: number;
}

export interface PricedAddOn {
  id: number;
  name: string;
  price: number;
}

export interface PricedLine {
  lineId?: string;
  menuItemId: number;
  itemName: string;
  imageUrl: string;
  categoryId: number;
  categoryName: string;
  isVeg: boolean;
  isIced: boolean;
  prepTimeMinutes: number;
  sizeId: number;
  sizeName: string;
  basePrice: number;
  sizePrice: number;
  addOnsPrice: number;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  addOns: PricedAddOn[];
}

export interface AppliedCoupon {
  id: number | null;
  code: string | null;
  valid: boolean;
  message: string | null;
  discount: number;
}

export interface QuoteResult {
  lines: PricedLine[];
  subtotal: number;
  discount: number;
  gstPercent: number;
  gstAmount: number;
  packagingCharge: number;
  total: number;
  coupon: AppliedCoupon;
}

export const toPaise = (value: number | string | Prisma.Decimal): number => Math.round(Number(value) * 100);
export const fromPaise = (value: number): number => Math.round(value) / 100;

function invalidCoupon(code: string, message: string): AppliedCoupon {
  return { id: null, code, valid: false, message, discount: 0 };
}

export async function evaluateCoupon(
  db: Db,
  rawCode: string,
  subtotalPaise: number,
  settings: CafeSettings,
): Promise<{ coupon: AppliedCoupon; couponRow: Coupon | null }> {
  const code = rawCode.trim().toUpperCase();
  if (!code) return { coupon: { id: null, code: null, valid: false, message: null, discount: 0 }, couponRow: null };
  if (!settings.couponsEnabled) {
    return { coupon: invalidCoupon(code, 'Coupons are currently disabled.'), couponRow: null };
  }

  const row = await db.coupon.findUnique({ where: { code } });
  if (!row || !row.isActive) return { coupon: invalidCoupon(code, 'This coupon code is not valid.'), couponRow: null };

  const now = new Date();
  if (row.startsAt && row.startsAt > now) return { coupon: invalidCoupon(code, 'This coupon is not active yet.'), couponRow: row };
  if (row.expiresAt && row.expiresAt < now) return { coupon: invalidCoupon(code, 'This coupon has expired.'), couponRow: row };
  if (row.usageLimit !== null && row.usedCount >= row.usageLimit) {
    return { coupon: invalidCoupon(code, 'This coupon has reached its usage limit.'), couponRow: row };
  }

  const minPaise = toPaise(row.minOrderAmount);
  if (subtotalPaise < minPaise) {
    return {
      coupon: invalidCoupon(code, `Add items worth ₹${fromPaise(Math.max(0, minPaise - subtotalPaise))} more to use ${code}.`),
      couponRow: row,
    };
  }

  let discountPaise = 0;
  if (row.type === 'PERCENT') {
    discountPaise = Math.round((subtotalPaise * Number(row.value)) / 100);
    if (row.maxDiscount !== null) discountPaise = Math.min(discountPaise, toPaise(row.maxDiscount));
  } else {
    discountPaise = toPaise(row.value);
  }
  discountPaise = Math.max(0, Math.min(discountPaise, subtotalPaise));

  return {
    coupon: { id: row.id, code: row.code, valid: true, message: `${row.code} applied — you saved ₹${fromPaise(discountPaise)}.`, discount: fromPaise(discountPaise) },
    couponRow: row,
  };
}

export async function buildQuote(
  db: Db,
  params: { items: QuoteItemInput[]; orderType: 'DINE_IN' | 'PARCEL'; couponCode?: string | null },
  settings: CafeSettings,
): Promise<QuoteResult> {
  const { items, orderType } = params;
  if (!Array.isArray(items) || items.length === 0) throw new AppError(400, 'EMPTY_CART', 'Your cart is empty.');
  if (items.length > 40) throw new AppError(400, 'CART_TOO_LARGE', 'Your cart has too many items. Please split the order.');
  for (const item of items) {
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 20) {
      throw new AppError(400, 'INVALID_QUANTITY', 'Quantity must be between 1 and 20.');
    }
  }

  const ids = [...new Set(items.map((item) => item.menuItemId))];
  const menuItems = await db.menuItem.findMany({ where: { id: { in: ids } }, include: menuItemInclude });
  const map = new Map(menuItems.map((item) => [item.id, item]));

  const lines: PricedLine[] = [];
  let subtotalPaise = 0;

  for (const input of items) {
    const item = map.get(input.menuItemId);
    if (!item) throw new AppError(409, 'ITEM_UNAVAILABLE', 'An item in your cart is no longer on the menu.');
    if (!item.category.isActive || !item.isAvailable) {
      throw new AppError(409, 'ITEM_UNAVAILABLE', `${item.name} is currently unavailable. Please remove it from your cart.`);
    }
    if (item.sizes.length === 0) {
      throw new AppError(409, 'ITEM_UNAVAILABLE', `${item.name} is not configured for ordering right now.`);
    }

    const size =
      (input.sizeId ? item.sizes.find((entry) => entry.id === input.sizeId) : undefined) ??
      (input.sizeId ? undefined : item.sizes.find((entry) => entry.isDefault) ?? item.sizes[0]);
    if (!size) throw new AppError(400, 'INVALID_SIZE', `The selected size for ${item.name} is not available.`);

    const addOnIds = [...new Set(input.addOnIds ?? [])];
    const chosenAddOns = addOnIds.map((id) => {
      const addOn = item.addOns.find((entry) => entry.id === id && entry.isActive);
      if (!addOn) throw new AppError(400, 'INVALID_ADDON', `An add-on for ${item.name} is no longer available.`);
      return addOn;
    });

    const basePricePaise = toPaise(item.basePrice);
    const sizePricePaise = toPaise(size.price);
    const addOnsPaise = chosenAddOns.reduce((sum, addOn) => sum + toPaise(addOn.price), 0);
    const unitPricePaise = sizePricePaise + addOnsPaise;
    const lineTotalPaise = unitPricePaise * input.quantity;
    subtotalPaise += lineTotalPaise;

    lines.push({
      ...(input.lineId ? { lineId: input.lineId } : {}),
      menuItemId: item.id,
      itemName: item.name,
      imageUrl: item.imageUrl,
      categoryId: item.categoryId,
      categoryName: item.category.name,
      isVeg: item.isVeg,
      isIced: item.isIced,
      prepTimeMinutes: item.prepTimeMinutes,
      sizeId: size.id,
      sizeName: size.name,
      basePrice: fromPaise(basePricePaise),
      sizePrice: fromPaise(sizePricePaise),
      addOnsPrice: fromPaise(addOnsPaise),
      unitPrice: fromPaise(unitPricePaise),
      quantity: input.quantity,
      lineTotal: fromPaise(lineTotalPaise),
      addOns: chosenAddOns.map((addOn) => ({ id: addOn.id, name: addOn.name, price: fromPaise(toPaise(addOn.price)) })),
    });
  }

  const { coupon, couponRow } = await evaluateCoupon(db, params.couponCode ?? '', subtotalPaise, settings);
  const discountPaise = coupon.valid ? toPaise(coupon.discount) : 0;
  const gstPercent = Number(settings.gstPercent);
  const taxablePaise = Math.max(0, subtotalPaise - discountPaise);
  const gstPaise = Math.round((taxablePaise * gstPercent) / 100);
  const packagingPaise =
    orderType === 'PARCEL' && settings.packagingEnabled ? toPaise(settings.packagingCharge) : 0;
  const totalPaise = taxablePaise + gstPaise + packagingPaise;

  return {
    lines,
    subtotal: fromPaise(subtotalPaise),
    discount: fromPaise(discountPaise),
    gstPercent,
    gstAmount: fromPaise(gstPaise),
    packagingCharge: fromPaise(packagingPaise),
    total: fromPaise(totalPaise),
    coupon: { ...coupon, id: coupon.valid ? couponRow?.id ?? null : null },
  };
}
