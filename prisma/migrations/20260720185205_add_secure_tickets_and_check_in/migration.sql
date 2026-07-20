/*
  Warnings:

  - The values [REVOKED] on the enum `TicketStatus` will be removed. If these variants are still used in the database, this will fail.
  - You are about to drop the column `checkedInById` on the `check_in_records` table. All the data in the column will be lost.
  - You are about to drop the column `gateLabel` on the `check_in_records` table. All the data in the column will be lost.
  - You are about to drop the column `metadata` on the `check_in_records` table. All the data in the column will be lost.
  - You are about to drop the column `method` on the `check_in_records` table. All the data in the column will be lost.
  - You are about to drop the column `qrTokenHash` on the `event_tickets` table. All the data in the column will be lost.
  - You are about to drop the column `revokedAt` on the `event_tickets` table. All the data in the column will be lost.
  - You are about to alter the column `ticketNumber` on the `event_tickets` table. The data in that column could be lost. The data in that column will be cast from `VarChar(40)` to `VarChar(30)`.
  - Added the required column `attendeeId` to the `check_in_records` table without a default value. This is not possible if the table is not empty.
  - Added the required column `eventId` to the `check_in_records` table without a default value. This is not possible if the table is not empty.
  - Added the required column `scannerId` to the `check_in_records` table without a default value. This is not possible if the table is not empty.
  - Added the required column `qrNonce` to the `event_tickets` table without a default value. This is not possible if the table is not empty.
  - Added the required column `secretHash` to the `event_tickets` table without a default value. This is not possible if the table is not empty.
  - Made the column `expiresAt` on table `event_tickets` required. This step will fail if there are existing NULL values in that column.

*/
-- CreateEnum
CREATE TYPE "TicketInvalidationReason" AS ENUM ('REGISTRATION_CANCELLED', 'REGISTRATION_REJECTED', 'REGISTRATION_BANNED', 'EVENT_CANCELLED', 'FULL_REFUND', 'MANUAL');

-- CreateEnum
CREATE TYPE "CheckInResult" AS ENUM ('SUCCESS', 'DUPLICATE', 'REJECTED');

-- AlterEnum
BEGIN;
CREATE TYPE "TicketStatus_new" AS ENUM ('ACTIVE', 'USED', 'INVALIDATED', 'EXPIRED');
ALTER TABLE "public"."event_tickets" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "event_tickets" ALTER COLUMN "status" TYPE "TicketStatus_new" USING ("status"::text::"TicketStatus_new");
ALTER TYPE "TicketStatus" RENAME TO "TicketStatus_old";
ALTER TYPE "TicketStatus_new" RENAME TO "TicketStatus";
DROP TYPE "public"."TicketStatus_old";
ALTER TABLE "event_tickets" ALTER COLUMN "status" SET DEFAULT 'ACTIVE';
COMMIT;

-- DropForeignKey
ALTER TABLE "check_in_records" DROP CONSTRAINT "check_in_records_checkedInById_fkey";

-- DropForeignKey
ALTER TABLE "event_tickets" DROP CONSTRAINT "event_tickets_registrationId_fkey";

-- DropIndex
DROP INDEX "check_in_records_checkedInAt_idx";

-- DropIndex
DROP INDEX "check_in_records_checkedInById_checkedInAt_idx";

-- DropIndex
DROP INDEX "event_tickets_qrTokenHash_key";

-- AlterTable
ALTER TABLE "check_in_records" DROP COLUMN "checkedInById",
DROP COLUMN "gateLabel",
DROP COLUMN "metadata",
DROP COLUMN "method",
ADD COLUMN     "attendeeId" UUID NOT NULL,
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "eventId" UUID NOT NULL,
ADD COLUMN     "ipAddress" VARCHAR(64),
ADD COLUMN     "requestId" VARCHAR(100),
ADD COLUMN     "scannerId" UUID NOT NULL,
ADD COLUMN     "userAgent" VARCHAR(500);

-- AlterTable
ALTER TABLE "event_tickets" DROP COLUMN "qrTokenHash",
DROP COLUMN "revokedAt",
ADD COLUMN     "invalidatedAt" TIMESTAMP(3),
ADD COLUMN     "invalidatedById" UUID,
ADD COLUMN     "invalidationNote" VARCHAR(500),
ADD COLUMN     "invalidationReason" "TicketInvalidationReason",
ADD COLUMN     "qrNonce" UUID NOT NULL,
ADD COLUMN     "secretHash" CHAR(64) NOT NULL,
ADD COLUMN     "usedAt" TIMESTAMP(3),
ALTER COLUMN "ticketNumber" SET DATA TYPE VARCHAR(30),
ALTER COLUMN "expiresAt" SET NOT NULL;

