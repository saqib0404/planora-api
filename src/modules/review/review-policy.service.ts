import {
  EventStatus,
  PaymentStatus,
  RegistrationStatus,
  type Prisma,
} from '../../generated/prisma/client.js';

import { AppError } from '../../common/errors/app-error.js';
import { env } from '../../config/env.js';

type ReviewPolicyDatabase = Pick<Prisma.TransactionClient, 'event' | 'eventRegistration'>;

export type ReviewEligibilityReason =
  | 'ELIGIBLE'
  | 'EVENT_NOT_COMPLETED'
  | 'REVIEW_WINDOW_CLOSED'
  | 'REGISTRATION_NOT_APPROVED'
  | 'FULLY_REFUNDED_NON_ATTENDEE'
  | 'REVIEW_ALREADY_EXISTS';

export interface ReviewEligibilityResult {
  eligible: boolean;
  reason: ReviewEligibilityReason;

  eventId: string;
  eventTitle: string;
  organizerId: string;
  registrationId: string | null;

  existingReviewId: string | null;

  eventEndedAt: Date;
  reviewWindowClosesAt: Date;
}

export function createReviewWindowClosingDate(eventEndAt: Date): Date {
  return new Date(eventEndAt.getTime() + env.REVIEW_WINDOW_DAYS * 24 * 60 * 60 * 1000);
}

export async function getReviewEligibility(
  database: ReviewPolicyDatabase,
  eventId: string,
  userId: string,
): Promise<ReviewEligibilityResult> {
  const event = await database.event.findFirst({
    where: {
      id: eventId,
      deletedAt: null,
    },

    select: {
      id: true,
      title: true,
      organizerId: true,
      status: true,
      endAt: true,
    },
  });

  if (!event) {
    throw new AppError(404, 'The event was not found', 'EVENT_NOT_FOUND');
  }

  const reviewWindowClosesAt = createReviewWindowClosingDate(event.endAt);

  const baseResult = {
    eventId: event.id,

    eventTitle: event.title,

    organizerId: event.organizerId,

    eventEndedAt: event.endAt,

    reviewWindowClosesAt,
  };

  if (event.status !== EventStatus.COMPLETED || event.endAt.getTime() > Date.now()) {
    return {
      ...baseResult,

      eligible: false,

      reason: 'EVENT_NOT_COMPLETED',

      registrationId: null,
      existingReviewId: null,
    };
  }

  if (reviewWindowClosesAt.getTime() <= Date.now()) {
    return {
      ...baseResult,

      eligible: false,

      reason: 'REVIEW_WINDOW_CLOSED',

      registrationId: null,
      existingReviewId: null,
    };
  }

  const registration = await database.eventRegistration.findUnique({
    where: {
      eventId_userId: {
        eventId,
        userId,
      },
    },

    select: {
      id: true,
      status: true,

      review: {
        select: {
          id: true,
        },
      },

      ticket: {
        select: {
          checkIn: {
            select: {
              id: true,
            },
          },
        },
      },

      payments: {
        where: {
          status: PaymentStatus.REFUNDED,
        },

        take: 1,

        select: {
          id: true,
        },
      },
    },
  });

  if (!registration || registration.status !== RegistrationStatus.APPROVED) {
    return {
      ...baseResult,

      eligible: false,

      reason: 'REGISTRATION_NOT_APPROVED',

      registrationId: registration?.id ?? null,

      existingReviewId: registration?.review?.id ?? null,
    };
  }

  if (registration.review) {
    return {
      ...baseResult,

      eligible: false,

      reason: 'REVIEW_ALREADY_EXISTS',

      registrationId: registration.id,

      existingReviewId: registration.review.id,
    };
  }

  const wasFullyRefunded = registration.payments.length > 0;

  const attendedEvent = Boolean(registration.ticket?.checkIn);

  if (wasFullyRefunded && !attendedEvent) {
    return {
      ...baseResult,

      eligible: false,

      reason: 'FULLY_REFUNDED_NON_ATTENDEE',

      registrationId: registration.id,

      existingReviewId: null,
    };
  }

  return {
    ...baseResult,

    eligible: true,
    reason: 'ELIGIBLE',

    registrationId: registration.id,

    existingReviewId: null,
  };
}

export function assertReviewEligible(
  eligibility: ReviewEligibilityResult,
): asserts eligibility is ReviewEligibilityResult & {
  eligible: true;
  registrationId: string;
} {
  if (eligibility.eligible) {
    return;
  }

  switch (eligibility.reason) {
    case 'EVENT_NOT_COMPLETED':
      throw new AppError(
        409,
        'Reviews can only be submitted after the event is completed',
        'EVENT_NOT_COMPLETED_FOR_REVIEW',
      );

    case 'REVIEW_WINDOW_CLOSED':
      throw new AppError(
        409,
        'The review window for this event has closed',
        'REVIEW_WINDOW_CLOSED',
      );

    case 'REGISTRATION_NOT_APPROVED':
      throw new AppError(
        403,
        'Only approved attendees can review this event',
        'REVIEW_REGISTRATION_NOT_ELIGIBLE',
      );

    case 'FULLY_REFUNDED_NON_ATTENDEE':
      throw new AppError(
        403,
        'A fully refunded non-attendee cannot review this event',
        'REFUNDED_NON_ATTENDEE_CANNOT_REVIEW',
      );

    case 'REVIEW_ALREADY_EXISTS':
      throw new AppError(409, 'You have already reviewed this event', 'REVIEW_ALREADY_EXISTS');

    default:
      throw new AppError(409, 'The event cannot currently be reviewed', 'REVIEW_NOT_ELIGIBLE');
  }
}

export function assertReviewMutationWindow(event: { status: EventStatus; endAt: Date }): Date {
  if (event.status !== EventStatus.COMPLETED) {
    throw new AppError(
      409,
      'The event is not in a completed state',
      'EVENT_NOT_COMPLETED_FOR_REVIEW',
    );
  }

  const closesAt = createReviewWindowClosingDate(event.endAt);

  if (closesAt.getTime() <= Date.now()) {
    throw new AppError(
      409,
      'The review editing and deletion window has closed',
      'REVIEW_MUTATION_WINDOW_CLOSED',
    );
  }

  return closesAt;
}
