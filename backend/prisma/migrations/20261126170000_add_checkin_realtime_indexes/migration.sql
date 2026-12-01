-- CreateIndex
CREATE INDEX "Appointment_checkedInAt_id_idx" ON "Appointment"("checkedInAt", "id");

-- CreateIndex
CREATE INDEX "Appointment_checkInBusinessDate_checkedInAt_id_idx" ON "Appointment"("checkInBusinessDate", "checkedInAt", "id");

