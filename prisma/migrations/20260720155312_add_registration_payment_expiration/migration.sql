-- AlterTable
ALTER TABLE "event_registrations" ADD COLUMN     "paymentExpiresAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "event_registrations_status_paymentExpiresAt_idx" ON "event_registrations"("status", "paymentExpiresAt");

ALTER TABLE "event_registrations"
ADD CONSTRAINT "event_registrations_payment_expiry_state_check"
CHECK (
  (
    "status" = 'PENDING_PAYMENT'::"RegistrationStatus"
    AND "paymentExpiresAt" IS NOT NULL
  )
  OR
  (
    "status" <> 'PENDING_PAYMENT'::"RegistrationStatus"
    AND "paymentExpiresAt" IS NULL
  )
);