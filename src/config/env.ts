import 'dotenv/config';
import { z } from 'zod';

const optionalNonEmptyString = z.preprocess((value) => {
  if (typeof value !== 'string') {
    return value;
  }

  const normalizedValue = value.trim();

  return normalizedValue.length === 0 ? undefined : normalizedValue;
}, z.string().min(1).optional());

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),

    PORT: z.coerce.number().int().min(1).max(65535).default(5000),

    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),

    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

    CLIENT_ORIGINS: z
      .string()
      .default('http://localhost:3000')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean),
      )
      .refine((origins) => origins.length > 0, {
        message: 'At least one client origin is required',
      }),

    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must contain at least 32 characters'),

    JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),

    JWT_ISSUER: z.string().min(1).default('planora-api'),

    JWT_AUDIENCE: z.string().min(1).default('planora-web'),

    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),

    REFRESH_COOKIE_NAME: z.string().min(1).default('planora_refresh'),

    CSRF_COOKIE_NAME: z.string().min(1).default('planora_csrf'),

    COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),

    COOKIE_DOMAIN: optionalNonEmptyString,

    CLIENT_APP_URL: z.string().url().default('http://localhost:3000'),

    EMAIL_PROVIDER: z.enum(['console', 'resend']).default('console'),

    EMAIL_FROM: z.string().min(3).default('Planora <no-reply@planora.local>'),

    RESEND_API_KEY: optionalNonEmptyString,

    EMAIL_VERIFICATION_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(24),

    PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().min(10).max(60).default(30),
    GOOGLE_CLIENT_ID: z
      .string()
      .trim()
      .min(1, 'GOOGLE_CLIENT_ID is required')
      .refine((value) => value.endsWith('.apps.googleusercontent.com'), {
        message: 'GOOGLE_CLIENT_ID must be a valid Google OAuth client ID',
      }),
    AUTH_SESSION_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(30),

    AUTH_TOKEN_RETENTION_DAYS: z.coerce.number().int().min(1).max(90).default(7),

    CLOUDINARY_CLOUD_NAME: z.string().trim().min(1, 'CLOUDINARY_CLOUD_NAME is required'),

    CLOUDINARY_API_KEY: z.string().trim().min(1, 'CLOUDINARY_API_KEY is required'),

    CLOUDINARY_API_SECRET: z.string().trim().min(1, 'CLOUDINARY_API_SECRET is required'),

    CLOUDINARY_AVATAR_FOLDER: z.string().trim().min(1).max(150).default('planora/avatars'),

    AVATAR_MAX_BYTES: z.coerce.number().int().min(100_000).max(5_000_000).default(3_145_728),

    CLOUDINARY_EVENT_FOLDER: z.string().trim().min(1).max(150).default('planora/events'),

    EVENT_MEDIA_MAX_BYTES: z.coerce.number().int().min(100_000).max(15_000_000).default(8_388_608),

    EVENT_MEDIA_MAX_FILES: z.coerce.number().int().min(1).max(10).default(6),

    EVENT_MEDIA_MAX_ITEMS: z.coerce.number().int().min(1).max(30).default(12),

    REGISTRATION_PAYMENT_HOLD_MINUTES: z.coerce.number().int().min(5).max(120).default(20),

    REGISTRATION_CLEANUP_BATCH_SIZE: z.coerce.number().int().min(10).max(1000).default(100),

    EVENT_INVITATION_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),

    INVITATION_CLEANUP_BATCH_SIZE: z.coerce.number().int().min(10).max(1000).default(200),

    SSLCOMMERZ_BASE_URL: z
      .string()
      .url()
      .refine((value) => value.startsWith('https://'), {
        message: 'SSLCOMMERZ_BASE_URL must use HTTPS',
      })
      .default('https://sandbox.sslcommerz.com'),

    SSLCOMMERZ_STORE_ID: z.string().trim().min(1).max(100),

    SSLCOMMERZ_STORE_PASSWORD: z.string().trim().min(1).max(200),

    SSLCOMMERZ_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(3000).max(60000).default(15000),

    API_PUBLIC_URL: z.string().url(),

    PAYMENT_RISK_HOLD_HOURS: z.coerce.number().int().min(1).max(168).default(24),

    REFUND_PROCESS_BATCH_SIZE: z.coerce.number().int().min(1).max(500).default(50),

    REFUND_RECONCILIATION_BATCH_SIZE: z.coerce.number().int().min(1).max(500).default(100),

    REFUND_INITIATION_STALE_MINUTES: z.coerce.number().int().min(5).max(120).default(10),
    TICKET_SIGNING_SECRET: z
      .string()
      .trim()
      .min(43, 'TICKET_SIGNING_SECRET must contain at least 256 bits of entropy'),

    CHECK_IN_OPENS_MINUTES_BEFORE: z.coerce.number().int().min(0).max(1440).default(120),

    CHECK_IN_CLOSES_MINUTES_AFTER: z.coerce.number().int().min(0).max(1440).default(240),

    TICKET_QR_WIDTH: z.coerce.number().int().min(256).max(1024).default(512),

    TICKET_CLEANUP_BATCH_SIZE: z.coerce.number().int().min(10).max(5000).default(500),

    REVIEW_WINDOW_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  })
  .superRefine((value, context) => {
    if (value.EMAIL_PROVIDER === 'resend' && !value.RESEND_API_KEY) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['RESEND_API_KEY'],
        message: 'RESEND_API_KEY is required when EMAIL_PROVIDER is resend',
      });
    }
  });

const result = envSchema.safeParse(process.env);

if (!result.success) {
  const details = result.error.issues
    .map((issue) => `${issue.path.join('.') || 'environment'}: ${issue.message}`)
    .join('; ');

  throw new Error(`Invalid environment configuration: ${details}`);
}

export const env = result.data;
