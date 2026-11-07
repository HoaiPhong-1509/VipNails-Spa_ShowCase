import {
  Injectable,
  NotFoundException,
  BadRequestException,
  InternalServerErrorException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateBusinessSettingsDto } from './dto/update-business-settings.dto';
import { UpdateBusinessHoursDto } from './dto/update-business-hours.dto';
import { DayOfWeek, Prisma } from '@prisma/client';

@Injectable()
export class BusinessSettingsService {
  constructor(private prisma: PrismaService) {}

  async getBusinessSettings() {
    const settings = await this.prisma.businessSettings.findFirst();
    if (!settings) {
      throw new NotFoundException('Business settings not initialized.');
    }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { isSingleton, ...safeSettings } = settings;
    return safeSettings;
  }

  async updateBusinessSettings(dto: UpdateBusinessSettingsDto) {
    const existing = await this.prisma.businessSettings.findFirst();

    if (!existing) {
      if (!dto.businessName || !dto.timezone) {
        throw new BadRequestException(
          'businessName and timezone are required for initial setup.',
        );
      }
      try {
        const newSettings = await this.prisma.businessSettings.create({
          data: {
            businessName: dto.businessName,
            phone: dto.phone,
            email: dto.email,
            websiteUrl: dto.websiteUrl,
            addressLine1: dto.addressLine1,
            addressLine2: dto.addressLine2,
            city: dto.city,
            state: dto.state,
            postalCode: dto.postalCode,
            country: dto.country,
            timezone: dto.timezone,
            isSingleton: true,
          },
        });
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { isSingleton, ...safeSettings } = newSettings;
        return safeSettings;
      } catch (error: unknown) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          // Concurrent race condition occurred. Another request just created it!
          // Behavior: 'Last concurrent initialization wins'. Since this request arrived
          // simultaneously but was processed slightly later, we apply its DTO updates
          // to the newly created singleton to ensure eventual consistency.
          const newlyCreated = await this.prisma.businessSettings.findFirst();
          if (!newlyCreated) {
            throw new InternalServerErrorException(
              'Failed to retrieve concurrent singleton creation.',
            );
          }
          return this.prisma.businessSettings.update({
            where: { id: newlyCreated.id },
            data: { ...dto },
          });
        }
        throw error;
      }
    }

    const updated = await this.prisma.businessSettings.update({
      where: { id: existing.id },
      data: {
        ...dto,
      },
    });
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { isSingleton, ...safeUpdated } = updated;
    return safeUpdated;
  }

  async getBusinessHours() {
    const settings = await this.prisma.businessSettings.findFirst();
    if (!settings) {
      throw new NotFoundException('Business settings not initialized.');
    }

    return this.prisma.businessHour.findMany({
      where: { businessSettingsId: settings.id },
      orderBy: { dayOfWeek: 'asc' }, // PostgreSQL native Enum order logic strictly enforces chronological SUNDAY -> SATURDAY
    });
  }

  async updateBusinessHours(dto: UpdateBusinessHoursDto) {
    const settings = await this.prisma.businessSettings.findFirst();
    if (!settings) {
      throw new BadRequestException(
        'Initialize business settings first before setting hours.',
      );
    }

    const uniqueDays = new Set<DayOfWeek>();
    for (const hour of dto.hours) {
      if (uniqueDays.has(hour.dayOfWeek)) {
        throw new BadRequestException(
          'Duplicate day provided: ' + hour.dayOfWeek,
        );
      }
      uniqueDays.add(hour.dayOfWeek);

      if (!hour.isClosed) {
        if (!hour.openTime || !hour.closeTime) {
          throw new BadRequestException(
            'openTime and closeTime are required when isClosed is false (' +
              hour.dayOfWeek +
              ')',
          );
        }

        const [oH, oM] = hour.openTime.split(':').map(Number);
        const [cH, cM] = hour.closeTime.split(':').map(Number);
        const oMinutes = oH * 60 + oM;
        const cMinutes = cH * 60 + cM;
        if (cMinutes <= oMinutes) {
          throw new BadRequestException(
            'closeTime must be strictly after openTime (' +
              hour.dayOfWeek +
              ')',
          );
        }
      }
    }

    if (uniqueDays.size !== 7) {
      throw new BadRequestException(
        'Exactly 7 days of the week must be provided.',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.businessHour.deleteMany({
        where: { businessSettingsId: settings.id },
      });

      const hoursData = dto.hours.map((h) => ({
        businessSettingsId: settings.id,
        dayOfWeek: h.dayOfWeek,
        isClosed: h.isClosed,
        openTime: h.isClosed ? null : h.openTime,
        closeTime: h.isClosed ? null : h.closeTime,
      }));

      await tx.businessHour.createMany({
        data: hoursData,
      });
    });

    return this.getBusinessHours();
  }
}
