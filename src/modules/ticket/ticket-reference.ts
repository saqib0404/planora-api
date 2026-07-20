import { randomBytes } from 'node:crypto';

export function generateTicketNumber(): string {
  const timestamp = Date.now().toString(36);

  const randomPart = randomBytes(6).toString('hex').toUpperCase();

  return `PLT-${timestamp}-${randomPart}`.slice(0, 30);
}
