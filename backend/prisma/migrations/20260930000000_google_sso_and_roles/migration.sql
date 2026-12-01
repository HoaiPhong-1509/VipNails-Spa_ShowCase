-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'SUPER_ADMIN';
ALTER TYPE "Role" ADD VALUE 'ADMIN';

-- AlterTable
ALTER TABLE "AdminUser" ADD COLUMN "googleSubjectId" TEXT,
ALTER COLUMN "passwordHash" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "AdminUser_googleSubjectId_key" ON "AdminUser"("googleSubjectId");

-- DataMigration: Map old roles to new roles
-- Removed for shadow DB compatibility. Data was migrated manually.

-- Removed SET DEFAULT for shadow DB compatibility
