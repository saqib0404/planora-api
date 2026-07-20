import type { Prisma } from '../../generated/prisma/client.js';

const REDACTED_KEYS = new Set([
  'store_passwd',
  'verify_sign',
  'verify_key',
  'card_no',
  'account_details',
]);

export function sanitizeProviderPayload(payload: Record<string, unknown>): Prisma.InputJsonObject {
  const sanitized: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(payload)) {
    sanitized[key] = REDACTED_KEYS.has(key) ? '[REDACTED]' : value;
  }

  return JSON.parse(JSON.stringify(sanitized)) as Prisma.InputJsonObject;
}
