-- AlterTable
ALTER TABLE "BusinessSettings" ADD COLUMN     "globalServiceBufferMinutes" INTEGER NOT NULL DEFAULT 10,
ADD COLUMN     "maxAdvanceBookingDays" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "minAdvanceBookingMinutes" INTEGER NOT NULL DEFAULT 120,
ADD COLUMN     "totalCapacity" INTEGER NOT NULL DEFAULT 5;
