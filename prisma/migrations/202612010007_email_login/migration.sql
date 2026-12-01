BEGIN;
ALTER TABLE "AdminAccount" RENAME COLUMN "username" TO "email";
ALTER TABLE "AdminAccount" RENAME CONSTRAINT "AdminAccount_username_key" TO "AdminAccount_email_key";

-- Old accounts have no contact email. Preserve their IDs, passwords and profile links.
UPDATE "AdminAccount"
SET "email" = CASE
  WHEN "email" ~ '^[a-z0-9][a-z0-9._-]*[a-z0-9]$' AND position('..' in "email") = 0
    THEN "email" || '@funswim.test'
  ELSE 'akun-' || id || '@legacy.funswim.test'
END;
COMMIT;
