-- A legacy member list may contain only a student's name.
ALTER TABLE "Student"
  ALTER COLUMN "kind" DROP NOT NULL,
  ALTER COLUMN "birthPlace" DROP NOT NULL,
  ALTER COLUMN "birthDate" DROP NOT NULL,
  ALTER COLUMN "contactId" DROP NOT NULL;

CREATE TABLE "StudentImportInfo" (
  "studentId" INTEGER PRIMARY KEY REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "requestKey" UUID NOT NULL,
  "rowNumber" INTEGER NOT NULL,
  "program" TEXT,
  "groupName" TEXT,
  "trainingDay" TEXT,
  "coach" TEXT,
  "membership" TEXT
);

CREATE UNIQUE INDEX "StudentImportInfo_requestKey_rowNumber_key"
  ON "StudentImportInfo"("requestKey", "rowNumber");
