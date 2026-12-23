ALTER TABLE "AppointmentReminder"
ALTER COLUMN "appointmentId" DROP NOT NULL;

ALTER TABLE "AppointmentReminder"
ADD COLUMN "restaurantReservationId" TEXT;

CREATE UNIQUE INDEX "AppointmentReminder_restaurantReservationId_channel_key"
ON "AppointmentReminder"("restaurantReservationId", "channel");

CREATE INDEX "AppointmentReminder_restaurantReservationId_idx"
ON "AppointmentReminder"("restaurantReservationId");

ALTER TABLE "AppointmentReminder"
ADD CONSTRAINT "AppointmentReminder_restaurantReservationId_fkey"
FOREIGN KEY ("restaurantReservationId")
REFERENCES "RestaurantReservation"("id")
ON DELETE CASCADE
ON UPDATE CASCADE;

ALTER TABLE "AppointmentReminder"
ADD CONSTRAINT "AppointmentReminder_exactly_one_booking_check"
CHECK (
  ("appointmentId" IS NOT NULL AND "restaurantReservationId" IS NULL)
  OR
  ("appointmentId" IS NULL AND "restaurantReservationId" IS NOT NULL)
);
