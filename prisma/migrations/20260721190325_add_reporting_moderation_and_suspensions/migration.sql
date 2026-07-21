/*
  Warnings:

  - The values [UNDER_REVIEW] on the enum `ReportStatus` will be removed. If these variants are still used in the database, this will fail.

*/
-- CreateEnum
CREATE TYPE "EventModerationStatus" AS ENUM ('ACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "ReportTargetType" AS ENUM ('EVENT', 'REVIEW', 'USER');

-- CreateEnum
CREATE TYPE "ReportReasonCategory" AS ENUM ('SPAM', 'HARASSMENT', 'HATE_OR_ABUSE', 'MISLEADING_INFORMATION', 'FRAUD_OR_SCAM', 'INAPPROPRIATE_CONTENT', 'PRIVACY_OR_SAFETY', 'IMPERSONATION', 'ILLEGAL_ACTIVITY', 'OTHER');

-- CreateEnum
CREATE TYPE "ModerationActionType" AS ENUM ('NO_ACTION', 'HIDE_REVIEW', 'RESTORE_REVIEW', 'REMOVE_REVIEW', 'SUSPEND_EVENT', 'RESTORE_EVENT', 'SUSPEND_USER', 'RESTORE_USER');

-- AlterEnum
BEGIN;
CREATE TYPE "ReportStatus_new" AS ENUM ('OPEN', 'IN_REVIEW', 'RESOLVED', 'DISMISSED');
ALTER TABLE "public"."event_reports" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "event_reports" ALTER COLUMN "status" TYPE "ReportStatus_new" USING ("status"::text::"ReportStatus_new");
ALTER TABLE "content_reports" ALTER COLUMN "status" TYPE "ReportStatus_new" USING ("status"::text::"ReportStatus_new");
ALTER TYPE "ReportStatus" RENAME TO "ReportStatus_old";
ALTER TYPE "ReportStatus_new" RENAME TO "ReportStatus";
DROP TYPE "public"."ReportStatus_old";
ALTER TABLE "event_reports" ALTER COLUMN "status" SET DEFAULT 'OPEN';
COMMIT;

-- AlterEnum
ALTER TYPE "UserStatus" ADD VALUE 'PENDING_VERIFICATION';

-- AlterTable
ALTER TABLE "events" ADD COLUMN     "moderationStatus" "EventModerationStatus" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN     "suspendedAt" TIMESTAMP(3),
ADD COLUMN     "suspendedById" UUID,
ADD COLUMN     "suspensionReason" VARCHAR(2000);

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "suspendedAt" TIMESTAMP(3),
ADD COLUMN     "suspendedById" UUID,
ADD COLUMN     "suspensionReason" VARCHAR(2000);

-- CreateTable
CREATE TABLE "content_reports" (
    "id" UUID NOT NULL,
    "reporterId" UUID NOT NULL,
    "targetType" "ReportTargetType" NOT NULL,
    "eventId" UUID,
    "reviewId" UUID,
    "reportedUserId" UUID,
    "reasonCategory" "ReportReasonCategory" NOT NULL,
    "description" VARCHAR(2000) NOT NULL,
    "status" "ReportStatus" NOT NULL DEFAULT 'OPEN',
    "activeKey" CHAR(64),
    "targetSnapshot" JSONB NOT NULL,
    "assignedToId" UUID,
    "assignedAt" TIMESTAMP(3),
    "resolvedById" UUID,
    "resolutionAction" "ModerationActionType",
    "resolutionNote" VARCHAR(2000),
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "content_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "moderation_actions" (
    "id" UUID NOT NULL,
    "reportId" UUID,
    "moderatorId" UUID NOT NULL,
    "actionType" "ModerationActionType" NOT NULL,
    "targetType" "ReportTargetType" NOT NULL,
    "eventId" UUID,
    "reviewId" UUID,
    "targetUserId" UUID,
    "reason" VARCHAR(2000) NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "moderation_actions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "content_reports_activeKey_key" ON "content_reports"("activeKey");

-- CreateIndex
CREATE INDEX "content_reports_status_createdAt_idx" ON "content_reports"("status", "createdAt");

-- CreateIndex
CREATE INDEX "content_reports_targetType_status_createdAt_idx" ON "content_reports"("targetType", "status", "createdAt");

-- CreateIndex
CREATE INDEX "content_reports_reporterId_createdAt_idx" ON "content_reports"("reporterId", "createdAt");

-- CreateIndex
CREATE INDEX "content_reports_assignedToId_status_idx" ON "content_reports"("assignedToId", "status");

-- CreateIndex
CREATE INDEX "content_reports_eventId_status_idx" ON "content_reports"("eventId", "status");

-- CreateIndex
CREATE INDEX "content_reports_reviewId_status_idx" ON "content_reports"("reviewId", "status");

-- CreateIndex
CREATE INDEX "content_reports_reportedUserId_status_idx" ON "content_reports"("reportedUserId", "status");

-- CreateIndex
CREATE INDEX "moderation_actions_reportId_createdAt_idx" ON "moderation_actions"("reportId", "createdAt");

-- CreateIndex
CREATE INDEX "moderation_actions_moderatorId_createdAt_idx" ON "moderation_actions"("moderatorId", "createdAt");

-- CreateIndex
CREATE INDEX "moderation_actions_actionType_createdAt_idx" ON "moderation_actions"("actionType", "createdAt");

-- CreateIndex
CREATE INDEX "moderation_actions_eventId_createdAt_idx" ON "moderation_actions"("eventId", "createdAt");

-- CreateIndex
CREATE INDEX "moderation_actions_reviewId_createdAt_idx" ON "moderation_actions"("reviewId", "createdAt");

-- CreateIndex
CREATE INDEX "moderation_actions_targetUserId_createdAt_idx" ON "moderation_actions"("targetUserId", "createdAt");

-- CreateIndex
CREATE INDEX "events_moderationStatus_status_startAt_idx" ON "events"("moderationStatus", "status", "startAt");

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_suspendedById_fkey" FOREIGN KEY ("suspendedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_suspendedById_fkey" FOREIGN KEY ("suspendedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_reports" ADD CONSTRAINT "content_reports_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_reports" ADD CONSTRAINT "content_reports_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_reports" ADD CONSTRAINT "content_reports_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "reviews"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_reports" ADD CONSTRAINT "content_reports_reportedUserId_fkey" FOREIGN KEY ("reportedUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_reports" ADD CONSTRAINT "content_reports_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_reports" ADD CONSTRAINT "content_reports_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "content_reports"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_moderatorId_fkey" FOREIGN KEY ("moderatorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "reviews"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_targetUserId_fkey" FOREIGN KEY ("targetUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "content_reports"
ADD CONSTRAINT "content_reports_exact_target_check"
CHECK (
  (
    "targetType" = 'EVENT'::"ReportTargetType"
    AND "eventId" IS NOT NULL
    AND "reviewId" IS NULL
    AND "reportedUserId" IS NULL
  )
  OR
  (
    "targetType" = 'REVIEW'::"ReportTargetType"
    AND "eventId" IS NULL
    AND "reviewId" IS NOT NULL
    AND "reportedUserId" IS NULL
  )
  OR
  (
    "targetType" = 'USER'::"ReportTargetType"
    AND "eventId" IS NULL
    AND "reviewId" IS NULL
    AND "reportedUserId" IS NOT NULL
  )
);

ALTER TABLE "content_reports"
ADD CONSTRAINT "content_reports_workflow_check"
CHECK (
  (
    "status" = 'OPEN'::"ReportStatus"
    AND "assignedToId" IS NULL
    AND "assignedAt" IS NULL
    AND "resolvedById" IS NULL
    AND "resolutionAction" IS NULL
    AND "resolutionNote" IS NULL
    AND "resolvedAt" IS NULL
    AND "activeKey" IS NOT NULL
  )
  OR
  (
    "status" = 'IN_REVIEW'::"ReportStatus"
    AND "assignedToId" IS NOT NULL
    AND "assignedAt" IS NOT NULL
    AND "resolvedById" IS NULL
    AND "resolutionAction" IS NULL
    AND "resolutionNote" IS NULL
    AND "resolvedAt" IS NULL
    AND "activeKey" IS NOT NULL
  )
  OR
  (
    "status" IN (
      'RESOLVED'::"ReportStatus",
      'DISMISSED'::"ReportStatus"
    )
    AND "resolvedById" IS NOT NULL
    AND "resolutionAction" IS NOT NULL
    AND "resolutionNote" IS NOT NULL
    AND "resolvedAt" IS NOT NULL
    AND "activeKey" IS NULL
  )
);

ALTER TABLE "moderation_actions"
ADD CONSTRAINT "moderation_actions_exact_target_check"
CHECK (
  (
    "targetType" = 'EVENT'::"ReportTargetType"
    AND "eventId" IS NOT NULL
    AND "reviewId" IS NULL
    AND "targetUserId" IS NULL
  )
  OR
  (
    "targetType" = 'REVIEW'::"ReportTargetType"
    AND "eventId" IS NULL
    AND "reviewId" IS NOT NULL
    AND "targetUserId" IS NULL
  )
  OR
  (
    "targetType" = 'USER'::"ReportTargetType"
    AND "eventId" IS NULL
    AND "reviewId" IS NULL
    AND "targetUserId" IS NOT NULL
  )
);

ALTER TABLE "moderation_actions"
ADD CONSTRAINT "moderation_actions_type_target_check"
CHECK (
  (
    "actionType" IN (
      'HIDE_REVIEW'::"ModerationActionType",
      'RESTORE_REVIEW'::"ModerationActionType",
      'REMOVE_REVIEW'::"ModerationActionType"
    )
    AND "targetType" = 'REVIEW'::"ReportTargetType"
  )
  OR
  (
    "actionType" IN (
      'SUSPEND_EVENT'::"ModerationActionType",
      'RESTORE_EVENT'::"ModerationActionType"
    )
    AND "targetType" = 'EVENT'::"ReportTargetType"
  )
  OR
  (
    "actionType" IN (
      'SUSPEND_USER'::"ModerationActionType",
      'RESTORE_USER'::"ModerationActionType"
    )
    AND "targetType" = 'USER'::"ReportTargetType"
  )
);

ALTER TABLE "events"
ADD CONSTRAINT "events_moderation_state_check"
CHECK (
  (
    "moderationStatus" = 'ACTIVE'::"EventModerationStatus"
    AND "suspendedAt" IS NULL
    AND "suspendedById" IS NULL
    AND "suspensionReason" IS NULL
  )
  OR
  (
    "moderationStatus" = 'SUSPENDED'::"EventModerationStatus"
    AND "suspendedAt" IS NOT NULL
    AND "suspensionReason" IS NOT NULL
  )
);

ALTER TABLE "users"
ADD CONSTRAINT "users_suspension_metadata_check"
CHECK (
  (
    "status" <> 'SUSPENDED'::"UserStatus"
    AND "suspendedAt" IS NULL
    AND "suspendedById" IS NULL
    AND "suspensionReason" IS NULL
  )
  OR
  (
    "status" = 'SUSPENDED'::"UserStatus"
    AND "suspendedAt" IS NOT NULL
    AND "suspensionReason" IS NOT NULL
  )
);