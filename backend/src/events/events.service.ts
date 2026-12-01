import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateEventDto, UpdateEventDto } from './dto/event.dto';
import {
  GetClaimsQueryDto,
  ClaimStatusFilter,
} from './dto/get-claims-query.dto';
import { CheckinEvent, Prisma } from '@prisma/client';

export interface EventEvaluationResult {
  hasEvent: boolean;
  triggerType?: 'VISIT_COUNT' | 'FIRST_VISIT' | 'EVERY_VISIT';
  eventId?: string;
  eventName?: string;
  targetVisits?: number;
  currentVisits?: number;
  remainingVisits?: number;
  isUnlocked?: boolean;
  claimCode?: string;
  rewardSummary?: string;
  message?: string;
}

@Injectable()
export class EventsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Returns the primary active event for the salon.
   */
  async getActiveEvent(): Promise<CheckinEvent | null> {
    const now = new Date();
    return this.prisma.checkinEvent.findFirst({
      where: {
        isActive: true,
        OR: [
          { startDate: null, endDate: null },
          { startDate: { lte: now }, endDate: null },
          { startDate: null, endDate: { gte: now } },
          { startDate: { lte: now }, endDate: { gte: now } },
        ],
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getAllEvents() {
    return this.prisma.checkinEvent.findMany({
      include: {
        _count: {
          select: { claims: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getEventById(id: string) {
    const event = await this.prisma.checkinEvent.findUnique({
      where: { id },
      include: {
        _count: {
          select: { claims: true },
        },
      },
    });
    if (!event) throw new NotFoundException('Event not found');
    return event;
  }

  async createEvent(dto: CreateEventDto) {
    // If activating this event, optionally deactivate older active events for clarity
    if (dto.isActive) {
      await this.prisma.checkinEvent.updateMany({
        where: { isActive: true },
        data: { isActive: false },
      });
    }

    return this.prisma.checkinEvent.create({
      data: {
        name: dto.name,
        description: dto.description || null,
        triggerType: dto.triggerType || 'VISIT_COUNT',
        targetVisits: dto.targetVisits || 5,
        rewardType: dto.rewardType || 'FIXED_AMOUNT',
        rewardValue: dto.rewardValue !== undefined ? dto.rewardValue : 10,
        rewardTitle: dto.rewardTitle,
        customMessage: dto.customMessage || null,
        isActive: dto.isActive !== undefined ? dto.isActive : true,
        startDate: dto.startDate ? new Date(dto.startDate) : null,
        endDate: dto.endDate ? new Date(dto.endDate) : null,
      },
    });
  }

  async updateEvent(id: string, dto: UpdateEventDto) {
    await this.getEventById(id);

    if (dto.isActive) {
      await this.prisma.checkinEvent.updateMany({
        where: { id: { not: id }, isActive: true },
        data: { isActive: false },
      });
    }

    return this.prisma.checkinEvent.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description }
          : {}),
        ...(dto.triggerType !== undefined
          ? { triggerType: dto.triggerType }
          : {}),
        ...(dto.targetVisits !== undefined
          ? { targetVisits: dto.targetVisits }
          : {}),
        ...(dto.rewardType !== undefined ? { rewardType: dto.rewardType } : {}),
        ...(dto.rewardValue !== undefined
          ? { rewardValue: dto.rewardValue }
          : {}),
        ...(dto.rewardTitle !== undefined
          ? { rewardTitle: dto.rewardTitle }
          : {}),
        ...(dto.customMessage !== undefined
          ? { customMessage: dto.customMessage }
          : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.startDate !== undefined
          ? { startDate: dto.startDate ? new Date(dto.startDate) : null }
          : {}),
        ...(dto.endDate !== undefined
          ? { endDate: dto.endDate ? new Date(dto.endDate) : null }
          : {}),
      },
    });
  }

  async toggleEvent(id: string) {
    const event = await this.getEventById(id);
    const newStatus = !event.isActive;

    if (newStatus) {
      // Deactivate others
      await this.prisma.checkinEvent.updateMany({
        where: { id: { not: id }, isActive: true },
        data: { isActive: false },
      });
    }

    return this.prisma.checkinEvent.update({
      where: { id },
      data: { isActive: newStatus },
    });
  }

  async deleteEvent(id: string) {
    await this.getEventById(id);
    return this.prisma.checkinEvent.delete({
      where: { id },
    });
  }

  async getClaims(
    queryParam?:
      | GetClaimsQueryDto
      | Partial<GetClaimsQueryDto>
      | boolean
      | string,
  ) {
    // 1. Resolve query params
    let query: Partial<GetClaimsQueryDto> = {};
    if (typeof queryParam === 'boolean') {
      query = { isRedeemed: queryParam ? 'true' : 'false' };
    } else if (typeof queryParam === 'string') {
      query = { isRedeemed: queryParam };
    } else if (queryParam) {
      query = queryParam;
    }

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(query.limit) || 10));
    const skip = (page - 1) * limit;

    // 2. Base conditions: eventId & search (applied to BOTH summary and table)
    const baseConditions: Prisma.CheckinRewardClaimWhereInput[] = [];

    // 2a. Event filter
    if (
      query.eventId &&
      query.eventId.trim() !== '' &&
      query.eventId.trim().toUpperCase() !== 'ALL'
    ) {
      baseConditions.push({ eventId: query.eventId.trim() });
    }

    // 2b. Search filter
    if (query.search && query.search.trim() !== '') {
      const term = query.search.trim();
      const rawDigits = term.replace(/\D/g, '');

      const searchOr: Prisma.CheckinRewardClaimWhereInput[] = [
        { customerName: { contains: term, mode: 'insensitive' } },
        { customerPhone: { contains: term, mode: 'insensitive' } },
        { claimCode: { contains: term, mode: 'insensitive' } },
        { rewardSummary: { contains: term, mode: 'insensitive' } },
        { event: { name: { contains: term, mode: 'insensitive' } } },
      ];

      if (rawDigits.length > 0) {
        if (rawDigits !== term) {
          searchOr.push({ customerPhone: { contains: rawDigits } });
        }

        const d10 =
          rawDigits.length === 11 && rawDigits.startsWith('1')
            ? rawDigits.slice(1)
            : rawDigits.length > 10
              ? rawDigits.slice(-10)
              : rawDigits;

        if (d10 !== rawDigits && d10.length >= 7) {
          searchOr.push({ customerPhone: { contains: d10 } });
        }

        // Search against Customer.normalizedPhone relation
        if (rawDigits.length >= 3) {
          searchOr.push({
            customer: { normalizedPhone: { contains: rawDigits } },
          });
          if (d10 !== rawDigits) {
            searchOr.push({
              customer: { normalizedPhone: { contains: d10 } },
            });
          }
        }

        // US formatted variants on unnormalized customerPhone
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
              searchOr.push({ customerPhone: { contains: variant } });
            }
          }
        }
      }

      const words = term.split(/\s+/).filter(Boolean);
      if (words.length > 1) {
        searchOr.push({
          AND: words.map((w) => ({
            customerName: { contains: w, mode: 'insensitive' },
          })),
        });
      }

      baseConditions.push({ OR: searchOr });
    }

    const baseWhere: Prisma.CheckinRewardClaimWhereInput =
      baseConditions.length > 0 ? { AND: baseConditions } : {};

    // 3. Resolve status filter for table data
    let activeStatus: ClaimStatusFilter = ClaimStatusFilter.ALL;
    if (query.status) {
      const upper = String(query.status).trim().toUpperCase();
      if (upper === 'PENDING' || upper === 'REDEEMED') {
        activeStatus = upper as ClaimStatusFilter;
      }
    } else if (query.isRedeemed !== undefined && query.isRedeemed !== null) {
      const lower = String(query.isRedeemed).trim().toLowerCase();
      if (lower === 'true') {
        activeStatus = ClaimStatusFilter.REDEEMED;
      } else if (lower === 'false') {
        activeStatus = ClaimStatusFilter.PENDING;
      }
    }

    const tableConditions: Prisma.CheckinRewardClaimWhereInput[] = [
      ...baseConditions,
    ];
    if (activeStatus === ClaimStatusFilter.PENDING) {
      tableConditions.push({ isRedeemed: false });
    } else if (activeStatus === ClaimStatusFilter.REDEEMED) {
      tableConditions.push({ isRedeemed: true });
    }

    const tableWhere: Prisma.CheckinRewardClaimWhereInput =
      tableConditions.length > 0 ? { AND: tableConditions } : {};

    // 4. Concurrently compute summary counts & fetch paginated records
    const [totalClaims, pendingCount, redeemedCount, claims] =
      await Promise.all([
        this.prisma.checkinRewardClaim.count({ where: baseWhere }),
        this.prisma.checkinRewardClaim.count({
          where: {
            AND: [...baseConditions, { isRedeemed: false }],
          },
        }),
        this.prisma.checkinRewardClaim.count({
          where: {
            AND: [...baseConditions, { isRedeemed: true }],
          },
        }),
        this.prisma.checkinRewardClaim.findMany({
          where: tableWhere,
          include: {
            event: {
              select: {
                name: true,
                rewardType: true,
                rewardTitle: true,
              },
            },
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip,
          take: limit,
        }),
      ]);

    const total =
      activeStatus === ClaimStatusFilter.PENDING
        ? pendingCount
        : activeStatus === ClaimStatusFilter.REDEEMED
          ? redeemedCount
          : totalClaims;

    const totalPages = Math.ceil(total / limit) || 1;

    return {
      data: claims,
      meta: {
        total,
        page,
        limit,
        totalPages,
      },
      summary: {
        totalClaims,
        pendingCount,
        redeemedCount,
      },
    };
  }

  async redeemClaim(claimId: string, adminUserId?: string) {
    const claim = await this.prisma.checkinRewardClaim.findUnique({
      where: { id: claimId },
    });
    if (!claim) throw new NotFoundException('Reward claim not found');
    if (claim.isRedeemed)
      throw new BadRequestException('Reward has already been redeemed');

    return this.prisma.checkinRewardClaim.update({
      where: { id: claimId },
      data: {
        isRedeemed: true,
        redeemedAt: new Date(),
        redeemedByAdminId: adminUserId || null,
      },
    });
  }

  /**
   * Evaluates active promotion for customer check-in and records reward claims.
   * Runs inside an optional transaction.
   */
  async evaluateCustomerCheckin(
    customerId: string,
    customerPhone: string,
    customerName: string,
    txClient?: Prisma.TransactionClient,
  ): Promise<EventEvaluationResult> {
    const client = txClient || this.prisma;
    const now = new Date();

    const activeEvent = await client.checkinEvent.findFirst({
      where: {
        isActive: true,
        OR: [
          { startDate: null, endDate: null },
          { startDate: { lte: now }, endDate: null },
          { startDate: null, endDate: { gte: now } },
          { startDate: { lte: now }, endDate: { gte: now } },
        ],
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!activeEvent) {
      return { hasEvent: false };
    }

    const firstName = customerName.split(' ')[0] || 'Friend';

    // Determine effective campaign start date: explicit startDate or when event was created
    const effectiveStartDate = activeEvent.startDate
      ? new Date(activeEvent.startDate)
      : new Date(activeEvent.createdAt);

    // Count customer valid visits within this campaign period
    const campaignVisits = await client.appointment.count({
      where: {
        customerId,
        status: { in: ['CHECKED_IN', 'COMPLETED'] },
        OR: [
          { checkedInAt: { gte: effectiveStartDate } },
          { startAt: { gte: effectiveStartDate } },
        ],
      },
    });

    // Count all-time visits
    const lifetimeVisits = await client.appointment.count({
      where: {
        customerId,
        status: { in: ['CHECKED_IN', 'COMPLETED'] },
      },
    });

    // Count previous reward claims this customer earned under this event
    const previousClaimsCount = await client.checkinRewardClaim.count({
      where: {
        customerId,
        eventId: activeEvent.id,
      },
    });

    // Handle DIFFERENT TRIGGER TYPES:
    if (activeEvent.triggerType === 'FIRST_VISIT') {
      // Unlocks if customer hasn't claimed yet AND it's their 1st check-in during this campaign or lifetime
      const isFirst =
        previousClaimsCount === 0 &&
        (campaignVisits <= 1 || lifetimeVisits <= 1);
      if (isFirst) {
        const claimCode = `VIP-${Math.floor(1000 + Math.random() * 9000)}`;
        await client.checkinRewardClaim.create({
          data: {
            eventId: activeEvent.id,
            customerId,
            customerPhone,
            customerName,
            claimCode,
            rewardSummary: activeEvent.rewardTitle,
            visitsCompleted: 1,
            isRedeemed: false,
          },
        });

        let welcomeMsg = `🎉 Welcome to VIP Nails & Spa, ${firstName}! You've unlocked our Welcome Perk: ${activeEvent.rewardTitle}!`;
        if (activeEvent.customMessage) {
          welcomeMsg = activeEvent.customMessage
            .replace('{name}', firstName)
            .replace('{reward}', activeEvent.rewardTitle);
        }

        return {
          hasEvent: true,
          triggerType: 'FIRST_VISIT',
          eventId: activeEvent.id,
          eventName: activeEvent.name,
          targetVisits: 1,
          currentVisits: 1,
          remainingVisits: 0,
          isUnlocked: true,
          claimCode,
          rewardSummary: activeEvent.rewardTitle,
          message: welcomeMsg,
        };
      }

      return {
        hasEvent: true,
        triggerType: 'FIRST_VISIT',
        eventId: activeEvent.id,
        eventName: activeEvent.name,
        targetVisits: 1,
        currentVisits: 0,
        remainingVisits: 0,
        isUnlocked: false,
        rewardSummary: activeEvent.rewardTitle,
        message: `Welcome back, ${firstName}! (First-visit perk already claimed or applies to new guests)`,
      };
    }

    if (activeEvent.triggerType === 'EVERY_VISIT') {
      const claimCode = `VIP-${Math.floor(1000 + Math.random() * 9000)}`;
      await client.checkinRewardClaim.create({
        data: {
          eventId: activeEvent.id,
          customerId,
          customerPhone,
          customerName,
          claimCode,
          rewardSummary: activeEvent.rewardTitle,
          visitsCompleted: Math.max(campaignVisits, 1),
          isRedeemed: false,
        },
      });

      let everyMsg = `🎉 Check-in Reward: You've unlocked ${activeEvent.rewardTitle} today!`;
      if (activeEvent.customMessage) {
        everyMsg = activeEvent.customMessage
          .replace('{name}', firstName)
          .replace('{reward}', activeEvent.rewardTitle);
      }

      return {
        hasEvent: true,
        triggerType: 'EVERY_VISIT',
        eventId: activeEvent.id,
        eventName: activeEvent.name,
        targetVisits: 1,
        currentVisits: 1,
        remainingVisits: 0,
        isUnlocked: true,
        claimCode,
        rewardSummary: activeEvent.rewardTitle,
        message: everyMsg,
      };
    }

    // Default: VISIT_COUNT (Recurring Stamp card)
    const target = activeEvent.targetVisits || 5;
    // Current cycle progress (1-indexed within the current target block)
    const currentProgress = campaignVisits - previousClaimsCount * target;

    // Check if this visit unlocks the milestone
    if (currentProgress >= target) {
      const claimCode = `VIP-${Math.floor(1000 + Math.random() * 9000)}`;
      await client.checkinRewardClaim.create({
        data: {
          eventId: activeEvent.id,
          customerId,
          customerPhone,
          customerName,
          claimCode,
          rewardSummary: activeEvent.rewardTitle,
          visitsCompleted: campaignVisits,
          isRedeemed: false,
        },
      });

      let unlockedMsg = `🎉 Congratulations ${firstName}! You've completed ${target}/${target} visits and unlocked: ${activeEvent.rewardTitle}!`;
      if (activeEvent.customMessage) {
        unlockedMsg = activeEvent.customMessage
          .replace('{name}', firstName)
          .replace('{current}', String(target))
          .replace('{target}', String(target))
          .replace('{remaining}', '0')
          .replace('{reward}', activeEvent.rewardTitle);
      }

      return {
        hasEvent: true,
        triggerType: 'VISIT_COUNT',
        eventId: activeEvent.id,
        eventName: activeEvent.name,
        targetVisits: target,
        currentVisits: target,
        remainingVisits: 0,
        isUnlocked: true,
        claimCode,
        rewardSummary: activeEvent.rewardTitle,
        message: unlockedMsg,
      };
    }

    const current = Math.max(currentProgress, 1);
    const remaining = Math.max(target - current, 1);

    let progressMsg = `Welcome back, ${firstName}! You've completed ${current}/${target} visits. Just ${remaining} more to unlock ${activeEvent.rewardTitle}!`;
    if (activeEvent.customMessage) {
      progressMsg = activeEvent.customMessage
        .replace('{name}', firstName)
        .replace('{current}', String(current))
        .replace('{target}', String(target))
        .replace('{remaining}', String(remaining))
        .replace('{reward}', activeEvent.rewardTitle);
    }

    return {
      hasEvent: true,
      triggerType: 'VISIT_COUNT',
      eventId: activeEvent.id,
      eventName: activeEvent.name,
      targetVisits: target,
      currentVisits: current,
      remainingVisits: remaining,
      isUnlocked: false,
      rewardSummary: activeEvent.rewardTitle,
      message: progressMsg,
    };
  }
}
