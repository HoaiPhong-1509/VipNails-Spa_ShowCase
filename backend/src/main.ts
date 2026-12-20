import './load-env';
import express, { Request, Response, NextFunction } from 'express';
import * as fs from 'fs';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import * as cookieParserPkg from 'cookie-parser';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { validateAppOrigin } from './common/guards/csrf.guard';
import { resolveUploadDir } from './media/upload-dir.util';

const cookieParser = cookieParserPkg.default || cookieParserPkg;

async function bootstrap() {
  validateAppOrigin(process.env.APP_ORIGIN, process.env.NODE_ENV);

  const app = await NestFactory.create(AppModule);

  app.enableShutdownHooks();

  app.setGlobalPrefix('api');

  (
    app.getHttpAdapter().getInstance() as {
      set: (k: string, v: number) => void;
    }
  ).set('trust proxy', 1);

  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader(
      'Strict-Transport-Security',
      'max-age=31536000; includeSubDomains',
    );
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  const uploadDir = resolveUploadDir();
  try {
    fs.mkdirSync(uploadDir, { recursive: true });
  } catch (error: unknown) {
    console.warn(
      `Failed to ensure upload directory '${uploadDir}': ${(error as Error).message}`,
    );
  }
  app.use('/media', express.static(uploadDir));

  app.use(cookieParser());

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  if (process.env.SWAGGER_ENABLED === 'true') {
    const config = new DocumentBuilder()
      .setTitle('VIP NAILS & SPA API')
      .setDescription('Backend REST API for VIP NAILS & SPA')
      .setVersion('1.0')
      .addCookieAuth('vip_admin_session')
      .build();
    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document);
  }

  await app.listen(process.env.PORT || 3001);
}
bootstrap().catch((err) => {
  console.error('Error during bootstrap', err);
  process.exit(1);
});
