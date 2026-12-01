-- AlterTable
ALTER TABLE "Plan" ADD COLUMN     "description" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "duration" INTEGER,
ADD COLUMN     "enabled" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "Pass" ADD COLUMN     "requestKey" TEXT;

-- AlterTable
ALTER TABLE "Lesson" ADD COLUMN     "coachAttendance" TEXT NOT NULL DEFAULT 'scheduled',
ADD COLUMN     "duration" INTEGER NOT NULL DEFAULT 60,
ADD COLUMN     "groupName" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "location" TEXT NOT NULL DEFAULT 'Kolam Renang Singampon',
ADD COLUMN     "material" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "notes" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "reportVersion" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "progress" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "Coach" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "qualification" TEXT NOT NULL DEFAULT '',
    "license" TEXT NOT NULL DEFAULT '',
    "specialties" TEXT NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Coach_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClubSettings" (
    "id" INTEGER NOT NULL,
    "name" TEXT NOT NULL DEFAULT 'Fun Swimming Course',
    "location" TEXT NOT NULL DEFAULT 'Kolam Renang Singampon',
    "reminderDays" INTEGER NOT NULL DEFAULT 7,
    "color" TEXT NOT NULL DEFAULT '#3559cc',

    CONSTRAINT "ClubSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invoice" (
    "id" SERIAL NOT NULL,
    "passId" INTEGER NOT NULL,
    "amount" INTEGER NOT NULL,
    "issued" TEXT NOT NULL,
    "due" TEXT NOT NULL,
    "cancelled" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" SERIAL NOT NULL,
    "invoiceId" INTEGER NOT NULL,
    "amount" INTEGER NOT NULL,
    "date" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "reference" TEXT NOT NULL DEFAULT '',
    "requestKey" TEXT NOT NULL,
    "voidReason" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Coach_name_key" ON "Coach"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_passId_key" ON "Invoice"("passId");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_requestKey_key" ON "Payment"("requestKey");

-- CreateIndex
CREATE INDEX "Payment_invoiceId_idx" ON "Payment"("invoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "Pass_requestKey_key" ON "Pass"("requestKey");

-- AddForeignKey
INSERT INTO "Coach" ("name") SELECT DISTINCT "coach" FROM "Lesson";
INSERT INTO "ClubSettings" ("id") VALUES (1);
UPDATE "Plan" SET "duration" = CASE "program"
 WHEN 'Privat Gold' THEN 60 WHEN 'Privat Silver' THEN 75 WHEN 'Privat Bronze' THEN 75
 WHEN 'Grup Anak' THEN 90 WHEN 'Grup Dewasa' THEN 90 WHEN 'Aquanatal' THEN 45
 WHEN 'Ekstrakurikuler' THEN 60 ELSE NULL END;
ALTER TABLE "Invoice" ADD CHECK ("amount" >= 0 AND "due" >= "issued");
ALTER TABLE "Payment" ADD CHECK ("amount" > 0);

ALTER TABLE "Lesson" ADD CONSTRAINT "Lesson_coach_fkey" FOREIGN KEY ("coach") REFERENCES "Coach"("name") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_passId_fkey" FOREIGN KEY ("passId") REFERENCES "Pass"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
