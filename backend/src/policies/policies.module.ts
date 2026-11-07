import { Module } from '@nestjs/common';
import { PoliciesService } from './policies.service';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  providers: [PoliciesService],
  exports: [PoliciesService],
})
export class PoliciesModule {}
