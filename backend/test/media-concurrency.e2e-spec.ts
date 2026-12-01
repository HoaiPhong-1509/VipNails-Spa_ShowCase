import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { Server } from 'http';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { MediaUsage } from '@prisma/client';
import { AdminAuthGuard } from '../src/auth/guards/admin-auth.guard';
import { CanActivate } from '@nestjs/common';
import { assertSafeTestDatabaseUrl } from './helpers/test-database-guard';

jest.mock('fs/promises', () => ({
  statfs: jest.fn().mockResolvedValue({ bfree: 10000000, bsize: 1024 }),
  writeFile: jest.fn().mockResolvedValue(undefined),
  unlink: jest.fn().mockResolvedValue(undefined),
}));

class MockAuthGuard implements CanActivate {
  canActivate(): boolean {
    return true; // Always allow in this test
  }
}

const validJpegBuffer = Buffer.from(
  'ffd8ffe000104a46494600010101006000600000ffe100164578696600004d4d002a00000008000000000000ffdb00430001010101010101010101010101010101010101010101010101010101010101010101010101010101010101010101010101010101010101010101010101010101ffc0000b080001000101011100ffc4001f0000010501010101010100000000000000000102030405060708090a0bffc400b5100002010303020403050504040000017d01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9faffda0008010100003f00fdd007ffffd9',
  'hex',
);

describe('Media Upload Concurrency & Limits (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const testAppOrigin = 'http://localhost';

  beforeAll(async () => {
    // Fail-closed: Enforce isolated test database before bootstrap
    assertSafeTestDatabaseUrl(
      process.env.DATABASE_URL,
      'media-concurrency.e2e-spec',
    );

    process.env.APP_ORIGIN = testAppOrigin;

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideGuard(AdminAuthGuard)
      .useClass(MockAuthGuard)
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();

    prisma = app.get<PrismaService>(PrismaService);

    // Clean up
    await prisma.mediaAsset.deleteMany({});
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  it('Should strictly limit gallery uploads to exactly 200 under concurrency', async () => {
    // Seed 198 images
    const seeds = [];
    for (let i = 0; i < 198; i++) {
      seeds.push({
        filename: `seed-${i}.jpg`,
        originalFilename: `seed-${i}.jpg`,
        mimeType: 'image/jpeg',
        size: 1024,
        width: 100,
        height: 100,
        usage: MediaUsage.GALLERY,
        isActive: true,
      });
    }
    await prisma.mediaAsset.createMany({ data: seeds });

    // Now we have 198 images. We will fire 5 concurrent uploads.
    // Only 2 should succeed.
    const uploadPromises = [];
    for (let i = 0; i < 5; i++) {
      uploadPromises.push(
        request(app.getHttpServer() as Server)
          .post('/api/admin/media')
          .set('Origin', testAppOrigin)
          .attach('file', validJpegBuffer, 'test.jpg')
          .field('usage', MediaUsage.GALLERY),
      );
    }

    const responses = await Promise.all(uploadPromises);

    let successCount = 0;
    let conflictCount = 0;

    for (const res of responses) {
      if (res.status === 201) successCount++;
      if (res.status === 409) conflictCount++;
    }

    const finalCount = await prisma.mediaAsset.count({
      where: { usage: MediaUsage.GALLERY },
    });

    // Check that we didn't exceed 200, wait, CsrfGuard might return 403. Let's log if it's 403.
    if (successCount === 0 && conflictCount === 0) {
      console.log(
        'Statuses:',
        responses.map((r) => r.status),
      );
    }

    expect(finalCount).toBe(200);
    expect(successCount).toBe(2);
    expect(conflictCount).toBe(3);
  });
});
