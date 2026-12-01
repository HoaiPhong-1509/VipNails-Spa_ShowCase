import { Test, TestingModule } from '@nestjs/testing';
import { MediaService } from './media.service';
import { PrismaService } from '../prisma/prisma.service';
import { BadRequestException } from '@nestjs/common';
import { MediaUsage } from '@prisma/client';
import * as fs from 'fs/promises';

import { HttpException } from '@nestjs/common';

jest.mock('fs/promises', () => ({
  statfs: jest.fn(),
  writeFile: jest.fn(),
  unlink: jest.fn(),
  mkdir: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('sharp', () => {
  return jest.fn().mockImplementation(() => ({
    resize: jest.fn().mockReturnThis(),
    webp: jest.fn().mockReturnThis(),
    toBuffer: jest.fn().mockResolvedValue(Buffer.from('fake-optimized-buffer')),
    metadata: jest.fn().mockResolvedValue({
      width: 800,
      height: 600,
      format: 'jpeg',
    }),
  }));
});

describe('MediaService', () => {
  let service: MediaService;
  let prisma: PrismaService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MediaService,
        {
          provide: PrismaService,
          useValue: {
            mediaAsset: {
              create: jest.fn(),
              findMany: jest.fn(),
              findUnique: jest.fn(),
              update: jest.fn(),
              delete: jest.fn(),
              count: jest.fn().mockResolvedValue(0),
            },
            $executeRaw: jest.fn().mockResolvedValue(1),
            $transaction: jest.fn(
              <T>(callback: (tx: typeof prisma) => Promise<T>) =>
                callback(prisma),
            ),
          },
        },
      ],
    }).compile();

    service = module.get<MediaService>(MediaService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('uploadMedia', () => {
    const mockFile: Express.Multer.File = {
      fieldname: 'file',
      originalname: 'test.jpg',
      encoding: '7bit',
      mimetype: 'image/jpeg',
      size: 1024,
      buffer: Buffer.from('fake-image-data'),
      stream: null as unknown as import('stream').Readable,
      destination: '',
      filename: '',
      path: '',
    };

    beforeEach(() => {
      // Default to 10GB free space
      (fs.statfs as jest.Mock).mockResolvedValue({
        bfree: 10 * 1024 * 1024 * 1024,
        bsize: 1,
      });
      process.env.MEDIA_MIN_FREE_SPACE_MB = '';
    });

    it('should reject invalid file types', async () => {
      const invalidFile = { ...mockFile, mimetype: 'image/svg+xml' };
      await expect(
        service.uploadMedia(invalidFile, MediaUsage.GALLERY),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject oversized files', async () => {
      const largeFile = { ...mockFile, size: 20 * 1024 * 1024 }; // 20MB
      await expect(
        service.uploadMedia(largeFile, MediaUsage.GALLERY),
      ).rejects.toThrow(BadRequestException);
    });

    it('should upload a valid file and create db record', async () => {
      (fs.writeFile as jest.Mock).mockResolvedValue(undefined);
      (prisma.mediaAsset.create as jest.Mock).mockResolvedValue({ id: '123' });

      const result = await service.uploadMedia(mockFile, MediaUsage.GALLERY);
      expect(result).toEqual({ id: '123' });
      expect(fs.writeFile).toHaveBeenCalled();
      expect(
        (prisma.mediaAsset as unknown as { create: jest.Mock }).create,
      ).toHaveBeenCalled();
    });

    it('should clean up orphaned file if DB insertion fails', async () => {
      (fs.writeFile as jest.Mock).mockResolvedValue(undefined);
      (fs.unlink as jest.Mock).mockResolvedValue(undefined);
      (prisma.mediaAsset.create as jest.Mock).mockRejectedValue(
        new Error('DB Error'),
      );

      await expect(
        service.uploadMedia(mockFile, MediaUsage.GALLERY),
      ).rejects.toThrow(BadRequestException);
      expect(fs.writeFile).toHaveBeenCalled();
      expect(fs.unlink).toHaveBeenCalled(); // verified cleanup
    });

    it('should allow upload when free space is sufficient based on default config (2GB)', async () => {
      (fs.statfs as jest.Mock).mockResolvedValue({
        bfree: 3 * 1024 * 1024 * 1024, // 3GB free
        bsize: 1,
      });
      (fs.writeFile as jest.Mock).mockResolvedValue(undefined);
      (prisma.mediaAsset.create as jest.Mock).mockResolvedValue({ id: '123' });
      await expect(
        service.uploadMedia(mockFile, MediaUsage.GALLERY),
      ).resolves.toEqual({ id: '123' });
    });

    it('should reject upload when free space is below default 2048 MB', async () => {
      (fs.statfs as jest.Mock).mockResolvedValue({
        bfree: 1024 * 1024 * 1024, // 1GB free
        bsize: 1,
      });
      await expect(
        service.uploadMedia(mockFile, MediaUsage.GALLERY),
      ).rejects.toThrow(HttpException);
    });

    it('should use MEDIA_MIN_FREE_SPACE_MB env var if valid', async () => {
      process.env.MEDIA_MIN_FREE_SPACE_MB = '50';
      (fs.statfs as jest.Mock).mockResolvedValue({
        bfree: 100 * 1024 * 1024, // 100MB free
        bsize: 1,
      });
      (fs.writeFile as jest.Mock).mockResolvedValue(undefined);
      (prisma.mediaAsset.create as jest.Mock).mockResolvedValue({ id: '123' });
      await expect(
        service.uploadMedia(mockFile, MediaUsage.GALLERY),
      ).resolves.toEqual({ id: '123' });
    });

    it('should fallback to 2048 MB if MEDIA_MIN_FREE_SPACE_MB is invalid', async () => {
      process.env.MEDIA_MIN_FREE_SPACE_MB = 'invalid_number';
      (fs.statfs as jest.Mock).mockResolvedValue({
        bfree: 1024 * 1024 * 1024, // 1GB free (fails default 2GB)
        bsize: 1,
      });
      await expect(
        service.uploadMedia(mockFile, MediaUsage.GALLERY),
      ).rejects.toThrow(HttpException);
    });
  });

  describe('deleteMedia', () => {
    it('should prevent deletion of an active HERO', async () => {
      (prisma.mediaAsset.findUnique as jest.Mock).mockResolvedValue({
        id: '1',
        usage: MediaUsage.HERO,
        isActive: true,
      });

      await expect(service.deleteMedia('1')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should delete a valid media asset', async () => {
      (prisma.mediaAsset.findUnique as jest.Mock).mockResolvedValue({
        id: '1',
        usage: MediaUsage.GALLERY,
        isActive: true,
        filename: 'test.jpg',
      });
      (fs.unlink as jest.Mock).mockResolvedValue(undefined);

      await service.deleteMedia('1');
      expect(
        (prisma.mediaAsset as unknown as { delete: jest.Mock }).delete,
      ).toHaveBeenCalledWith({
        where: { id: '1' },
      });
      expect(fs.unlink).toHaveBeenCalled();
    });
  });
});
