import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAppointmentDto } from './dto/create-appointment.dto';
import { GetAvailabilityDto } from './dto/get-availability.dto';
import { GetAppointmentsQueryDto } from './dto/get-appointments-query.dto';
import {
  GetCheckInsQueryDto,
  isValidCalendarDate,
} from './dto/get-check-ins-query.dto';
import {
  AppointmentStatus,
  AppointmentSource,
  Prisma,
  DayOfWeek,
} from '@prisma/client';
import {
  parseISO,
  addMinutes,
  isBefore,
  isAfter,
  set,
  startOfDay,
  endOfDay,
  startOfMonth,
  endOfMonth,
  addHours,
  addDays,
} from 'date-fns';
import { toZonedTime, fromZonedTime, formatInTimeZone } from 'date-fns-tz';
import { normalizePhone } from '../utils/phone.util';
import { PoliciesService } from '../policies/policies.service';
import {
  PolicyType,
  AgreementSource,
} from '../policies/constants/policies.constant';

@Injectable()
export class AppointmentsService {
  constructor(
    private prisma: PrismaService,
    private policiesService: PoliciesService,
  ) {}

  private getDayOfWeekString(date: Date): string {
    const days = [
      'SUNDAY',
      'MONDAY',
      'TUESDAY',
      'WEDNESDAY',
      'THURSDAY',
      'FRIDAY',
      'SATURDAY',
    ];
    return days[date.getDay()];
  }

  private buildPhoneSearchConditions(
    term: string,
    rawDigits: string,
  ): Prisma.AppointmentWhereInput[] {
    const conditions: Prisma.AppointmentWhereInput[] = [];

    // 1. Literal search on customerPhone (case-insensitive)
    conditions.push({ customerPhone: { contains: term, mode: 'insensitive' } });

    // 2. Numeric / digits-only search if digits exist
    if (rawDigits.length > 0) {
      if (rawDigits !== term) {
        conditions.push({ customerPhone: { contains: rawDigits } });
      }

      const d10 =
        rawDigits.length === 11 && rawDigits.startsWith('1')
          ? rawDigits.slice(1)
          : rawDigits.length > 10
            ? rawDigits.slice(-10)
            : rawDigits;

      if (d10 !== rawDigits && d10.length >= 7) {
        conditions.push({ customerPhone: { contains: d10 } });
      }

      // 3. Search against Customer.normalizedPhone (E.164 format: +1...)
      if (rawDigits.length >= 3) {
        conditions.push({
          customer: { normalizedPhone: { contains: rawDigits } },
        });
        if (d10 !== rawDigits) {
          conditions.push({
            customer: { normalizedPhone: { contains: d10 } },
          });
        }
      }

      // 4. Generate common US formatted variants for unnormalized customerPhone
      if (d10.length === 10) {
        const area = d10.slice(0, 3);
        const prefix = d10.slice(3, 6);
        const line = d10.slice(6, 10);

        const variants = [
          `(${area}) ${prefix}-${line}`,
          `${area}-${prefix}-${line}`,
          `${area}.${prefix}.${line}`,
          `${area} ${prefix} ${line}`,
          `+1${d10}`,
          `1${d10}`,
        ];

        for (const variant of variants) {
          if (variant !== term && variant !== rawDigits && variant !== d10) {
            conditions.push({ customerPhone: { contains: variant } });
          }
        }
      }
    }

    return conditions;
  }

