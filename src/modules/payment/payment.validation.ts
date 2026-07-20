import { z } from 'zod';

export const paymentRegistrationParamSchema = z.object({
  registrationId: z.string().uuid('The registration ID must be a valid UUID'),
});

export const paymentIdParamSchema = z.object({
  paymentId: z.string().uuid('The payment ID must be a valid UUID'),
});

export const idempotencyKeySchema = z
  .string({
    message: 'Idempotency-Key header is required',
  })
  .trim()
  .min(16)
  .max(100)
  .regex(/^[A-Za-z0-9._:-]+$/, 'Idempotency-Key contains invalid characters');

export const sslCommerzCallbackSchema = z
  .object({
    tran_id: z.string().trim().min(1).max(100),

    val_id: z.string().trim().max(150).optional(),

    status: z.string().trim().max(50).optional(),
  })
  .passthrough();

export type SslCommerzCallbackInput = z.infer<typeof sslCommerzCallbackSchema>;
