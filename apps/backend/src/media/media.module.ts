import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MediaController } from './media.controller';
import { ImageController } from './image.controller';
import { VideoController } from './video.controller';
import { MediaService } from './media.service';
import { Site } from '../entities/site.entity';
import { Image } from '../entities/image.entity';
import { Video } from '../entities/video.entity';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [TypeOrmModule.forFeature([Site, Image, Video]), UsersModule],
  controllers: [MediaController, ImageController, VideoController],
  providers: [MediaService],
  exports: [MediaService],
})
export class MediaModule {}
