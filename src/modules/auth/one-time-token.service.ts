import { randomUUID } from 'node:crypto';

import { ONE_TIME_TOKEN_BYTES } from './auth.constants.js';
import {
  createCompositeTokenValue,
  generateOpaqueToken,
  hashOpaqueToken,
  parseCompositeTokenValue,
  verifyOpaqueToken,
} from './token.service.js';

export interface OneTimeTokenMaterial {
  id: string;
  token: string;
  tokenHash: string;
  expiresAt: Date;
}

export interface ParsedOneTimeToken {
  id: string;
  secret: string;
}

export function createOneTimeToken(ttlMilliseconds: number): OneTimeTokenMaterial {
  const id = randomUUID();

  const secret = generateOpaqueToken(ONE_TIME_TOKEN_BYTES);

  return {
    id,

    token: createCompositeTokenValue(id, secret),

    tokenHash: hashOpaqueToken(secret),

    expiresAt: new Date(Date.now() + ttlMilliseconds),
  };
}

export function parseOneTimeToken(token: string): ParsedOneTimeToken | null {
  return parseCompositeTokenValue(token);
}

export function verifyOneTimeTokenSecret(secret: string, storedHash: string): boolean {
  return verifyOpaqueToken(secret, storedHash);
}

export function createOneTimeTokenForId(id: string, ttlMilliseconds: number): OneTimeTokenMaterial {
  const secret = generateOpaqueToken(ONE_TIME_TOKEN_BYTES);

  return {
    id,

    token: createCompositeTokenValue(id, secret),

    tokenHash: hashOpaqueToken(secret),

    expiresAt: new Date(Date.now() + ttlMilliseconds),
  };
}
