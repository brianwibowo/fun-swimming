-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "AdminSession" (
    "digest" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdminSession_pkey" PRIMARY KEY ("digest")
);

-- CreateTable
CREATE TABLE "Contact" (
    "id" SERIAL NOT NULL,
    "phone" TEXT NOT NULL,

    CONSTRAINT "Contact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Student" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "birthPlace" TEXT NOT NULL,
    "birthDate" TEXT NOT NULL,
    "guardian" TEXT,
    "address" TEXT,
    "contactId" INTEGER NOT NULL,
    "answers" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Student_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Plan" (
    "id" SERIAL NOT NULL,
    "program" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "credits" INTEGER NOT NULL,
    "days" INTEGER,
    "price" INTEGER NOT NULL,
    "capacity" INTEGER NOT NULL,

    CONSTRAINT "Plan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Pass" (
    "id" SERIAL NOT NULL,
    "studentId" INTEGER NOT NULL,
    "program" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "credits" INTEGER NOT NULL,
    "remaining" INTEGER NOT NULL,
    "price" INTEGER NOT NULL,
    "start" TEXT NOT NULL,
    "end" TEXT,

    CONSTRAINT "Pass_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Lesson" (
    "id" SERIAL NOT NULL,
    "program" TEXT NOT NULL,
    "coach" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "time" TEXT NOT NULL,
    "capacity" INTEGER NOT NULL,

    CONSTRAINT "Lesson_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Booking" (
    "id" SERIAL NOT NULL,
    "lessonId" INTEGER NOT NULL,
    "studentId" INTEGER NOT NULL,
    "passId" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'scheduled',
    "charged" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Change" (
    "id" SERIAL NOT NULL,
    "bookingId" INTEGER NOT NULL,
    "before" TEXT NOT NULL,
    "after" TEXT NOT NULL,
    "delta" INTEGER NOT NULL,
    "balance" INTEGER NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Change_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Contact_phone_key" ON "Contact"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "Plan_name_key" ON "Plan"("name");

-- CreateIndex
CREATE INDEX "Pass_studentId_idx" ON "Pass"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "Lesson_coach_date_time_key" ON "Lesson"("coach", "date", "time");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_lessonId_studentId_key" ON "Booking"("lessonId", "studentId");

-- AddForeignKey
ALTER TABLE "Student" ADD CONSTRAINT "Student_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pass" ADD CONSTRAINT "Pass_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_passId_fkey" FOREIGN KEY ("passId") REFERENCES "Pass"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Change" ADD CONSTRAINT "Change_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Pass" ADD CHECK ("remaining" >= 0 AND "remaining" <= "credits");
INSERT INTO "Plan" ("program","name","credits","days","price","capacity") VALUES
('Baby Swim','Baby Swim · Trial',1,NULL,125000,1),
('Baby Swim','Baby Swim · 4 sesi',4,NULL,400000,1),
('Privat Gold','Privat Gold',4,35,400000,1),
('Privat Silver','Privat Silver',4,35,600000,2),
('Privat Bronze','Privat Bronze',4,35,800000,3),
('Grup Anak','Kelas Grup Anak',4,35,200000,5),
('Grup Dewasa','Kelas Grup Dewasa',4,35,200000,6),
('Hydrotherapy Neurologi','Hydrotherapy Neurologi · Kunjungan',1,NULL,125000,1),
('Hydrotherapy Neurologi','Hydrotherapy Neurologi · 4 sesi',4,NULL,400000,1),
('Hydrotherapy ABK','Hydrotherapy ABK · Trial',1,NULL,175000,1),
('Hydrotherapy ABK','Hydrotherapy ABK · 4 sesi',4,NULL,600000,1),
('Hydrotherapy ABK','Hydrotherapy ABK · 8 sesi',8,NULL,1000000,1),
('Aquanatal','Aquanatal · Kunjungan',1,NULL,150000,1),
('Aquanatal','Aquanatal · 4 sesi',4,NULL,500000,1),
('Ekstrakurikuler','Ekstrakurikuler · 1 sesi',1,NULL,300000,20);
