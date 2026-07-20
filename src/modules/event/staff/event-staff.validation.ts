import { z } from 'zod';

import { StaffRole } from '../../../generated/prisma/client.js';

export const eventStaffEventParamSchema = z.object({
  eventId: z.string().uuid(),
});

export const eventStaffItemParamSchema = z.object({
  eventId: z.string().uuid(),

  staffId: z.string().uuid(),
});

export const addEventStaffSchema = z.object({
  email: z
    .string()
    .trim()
    .email()
    .max(320)
    .transform((value) => value.toLowerCase()),

  role: z.nativeEnum(StaffRole),
});

export const updateEventStaffSchema = z.object({
  role: z.nativeEnum(StaffRole),
});

export type AddEventStaffInput = z.infer<typeof addEventStaffSchema>;
