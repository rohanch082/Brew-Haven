export type Role = 'ADMIN' | 'STAFF';

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: Role;
}

export type OrderType = 'DINE_IN' | 'PARCEL';
export type OrderStatus = 'PENDING_PAYMENT' | 'NEW' | 'PREPARING' | 'READY' | 'SERVED' | 'COLLECTED' | 'CANCELLED';
export type OrderPaymentStatus = 'UNPAID' | 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED';
export type PaymentMethod = 'UPI' | 'CARD' | 'NETBANKING' | 'COUNTER' | 'CASH';
export type PaymentStatus = 'CREATED' | 'PAID' | 'FAILED' | 'REFUNDED';
export type PaymentMode = 'razorpay' | 'demo' | 'unavailable';

export interface PublicSettings {
  cafeName: string;
  tagline: string | null;
  logoUrl: string | null;
  address: string;
  phone: string;
  email: string | null;
  openingTime: string;
  closingTime: string;
  timezone: string;
  prepTimeMinutes: number;
  gstPercent: number;
  packagingCharge: number;
  packagingEnabled: boolean;
  dineInEnabled: boolean;
  parcelEnabled: boolean;
  payAtCounterEnabled: boolean;
  onlinePaymentEnabled: boolean;
  acceptOrders: boolean;
  couponsEnabled: boolean;
  currency: string;
  isOpenNow: boolean;
}

export interface SettingsResponse {
  settings: PublicSettings;
  paymentMode: PaymentMode;
}

export interface Category {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  sortOrder: number;
}

export interface MenuSize {
  id: number;
  name: string;
  price: number;
  isDefault: boolean;
  sortOrder: number;
}

export interface AddOn {
  id: number;
  name: string;
  price: number;
  isActive: boolean;
  sortOrder: number;
}

export interface MenuItem {
  id: number;
  categoryId: number;
  categoryName: string;
  name: string;
  description: string;
  imageUrl: string;
  basePrice: number;
  isVeg: boolean;
  isBestseller: boolean;
  isRecommended: boolean;
  isAvailable: boolean;
  isIced: boolean;
  prepTimeMinutes: number;
  sortOrder: number;
  sizes: MenuSize[];
  addOns: AddOn[];
  createdAt?: string;
  updatedAt?: string;
}

export interface MenuResponse {
  categories: Category[];
  items: MenuItem[];
}

export interface QuoteItemInput {
  lineId?: string;
  menuItemId: number;
  sizeId?: number | null;
  addOnIds?: number[];
  quantity: number;
}

export interface QuoteLine {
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
  addOns: { id: number; name: string; price: number }[];
}

export interface QuoteResponse {
  lines: QuoteLine[];
  subtotal: number;
  discount: number;
  gstPercent: number;
  gstAmount: number;
  packagingCharge: number;
  total: number;
  coupon: {
    id: number | null;
    code: string | null;
    valid: boolean;
    message: string | null;
    discount: number;
  };
}

export interface CartLine {
  lineId: string;
  menuItemId: number;
  name: string;
  imageUrl: string;
  categoryName: string;
  isVeg: boolean;
  isIced: boolean;
  sizeId: number;
  sizeName: string;
  basePrice: number;
  sizePrice: number;
  addOns: { id: number; name: string; price: number }[];
  sugarPreference: string | null;
  icePreference: string | null;
  specialInstructions: string;
  quantity: number;
  unitPrice: number;
}

export interface CustomizedItem {
  menuItemId: number;
  name: string;
  imageUrl: string;
  categoryName: string;
  isVeg: boolean;
  isIced: boolean;
  sizeId: number;
  sizeName: string;
  basePrice: number;
  sizePrice: number;
  addOns: { id: number; name: string; price: number }[];
  sugarPreference: string | null;
  icePreference: string | null;
  specialInstructions: string;
  quantity: number;
  unitPrice: number;
}

export interface OrderContext {
  orderType: OrderType;
  tableId: number | null;
  tableNumber: number | null;
}

export interface TableOption {
  id: number;
  number: number;
  label: string | null;
}

export interface OrderItem {
  id: number;
  menuItemId: number | null;
  itemName: string;
  imageUrl: string;
  sizeName: string;
  basePrice: number;
  sizePrice: number;
  addOnsPrice: number;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  sugarPreference: string | null;
  icePreference: string | null;
  specialInstructions: string | null;
  addOns: { id: number; addOnId: number | null; name: string; price: number }[];
}

