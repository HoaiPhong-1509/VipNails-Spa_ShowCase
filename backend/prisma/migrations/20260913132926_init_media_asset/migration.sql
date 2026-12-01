-- CreateEnum
CREATE TYPE "MediaUsage" AS ENUM ('HERO', 'GALLERY');

-- CreateTable
CREATE TABLE "MediaAsset" (
    "id" UUID NOT NULL,
    "filename" TEXT NOT NULL,
    "originalFilename" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "altText" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "usage" "MediaUsage" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MediaAsset_filename_key" ON "MediaAsset"("filename");

-- CreateIndex
CREATE INDEX "MediaAsset_usage_idx" ON "MediaAsset"("usage");

-- CreateIndex
CREATE INDEX "MediaAsset_isActive_idx" ON "MediaAsset"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "MediaAsset_active_hero_key" ON "MediaAsset"("usage") WHERE "usage" = 'HERO' AND "isActive" = true;

