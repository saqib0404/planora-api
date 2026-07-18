export interface TransactionalEmail {
    to: string;
    subject: string;
    text: string;
    html: string;
}

export interface EmailDeliveryResult {
    provider: 'console' | 'resend';
    messageId: string | null;
}