import { Prisma } from '@prisma/client';
import { fromPaise, toPaise } from './pricing.js';
import { prisma } from './prisma.js';
import { orderInclude, serializeOrder } from './serializers.js';
import { dateKeyInTz, getSettings } from './settings.js';

export type ReportRange = 'daily' | 'weekly' | 'monthly';

interface MetricOrder {
  id: number;
  orderNumber: string;
  orderType: 'DINE_IN' | 'PARCEL';
  status: string;
  paymentStatus: string;
  paymentMethod: string | null;
  tableNumber: number | null;
  customerName: string | null;
  customerPhone: string | null;
  subtotal: Prisma.Decimal;
  discount: Prisma.Decimal;
  gstAmount: Prisma.Decimal;
  packagingCharge: Prisma.Decimal;
  totalAmount: Prisma.Decimal;
  completedAt: Date | null;
  createdAt: Date;
  items: {
    menuItemId: number | null;
    itemName: string;
    quantity: number;
    lineTotal: Prisma.Decimal;
    menuItem: { categoryId: number; category: { name: string } } | null;
  }[];
}

const METHOD_LABELS: Record<string, string> = {
  UPI: 'UPI',
  CARD: 'Cards',
  NETBANKING: 'Net Banking',
  COUNTER: 'Pay at Counter',
  CASH: 'Cash',
  OTHER: 'Other',
};

const metricInclude = {
  items: {
    select: {
      menuItemId: true,
      itemName: true,
      quantity: true,
      lineTotal: true,
      menuItem: { select: { categoryId: true, category: { select: { name: true } } } },
    },
  },
} satisfies Prisma.OrderInclude;

const pad2 = (value: number) => String(value).padStart(2, '0');

function keyToUtc(key: string): Date {
  return new Date(`${key}T00:00:00.000Z`);
}

