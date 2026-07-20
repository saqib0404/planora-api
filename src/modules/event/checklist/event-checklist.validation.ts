import { z } from 'zod';

export const checklistEventParamSchema = z.object({
  eventId: z.string().uuid(),
});

export const checklistItemParamSchema = z.object({
  eventId: z.string().uuid(),

  itemId: z.string().uuid(),
});

export const createChecklistItemSchema = z.object({
  title: z.string().trim().min(3).max(160),

  description: z.string().trim().max(3000).nullable().default(null),

  dueAt: z.coerce.date().nullable().default(null),

  assignedToId: z.string().uuid().nullable().default(null),
});

export const updateChecklistItemSchema = z
  .object({
    title: z.string().trim().min(3).max(160).optional(),

    description: z.string().trim().max(3000).nullable().optional(),

    dueAt: z.coerce.date().nullable().optional(),

    assignedToId: z.string().uuid().nullable().optional(),

    completed: z.boolean().optional(),
  })
  .refine((input) => Object.keys(input).length > 0, {
    message: 'Submit at least one checklist field',
  });

const checklistOrderItemSchema = z.object({
  itemId: z.string().uuid(),

  sortOrder: z.number().int().min(0),
});

export const reorderChecklistSchema = z
  .object({
    items: z.array(checklistOrderItemSchema).min(1).max(100),
  })
  .superRefine((input, context) => {
    const ids = input.items.map((item) => item.itemId);

    if (new Set(ids).size !== ids.length) {
      context.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['items'],

        message: 'Each checklist item may appear only once',
      });
    }

    const positions = input.items
      .map((item) => item.sortOrder)
      .sort((first, second) => first - second);

    if (!positions.every((position, index) => position === index)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['items'],

        message: 'Checklist positions must start at zero and remain contiguous',
      });
    }
  });

export type CreateChecklistItemInput = z.infer<typeof createChecklistItemSchema>;

export type UpdateChecklistItemInput = z.infer<typeof updateChecklistItemSchema>;

export type ReorderChecklistInput = z.infer<typeof reorderChecklistSchema>;
