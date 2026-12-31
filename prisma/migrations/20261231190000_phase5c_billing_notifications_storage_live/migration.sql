-- Phase 5C: Billing Ledger (Invoices, Coupons, Refunds, WebhookEvents),
--           Notification Quiet Hours/Idempotency, File Scan Status,
--           Live Class Participants & Consent-Gated Recordings

-- Additive enum values on existing enums (preserves all existing values)
ALTER TYPE "SubscriptionStatus" ADD VALUE IF NOT EXISTS 'trial';
ALTER TYPE "SubscriptionStatus" ADD VALUE IF NOT EXISTS 'grace';
ALTER TYPE "SubscriptionStatus" ADD VALUE IF NOT EXISTS 'expired';
ALTER TYPE "SubscriptionStatus" ADD VALUE IF NOT EXISTS 'refunded';

ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'authorized';
ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'refunded';

-- New enums
CREATE TYPE "BillingCycle" AS ENUM ('monthly', 'yearly');
CREATE TYPE "CouponDiscountType" AS ENUM ('percent', 'fixed');
CREATE TYPE "InvoiceKind" AS ENUM ('new', 'upgrade', 'downgrade', 'renewal', 'retry');
CREATE TYPE "InvoiceStatus" AS ENUM ('draft', 'issued', 'paid', 'void', 'refunded');
CREATE TYPE "RefundStatus" AS ENUM ('requested', 'approved', 'processed', 'rejected', 'failed');
CREATE TYPE "WebhookEventStatus" AS ENUM ('processed', 'ignored_duplicate', 'ignored_stale', 'rejected_mismatch');
CREATE TYPE "FileScanStatus" AS ENUM ('not_applicable', 'pending_upload', 'pending_scan', 'clean', 'infected', 'scan_failed');
CREATE TYPE "LiveRecordingStatus" AS ENUM ('recording', 'available', 'stopped_consent_missing', 'blocked_consent_withdrawn', 'deleted');

-- AlterTable SubscriptionPlan
ALTER TABLE "SubscriptionPlan"
  ADD COLUMN "billingCycle" "BillingCycle" NOT NULL DEFAULT 'monthly',
  ADD COLUMN "taxRateBps" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "trialDays" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable SchoolSubscription
ALTER TABLE "SchoolSubscription"
  ADD COLUMN "pendingPlanId" TEXT,
  ADD COLUMN "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "trialUsed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "trialEndsAt" TIMESTAMP(3),
  ADD COLUMN "pastDueAt" TIMESTAMP(3),
  ADD COLUMN "graceEndsAt" TIMESTAMP(3),
  ADD COLUMN "cancelledAt" TIMESTAMP(3);

-- AlterTable PaymentRecord
ALTER TABLE "PaymentRecord"
  ADD COLUMN "invoiceId" TEXT,
  ADD COLUMN "provider" TEXT NOT NULL DEFAULT 'manual',
  ADD COLUMN "providerOrderId" TEXT,
  ADD COLUMN "providerPaymentId" TEXT,
  ADD COLUMN "idempotencyKey" TEXT,
  ADD COLUMN "couponCode" TEXT,
  ADD COLUMN "couponReleased" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "flaggedDuplicateForRefund" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "flaggedLateCapture" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable Notification
ALTER TABLE "Notification"
  ADD COLUMN "isCritical" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "templateKey" TEXT,
  ADD COLUMN "idempotencyKey" TEXT,
  ADD COLUMN "scheduledFor" TIMESTAMP(3),
  ADD COLUMN "deferredUntil" TIMESTAMP(3),
  ADD COLUMN "attemptCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "maxRetries" INTEGER NOT NULL DEFAULT 3;

-- AlterTable NotificationPreference
ALTER TABLE "NotificationPreference"
  ADD COLUMN "quietHoursStartMinute" INTEGER,
  ADD COLUMN "quietHoursEndMinute" INTEGER,
  ADD COLUMN "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata';

