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
import { MediaUsage } from '@prisma/client';
import * as fs from 'fs/promises';
import * as path from 'path';
import { randomUUID } from 'crypto';
import sharp from 'sharp';
import { UpdateMediaDto } from './dto/update-media.dto';

@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);
  private readonly uploadDir = path.resolve(
    process.cwd(),
    process.env.UPLOAD_DIR ||
      (process.platform === 'win32' ? '../uploads' : '/app/uploads'),
  );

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
      } catch {
        // directory might already exist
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

    // Hero specific validation
    if (usage === MediaUsage.HERO) {
      const { width, height } = originalMetadata;
      if (width < 1920 || height < 1080) {
        throw new BadRequestException(
          'Hero image must be at least 1920 × 1080 px. Recommended size is 2560 × 1440 px.',
        );
      }

      const ratio = width / height;
      const targetRatio = 16 / 9;
      // Allow very slight rounding tolerance (0.01)
      if (Math.abs(ratio - targetRatio) > 0.01) {
        throw new BadRequestException(
          `Invalid aspect ratio. Hero requires 16:9. (Uploaded: ${width} × ${height} px)`,
        );
      }
    }

    let metadata: sharp.Metadata;
    let optimizedBuffer: Buffer;
    try {
      let sharpInstance = sharp(file.buffer);

      if (usage === MediaUsage.HERO) {
        // Safe downscale for 16:9 hero image
        sharpInstance = sharpInstance.resize({
          width: 2560,
          height: 1440,
          fit: 'inside',
          withoutEnlargement: true,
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
              isActive: usage === MediaUsage.GALLERY ? true : false,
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
    if (updateDto.isFeatured === true) {
      const featuredCount = await this.prisma.mediaAsset.count({
        where: { usage: MediaUsage.GALLERY, isFeatured: true, id: { not: id } },
      });
      if (featuredCount >= 3) {
        throw new BadRequestException(
          'Maximum of 3 featured gallery images allowed. Please un-feature an existing image first.',
        );
      }
    }

    try {
      return await this.prisma.mediaAsset.update({
        where: { id },
        data: updateDto,
      });
    } catch {
      throw new NotFoundException('Media not found');
    }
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
