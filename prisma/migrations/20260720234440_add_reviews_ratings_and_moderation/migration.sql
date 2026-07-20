/*
  Warnings:

  - You are about to drop the column `comment` on the `reviews` table. All the data in the column will be lost.
  - You are about to drop the column `deletedAt` on the `reviews` table. All the data in the column will be lost.
  - You are about to drop the column `organizerResponse` on the `reviews` table. All the data in the column will be lost.
  - You are about to drop the column `respondedAt` on the `reviews` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[eventId,userId]` on the table `reviews` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `body` to the `reviews` table without a default value. This is not possible if the table is not empty.
  - Added the required column `eventId` to the `reviews` table without a default value. This is not possible if the table is not empty.
  - Added the required column `userId` to the `reviews` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE "reviews" DROP CONSTRAINT "reviews_registrationId_fkey";

-- DropIndex
DROP INDEX "reviews_deletedAt_idx";

-- DropIndex
DROP INDEX "reviews_rating_createdAt_idx";

-- DropIndex
DROP INDEX "reviews_status_createdAt_idx";

-- AlterTable
ALTER TABLE "events" ADD COLUMN     "averageRating" DECIMAL(3,2) NOT NULL DEFAULT 0,
ADD COLUMN     "reviewCount" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "reviews" DROP COLUMN "comment",
DROP COLUMN "deletedAt",
DROP COLUMN "organizerResponse",
DROP COLUMN "respondedAt",
ADD COLUMN     "body" VARCHAR(2000) NOT NULL,
ADD COLUMN     "eventId" UUID NOT NULL,
ADD COLUMN     "moderatedAt" TIMESTAMP(3),
ADD COLUMN     "moderatedById" UUID,
ADD COLUMN     "moderationReason" VARCHAR(500),
ADD COLUMN     "userId" UUID NOT NULL;

-- CreateIndex
CREATE INDEX "reviews_eventId_status_createdAt_idx" ON "reviews"("eventId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "reviews_eventId_rating_status_idx" ON "reviews"("eventId", "rating", "status");

-- CreateIndex
CREATE INDEX "reviews_userId_createdAt_idx" ON "reviews"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "reviews_moderatedById_moderatedAt_idx" ON "reviews"("moderatedById", "moderatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "reviews_eventId_userId_key" ON "reviews"("eventId", "userId");

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "event_registrations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_moderatedById_fkey" FOREIGN KEY ("moderatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "reviews"
ADD CONSTRAINT "reviews_rating_range_check"
CHECK ("rating" BETWEEN 1 AND 5);

ALTER TABLE "reviews"
ADD CONSTRAINT "reviews_moderation_state_check"
CHECK (
  (
    "status" = 'PUBLISHED'::"ReviewStatus"
    AND "moderatedAt" IS NULL
    AND "moderationReason" IS NULL
    AND "moderatedById" IS NULL
  )
  OR
  (
    "status" IN (
      'HIDDEN'::"ReviewStatus",
      'REMOVED'::"ReviewStatus"
    )
    AND "moderatedAt" IS NOT NULL
    AND "moderationReason" IS NOT NULL
  )
);

ALTER TABLE "events"
ADD CONSTRAINT "events_average_rating_range_check"
CHECK (
  "averageRating" >= 0
  AND "averageRating" <= 5
);

ALTER TABLE "events"
ADD CONSTRAINT "events_review_count_nonnegative_check"
CHECK ("reviewCount" >= 0);