-- AlterTable StoredFile
ALTER TABLE "StoredFile"
  ADD COLUMN "declaredMimeType" TEXT,
  ADD COLUMN "expectedSizeBytes" INTEGER,
  ADD COLUMN "scanStatus" "FileScanStatus" NOT NULL DEFAULT 'pending_scan',
  ADD COLUMN "scannedAt" TIMESTAMP(3),
  ADD COLUMN "scanReport" TEXT,
  ADD COLUMN "uploadTokenHash" TEXT,
  ADD COLUMN "uploadTokenExpiresAt" TIMESTAMP(3),
  ADD COLUMN "uploadTokenConsumedAt" TIMESTAMP(3);

-- AlterTable LiveClass
ALTER TABLE "LiveClass"
  ADD COLUMN "isLocked" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "recordingEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "recordingConsentCheckedAt" TIMESTAMP(3),
  ADD COLUMN "startedAt" TIMESTAMP(3),
  ADD COLUMN "endedAt" TIMESTAMP(3);

-- CreateTable Coupon
CREATE TABLE "Coupon" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "discountType" "CouponDiscountType" NOT NULL,
  "value" DOUBLE PRECISION NOT NULL,
  "maxRedemptions" INTEGER NOT NULL DEFAULT 1,
  "redemptionCount" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMP(3),
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Coupon_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Coupon_value_check" CHECK ("value" > 0),
  CONSTRAINT "Coupon_redemptions_check" CHECK ("redemptionCount" >= 0 AND "redemptionCount" <= "maxRedemptions")
);

-- CreateTable Invoice
CREATE TABLE "Invoice" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "subscriptionId" TEXT NOT NULL,
  "planId" TEXT NOT NULL,
  "invoiceNumber" TEXT NOT NULL,
  "kind" "InvoiceKind" NOT NULL DEFAULT 'new',
  "subtotalAmount" DOUBLE PRECISION NOT NULL,
  "couponCode" TEXT,
  "discountAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "taxRateBps" INTEGER NOT NULL DEFAULT 0,
  "taxAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "totalAmount" DOUBLE PRECISION NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'INR',
  "status" "InvoiceStatus" NOT NULL DEFAULT 'issued',
  "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "paidAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Invoice_amounts_check" CHECK ("subtotalAmount" >= 0 AND "discountAmount" >= 0 AND "taxAmount" >= 0 AND "totalAmount" >= 0)
);

-- CreateTable Refund
CREATE TABLE "Refund" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "paymentId" TEXT NOT NULL,
  "invoiceId" TEXT,
  "amount" DOUBLE PRECISION NOT NULL,
  "reason" TEXT NOT NULL,
  "status" "RefundStatus" NOT NULL DEFAULT 'requested',
  "requestedById" TEXT NOT NULL,
  "approvedById" TEXT,
  "providerRefundId" TEXT,
  "reviewNote" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "processedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Refund_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Refund_amount_check" CHECK ("amount" > 0)
);

-- CreateTable WebhookEvent
CREATE TABLE "WebhookEvent" (
  "id" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "payloadHash" TEXT NOT NULL,
  "eventTimestamp" TIMESTAMP(3) NOT NULL,
  "status" "WebhookEventStatus" NOT NULL,
  "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WebhookEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable LiveClassParticipant
CREATE TABLE "LiveClassParticipant" (
  "id" TEXT NOT NULL,
  "liveClassId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "role" "Role" NOT NULL,
  "isMuted" BOOLEAN NOT NULL DEFAULT false,
  "removedAt" TIMESTAMP(3),
  "recordingConsentSnapshot" BOOLEAN NOT NULL DEFAULT false,
  "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "leftAt" TIMESTAMP(3),
  CONSTRAINT "LiveClassParticipant_pkey" PRIMARY KEY ("id")
);

-- CreateTable LiveClassRecording
CREATE TABLE "LiveClassRecording" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "liveClassId" TEXT NOT NULL,
  "storageKey" TEXT,
  "storedFileId" TEXT,
  "status" "LiveRecordingStatus" NOT NULL DEFAULT 'recording',
  "stoppedReason" TEXT,
  "stoppedAt" TIMESTAMP(3),
  "retentionPeriod" TEXT NOT NULL DEFAULT '365d',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LiveClassRecording_pkey" PRIMARY KEY ("id")
);

