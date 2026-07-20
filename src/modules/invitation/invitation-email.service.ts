import { env } from '../../config/env.js';
import { sendTransactionalEmail } from '../email/email.service.js';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function createInvitationUrl(token: string): string {
  const url = new URL('/invitations/respond', env.CLIENT_APP_URL);

  url.searchParams.set('token', token);

  return url.toString();
}

export async function sendEventInvitationEmail(input: {
  email: string;
  eventTitle: string;
  organizerName: string;
  startAt: Date;
  timezone: string;
  token: string;
}): Promise<void> {
  const invitationUrl = createInvitationUrl(input.token);

  const startDescription = input.startAt.toLocaleString('en-US', {
    timeZone: input.timezone,

    dateStyle: 'full',
    timeStyle: 'short',
  });

  const expiryDescription =
    `This invitation expires in ` + `${env.EVENT_INVITATION_TTL_DAYS} days.`;

  await sendTransactionalEmail({
    to: input.email,

    subject: `Invitation to ${input.eventTitle}`,

    text: [
      `You have been invited to ${input.eventTitle}.`,
      '',
      `Organizer: ${input.organizerName}`,
      `Starts: ${startDescription} (${input.timezone})`,
      '',
      'Review and respond to your invitation:',
      invitationUrl,
      '',
      expiryDescription,
      '',
      'Only accept this invitation using the Planora account associated with this email address.',
    ].join('\n'),

    html: `
<!doctype html>
<html lang="en">
  <body style="margin:0;background:#f4f5f7;font-family:Arial,sans-serif;color:#171717;">
    <div style="max-width:600px;margin:0 auto;padding:40px 20px;">
      <div style="background:#ffffff;border:1px solid #e7e7e7;border-radius:16px;padding:32px;">
        <h1 style="margin:0 0 20px;font-size:28px;">
          Planora
        </h1>

        <h2 style="margin:0 0 18px;font-size:22px;">
          You are invited
        </h2>

        <p style="font-size:16px;line-height:1.6;">
          ${escapeHtml(input.organizerName)} invited you to
          <strong>${escapeHtml(input.eventTitle)}</strong>.
        </p>

        <p style="font-size:16px;line-height:1.6;">
          ${escapeHtml(startDescription)}
          (${escapeHtml(input.timezone)})
        </p>

        <p style="margin:28px 0;">
          <a
            href="${escapeHtml(invitationUrl)}"
            style="display:inline-block;background:#171717;color:#ffffff;text-decoration:none;padding:14px 22px;border-radius:10px;font-weight:700;"
          >
            Review invitation
          </a>
        </p>

        <p style="font-size:14px;line-height:1.6;color:#555555;">
          ${escapeHtml(expiryDescription)}
        </p>

        <p style="font-size:13px;line-height:1.6;color:#777777;word-break:break-all;">
          ${escapeHtml(invitationUrl)}
        </p>
      </div>
    </div>
  </body>
</html>
`.trim(),
  });
}
