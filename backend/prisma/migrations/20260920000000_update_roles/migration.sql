-- Safely alter the enum by recreating it and casting the data
ALTER TYPE "Role" RENAME TO "Role_old";
CREATE TYPE "Role" AS ENUM ('OWNER', 'DEVELOPER');

ALTER TABLE "AdminUser" ALTER COLUMN "role" DROP DEFAULT;

ALTER TABLE "AdminUser" ALTER COLUMN "role" TYPE "Role" USING (
  CASE 
    WHEN "role"::text = 'ADMIN' THEN 'OWNER'::"Role"
    ELSE "role"::text::"Role" 
  END
);

DROP TYPE "Role_old";

ALTER TABLE "AdminUser" ALTER COLUMN "role" SET DEFAULT 'OWNER';
