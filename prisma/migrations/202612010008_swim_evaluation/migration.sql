ALTER TABLE "Booking" ADD COLUMN "reportedAt" TIMESTAMP(3), ADD COLUMN "evaluation" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "Invoice"
  ALTER COLUMN "passId" DROP NOT NULL,
  ADD COLUMN "reservation" JSONB,
  ADD COLUMN "requestKey" TEXT,
  ADD CONSTRAINT "invoice_source" CHECK ("passId" IS NOT NULL OR "reservation" IS NOT NULL);
CREATE UNIQUE INDEX "Invoice_requestKey_key" ON "Invoice"("requestKey");

-- Mark evaluations already written in the earlier attendance report format.
UPDATE "Booking" b SET "reportedAt" = ((l.date || ' ' || l.time)::timestamp AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'UTC'
FROM "Lesson" l WHERE l.id=b."lessonId" AND b.progress <> '' AND l."reportVersion">0;
