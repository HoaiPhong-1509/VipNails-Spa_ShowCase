import * as crypto from 'node:crypto';

export const ADMIN_SESSION_COOKIE_NAME = 'vip_admin_session';

export interface E2eCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'Lax';
}

export type E2eAdminRole = 'SUPER_ADMIN' | 'ADMIN' | 'MANAGER';

export interface E2ePrismaLike {
  adminUser: {
    create: (args: {
      data: { email: string; role: E2eAdminRole; isActive: boolean };
      select?: { id: boolean; email: boolean; role: boolean };
    }) => Promise<{ id: string; email: string; role: string }>;
    deleteMany: (args: {
      where: { id: string } | { id: { in: string[] } };
    }) => Promise<{ count: number }>;
  };
  session: {
    create: (args: {
      data: { adminUserId: string; tokenHash: string; expiresAt: Date };
      select?: { id: boolean; expiresAt: boolean };
    }) => Promise<{ id: string; expiresAt: Date }>;
    deleteMany: (args: {
      where: { id: { in: string[] } };
    }) => Promise<{ count: number }>;
  };
  appointment: {
    create: (args: {
      data: {
        idempotencyKey: string;
        customerName: string;
        customerPhone: string;
        startAt: Date;
        endAt: Date;
        status: 'CONFIRMED' | 'PENDING';
        customerId: null;
      };
      select?: { id: boolean; idempotencyKey: boolean; status: boolean };
    }) => Promise<{ id: string; idempotencyKey: string; status: string }>;
    findMany?: (args: {
      where: { id: { in: string[] } };
      select: { id: boolean; customerId: boolean };
    }) => Promise<Array<{ id: string; customerId: string | null }>>;
    deleteMany: (args: {
      where: { id: { in: string[] } };
    }) => Promise<{ count: number }>;
  };
  serviceCategory?: {
    create: (args: {
      data: { name: string; orderIndex: number; isActive: boolean };
      select: { id: boolean };
    }) => Promise<{ id: string }>;
    deleteMany: (args: {
      where: { id: { in: string[] } };
    }) => Promise<{ count: number }>;
  };
  service?: {
    create: (args: {
      data: {
        categoryId: string;
        name: string;
        price: number;
        durationMinutes: number;
        isActive: boolean;
        orderIndex: number;
      };
      select: { id: boolean };
    }) => Promise<{ id: string }>;
    deleteMany: (args: {
      where: { id: { in: string[] } };
    }) => Promise<{ count: number }>;
  };
  customer?: {
    deleteMany: (args: {
      where: { id: { in: string[] } };
    }) => Promise<{ count: number }>;
  };
  policyAgreement?: {
    deleteMany: (args: {
      where: { appointmentId: { in: string[] } };
    }) => Promise<{ count: number }>;
  };
  notificationOutbox?: {
    deleteMany: (args: {
      where: { deduplicationKey: { in: string[] } };
    }) => Promise<{ count: number }>;
  };
  notification?: {
    deleteMany: (args: {
      where: { entityId: { in: string[] } };
    }) => Promise<{ count: number }>;
  };
  notificationRecipient?: {
    deleteMany: (args: {
      where: { adminUserId: { in: string[] } };
    }) => Promise<{ count: number }>;
  };
}

export interface E2eRunOwnershipState {
  runId: string;
  adminUserId: string | null;
  extraAdminUserIds: string[];
  sessionIds: string[];
  appointmentIds: string[];
  customerIds: string[];
  serviceIds: string[];
  categoryIds: string[];
}

export function generateE2eRunId(): string {
  return crypto.randomBytes(8).toString('hex');
}

export function buildE2eAdminEmail(runId: string, suffix?: string): string {
  return suffix
    ? `e2e_${runId}_${suffix}@playwright.vipnails.test`
    : `e2e_${runId}@playwright.vipnails.test`;
}

export function createE2eRunState(
  runId: string = generateE2eRunId(),
): E2eRunOwnershipState {
  return {
    runId,
    adminUserId: null,
    extraAdminUserIds: [],
    sessionIds: [],
    appointmentIds: [],
    customerIds: [],
    serviceIds: [],
    categoryIds: [],
  };
}

export async function createE2eAdminUser(
  db: E2ePrismaLike,
  state: E2eRunOwnershipState,
  role: E2eAdminRole = 'ADMIN',
  suffix?: string,
): Promise<{ id: string; email: string; role: string }> {
  const email = buildE2eAdminEmail(state.runId, suffix);
  const created = await db.adminUser.create({
    data: {
      email,
      role,
      isActive: true,
    },
    select: { id: true, email: true, role: true },
  });
  if (!state.adminUserId) {
    state.adminUserId = created.id;
  } else {
    state.extraAdminUserIds.push(created.id);
  }
  return created;
}

export async function createE2eAdminSession(
  db: E2ePrismaLike,
  state: E2eRunOwnershipState,
  ttlMs = 30 * 60 * 1000,
  adminUserId?: string,
): Promise<{ sessionId: string; rawToken: string; tokenHash: string; expiresAt: Date }> {
  const targetAdminId = adminUserId ?? state.adminUserId;
  if (!targetAdminId) {
    throw new Error('[E2E] Cannot create session before AdminUser is created.');
  }
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiresAt = new Date(Date.now() + ttlMs);

  const session = await db.session.create({
    data: {
      adminUserId: targetAdminId,
      tokenHash,
      expiresAt,
    },
    select: { id: true, expiresAt: true },
  });

  state.sessionIds.push(session.id);
  return {
    sessionId: session.id,
    rawToken,
    tokenHash,
    expiresAt: session.expiresAt,
  };
}

