/*
  Warnings:

  - The values [COMPLETED] on the enum `RefundStatus` will be removed. If these variants are still used in the database, this will fail.
  - You are about to drop the column `completedAt` on the `refund_requests` table. All the data in the column will be lost.
  - You are about to drop the column `reviewNote` on the `refund_requests` table. All the data in the column will be lost.
  - You are about to alter the column `providerRefundId` on the `refund_requests` table. The data in that column could be lost. The data in that column will be cast from `VarChar(255)` to `VarChar(50)`.
  - A unique constraint covering the columns `[refundTransactionId]` on the table `refund_requests` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[paymentId,idempotencyKey]` on the table `refund_requests` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `currency` to the `refund_requests` table without a default value. This is not possible if the table is not empty.
  - Added the required column `idempotencyKey` to the `refund_requests` table without a default value. This is not possible if the table is not empty.
  - Added the required column `reasonType` to the `refund_requests` table without a default value. This is not possible if the table is not empty.
  - Added the required column `refundTransactionId` to the `refund_requests` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "RefundReasonType" AS ENUM ('ATTENDEE_REQUEST', 'ATTENDEE_CANCELLATION', 'REGISTRATION_REJECTED', 'EVENT_CANCELLED', 'ADMIN_ADJUSTMENT');

-- AlterEnum
BEGIN;
CREATE TYPE "RefundStatus_new" AS ENUM ('REQUESTED', 'APPROVED', 'INITIATING', 'PROCESSING', 'REFUNDED', 'REJECTED', 'FAILED', 'CANCELLED');
ALTER TABLE "public"."refund_requests" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "refund_requests" ALTER COLUMN "status" TYPE "RefundStatus_new" USING ("status"::text::"RefundStatus_new");
ALTER TYPE "RefundStatus" RENAME TO "RefundStatus_old";
ALTER TYPE "RefundStatus_new" RENAME TO "RefundStatus";
DROP TYPE "public"."RefundStatus_old";
ALTER TABLE "refund_requests" ALTER COLUMN "status" SET DEFAULT 'REQUESTED';
COMMIT;

-- DropForeignKey
ALTER TABLE "refund_requests" DROP CONSTRAINT "refund_requests_requestedById_fkey";

-- AlterTable
ALTER TABLE "refund_requests" DROP COLUMN "completedAt",
DROP COLUMN "reviewNote",
ADD COLUMN     "attemptCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "automatic" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "currency" CHAR(3) NOT NULL,
ADD COLUMN     "decisionNote" VARCHAR(500),
ADD COLUMN     "failedAt" TIMESTAMP(3),
ADD COLUMN     "idempotencyKey" VARCHAR(100) NOT NULL,
ADD COLUMN     "initiatedAt" TIMESTAMP(3),
ADD COLUMN     "lastAttemptAt" TIMESTAMP(3),
ADD COLUMN     "providerPayload" JSONB,
ADD COLUMN     "providerStatus" VARCHAR(30),
ADD COLUMN     "reasonType" "RefundReasonType" NOT NULL,
ADD COLUMN     "refundTransactionId" VARCHAR(30) NOT NULL,
ADD COLUMN     "refundedAt" TIMESTAMP(3),
ADD COLUMN     "rejectedAt" TIMESTAMP(3),
ALTER COLUMN "requestedById" DROP NOT NULL,
ALTER COLUMN "providerRefundId" SET DATA TYPE VARCHAR(50);

-- CreateIndex
CREATE UNIQUE INDEX "refund_requests_refundTransactionId_key" ON "refund_requests"("refundTransactionId");

-- CreateIndex
CREATE INDEX "refund_requests_reviewedById_reviewedAt_idx" ON "refund_requests"("reviewedById", "reviewedAt");

-- CreateIndex
CREATE INDEX "refund_requests_providerRefundId_status_idx" ON "refund_requests"("providerRefundId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "refund_requests_paymentId_idempotencyKey_key" ON "refund_requests"("paymentId", "idempotencyKey");

-- AddForeignKey
ALTER TABLE "refund_requests" ADD CONSTRAINT "refund_requests_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


ALTER TABLE "refund_requests"
ADD CONSTRAINT "refund_requests_positive_amount_check"
CHECK ("amount" > 0);

ALTER TABLE "refund_requests"
ADD CONSTRAINT "refund_requests_currency_format_check"
CHECK ("currency" ~ '^[A-Z]{3}$');

ALTER TABLE "refund_requests"
ADD CONSTRAINT "refund_requests_attempt_count_check"
CHECK ("attemptCount" >= 0);

CREATE UNIQUE INDEX
"refund_requests_one_unresolved_per_payment"
ON "refund_requests" ("paymentId")
WHERE "status" IN (
  'REQUESTED'::"RefundStatus",
  'APPROVED'::"RefundStatus",
  'INITIATING'::"RefundStatus",
  'PROCESSING'::"RefundStatus",
  'FAILED'::"RefundStatus"
);