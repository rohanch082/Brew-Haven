import type { CafeSettings, Prisma, PrismaClient } from '@prisma/client';
import { prisma } from './prisma.js';

export type Db = PrismaClient | Prisma.TransactionClient;

const DEFAULT_SETTINGS = {
  cafeName: 'Brew Haven',
  tagline: 'Specialty Coffee & Kitchen',
  logoUrl: null as string | null,
  address: '14, Maple Lane, Indiranagar, Bengaluru 560038',
  phone: '+91 98765 43210',
  email: 'hello@brewhaven.cafe',
  gstNumber: '29ABCDE1234F1Z5',
  gstPercent: 5,
  packagingCharge: 12,
  packagingEnabled: true,
  openingTime: '08:00',
  closingTime: '23:00',
  timezone: 'Asia/Kolkata',
  prepTimeMinutes: 15,
  dineInEnabled: true,
  parcelEnabled: true,
  payAtCounterEnabled: true,
  onlinePaymentEnabled: true,
  acceptOrders: true,
  couponsEnabled: true,
  razorpayKeyId: null as string | null,
  publicBaseUrl: null as string | null,
  currency: 'INR',
};

export async function getSettings(db: Db = prisma): Promise<CafeSettings> {
  const existing = await db.cafeSettings.findUnique({ where: { id: 1 } });
  if (existing) return existing;
  return db.cafeSettings.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1, ...DEFAULT_SETTINGS },
  });
}

export function zonedParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value || 0);
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
    second: get('second'),
  };
}

export function dateKeyInTz(date: Date, timeZone: string): string {
  const { year, month, day } = zonedParts(date, timeZone);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function minutesFromTime(value: string): number {
  const [h, m] = value.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** Informational open/closed state. Orders are gated by the `acceptOrders` setting. */
export function isWithinOpeningHours(settings: CafeSettings, now = new Date()): boolean {
  const parts = zonedParts(now, settings.timezone || 'Asia/Kolkata');
  const current = parts.hour * 60 + parts.minute;
  const open = minutesFromTime(settings.openingTime);
  const close = minutesFromTime(settings.closingTime);
  if (open === close) return true;
  if (open < close) return current >= open && current < close;
  return current >= open || current < close;
}

export function publicSettings(settings: CafeSettings) {
  return {
    cafeName: settings.cafeName,
    tagline: settings.tagline,
    logoUrl: settings.logoUrl,
    address: settings.address,
    phone: settings.phone,
    email: settings.email,
    openingTime: settings.openingTime,
    closingTime: settings.closingTime,
    timezone: settings.timezone,
    prepTimeMinutes: settings.prepTimeMinutes,
    gstPercent: Number(settings.gstPercent),
    packagingCharge: settings.packagingEnabled ? Number(settings.packagingCharge) : 0,
    packagingEnabled: settings.packagingEnabled,
    dineInEnabled: settings.dineInEnabled,
    parcelEnabled: settings.parcelEnabled,
    payAtCounterEnabled: settings.payAtCounterEnabled,
    onlinePaymentEnabled: settings.onlinePaymentEnabled,
    acceptOrders: settings.acceptOrders,
    couponsEnabled: settings.couponsEnabled,
    currency: settings.currency,
    isOpenNow: isWithinOpeningHours(settings),
  };
}

export function fullSettings(settings: CafeSettings) {
  return {
    id: settings.id,
    cafeName: settings.cafeName,
    tagline: settings.tagline,
    logoUrl: settings.logoUrl,
    address: settings.address,
    phone: settings.phone,
    email: settings.email,
    gstNumber: settings.gstNumber,
    gstPercent: Number(settings.gstPercent),
    packagingCharge: Number(settings.packagingCharge),
    packagingEnabled: settings.packagingEnabled,
    openingTime: settings.openingTime,
    closingTime: settings.closingTime,
    timezone: settings.timezone,
    prepTimeMinutes: settings.prepTimeMinutes,
    dineInEnabled: settings.dineInEnabled,
    parcelEnabled: settings.parcelEnabled,
    payAtCounterEnabled: settings.payAtCounterEnabled,
    onlinePaymentEnabled: settings.onlinePaymentEnabled,
    acceptOrders: settings.acceptOrders,
    couponsEnabled: settings.couponsEnabled,
    razorpayKeyId: settings.razorpayKeyId,
    publicBaseUrl: settings.publicBaseUrl,
    currency: settings.currency,
    isOpenNow: isWithinOpeningHours(settings),
    updatedAt: settings.updatedAt,
  };
}
