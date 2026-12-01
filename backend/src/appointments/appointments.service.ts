import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
  Inject,
  Logger,
  Optional,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAppointmentDto } from './dto/create-appointment.dto';
import { GetAvailabilityDto } from './dto/get-availability.dto';
import { GetAppointmentsQueryDto } from './dto/get-appointments-query.dto';
import {
  GetCheckInsQueryDto,
  isValidCalendarDate,
} from './dto/get-check-ins-query.dto';
import { GetRecentCheckInsQueryDto } from './dto/get-recent-check-ins-query.dto';
import { ReconcileCheckInsQueryDto } from './dto/reconcile-check-ins-query.dto';
import {
  decodeCheckInCursor,
  encodeCheckInCursor,
  parseStrictIsoUtcTimestamp,
} from './utils/check-in-cursor.util';
import { UpdateAppointmentServicesDto } from './dto/update-appointment-services.dto';
import { CreateAdminWalkInDto } from './dto/create-admin-walkin.dto';
import { CreateAdminAppointmentDto } from './dto/create-admin-appointment.dto';
import { getBusinessDateString } from '../utils/date.util';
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
import { NotificationOutboxService } from '../notifications/services/notification-outbox.service';
import {
  NOTIFICATION_EVENT_TYPES,
  EVENT_CATEGORY_MAP,
  buildAppointmentCreatedKey,
  buildAppointmentAdminCreatedKey,
  buildAppointmentConfirmedKey,
  buildAppointmentCancelledKey,
} from '../notifications/contracts/notification-events';
import {
  OPERATIONAL_EVENT_BUS,
  type OperationalEventBus,
} from '../operational-events/operational-event-bus';
import {
  emitBookingCreatedSafe,
  emitCheckInCompletedSafe,
} from '../operational-events/operational-events.types';

@Injectable()
export class AppointmentsService {
  private readonly logger = new Logger(AppointmentsService.name);

  constructor(
    private prisma: PrismaService,
    private policiesService: PoliciesService,
    @Optional()
    @Inject(NotificationOutboxService)
    private notificationOutboxService: NotificationOutboxService | undefined,
    @Inject(OPERATIONAL_EVENT_BUS)
    private readonly operationalEventBus: OperationalEventBus,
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
      return { availableSlots: [], fullSlots: [], slots: [] };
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
      return { availableSlots: [], fullSlots: [], slots: [] }; // Closed on this day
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
    const fullSlots: string[] = [];
    const slots: Array<{ time: string; available: boolean }> = [];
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

        const isAvailable =
          overlappingPartySize + dto.partySize <= settings.totalCapacity;
        const timeIso = currentSlotStartUtc.toISOString();

        if (isAvailable) {
          availableSlots.push(timeIso);
          slots.push({ time: timeIso, available: true });
        } else {
          fullSlots.push(timeIso);
          slots.push({ time: timeIso, available: false });
        }
      }