function addDays(key: string, days: number): string {
  const date = keyToUtc(key);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function mondayOf(key: string): string {
  const day = keyToUtc(key).getUTCDay();
  return addDays(key, -((day + 6) % 7));
}

function monthKeyOf(key: string): string {
  return key.slice(0, 7);
}

function addMonths(monthKey: string, months: number): string {
  const [year, month] = monthKey.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1 + months, 1));
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}`;
}

function labelForDayKey(key: string): string {
  return keyToUtc(key).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

function labelForMonthKey(key: string): string {
  return keyToUtc(`${key}-01`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' });
}

interface BucketDef {
  key: string;
  label: string;
}

function getBuckets(range: ReportRange, todayKey: string): { buckets: BucketDef[]; startKey: string; endKey: string; rangeLabel: string; bucketOf: (dateKey: string) => string } {
  if (range === 'daily') {
    const startKey = addDays(todayKey, -13);
    const buckets: BucketDef[] = [];
    for (let i = 0; i < 14; i += 1) {
      const key = addDays(startKey, i);
      buckets.push({ key, label: labelForDayKey(key) });
    }
    return { buckets, startKey, endKey: todayKey, rangeLabel: 'Last 14 days', bucketOf: (dateKey) => dateKey };
  }
  if (range === 'weekly') {
    const currentMonday = mondayOf(todayKey);
    const startKey = addDays(currentMonday, -7 * 7);
    const buckets: BucketDef[] = [];
    for (let i = 0; i < 8; i += 1) {
      const key = addDays(startKey, i * 7);
      buckets.push({ key, label: labelForDayKey(key) });
    }
    return { buckets, startKey, endKey: todayKey, rangeLabel: 'Last 8 weeks', bucketOf: (dateKey) => mondayOf(dateKey) };
  }
  const currentMonth = monthKeyOf(todayKey);
  const startMonth = addMonths(currentMonth, -5);
  const buckets: BucketDef[] = [];
  for (let i = 0; i < 6; i += 1) {
    const key = addMonths(startMonth, i);
    buckets.push({ key, label: labelForMonthKey(key) });
  }
  return { buckets, startKey: `${startMonth}-01`, endKey: todayKey, rangeLabel: 'Last 6 months', bucketOf: (dateKey) => monthKeyOf(dateKey) };
}

function percentChange(current: number, previous: number): number {
  if (previous === 0) return current > 0 ? 100 : 0;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

async function fetchMetricOrders(since: Date): Promise<MetricOrder[]> {
  return prisma.order.findMany({
    where: { status: { notIn: ['PENDING_PAYMENT'] }, createdAt: { gte: since } },
    include: metricInclude,
    orderBy: { createdAt: 'desc' },
  });
}

function summarize(
  orders: MetricOrder[],
  buckets: BucketDef[],
  startKey: string,
  endKey: string,
  timezone: string,
  bucketOf: (dateKey: string) => string,
) {
  const cells = new Map(buckets.map((bucket) => [bucket.key, { key: bucket.key, label: bucket.label, revenuePaise: 0, orders: 0, paidOrders: 0 }]));
  const bestsellerMap = new Map<string, { menuItemId: number | null; name: string; quantity: number; revenuePaise: number }>();
  const categoryMap = new Map<string, { name: string; quantity: number; revenuePaise: number }>();
  const paymentMap = new Map<string, { method: string; label: string; orders: number; revenuePaise: number }>();
  const typeMap = new Map<string, { type: string; label: string; orders: number; revenuePaise: number }>([
    ['DINE_IN', { type: 'DINE_IN', label: 'Dine-In', orders: 0, revenuePaise: 0 }],
    ['PARCEL', { type: 'PARCEL', label: 'Parcel', orders: 0, revenuePaise: 0 }],
  ]);

  let totalRevenuePaise = 0;
  let totalOrders = 0;
  let paidOrders = 0;
  let itemsSold = 0;
  let cancelledOrders = 0;
  const rows: {
    orderNumber: string;
    date: string;
    time: string;
    orderType: string;
    table: string;
    customer: string;
    status: string;
    paymentStatus: string;
    paymentMethod: string;
    subtotal: number;
    discount: number;
    gst: number;
    packaging: number;
    total: number;
  }[] = [];

  for (const order of orders) {
    const date = dateKeyInTz(order.createdAt, timezone);
    if (date < startKey || date > endKey) continue;

    const rowTime = order.createdAt.toLocaleTimeString('en-IN', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

    rows.push({
      orderNumber: order.orderNumber,
      date,
      time: rowTime,
      orderType: order.orderType === 'DINE_IN' ? 'Dine-In' : 'Parcel',
      table: order.tableNumber ? `Table ${order.tableNumber}` : '-',
      customer: order.customerName || '-',
      status: order.status,
      paymentStatus: order.paymentStatus,
      paymentMethod: order.paymentMethod ? METHOD_LABELS[order.paymentMethod] || order.paymentMethod : '-',
      subtotal: Number(order.subtotal),
      discount: Number(order.discount),
      gst: Number(order.gstAmount),
      packaging: Number(order.packagingCharge),
      total: Number(order.totalAmount),
    });

    if (order.status === 'CANCELLED') {
      cancelledOrders += 1;
      continue;
    }

    const bucketKey = bucketOf(date);
    const cell = cells.get(bucketKey);
    const orderPaid = order.paymentStatus === 'PAID';
    const totalPaise = toPaise(order.totalAmount);

    totalOrders += 1;
    if (cell) cell.orders += 1;
    if (orderPaid) {
      paidOrders += 1;
      totalRevenuePaise += totalPaise;
      if (cell) {
        cell.revenuePaise += totalPaise;
        cell.paidOrders += 1;
      }
      const method = order.paymentMethod || 'OTHER';
      const pay = paymentMap.get(method) ?? { method, label: METHOD_LABELS[method] || method, orders: 0, revenuePaise: 0 };
      pay.orders += 1;
      pay.revenuePaise += totalPaise;
      paymentMap.set(method, pay);
    }

    const type = order.orderType;
    const typeEntry = typeMap.get(type) ?? {
      type,
      label: type === 'DINE_IN' ? 'Dine-In' : 'Parcel',
      orders: 0,
      revenuePaise: 0,
    };
    typeEntry.orders += 1;
    if (orderPaid) typeEntry.revenuePaise += totalPaise;
    typeMap.set(type, typeEntry);

    for (const item of order.items) {
      itemsSold += item.quantity;
      const bestKey = item.menuItemId ? `m${item.menuItemId}` : `n${item.itemName}`;
      const best = bestsellerMap.get(bestKey) ?? {
        menuItemId: item.menuItemId,
        name: item.itemName,
        quantity: 0,
        revenuePaise: 0,
      };
      best.quantity += item.quantity;
      if (orderPaid) best.revenuePaise += toPaise(item.lineTotal);
      bestsellerMap.set(bestKey, best);

      if (orderPaid) {
        const categoryName = item.menuItem?.category.name ?? 'Other';
        const category = categoryMap.get(categoryName) ?? { name: categoryName, quantity: 0, revenuePaise: 0 };
        category.quantity += item.quantity;
        category.revenuePaise += toPaise(item.lineTotal);
        categoryMap.set(categoryName, category);
      }
    }
  }

  return {
    summary: {
      totalRevenue: fromPaise(totalRevenuePaise),
      totalOrders,
      paidOrders,
      averageOrderValue: paidOrders > 0 ? fromPaise(Math.round(totalRevenuePaise / paidOrders)) : 0,
      itemsSold,
      cancelledOrders,
    },
    series: buckets.map((bucket) => {
      const cell = cells.get(bucket.key)!;
      return {
        key: bucket.key,
        label: bucket.label,
        revenue: fromPaise(cell.revenuePaise),
        orders: cell.orders,
        paidOrders: cell.paidOrders,
      };
    }),
    bestsellers: [...bestsellerMap.values()]
      .map((entry) => ({
        menuItemId: entry.menuItemId,
        name: entry.name,
        quantity: entry.quantity,
        revenue: fromPaise(entry.revenuePaise),
      }))
      .sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue)
      .slice(0, 10),
    categoryRevenue: [...categoryMap.values()]
      .map((entry) => ({ name: entry.name, quantity: entry.quantity, revenue: fromPaise(entry.revenuePaise) }))
      .sort((a, b) => b.revenue - a.revenue),
    paymentBreakdown: [...paymentMap.values()]
      .map((entry) => ({ method: entry.method, label: entry.label, orders: entry.orders, revenue: fromPaise(entry.revenuePaise) }))
      .sort((a, b) => b.revenue - a.revenue),
    orderTypeBreakdown: [...typeMap.values()].map((entry) => ({
      type: entry.type,
      label: entry.label,
      orders: entry.orders,
      revenue: fromPaise(entry.revenuePaise),
    })),
    orders: rows,
  };
}

export async function getReportData(range: ReportRange) {
  const settings = await getSettings();
  const timezone = settings.timezone || 'Asia/Kolkata';
  const todayKey = dateKeyInTz(new Date(), timezone);
  const { buckets, startKey, endKey, rangeLabel, bucketOf } = getBuckets(range, todayKey);
  const since = new Date(Date.now() - 240 * 24 * 60 * 60 * 1000);
  const orders = await fetchMetricOrders(since);
  const aggregated = summarize(orders, buckets, startKey, endKey, timezone, bucketOf);

  return {
    range,
    rangeLabel,
    periodStart: startKey,
    periodEnd: endKey,
    ...aggregated,
  };
}

export async function getDashboardData() {
  const settings = await getSettings();
  const timezone = settings.timezone || 'Asia/Kolkata';
  const now = new Date();
  const todayKey = dateKeyInTz(now, timezone);
  const yesterdayKey = addDays(todayKey, -1);
  const since = new Date(Date.now() - 240 * 24 * 60 * 60 * 1000);
  const orders = await fetchMetricOrders(since);

  const daily = getBuckets('daily', todayKey);
  const weekly = getBuckets('weekly', todayKey);
  const monthly = getBuckets('monthly', todayKey);

  const todayOrders = orders.filter((order) => dateKeyInTz(order.createdAt, timezone) === todayKey);
  const confirmedToday = todayOrders.filter((order) => order.status !== 'CANCELLED');
  const completedOrdersToday = orders.filter(
    (order) => (order.status === 'SERVED' || order.status === 'COLLECTED') && order.completedAt && dateKeyInTz(order.completedAt, timezone) === todayKey,
  ).length;
  const yesterdayOrders = orders.filter((order) => dateKeyInTz(order.createdAt, timezone) === yesterdayKey && order.status !== 'CANCELLED');

  const revenueToday = confirmedToday
    .filter((order) => order.paymentStatus === 'PAID')
    .reduce((sum, order) => sum + toPaise(order.totalAmount), 0);
  const paidTodayCount = confirmedToday.filter((order) => order.paymentStatus === 'PAID').length;
  const revenueYesterday = yesterdayOrders
    .filter((order) => order.paymentStatus === 'PAID')
    .reduce((sum, order) => sum + toPaise(order.totalAmount), 0);

  const [pendingOrders, unpaidOrders, recentOrders] = await Promise.all([
    prisma.order.count({ where: { status: { in: ['NEW', 'PREPARING', 'READY'] } } }),
    prisma.order.count({ where: { paymentStatus: 'UNPAID', status: { in: ['NEW', 'PREPARING', 'READY'] } } }),
    prisma.order.findMany({
      where: { status: { not: 'PENDING_PAYMENT' } },
      include: orderInclude,
      orderBy: { createdAt: 'desc' },
      take: 6,
    }),
  ]);

  const thirtyDaysAgoKey = addDays(todayKey, -29);
  const last30 = orders.filter((order) => dateKeyInTz(order.createdAt, timezone) >= thirtyDaysAgoKey && order.status !== 'CANCELLED');
  const bestsellerMap = new Map<string, { name: string; quantity: number; revenuePaise: number }>();
  for (const order of last30) {
    const paid = order.paymentStatus === 'PAID';
    for (const item of order.items) {
      const key = item.menuItemId ? `m${item.menuItemId}` : `n${item.itemName}`;
      const entry = bestsellerMap.get(key) ?? { name: item.itemName, quantity: 0, revenuePaise: 0 };
      entry.quantity += item.quantity;
      if (paid) entry.revenuePaise += toPaise(item.lineTotal);
      bestsellerMap.set(key, entry);
    }
  }
  const bestsellers = [...bestsellerMap.values()]
    .map((entry) => ({ name: entry.name, quantity: entry.quantity, revenue: fromPaise(entry.revenuePaise) }))
    .sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue)
    .slice(0, 5);

  const dailySeries = summarize(orders, daily.buckets, daily.startKey, daily.endKey, timezone, daily.bucketOf).series;
  const weeklySeries = summarize(orders, weekly.buckets, weekly.startKey, weekly.endKey, timezone, weekly.bucketOf).series;
  const monthlySeries = summarize(orders, monthly.buckets, monthly.startKey, monthly.endKey, timezone, monthly.bucketOf).series;

  return {
    summary: {
      todayRevenue: fromPaise(revenueToday),
      todayOrders: confirmedToday.length,
      pendingOrders,
      completedToday: completedOrdersToday,
      averageOrderValue: paidTodayCount > 0 ? fromPaise(Math.round(revenueToday / paidTodayCount)) : 0,
      unpaidOrders,
      revenueChangePercent: percentChange(revenueToday, revenueYesterday),
      ordersChangePercent: percentChange(confirmedToday.length, yesterdayOrders.length),
    },
    bestsellers,
    charts: {
      dailyRevenue: dailySeries,
      orderTrends: dailySeries.map((entry) => ({ label: entry.label, orders: entry.orders, key: entry.key })),
      weeklySales: weeklySeries,
      monthlySales: monthlySeries,
      popularItems: bestsellers.map((item) => ({ name: item.name, quantity: item.quantity, revenue: item.revenue })),
    },
    recentOrders: recentOrders.map((order) => serializeOrder(order, 'admin')),
  };
}

export function toCsv(headers: string[], rows: (string | number | null | undefined)[][]): string {
  const escape = (value: string | number | null | undefined): string => {
    if (value === null || value === undefined) return '';
    const text = String(value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = [headers.map(escape).join(','), ...rows.map((row) => row.map(escape).join(','))];
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
