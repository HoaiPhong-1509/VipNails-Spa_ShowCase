-- 1. CreateTable
CREATE TABLE "AppointmentGuest" (
    "id" UUID NOT NULL,
    "appointmentId" UUID NOT NULL,
    "guestIndex" INTEGER NOT NULL,
    "totalDuration" INTEGER NOT NULL,
    "totalPrice" DECIMAL(10,2) NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppointmentGuest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppointmentGuestService" (
    "id" UUID NOT NULL,
    "appointmentGuestId" UUID NOT NULL,
    "serviceId" UUID,
    "orderIndex" INTEGER NOT NULL,
    "serviceNameSnapshot" TEXT NOT NULL,
    "priceSnapshot" DECIMAL(10,2) NOT NULL,
    "durationSnapshot" INTEGER NOT NULL,

    CONSTRAINT "AppointmentGuestService_pkey" PRIMARY KEY ("id")
);

-- Add partySize to Appointment
ALTER TABLE "Appointment" ADD COLUMN "partySize" INTEGER NOT NULL DEFAULT 1;

-- 2. Migrate Data
-- Insert Guests
INSERT INTO "AppointmentGuest" (
  "id", "appointmentId", "guestIndex", "totalDuration", "totalPrice", "startAt", "endAt", "createdAt", "updatedAt"
)
SELECT 
  gen_random_uuid(), "id", 1, "durationSnapshot", "priceSnapshot", "startAt", "endAt", "createdAt", "updatedAt"
FROM "Appointment";

-- Insert Guest Services
INSERT INTO "AppointmentGuestService" (
  "id", "appointmentGuestId", "serviceId", "orderIndex", "serviceNameSnapshot", "priceSnapshot", "durationSnapshot"
)
SELECT 
  gen_random_uuid(), ag."id", a."serviceId", 0, a."serviceNameSnapshot", a."priceSnapshot", a."durationSnapshot"
FROM "Appointment" a
JOIN "AppointmentGuest" ag ON ag."appointmentId" = a."id";

-- 3. Drop Legacy Columns
ALTER TABLE "Appointment" DROP CONSTRAINT "Appointment_serviceId_fkey";

ALTER TABLE "Appointment" DROP COLUMN "customerEmail",
DROP COLUMN "durationSnapshot",
DROP COLUMN "priceSnapshot",
DROP COLUMN "serviceId",
DROP COLUMN "serviceNameSnapshot";

-- 4. Create Indexes & Foreign Keys
CREATE INDEX "AppointmentGuest_startAt_endAt_idx" ON "AppointmentGuest"("startAt", "endAt");
CREATE UNIQUE INDEX "AppointmentGuest_appointmentId_guestIndex_key" ON "AppointmentGuest"("appointmentId", "guestIndex");

ALTER TABLE "AppointmentGuest" ADD CONSTRAINT "AppointmentGuest_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AppointmentGuestService" ADD CONSTRAINT "AppointmentGuestService_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AppointmentGuestService" ADD CONSTRAINT "AppointmentGuestService_appointmentGuestId_fkey" FOREIGN KEY ("appointmentGuestId") REFERENCES "AppointmentGuest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
