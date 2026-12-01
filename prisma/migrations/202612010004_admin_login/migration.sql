CREATE TABLE "AdminAccount" (
  "id" INTEGER PRIMARY KEY,
  "username" TEXT NOT NULL UNIQUE,
  "passwordHash" TEXT,
  "recoveryDigest" TEXT,
  "recoveryUntil" TIMESTAMP(3)
);
INSERT INTO "AdminAccount" ("id", "username") VALUES (1, 'admin');
ALTER TABLE "AdminSession" ADD COLUMN "adminId" INTEGER NOT NULL DEFAULT 1 REFERENCES "AdminAccount"("id");
