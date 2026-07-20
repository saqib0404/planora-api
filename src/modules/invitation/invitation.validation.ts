import { z } from 'zod';

import { InvitationStatus } from '../../generated/prisma/client.js';

const invitationTokenSchema = z
  .string()
  .trim()
  .min(40, 'A valid invitation token is required')
  .max(500);

export const invitationEventParamSchema = z.object({
  eventId: z.string().uuid('The event ID must be a valid UUID'),
});

export const invitationItemParamSchema = z.object({
  eventId: z.string().uuid(),

  invitationId: z.string().uuid('The invitation ID must be a valid UUID'),
});

export const createInvitationSchema = z.object({
  email: z
    .string()
    .trim()
    .email('Enter a valid email address')
    .max(320)
    .transform((email) => email.toLowerCase()),
});

export const inspectInvitationSchema = z.object({
  token: invitationTokenSchema,
});

export const acceptInvitationSchema = z.object({
  token: invitationTokenSchema,
});

export const declineInvitationSchema = z.object({
  token: invitationTokenSchema,
});

export const revokeInvitationSchema = z.object({
  reason: z.string().trim().min(5).max(500),
});

export const eventInvitationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),

  limit: z.coerce.number().int().min(1).max(100).default(20),

  q: z.string().trim().max(100).optional(),

  status: z.nativeEnum(InvitationStatus).optional(),

  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const myInvitationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),

  limit: z.coerce.number().int().min(1).max(100).default(20),

  status: z.nativeEnum(InvitationStatus).optional(),

  upcoming: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
});

export type EventInvitationQuery = z.infer<typeof eventInvitationQuerySchema>;

export type MyInvitationQuery = z.infer<typeof myInvitationQuerySchema>;
