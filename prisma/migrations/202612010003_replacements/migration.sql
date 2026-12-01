-- Keep cancelled invoices as history while allowing an admin to issue a corrected bill.
DROP INDEX "Invoice_passId_key";
CREATE INDEX "Invoice_passId_idx" ON "Invoice"("passId");
CREATE UNIQUE INDEX "Invoice_active_pass" ON "Invoice"("passId") WHERE "cancelled" = '';
ALTER TABLE "Booking" ADD COLUMN "replacesId" INTEGER REFERENCES "Booking"("id");
CREATE UNIQUE INDEX "Booking_replacesId_key" ON "Booking"("replacesId");
