-- CreateEnum
CREATE TYPE "PolicyType" AS ENUM ('TERMS_OF_SERVICE', 'PRIVACY_POLICY_NOTICE');

-- CreateEnum
CREATE TYPE "AgreementSource" AS ENUM ('ONLINE_BOOKING', 'KIOSK_WALKIN', 'KIOSK_ONLINE');

-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN "payloadHash" TEXT;

-- CreateTable
CREATE TABLE "PolicyAgreement" (
    "id" UUID NOT NULL,
    "policyType" "PolicyType" NOT NULL DEFAULT 'TERMS_OF_SERVICE',
    "policyVersion" TEXT NOT NULL,
    "policyHash" TEXT NOT NULL,
    "source" "AgreementSource" NOT NULL,
    "customerId" UUID NOT NULL,
    "appointmentId" UUID,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "kioskDeviceId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "retainUntil" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PolicyAgreement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PolicyAgreement_customerId_idx" ON "PolicyAgreement"("customerId");

-- CreateIndex
CREATE INDEX "PolicyAgreement_appointmentId_idx" ON "PolicyAgreement"("appointmentId");

-- CreateIndex
CREATE INDEX "PolicyAgreement_policyVersion_idx" ON "PolicyAgreement"("policyVersion");

-- CreateIndex
CREATE INDEX "PolicyAgreement_retainUntil_idx" ON "PolicyAgreement"("retainUntil");

-- CreateIndex
CREATE INDEX "PolicyAgreement_createdAt_idx" ON "PolicyAgreement"("createdAt");

-- AddForeignKey
ALTER TABLE "PolicyAgreement" ADD CONSTRAINT "PolicyAgreement_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PolicyAgreement" ADD CONSTRAINT "PolicyAgreement_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
