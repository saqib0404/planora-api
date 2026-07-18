import { env } from '../../config/env.js';
import {
    sendTransactionalEmail,
} from '../email/email.service.js';

function escapeHtml(value: string): string {
    return value
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
}

function createActionUrl(
    pathname: string,
    token: string,
): string {
    const url = new URL(
        pathname,
        env.CLIENT_APP_URL,
    );

    url.searchParams.set('token', token);

    return url.toString();
}

function createActionEmailHtml(input: {
    preview: string;
    greeting: string;
    message: string;
    actionLabel: string;
    actionUrl: string;
    expirationMessage: string;
}): string {
    return `
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width">
    <title>${escapeHtml(input.preview)}</title>
  </head>

  <body style="margin:0;background:#f4f5f7;font-family:Arial,sans-serif;color:#171717;">
    <div style="max-width:600px;margin:0 auto;padding:40px 20px;">
      <div style="background:#ffffff;border-radius:16px;padding:32px;border:1px solid #e7e7e7;">
        <h1 style="margin:0 0 20px;font-size:28px;">
          Planora
        </h1>

        <p style="font-size:16px;line-height:1.6;">
          ${escapeHtml(input.greeting)}
        </p>

        <p style="font-size:16px;line-height:1.6;">
          ${escapeHtml(input.message)}
        </p>

        <p style="margin:28px 0;">
          <a
            href="${escapeHtml(input.actionUrl)}"
            style="display:inline-block;background:#171717;color:#ffffff;text-decoration:none;padding:14px 22px;border-radius:10px;font-weight:700;"
          >
            ${escapeHtml(input.actionLabel)}
          </a>
        </p>

        <p style="font-size:14px;line-height:1.6;color:#555555;">
          ${escapeHtml(input.expirationMessage)}
        </p>

        <p style="font-size:13px;line-height:1.6;color:#777777;word-break:break-all;">
          If the button does not work, copy this address into your browser:
          <br>
          ${escapeHtml(input.actionUrl)}
        </p>
      </div>
    </div>
  </body>
</html>
`.trim();
}

export async function sendEmailVerificationMessage(
    input: {
        email: string;
        displayName: string;
        token: string;
    },
): Promise<void> {
    const actionUrl = createActionUrl(
        '/verify-email',
        input.token,
    );

    const expirationMessage =
        `This verification link expires in ` +
        `${env.EMAIL_VERIFICATION_TTL_HOURS} hours.`;

    await sendTransactionalEmail({
        to: input.email,

        subject:
            'Verify your Planora email address',

        text: [
            `Hello ${input.displayName},`,
            '',
            'Verify your email address to complete your Planora account setup.',
            '',
            actionUrl,
            '',
            expirationMessage,
            '',
            'If you did not create this account, you can ignore this email.',
        ].join('\n'),

        html: createActionEmailHtml({
            preview:
                'Verify your Planora email address',

            greeting:
                `Hello ${input.displayName},`,

            message:
                'Verify your email address to complete your Planora account setup.',

            actionLabel: 'Verify email address',

            actionUrl,

            expirationMessage,
        }),
    });
}

export async function sendPasswordResetMessage(
    input: {
        email: string;
        displayName: string;
        token: string;
    },
): Promise<void> {
    const actionUrl = createActionUrl(
        '/reset-password',
        input.token,
    );

    const expirationMessage =
        `This password-reset link expires in ` +
        `${env.PASSWORD_RESET_TTL_MINUTES} minutes.`;

    await sendTransactionalEmail({
        to: input.email,

        subject:
            'Reset your Planora password',

        text: [
            `Hello ${input.displayName},`,
            '',
            'A password reset was requested for your Planora account.',
            '',
            actionUrl,
            '',
            expirationMessage,
            '',
            'If you did not request this reset, you can ignore this email.',
        ].join('\n'),

        html: createActionEmailHtml({
            preview:
                'Reset your Planora password',

            greeting:
                `Hello ${input.displayName},`,

            message:
                'A password reset was requested for your Planora account.',

            actionLabel: 'Reset password',

            actionUrl,

            expirationMessage,
        }),
    });
}

export async function sendPasswordChangedMessage(
    input: {
        email: string;
        displayName: string;
    },
): Promise<void> {
    await sendTransactionalEmail({
        to: input.email,

        subject:
            'Your Planora password was changed',

        text: [
            `Hello ${input.displayName},`,
            '',
            'The password for your Planora account was changed.',
            '',
            'All existing Planora sessions have been signed out.',
            '',
            'If you did not perform this action, contact Planora support immediately.',
        ].join('\n'),

        html: `
<!doctype html>
<html lang="en">
  <body style="margin:0;background:#f4f5f7;font-family:Arial,sans-serif;color:#171717;">
    <div style="max-width:600px;margin:0 auto;padding:40px 20px;">
      <div style="background:#ffffff;border-radius:16px;padding:32px;border:1px solid #e7e7e7;">
        <h1 style="margin:0 0 20px;font-size:28px;">
          Planora
        </h1>

        <p style="font-size:16px;line-height:1.6;">
          Hello ${escapeHtml(input.displayName)},
        </p>

        <p style="font-size:16px;line-height:1.6;">
          The password for your Planora account was changed.
        </p>

        <p style="font-size:16px;line-height:1.6;">
          All existing Planora sessions have been signed out.
        </p>

        <p style="font-size:14px;line-height:1.6;color:#555555;">
          If you did not perform this action, contact Planora support immediately.
        </p>
      </div>
    </div>
  </body>
</html>
`.trim(),
    });
}