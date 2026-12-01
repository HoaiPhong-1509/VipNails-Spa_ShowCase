# VIP NAILS & SPA — Automated Testing Strategy & Architecture

> **Technical Reference Document**  
> Comprehensive guide to automated test suites, concurrency stress testing, fail-closed database isolation, and test runner execution.

---

## 1. Testing Philosophy & Architecture

Testing a high-concurrency booking platform requires more than isolated unit tests. The test architecture is structured into two distinct layers:
1. **Isolated Unit Tests:** Validate utility algorithms (date manipulation, NANP phone normalization), service business logic, authentication guards, and data transfer object (DTO) validation pipes without external infrastructure dependencies.
2. **End-to-End (E2E) & Concurrency Tests:** Validate full NestJS module graphs, Prisma transactions, database row locks (`SELECT ... FOR UPDATE`), idempotency key uniqueness, and HTTP cookie exchanges against a dedicated, isolated PostgreSQL test container.

```mermaid
flowchart TD
    subgraph TestSuites["Automated Test Suites"]
        UnitBackend["Backend Unit Tests\n(60+ spec files)"]
        UnitFrontend["Frontend Unit Tests\n(17 mjs files)"]
        E2EBackend["Backend E2E Suites\n(7 e2e-spec files)"]
    end

    subgraph GuardsAndLaunchers["Fail-Closed Execution Perimeter"]
        JestLauncher["backend/run-e2e.js\n(Preflight Guard)"]
        DBGuard["test-database-guard.ts\n(beforeAll Hook)"]
        PushLauncher["backend/run-db-push.js\n(Schema Push Launcher)"]
    end

    subgraph IsolatedEnvironment["Isolated Test Infrastructure"]
        LocalDB[("PostgreSQL 16 (127.0.0.1:5432)\nDatabase: vipnails_test")]
    end

    E2EBackend --> JestLauncher
    JestLauncher -->|Preflight Pass| DBGuard
    DBGuard --> LocalDB
    PushLauncher --> LocalDB
```

---

## 2. Test Suites Inventory & Coverage

### A. Backend Unit Test Specs (`backend/src/**/*.spec.ts`)
| Test File | Target Subject | Key Scenarios Verified |
|---|---|---|
| `utils/phone.util.spec.ts` | `normalizePhone()` | 10-digit unformatted, formatted with hyphens/parentheses, 11-digit leading with 1, NANP reserved fictional numbers (`202-555-0199`), and invalid fallback. |
| `utils/date.util.spec.ts` | Timezone & Date Utils | Timezone conversion, business date formatting, daylight saving transitions in `America/New_York`. |
| `utils/test-database-guard.spec.ts` | `TestDatabaseGuard` | Comprehensive fail-closed URL parsing, rejection of remote hosts, non-test DB names, URL sanitization, and port boundary validation. |
| `auth/auth.service.spec.ts` | `AuthService` | Argon2id verification, session token issuance, SHA-256 token hashing, progressive account lockout after failed attempts. |
| `auth/google-auth.service.spec.ts` | `GoogleAuthService` | State token signature validation, timestamp expiry, ID token verification, mapping Google Subject ID (`sub`) to internal roles. |
| `common/guards/csrf.guard.spec.ts` | `CsrfGuard` | Bypassing safe methods (`GET`, `HEAD`), validating `Origin` and `Referer` headers against `APP_ORIGIN`, rejecting forged origins. |
| `appointments/appointments.service.spec.ts` | `AppointmentsService` | Single-guest and multi-guest booking duration aggregation, pricing calculations, capacity limits. |
| `kiosk/kiosk.service.spec.ts` | `KioskService` | Walk-in check-in, duplicate ticket prevention within the same calendar business date, event dispatching to admin queues. |
| `admin-users/admin-users.service.spec.ts` | `AdminUsersService` | Protected root accounts, role changes, deactivation side effects, security notification emission. |
| `notifications/**/*.spec.ts` | Notification domain | Outbox leasing/retries, event fan-out, preference routing, Web Push payload validation, SMTP escalation, retention sweeps, SSE delivery. |
| `media/media.service.spec.ts` | `MediaService` | Upload validation, concurrency-safe writes, orphan cleanup, free-space guard. |
| `monitoring/monitoring.service.spec.ts` | `MonitoringService` | Health aggregation, backup status parsing, worker telemetry, internal system-event ingestion. |
| `policies/policies.spec.ts`, `policies/consent-evidence.spec.ts` | Policy archive | SHA-256 integrity of versioned legal documents and consent evidence chains. |
| `operational-events/**/*.spec.ts` | Realtime events | SSE connection registry, event serialization, admin activity broadcasting. |

