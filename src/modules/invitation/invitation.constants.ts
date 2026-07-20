import { env } from '../../config/env.js';

export const EVENT_INVITATION_TTL_MS = env.EVENT_INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000;
