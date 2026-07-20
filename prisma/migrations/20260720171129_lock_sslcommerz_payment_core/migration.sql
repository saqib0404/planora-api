/*
  Warnings:

  - The values [PROCESSING] on the enum `PaymentStatus` will be removed. If these variants are still used in the database, this will fail.
  - You are about to drop the column `payloadHash` on the `payment_webhook_events` table. All the data in the column will be lost.
  - You are about to drop the column `status` on the `payment_webhook_events` table. All the data in the column will be lost.
  - You are about to alter the column `errorMessage` on the `payment_webhook_events` table. The data in that column could be lost. The data in that column will be cast from `Text` to `VarChar(1000)`.
  - You are about to drop the column `initiatedAt` on the `payments` table. All the data in the column will be lost.
  - You are about to drop the column `paidAt` on the `payments` table. All the data in the column will be lost.
  - You are about to alter the column `transactionId` on the `payments` table. The data in that column could be lost. The data in that column will be cast from `VarChar(100)` to `VarChar(30)`.
  - You are about to alter the column `sessionKey` on the `payments` table. The data in that column could be lost. The data in that column will be cast from `VarChar(255)` to `VarChar(150)`.
  - You are about to alter the column `validationId` on the `payments` table. The data in that column could be lost. The data in that column will be cast from `VarChar(255)` to `VarChar(150)`.
  - The `riskLevel` column on the `payments` table would be dropped and recreated. This will lead to data loss if there is data in the column.
  - A unique constraint covering the columns `[eventKey]` on the table `payment_webhook_events` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[registrationId,idempotencyKey]` on the table `payments` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `eventKey` to the `payment_webhook_events` table without a default value. This is not possible if the table is not empty.
  - Added the required column `source` to the `payment_webhook_events` table without a default value. This is not possible if the table is not empty.
  - Made the column `transactionId` on table `payment_webhook_events` required. This step will fail if there are existing NULL values in that column.

*/
-- CreateEnum
CREATE TYPE "PaymentEventSource" AS ENUM ('IPN', 'SUCCESS_CALLBACK', 'FAIL_CALLBACK', 'CANCEL_CALLBACK', 'RECONCILIATION');

-- CreateEnum
CREATE TYPE "PaymentWebhookStatus" AS ENUM ('RECEIVED', 'PROCESSED', 'DUPLICATE', 'REJECTED', 'FAILED');

-- AlterEnum
BEGIN;
CREATE TYPE "PaymentStatus_new" AS ENUM ('INITIATED', 'PENDING', 'VALIDATED', 'RISK_REVIEW', 'FAILED', 'CANCELLED', 'EXPIRED', 'REFUND_PENDING', 'PARTIALLY_REFUNDED', 'REFUNDED');
ALTER TABLE "public"."payments" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "payments" ALTER COLUMN "status" TYPE "PaymentStatus_new" USING ("status"::text::"PaymentStatus_new");
ALTER TYPE "PaymentStatus" RENAME TO "PaymentStatus_old";
ALTER TYPE "PaymentStatus_new" RENAME TO "PaymentStatus";
DROP TYPE "public"."PaymentStatus_old";
ALTER TABLE "payments" ALTER COLUMN "status" SET DEFAULT 'INITIATED';
COMMIT;

-- DropIndex
DROP INDEX "payment_webhook_events_payloadHash_key";

-- DropIndex
DROP INDEX "payment_webhook_events_status_receivedAt_idx";

-- DropIndex
DROP INDEX "payments_idempotencyKey_key";

-- DropIndex
DROP INDEX "payments_paidAt_idx";

-- DropIndex
DROP INDEX "payments_status_initiatedAt_idx";

-- AlterTable
ALTER TABLE "payment_webhook_events" DROP COLUMN "payloadHash",
DROP COLUMN "status",
ADD COLUMN     "errorCode" VARCHAR(100),
ADD COLUMN     "eventKey" CHAR(64) NOT NULL,
ADD COLUMN     "processingStatus" "PaymentWebhookStatus" NOT NULL DEFAULT 'RECEIVED',
ADD COLUMN     "providerStatus" VARCHAR(50),
ADD COLUMN     "source" "PaymentEventSource" NOT NULL,
ADD COLUMN     "validationId" VARCHAR(150),
ALTER COLUMN "transactionId" SET NOT NULL,
ALTER COLUMN "errorMessage" SET DATA TYPE VARCHAR(1000);

-- AlterTable
ALTER TABLE "payments" DROP COLUMN "initiatedAt",
DROP COLUMN "paidAt",
ADD COLUMN     "bankTransactionId" VARCHAR(150),
ADD COLUMN     "cardType" VARCHAR(150),
ADD COLUMN     "expiresAt" TIMESTAMP(3),
ADD COLUMN     "gatewayUrl" TEXT,
ADD COLUMN     "validatedAt" TIMESTAMP(3),
ALTER COLUMN "transactionId" SET DATA TYPE VARCHAR(30),
ALTER COLUMN "sessionKey" SET DATA TYPE VARCHAR(150),
ALTER COLUMN "validationId" SET DATA TYPE VARCHAR(150),
ALTER COLUMN "currency" DROP DEFAULT,
DROP COLUMN "riskLevel",
ADD COLUMN     "riskLevel" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "payment_webhook_events_eventKey_key" ON "payment_webhook_events"("eventKey");

-- CreateIndex
CREATE INDEX "payment_webhook_events_paymentId_receivedAt_idx" ON "payment_webhook_events"("paymentId", "receivedAt");

-- CreateIndex
CREATE INDEX "payment_webhook_events_processingStatus_receivedAt_idx" ON "payment_webhook_events"("processingStatus", "receivedAt");

-- CreateIndex
CREATE INDEX "payments_status_createdAt_idx" ON "payments"("status", "createdAt");

-- CreateIndex
CREATE INDEX "payments_transactionId_status_idx" ON "payments"("transactionId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "payments_registrationId_idempotencyKey_key" ON "payments"("registrationId", "idempotencyKey");

ALTER TABLE "payments"
ADD CONSTRAINT "payments_positive_amount_check"
CHECK ("amount" > 0);

ALTER TABLE "payments"
ADD CONSTRAINT "payments_currency_format_check"
CHECK ("currency" ~ '^[A-Z]{3}$');

ALTER TABLE "payments"
ADD CONSTRAINT "payments_risk_level_check"
CHECK (
  "riskLevel" IS NULL
  OR "riskLevel" IN (0, 1)
);

CREATE UNIQUE INDEX
"payments_one_active_attempt_per_registration"
ON "payments" ("registrationId")
WHERE "status" IN (
  'INITIATED'::"PaymentStatus",
  'PENDING'::"PaymentStatus",
  'RISK_REVIEW'::"PaymentStatus"
);