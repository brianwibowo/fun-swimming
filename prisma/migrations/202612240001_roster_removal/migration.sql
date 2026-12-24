-- Remove entries from operational lists without discarding their history.
ALTER TABLE "Student" ADD COLUMN "removedAt" TIMESTAMP(3);
ALTER TABLE "Coach" ADD COLUMN "removedAt" TIMESTAMP(3);
ALTER TABLE "Pass" ADD COLUMN "removedAt" TIMESTAMP(3);
