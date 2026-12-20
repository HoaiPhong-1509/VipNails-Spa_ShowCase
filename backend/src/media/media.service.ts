import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Logger,
  ConflictException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { MediaUsage, Prisma } from '@prisma/client';
import * as fs from 'fs/promises';
import * as path from 'path';
import { randomUUID } from 'crypto';
import sharp from 'sharp';
import { UpdateMediaDto } from './dto/update-media.dto';
import { resolveUploadDir } from './upload-dir.util';

@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);
  private readonly uploadDir = resolveUploadDir();

  constructor(private readonly prisma: PrismaService) {}

  async uploadMedia(
    file: Express.Multer.File,
    usage: MediaUsage,
    altText?: string,
  ) {
    if (!file) {
      throw new BadRequestException('No file provided');
    }

    if (typeof fs.mkdir === 'function') {
      try {
        await fs.mkdir(this.uploadDir, { recursive: true });
      } catch (error: unknown) {
        this.logger.warn(
          `Failed to ensure upload directory '${this.uploadDir}': ${(error as Error).message}`,
        );
      }
    }

    // Disk space check (require at least 2GB free)
    try {
      const stat = await fs.statfs(this.uploadDir);
      const freeBytes = stat.bfree * stat.bsize;
      // Parse env var, default to 2048 MB
      const minFreeMbEnv = process.env.MEDIA_MIN_FREE_SPACE_MB;
      let minFreeMb = 2048; // Safe production default

      if (minFreeMbEnv) {
        const parsed = parseInt(minFreeMbEnv, 10);
        if (!isNaN(parsed) && parsed > 0) {
          minFreeMb = parsed;
        } else {
          this.logger.warn(
            `Invalid MEDIA_MIN_FREE_SPACE_MB value '${minFreeMbEnv}', falling back to default 2048 MB`,
          );
        }
      }

      const minFreeBytes = minFreeMb * 1024 * 1024;

      if (freeBytes < minFreeBytes) {
        throw new HttpException(
          'Media storage is temporarily unavailable because the server is low on disk space.',
          HttpStatus.INSUFFICIENT_STORAGE,
        );
      }
    } catch (error: unknown) {
      if (error instanceof HttpException) throw error;
      this.logger.warn(
        `Failed to check disk space: ${(error as Error).message}`,
      );
    }

    // MIME type validation
    const allowedMimeTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedMimeTypes.includes(file.mimetype)) {
      throw new BadRequestException(
        'Invalid file type. Only JPEG, PNG, and WebP are allowed.',
      );
    }

    // Size validation (handled mostly by multer interceptor limit, but double check)
    if (file.size > 10 * 1024 * 1024) {
      throw new BadRequestException('File is too large (max 10MB).');
    }

    let originalMetadata: sharp.Metadata;
    try {
      originalMetadata = await sharp(file.buffer).metadata();
    } catch (error: unknown) {
      const err = error as Error;
      this.logger.warn(`Failed to read image metadata: ${err.message}`);
      throw new BadRequestException('Invalid image content.');
    }

    if (!originalMetadata.width || !originalMetadata.height) {
      throw new BadRequestException('Could not extract image dimensions.');
    }

    let metadata: sharp.Metadata;
    let optimizedBuffer: Buffer;
    try {
      let sharpInstance = sharp(file.buffer);

      if (usage === MediaUsage.HERO) {
        // Automatically resize & smart-crop any valid image into the 16:9 full-screen Hero aspect ratio.
        // Cap at 2560x1440 without upscaling smaller uploads in either dimension.
        const HERO_MAX_WIDTH = 2560;
        const HERO_MAX_HEIGHT = 1440;
        const HERO_ASPECT_RATIO = 16 / 9;
        const boundedW = Math.min(HERO_MAX_WIDTH, originalMetadata.width);
        const boundedH = Math.min(HERO_MAX_HEIGHT, originalMetadata.height);

        let targetWidth: number;
        let targetHeight: number;
        if (boundedW / boundedH > HERO_ASPECT_RATIO) {
          targetHeight = Math.max(1, boundedH);
          targetWidth = Math.max(
            1,
            Math.round(targetHeight * HERO_ASPECT_RATIO),
          );
        } else {
          targetWidth = Math.max(1, boundedW);
          targetHeight = Math.max(
            1,
            Math.round(targetWidth / HERO_ASPECT_RATIO),
          );
        }

        sharpInstance = sharpInstance.resize({
          width: targetWidth,
          height: targetHeight,
          fit: 'cover',
          position: 'attention',
        });
      } else {
        // Standard gallery/about processing
        sharpInstance = sharpInstance.resize({
          width: 2400,
          height: 2400,
          fit: 'inside',
          withoutEnlargement: true,
        });
      }

      optimizedBuffer = await sharpInstance
        .webp({ quality: 80, effort: 4 })
        .toBuffer();

      metadata = await sharp(optimizedBuffer).metadata();
    } catch (error: unknown) {
      const err = error as Error;
      this.logger.warn(`Failed to process image: ${err.message}`);
      throw new BadRequestException('Invalid image content.');
    }

    if (!metadata.width || !metadata.height) {
      throw new BadRequestException(
        'Could not extract processed image dimensions.',
      );
    }

    // Generate unique filename
    const filename = `${randomUUID()}.webp`;
    const filePath = path.join(this.uploadDir, filename);

    try {
      // Write to filesystem
      await fs.writeFile(filePath, optimizedBuffer);
    } catch (error: unknown) {
      const err = error as Error;
      this.logger.error(`Failed to write file to filesystem: ${err.message}`);
      throw new BadRequestException('Failed to save file.');
    }

    try {
      const media = await this.prisma.$transaction(
        async (tx) => {
          if (usage === MediaUsage.GALLERY) {
            // Advisory lock to serialize gallery uploads safely
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('GALLERY_UPLOAD'))`;
            const count = await tx.mediaAsset.count({
              where: { usage: MediaUsage.GALLERY },
            });
            if (count >= 200) {
              throw new ConflictException(
                'Gallery has reached the maximum limit of 200 images. Please delete some images before adding new ones.',
              );
            }
          } else if (usage === MediaUsage.HERO) {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('HERO_UPLOAD'))`;
            await tx.mediaAsset.updateMany({
              where: { usage: MediaUsage.HERO, isActive: true },
              data: { isActive: false },
            });
          } else if (usage === MediaUsage.ABOUT) {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('ABOUT_UPLOAD'))`;
            await tx.mediaAsset.updateMany({
              where: { usage: MediaUsage.ABOUT, isActive: true },
              data: { isActive: false },
            });
          }

          return await tx.mediaAsset.create({
            data: {
              filename,
              originalFilename: file.originalname,
              mimeType: 'image/webp',
              size: optimizedBuffer.length,
              width: metadata.width,
              height: metadata.height,
              altText: altText || null,
              usage,
              isActive: true,
            },
          });
        },
        { maxWait: 10000, timeout: 10000 },
      );

      return media;
    } catch (error: unknown) {
      const err = error as Error;
      // Cleanup file if DB insertion fails
      this.logger.error(
        `Failed to insert media to DB, cleaning up file: ${err.message}`,
      );
      try {
        await fs.unlink(filePath);
      } catch (unlinkError: unknown) {
        const uErr = unlinkError as Error;
        this.logger.error(
          `Failed to delete orphaned file ${filePath}: ${uErr.message}`,
        );
      }
      if (error instanceof ConflictException) throw error;
      throw new BadRequestException('Failed to save media metadata.');
    }
  }

  async getAdminMedia() {
    return this.prisma.mediaAsset.findMany({
      orderBy: { createdAt: 'desc' },
    });
  }

  async updateMedia(id: string, updateDto: UpdateMediaDto) {
    return this.prisma.$transaction(
      async (tx) => {
        const existing = await tx.mediaAsset.findUnique({ where: { id } });
        if (!existing) {
          throw new NotFoundException('Media not found');
        }

        const data: Prisma.MediaAssetUpdateInput = { ...updateDto };

        // Unhiding any hidden asset moves it into Gallery (non-gallery assets do not share active Hero/About slots)
        if (updateDto.isActive === true && !existing.isActive) {
          if (existing.usage !== MediaUsage.GALLERY) {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('GALLERY_UPLOAD'))`;
            const count = await tx.mediaAsset.count({
              where: { usage: MediaUsage.GALLERY },
            });
            if (count >= 200) {
              throw new ConflictException(
                'Gallery has reached the maximum limit of 200 images. Please delete some images before adding new ones.',
              );
            }
          }
          data.usage = MediaUsage.GALLERY;
          data.isActive = true;
          if (updateDto.isFeatured !== true) {
            data.isFeatured = false;
          }
        }

        // Hiding an asset clears its Homepage featured flag so hidden cards never retain a Homepage chip
        if (updateDto.isActive === false) {
          data.isFeatured = false;
        }

        // Featuring a Homepage image replaces (hides and un-features) the oldest slot if 3 are already active
        if (updateDto.isFeatured === true) {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('HOMEPAGE_FEATURED'))`;
          const currentFeatured = await tx.mediaAsset.findMany({
            where: {
              usage: MediaUsage.GALLERY,
              isActive: true,
              isFeatured: true,
              id: { not: id },
            },
            orderBy: [{ updatedAt: 'asc' }, { createdAt: 'asc' }],
            select: { id: true },
          });

          if (currentFeatured.length >= 3) {
            const overflowIds = currentFeatured
              .slice(0, currentFeatured.length - 2)
              .map((item) => item.id);
            await tx.mediaAsset.updateMany({
              where: { id: { in: overflowIds } },
              data: { isFeatured: false, isActive: false },
            });
          }

          data.isFeatured = true;
          if (updateDto.isActive !== false) {
            data.isActive = true;
          }
        }

        return tx.mediaAsset.update({
          where: { id },
          data,
        });
      },
      { maxWait: 10000, timeout: 10000 },
    );
  }

  async setHero(id: string) {
    const heroMedia = await this.prisma.mediaAsset.findUnique({
      where: { id },
    });

    if (!heroMedia || heroMedia.usage !== MediaUsage.HERO) {
      throw new NotFoundException('Hero media not found or invalid usage type');
    }

    // Use transaction to swap active hero
    return this.prisma.$transaction(async (tx) => {
      await tx.mediaAsset.updateMany({
        where: { usage: MediaUsage.HERO, isActive: true },
        data: { isActive: false },
      });

      return tx.mediaAsset.update({
        where: { id },
        data: { isActive: true },
      });
    });
  }

  async setAbout(id: string) {
    const aboutMedia = await this.prisma.mediaAsset.findUnique({
      where: { id },
    });

    if (!aboutMedia || aboutMedia.usage !== MediaUsage.ABOUT) {
      throw new NotFoundException(
        'About media not found or invalid usage type',
      );
    }

    // Use transaction to swap active about image
    return this.prisma.$transaction(async (tx) => {
      await tx.mediaAsset.updateMany({
        where: { usage: MediaUsage.ABOUT, isActive: true },
        data: { isActive: false },
      });

      return tx.mediaAsset.update({
        where: { id },
        data: { isActive: true },
      });
    });
  }

  async deleteMedia(id: string) {
    const media = await this.prisma.mediaAsset.findUnique({
      where: { id },
    });

    if (!media) {
      throw new NotFoundException('Media not found');
    }

    if (media.usage === MediaUsage.HERO && media.isActive) {
      throw new BadRequestException(
        'Cannot delete the currently active Hero image. Please set another Hero first.',
      );
    }

    if (media.usage === MediaUsage.ABOUT && media.isActive) {
      throw new BadRequestException(
        'Cannot delete the currently active About image. Please set another About image first.',
      );
    }

    // Delete DB record first
    await this.prisma.mediaAsset.delete({
      where: { id },
    });

    // Then delete file
    const filePath = path.join(this.uploadDir, media.filename);
    try {
      await fs.unlink(filePath);
    } catch (error: unknown) {
      const err = error as Error;
      this.logger.error(
        `Failed to delete physical file ${filePath} for deleted media ${id}: ${err.message}`,
      );
      // Do not throw to client if the DB delete succeeded, as it's already gone from app perspective,
      // but we logged the orphaned file error.
    }

    return { success: true };
  }

  async getPublicHero() {
    return this.prisma.mediaAsset.findFirst({
      where: { usage: MediaUsage.HERO, isActive: true },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        filename: true,
        altText: true,
        width: true,
        height: true,
      },
    });
  }

  async getPublicAbout() {
    return this.prisma.mediaAsset.findFirst({
      where: { usage: MediaUsage.ABOUT, isActive: true },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        filename: true,
        altText: true,
        width: true,
        height: true,
      },
    });
  }

  async getPublicGallery() {
    return this.prisma.mediaAsset.findMany({
      where: { usage: MediaUsage.GALLERY, isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        filename: true,
        altText: true,
        width: true,
        height: true,
        sortOrder: true,
      },
    });
  }

  async getPublicFeaturedGallery() {
    return this.prisma.mediaAsset.findMany({
      where: { usage: MediaUsage.GALLERY, isActive: true, isFeatured: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      take: 3,
      select: {
        id: true,
        filename: true,
        altText: true,
        width: true,
        height: true,
        sortOrder: true,
      },
    });
  }
}