export interface OrderPayment {
  id: number;
  orderId: number;
  provider: string;
  providerOrderId: string | null;
  providerPaymentId: string | null;
  transactionId: string | null;
  method: PaymentMethod | null;
  amount: number;
  currency: string;
  status: PaymentStatus;
  signatureVerified: boolean;
  failureReason: string | null;
  verifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Order {
  id: number;
  orderNumber: string;
  orderType: OrderType;
  status: OrderStatus;
  paymentStatus: OrderPaymentStatus;
  paymentMethod: PaymentMethod | null;
  tableNumber: number | null;
  tableLabel: string | null;
  customerName: string | null;
  pickupInstructions: string | null;
  notes: string | null;
  items: OrderItem[];
  subtotal: number;
  discount: number;
  couponCode: string | null;
  gstPercent: number;
  gstAmount: number;
  packagingCharge: number;
  totalAmount: number;
  currency: string;
  estimatedPrepMinutes: number;
  cancelReason: string | null;
  confirmedAt: string | null;
  cancelledAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  // Staff/admin payload fields
  source?: 'QR' | 'POS';
  tableId?: number | null;
  customerPhone?: string | null;
  couponId?: number | null;
  placedById?: number | null;
  placedByName?: string | null;
  itemCount?: number;
  payments?: OrderPayment[];
  // Present only in the create-order response
  trackingToken?: string;
}

export interface CreatedOrderResponse {
  order: Order & { trackingToken: string };
  paymentRequired: boolean;
}

export interface PaymentAttemptResponse {
  alreadyPaid?: boolean;
  order?: Order;
  mode?: 'razorpay' | 'demo';
  keyId?: string;
  razorpayOrderId?: string;
  paymentRef?: string;
  amount?: number;
  total?: number;
  currency?: string;
  orderNumber?: string;
  customerName?: string;
  customerPhone?: string;
  cafeName?: string;
}

/* ───────────── Admin types ───────────── */

export interface AdminCategory extends Category {
  isActive: boolean;
  itemCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminTable {
  id: number;
  number: number;
  label: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminStaff {
  id: number;
  name: string;
  email: string;
  role: Role;
  roleId: number;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface Coupon {
  id: number;
  code: string;
  description: string | null;
  type: 'PERCENT' | 'FIXED';
  value: number;
  minOrderAmount: number;
  maxDiscount: number | null;
  isActive: boolean;
  startsAt: string | null;
  expiresAt: string | null;
  usageLimit: number | null;
  usedCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminPayment extends OrderPayment {
  orderNumber: string;
  orderType: OrderType;
  tableNumber: number | null;
  orderStatus: OrderStatus;
}

export interface SeriesPoint {
  key: string;
  label: string;
  revenue: number;
  orders: number;
  paidOrders: number;
}

export interface BestSeller {
  menuItemId?: number | null;
  name: string;
  quantity: number;
  revenue: number;
}

export interface DashboardData {
  summary: {
    todayRevenue: number;
    todayOrders: number;
    pendingOrders: number;
    completedToday: number;
    averageOrderValue: number;
    unpaidOrders: number;
    revenueChangePercent: number;
    ordersChangePercent: number;
  };
  bestsellers: BestSeller[];
  charts: {
    dailyRevenue: SeriesPoint[];
    orderTrends: { label: string; orders: number; key: string }[];
    weeklySales: SeriesPoint[];
    monthlySales: SeriesPoint[];
    popularItems: { name: string; quantity: number; revenue: number }[];
  };
  recentOrders: Order[];
}

export interface ReportOrderRow {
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
}

export interface ReportData {
  range: 'daily' | 'weekly' | 'monthly';
  rangeLabel: string;
  periodStart: string;
  periodEnd: string;
  summary: {
    totalRevenue: number;
    totalOrders: number;
    paidOrders: number;
    averageOrderValue: number;
    itemsSold: number;
    cancelledOrders: number;
  };
  series: SeriesPoint[];
  bestsellers: { menuItemId: number | null; name: string; quantity: number; revenue: number }[];
  categoryRevenue: { name: string; quantity: number; revenue: number }[];
  paymentBreakdown: { method: string; label: string; orders: number; revenue: number }[];
  orderTypeBreakdown: { type: string; label: string; orders: number; revenue: number }[];
  orders: ReportOrderRow[];
}

export interface AdminSettings {
  id: number;
  cafeName: string;
  tagline: string | null;
  logoUrl: string | null;
  address: string;
  phone: string;
  email: string | null;
  gstNumber: string | null;
  gstPercent: number;
  packagingCharge: number;
  packagingEnabled: boolean;
  openingTime: string;
  closingTime: string;
  timezone: string;
  prepTimeMinutes: number;
  dineInEnabled: boolean;
  parcelEnabled: boolean;
  payAtCounterEnabled: boolean;
  onlinePaymentEnabled: boolean;
  acceptOrders: boolean;
  couponsEnabled: boolean;
  razorpayKeyId: string | null;
  publicBaseUrl: string | null;
  currency: string;
  isOpenNow: boolean;
  updatedAt: string;
}

export interface IntegrationInfo {
  paymentMode: PaymentMode;
  razorpayKeyIdInUse: string | null;
  razorpaySecretConfigured: boolean;
  webhookConfigured: boolean;
  cloudinaryConfigured: boolean;
  demoPaymentsAvailable: boolean;
  publicAppUrl: string | null;
  qrBaseUrl: string;
}
