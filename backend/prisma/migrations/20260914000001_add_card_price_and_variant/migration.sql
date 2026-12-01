-- DropIndex
DROP INDEX "Service_categoryId_name_key";

-- AlterTable
ALTER TABLE "Service" ADD COLUMN     "cardPrice" DECIMAL(10,2),
ADD COLUMN     "variantName" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Service_categoryId_name_variantName_key" ON "Service"("categoryId", "name", "variantName");