  async getAvailability(dto: GetAvailabilityDto) {
    const serviceIds = new Set<string>();
    dto.guests.forEach((g) =>
      g.services.forEach((s) => serviceIds.add(s.serviceId)),
    );

    const services = await this.prisma.service.findMany({
      where: {
        id: { in: Array.from(serviceIds) },
        isActive: true,
        category: { isActive: true },
      },
    });

    if (services.length !== serviceIds.size) {
      throw new BadRequestException(
        'One or more services not found or inactive',
      );
    }

    const settings = await this.prisma.businessSettings.findFirst();
    if (!settings) throw new NotFoundException('Business settings not found');

    if (dto.partySize > settings.totalCapacity) {
      return [];
    }

    let maxGuestDuration = 0;
    for (const guest of dto.guests) {
      let guestDuration = 0;
      for (const reqService of guest.services) {
        const service = services.find((s) => s.id === reqService.serviceId)!;
        if (!service.durationMinutes) {
          throw new BadRequestException(
            `Service ${service.name} requires a defined duration for online booking`,
          );
        }
        guestDuration += service.durationMinutes;
      }
      guestDuration += settings.globalServiceBufferMinutes;
      if (guestDuration > maxGuestDuration) {
        maxGuestDuration = guestDuration;
      }
    }

    // Parse requested date string (e.g., '2026-10-15') in business timezone
    // We treat the input string as a local date in the salon's timezone.
    const requestedDateStr = `${dto.date}T00:00:00`;
    let requestedDateLocal: Date;
    try {
      requestedDateLocal = fromZonedTime(requestedDateStr, settings.timezone);
    } catch {
      throw new BadRequestException('Invalid date format');
    }

    const dayOfWeek = this.getDayOfWeekString(
      toZonedTime(requestedDateLocal, settings.timezone),
    );

    const businessHour = await this.prisma.businessHour.findUnique({
      where: {
        businessSettingsId_dayOfWeek: {
          businessSettingsId: settings.id,
          dayOfWeek: dayOfWeek as DayOfWeek,
        },
      },
    });

    if (
      !businessHour ||
      businessHour.isClosed ||
      !businessHour.openTime ||
      !businessHour.closeTime
    ) {
      return []; // Closed on this day
    }

    // Parse open and close times
    const [openHour, openMin] = businessHour.openTime.split(':').map(Number);
    const [closeHour, closeMin] = businessHour.closeTime.split(':').map(Number);

    const openTimeZoned = set(
      toZonedTime(requestedDateLocal, settings.timezone),
      { hours: openHour, minutes: openMin, seconds: 0, milliseconds: 0 },
    );
    const closeTimeZoned = set(
      toZonedTime(requestedDateLocal, settings.timezone),
      { hours: closeHour, minutes: closeMin, seconds: 0, milliseconds: 0 },
    );

    const openTimeUtc = fromZonedTime(openTimeZoned, settings.timezone);
    const closeTimeUtc = fromZonedTime(closeTimeZoned, settings.timezone);

    // Fetch existing appointments for this day
    const dayStartUtc = fromZonedTime(
      startOfDay(toZonedTime(requestedDateLocal, settings.timezone)),
      settings.timezone,
    );
    const dayEndUtc = fromZonedTime(
      endOfDay(toZonedTime(requestedDateLocal, settings.timezone)),
      settings.timezone,
    );

    const existingAppointments = await this.prisma.appointment.findMany({
      where: {
        startAt: { gte: dayStartUtc, lte: dayEndUtc },
        status: { not: 'CANCELLED' },
      },
      select: { startAt: true, endAt: true, partySize: true },
    });

    const availableSlots: string[] = [];
    const nowUtc = new Date();
    const minAdvanceNoticeUtc = addMinutes(
      nowUtc,
      settings.minAdvanceBookingMinutes,
    );
    const maxBookingWindowUtc = addHours(
      nowUtc,
      24 * settings.maxAdvanceBookingDays,
    );

    let currentSlotStartUtc = openTimeUtc;
    const slotIntervalMinutes = 15;

    while (isBefore(currentSlotStartUtc, closeTimeUtc)) {
      const currentSlotEndUtc = addMinutes(
        currentSlotStartUtc,
        maxGuestDuration,
      );

      // Must not exceed closing time
      if (isAfter(currentSlotEndUtc, closeTimeUtc)) {
        break;
      }

      // Rules: Minimum advance notice, max booking window
      if (
        isAfter(currentSlotStartUtc, minAdvanceNoticeUtc) &&
        isBefore(currentSlotStartUtc, maxBookingWindowUtc)
      ) {
        // Check capacity overlaps
        const overlappingPartySize = existingAppointments
          .filter(
            (appt) =>
              isBefore(currentSlotStartUtc, appt.endAt) &&
              isAfter(currentSlotEndUtc, appt.startAt),
          )
          .reduce((sum, appt) => sum + (appt.partySize || 1), 0);

        if (overlappingPartySize + dto.partySize <= settings.totalCapacity) {
          availableSlots.push(currentSlotStartUtc.toISOString());
        }
      }

      currentSlotStartUtc = addMinutes(
        currentSlotStartUtc,
        slotIntervalMinutes,
      );
    }

    return availableSlots;
  }