-- CreateTable
CREATE TABLE "check_in_scans" (
    "id" UUID NOT NULL,
    "ticketId" UUID,
    "eventId" UUID NOT NULL,
    "attendeeId" UUID,
    "scannerId" UUID NOT NULL,
    "result" "CheckInResult" NOT NULL,
    "payloadFingerprint" CHAR(64) NOT NULL,
    "errorCode" VARCHAR(100),
    "message" VARCHAR(500),
    "requestId" VARCHAR(100),
    "ipAddress" VARCHAR(64),
    "userAgent" VARCHAR(500),
    "scannedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "check_in_scans_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "check_in_scans_eventId_scannedAt_idx" ON "check_in_scans"("eventId", "scannedAt");

-- CreateIndex
CREATE INDEX "check_in_scans_ticketId_scannedAt_idx" ON "check_in_scans"("ticketId", "scannedAt");

-- CreateIndex
CREATE INDEX "check_in_scans_scannerId_scannedAt_idx" ON "check_in_scans"("scannerId", "scannedAt");

-- CreateIndex
CREATE INDEX "check_in_scans_result_scannedAt_idx" ON "check_in_scans"("result", "scannedAt");

-- CreateIndex
CREATE INDEX "check_in_scans_payloadFingerprint_scannedAt_idx" ON "check_in_scans"("payloadFingerprint", "scannedAt");

-- CreateIndex
CREATE INDEX "check_in_records_eventId_checkedInAt_idx" ON "check_in_records"("eventId", "checkedInAt");

-- CreateIndex
CREATE INDEX "check_in_records_attendeeId_checkedInAt_idx" ON "check_in_records"("attendeeId", "checkedInAt");

-- CreateIndex
CREATE INDEX "check_in_records_scannerId_checkedInAt_idx" ON "check_in_records"("scannerId", "checkedInAt");

-- CreateIndex
CREATE INDEX "event_tickets_invalidatedById_invalidatedAt_idx" ON "event_tickets"("invalidatedById", "invalidatedAt");

-- AddForeignKey
ALTER TABLE "check_in_records" ADD CONSTRAINT "check_in_records_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "check_in_records" ADD CONSTRAINT "check_in_records_attendeeId_fkey" FOREIGN KEY ("attendeeId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "check_in_records" ADD CONSTRAINT "check_in_records_scannerId_fkey" FOREIGN KEY ("scannerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "check_in_scans" ADD CONSTRAINT "check_in_scans_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "event_tickets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "check_in_scans" ADD CONSTRAINT "check_in_scans_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "check_in_scans" ADD CONSTRAINT "check_in_scans_attendeeId_fkey" FOREIGN KEY ("attendeeId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "check_in_scans" ADD CONSTRAINT "check_in_scans_scannerId_fkey" FOREIGN KEY ("scannerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_tickets" ADD CONSTRAINT "event_tickets_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "event_registrations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_tickets" ADD CONSTRAINT "event_tickets_invalidatedById_fkey" FOREIGN KEY ("invalidatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "event_tickets"
ADD CONSTRAINT "event_tickets_secret_hash_format_check"
CHECK ("secretHash" ~ '^[a-f0-9]{64}$');

ALTER TABLE "event_tickets"
ADD CONSTRAINT "event_tickets_expiry_check"
CHECK ("expiresAt" > "issuedAt");

ALTER TABLE "event_tickets"
ADD CONSTRAINT "event_tickets_status_fields_check"
CHECK (
  (
    "status" = 'ACTIVE'::"TicketStatus"
    AND "usedAt" IS NULL
    AND "invalidatedAt" IS NULL
    AND "invalidationReason" IS NULL
  )
  OR
  (
    "status" = 'USED'::"TicketStatus"
    AND "usedAt" IS NOT NULL
    AND "invalidatedAt" IS NULL
    AND "invalidationReason" IS NULL
  )
  OR
  (
    "status" = 'INVALIDATED'::"TicketStatus"
    AND "invalidatedAt" IS NOT NULL
    AND "invalidationReason" IS NOT NULL
  )
  OR
  (
    "status" = 'EXPIRED'::"TicketStatus"
    AND "invalidatedAt" IS NULL
    AND "invalidationReason" IS NULL
  )
);

ALTER TABLE "check_in_scans"
ADD CONSTRAINT "check_in_scans_fingerprint_format_check"
CHECK ("payloadFingerprint" ~ '^[a-f0-9]{64}$');