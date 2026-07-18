import { Resend } from 'resend';

import { env } from '../../config/env.js';
import { logger } from '../../lib/logger.js';
import type {
    EmailDeliveryResult,
    TransactionalEmail,
} from './email.types.js';

function createResendClient(): Resend | null {
    if (env.EMAIL_PROVIDER !== 'resend') {
        return null;
    }

    if (!env.RESEND_API_KEY) {
        throw new Error(
            'RESEND_API_KEY is required for Resend delivery',
        );
    }

    return new Resend(env.RESEND_API_KEY);
}

const resendClient = createResendClient();

export async function sendTransactionalEmail(
    message: TransactionalEmail,
): Promise<EmailDeliveryResult> {
    if (env.EMAIL_PROVIDER === 'console') {
        logger.info(
            {
                emailProvider: 'console',
                recipient: message.to,
                subject: message.subject,
                preview: message.text,
            },
            'Development email generated',
        );

        return {
            provider: 'console',
            messageId: null,
        };
    }

    if (!resendClient) {
        throw new Error(
            'The Resend email client is unavailable',
        );
    }

    const {
        data,
        error,
    } = await resendClient.emails.send({
        from: env.EMAIL_FROM,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
    });

    if (error) {
        throw new Error(
            `Email delivery failed: ${error.message}`,
        );
    }

    if (!data) {
        throw new Error(
            'Email delivery returned no result',
        );
    }

    return {
        provider: 'resend',
        messageId: data.id,
    };
}