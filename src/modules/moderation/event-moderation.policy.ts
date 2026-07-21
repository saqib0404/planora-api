import { EventModerationStatus } from '../../generated/prisma/client.js';

import { AppError } from '../../common/errors/app-error.js';

export function assertEventOperational(event: { moderationStatus: EventModerationStatus }): void {
  if (event.moderationStatus === EventModerationStatus.SUSPENDED) {
    throw new AppError(
      403,
      'This event is temporarily unavailable due to a moderation restriction',
      'EVENT_SUSPENDED',
    );
  }
}
