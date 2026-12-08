BEGIN;
ALTER TABLE "AdminAccount" DROP CONSTRAINT "account_role";
UPDATE "AdminAccount" SET "role" = 'student' WHERE "role" = 'guardian';
ALTER TABLE "AdminAccount" ADD CONSTRAINT "account_role" CHECK (
  "role" IN ('admin', 'coach', 'student') AND
  (("role" = 'coach') = ("coachId" IS NOT NULL))
);
COMMIT;
