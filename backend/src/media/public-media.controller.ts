import { Controller, Get } from '@nestjs/common';
import { MediaService } from './media.service';

@Controller('public/media')
export class PublicMediaController {
  constructor(private readonly mediaService: MediaService) {}

  @Get('hero')
  async getPublicHero() {
    return this.mediaService.getPublicHero();
  }

  @Get('about')
  async getPublicAbout() {
    return this.mediaService.getPublicAbout();
  }

  @Get('gallery')
  async getPublicGallery() {
    return this.mediaService.getPublicGallery();
  }

  @Get('gallery/featured')
  async getPublicFeaturedGallery() {
    return this.mediaService.getPublicFeaturedGallery();
  }
}
