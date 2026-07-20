import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

import { env } from '../../config/env.js';

const TICKET_PAYLOAD_PREFIX = 'planora-ticket:';

export interface ParsedTicketPayload {
  ticketId: string;
  secret: string;
}

export function deriveTicketSecret(ticketId: string, qrNonce: string): string {
  return createHmac('sha256', env.TICKET_SIGNING_SECRET)
    .update(`${ticketId}.${qrNonce}`, 'utf8')
    .digest('base64url');
}

export function hashTicketSecret(secret: string): string {
  return createHash('sha256').update(secret, 'utf8').digest('hex');
}

export function verifyTicketSecret(suppliedSecret: string, expectedHash: string): boolean {
  const suppliedHash = hashTicketSecret(suppliedSecret);

  const suppliedBuffer = Buffer.from(suppliedHash, 'hex');

  const expectedBuffer = Buffer.from(expectedHash, 'hex');

  if (suppliedBuffer.length !== expectedBuffer.length) {
    return false;
  }

  return timingSafeEqual(suppliedBuffer, expectedBuffer);
}

export function createTicketPayload(ticketId: string, secret: string): string {
  return `${TICKET_PAYLOAD_PREFIX}` + `${ticketId}.${secret}`;
}

export function parseTicketPayload(payload: string): ParsedTicketPayload | null {
  const trimmed = payload.trim();

  if (!trimmed.startsWith(TICKET_PAYLOAD_PREFIX)) {
    return null;
  }

  const value = trimmed.slice(TICKET_PAYLOAD_PREFIX.length);

  const separatorIndex = value.indexOf('.');

  if (separatorIndex <= 0 || separatorIndex === value.length - 1) {
    return null;
  }

  const ticketId = value.slice(0, separatorIndex);

  const secret = value.slice(separatorIndex + 1);

  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  const secretPattern = /^[A-Za-z0-9_-]{40,100}$/;

  if (!uuidPattern.test(ticketId) || !secretPattern.test(secret)) {
    return null;
  }

  return {
    ticketId,
    secret,
  };
}

export function fingerprintTicketPayload(payload: string): string {
  return createHash('sha256').update(payload, 'utf8').digest('hex');
}
