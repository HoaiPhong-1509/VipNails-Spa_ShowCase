import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import type SMTPTransport from 'nodemailer/lib/smtp-transport';
import type { PrismaService } from '../../prisma/prisma.service';

export interface EscalationAlertInput {
  notificationId: string;
  eventType: string;
  title: string;
  body: string;
  reason: string;
  createdAt?: Date | string;
}

@Injectable()
export class SystemAlertEscalationService implements OnModuleInit {
  private readonly logger = new Logger(SystemAlertEscalationService.name);
  private readonly escalatedNotifications = new Set<string>();

  onModuleInit() {
    if (!this.isSmtpConfigured()) {
      this.logger.error(
        'SMTP_HOST is not configured or empty. Out-of-band email escalation is DISABLED. Critical system failures will not be delivered to administrator email.',
      );
    } else {
      this.logger.log('SMTP escalation transport configured successfully.');
    }
  }

  getRecipientEmail(): string {
    return (
      process.env.ALERT_EMAIL_TO?.trim() ||
      process.env.BACKUP_ALERT_EMAIL_TO?.trim() ||
      'admin@example.com'
    );
  }

  getEscalationMinutes(): number {
    const val = parseInt(
      process.env.SYSTEM_ALERT_ESCALATION_MINUTES || '10',
      10,
    );
    return Number.isFinite(val) && val > 0 ? val : 10;
  }

  isSmtpConfigured(): boolean {
    return Boolean(
      process.env.SMTP_HOST && process.env.SMTP_HOST.trim().length > 0,
    );
  }

  /**
   * Dispatches an out-of-band escalation email when SYSTEM category alerts
   * cannot be delivered via Web Push or when Super Admin has no active push subscriptions.
   * Guaranteed Zero-Blast-Radius: never throws unhandled errors.
   */
  async sendEscalationAlert(
    input: EscalationAlertInput,
  ): Promise<{ sent: boolean; messageId?: string; reason?: string }> {
    const { notificationId, eventType, title, body, reason } = input;

    // Idempotency guard: do not re-escalate the same notification twice
    if (this.escalatedNotifications.has(notificationId)) {
      return {
        sent: false,
        reason: 'ALREADY_ESCALATED',
      };
    }

    if (!this.isSmtpConfigured()) {
      this.logger.warn(
        `SMTP_HOST is not configured. Cannot send email escalation for notification ${notificationId} (${eventType}).`,
      );
      this.escalatedNotifications.add(notificationId);
      return {
        sent: false,
        reason: 'SMTP_NOT_CONFIGURED',
      };
    }

    const to = this.getRecipientEmail();
    const from =
      process.env.SMTP_FROM?.trim() ||
      'VIP Nails & Spa Alert <noreply@example.com>';

    const subject = `[VIP NAILS & SPA][CRITICAL] System Alert Escalation: ${title}`;
    const text = `
================================================================================
CRITICAL SYSTEM ALERT ESCALATION — VIP NAILS & SPA
================================================================================

This emergency notification was escalated via Email because Web Push delivery
could not be delivered or verified for the Super Administrator.

INCIDENT DETAILS:
-----------------
Notification ID: ${notificationId}
Event Type:      ${eventType}
Title:           ${title}
Reason / Trigger: ${reason}
Timestamp (UTC): ${new Date().toISOString()}

ALERT CONTENT:
--------------
${body}

ESCALATION REASON:
------------------
${reason}

RECOMMENDED IMMEDIATE ACTIONS:
------------------------------
1. Inspect the server logs: docker compose logs backend
2. Verify system backup status in the Admin Portal (/admin/monitoring)
3. Check active push subscriptions in the Notification Center (/admin/notifications)
================================================================================
`;

    try {
      const port = parseInt(process.env.SMTP_PORT || '587', 10);
      const secure = process.env.SMTP_SECURE === 'true' || port === 465;

      const transportOptions: SMTPTransport.Options = {
        host: process.env.SMTP_HOST!.trim(),
        port,
        secure,
        connectionTimeout: 5000,
        greetingTimeout: 5000,
        socketTimeout: 5000,
      };

      if (process.env.SMTP_USER && process.env.SMTP_PASS) {
        transportOptions.auth = {
          user: process.env.SMTP_USER.trim(),
          pass: process.env.SMTP_PASS.trim(),
        };
      }

      const transporter = nodemailer.createTransport(transportOptions);
      const info = await transporter.sendMail({
        from,
        to,
        subject,
        text,
      });

      this.escalatedNotifications.add(notificationId);
      this.logger.log(
        `Emergency alert email sent for notification ${notificationId} to ${to} (MessageID: ${info.messageId}).`,
      );

      return {
        sent: true,
        messageId: info.messageId,
      };
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      // Zero-Blast-Radius: never throw or abort
      this.logger.error(
        `Failed to send emergency alert email for notification ${notificationId}: ${errMsg}`,
      );
      return {
        sent: false,
        reason: errMsg || 'SMTP_SEND_FAILED',
      };
    }
  }

  /**
   * Scans for SYSTEM notifications that have exceeded the escalation window without any SENT/ACCEPTED PushDelivery.
   * Uses persistent escalatedAt timestamp in DB for restart-proof idempotency (R2).
   */
  async checkPendingSystemEscalations(prisma: {
    notification: Pick<
      PrismaService['notification'],
      'findMany' | 'updateMany'
    >;
  }): Promise<number> {
    try {
      const minutes = this.getEscalationMinutes();
      const cutoff = new Date(Date.now() - minutes * 60 * 1000);

      const systemNotifications = await prisma.notification.findMany({
        where: {
          category: 'SYSTEM',
          escalatedAt: null,
          createdAt: { lte: cutoff },
        },
        include: {
          pushDeliveries: {
            select: { status: true },
          },
        },
        take: 20,
      });

      let count = 0;
      for (const notif of systemNotifications) {
        if (this.escalatedNotifications.has(notif.id)) continue;

        const hasSentDelivery = notif.pushDeliveries.some(
          (d) => d.status === 'ACCEPTED',
        );

        if (!hasSentDelivery) {
          // Atomic claim on escalatedAt
          const updateResult = await prisma.notification.updateMany({
            where: { id: notif.id, escalatedAt: null },
            data: { escalatedAt: new Date() },
          });

          if (updateResult.count > 0) {
            this.escalatedNotifications.add(notif.id);
            await this.sendEscalationAlert({
              notificationId: notif.id,
              eventType: notif.eventType,
              title: notif.title,
              body: notif.body,
              reason: `No PushDelivery was marked SENT within ${minutes} minutes of alert creation.`,
            });
            count++;
          }
        }
      }
      return count;
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      this.logger.error(
        `Error during checkPendingSystemEscalations: ${errMsg}`,
      );
      return 0;
    }
  }
}