export function buildE2eSessionCookie(rawToken: string): E2eCookie {
  return {
    name: ADMIN_SESSION_COOKIE_NAME,
    value: rawToken,
    domain: 'localhost',
    path: '/',
    httpOnly: true,
    secure: false,
    sameSite: 'Lax',
  };
}

export async function createE2eAppointment(
  db: E2ePrismaLike,
  state: E2eRunOwnershipState,
  options?: {
    suffix?: string;
    status?: 'CONFIRMED' | 'PENDING';
    startOffsetMs?: number;
    durationMs?: number;
  },
): Promise<{ id: string; idempotencyKey: string; status: string }> {
  const suffix = options?.suffix ?? crypto.randomBytes(4).toString('hex');
  const startAt = new Date(Date.now() + (options?.startOffsetMs ?? 60_000));
  const endAt = new Date(startAt.getTime() + (options?.durationMs ?? 3_600_000));
  const idempotencyKey = `e2e-pw-${state.runId}-${suffix}`;

  const appt = await db.appointment.create({
    data: {
      idempotencyKey,
      customerName: 'E2E Test Guest',
      customerPhone: '0000000000',
      startAt,
      endAt,
      status: options?.status ?? 'CONFIRMED',
      customerId: null,
    },
    select: { id: true, idempotencyKey: true, status: true },
  });

  state.appointmentIds.push(appt.id);
  return appt;
}

export async function createE2eBookableService(
  db: E2ePrismaLike,
  state: E2eRunOwnershipState,
): Promise<{ serviceId: string; categoryId: string }> {
  if (!db.serviceCategory || !db.service) {
    throw new Error('[E2E] Prisma client missing serviceCategory/service delegates.');
  }
  const cat = await db.serviceCategory.create({
    data: {
      name: `E2E Cat ${state.runId}`,
      orderIndex: 999,
      isActive: true,
    },
    select: { id: true },
  });
  state.categoryIds.push(cat.id);

  const svc = await db.service.create({
    data: {
      categoryId: cat.id,
      name: `E2E Mani ${state.runId}`,
      price: 35,
      durationMinutes: 60,
      isActive: true,
      orderIndex: 0,
    },
    select: { id: true },
  });
  state.serviceIds.push(svc.id);

  return { serviceId: svc.id, categoryId: cat.id };
}

export async function cleanupE2eRun(
  db: E2ePrismaLike,
  state: E2eRunOwnershipState,
): Promise<void> {
  const allAdminIds = [
    ...(state.adminUserId ? [state.adminUserId] : []),
    ...state.extraAdminUserIds,
  ];

  if (state.appointmentIds.length > 0) {
    if (db.appointment.findMany) {
      const rows = await db.appointment.findMany({
        where: { id: { in: [...state.appointmentIds] } },
        select: { id: true, customerId: true },
      });
      for (const r of rows) {
        if (r.customerId && !state.customerIds.includes(r.customerId)) {
          state.customerIds.push(r.customerId);
        }
      }
    }

    if (db.policyAgreement) {
      await db.policyAgreement.deleteMany({
        where: { appointmentId: { in: [...state.appointmentIds] } },
      });
    }

    if (db.notificationOutbox) {
      await db.notificationOutbox.deleteMany({
        where: {
          deduplicationKey: {
            in: state.appointmentIds.map((id) => `appt:created:${id}`),
          },
        },
      });
    }

    if (db.notification) {
      await db.notification.deleteMany({
        where: { entityId: { in: [...state.appointmentIds] } },
      });
    }
  }

  if (allAdminIds.length > 0 && db.notificationRecipient) {
    await db.notificationRecipient.deleteMany({
      where: { adminUserId: { in: allAdminIds } },
    });
  }

  if (state.sessionIds.length > 0) {
    await db.session.deleteMany({
      where: { id: { in: [...state.sessionIds] } },
    });
  }

  if (state.appointmentIds.length > 0) {
    await db.appointment.deleteMany({
      where: { id: { in: [...state.appointmentIds] } },
    });
  }

  if (state.customerIds.length > 0 && db.customer) {
    await db.customer.deleteMany({
      where: { id: { in: [...state.customerIds] } },
    });
  }

  if (state.serviceIds.length > 0 && db.service) {
    await db.service.deleteMany({
      where: { id: { in: [...state.serviceIds] } },
    });
  }

  if (state.categoryIds.length > 0 && db.serviceCategory) {
    await db.serviceCategory.deleteMany({
      where: { id: { in: [...state.categoryIds] } },
    });
  }

  if (state.adminUserId) {
    await db.adminUser.deleteMany({
      where: { id: state.adminUserId },
    });
  }

  if (state.extraAdminUserIds.length > 0) {
    await db.adminUser.deleteMany({
      where: { id: { in: [...state.extraAdminUserIds] } },
    });
  }
}
