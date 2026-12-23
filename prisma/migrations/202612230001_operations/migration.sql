BEGIN;

-- DropForeignKey
ALTER TABLE "Lesson" DROP CONSTRAINT "Lesson_coach_fkey";

-- DropIndex
DROP INDEX "Lesson_coach_date_time_key";

-- AlterTable
ALTER TABLE "Lesson" ADD COLUMN     "coachId" INTEGER,
ADD COLUMN     "groupId" INTEGER;

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "createdBy" INTEGER;

-- CreateTable
CREATE TABLE "SwimGroup" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "program" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "coachId" INTEGER,
    "manualCoach" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SwimGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GroupMember" (
    "groupId" INTEGER NOT NULL,
    "studentId" INTEGER NOT NULL,

    CONSTRAINT "GroupMember_pkey" PRIMARY KEY ("groupId","studentId")
);

-- CreateTable
CREATE TABLE "Payroll" (
    "id" SERIAL NOT NULL,
    "coachId" INTEGER NOT NULL,
    "coachName" TEXT NOT NULL,
    "start" TEXT NOT NULL,
    "end" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "requestKey" TEXT NOT NULL,

    CONSTRAINT "Payroll_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Expense" (
    "id" SERIAL NOT NULL,
    "date" TEXT NOT NULL,
    "payrollId" INTEGER NOT NULL,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Reminder" (
    "id" SERIAL NOT NULL,
    "accountId" INTEGER NOT NULL,
    "bookingId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMP(3),

    CONSTRAINT "Reminder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SwimGroup_program_name_key" ON "SwimGroup"("program", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Payroll_requestKey_key" ON "Payroll"("requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "Payroll_coachId_start_end_key" ON "Payroll"("coachId", "start", "end");

-- CreateIndex
CREATE UNIQUE INDEX "Expense_payrollId_key" ON "Expense"("payrollId");

-- CreateIndex
CREATE UNIQUE INDEX "Reminder_accountId_bookingId_kind_key" ON "Reminder"("accountId", "bookingId", "kind");

-- CreateIndex
CREATE INDEX "Lesson_groupId_idx" ON "Lesson"("groupId");

-- CreateIndex
CREATE UNIQUE INDEX "Lesson_coachId_date_time_key" ON "Lesson"("coachId", "date", "time");

-- AddForeignKey
ALTER TABLE "Lesson" ADD CONSTRAINT "Lesson_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "Coach"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lesson" ADD CONSTRAINT "Lesson_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "SwimGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "AdminAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SwimGroup" ADD CONSTRAINT "SwimGroup_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "Coach"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupMember" ADD CONSTRAINT "GroupMember_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "SwimGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupMember" ADD CONSTRAINT "GroupMember_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payroll" ADD CONSTRAINT "Payroll_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "Coach"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_payrollId_fkey" FOREIGN KEY ("payrollId") REFERENCES "Payroll"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reminder" ADD CONSTRAINT "Reminder_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "AdminAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reminder" ADD CONSTRAINT "Reminder_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "SwimGroup" ADD CONSTRAINT "group_coach_source" CHECK ("coachId" IS NULL OR "manualCoach" IS NULL);
ALTER TABLE "Payroll" ADD CONSTRAINT "payroll_terms" CHECK (amount > 0 AND "end" >= "start");
ALTER TABLE "Reminder" ADD CONSTRAINT "reminder_kind" CHECK (kind IN ('schedule', 'published', 'incomplete'));

-- Match the former name FK before new manual labels can be entered.
UPDATE "Lesson" l SET "coachId" = c.id FROM "Coach" c WHERE l.coach = c.name;

-- Preserve every session's own roster and display fields. Only the most recent
-- session of each named group supplies defaults for future sessions.
INSERT INTO "SwimGroup" ("program", "name", "location", "coachId")
SELECT DISTINCT ON (program, "groupName") program, "groupName", location, "coachId"
FROM "Lesson" WHERE btrim("groupName") <> ''
ORDER BY program, "groupName", date DESC, time DESC, id DESC;

UPDATE "Lesson" l SET "groupId"=g.id FROM "SwimGroup" g
WHERE l.program=g.program AND l."groupName"=g.name;

WITH latest AS (
  SELECT DISTINCT ON ("groupId") "groupId", id FROM "Lesson"
  WHERE "groupId" IS NOT NULL ORDER BY "groupId", date DESC, time DESC, id DESC
)
INSERT INTO "GroupMember" ("groupId","studentId")
SELECT l."groupId", b."studentId" FROM latest l JOIN "Booking" b ON l.id=b."lessonId"
WHERE b.status NOT IN ('moved','cancelled');

COMMIT;
