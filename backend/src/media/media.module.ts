import { Module } from '@nestjs/common';
import { MediaService } from './media.service';
import { AdminMediaController } from './admin-media.controller';
import { PublicMediaController } from './public-media.controller';

@Module({
  controllers: [AdminMediaController, PublicMediaController],
  providers: [MediaService],
  exports: [MediaService],
})
export class MediaModule {}
