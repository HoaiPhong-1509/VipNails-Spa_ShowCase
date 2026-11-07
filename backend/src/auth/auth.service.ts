import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import * as argon2 from 'argon2';
import * as crypto from 'crypto';
import { AuthenticatedAdmin } from './types/authenticated-admin';
import { SessionMetadata, IssuedSession } from './types/session-metadata';
import { getAdminSessionTtlDays } from './constants/auth.constants';

@Injectable()
export class AuthService {
  constructor(private prisma: PrismaService) {}

  async issueSession(
    adminUserId: string,
    metadata?: SessionMetadata,
  ): Promise<IssuedSession> {
    const sessionToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto
      .createHash('sha256')
      .update(sessionToken)
      .digest('hex');

    const ttlDays = getAdminSessionTtlDays();
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + ttlDays);

    await this.prisma.session.create({
      data: {
        adminUserId,
        tokenHash,
        expiresAt,
        ipAddress: metadata?.ipAddress,
        userAgent: metadata?.userAgent,
      },
    });

    return {
      sessionToken,
      expiresAt,
    };
  }

  async login(
    loginDto: LoginDto,
    metadata?: SessionMetadata,
  ): Promise<{
    user: AuthenticatedAdmin;
    sessionToken: string;
    expiresAt: Date;
  }> {
    const email = loginDto.email.trim().toLowerCase();

    const admin = await this.prisma.adminUser.findUnique({
      where: { email },
    });

    if (!admin || !admin.isActive) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    if (admin.lockedUntil && admin.lockedUntil > new Date()) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    if (!admin.passwordHash) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    const isPasswordValid = await argon2.verify(
      admin.passwordHash,
      loginDto.password,
    );

    if (!isPasswordValid) {
      const updatedAdmin = await this.prisma.adminUser.update({
        where: { id: admin.id },
        data: { failedLoginAttempts: { increment: 1 } },
      });
      if (updatedAdmin.failedLoginAttempts >= 5 && !updatedAdmin.lockedUntil) {
        const lockUntil = new Date();
        lockUntil.setMinutes(lockUntil.getMinutes() + 15);
        await this.prisma.adminUser.update({
          where: { id: admin.id },
          data: { lockedUntil: lockUntil },
        });
      }
      throw new UnauthorizedException('Invalid email or password.');
    }

    await this.prisma.adminUser.update({
      where: { id: admin.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
      },
    });

    const { sessionToken, expiresAt } = await this.issueSession(
      admin.id,
      metadata,
    );

    return {
      user: {
        id: admin.id,
        email: admin.email,
        role: admin.role,
      },
      sessionToken,
      expiresAt,
    };
  }

  async logout(sessionToken: string): Promise<void> {
    if (!sessionToken) return;

    const tokenHash = crypto
      .createHash('sha256')
      .update(sessionToken)
      .digest('hex');

    await this.prisma.session.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async validateSession(
    sessionToken: string,
  ): Promise<AuthenticatedAdmin | null> {
    if (!sessionToken) return null;

    const tokenHash = crypto
      .createHash('sha256')
      .update(sessionToken)
      .digest('hex');

    const session = await this.prisma.session.findUnique({
      where: { tokenHash },
      include: { adminUser: true },
    });

    if (!session) return null;
    if (session.revokedAt) return null;
    if (session.expiresAt < new Date()) return null;
    if (!session.adminUser.isActive) return null;

    return {
      id: session.adminUser.id,
      email: session.adminUser.email,
      role: session.adminUser.role,
    };
  }
}
