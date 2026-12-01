import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
  Inject,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AppointmentsService } from '../appointments/appointments.service';
import {
  getBusinessDateString,
  getBusinessDateBoundaries,
} from '../utils/date.util';
import { normalizePhone } from '../utils/phone.util';
import { Prisma } from '@prisma/client';
import * as crypto from 'crypto';
import * as argon2 from 'argon2';
import { EventsService } from '../events/events.service';
import { PoliciesService } from '../policies/policies.service';
import {
  PolicyType,
  AgreementSource,
} from '../policies/constants/policies.constant';
import { CheckInOnlineDto } from './dto/checkin-online.dto';
import {
  OPERATIONAL_EVENT_BUS,
  type OperationalEventBus,
} from '../operational-events/operational-event-bus';
import { emitCheckInCompletedSafe } from '../operational-events/operational-events.types';

@Injectable()
export class KioskService {
  private readonly logger = new Logger(KioskService.name);

  constructor(
    private prisma: PrismaService,
    private appointmentsService: AppointmentsService,
    private eventsService: EventsService,
    private policiesService: PoliciesService,
    @Inject(OPERATIONAL_EVENT_BUS)
    private readonly operationalEventBus: OperationalEventBus,
  ) {}

  async getActiveEvent() {
    const event = await this.eventsService.getActiveEvent();
    if (!event) return { hasEvent: false };
    return {
      hasEvent: true,
      event: {
        id: event.id,
        name: event.name,
        description: event.description,
        triggerType: event.triggerType,
        targetVisits: event.targetVisits,
        rewardType: event.rewardType,
        rewardValue: Number(event.rewardValue),
        rewardTitle: event.rewardTitle,
        bannerMessage:
          event.description?.trim() &&
          !event.description.includes('Check in 5 times to unlock $10 OFF')
            ? event.description.trim()
            : event.triggerType === 'FIRST_VISIT'
              ? `Welcome Special: Check in today to unlock ${event.rewardTitle}!`
              : event.triggerType === 'EVERY_VISIT'
                ? `Special Offer: Check in today to unlock ${event.rewardTitle}!`
                : `Check in ${event.targetVisits} times to unlock ${event.rewardTitle}!`,
      },
    };
  }

  // --- ADMIN DOMAIN ---

  async generateSetupCode(): Promise<string> {
    const code = Math.floor(100000 + Math.random() * 900000).toString(); // 6 digit
    const codeHash = await argon2.hash(code);

    // Expire in 15 mins
    const expiresAt = new Date();
    expiresAt.setMinutes(expiresAt.getMinutes() + 15);

    await this.prisma.kioskSetupCode.create({
      data: {
        codeHash,
        expiresAt,
      },
    });

    return code;
  }

