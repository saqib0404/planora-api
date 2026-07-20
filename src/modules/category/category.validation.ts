import {
    z,
} from 'zod';

export const categoryIdParamSchema =
    z.object({
        categoryId: z
            .string()
            .uuid(
                'The category ID must be a valid UUID',
            ),
    });

export const createCategorySchema =
    z.object({
        name: z
            .string()
            .trim()
            .min(
                2,
                'Category name must contain at least 2 characters',
            )
            .max(80),

        description: z
            .string()
            .trim()
            .min(10)
            .max(300)
            .nullable()
            .optional(),

        icon: z
            .string()
            .trim()
            .min(2)
            .max(80)
            .nullable()
            .optional(),
    });

export const updateCategorySchema =
    z
        .object({
            name: z
                .string()
                .trim()
                .min(2)
                .max(80)
                .optional(),

            description: z
                .string()
                .trim()
                .min(10)
                .max(300)
                .nullable()
                .optional(),

            icon: z
                .string()
                .trim()
                .min(2)
                .max(80)
                .nullable()
                .optional(),

            isActive:
                z.boolean().optional(),
        })
        .refine(
            (input) =>
                Object.keys(input).length >
                0,
            {
                message:
                    'Submit at least one category field',
            },
        );

export const adminCategoryQuerySchema =
    z.object({
        page: z.coerce
            .number()
            .int()
            .min(1)
            .default(1),

        limit: z.coerce
            .number()
            .int()
            .min(1)
            .max(100)
            .default(20),

        search: z
            .string()
            .trim()
            .max(100)
            .optional(),

        isActive: z
            .enum(['true', 'false'])
            .transform(
                (value) =>
                    value === 'true',
            )
            .optional(),
    });

export type CreateCategoryInput =
    z.infer<
        typeof createCategorySchema
    >;

export type UpdateCategoryInput =
    z.infer<
        typeof updateCategorySchema
    >;

export type AdminCategoryQuery =
    z.infer<
        typeof adminCategoryQuerySchema
    >;