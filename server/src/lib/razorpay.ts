import crypto from 'node:crypto';
import type { CafeSettings, PaymentMethod } from '@prisma/client';
import { env } from '../env.js';
import { AppError } from './http.js';

const RAZORPAY_API = 'https://api.razorpay.com/v1';

export type GatewayState =
  | { mode: 'razorpay'; keyId: string; keySecret: string }
  | { mode: 'demo' }
  | { mode: 'unavailable' };

export function getGateway(settings: CafeSettings): GatewayState {
  const keyId = (settings.razorpayKeyId || env.razorpayKeyId || '').trim();
  const keySecret = env.razorpayKeySecret;
  if (keyId && keySecret) return { mode: 'razorpay', keyId, keySecret };
  if (!env.isProd && env.paymentDemoFlag) return { mode: 'demo' };
  return { mode: 'unavailable' };
}

function authHeader(keyId: string, keySecret: string): string {
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
}

async function razorpayRequest<T>(
  path: string,
  keyId: string,
  keySecret: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${RAZORPAY_API}${path}`, {
      method: init.method ?? 'GET',
      headers: {
        Authorization: authHeader(keyId, keySecret),
        'Content-Type': 'application/json',
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new AppError(502, 'PAYMENT_GATEWAY_ERROR', 'Could not reach the payment gateway. Please try again.');
  }
  const data = (await response.json().catch(() => ({}))) as T & { error?: { description?: string } };
  if (!response.ok) {
    const message = data.error?.description || 'Payment gateway request failed.';
    throw new AppError(502, 'PAYMENT_GATEWAY_ERROR', message);
  }
  return data;
}

export interface RazorpayOrder {
  id: string;
  amount: number;
  currency: string;
  receipt?: string;
  status?: string;
}

export function createRazorpayOrder(
  params: { amountPaise: number; receipt: string; notes?: Record<string, string> },
  keyId: string,
  keySecret: string,
): Promise<RazorpayOrder> {
  return razorpayRequest<RazorpayOrder>('/orders', keyId, keySecret, {
    method: 'POST',
    body: {
      amount: params.amountPaise,
      currency: 'INR',
      receipt: params.receipt,
      notes: params.notes ?? {},
      payment_capture: 1,
    },
  });
}

export interface RazorpayPayment {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
  method?: string;
  captured?: boolean;
  error_description?: string;
  error_reason?: string;
}

export function fetchRazorpayPayment(paymentId: string, keyId: string, keySecret: string): Promise<RazorpayPayment> {
  return razorpayRequest<RazorpayPayment>(`/payments/${encodeURIComponent(paymentId)}`, keyId, keySecret);
}

export function refundRazorpayPayment(
  paymentId: string,
  amountPaise: number,
  keyId: string,
  keySecret: string,
): Promise<{ id: string; status: string }> {
  return razorpayRequest<{ id: string; status: string }>(
    `/payments/${encodeURIComponent(paymentId)}/refund`,
    keyId,
    keySecret,
    { method: 'POST', body: { amount: amountPaise, speed: 'normal' } },
  );
}

function safeEqualHex(expectedHex: string, providedHex: string): boolean {
  if (!/^[a-f0-9]+$/i.test(providedHex)) return false;
  const expected = Buffer.from(expectedHex, 'hex');
  const provided = Buffer.from(providedHex, 'hex');
  if (expected.length !== provided.length) return false;
  return crypto.timingSafeEqual(expected, provided);
}

/** Razorpay Checkout handshake: HMAC_SHA256(order_id + "|" + payment_id, key_secret). */
export function verifyCheckoutSignature(params: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  signature: string;
  keySecret: string;
}): boolean {
  const expected = crypto
    .createHmac('sha256', params.keySecret)
    .update(`${params.razorpayOrderId}|${params.razorpayPaymentId}`)
    .digest('hex');
  return safeEqualHex(expected, params.signature);
}

/** Razorpay webhook: HMAC_SHA256(raw_request_body, webhook_secret). */
export function verifyWebhookSignature(rawBody: Buffer | string, signature: string, webhookSecret: string): boolean {
  const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  return safeEqualHex(expected, signature);
}

export function mapRazorpayMethod(method: string | undefined): PaymentMethod | null {
  switch ((method || '').toLowerCase()) {
    case 'upi':
      return 'UPI';
    case 'card':
      return 'CARD';
    case 'netbanking':
      return 'NETBANKING';
    default:
      return null;
  }
}

export function makeCounterTransactionId(): string {
  const stamp = Date.now().toString(36).toUpperCase();
  const random = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `COUNTER-${stamp}-${random}`;
}