  async revokeDevice(deviceId: string) {
    const device = await this.prisma.kioskDevice.findUnique({
      where: { id: deviceId },
    });
    if (!device) throw new NotFoundException('Device not found');

    await this.prisma.$transaction([
      this.prisma.kioskDevice.update({
        where: { id: deviceId },
        data: { status: 'REVOKED', revokedAt: new Date() },
      }),
      this.prisma.kioskSession.updateMany({
        where: { deviceId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
  }

  async listDevices() {
    return this.prisma.kioskDevice.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        status: true,
        createdAt: true,
        lastUsedAt: true,
        revokedAt: true,
      },
    });
  }

  // --- KIOSK DOMAIN ---

  async enrollKiosk(code: string, deviceName: string) {
    // Basic brute-force prevention could be done by rate-limiting middleware,
    // but here we just find valid codes
    const setupCodes = await this.prisma.kioskSetupCode.findMany({
      where: {
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
    });

    let matchedCodeId: string | null = null;
    for (const sc of setupCodes) {
      if (await argon2.verify(sc.codeHash, code)) {
        matchedCodeId = sc.id;
        break;
      }
    }

    if (!matchedCodeId) {
      throw new UnauthorizedException('Invalid or expired setup code');
    }

    return await this.prisma.$transaction(async (tx) => {
      // Mark code as used
      await tx.kioskSetupCode.update({
        where: { id: matchedCodeId },
        data: { usedAt: new Date() },
      });

      // Create device
      const device = await tx.kioskDevice.create({
        data: { name: deviceName },
      });

      // Create session
      const sessionToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto
        .createHash('sha256')
        .update(sessionToken)
        .digest('hex');

      const expiresAt = new Date();
      expiresAt.setFullYear(expiresAt.getFullYear() + 1); // 1 year session for kiosk

      await tx.kioskSession.create({
        data: {
          deviceId: device.id,
          tokenHash,
          expiresAt,
        },
      });

      return { sessionToken, deviceId: device.id };
    });
  }

  async validateSession(sessionToken: string) {
    if (!sessionToken) return null;

    const tokenHash = crypto
      .createHash('sha256')
      .update(sessionToken)
      .digest('hex');
    const session = await this.prisma.kioskSession.findUnique({
      where: { tokenHash },
      include: { device: true },
    });

    if (!session) return null;
    if (session.revokedAt) return null;
    if (session.expiresAt < new Date()) return null;
    if (session.device.status !== 'ACTIVE') return null;

    // Update lastUsedAt in background
    this.prisma.kioskDevice
      .update({
        where: { id: session.device.id },
        data: { lastUsedAt: new Date() },
      })
      .catch(() => {});

    return session.device;
  }

  // --- CHECK-IN DOMAIN ---

  async lookupCustomer(phone: string) {
    if (!phone) {
      return { isExisting: false, customerName: null };
    }
    const rawDigits = phone.replace(/\D/g, '');
    const last10 = rawDigits.slice(-10);
    const normalized = normalizePhone(phone);

    // Variants to cover legacy unnormalized, normalized with +1, and raw digits
    const searchVariants = Array.from(
      new Set([phone, normalized, rawDigits, last10, `+1${last10}`]),
    ).filter(Boolean);

    const customer = await this.prisma.customer.findFirst({
      where: {
        normalizedPhone: { in: searchVariants },
      },
      include: {
        appointments: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    if (customer) {
      const name =
        [customer.firstName, customer.lastName].filter(Boolean).join(' ') ||
        customer.appointments[0]?.customerName ||
        null;
      if (name) {
        const hasActiveConsent =
          await this.policiesService.hasActiveTermsConsent(
            this.prisma,
            customer.id,
          );
        return {
          isExisting: true,
          customerName: name,
          hasActiveConsent,
        };
      }
    }

    // Fallback: search appointments directly
    if (last10.length >= 7) {
      const last4 = last10.slice(-4);
      const appts = await this.prisma.appointment.findMany({
        where: {
          customerPhone: { contains: last4 },
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
      });

      const matchedAppt = appts.find((a) => {
        if (!a.customerPhone) return false;
        const apptDigits = a.customerPhone.replace(/\D/g, '');
        return apptDigits.endsWith(last10) || apptDigits === rawDigits;
      });

      if (matchedAppt?.customerName) {
        let hasActiveConsent = false;
        if (matchedAppt.customerId) {
          hasActiveConsent = await this.policiesService.hasActiveTermsConsent(
            this.prisma,
            matchedAppt.customerId,
          );
        } else {
          hasActiveConsent =
            await this.policiesService.hasAppointmentTermsConsent(
              this.prisma,
              matchedAppt.id,
            );
        }
        return {
          isExisting: true,
          customerName: matchedAppt.customerName,
          hasActiveConsent,
        };
      }
    }

    return {
      isExisting: false,
      customerName: null,
      hasActiveConsent: false,
    };
  }

  async checkInOnline(
    appointmentId: string,
    consentDto?: CheckInOnlineDto,
    context?: {
      kioskDeviceId?: string;
      ipAddress?: string;
      userAgent?: string;
    },
  ) {
    const appt = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
    });
    if (!appt) throw new NotFoundException('Appointment not found');

    if (appt.status === 'CHECKED_IN') {
      // Idempotency check: if it's already checked in, return sanitized confirmation
      return {
        id: appt.id,
        status: appt.status,
        source: appt.source,
        checkedInAt: appt.checkedInAt,
        customerName: appt.customerName,
        customerId: appt.customerId,
      };
    }

    if (appt.status !== 'CONFIRMED') {
      throw new BadRequestException(
        'Only CONFIRMED appointments can be checked in',
      );
    }

    // Verify consent for THIS appointment specifically (legacy bookings or missing current version)
    const hasConsent = await this.policiesService.hasAppointmentTermsConsent(
      this.prisma,
      appt.id,
    );

    let policyConsent: {
      version: string;
      hash: string;
      retainUntil: Date;
    } | null = null;
    if (!hasConsent) {
      if (consentDto?.acceptedTerms !== true) {
        throw new BadRequestException(
          'Terms of Service agreement required prior to check-in for this appointment',
        );
      }
      policyConsent = this.policiesService.verifyConsent({
        acceptedTerms: consentDto.acceptedTerms,
        clientPolicyVersion: consentDto.clientPolicyVersion,
      });
    }

    const settings = await this.prisma.businessSettings.findFirst();
    if (!settings) throw new BadRequestException('Business settings not found');

    const businessDate = getBusinessDateString(new Date(), settings.timezone);

    try {
      const txResult = await this.prisma.$transaction(async (tx) => {
        // Resolve customerId if missing on legacy appointment
        let resolvedCustomerId = appt.customerId;
        if (!resolvedCustomerId) {
          const rawDigits = (appt.customerPhone || '').replace(/\D/g, '');
          const normalizedPhone =
            rawDigits.length >= 10 ? normalizePhone(appt.customerPhone) : null;
          if (!normalizedPhone) {
            throw new BadRequestException(
              'Cannot complete check-in: Customer profile missing or invalid phone number. Please see the front desk for assistance.',
            );
          }

          let customer = await tx.customer.findUnique({
            where: { normalizedPhone },
          });

          if (!customer) {
            const nameParts = (appt.customerName || '').trim().split(' ');
            const firstName = nameParts[0] || null;
            const lastName = nameParts.slice(1).join(' ') || null;
            try {
              customer = await tx.customer.create({
                data: {
                  firstName,
                  lastName,
                  normalizedPhone,
                },
              });
            } catch (e) {
              customer = await tx.customer.findUnique({
                where: { normalizedPhone },
              });
              if (!customer) throw e;
            }
          }

          if (!customer?.id) {
            throw new BadRequestException(
              'Cannot complete check-in: Customer profile missing or invalid phone number. Please see the front desk for assistance.',
            );
          }
          resolvedCustomerId = customer.id;
        }

        // Spam prevention: Check if customer has already checked in today on another appointment
        const alreadyCheckedInToday = await tx.appointment.findFirst({
          where: {
            customerId: resolvedCustomerId,
            checkInBusinessDate: businessDate,
            status: { in: ['CHECKED_IN', 'COMPLETED'] },
            id: { not: appointmentId },
          },
        });

        if (alreadyCheckedInToday) {
          throw new ConflictException('Customer has already checked in today');
        }

        const checkedInAt = new Date();

        // Atomically transition from CONFIRMED -> CHECKED_IN
        // updateMany ensures that only a single concurrent request transitions the appointment
        const updateResult = await tx.appointment.updateMany({
          where: {
            id: appointmentId,
            status: 'CONFIRMED',
          },
          data: {
            status: 'CHECKED_IN',
            checkedInAt,
            checkInBusinessDate: businessDate,
            customerId: resolvedCustomerId,
          },
        });

        if (updateResult.count === 0) {
          // Concurrency check: another request already updated this appointment
          const current = await tx.appointment.findUnique({
            where: { id: appointmentId },
            select: {
              id: true,
              status: true,
              source: true,
              checkedInAt: true,
              customerName: true,
              customerId: true,
            },
          });
          if (current && current.status === 'CHECKED_IN') {
            return { ...current, didCheckIn: false as const };
          }
          throw new ConflictException(
            'Appointment is no longer eligible for check-in',
          );
        }

        // Only the winning update records the policy agreement
        if (policyConsent) {
          await this.policiesService.recordAgreement(tx, {
            customerId: resolvedCustomerId,
            appointmentId: appt.id,
            source: AgreementSource.KIOSK_ONLINE,
            policyType: PolicyType.TERMS_OF_SERVICE,
            kioskDeviceId: context?.kioskDeviceId,
            ipAddress: context?.ipAddress,
            userAgent: context?.userAgent,
          });
        }

        const eventProgress = await this.eventsService.evaluateCustomerCheckin(
          resolvedCustomerId,
          appt.customerPhone,
          appt.customerName,
          tx,
        );

        return {
          id: appt.id,
          status: 'CHECKED_IN',
          source: appt.source,
          checkedInAt,
          customerName: appt.customerName,
          customerId: resolvedCustomerId,
          eventProgress,
          didCheckIn: true as const,
        };
      });

      const { didCheckIn, ...response } = txResult;
      if (didCheckIn && response.checkedInAt) {
        emitCheckInCompletedSafe(this.operationalEventBus, this.logger, {
          appointmentId: response.id,
          checkedInAt: response.checkedInAt,
          origin: 'KIOSK',
        });
      }
      return response;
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

  async checkInWalkIn(
    dto: {
      customerName: string;
      customerPhone: string;
      partySize?: number;
      notes?: string;
      idempotencyKey?: string;
      acceptedTerms?: boolean;
      clientPolicyVersion?: string;
    },
    context?: {
      kioskDeviceId?: string;
      ipAddress?: string;
      userAgent?: string;
    },
  ) {
    this.policiesService.verifyConsent({
      acceptedTerms: dto.acceptedTerms,
      clientPolicyVersion: dto.clientPolicyVersion,
    });

    const payloadHash = dto.idempotencyKey
      ? this.policiesService.computePayloadHash({
          customerName: dto.customerName,
          customerPhone: dto.customerPhone,
          partySize: dto.partySize || 1,
          notes: dto.notes || null,
          acceptedTerms: dto.acceptedTerms,
          clientPolicyVersion: dto.clientPolicyVersion || null,
        })
      : null;

    if (dto.idempotencyKey) {
      const existing = await this.prisma.appointment.findUnique({
        where: { idempotencyKey: dto.idempotencyKey },
        select: {
          id: true,
          status: true,
          source: true,
          checkedInAt: true,
          customerName: true,
          customerId: true,
          payloadHash: true,
        },
      });
      if (existing) {
        if (!existing.payloadHash || existing.payloadHash !== payloadHash) {
          throw new ConflictException(
            'Idempotency key reused with conflicting request payload',
          );
        }
        return existing;
      }
    }

    const settings = await this.prisma.businessSettings.findFirst();
    if (!settings) throw new BadRequestException('Business settings not found');

    const timezone = settings.timezone || 'America/New_York';
    const {
      startUtc: businessDayStartUtc,
      endUtc: nextBusinessDayStartUtc,
      businessDate,
    } = getBusinessDateBoundaries(new Date(), timezone);
    const normalizedPhone = normalizePhone(dto.customerPhone);

    const startAt = new Date();
    // Default walk-in appointment duration is just the buffer or arbitrary, we use 15 mins if no services.
    const endAt = new Date(startAt.getTime() + 15 * 60000);

    const partySize = dto.partySize || 1;

    try {
      const txResult = await this.prisma.$transaction(async (tx) => {
        let customer = await tx.customer.findUnique({
          where: { normalizedPhone },
        });

        if (!customer) {
          try {
            customer = await tx.customer.create({
              data: {
                firstName: dto.customerName.split(' ')[0] || null,
                lastName:
                  dto.customerName.split(' ').slice(1).join(' ') || null,
                normalizedPhone,
              },
            });
          } catch (e) {
            customer = await tx.customer.findUnique({
              where: { normalizedPhone },
            });
            if (!customer) throw e;
          }
        }

        // Spam prevention: Check if customer has already checked in today (1 check-in per day per customer)
        const rawDigits = dto.customerPhone.replace(/\D/g, '');
        const last10 = rawDigits.slice(-10);
        const last4 = last10.slice(-4);

        const alreadyCheckedInToday = await tx.appointment.findFirst({
          where: {
            OR: [
              { customerId: customer.id },
              { customerPhone: dto.customerPhone },
              ...(last10 ? [{ customerPhone: { contains: last10 } }] : []),
            ],
            checkInBusinessDate: businessDate,
            status: { in: ['CHECKED_IN', 'COMPLETED'] },
          },
        });

        if (alreadyCheckedInToday) {
          throw new ConflictException('Customer has already checked in today');
        }

        // Check if customer already has a CONFIRMED or PENDING appointment today (e.g. booked online)
        const candidateAppts = await tx.appointment.findMany({
          where: {
            OR: [
              { customerId: customer.id },
              { customerPhone: dto.customerPhone },
              ...(last4 ? [{ customerPhone: { contains: last4 } }] : []),
            ],
            status: { in: ['CONFIRMED', 'PENDING'] },
            startAt: {
              gte: businessDayStartUtc,
              lt: nextBusinessDayStartUtc,
            },
          },
          orderBy: { startAt: 'asc' },
        });

        const todayConfirmedAppt = candidateAppts.find((a) => {
          if (a.customerId === customer.id) return true;
          if (!a.customerPhone) return false;
          const apptDigits = a.customerPhone.replace(/\D/g, '');
          return apptDigits.endsWith(last10) || apptDigits === rawDigits;
        });

        if (todayConfirmedAppt) {
          const updated = await tx.appointment.update({
            where: { id: todayConfirmedAppt.id },
            data: {
              status: 'CHECKED_IN',
              checkedInAt: new Date(),
              checkInBusinessDate: businessDate,
              customerId: customer.id,
              ...(payloadHash ? { payloadHash } : {}),
            },
            select: {
              id: true,
              status: true,
              source: true,
              checkedInAt: true,
              customerName: true,
              customerId: true,
            },
          });

          const hasExistingConsent =
            await this.policiesService.hasActiveTermsConsent(tx, customer.id);

          if (!hasExistingConsent) {
            await this.policiesService.recordAgreement(tx, {
              customerId: customer.id,
              appointmentId: updated.id,
              source: AgreementSource.KIOSK_WALKIN,
              policyType: PolicyType.TERMS_OF_SERVICE,
              kioskDeviceId: context?.kioskDeviceId,
              ipAddress: context?.ipAddress,
              userAgent: context?.userAgent,
            });
          }

          const eventProgress =
            await this.eventsService.evaluateCustomerCheckin(
              customer.id,
              dto.customerPhone,
              dto.customerName,
              tx,
            );

          return {
            ...updated,
            eventProgress,
          };
        }

        const appointment = await tx.appointment.create({
          data: {
            idempotencyKey:
              dto.idempotencyKey ||
              `walkin-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
            payloadHash,
            customerName: dto.customerName,
            customerPhone: dto.customerPhone,
            customerId: customer.id,
            partySize: partySize,
            startAt,
            endAt,
            notes: dto.notes,
            status: 'CHECKED_IN',
            source: 'WALK_IN',
            checkedInAt: new Date(),
            checkInBusinessDate: businessDate,
            guests: {
              create: Array.from({ length: partySize }).map((_, index) => ({
                guestIndex: index + 1,
                totalDuration: 0,
                totalPrice: 0,
                startAt,
                endAt,
              })),
            },
          },
          select: {
            id: true,
            status: true,
            source: true,
            checkedInAt: true,
            customerName: true,
            customerId: true,
          },
        });

        const hasExistingConsent =
          await this.policiesService.hasActiveTermsConsent(tx, customer.id);

        if (!hasExistingConsent) {
          await this.policiesService.recordAgreement(tx, {
            customerId: customer.id,
            appointmentId: appointment.id,
            source: AgreementSource.KIOSK_WALKIN,
            policyType: PolicyType.TERMS_OF_SERVICE,
            kioskDeviceId: context?.kioskDeviceId,
            ipAddress: context?.ipAddress,
            userAgent: context?.userAgent,
          });
        }

        const eventProgress = await this.eventsService.evaluateCustomerCheckin(
          customer.id,
          dto.customerPhone,
          dto.customerName,
          tx,
        );

        return {
          ...appointment,
          eventProgress,
        };
      });

      if (txResult.checkedInAt) {
        emitCheckInCompletedSafe(this.operationalEventBus, this.logger, {
          appointmentId: txResult.id,
          checkedInAt: txResult.checkedInAt,
          origin: 'KIOSK',
        });
      }
      return txResult;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const targetStr = JSON.stringify(error.meta?.target || '');
        if (
          targetStr.includes('checkInBusinessDate') ||
          targetStr.includes('customerId')
        ) {
          throw new ConflictException('Customer has already checked in today');
        }
        // Could be idempotency key
        if (dto.idempotencyKey) {
          const existing = await this.prisma.appointment.findUnique({
            where: { idempotencyKey: dto.idempotencyKey },
            select: {
              id: true,
              status: true,
              source: true,
              checkedInAt: true,
              customerName: true,
              customerId: true,
              payloadHash: true,
            },
          });
          if (existing) {
            if (!existing.payloadHash || existing.payloadHash !== payloadHash) {
              throw new ConflictException(
                'Idempotency key reused with conflicting request payload',
              );
            }
            return existing;
          }
        }
        throw new ConflictException('Customer has already checked in today');
      }
      throw error;
    }
  }
}
