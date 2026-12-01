import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  ParseEnumPipe,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { FileInterceptor } from '@nestjs/platform-express';
import { MediaService } from './media.service';
import { AdminAuthGuard } from '../auth/guards/admin-auth.guard';
import { MediaUsage } from '@prisma/client';
import { UpdateMediaDto } from './dto/update-media.dto';
import { memoryStorage } from 'multer';

@UseGuards(AdminAuthGuard)
@Controller('admin/media')
export class AdminMediaController {
  constructor(private readonly mediaService: MediaService) {}

  @Get()
  async getAdminMedia() {
    return this.mediaService.getAdminMedia();
  }

  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: {
        fileSize: 10 * 1024 * 1024, // 10MB
      },
    }),
  )
  @Throttle({ default: { limit: 10, ttl: 600000 } }) // 10 requests per 10 minutes
  async uploadMedia(
    @UploadedFile() file: Express.Multer.File,
    @Body('usage', new ParseEnumPipe(MediaUsage)) usage: MediaUsage,
    @Body('altText') altText?: string,
  ) {
    return this.mediaService.uploadMedia(file, usage, altText);
  }

  @Patch(':id')
  async updateMedia(
    @Param('id') id: string,
    @Body() updateDto: UpdateMediaDto,
  ) {
    return this.mediaService.updateMedia(id, updateDto);
  }

  @Patch(':id/hero')
  async setHero(@Param('id') id: string) {
    return this.mediaService.setHero(id);
  }

  @Patch(':id/about')
  async setAbout(@Param('id') id: string) {
    return this.mediaService.setAbout(id);
  }

  @Delete(':id')
  async deleteMedia(@Param('id') id: string) {
    return this.mediaService.deleteMedia(id);
  }
}