-- Indexes & Unique Constraints
CREATE UNIQUE INDEX "PaymentRecord_idempotencyKey_key" ON "PaymentRecord"("idempotencyKey");
CREATE INDEX "PaymentRecord_invoiceId_idx" ON "PaymentRecord"("invoiceId");
CREATE UNIQUE INDEX "Notification_idempotencyKey_key" ON "Notification"("idempotencyKey");
CREATE INDEX "Notification_scheduledFor_idx" ON "Notification"("scheduledFor");
CREATE UNIQUE INDEX "StoredFile_uploadTokenHash_key" ON "StoredFile"("uploadTokenHash");
CREATE INDEX "StoredFile_schoolId_scanStatus_idx" ON "StoredFile"("schoolId", "scanStatus");
CREATE UNIQUE INDEX "Coupon_code_key" ON "Coupon"("code");
CREATE INDEX "Coupon_isActive_expiresAt_idx" ON "Coupon"("isActive", "expiresAt");
CREATE UNIQUE INDEX "Invoice_invoiceNumber_key" ON "Invoice"("invoiceNumber");
CREATE INDEX "Invoice_schoolId_status_issuedAt_idx" ON "Invoice"("schoolId", "status", "issuedAt");
CREATE INDEX "Invoice_subscriptionId_idx" ON "Invoice"("subscriptionId");
CREATE INDEX "Refund_schoolId_status_createdAt_idx" ON "Refund"("schoolId", "status", "createdAt");
CREATE INDEX "Refund_paymentId_idx" ON "Refund"("paymentId");
CREATE UNIQUE INDEX "WebhookEvent_provider_eventId_key" ON "WebhookEvent"("provider", "eventId");
CREATE INDEX "WebhookEvent_provider_processedAt_idx" ON "WebhookEvent"("provider", "processedAt");
CREATE UNIQUE INDEX "LiveClassParticipant_liveClassId_userId_key" ON "LiveClassParticipant"("liveClassId", "userId");
CREATE INDEX "LiveClassParticipant_liveClassId_leftAt_idx" ON "LiveClassParticipant"("liveClassId", "leftAt");
CREATE INDEX "LiveClassRecording_schoolId_status_idx" ON "LiveClassRecording"("schoolId", "status");
CREATE INDEX "LiveClassRecording_liveClassId_status_idx" ON "LiveClassRecording"("liveClassId", "status");

-- Foreign Keys
ALTER TABLE "SchoolSubscription" ADD CONSTRAINT "SchoolSubscription_pendingPlanId_fkey" FOREIGN KEY ("pendingPlanId") REFERENCES "SubscriptionPlan"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PaymentRecord" ADD CONSTRAINT "PaymentRecord_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "SchoolSubscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_planId_fkey" FOREIGN KEY ("planId") REFERENCES "SubscriptionPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Refund" ADD CONSTRAINT "Refund_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "PaymentRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "LiveClassParticipant" ADD CONSTRAINT "LiveClassParticipant_liveClassId_fkey" FOREIGN KEY ("liveClassId") REFERENCES "LiveClass"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LiveClassParticipant" ADD CONSTRAINT "LiveClassParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "LiveClassRecording" ADD CONSTRAINT "LiveClassRecording_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LiveClassRecording" ADD CONSTRAINT "LiveClassRecording_liveClassId_fkey" FOREIGN KEY ("liveClassId") REFERENCES "LiveClass"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LiveClassRecording" ADD CONSTRAINT "LiveClassRecording_storedFileId_fkey" FOREIGN KEY ("storedFileId") REFERENCES "StoredFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