      currentSlotStartUtc = addMinutes(
        currentSlotStartUtc,
        slotIntervalMinutes,
      );
    }

    return {
      availableSlots,
      fullSlots,
      slots,
    };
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
      const txResult = await this.prisma.$transaction(async (tx) => {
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
          return { appointment: existingAppt, isNewCreated: false };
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

        // 6. Enqueue APPOINTMENT_CREATED outbox event in same transaction
        if (this.notificationOutboxService) {
          await this.notificationOutboxService.enqueueInTransaction(tx, {
            eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED,
            category:
              EVENT_CATEGORY_MAP[NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED],
            deduplicationKey: buildAppointmentCreatedKey(appointment.id),
            payload: {
              eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED,
              category:
                EVENT_CATEGORY_MAP[
                  NOTIFICATION_EVENT_TYPES.APPOINTMENT_CREATED
                ],
              actorAdminId: null,
              occurredAt: new Date().toISOString(),
              appointmentId: appointment.id,
              customerName: appointment.customerName,
              startAt: appointment.startAt.toISOString(),
              endAt: appointment.endAt.toISOString(),
              partySize: appointment.partySize,
              serviceCount: dto.guests.reduce(
                (sum, g) => sum + g.services.length,
                0,
              ),
            },
          });
        }

        return { appointment, isNewCreated: true };
      });

      if (txResult.isNewCreated) {
        emitBookingCreatedSafe(this.operationalEventBus, this.logger, {
          appointmentId: txResult.appointment.id,
          createdAt:
            txResult.appointment.createdAt instanceof Date
              ? txResult.appointment.createdAt
              : new Date(),
        });
      }

      return txResult.appointment;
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
    const maxLimit = query.startDate && query.endDate ? 500 : 50;
    const limit = Math.min(maxLimit, Math.max(1, Number(query.limit) || 10));
    const skip = (page - 1) * limit;

    const andConditions: Prisma.AppointmentWhereInput[] = [];

    // 1. Date filter: date range (calendar) or single day
    if (
      query.startDate &&
      query.endDate &&
      isValidCalendarDate(query.startDate) &&
      isValidCalendarDate(query.endDate)
    ) {
      const settings = await this.prisma.businessSettings.findFirst();
      const timezone = settings?.timezone || 'America/New_York';
      try {
        const startUtc = fromZonedTime(
          `${query.startDate.trim()}T00:00:00`,
          timezone,
        );
        const endUtc = fromZonedTime(
          `${query.endDate.trim()}T23:59:59.999`,
          timezone,
        );
        andConditions.push({ startAt: { gte: startUtc, lte: endUtc } });
      } catch {
        // ignore invalid date range
      }
    } else if (query.date && query.date.trim() !== '' && query.date !== 'ALL') {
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

    // 4. Appointments must be scheduled bookings with services (excludes 0-service kiosk attendance records)
    andConditions.push({
      guests: {
        some: {
          services: {
            some: {},
          },
        },
      },
    });

    // 5. Search filter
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

  async updateAppointmentStatus(
    id: string,
    status: AppointmentStatus,
    actorAdminId: string | null = null,
  ) {
    let settings: { timezone: string } | null = null;
    if (
      status === AppointmentStatus.CHECKED_IN &&
      this.prisma.businessSettings?.findFirst
    ) {
      settings = await this.prisma.businessSettings.findFirst();
    }
    const timezone = settings?.timezone || 'America/New_York';

    let didTransitionToCheckedIn = false;
    let transitionCheckedInAt: Date | null = null;

    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const apptRepo = tx.appointment ?? this.prisma.appointment;
        const appt = await apptRepo.findUnique({ where: { id } });
        if (!appt) throw new NotFoundException('Appointment not found');

        const validTransitions: Record<AppointmentStatus, AppointmentStatus[]> =
          {
            PENDING: ['CONFIRMED', 'CANCELLED'],
            CONFIRMED: ['CHECKED_IN', 'COMPLETED', 'CANCELLED', 'NO_SHOW'],
            CHECKED_IN: ['COMPLETED', 'CANCELLED', 'NO_SHOW'],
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

        const isNewCheckIn =
          appt.status !== AppointmentStatus.CHECKED_IN &&
          status === AppointmentStatus.CHECKED_IN;

        let updateData: Prisma.AppointmentUpdateInput = { status };
        if (isNewCheckIn) {
          const checkedInAt = new Date();
          const checkInBusinessDate = getBusinessDateString(
            checkedInAt,
            timezone,
          );

          if (appt.customerId && apptRepo.findFirst) {
            const alreadyCheckedInToday = await apptRepo.findFirst({
              where: {
                customerId: appt.customerId,
                checkInBusinessDate,
                status: { in: ['CHECKED_IN', 'COMPLETED'] },
                id: { not: id },
              },
            });
            if (alreadyCheckedInToday) {
              throw new ConflictException(
                'Customer has already checked in today',
              );
            }
          }

          updateData = {
            status,
            checkedInAt,
            checkInBusinessDate,
          };
          didTransitionToCheckedIn = true;
          transitionCheckedInAt = checkedInAt;
        }

        const updatedRecord = await (apptRepo.update
          ? apptRepo.update({ where: { id }, data: updateData })
          : this.prisma.appointment.update({
              where: { id },
              data: updateData,
            }));

        // State-transition guard:
        // Only emit APPOINTMENT_CONFIRMED if previous status !== CONFIRMED and new status === CONFIRMED
        if (appt.status !== 'CONFIRMED' && status === 'CONFIRMED') {
          if (this.notificationOutboxService) {
            await this.notificationOutboxService.enqueueInTransaction(tx, {
              eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_CONFIRMED,
              category:
                EVENT_CATEGORY_MAP[
                  NOTIFICATION_EVENT_TYPES.APPOINTMENT_CONFIRMED
                ],
              deduplicationKey: buildAppointmentConfirmedKey(
                updatedRecord.id,
                updatedRecord.updatedAt
                  ? updatedRecord.updatedAt.getTime()
                  : Date.now(),
              ),
              payload: {
                eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_CONFIRMED,
                category:
                  EVENT_CATEGORY_MAP[
                    NOTIFICATION_EVENT_TYPES.APPOINTMENT_CONFIRMED
                  ],
                actorAdminId,
                occurredAt: new Date().toISOString(),
                appointmentId: updatedRecord.id,
                customerName: updatedRecord.customerName,
                startAt: updatedRecord.startAt.toISOString(),
                status: updatedRecord.status,
                updatedAt: updatedRecord.updatedAt
                  ? updatedRecord.updatedAt.toISOString()
                  : new Date().toISOString(),
              },
            });
          }
        } else if (appt.status !== 'CANCELLED' && status === 'CANCELLED') {
          // Only emit APPOINTMENT_CANCELLED if previous status !== CANCELLED and new status === CANCELLED
          if (this.notificationOutboxService) {
            await this.notificationOutboxService.enqueueInTransaction(tx, {
              eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_CANCELLED,
              category:
                EVENT_CATEGORY_MAP[
                  NOTIFICATION_EVENT_TYPES.APPOINTMENT_CANCELLED
                ],
              deduplicationKey: buildAppointmentCancelledKey(
                updatedRecord.id,
                updatedRecord.updatedAt
                  ? updatedRecord.updatedAt.getTime()
                  : Date.now(),
              ),
              payload: {
                eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_CANCELLED,
                category:
                  EVENT_CATEGORY_MAP[
                    NOTIFICATION_EVENT_TYPES.APPOINTMENT_CANCELLED
                  ],
                actorAdminId,
                occurredAt: new Date().toISOString(),
                appointmentId: updatedRecord.id,
                customerName: updatedRecord.customerName,
                startAt: updatedRecord.startAt.toISOString(),
                status: updatedRecord.status,
                updatedAt: updatedRecord.updatedAt
                  ? updatedRecord.updatedAt.toISOString()
                  : new Date().toISOString(),
              },
            });
          }
        }

        return updatedRecord;
      });

      if (didTransitionToCheckedIn) {
        emitCheckInCompletedSafe(this.operationalEventBus, this.logger, {
          appointmentId: updated.id,
          checkedInAt: updated.checkedInAt ?? transitionCheckedInAt!,
          origin: 'ADMIN',
        });
      }

      return updated;
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new ConflictException('Customer has already checked in today');
      }
      throw e;
    }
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
    let todayCheckInsCount = 0;

    for (const appt of todayAppointments) {
      const apptTotal = appt.guests.reduce(
        (sum, g) => sum + Number(g.totalPrice || 0),
        0,
      );

      if (appt.checkedInAt || appt.status === 'CHECKED_IN') {
        todayCheckInsCount++;
      }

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
        totalCheckIns: todayCheckInsCount,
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
          customer: {
            include: {
              rewardClaims: {
                where: { isRedeemed: false },
                orderBy: { createdAt: 'desc' },
                take: 1,
              },
              _count: {
                select: {
                  appointments: {
                    where: { checkedInAt: { not: null } },
                  },
                },
              },
            },
          },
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

      const customerWithRelations = appt.customer as
        | (typeof appt.customer & {
            rewardClaims?: { claimCode: string; rewardSummary: string }[];
            _count?: { appointments?: number };
          })
        | null;

      const visitCount = customerWithRelations?._count?.appointments || 1;
      const activeRewardClaim = customerWithRelations?.rewardClaims?.[0];
      const activeReward = activeRewardClaim
        ? {
            claimCode: activeRewardClaim.claimCode,
            rewardSummary: activeRewardClaim.rewardSummary,
          }
        : null;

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
        visitCount,
        activeReward,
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

  async updateAppointmentServices(
    appointmentId: string,
    dto: UpdateAppointmentServicesDto,
  ) {
    const appt = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: {
        guests: {
          include: {
            services: true,
          },
          orderBy: { guestIndex: 'asc' },
        },
      },
    });

    if (!appt) {
      throw new NotFoundException('Appointment not found');
    }

    // Validate that all serviceIds exist and are active
    const services = await this.prisma.service.findMany({
      where: {
        id: { in: dto.serviceIds },
        isActive: true,
      },
    });

    if (services.length !== dto.serviceIds.length) {
      throw new BadRequestException(
        'One or more selected services are invalid or no longer active',
      );
    }

    // Maintain the order in which they were selected
    const orderedServices = dto.serviceIds
      .map((id) => services.find((s) => s.id === id))
      .filter((s): s is (typeof services)[0] => Boolean(s));

    const totalDuration = orderedServices.reduce(
      (sum, s) => sum + (s.durationMinutes || 30),
      0,
    );
    const totalPrice = orderedServices.reduce(
      (sum, s) => sum + Number(s.price),
      0,
    );
    const newEndAt = new Date(appt.startAt.getTime() + totalDuration * 60000);

    return await this.prisma.$transaction(async (tx) => {
      let primaryGuestId = appt.guests[0]?.id;

      if (!primaryGuestId) {
        const createdGuest = await tx.appointmentGuest.create({
          data: {
            appointmentId: appt.id,
            guestIndex: 1,
            totalDuration,
            totalPrice,
            startAt: appt.startAt,
            endAt: newEndAt,
          },
        });
        primaryGuestId = createdGuest.id;
      } else {
        // Delete previous services on primary guest
        await tx.appointmentGuestService.deleteMany({
          where: { appointmentGuestId: primaryGuestId },
        });

        // Update primary guest totals
        await tx.appointmentGuest.update({
          where: { id: primaryGuestId },
          data: {
            totalDuration,
            totalPrice,
            endAt: newEndAt,
          },
        });
      }

      // Re-create services for primary guest
      await tx.appointmentGuestService.createMany({
        data: orderedServices.map((s, idx) => ({
          appointmentGuestId: primaryGuestId,
          serviceId: s.id,
          orderIndex: idx + 1,
          serviceNameSnapshot: s.name,
          priceSnapshot: s.price,
          durationSnapshot: s.durationMinutes || 30,
        })),
      });

      // Update appointment endAt
      await tx.appointment.update({
        where: { id: appt.id },
        data: {
          endAt: newEndAt,
        },
      });

      const updatedGuests = await tx.appointmentGuest.findMany({
        where: { appointmentId: appt.id },
        include: {
          services: {
            orderBy: { orderIndex: 'asc' },
          },
        },
        orderBy: { guestIndex: 'asc' },
      });

      const allServices = updatedGuests.flatMap((g) => g.services);
      const serviceNameSnapshot =
        allServices.length > 0
          ? allServices.map((s) => s.serviceNameSnapshot).join(', ')
          : 'Service';

      return {
        id: appt.id,
        serviceNameSnapshot,
        totalPrice: totalPrice.toFixed(2),
        totalDuration,
        startAt: appt.startAt.toISOString(),
        endAt: newEndAt.toISOString(),
        guests: updatedGuests.map((g) => ({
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
        })),
      };
    });
  }

  async createAdminAppointment(
    dto: CreateAdminAppointmentDto,
    actorAdminId: string | null = null,
  ) {
    const rawDigits = dto.customerPhone.replace(/\D/g, '');
    if (rawDigits.length < 10) {
      throw new BadRequestException(
        'A valid 10-digit phone number is required',
      );
    }
    const normalizedPhone = normalizePhone(dto.customerPhone);

    const settings = await this.prisma.businessSettings.findFirst();
    const timezone = settings?.timezone || 'America/New_York';

    const startAt = new Date(dto.startAt);
    if (isNaN(startAt.getTime())) {
      throw new BadRequestException('Invalid start date and time');
    }

    // Resolve services
    let orderedServices: {
      id: string;
      name: string;
      price: Prisma.Decimal;
      durationMinutes: number | null;
    }[] = [];

    if (dto.serviceIds && dto.serviceIds.length > 0) {
      const services = await this.prisma.service.findMany({
        where: { id: { in: dto.serviceIds }, isActive: true },
      });
      orderedServices = dto.serviceIds
        .map((id) => services.find((s) => s.id === id))
        .filter((s): s is (typeof services)[0] => Boolean(s));
    }

    const totalDuration =
      orderedServices.reduce((sum, s) => sum + (s.durationMinutes || 30), 0) ||
      30;
    const totalPrice = orderedServices.reduce(
      (sum, s) => sum + Number(s.price),
      0,
    );

    const endAt = new Date(startAt.getTime() + totalDuration * 60000);
    const partySize = dto.partySize || 1;
    const status = dto.status || AppointmentStatus.CONFIRMED;
    const isCheckedIn = status === AppointmentStatus.CHECKED_IN;
    const checkedInAt = isCheckedIn ? new Date() : null;
    const checkInBusinessDate =
      isCheckedIn && checkedInAt
        ? getBusinessDateString(checkedInAt, timezone)
        : null;
    const source =
      dto.source ||
      (isCheckedIn ? AppointmentSource.WALK_IN : AppointmentSource.ONLINE);
    const idempotencyKey = `admin-appt-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

    try {
      const result = await this.prisma.$transaction(async (tx) => {
        let customer = await tx.customer.findUnique({
          where: { normalizedPhone },
        });

        if (!customer) {
          const nameParts = dto.customerName.trim().split(' ');
          customer = await tx.customer.create({
            data: {
              firstName: nameParts[0] || null,
              lastName: nameParts.slice(1).join(' ') || null,
              normalizedPhone,
              email: dto.customerEmail?.trim() || null,
            },
          });
        } else if (dto.customerEmail && !customer.email) {
          customer = await tx.customer.update({
            where: { id: customer.id },
            data: { email: dto.customerEmail.trim() },
          });
        }

        const appointment = await tx.appointment.create({
          data: {
            idempotencyKey,
            customerName: dto.customerName.trim(),
            customerPhone: dto.customerPhone.trim(),
            customerId: customer.id,
            partySize,
            startAt,
            endAt,
            notes: dto.notes?.trim() || null,
            status,
            source,
            checkedInAt,
            checkInBusinessDate,
            guests: {
              create: [
                {
                  guestIndex: 1,
                  totalDuration,
                  totalPrice,
                  startAt,
                  endAt,
                  services: {
                    create: orderedServices.map((s, idx) => ({
                      serviceId: s.id,
                      orderIndex: idx + 1,
                      serviceNameSnapshot: s.name,
                      priceSnapshot: s.price,
                      durationSnapshot: s.durationMinutes || 30,
                    })),
                  },
                },
                ...Array.from({ length: partySize - 1 }).map((_, i) => ({
                  guestIndex: i + 2,
                  totalDuration: 0,
                  totalPrice: 0,
                  startAt,
                  endAt,
                })),
              ],
            },
          },
          include: {
            guests: {
              include: {
                services: true,
              },
            },
          },
        });

        const allServices = appointment.guests.flatMap((g) => g.services);
        const serviceNameSnapshot =
          allServices.length > 0
            ? allServices.map((s) => s.serviceNameSnapshot).join(', ')
            : 'Service';

        // Enqueue APPOINTMENT_ADMIN_CREATED outbox event in same transaction
        if (this.notificationOutboxService) {
          await this.notificationOutboxService.enqueueInTransaction(tx, {
            eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_ADMIN_CREATED,
            category:
              EVENT_CATEGORY_MAP[
                NOTIFICATION_EVENT_TYPES.APPOINTMENT_ADMIN_CREATED
              ],
            deduplicationKey: buildAppointmentAdminCreatedKey(appointment.id),
            payload: {
              eventType: NOTIFICATION_EVENT_TYPES.APPOINTMENT_ADMIN_CREATED,
              category:
                EVENT_CATEGORY_MAP[
                  NOTIFICATION_EVENT_TYPES.APPOINTMENT_ADMIN_CREATED
                ],
              actorAdminId,
              occurredAt: new Date().toISOString(),
              appointmentId: appointment.id,
              customerName: appointment.customerName,
              startAt: appointment.startAt.toISOString(),
              endAt: appointment.endAt.toISOString(),
              partySize: appointment.partySize,
              serviceCount: allServices.length,
            },
          });
        }

        return {
          id: appointment.id,
          customerName: appointment.customerName,
          customerPhone: appointment.customerPhone,
          customerEmail: customer.email,
          status: appointment.status,
          source: appointment.source,
          checkedInAt: appointment.checkedInAt?.toISOString() || null,
          startAt: appointment.startAt.toISOString(),
          endAt: appointment.endAt.toISOString(),
          partySize: appointment.partySize,
          serviceNameSnapshot,
          priceSnapshot: totalPrice > 0 ? totalPrice.toFixed(2) : '0.00',
          durationSnapshot: totalDuration,
          notes: appointment.notes,
          guests: appointment.guests,
        };
      });

      if (isCheckedIn && checkedInAt) {
        emitCheckInCompletedSafe(this.operationalEventBus, this.logger, {
          appointmentId: result.id,
          checkedInAt,
          origin: 'ADMIN',
        });
      }

      return result;
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new ConflictException('Customer has already checked in today');
      }
      throw e;
    }
  }

  async createAdminWalkIn(dto: CreateAdminWalkInDto) {
    const rawDigits = dto.customerPhone.replace(/\D/g, '');
    if (rawDigits.length < 10) {
      throw new BadRequestException(
        'A valid 10-digit phone number is required',
      );
    }
    const normalizedPhone = normalizePhone(dto.customerPhone);

    const settings = await this.prisma.businessSettings.findFirst();
    const timezone = settings?.timezone || 'America/New_York';
    const businessDate = getBusinessDateString(new Date(), timezone);

    // Resolve services
    let orderedServices: {
      id: string;
      name: string;
      price: Prisma.Decimal;
      durationMinutes: number | null;
    }[] = [];

    if (dto.serviceIds && dto.serviceIds.length > 0) {
      const services = await this.prisma.service.findMany({
        where: { id: { in: dto.serviceIds }, isActive: true },
      });
      orderedServices = dto.serviceIds
        .map((id) => services.find((s) => s.id === id))
        .filter((s): s is (typeof services)[0] => Boolean(s));
    }

    const totalDuration =
      orderedServices.reduce((sum, s) => sum + (s.durationMinutes || 30), 0) ||
      15;
    const totalPrice = orderedServices.reduce(
      (sum, s) => sum + Number(s.price),
      0,
    );

    const startAt = new Date();
    const endAt = new Date(startAt.getTime() + totalDuration * 60000);
    const partySize = dto.partySize || 1;
    const idempotencyKey = `admin-walkin-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

    try {
      const result = await this.prisma.$transaction(async (tx) => {
        let customer = await tx.customer.findUnique({
          where: { normalizedPhone },
        });

        if (!customer) {
          const nameParts = dto.customerName.trim().split(' ');
          customer = await tx.customer.create({
            data: {
              firstName: nameParts[0] || null,
              lastName: nameParts.slice(1).join(' ') || null,
              normalizedPhone,
            },
          });
        }

        const appointment = await tx.appointment.create({
          data: {
            idempotencyKey,
            customerName: dto.customerName.trim(),
            customerPhone: dto.customerPhone.trim(),
            customerId: customer.id,
            partySize,
            startAt,
            endAt,
            notes: dto.notes?.trim() || null,
            status: 'CHECKED_IN',
            source: 'WALK_IN',
            checkedInAt: startAt,
            checkInBusinessDate: businessDate,
            guests: {
              create: [
                {
                  guestIndex: 1,
                  totalDuration,
                  totalPrice,
                  startAt,
                  endAt,
                  services: {
                    create: orderedServices.map((s, idx) => ({
                      serviceId: s.id,
                      orderIndex: idx + 1,
                      serviceNameSnapshot: s.name,
                      priceSnapshot: s.price,
                      durationSnapshot: s.durationMinutes || 30,
                    })),
                  },
                },
                ...Array.from({ length: partySize - 1 }).map((_, i) => ({
                  guestIndex: i + 2,
                  totalDuration: 0,
                  totalPrice: 0,
                  startAt,
                  endAt,
                })),
              ],
            },
          },
          include: {
            guests: {
              include: {
                services: true,
              },
            },
          },
        });

        const allServices = appointment.guests.flatMap((g) => g.services);
        const serviceNameSnapshot =
          allServices.length > 0
            ? allServices.map((s) => s.serviceNameSnapshot).join(', ')
            : 'Service';

        return {
          id: appointment.id,
          customerName: appointment.customerName,
          customerPhone: appointment.customerPhone,
          status: appointment.status,
          source: appointment.source,
          checkedInAt: appointment.checkedInAt?.toISOString(),
          startAt: appointment.startAt.toISOString(),
          endAt: appointment.endAt.toISOString(),
          partySize: appointment.partySize,
          serviceNameSnapshot,
          priceSnapshot: totalPrice > 0 ? totalPrice.toFixed(2) : '0.00',
          durationSnapshot: totalDuration,
        };
      });

      emitCheckInCompletedSafe(this.operationalEventBus, this.logger, {
        appointmentId: result.id,
        checkedInAt: startAt,
        origin: 'ADMIN',
      });

      return result;
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new ConflictException('Customer has already checked in today');
      }
      throw e;
    }
  }

  // ─── Shared include block for realtime check-in endpoints ────────────────────

  private readonly checkInRealtimeInclude = {
    customer: {
      include: {
        rewardClaims: {
          where: { isRedeemed: false },
          orderBy: { createdAt: 'desc' as const },
          take: 1,
        },
        _count: {
          select: {
            appointments: {
              where: { checkedInAt: { not: null } },
            },
          },
        },
      },
    },
    guests: {
      include: {
        services: true,
      },
      orderBy: { guestIndex: 'asc' as const },
    },
  } as const;

  private mapCheckInRow(appt: {
    id: string;
    customerName: string;
    customerPhone: string | null;
    checkedInAt: Date | null;
    checkInBusinessDate: string | null;
    startAt: Date;
    endAt: Date;
    status: AppointmentStatus;
    source: AppointmentSource;
    notes: string | null;
    partySize: number | null;
    createdAt: Date;
    customer: {
      email?: string | null;
      rewardClaims?: { claimCode: string; rewardSummary: string }[];
      _count?: { appointments?: number };
    } | null;
    guests: {
      totalPrice: unknown;
      services: { serviceNameSnapshot: string }[];
    }[];
  }) {
    const allServices = appt.guests.flatMap((g) => g.services);
    const serviceNameSnapshot =
      allServices.length > 0
        ? allServices.map((s) => s.serviceNameSnapshot).join(', ')
        : 'Service';
    const totalPrice = appt.guests.reduce(
      (acc, g) => acc + Number(g.totalPrice || 0),
      0,
    );
    const visitCount = appt.customer?._count?.appointments || 1;
    const activeRewardClaim = appt.customer?.rewardClaims?.[0];
    const activeReward = activeRewardClaim
      ? {
          claimCode: activeRewardClaim.claimCode,
          rewardSummary: activeRewardClaim.rewardSummary,
        }
      : null;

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
      visitCount,
      activeReward,
      serviceNameSnapshot,
      priceSnapshot: totalPrice > 0 ? totalPrice.toFixed(2) : '0.00',
    };
  }

  private readonly REALTIME_STATUSES = [
    AppointmentStatus.CHECKED_IN,
    AppointmentStatus.COMPLETED,
    AppointmentStatus.CANCELLED,
    AppointmentStatus.NO_SHOW,
  ];

  // ─── GET /admin/check-ins/recent ─────────────────────────────────────────────

  async getRecentCheckIns(query: GetRecentCheckInsQueryDto) {
    const limit = query.limit ?? 50;
    const overlapSeconds = query.overlapSeconds ?? 10;
    const serverTime = new Date().toISOString();

    const baseWhere: Prisma.AppointmentWhereInput = {
      checkedInAt: { not: null },
      checkInBusinessDate: { not: null },
      status: { in: this.REALTIME_STATUSES },
    };

    // No cursor — bootstrap anchor: return latestCursor only, no rows
    if (!query.after) {
      const latest = await this.prisma.appointment.findFirst({
        where: baseWhere,
        orderBy: [{ checkedInAt: 'desc' }, { id: 'desc' }],
        select: { checkedInAt: true, id: true },
      });

      const latestCursor = latest?.checkedInAt
        ? encodeCheckInCursor(latest.checkedInAt, latest.id)
        : null;

      return {
        items: [],
        hasMore: false,
        nextCursor: null,
        latestCursor,
        serverTime,
      };
    }

    // With cursor — overlap mode (overlapSeconds > 0) vs strict keyset mode (overlapSeconds === 0)
    const cursor = decodeCheckInCursor(query.after); // throws 400 if invalid
    const where: Prisma.AppointmentWhereInput =
      overlapSeconds > 0
        ? {
            ...baseWhere,
            checkedInAt: {
              not: null,
              gte: new Date(
                cursor.checkedInAt.getTime() - overlapSeconds * 1000,
              ),
            },
          }
        : {
            ...baseWhere,
            OR: [
              { checkedInAt: { gt: cursor.checkedInAt } },
              {
                AND: [
                  { checkedInAt: cursor.checkedInAt },
                  { id: { gt: cursor.id } },
                ],
              },
            ],
          };

    const rows = await this.prisma.appointment.findMany({
      where,
      include: this.checkInRealtimeInclude,
      orderBy: [{ checkedInAt: 'asc' }, { id: 'asc' }],
      take: limit + 1,
    });

    const hasMore = rows.length > limit;
    if (hasMore) rows.pop();

    const items = rows.map((r) =>
      this.mapCheckInRow(r as Parameters<typeof this.mapCheckInRow>[0]),
    );
    const lastRow = rows[rows.length - 1];
    const nextCursor =
      lastRow && lastRow.checkedInAt
        ? encodeCheckInCursor(lastRow.checkedInAt, lastRow.id)
        : null;

    return {
      items,
      hasMore,
      nextCursor,
      latestCursor: null,
      serverTime,
    };
  }

  // ─── GET /admin/check-ins/reconcile ──────────────────────────────────────────

  async reconcileCheckIns(query: ReconcileCheckInsQueryDto) {
    const limit = query.limit ?? 100;
    const serverTime = new Date().toISOString();

    // Resolve business date
    let businessDate: string;
    if (!query.date || query.date.toUpperCase() === 'TODAY') {
      const settings = await this.prisma.businessSettings.findFirst();
      const tz = settings?.timezone || 'America/New_York';
      businessDate = formatInTimeZone(new Date(), tz, 'yyyy-MM-dd');
    } else {
      businessDate = query.date;
    }

    // Resolve cursor first so we can enforce asOf requirement when cursor is present
    let cursorDecoded: { checkedInAt: Date; id: string } | null = null;
    if (query.cursor) {
      if (!query.asOf) {
        throw new BadRequestException(
          'asOf is required when cursor is provided',
        );
      }
      cursorDecoded = decodeCheckInCursor(query.cursor); // throws 400 if invalid
    }

    // Resolve asOf upper bound: fixed on page 1, passed by client on subsequent pages
    let asOf: Date;
    if (query.asOf) {
      const parsed = parseStrictIsoUtcTimestamp(query.asOf);
      if (!parsed) {
        throw new BadRequestException('Invalid asOf timestamp');
      }
      asOf = parsed;
    } else {
      asOf = new Date();
    }

    const where: Prisma.AppointmentWhereInput = {
      checkInBusinessDate: businessDate,
      checkedInAt: { not: null, lte: asOf },
      status: { in: this.REALTIME_STATUSES },
      ...(cursorDecoded
        ? {
            OR: [
              { checkedInAt: { gt: cursorDecoded.checkedInAt } },
              {
                AND: [
                  { checkedInAt: cursorDecoded.checkedInAt },
                  { id: { gt: cursorDecoded.id } },
                ],
              },
            ],
          }
        : {}),
    };

    const rows = await this.prisma.appointment.findMany({
      where,
      include: this.checkInRealtimeInclude,
      orderBy: [{ checkedInAt: 'asc' }, { id: 'asc' }],
      take: limit + 1,
    });

    const hasMore = rows.length > limit;
    if (hasMore) rows.pop();

    const items = rows.map((r) =>
      this.mapCheckInRow(r as Parameters<typeof this.mapCheckInRow>[0]),
    );
    const lastRow = rows[rows.length - 1];
    const nextCursor =
      lastRow && lastRow.checkedInAt
        ? encodeCheckInCursor(lastRow.checkedInAt, lastRow.id)
        : null;

    return {
      items,
      hasMore,
      nextCursor,
      businessDate,
      asOf: asOf.toISOString(),
      serverTime,
    };
  }
}
