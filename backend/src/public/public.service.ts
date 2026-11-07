import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PublicService {
  constructor(private prisma: PrismaService) {}

  async getBusinessInfo() {
    const settings = await this.prisma.businessSettings.findFirst();
    const hours = await this.prisma.businessHour.findMany({
      orderBy: { dayOfWeek: 'asc' },
    });
    return {
      settings,
      hours,
    };
  }

  async getServices() {
    return this.prisma.serviceCategory.findMany({
      where: { isActive: true },
      orderBy: { orderIndex: 'asc' },
      include: {
        services: {
          where: { isActive: true },
          orderBy: { orderIndex: 'asc' },
        },
      },
    });
  }
}
