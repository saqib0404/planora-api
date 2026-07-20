import {
    NotificationType,
    Prisma,
} from '../../generated/prisma/client.js';

export interface CreateNotificationInput {
    userId: string;
    type: NotificationType;
    title: string;
    body: string;
    data?: Prisma.InputJsonValue;
}

export async function createInAppNotification(
    transaction: Prisma.TransactionClient,
    input: CreateNotificationInput,
): Promise<void> {
    const preferences =
        await transaction
            .notificationPreference
            .findUnique({
                where: {
                    userId: input.userId,
                },

                select: {
                    inAppEnabled: true,
                },
            });

    if (
        preferences?.inAppEnabled ===
        false
    ) {
        return;
    }

    await transaction.notification.create({
        data: {
            userId: input.userId,
            type: input.type,
            title: input.title,
            body: input.body,

            ...(input.data !== undefined
                ? {
                    data: input.data,
                }
                : {}),
        },
    });
}