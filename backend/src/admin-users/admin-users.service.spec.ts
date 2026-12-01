import { Test, TestingModule } from '@nestjs/testing';
import {
  AdminUsersService,
  isProtectedSuperAdmin,
} from './admin-users.service';
import { PrismaService } from '../prisma/prisma.service';
import { Role } from '@prisma/client';
import { ForbiddenException } from '@nestjs/common';
import type { AuthenticatedAdmin } from '../auth/types/authenticated-admin';

describe('AdminUsersService', () => {
  let service: AdminUsersService;

  const mockPrismaService: any = {
    $transaction: jest.fn((cb) => cb(mockPrismaService)),
    adminUser: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      count: jest.fn(),
    },
    session: {
      deleteMany: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    pushSubscription: {
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    pushDelivery: {
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
  };

  const rootSuperAdmin: AuthenticatedAdmin = {
    id: 'root-id',
    email: 'admin@example.com',
    role: Role.SUPER_ADMIN,
  };

  const otherSuperAdmin: AuthenticatedAdmin = {
    id: 'other-super-id',
    email: 'other_super@example.com',
    role: Role.SUPER_ADMIN,
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AdminUsersService,
        { provide: PrismaService, useValue: mockPrismaService },
      ],
    }).compile();

    service = module.get<AdminUsersService>(AdminUsersService);
  });

  describe('isProtectedSuperAdmin helper', () => {
    it('returns true for protected root emails regardless of case', () => {
      expect(isProtectedSuperAdmin('admin@example.com')).toBe(true);
      expect(isProtectedSuperAdmin('ADMIN@EXAMPLE.COM')).toBe(true);
      expect(isProtectedSuperAdmin(' ADMIN@EXAMPLE.COM ')).toBe(true);
      expect(isProtectedSuperAdmin('owner@example.com')).toBe(true);
    });

    it('returns false for other emails or empty input', () => {
      expect(isProtectedSuperAdmin('other@example.com')).toBe(false);
      expect(isProtectedSuperAdmin('')).toBe(false);
      expect(isProtectedSuperAdmin(null)).toBe(false);
    });
  });

  describe('remove (delete admin user)', () => {
    it('prevents self-deletion', async () => {
      mockPrismaService.adminUser.findUnique.mockResolvedValue({
        id: rootSuperAdmin.id,
        email: rootSuperAdmin.email,
        role: Role.SUPER_ADMIN,
      });

      await expect(
        service.remove(rootSuperAdmin.id, rootSuperAdmin),
      ).rejects.toThrow(new ForbiddenException('Cannot delete yourself'));
    });

    it('prevents deletion of protected root Super Admin account', async () => {
      mockPrismaService.adminUser.findUnique.mockResolvedValue({
        id: 'target-root-id',
        email: 'admin@example.com',
        role: Role.SUPER_ADMIN,
      });

      await expect(
        service.remove('target-root-id', otherSuperAdmin),
      ).rejects.toThrow(
        new ForbiddenException(
          'Cannot delete protected root Super Admin accounts',
        ),
      );
    });

    it('prevents direct deletion of any Super Admin (must demote to Admin or Manager role first)', async () => {
      mockPrismaService.adminUser.findUnique.mockResolvedValue({
        id: 'other-super-id',
        email: 'random_super@example.com',
        role: Role.SUPER_ADMIN,
      });

      await expect(
        service.remove('other-super-id', rootSuperAdmin),
      ).rejects.toThrow(
        new ForbiddenException(
          'Super Admin accounts cannot be deleted directly. Demote to Admin or Manager role first.',
        ),
      );
    });

    it('allows deleting a normal ADMIN account', async () => {
      mockPrismaService.adminUser.findUnique.mockResolvedValue({
        id: 'admin-id-123',
        email: 'staff@example.com',
        role: Role.ADMIN,
      });
      mockPrismaService.adminUser.delete.mockResolvedValue({
        id: 'admin-id-123',
      });

      const result = await service.remove('admin-id-123', rootSuperAdmin);
      expect(result).toEqual({ success: true });
      expect(mockPrismaService.adminUser.delete).toHaveBeenCalledWith({
        where: { id: 'admin-id-123' },
      });
    });
  });

  describe('update (role and status changes)', () => {
    it('prevents demoting or deactivating protected root Super Admin accounts', async () => {
      mockPrismaService.adminUser.findUnique.mockResolvedValue({
        id: 'nhp-id',
        email: 'admin@example.com',
        role: Role.SUPER_ADMIN,
      });

      await expect(
        service.update('nhp-id', { role: Role.ADMIN }, otherSuperAdmin),
      ).rejects.toThrow(
        new ForbiddenException(
          'Cannot demote protected root Super Admin accounts',
        ),
      );

      await expect(
        service.update('nhp-id', { isActive: false }, otherSuperAdmin),
      ).rejects.toThrow(
        new ForbiddenException(
          'Cannot deactivate protected root Super Admin accounts',
        ),
      );
    });

    it('prevents non-root Super Admin from demoting another Super Admin', async () => {
      mockPrismaService.adminUser.findUnique.mockResolvedValue({
        id: 'super-3',
        email: 'super3@example.com',
        role: Role.SUPER_ADMIN,
      });
      mockPrismaService.adminUser.count.mockResolvedValue(3);

      await expect(
        service.update('super-3', { role: Role.ADMIN }, otherSuperAdmin),
      ).rejects.toThrow(
        new ForbiddenException(
          'Only root Super Admins can change another Super Admin role',
        ),
      );
    });

    it('allows root Super Admin to demote a non-root Super Admin when multiple super admins exist', async () => {
      mockPrismaService.adminUser.findUnique.mockResolvedValue({
        id: 'super-3',
        email: 'super3@example.com',
        role: Role.SUPER_ADMIN,
      });
      mockPrismaService.adminUser.count.mockResolvedValue(2);
      mockPrismaService.adminUser.update.mockResolvedValue({
        id: 'super-3',
        email: 'super3@example.com',
        role: Role.ADMIN,
        isActive: true,
      });

      const result = await service.update(
        'super-3',
        { role: Role.ADMIN },
        rootSuperAdmin,
      );
      expect(result.role).toBe(Role.ADMIN);
      expect(result.isProtected).toBe(false);
    });

    it('revokes active push subscriptions and cancels deliveries when an admin is deactivated', async () => {
      mockPrismaService.adminUser.findUnique.mockResolvedValue({
        id: 'admin-target',
        email: 'staff@example.com',
        role: Role.ADMIN,
        isActive: true,
      });
      mockPrismaService.adminUser.update.mockResolvedValue({
        id: 'admin-target',
        email: 'staff@example.com',
        role: Role.ADMIN,
        isActive: false,
      });
      mockPrismaService.pushSubscription.findMany.mockResolvedValue([
        { id: 'sub-active-1' },
      ]);

      const result = await service.update(
        'admin-target',
        { isActive: false },
        rootSuperAdmin,
      );

      expect(result.isActive).toBe(false);
      expect(
        mockPrismaService.pushSubscription.updateMany,
      ).toHaveBeenCalledWith({
        where: { id: { in: ['sub-active-1'] } },
        data: expect.objectContaining({
          status: 'REVOKED',
        }),
      });
      expect(mockPrismaService.pushDelivery.updateMany).toHaveBeenCalledWith({
        where: {
          pushSubscriptionId: { in: ['sub-active-1'] },
          status: { in: ['PENDING', 'RETRY', 'CLAIMED'] },
        },
        data: expect.objectContaining({
          status: 'CANCELLED',
          lastError: 'Admin user was deactivated',
        }),
      });
      expect(mockPrismaService.session.updateMany).toHaveBeenCalledWith({
        where: { adminUserId: 'admin-target', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });

    it('revokes sessions in transaction and closes SSE only after commit when admin is demoted', async () => {
      const mockRegistry = { closeByAdminId: jest.fn() };
      (service as any).sseConnectionRegistry = mockRegistry;

      mockPrismaService.adminUser.findUnique.mockResolvedValue({
        id: 'admin-demote',
        email: 'demote@example.com',
        role: Role.ADMIN,
        isActive: true,
      });
      mockPrismaService.adminUser.update.mockImplementation(async () => {
        expect(mockRegistry.closeByAdminId).not.toHaveBeenCalled();
        return {
          id: 'admin-demote',
          email: 'demote@example.com',
          role: Role.MANAGER,
          isActive: true,
        };
      });

      const result = await service.update(
        'admin-demote',
        { role: Role.MANAGER },
        rootSuperAdmin,
      );

      expect(result.role).toBe(Role.MANAGER);
      expect(mockPrismaService.session.updateMany).toHaveBeenCalledWith({
        where: { adminUserId: 'admin-demote', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
      expect(mockRegistry.closeByAdminId).toHaveBeenCalledWith(
        'admin-demote',
        'admin_role_changed',
      );
    });

    it('does not revoke sessions or close SSE when transaction rolls back', async () => {
      const mockRegistry = { closeByAdminId: jest.fn() };
      (service as any).sseConnectionRegistry = mockRegistry;

      mockPrismaService.adminUser.findUnique.mockResolvedValue({
        id: 'admin-fail',
        email: 'fail@example.com',
        role: Role.ADMIN,
        isActive: true,
      });
      mockPrismaService.adminUser.update.mockRejectedValue(
        new Error('DB write error'),
      );

      await expect(
        service.update('admin-fail', { isActive: false }, rootSuperAdmin),
      ).rejects.toThrow('DB write error');

      expect(mockPrismaService.session.updateMany).not.toHaveBeenCalled();
      expect(mockRegistry.closeByAdminId).not.toHaveBeenCalled();
    });

    it('does not fail committed update if SSE registry throws on close', async () => {
      const mockRegistry = {
        closeByAdminId: jest.fn(() => {
          throw new Error('registry unavailable');
        }),
      };
      (service as any).sseConnectionRegistry = mockRegistry;

      mockPrismaService.adminUser.findUnique.mockResolvedValue({
        id: 'admin-resilient',
        email: 'resilient@example.com',
        role: Role.ADMIN,
        isActive: true,
      });
      mockPrismaService.adminUser.update.mockResolvedValue({
        id: 'admin-resilient',
        email: 'resilient@example.com',
        role: Role.ADMIN,
        isActive: false,
      });

      const result = await service.update(
        'admin-resilient',
        { isActive: false },
        rootSuperAdmin,
      );
      expect(result.isActive).toBe(false);
      expect(mockRegistry.closeByAdminId).toHaveBeenCalledTimes(1);
    });
  });

  describe('revokeSessions', () => {
    it('deletes sessions and closes SSE connections for the target admin only', async () => {
      const mockRegistry = { closeByAdminId: jest.fn() };
      (service as any).sseConnectionRegistry = mockRegistry;

      mockPrismaService.adminUser.findUnique.mockResolvedValue({
        id: 'admin-rev',
      });
      mockPrismaService.session.deleteMany.mockResolvedValue({ count: 2 });

      const res = await service.revokeSessions('admin-rev');
      expect(res.success).toBe(true);
      expect(mockPrismaService.session.deleteMany).toHaveBeenCalledWith({
        where: { adminUserId: 'admin-rev' },
      });
      expect(mockRegistry.closeByAdminId).toHaveBeenCalledWith(
        'admin-rev',
        'sessions_revoked',
      );
    });
  });
});
