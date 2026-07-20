import { randomBytes } from 'node:crypto';

export function generateRegistrationCode(): string {
  return `PLN-${randomBytes(6).toString('hex').toUpperCase()}`;
}
