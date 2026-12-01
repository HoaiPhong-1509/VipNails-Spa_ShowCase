import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '@prisma/client';
import { normalizePhone } from '../utils/phone.util';
import { GetCustomersQueryDto } from './dto/get-customers-query.dto';
import { GetCustomerHistoryQueryDto } from './dto/get-customer-history-query.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';

export function formatPhoneNumber(phone: string): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  if (digits.length === 11 && digits.startsWith('1')) {
    return `(${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  return phone;
}

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  private extractServiceSummary(appointment: {
    guests?: Array<{
      services?: Array<{ serviceNameSnapshot: string }>;
    }>;
  }): string {
    if (!appointment.guests || appointment.guests.length === 0)
      return 'Service';
    const allServices = appointment.guests.flatMap((g) => g.services || []);
    if (allServices.length === 0) return 'Service';
    return allServices.map((s) => s.serviceNameSnapshot).join(', ');
  }

  private calculateAppointmentTotal(appointment: {
    guests?: Array<{ totalPrice?: Prisma.Decimal | number | null }>;
  }): string {
    if (!appointment.guests || appointment.guests.length === 0) return '0.00';
    const total = appointment.guests.reduce(
      (sum, g) => sum + Number(g.totalPrice || 0),
      0,
    );
    return total.toFixed(2);
  }

  async getCustomers(query: GetCustomersQueryDto) {
    const page = Math.max(1, query.page || 1);
    const limit = [10, 20, 50].includes(query.limit) ? query.limit : 10;
    const skip = (page - 1) * limit;

    const where: Prisma.CustomerWhereInput = {};

    if (query.search && query.search.trim() !== '') {
      const term = query.search.trim();
      const rawDigits = term.replace(/\D/g, '');

      const orConditions: Prisma.CustomerWhereInput[] = [
        { firstName: { contains: term, mode: 'insensitive' } },
        { lastName: { contains: term, mode: 'insensitive' } },
        { email: { contains: term, mode: 'insensitive' } },
      ];

      if (rawDigits.length >= 3) {
        orConditions.push({ normalizedPhone: { contains: rawDigits } });
        orConditions.push({
          appointments: {
            some: {
              customerPhone: { contains: rawDigits },
            },
          },
        });
      }

      const words = term.split(/\s+/).filter(Boolean);
      if (words.length > 1) {
        orConditions.push({
          AND: [
            {
              OR: [
                { firstName: { contains: words[0], mode: 'insensitive' } },
                { lastName: { contains: words[0], mode: 'insensitive' } },
              ],
            },
            {
              OR: [
                { firstName: { contains: words[1], mode: 'insensitive' } },
                { lastName: { contains: words[1], mode: 'insensitive' } },
              ],
            },
          ],
        });
      }

      where.OR = orConditions;
    }

    const [total, returningGroups, pageCustomers] = await Promise.all([
      this.prisma.customer.count({ where }),
      this.prisma.appointment.groupBy({
        by: ['customerId'],
        where: {
          customerId: { not: null },
          status: { in: ['CHECKED_IN', 'COMPLETED'] },
          customer: where,
        },
        having: {
          id: {
            _count: {
              gte: 2,
            },
          },
        },
      }),
      this.prisma.customer.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: {
          _count: {
            select: {
              appointments: {
                where: {
                  status: { in: ['CHECKED_IN', 'COMPLETED'] },
                },
              },
            },
          },
        },
      }),
    ]);

    const returningCount = returningGroups.length;
    const newCount = Math.max(0, total - returningCount);

    const customerIds = pageCustomers.map((c) => c.id);

    type AppointmentWithGuests = Prisma.AppointmentGetPayload<{
      include: {
        guests: {
          include: { services: true };
        };
      };
    }>;

    type CustomerWithRelations = (typeof pageCustomers)[0] & {
      appointments?: AppointmentWithGuests[];
    };

    let latestBookingMap = new Map<string, AppointmentWithGuests>();
    let lastCompletedMap = new Map<string, AppointmentWithGuests>();

    if (customerIds.length > 0) {
      const [latestBookings, lastCompletedVisits] = await Promise.all([
        this.prisma.appointment.findMany({
          where: {
            customerId: { in: customerIds },
            source: 'ONLINE',
          },
          distinct: ['customerId'],
          orderBy: [{ customerId: 'asc' }, { startAt: 'desc' }, { id: 'desc' }],
          include: {
            guests: {
              include: { services: true },
              orderBy: { guestIndex: 'asc' },
            },
          },
        }),
        this.prisma.appointment.findMany({
          where: {
            customerId: { in: customerIds },
            status: { in: ['CHECKED_IN', 'COMPLETED'] },
          },
          distinct: ['customerId'],
          orderBy: [{ customerId: 'asc' }, { startAt: 'desc' }, { id: 'desc' }],
          include: {
            guests: {
              include: { services: true },
              orderBy: { guestIndex: 'asc' },
            },
          },
        }),
      ]);

      latestBookingMap = new Map(
        latestBookings.map((b) => [b.customerId as string, b]),
      );
      lastCompletedMap = new Map(
        lastCompletedVisits.map((v) => [v.customerId as string, v]),
      );
    }

    const data = pageCustomers.map((rawCustomer) => {
      const c = rawCustomer as CustomerWithRelations;
      const latestBooking =
        latestBookingMap.get(c.id) || c.appointments?.[0] || null;
      const completedAppointments = c.appointments?.filter(
        (a) => a.status === 'CHECKED_IN' || a.status === 'COMPLETED',
      );
      const lastCompleted =
        lastCompletedMap.get(c.id) || completedAppointments?.[0] || null;

      const displayName =
        [c.firstName, c.lastName].filter(Boolean).join(' ') ||
        latestBooking?.customerName ||
        lastCompleted?.customerName ||
        'Customer';

      const totalCompletedVisits =
        c._count?.appointments ?? completedAppointments?.length ?? 0;

      return {
        id: c.id,
        name: displayName,
        firstName: c.firstName,
        lastName: c.lastName,
        phone: formatPhoneNumber(c.normalizedPhone),
        normalizedPhone: c.normalizedPhone,
        email: c.email || latestBooking?.notes || lastCompleted?.notes || null,
        createdAt: c.createdAt.toISOString(),
        totalCompletedVisits,
        lastCompletedVisit: lastCompleted
          ? {
              id: lastCompleted.id,
              date: (
                lastCompleted.checkedInAt || lastCompleted.startAt
              ).toISOString(),
              status: lastCompleted.status,
              services: this.extractServiceSummary(lastCompleted),
              totalPrice: this.calculateAppointmentTotal(lastCompleted),
            }
          : null,
        latestBooking: latestBooking
          ? {
              id: latestBooking.id,
              startAt: latestBooking.startAt.toISOString(),
              endAt: latestBooking.endAt.toISOString(),
              status: latestBooking.status,
              source: latestBooking.source,
              services: this.extractServiceSummary(latestBooking),
              partySize: latestBooking.partySize || 1,
            }
          : null,
      };
    });

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
      summary: {
        totalCustomers: total,
        returningCount,
        newCount,
      },
    };
  }

  async getCustomerById(id: string, query?: GetCustomerHistoryQueryDto) {
    const customer = await this.prisma.customer.findUnique({
      where: { id },
    });

    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    const sanitizePage = (p?: number) => Math.max(1, p || 1);
    const sanitizeLimit = (l?: number) => Math.min(50, Math.max(1, l || 10));

    const globalPage = sanitizePage(query?.page);
    const globalLimit = sanitizeLimit(query?.limit);

    let bookingPage = globalPage;
    let bookingLimit = globalLimit;
    let checkInPage = globalPage;
    let checkInLimit = globalLimit;
    let claimsPage = globalPage;
    let claimsLimit = globalLimit;

    if (query?.tab === 'bookings') {
      bookingPage = query.bookingPage
        ? sanitizePage(query.bookingPage)
        : globalPage;
      bookingLimit = query.bookingLimit
        ? sanitizeLimit(query.bookingLimit)
        : globalLimit;
      checkInPage = query.checkInPage ? sanitizePage(query.checkInPage) : 1;
      checkInLimit = query.checkInLimit
        ? sanitizeLimit(query.checkInLimit)
        : 10;
      claimsPage = query.claimsPage ? sanitizePage(query.claimsPage) : 1;
      claimsLimit = query.claimsLimit ? sanitizeLimit(query.claimsLimit) : 10;
    } else if (query?.tab === 'checkins') {
      bookingPage = query.bookingPage ? sanitizePage(query.bookingPage) : 1;
      bookingLimit = query.bookingLimit
        ? sanitizeLimit(query.bookingLimit)
        : 10;
      checkInPage = query.checkInPage
        ? sanitizePage(query.checkInPage)
        : globalPage;
      checkInLimit = query.checkInLimit
        ? sanitizeLimit(query.checkInLimit)
        : globalLimit;
      claimsPage = query.claimsPage ? sanitizePage(query.claimsPage) : 1;
      claimsLimit = query.claimsLimit ? sanitizeLimit(query.claimsLimit) : 10;
    } else if (query?.tab === 'claims') {
      bookingPage = query.bookingPage ? sanitizePage(query.bookingPage) : 1;
      bookingLimit = query.bookingLimit
        ? sanitizeLimit(query.bookingLimit)
        : 10;
      checkInPage = query.checkInPage ? sanitizePage(query.checkInPage) : 1;
      checkInLimit = query.checkInLimit
        ? sanitizeLimit(query.checkInLimit)
        : 10;
      claimsPage = query.claimsPage
        ? sanitizePage(query.claimsPage)
        : globalPage;
      claimsLimit = query.claimsLimit
        ? sanitizeLimit(query.claimsLimit)
        : globalLimit;
    } else {
      if (query?.bookingPage) bookingPage = sanitizePage(query.bookingPage);
      if (query?.bookingLimit) bookingLimit = sanitizeLimit(query.bookingLimit);
      if (query?.checkInPage) checkInPage = sanitizePage(query.checkInPage);
      if (query?.checkInLimit) checkInLimit = sanitizeLimit(query.checkInLimit);
      if (query?.claimsPage) claimsPage = sanitizePage(query.claimsPage);
      if (query?.claimsLimit) claimsLimit = sanitizeLimit(query.claimsLimit);
    }

    const bookingWhere: Prisma.AppointmentWhereInput = {
      customerId: id,
      source: 'ONLINE',
    };

    const checkInWhere: Prisma.AppointmentWhereInput = {
      customerId: id,
      checkedInAt: { not: null },
    };

    const claimsWhere: Prisma.CheckinRewardClaimWhereInput = {
      customerId: id,
    };

    const now = new Date();

    const [
      totalAppointments,
      totalCompletedVisits,
      upcomingAppointmentsCount,
      firstVisit,
      lastCompleted,
      latestBooking,
      spendResult,
      bookingRecords,
      totalCheckIns,
      checkInRecords,
      totalClaims,
      claimRecords,
    ] = await Promise.all([
      // 1. Total online bookings count (excludes pure walk-in check-ins)
      this.prisma.appointment.count({ where: bookingWhere }),
      // 2. Completed visits count
      this.prisma.appointment.count({
        where: {
          customerId: id,
          status: { in: ['CHECKED_IN', 'COMPLETED'] },
        },
      }),
      // 3. Upcoming online bookings count
      this.prisma.appointment.count({
        where: {
          ...bookingWhere,
          status: { in: ['CONFIRMED', 'PENDING'] },
          startAt: { gte: now },
        },
      }),
      // 4. First completed visit (earliest startAt)
      this.prisma.appointment.findFirst({
        where: {
          customerId: id,
          status: { in: ['CHECKED_IN', 'COMPLETED'] },
        },
        orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
        select: { checkedInAt: true, startAt: true },
      }),
      // 5. Last completed visit (latest startAt)
      this.prisma.appointment.findFirst({
        where: {
          customerId: id,
          status: { in: ['CHECKED_IN', 'COMPLETED'] },
        },
        orderBy: [{ startAt: 'desc' }, { id: 'desc' }],
        select: { checkedInAt: true, startAt: true },
      }),
      // 6. Latest online booking regardless of status
      this.prisma.appointment.findFirst({
        where: bookingWhere,
        orderBy: [{ startAt: 'desc' }, { id: 'desc' }],
        include: {
          guests: {
            include: { services: true },
            orderBy: { guestIndex: 'asc' },
          },
        },
      }),
      // 7. Total spend aggregation across guests of completed visits
      this.prisma.appointmentGuest.aggregate({
        _sum: { totalPrice: true },
        where: {
          appointment: {
            customerId: id,
            status: { in: ['CHECKED_IN', 'COMPLETED'] },
          },
        },
      }),
      // 8. Paginated online booking records (excludes pure walk-in check-ins)
      this.prisma.appointment.findMany({
        where: bookingWhere,
        skip: (bookingPage - 1) * bookingLimit,
        take: bookingLimit,
        orderBy: [{ startAt: 'desc' }, { id: 'desc' }],
        include: {
          guests: {
            include: { services: true },
            orderBy: { guestIndex: 'asc' },
          },
        },
      }),
      // 9. Total check-ins count
      this.prisma.appointment.count({ where: checkInWhere }),
      // 10. Paginated check-in records
      this.prisma.appointment.findMany({
        where: checkInWhere,
        skip: (checkInPage - 1) * checkInLimit,
        take: checkInLimit,
        orderBy: [{ checkedInAt: 'desc' }, { startAt: 'desc' }, { id: 'desc' }],
        include: {
          guests: {
            include: { services: true },
            orderBy: { guestIndex: 'asc' },
          },
        },
      }),
      // 11. Total reward claims count
      this.prisma.checkinRewardClaim.count({ where: claimsWhere }),
      // 12. Paginated reward claims records
      this.prisma.checkinRewardClaim.findMany({
        where: claimsWhere,
        skip: (claimsPage - 1) * claimsLimit,
        take: claimsLimit,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: {
          event: {
            select: { id: true, name: true },
          },
        },
      }),
    ]);

    const displayName =
      [customer.firstName, customer.lastName].filter(Boolean).join(' ') ||
      latestBooking?.customerName ||
      checkInRecords[0]?.customerName ||
      'Customer';

    const totalSpend = Number(spendResult?._sum?.totalPrice || 0).toFixed(2);

    return {
      customer: {
        id: customer.id,
        name: displayName,
        firstName: customer.firstName,
        lastName: customer.lastName,
        phone: formatPhoneNumber(customer.normalizedPhone),
        normalizedPhone: customer.normalizedPhone,
        email: customer.email,
        createdAt: customer.createdAt.toISOString(),
        updatedAt: customer.updatedAt.toISOString(),
      },
      activitySummary: {
        totalCompletedVisits,
        totalAppointments,
        upcomingAppointmentsCount,
        totalSpend,
        firstVisitDate: firstVisit
          ? (firstVisit.checkedInAt || firstVisit.startAt).toISOString()
          : null,
        lastCompletedVisitDate: lastCompleted
          ? (lastCompleted.checkedInAt || lastCompleted.startAt).toISOString()
          : null,
        latestBooking: latestBooking
          ? {
              id: latestBooking.id,
              startAt: latestBooking.startAt.toISOString(),
              endAt: latestBooking.endAt.toISOString(),
              status: latestBooking.status,
              source: latestBooking.source,
              servicesSummary: this.extractServiceSummary(latestBooking),
              totalPrice: this.calculateAppointmentTotal(latestBooking),
            }
          : null,
      },
      bookingHistory: {
        data: bookingRecords.map((a) => ({
          id: a.id,
          startAt: a.startAt.toISOString(),
          endAt: a.endAt.toISOString(),
          status: a.status,
          source: a.source,
          partySize: a.partySize || 1,
          notes: a.notes,
          checkedInAt: a.checkedInAt ? a.checkedInAt.toISOString() : null,
          servicesSummary: this.extractServiceSummary(a),
          totalPrice: this.calculateAppointmentTotal(a),
          createdAt: a.createdAt.toISOString(),
        })),
        meta: {
          total: totalAppointments,
          page: bookingPage,
          limit: bookingLimit,
          totalPages: Math.ceil(totalAppointments / bookingLimit) || 1,
        },
      },
      checkInHistory: {
        data: checkInRecords.map((a) => ({
          id: a.id,
          checkedInAt: (a.checkedInAt || a.startAt).toISOString(),
          checkInBusinessDate: a.checkInBusinessDate,
          source: a.source,
          status: a.status,
          partySize: a.partySize || 1,
          servicesSummary: this.extractServiceSummary(a),
          totalPrice: this.calculateAppointmentTotal(a),
        })),
        meta: {
          total: totalCheckIns,
          page: checkInPage,
          limit: checkInLimit,
          totalPages: Math.ceil(totalCheckIns / checkInLimit) || 1,
        },
      },
      rewardClaims: {
        data: claimRecords.map((c) => ({
          id: c.id,
          eventId: c.eventId,
          eventName: c.event?.name || 'Promotion',
          claimCode: c.claimCode,
          rewardSummary: c.rewardSummary,
          visitsCompleted: c.visitsCompleted,
          isRedeemed: c.isRedeemed,
          redeemedAt: c.redeemedAt ? c.redeemedAt.toISOString() : null,
          createdAt: c.createdAt.toISOString(),
        })),
        meta: {
          total: totalClaims,
          page: claimsPage,
          limit: claimsLimit,
          totalPages: Math.ceil(totalClaims / claimsLimit) || 1,
        },
      },
    };
  }

  async updateCustomer(id: string, dto: UpdateCustomerDto) {
    const customer = await this.prisma.customer.findUnique({
      where: { id },
    });

    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    const data: Prisma.CustomerUpdateInput = {};

    if (dto.phone !== undefined) {
      const cleanDigits = dto.phone.replace(/\D/g, '');
      if (cleanDigits.length < 10) {
        throw new BadRequestException(
          'Phone number must contain at least 10 digits',
        );
      }
      const normalized = normalizePhone(dto.phone);
      if (!normalized) {
        throw new BadRequestException('Invalid phone number');
      }

      if (normalized !== customer.normalizedPhone) {
        // Safe check for duplicate phone conflicts
        const existing = await this.prisma.customer.findUnique({
          where: { normalizedPhone: normalized },
        });
        if (existing && existing.id !== id) {
          throw new ConflictException(
            'Another customer already exists with this phone number',
          );
        }
        data.normalizedPhone = normalized;
      }
    }

    if (dto.name !== undefined) {
      const trimmed = dto.name.trim();
      if (trimmed.length > 0) {
        const parts = trimmed.split(/\s+/);
        data.firstName = parts[0];
        data.lastName = parts.slice(1).join(' ') || null;
      }
    }

    if (dto.email !== undefined) {
      data.email = dto.email ? dto.email.trim().toLowerCase() : null;
    }

    try {
      const updated = await this.prisma.customer.update({
        where: { id },
        data,
      });

      return {
        id: updated.id,
        name:
          [updated.firstName, updated.lastName].filter(Boolean).join(' ') ||
          'Customer',
        firstName: updated.firstName,
        lastName: updated.lastName,
        phone: formatPhoneNumber(updated.normalizedPhone),
        normalizedPhone: updated.normalizedPhone,
        email: updated.email,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Another customer already exists with this phone number',
        );
      }
      throw error;
    }
  }
}
