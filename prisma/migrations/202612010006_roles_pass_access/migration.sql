ALTER TABLE "AdminAccount" ADD COLUMN "role" TEXT NOT NULL DEFAULT 'admin',
  ADD COLUMN "coachId" INTEGER REFERENCES "Coach"("id") ON DELETE RESTRICT,
  ADD CONSTRAINT "account_role" CHECK ("role" IN ('admin','coach','student','guardian') AND (("role"='coach') = ("coachId" IS NOT NULL))),
  ADD CONSTRAINT "primary_admin" CHECK (id<>1 OR ("role"='admin' AND active));
CREATE FUNCTION protect_primary_admin() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.id=1 THEN RAISE EXCEPTION 'Akun admin utama dilindungi'; END IF;
  RETURN OLD;
END;
$$;
CREATE TRIGGER protect_primary_admin BEFORE DELETE ON "AdminAccount" FOR EACH ROW EXECUTE FUNCTION protect_primary_admin();
CREATE TABLE "AccountStudent" (
  "accountId" INTEGER NOT NULL REFERENCES "AdminAccount"(id) ON DELETE CASCADE,
  "studentId" INTEGER NOT NULL REFERENCES "Student"(id) ON DELETE RESTRICT,
  PRIMARY KEY ("accountId","studentId")
);
ALTER TABLE "Pass" ADD COLUMN "access" TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN "blockedOn" TEXT,
  ADD CONSTRAINT "pass_access" CHECK ("access" IN ('active','frozen','expired'));
ALTER TABLE "Booking" ADD COLUMN "confirmBy" TIMESTAMP(3), ADD COLUMN "confirmedAt" TIMESTAMP(3);
CREATE INDEX "Booking_confirmBy_idx" ON "Booking"("confirmBy");
UPDATE "Booking" b SET "confirmBy" = (((l.date || ' ' || l.time)::timestamp AT TIME ZONE 'Asia/Jakarta') + l.duration * interval '1 minute') AT TIME ZONE 'UTC'
FROM "Lesson" l WHERE l.id=b."lessonId" AND b.status='scheduled' AND ((l.date || ' ' || l.time)::timestamp AT TIME ZONE 'Asia/Jakarta') > CURRENT_TIMESTAMP;
