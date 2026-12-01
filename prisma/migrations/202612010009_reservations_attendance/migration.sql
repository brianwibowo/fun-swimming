BEGIN;
CREATE TABLE "ServiceReservation" (
  id SERIAL PRIMARY KEY,
  "planId" INTEGER REFERENCES "Plan"(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  "coachId" INTEGER REFERENCES "Coach"(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  name TEXT NOT NULL, guardian TEXT NOT NULL, phone TEXT NOT NULL,
  date TEXT NOT NULL, time TEXT NOT NULL, location TEXT NOT NULL, notes TEXT NOT NULL,
  coach TEXT NOT NULL, plan TEXT NOT NULL, program TEXT NOT NULL,
  credits INTEGER NOT NULL CHECK (credits > 0),
  days INTEGER CHECK (days > 0), price INTEGER NOT NULL CHECK (price >= 0)
);
ALTER TABLE "Invoice" ADD COLUMN "reservationId" INTEGER
  REFERENCES "ServiceReservation"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "Invoice_reservationId_key" ON "Invoice"("reservationId");
INSERT INTO "ServiceReservation"
  (id,"planId","coachId",name,guardian,phone,date,time,location,notes,coach,plan,program,credits,days,price)
SELECT i.id,p.id,c.id,r.name,r.guardian,r.phone,r.date,r.time,r.location,r.notes,
       r.coach,r.plan,r.program,r.credits,r.days,r.price
FROM "Invoice" i
CROSS JOIN LATERAL jsonb_to_record(i.reservation) AS r(name text,guardian text,phone text,date text,
  time text,location text,notes text,coach text,plan text,program text,credits integer,days integer,price integer)
LEFT JOIN "Plan" p ON p.name=r.plan AND p.program=r.program
LEFT JOIN "Coach" c ON c.name=r.coach
WHERE i.reservation IS NOT NULL;
SELECT setval(pg_get_serial_sequence('"ServiceReservation"','id'),COALESCE(MAX(id),1),MAX(id) IS NOT NULL)
FROM "ServiceReservation";
UPDATE "Invoice" SET "reservationId"=id WHERE reservation IS NOT NULL;
ALTER TABLE "Invoice" DROP CONSTRAINT invoice_source,
  ADD CONSTRAINT invoice_source CHECK ("passId" IS NOT NULL OR "reservationId" IS NOT NULL);
CREATE UNIQUE INDEX "Pass_id_studentId_key" ON "Pass"(id,"studentId");
ALTER TABLE "Booking" DROP CONSTRAINT "Booking_passId_fkey",
  ADD CONSTRAINT "Booking_passId_studentId_fkey" FOREIGN KEY ("passId","studentId")
    REFERENCES "Pass"(id,"studentId") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT booking_attendance CHECK (status IN ('scheduled','present','excused','absent','moved','cancelled')
    AND charged=(status='present'));
ALTER TABLE "Student" ADD COLUMN gender TEXT CHECK (gender IN ('Laki-laki','Perempuan'));
ALTER TABLE "ClubSettings" ADD COLUMN "reminderChannel" TEXT NOT NULL DEFAULT 'dashboard'
  CHECK ("reminderChannel" IN ('dashboard','email','whatsapp'));
CREATE TABLE "SwimEvaluation" (
  "bookingId" INTEGER PRIMARY KEY REFERENCES "Booking"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  exercise TEXT, next TEXT,
  breathing INTEGER CHECK (breathing BETWEEN 0 AND 100),
  floating INTEGER CHECK (floating BETWEEN 0 AND 100),
  movement INTEGER CHECK (movement BETWEEN 0 AND 100)
);
INSERT INTO "SwimEvaluation" ("bookingId", exercise, next, breathing, floating, movement)
SELECT b.id,e.exercise,e.next,e.breathing,e.floating,e.movement
FROM "Booking" b CROSS JOIN LATERAL jsonb_to_record(b.evaluation) AS e(
  exercise text,next text,breathing integer,floating integer,movement integer)
WHERE b.evaluation <> '{}'::jsonb;
-- Abort instead of silently dropping any fields an older client might have stored.
DO $$ BEGIN
  IF EXISTS (SELECT FROM "Booking" b LEFT JOIN "SwimEvaluation" e ON e."bookingId"=b.id
    WHERE jsonb_strip_nulls(b.evaluation) <> COALESCE(jsonb_strip_nulls(to_jsonb(e)-'bookingId'),'{}'::jsonb))
    OR EXISTS (SELECT FROM "Invoice" i JOIN "ServiceReservation" r ON r.id=i."reservationId"
    WHERE i.reservation <> to_jsonb(r)-'id'-'planId'-'coachId')
    THEN RAISE EXCEPTION 'Snapshot data does not match the migrated record'; END IF;
END $$;
ALTER TABLE "Invoice" DROP COLUMN reservation;
ALTER TABLE "Booking" DROP COLUMN evaluation;
COMMIT;
