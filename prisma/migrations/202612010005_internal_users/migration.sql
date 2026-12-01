CREATE SEQUENCE "AdminAccount_id_seq" OWNED BY "AdminAccount"."id";
SELECT setval('"AdminAccount_id_seq"', (SELECT MAX("id") FROM "AdminAccount"));
ALTER TABLE "AdminAccount"
  ALTER COLUMN "id" SET DEFAULT nextval('"AdminAccount_id_seq"'),
  ADD COLUMN "name" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true;
UPDATE "AdminAccount" SET "name" = 'Admin FSC' WHERE "id" = 1;
CREATE INDEX "AdminSession_adminId_idx" ON "AdminSession"("adminId");
