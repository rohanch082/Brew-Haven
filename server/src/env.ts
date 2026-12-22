import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const here = path.dirname(fileURLToPath(import.meta.url));
const candidates = [
  path.resolve(process.cwd(), '../.env'),
  path.resolve(process.cwd(), '.env'),
  path.resolve(here, '../../.env'),
  path.resolve(here, '../../../.env'),
];
for (const candidate of candidates) {
  if (fs.existsSync(candidate)) dotenv.config({ path: candidate });
}
// Some shells export empty or placeholder variables (for example PORT=0). Treat those
// as unset so the `.env` file or the schema defaults can fill them in.
for (const key of Object.keys(process.env)) {
  const value = process.env[key];
  if (value === '' || (key === 'PORT' && !(Number(value) > 0))) delete process.env[key];
}
for (const candidate of candidates) {
  if (fs.existsSync(candidate)) dotenv.config({ path: candidate, override: false });
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  HOST: z.string().optional().default(''),
  PUBLIC_APP_URL: z.string().optional().default(''),
  CLIENT_ORIGINS: z.string().optional().default(''),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  SESSION_COOKIE_NAME: z.string().default('brew_session'),
  SESSION_TTL_HOURS: z.coerce.number().positive().default(12),
  RAZORPAY_KEY_ID: z.string().optional().default(''),
  RAZORPAY_KEY_SECRET: z.string().optional().default(''),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional().default(''),
  CLOUDINARY_CLOUD_NAME: z.string().optional().default(''),
  CLOUDINARY_API_KEY: z.string().optional().default(''),
  CLOUDINARY_API_SECRET: z.string().optional().default(''),
  PAYMENT_DEMO_MODE: z.string().optional().default('false'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  const details = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
  throw new Error(`Invalid environment configuration: ${details}`);
}
const raw = parsed.data;

export const env = {
  nodeEnv: raw.NODE_ENV,
  isProd: raw.NODE_ENV === 'production',
  port: raw.PORT,
  publicAppUrl: raw.PUBLIC_APP_URL.replace(/\/+$/, ''),
  clientOrigins: raw.CLIENT_ORIGINS.split(',').map((value) => value.trim()).filter(Boolean),
  databaseUrl: raw.DATABASE_URL,
  jwtSecret: raw.JWT_SECRET,
  cookieName: raw.SESSION_COOKIE_NAME,
  sessionTtlHours: raw.SESSION_TTL_HOURS,
  razorpayKeyId: raw.RAZORPAY_KEY_ID.trim(),
  razorpayKeySecret: raw.RAZORPAY_KEY_SECRET.trim(),
  razorpayWebhookSecret: raw.RAZORPAY_WEBHOOK_SECRET.trim(),
  cloudinaryCloudName: raw.CLOUDINARY_CLOUD_NAME.trim(),
  cloudinaryApiKey: raw.CLOUDINARY_API_KEY.trim(),
  cloudinaryApiSecret: raw.CLOUDINARY_API_SECRET.trim(),
  paymentDemoFlag: raw.PAYMENT_DEMO_MODE !== 'false',
};

export const cloudinaryConfigured = Boolean(
  env.cloudinaryCloudName && env.cloudinaryApiKey && env.cloudinaryApiSecret,
);

export function allowedOrigins(): string[] {
  const set = new Set<string>();
  for (const origin of env.clientOrigins) set.add(origin);
  if (env.publicAppUrl) set.add(env.publicAppUrl);
  const renderExternalUrl = process.env.RENDER_EXTERNAL_URL?.replace(/\/+$/, '');
  if (renderExternalUrl) set.add(renderExternalUrl);
  if (!env.isProd) {
    set.add('http://localhost:5173');
    set.add('http://127.0.0.1:5173');
    set.add('http://localhost:4173');
    set.add('http://127.0.0.1:4173');
  }
  return [...set];
}