  async createAppointment(
    dto: CreateAppointmentDto,
    context?: { ipAddress?: string; userAgent?: string },
  ) {
    this.policiesService.verifyConsent({
      acceptedTerms: dto.acceptedTerms,
      clientPolicyVersion: dto.clientPolicyVersion,
    });

    const payloadHash = this.policiesService.computePayloadHash({
      startAt: dto.startAt,
      customerName: dto.customerName,
      customerPhone: dto.customerPhone,
      customerEmail: dto.customerEmail || null,
      partySize: dto.partySize,
      guests: dto.guests,
      notes: dto.notes || null,
      acceptedTerms: dto.acceptedTerms,
      clientPolicyVersion: dto.clientPolicyVersion || null,
    });

    const serviceIds = new Set<string>();
    dto.guests.forEach((g) =>
      g.services.forEach((s) => serviceIds.add(s.serviceId)),
    );

    const services = await this.prisma.service.findMany({
      where: {
        id: { in: Array.from(serviceIds) },
        isActive: true,
        category: { isActive: true },
      },
    });

    if (services.length !== serviceIds.size) {
      throw new BadRequestException('invalid or inactive'); // To match the test expectation
    }

    const settings = await this.prisma.businessSettings.findFirst();
    if (!settings)
      throw new BadRequestException('Business settings not configured');

    if (dto.partySize > settings.totalCapacity) {
      throw new BadRequestException(
        `Party size (${dto.partySize}) exceeds salon capacity (${settings.totalCapacity})`,
      );
    }

    const startAtUtc = parseISO(dto.startAt);

    let maxGuestDuration = 0;
    const guestsData = dto.guests.map((guest) => {
      let guestDuration = 0;
      let guestPrice = 0;
      const guestServices = guest.services.map((reqService, idx) => {
        const service = services.find((s) => s.id === reqService.serviceId)!;
        if (!service.durationMinutes) {
          throw new BadRequestException(
            `Service ${service.name} requires a defined duration for online booking`,
          );
        }
        guestDuration += service.durationMinutes;
        guestPrice += Number(service.price);
        return {
          serviceId: service.id,
          orderIndex: idx,
          serviceNameSnapshot: service.name,
          priceSnapshot: service.price,
          durationSnapshot: service.durationMinutes,
        };
      });

      guestDuration += settings.globalServiceBufferMinutes;
      if (guestDuration > maxGuestDuration) {
        maxGuestDuration = guestDuration;
      }

      return {
        guestIndex: guest.guestIndex,
        totalDuration: guestDuration,
        totalPrice: guestPrice,
        startAt: startAtUtc,
        endAt: addMinutes(startAtUtc, guestDuration),
        services: guestServices,
      };
    });

    const endAtUtc = addMinutes(startAtUtc, maxGuestDuration);

    // Validate bounds
    const nowUtc = new Date();
    if (
      isBefore(
        startAtUtc,
        addMinutes(nowUtc, settings.minAdvanceBookingMinutes),
      )
    ) {
      throw new BadRequestException(
        `Appointments must be booked at least ${settings.minAdvanceBookingMinutes} minutes in advance`,
      );
    }
    if (
      isAfter(startAtUtc, addHours(nowUtc, 24 * settings.maxAdvanceBookingDays))
    ) {
      throw new BadRequestException(
        `Appointments cannot be booked more than ${settings.maxAdvanceBookingDays} days in advance`,
      );
    }

    const startZoned = toZonedTime(startAtUtc, settings.timezone);
    const endZoned = toZonedTime(endAtUtc, settings.timezone);
    const dayOfWeek = this.getDayOfWeekString(startZoned);

    const businessHour = await this.prisma.businessHour.findUnique({
      where: {
        businessSettingsId_dayOfWeek: {
          businessSettingsId: settings.id,
          dayOfWeek: dayOfWeek as DayOfWeek,
        },
      },
    });

    if (
      !businessHour ||
      businessHour.isClosed ||
      !businessHour.openTime ||
      !businessHour.closeTime
    ) {
      throw new BadRequestException('The salon is closed on this day');
    }

    const [openHour, openMin] = businessHour.openTime.split(':').map(Number);
    const [closeHour, closeMin] = businessHour.closeTime.split(':').map(Number);

    const openTimeZoned = set(startZoned, {
      hours: openHour,
      minutes: openMin,
      seconds: 0,
      milliseconds: 0,
    });
    const closeTimeZoned = set(startZoned, {
      hours: closeHour,
      minutes: closeMin,
      seconds: 0,
      milliseconds: 0,
    });

    if (
      isBefore(startZoned, openTimeZoned) ||
      isAfter(endZoned, closeTimeZoned)
    ) {
      throw new BadRequestException('Requested time is outside business hours');
    }

    const normalizedPhone = normalizePhone(dto.customerPhone);
    if (!normalizedPhone) {
      throw new BadRequestException('Invalid phone number');
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        // 1. Acquire row lock on BusinessSettings to serialize booking attempts (Capacity = 1)
        await tx.$executeRawUnsafe(
          'SELECT id FROM "BusinessSettings" WHERE "isSingleton" = true FOR UPDATE',
        );

        // 2. Check Overlap using totalCapacity
        const existingAppt = await tx.appointment.findUnique({
          where: { idempotencyKey: dto.idempotencyKey },
        });

        if (existingAppt) {
          if (
            !existingAppt.payloadHash ||
            existingAppt.payloadHash !== payloadHash
          ) {
            throw new ConflictException(
              'Idempotency key reused with conflicting request payload',
            );
          }
          return existingAppt;
        }

        const overlappingAppts = await tx.appointment.aggregate({
          _sum: { partySize: true },
          where: {
            status: { not: 'CANCELLED' },
            startAt: { lt: endAtUtc },
            endAt: { gt: startAtUtc },
          },
        });

        const currentBookedCount = overlappingAppts._sum.partySize || 0;
        if (currentBookedCount + dto.partySize > settings.totalCapacity) {
          throw new ConflictException('This time slot is no longer available');
        }

        // 3. Find or Create Customer
        const customer = await tx.customer.upsert({
          where: { normalizedPhone },
          create: {
            normalizedPhone,
            firstName: dto.customerName,
            email: dto.customerEmail,
          },
          update: {
            ...(dto.customerEmail ? { email: dto.customerEmail } : {}),
            firstName: dto.customerName, // Keep name updated just in case
          },
        });

        // 4. Insert Appointment Snapshot
        const appointment = await tx.appointment.create({
          data: {
            idempotencyKey: dto.idempotencyKey,
            payloadHash,
            customerName: dto.customerName,
            customerPhone: dto.customerPhone,
            customerId: customer.id,
            partySize: dto.partySize,
            startAt: startAtUtc,
            endAt: endAtUtc,
            notes: dto.notes,
            status: 'PENDING',
            guests: {
              create: guestsData.map((g) => ({
                guestIndex: g.guestIndex,
                totalDuration: g.totalDuration,
                totalPrice: g.totalPrice,
                startAt: g.startAt,
                endAt: g.endAt,
                services: {
                  create: g.services,
                },
              })),
            },
          },
        });

        // 5. Record Terms of Service agreement in same transaction
        await this.policiesService.recordAgreement(tx, {
          customerId: customer.id,
          appointmentId: appointment.id,
          source: AgreementSource.ONLINE_BOOKING,
          policyType: PolicyType.TERMS_OF_SERVICE,
          ipAddress: context?.ipAddress,
          userAgent: context?.userAgent,
        });

        return appointment;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        // Idempotency key collision (duplicate submission)
        const existing = await this.prisma.appointment.findUnique({
          where: { idempotencyKey: dto.idempotencyKey },
        });
        if (!existing?.payloadHash || existing.payloadHash !== payloadHash) {
          throw new ConflictException(
            'Idempotency key reused with conflicting request payload',
          );
        }
        return existing;
      }
      throw error;
    }
  }

  async getAdminAppointments(
    queryParam?: Partial<GetAppointmentsQueryDto> | string,
  ) {
    const query: Partial<GetAppointmentsQueryDto> =
      typeof queryParam === 'string'
        ? { page: 1, limit: 10, date: queryParam }
        : queryParam || { page: 1, limit: 10 };

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(query.limit) || 10));
    const skip = (page - 1) * limit;

    const andConditions: Prisma.AppointmentWhereInput[] = [];

    // 1. Date filter
    if (query.date && query.date.trim() !== '' && query.date !== 'ALL') {
      const settings = await this.prisma.businessSettings.findFirst();
      const timezone = settings?.timezone || 'America/New_York';
      try {
        let targetDateStr = query.date.trim();
        const now = new Date();
        if (targetDateStr === 'TODAY') {
          targetDateStr = formatInTimeZone(now, timezone, 'yyyy-MM-dd');
        } else if (targetDateStr === 'TOMORROW') {
          const tomorrow = addDays(now, 1);
          targetDateStr = formatInTimeZone(tomorrow, timezone, 'yyyy-MM-dd');
        }

        const dateLocal = fromZonedTime(`${targetDateStr}T00:00:00`, timezone);
        const startUtc = fromZonedTime(
          startOfDay(toZonedTime(dateLocal, timezone)),
          timezone,
        );
        const endUtc = fromZonedTime(
          endOfDay(toZonedTime(dateLocal, timezone)),
          timezone,
        );
        andConditions.push({ startAt: { gte: startUtc, lte: endUtc } });
      } catch {
        // ignore invalid date
      }
    }

    // 2. Status filter
    if (query.status && query.status.trim() !== '' && query.status !== 'ALL') {
      const validStatuses = Object.values(AppointmentStatus);
      const upperStatus = query.status
        .trim()
        .toUpperCase() as AppointmentStatus;
      if (validStatuses.includes(upperStatus)) {
        andConditions.push({ status: upperStatus });
      }
    }

    // 3. Source filter
    if (query.source && query.source.trim() !== '' && query.source !== 'ALL') {
      const validSources = Object.values(AppointmentSource);
      const upperSource = query.source
        .trim()
        .toUpperCase() as AppointmentSource;
      if (validSources.includes(upperSource)) {
        andConditions.push({ source: upperSource });
      }
    }

    // 4. Search filter
    if (query.search && query.search.trim() !== '') {
      const term = query.search.trim();
      const rawDigits = term.replace(/\D/g, '');

      const orConditions: Prisma.AppointmentWhereInput[] = [
        { customerName: { contains: term, mode: 'insensitive' } },
        { notes: { contains: term, mode: 'insensitive' } },
        { customer: { email: { contains: term, mode: 'insensitive' } } },
        {
          guests: {
            some: {
              services: {
                some: {
                  serviceNameSnapshot: { contains: term, mode: 'insensitive' },
                },
              },
            },
          },
        },
        ...this.buildPhoneSearchConditions(term, rawDigits),
      ];

      const words = term.split(/\s+/).filter(Boolean);
      if (words.length > 1) {
        orConditions.push({
          AND: words.map((w) => ({
            customerName: { contains: w, mode: 'insensitive' },
          })),
        });
      }

      andConditions.push({ OR: orConditions });
    }

    const whereClause: Prisma.AppointmentWhereInput =
      andConditions.length > 0 ? { AND: andConditions } : {};

    const [total, appointments] = await Promise.all([
      this.prisma.appointment.count({ where: whereClause }),
      this.prisma.appointment.findMany({
        where: whereClause,
        include: {
          customer: true,
          guests: {
            include: {
              services: true,
            },
            orderBy: { guestIndex: 'asc' },
          },
        },
        orderBy: [{ startAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
      }),
    ]);

    const totalPages = Math.ceil(total / limit) || 1;

    const data = appointments.map((appt) => {
      const allServices = appt.guests.flatMap((g) => g.services);
      const serviceNameSnapshot =
        allServices.length > 0
          ? allServices.map((s) => s.serviceNameSnapshot).join(', ')
          : 'Service';
      const totalPrice = appt.guests.reduce(
        (acc, g) => acc + Number(g.totalPrice || 0),
        0,
      );
      const totalDuration = appt.guests.reduce(
        (max, g) => Math.max(max, g.totalDuration || 0),
        0,
      );

      const guests = appt.guests.map((g) => ({
        id: g.id,
        guestIndex: g.guestIndex,
        totalDuration: g.totalDuration,
        totalPrice: Number(g.totalPrice || 0).toFixed(2),
        services: g.services.map((s) => ({
          id: s.id,
          orderIndex: s.orderIndex,
          serviceNameSnapshot: s.serviceNameSnapshot,
          priceSnapshot: Number(s.priceSnapshot || 0).toFixed(2),
          durationSnapshot: s.durationSnapshot,
        })),
      }));

      return {
        ...appt,
        customerEmail: appt.customer?.email || null,
        serviceNameSnapshot,
        priceSnapshot: totalPrice > 0 ? totalPrice.toFixed(2) : '0.00',
        durationSnapshot: totalDuration,
        guests,
      };
    });

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages,
      },
    };
  }

  async updateAppointmentStatus(id: string, status: AppointmentStatus) {
    const appt = await this.prisma.appointment.findUnique({ where: { id } });
    if (!appt) throw new NotFoundException('Appointment not found');

    const validTransitions: Record<AppointmentStatus, AppointmentStatus[]> = {
      PENDING: ['CONFIRMED', 'CANCELLED'],
      CONFIRMED: ['CHECKED_IN', 'COMPLETED', 'CANCELLED', 'NO_SHOW'],
      CHECKED_IN: ['COMPLETED', 'NO_SHOW'],
      CANCELLED: [],
      COMPLETED: [],
      NO_SHOW: [],
    };

    if (
      appt.status !== status &&
      !validTransitions[appt.status].includes(status)
    ) {
      throw new BadRequestException(
        `Cannot transition appointment status from ${appt.status} to ${status}`,
      );
    }

    return this.prisma.appointment.update({
      where: { id },
      data: { status },
    });
  }

  async getDashboardStats() {
    const settings = await this.prisma.businessSettings.findFirst({
      include: {
        businessHours: true,
      },
    });

    const timezone = settings?.timezone || 'America/New_York';
    const nowUtc = new Date();
    const nowZoned = toZonedTime(nowUtc, timezone);

    const todayStartUtc = fromZonedTime(startOfDay(nowZoned), timezone);
    const todayEndUtc = fromZonedTime(endOfDay(nowZoned), timezone);

    const monthStartUtc = fromZonedTime(startOfMonth(nowZoned), timezone);
    const monthEndUtc = fromZonedTime(endOfMonth(nowZoned), timezone);

    const dayOfWeekStr = this.getDayOfWeekString(nowZoned) as DayOfWeek;
    const todayBusinessHour = settings?.businessHours?.find(
      (h) => h.dayOfWeek === dayOfWeekStr,
    );

    let todayHours = 'Closed';
    let isOpenToday = false;
    if (todayBusinessHour && !todayBusinessHour.isClosed) {
      isOpenToday = true;
      todayHours = `${todayBusinessHour.openTime || '09:00'} - ${todayBusinessHour.closeTime || '19:00'}`;
    }

    const [
      todayAppointments,
      monthAppointments,
      totalCustomers,
      activeKiosksCount,
      popularServices,
    ] = await Promise.all([
      this.prisma.appointment.findMany({
        where: {
          startAt: { gte: todayStartUtc, lte: todayEndUtc },
        },
        include: {
          guests: {
            include: {
              services: true,
            },
            orderBy: { guestIndex: 'asc' },
          },
        },
        orderBy: { startAt: 'asc' },
      }),
      this.prisma.appointment.findMany({
        where: {
          startAt: { gte: monthStartUtc, lte: monthEndUtc },
        },
        include: {
          guests: true,
        },
      }),
      this.prisma.customer.count(),
      this.prisma.kioskDevice.count({
        where: { status: 'ACTIVE' },
      }),
      this.prisma.appointmentGuestService.groupBy({
        by: ['serviceNameSnapshot'],
        _count: {
          serviceNameSnapshot: true,
        },
        orderBy: {
          _count: {
            serviceNameSnapshot: 'desc',
          },
        },
        take: 5,
      }),
    ]);

    let todayPending = 0;
    let todayConfirmed = 0;
    let todayCheckedIn = 0;
    let todayCompleted = 0;
    let todayCancelled = 0;
    let todayEstimatedRevenue = 0;
    let todayCompletedRevenue = 0;

    for (const appt of todayAppointments) {
      const apptTotal = appt.guests.reduce(
        (sum, g) => sum + Number(g.totalPrice || 0),
        0,
      );

      if (appt.status === 'PENDING') todayPending++;
      else if (appt.status === 'CONFIRMED') todayConfirmed++;
      else if (appt.status === 'CHECKED_IN') todayCheckedIn++;
      else if (appt.status === 'COMPLETED') {
        todayCompleted++;
        todayCompletedRevenue += apptTotal;
      } else if (appt.status === 'CANCELLED' || appt.status === 'NO_SHOW') {
        todayCancelled++;
      }

      if (appt.status !== 'CANCELLED' && appt.status !== 'NO_SHOW') {
        todayEstimatedRevenue += apptTotal;
      }
    }

    let monthCompleted = 0;
    let monthEstimatedRevenue = 0;
    for (const appt of monthAppointments) {
      const apptTotal = appt.guests.reduce(
        (sum, g) => sum + Number(g.totalPrice || 0),
        0,
      );
      if (appt.status === 'COMPLETED') monthCompleted++;
      if (appt.status !== 'CANCELLED' && appt.status !== 'NO_SHOW') {
        monthEstimatedRevenue += apptTotal;
      }
    }

    // Recent appointments: if today has appointments show them, otherwise show latest overall
    const recentAppointmentsRaw =
      todayAppointments.length > 0
        ? todayAppointments.slice(0, 8)
        : await this.prisma.appointment.findMany({
            take: 6,
            include: {
              guests: {
                include: {
                  services: true,
                },
                orderBy: { guestIndex: 'asc' },
              },
            },
            orderBy: [{ startAt: 'desc' }, { createdAt: 'desc' }],
          });

    const recentAppointments = recentAppointmentsRaw.map((appt) => {
      const allServices = appt.guests.flatMap((g) => g.services);
      const serviceSummary =
        allServices.length > 0
          ? allServices.map((s) => s.serviceNameSnapshot).join(', ')
          : 'Service';
      const totalPrice = appt.guests.reduce(
        (sum, g) => sum + Number(g.totalPrice || 0),
        0,
      );

      return {
        id: appt.id,
        customerName: appt.customerName,
        customerPhone: appt.customerPhone,
        startAt: appt.startAt.toISOString(),
        endAt: appt.endAt.toISOString(),
        status: appt.status,
        partySize: appt.partySize || 1,
        serviceSummary,
        totalPrice: totalPrice.toFixed(2),
        source: appt.source,
      };
    });

    const topServices = popularServices.map((s) => ({
      name: s.serviceNameSnapshot,
      count: s._count.serviceNameSnapshot,
    }));

    return {
      today: {
        date: toZonedTime(nowUtc, timezone).toISOString().split('T')[0],
        totalAppointments: todayAppointments.length,
        pendingCount: todayPending,
        confirmedCount: todayConfirmed,
        checkedInCount: todayCheckedIn,
        completedCount: todayCompleted,
        cancelledCount: todayCancelled,
        estimatedRevenue: Number(todayEstimatedRevenue.toFixed(2)),
        completedRevenue: Number(todayCompletedRevenue.toFixed(2)),
      },
      month: {
        totalAppointments: monthAppointments.length,
        completedCount: monthCompleted,
        estimatedRevenue: Number(monthEstimatedRevenue.toFixed(2)),
      },
      totalCustomers,
      activeKiosksCount,
      salonStatus: {
        isOpenToday,
        todayHours,
        timezone,
      },
      recentAppointments,
      isShowingTodayOnly: todayAppointments.length > 0,
      topServices,
    };
  }

  async getAdminCheckIns(queryParam?: Partial<GetCheckInsQueryDto> | string) {
    const query: Partial<GetCheckInsQueryDto> =
      typeof queryParam === 'string'
        ? { page: 1, limit: 10, date: queryParam }
        : queryParam || { page: 1, limit: 10 };

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(query.limit) || 10));
    const skip = (page - 1) * limit;

    const andConditions: Prisma.AppointmentWhereInput[] = [
      { checkedInAt: { not: null } },
    ];

    // 1. Date filter
    if (
      query.date &&
      query.date.trim() !== '' &&
      query.date.trim().toUpperCase() !== 'ALL'
    ) {
      const rawDate = query.date.trim();
      const upperDate = rawDate.toUpperCase();
      const settings = await this.prisma.businessSettings.findFirst();
      const timezone = settings?.timezone || 'America/New_York';

      let targetDateStr: string;
      const now = new Date();
      if (upperDate === 'TODAY') {
        targetDateStr = formatInTimeZone(now, timezone, 'yyyy-MM-dd');
      } else if (upperDate === 'TOMORROW') {
        const tomorrow = addDays(now, 1);
        targetDateStr = formatInTimeZone(tomorrow, timezone, 'yyyy-MM-dd');
      } else {
        if (!isValidCalendarDate(rawDate)) {
          throw new BadRequestException(`Invalid calendar date: ${rawDate}`);
        }
        targetDateStr = rawDate;
      }

      try {
        const dateLocal = fromZonedTime(`${targetDateStr}T00:00:00`, timezone);
        const startUtc = fromZonedTime(
          startOfDay(toZonedTime(dateLocal, timezone)),
          timezone,
        );
        const endUtc = fromZonedTime(
          endOfDay(toZonedTime(dateLocal, timezone)),
          timezone,
        );
        andConditions.push({ checkedInAt: { gte: startUtc, lte: endUtc } });
      } catch {
        throw new BadRequestException(`Invalid calendar date: ${rawDate}`);
      }
    }

    // 2. Status filter
    if (
      query.status &&
      query.status.trim() !== '' &&
      query.status.trim().toUpperCase() !== 'ALL'
    ) {
      const validStatuses = Object.values(AppointmentStatus);
      const upperStatus = query.status
        .trim()
        .toUpperCase() as AppointmentStatus;
      if (validStatuses.includes(upperStatus)) {
        andConditions.push({ status: upperStatus });
      }
    }

    // 3. Search filter
    if (query.search && query.search.trim() !== '') {
      const term = query.search.trim();
      const rawDigits = term.replace(/\D/g, '');

      const orConditions: Prisma.AppointmentWhereInput[] = [
        { customerName: { contains: term, mode: 'insensitive' } },
        { notes: { contains: term, mode: 'insensitive' } },
        { customer: { email: { contains: term, mode: 'insensitive' } } },
        {
          guests: {
            some: {
              services: {
                some: {
                  serviceNameSnapshot: { contains: term, mode: 'insensitive' },
                },
              },
            },
          },
        },
        ...this.buildPhoneSearchConditions(term, rawDigits),
      ];

      const words = term.split(/\s+/).filter(Boolean);
      if (words.length > 1) {
        orConditions.push({
          AND: words.map((w) => ({
            customerName: { contains: w, mode: 'insensitive' },
          })),
        });
      }

      andConditions.push({ OR: orConditions });
    }

    // 4. Source filter
    let activeSource: AppointmentSource | null = null;
    if (
      query.source &&
      query.source.trim() !== '' &&
      query.source.trim().toUpperCase() !== 'ALL'
    ) {
      const validSources = Object.values(AppointmentSource);
      const upperSource = query.source
        .trim()
        .toUpperCase() as AppointmentSource;
      if (validSources.includes(upperSource)) {
        activeSource = upperSource;
        andConditions.push({ source: upperSource });
      }
    }

    const whereClause: Prisma.AppointmentWhereInput = {
      AND: andConditions,
    };

    // Calculate total, summary metrics, and paginated records concurrently
    const [total, walkInCount, partyAggregate, checkIns] = await Promise.all([
      this.prisma.appointment.count({ where: whereClause }),
      activeSource === AppointmentSource.ONLINE
        ? Promise.resolve(0)
        : activeSource === AppointmentSource.WALK_IN
          ? this.prisma.appointment.count({ where: whereClause })
          : this.prisma.appointment.count({
              where: {
                AND: [...andConditions, { source: AppointmentSource.WALK_IN }],
              },
            }),
      this.prisma.appointment.aggregate({
        _sum: { partySize: true },
        where: whereClause,
      }),
      this.prisma.appointment.findMany({
        where: whereClause,
        include: {
          customer: true,
          guests: {
            include: {
              services: true,
            },
            orderBy: { guestIndex: 'asc' },
          },
        },
        orderBy: [
          { checkedInAt: 'desc' },
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
        skip,
        take: limit,
      }),
    ]);

    const onlineCount =
      activeSource === AppointmentSource.WALK_IN
        ? 0
        : activeSource === AppointmentSource.ONLINE
          ? total
          : Math.max(0, total - walkInCount);

    const totalGuests = partyAggregate._sum?.partySize || 0;
    const totalPages = Math.ceil(total / limit) || 1;

    const data = checkIns.map((appt) => {
      const allServices = appt.guests.flatMap((g) => g.services);
      const serviceNameSnapshot =
        allServices.length > 0
          ? allServices.map((s) => s.serviceNameSnapshot).join(', ')
          : 'Service';
      const totalPrice = appt.guests.reduce(
        (acc, g) => acc + Number(g.totalPrice || 0),
        0,
      );

      return {
        id: appt.id,
        customerName: appt.customerName,
        customerPhone: appt.customerPhone,
        customerEmail: appt.customer?.email || null,
        partySize: appt.partySize || 1,
        checkedInAt:
          appt.checkedInAt?.toISOString() || appt.createdAt.toISOString(),
        checkInBusinessDate: appt.checkInBusinessDate || null,
        startAt: appt.startAt.toISOString(),
        endAt: appt.endAt.toISOString(),
        status: appt.status,
        source: appt.source,
        notes: appt.notes,
        serviceNameSnapshot,
        priceSnapshot: totalPrice > 0 ? totalPrice.toFixed(2) : '0.00',
      };
    });

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages,
      },
      summary: {
        totalCheckIns: total,
        walkInCount,
        onlineCount,
        totalGuests,
      },
    };
  }
}