### B. Backend E2E Test Suites (`backend/test/*.e2e-spec.ts`)
| Test File | Test Category | Concurrency & Boundary Scenarios Verified |
|---|---|---|
| `concurrency.e2e-spec.ts` | Concurrency & Idempotency | Fires concurrent HTTP booking requests via `Promise.all` targeting the same slot. Asserts that exactly the capacity limit receives `201 Created` while exceeding requests receive `409 Conflict`. Verifies idempotency replay returns matching appointments without duplicates. |
| `booking-domain.e2e-spec.ts` | Domain Business Rules | Multi-guest booking creation, service duration aggregation, customer upsert by phone, immutable service snapshot creation. |
| `roles-guard.e2e-spec.ts` | RBAC Access Control | Asserts `401 Unauthorized` for unauthenticated calls; asserts `200 OK` for `SUPER_ADMIN` and `ADMIN`; asserts `403 Forbidden` for `MANAGER` on sensitive business settings endpoints. |
| `throttler.e2e-spec.ts` | Rate Limiting | Repeated rapid requests to login endpoints trigger `429 Too Many Requests` after exceeding configured window thresholds. |
| `admin-users.e2e-spec.ts` | Admin user lifecycle | SUPER_ADMIN-only creation/update/delete, protected root account invariants. |
| `media-concurrency.e2e-spec.ts` | Media storage | Concurrent uploads, path collision prevention, cleanup on failure. |
| `final-service-audit.e2e-spec.ts` | Full-domain audit | Cross-module booking, check-in, and settings consistency checks. |

### C. Frontend Unit Tests (`frontend/test/*.test.mjs`)
| Test File | Test Category | UI & Routing Scenarios Verified |
|---|---|---|
| `admin-navigation.test.mjs` | Navigation Integrity | Verifies admin sidebar and mobile navigation items link to valid, registered App Router pages. |
| `customers-page.test.mjs` | Customer Management UI | Verifies customer search, table rendering, pagination, and customer detail view route bindings. |
| `notifications.test.mjs`, `notification-monitoring.test.mjs` | Notification UI | Bell badge, notification center, detail modal, push opt-in, and monitoring panel wiring. |
| `monitoring-page.test.mjs`, `operational-realtime.test.mjs` | Monitoring & realtime | Health widgets, worker telemetry, and SSE client integration. |
| `terms-and-policies.test.mjs`, `privacy-page.test.mjs`, `consent-ui.test.mjs`, `kiosk-policy-modal.test.mjs` | Legal & consent | Policy versioning, consent capture, and canonical content equivalence. |
| `e2e-lifecycle.test.mjs`, `protected-route-auth.test.mjs`, `login-pages.test.mjs`, `login-errors.test.mjs` | Auth & lifecycle | Route protection, login flows, and end-to-end booking journeys. |
| `accessibility.test.mjs`, `salon-timezone.test.mjs` | Accessibility & dates | Skip links, form label associations, and salon timezone rendering. |

---

## 3. Fail-Closed Test Database Guard Architecture

The platform enforces that tests **never** execute against production or persistent staging environments:

### Guard Implementation: `backend/test/helpers/test-database-guard.ts`
Before any test suite compiles the NestJS testing module or establishes a Prisma connection, the `beforeAll()` hook executes `assertSafeTestDatabaseUrl()`:
```typescript
beforeAll(async () => {
  // Fail-closed: Strictly validate database URL before connection
  assertSafeTestDatabaseUrl(process.env.DATABASE_URL, 'concurrency.e2e-spec');
  ...
```

### Invariants Enforced:
1. **Protocol:** Must strictly be `postgresql:` or `postgres:`.
2. **Host Allowlist:** Strictly confined to loopback: `localhost`, `127.0.0.1`, `::1`, `[::1]`. Any public IP, cloud hostname (e.g. AWS RDS, Supabase, Neon), or remote server is rejected immediately with `TestDatabaseSecurityError`.
3. **Database Name:** In Showcase mode, the database name must be strictly and exactly `vipnails_test`.
4. **URL Masking:** Error messages sanitize credentials via `sanitizeUrl()`, ensuring passwords are never logged to console or test output.

---

## 4. Safe E2E Launcher (`backend/run-e2e.js`)

Direct execution of test runners can accidentally inherit ambient shell environment variables. The Showcase E2E launcher (`backend/run-e2e.js`) establishes a secure execution boundary:

1. **Preflight Gate:** Validates the target database URL before child processes are spawned. If the URL is missing, invalid, or targets an unauthorized host, the runner logs an error and exits immediately (`process.exit(1)`).
2. **Environment Synchronization:** Overwrites both `process.env.DATABASE_URL` and `process.env.TEST_DATABASE_URL` with the validated URL string, ensuring Prisma Client and test hooks connect to the exact same database.
3. **CWD Locking:** Locks the child process working directory to `backend/`, preventing misresolved configuration paths.
4. **No Destructive Operations:** The launcher does **not** run `prisma migrate deploy` or `prisma db push` automatically. Database schema synchronization is an independent schema-changing operation restricted strictly to `vipnails_test` on localhost, explicitly invoked via `npm run db:push` (`backend/run-db-push.js`). The push launcher operates with fixed arguments pinning `backend/prisma/schema.prisma` and strictly prohibits data-loss override flags (`--force-reset`, `--accept-data-loss`).

---

## 5. Test Execution Guide

### Running Backend Unit Tests
```bash
cd backend
npm test
```

### Running Backend E2E Concurrency & RBAC Suites
```bash
# Ensure local test database is running:
# docker compose -f infrastructure/docker-compose.example.yml up -d

cd backend
npm run test:e2e
```

### Running Frontend Tests
```bash
cd frontend
npm test
```

---

## 6. Runtime Verification Notice

> [!NOTE]
> All test files, guards, launchers, and scripts documented herein exist physically in the repository and have been statically verified for syntax, import resolution, and logic consistency. Formal runtime compilation and execution of all test suites against a live container will be conducted during Phase 6.

