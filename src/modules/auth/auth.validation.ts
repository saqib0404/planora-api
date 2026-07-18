import { z } from 'zod';

export const sessionIdParamSchema =
    z.object({
        sessionId: z
            .string()
            .uuid(
                'The session ID must be a valid UUID',
            ),
    });

const emailSchema = z
    .string()
    .trim()
    .email('Enter a valid email address')
    .max(320)
    .transform((email) => email.toLowerCase());

const usernameSchema = z
    .string()
    .trim()
    .min(3, 'Username must contain at least 3 characters')
    .max(30, 'Username cannot exceed 30 characters')
    .transform((username) => username.toLowerCase())
    .refine(
        (username) =>
            /^[a-z0-9](?:[a-z0-9_-]*[a-z0-9])?$/.test(
                username,
            ),
        {
            message:
                'Username may contain lowercase letters, numbers, underscores, and hyphens',
        },
    );

const passwordSchema = z
    .string()
    .min(12, 'Password must contain at least 12 characters')
    .max(128, 'Password cannot exceed 128 characters')
    .refine((password) => !/\s/.test(password), {
        message: 'Password cannot contain whitespace',
    });

export const registerSchema = z
    .object({
        email: emailSchema,

        username: usernameSchema,

        displayName: z
            .string()
            .trim()
            .min(2, 'Display name must contain at least 2 characters')
            .max(100),

        password: passwordSchema,

        confirmPassword: z.string(),

        timezone: z
            .string()
            .trim()
            .min(1)
            .max(64)
            .default('Asia/Dhaka'),
    })
    .refine(
        (input) => input.password === input.confirmPassword,
        {
            path: ['confirmPassword'],
            message: 'Passwords do not match',
        },
    );

export const loginSchema = z.object({
    email: emailSchema,

    password: z
        .string()
        .min(1, 'Password is required')
        .max(128),
});

export const verifyEmailSchema = z.object({
    token: z
        .string()
        .trim()
        .min(40, 'Verification token is required')
        .max(500),
});

export const resendVerificationSchema =
    z.object({
        email: emailSchema,
    });

export const forgotPasswordSchema =
    z.object({
        email: emailSchema,
    });

export const resetPasswordSchema = z
    .object({
        token: z
            .string()
            .trim()
            .min(40, 'Reset token is required')
            .max(500),

        password: passwordSchema,

        confirmPassword: z.string(),
    })
    .refine(
        (input) =>
            input.password ===
            input.confirmPassword,
        {
            path: ['confirmPassword'],
            message: 'Passwords do not match',
        },
    );

export const changePasswordSchema = z
    .object({
        currentPassword: z
            .string()
            .min(1, 'Current password is required')
            .max(128),

        newPassword: passwordSchema,

        confirmPassword: z.string(),
    })
    .refine(
        (input) =>
            input.newPassword ===
            input.confirmPassword,
        {
            path: ['confirmPassword'],
            message: 'Passwords do not match',
        },
    )
    .refine(
        (input) =>
            input.currentPassword !==
            input.newPassword,
        {
            path: ['newPassword'],
            message:
                'The new password must be different from the current password',
        },
    );

export type VerifyEmailInput =
    z.infer<typeof verifyEmailSchema>;

export const googleCredentialSchema =
    z.object({
        idToken: z
            .string()
            .trim()
            .min(
                100,
                'A valid Google ID token is required',
            )
            .max(
                5000,
                'The Google ID token is too large',
            ),
    });

export type GoogleCredentialInput =
    z.infer<
        typeof googleCredentialSchema
    >;

export type ResendVerificationInput =
    z.infer<
        typeof resendVerificationSchema
    >;

export type ForgotPasswordInput =
    z.infer<typeof forgotPasswordSchema>;

export type ResetPasswordInput =
    z.infer<typeof resetPasswordSchema>;

export type ChangePasswordInput =
    z.infer<typeof changePasswordSchema>;

export type RegisterInput = z.infer<
    typeof registerSchema
>;

export type LoginInput = z.infer<typeof loginSchema>;