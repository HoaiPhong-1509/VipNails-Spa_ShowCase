-- CreateEnum
CREATE TYPE "PriceType" AS ENUM ('FIXED', 'STARTING_AT', 'VARIES');

-- AlterTable
ALTER TABLE "Service" ADD COLUMN     "priceType" "PriceType" NOT NULL DEFAULT 'FIXED',
ALTER COLUMN "durationMinutes" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "Service_categoryId_name_key" ON "Service"("categoryId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceCategory_name_key" ON "ServiceCategory"("name");

