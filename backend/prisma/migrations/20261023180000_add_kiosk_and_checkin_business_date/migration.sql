-- CreateEnum
CREATE TYPE "KioskDeviceStatus" AS ENUM ('ACTIVE', 'REVOKED');

-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN "checkInBusinessDate" TEXT;

-- CreateTable
CREATE TABLE "KioskDevice" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "status" "KioskDeviceStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "KioskDevice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KioskSession" (
    "id" UUID NOT NULL,
    "deviceId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KioskSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KioskSetupCode" (
    "id" UUID NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KioskSetupCode_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "KioskSession_tokenHash_key" ON "KioskSession"("tokenHash");

-- CreateIndex
CREATE INDEX "KioskSession_tokenHash_idx" ON "KioskSession"("tokenHash");

-- CreateIndex
CREATE INDEX "KioskSession_expiresAt_idx" ON "KioskSession"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "KioskSetupCode_codeHash_key" ON "KioskSetupCode"("codeHash");

-- CreateIndex
CREATE INDEX "KioskSetupCode_codeHash_idx" ON "KioskSetupCode"("codeHash");

-- CreateIndex
CREATE UNIQUE INDEX "Appointment_customerId_checkInBusinessDate_key" ON "Appointment"("customerId", "checkInBusinessDate");

-- AddForeignKey
ALTER TABLE "KioskSession" ADD CONSTRAINT "KioskSession_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "KioskDevice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
