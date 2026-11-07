# VIP NAILS & SPA — Salon Booking & Management System

> **Portfolio Showcase Repository**  
> Selected production-derived source code, architecture, and tests demonstrating full-stack TypeScript engineering for a high-volume appointment salon system.  
> **Live Production Reference:** [vipnailsshelby.com](https://vipnailsshelby.com/)

> [!NOTE]
> **Build and Test Verification Pending.**  
> This showcase repository contains selected production-derived modules and tests extracted into an isolated portfolio workspace. Full compilation, unit test execution, and end-to-end test verification will be conducted in subsequent phases.

---

## 1. Executive Summary & Engineering Objectives

**VIP NAILS & SPA** is a bespoke, enterprise-grade appointment scheduling and operational management platform engineered for a busy nail salon. Built as a decoupled monolith monorepo, the platform unifies public multi-guest appointment booking, an in-store tablet kiosk for walk-in check-in, real-time administrative queue management, and automated legal compliance auditing.

### Core Engineering Objectives:
- **Zero Double-Booking Guarantee:** Eliminate race conditions during high-concurrency peak hours via pessimistic database row locking and transactional capacity aggregation.
- **Strict Idempotency:** Guard against double-clicks, network retries, and race conditions using client-generated idempotency keys and canonical payload hashing.
- **Enterprise-Grade Access Security:** Implement secure administrative session management with Argon2id password hashing, Google OAuth 2.0 Single Sign-On (SSO) with state parameter protection, and strict CSRF origin validation.
- **Fail-Closed Test Database Protection:** Enforce multi-layered automated safeguards (`TestDatabaseGuard` and `run-e2e.js`) preventing test runners from ever touching non-isolated or production databases.
- **Regulatory & Audit Integrity:** Maintain immutable service snapshots at booking time and cryptographically verify policy agreement archives on application startup.

---

## 2. High-Level System Architecture

The project adopts a decoupled monolith architecture where the Next.js 16 frontend and NestJS 11 backend operate as distinct services with strict boundary contracts:

```mermaid
flowchart TD
    Client["Browser / Tablet Clients"] -->|HTTPS / Port 443| Nginx["Nginx Reverse Proxy"]
    
    subgraph FrontendApp["Frontend Application (Next.js 16)"]
        Nginx -->|/ (Page Routes)| NextApp["Next.js App Router (React 19)"]
        NextApp --> PublicPages["Public Booking Wizard (/book)"]
        NextApp --> KioskPWA["In-Store Tablet Kiosk (/checkin)"]
        NextApp --> AdminPortal["Admin Dashboard (/admin)"]
    end

    subgraph BackendApp["Backend Application (NestJS 11)"]
        Nginx -->|/api/*| NestCore["NestJS Core API"]
        NextApp -->|SSR / Client API Calls| NestCore
        NestCore --> CsrfGuard["CSRF & Origin Guard"]
        CsrfGuard --> AuthGuard["Session & Roles Guard"]
        AuthGuard --> AppModules["Domain Modules (Appointments, Kiosk, Auth, Settings)"]
    end

    subgraph DatabaseLayer["Persistence Layer (PostgreSQL 16)"]
        AppModules -->|Prisma ORM 6| Postgres[("PostgreSQL Database (Localhost / 5432)")]
        Postgres --> RowLock["Pessimistic Row Lock (SELECT ... FOR UPDATE)"]
        Postgres --> UniqueConstraint["Composite Unique (customerId + checkInBusinessDate)"]
    end
```

### Architectural Separation of Concerns:
- **Frontend (Next.js 16 & React 19):** Responsible for SEO-optimized public pages, the responsive 4-step multi-guest booking wizard, the touch-optimized in-salon check-in kiosk PWA, and administrative dashboards.
- **Backend (NestJS 11):** The single absolute source of truth for business timezone calculations, service capacity validation, pricing, session issuance, and audit tracking.
- **Database (PostgreSQL 16 & Prisma 6):** Enforces ACID transactional integrity, composite unique constraints, and foreign key relations.

---

## 3. Core Engineering Highlights

### A. Booking Concurrency & Pessimistic Row Locking
To eliminate race conditions when multiple clients attempt to book the salon's limited capacity simultaneously, booking creation runs inside an atomic Prisma interactive transaction. The engine explicitly serializes concurrent booking requests using pessimistic row-level locking on the singleton business settings row:
```typescript
// backend/src/appointments/appointments.service.ts
await tx.$executeRawUnsafe(
  'SELECT id FROM "BusinessSettings" WHERE "isSingleton" = true FOR UPDATE',
);
```
While holding the lock, the transaction aggregates all overlapping party sizes across the requested appointment window:
```typescript
const overlapping = await tx.appointment.aggregate({
  _sum: { partySize: true },
  where: {
    status: { not: 'CANCELLED' },
    startAt: { lt: endAtUtc },
    endAt: { gt: startAtUtc },
  },
});
if ((overlapping._sum.partySize || 0) + dto.partySize > settings.totalCapacity) {
  throw new ConflictException('Selected time slot has reached full salon capacity');
}
```

### B. Two-Tier Idempotency & Replay Defense
To prevent duplicate appointments from network retries or double clicks:
1. **Idempotency Key Check:** Each booking request carries a client-generated UUID idempotency key stored with a unique database index.
2. **Payload Hash Verification:** The payload is serialized into canonical sorted JSON and hashed via SHA-256 (`PoliciesService.computePayloadHash`). If an existing key is presented with an identical payload hash, the transaction safely returns the existing appointment; if the payload has changed, a `ConflictException` is thrown.

### C. In-Store Kiosk Tablet Check-In with Business Date Enforcement
In-salon tablet check-ins enforce an anti-duplicate rule: a guest cannot check in twice on the same calendar business day. Because UTC dates change earlier in the evening in US East time, the backend dynamically calculates the local salon business date using `date-fns-tz`:
```typescript
// Composite unique constraint in schema.prisma
@@unique([customerId, checkInBusinessDate])
```
If a customer checks in again later the same day, the database unique constraint prevents duplicate queue entries and returns their existing ticket status.

### D. Enterprise Authentication & Role-Based Access Control (RBAC)
- **Argon2id Password Hashing:** Administrative passwords are encrypted using native Argon2id (`argon2.argon2id`).
- **Google OAuth 2.0 SSO:** Implements single sign-on with multi-tab state tracking, requiring `email_verified: true` and mapping the stable Google Subject ID (`sub`) to internal administrator accounts.
- **Cryptographic Server-Side Sessions:** Issues 32-byte cryptographically random session tokens stored in the database as SHA-256 hashes with configurable TTL and `HttpOnly`, `SameSite=Lax`, `Secure` cookies.
- **Role Hierarchy:** Enforces `@Roles(Role.SUPER_ADMIN, Role.ADMIN, Role.MANAGER)` across administrative endpoints.

### E. Startup Legal Compliance & Cryptographic Archive Verification
`PoliciesService` calculates the SHA-256 hash of on-disk legal policy archives upon module initialization (`onModuleInit`). If an archive file is modified or missing, the application halts startup (`PolicyArchiveIntegrityError`), ensuring audit compliance.

---

## 4. Pinned Technology Stack

All production-critical dependencies use strictly pinned versions with zero floating ranges (`^` or `~`):

| Component | Pinned Version | Pinning Mechanism | Scope / Purpose |
|---|---|---|---|
| **Node.js** | `22.21.0` | `engines.node` & environment | Runtime environment (Frontend, Backend, CI/CD) |
| **npm** | `10.9.4` | `packageManager` & `engines.npm` | Package manager |
| **Next.js** | `16.3.4` | `dependencies` (exact) | Frontend App Router & SSR framework |
| **React** | `19.2.8` | `dependencies` (exact) | UI component library |
| **Tailwind CSS** | `4.3.3` | `devDependencies` (exact) | Utility-first styling engine |
| **NestJS** | `11.0.1` | `dependencies` (exact) | Backend enterprise modular API framework |
| **TypeScript** | `5.7.3` / `5.9.3` | `devDependencies` (exact) | Backend (`5.7.3`) and Frontend (`5.9.3`) |
| **Prisma ORM** | `6.19.3` | `dependencies` / `devDependencies` | Type-safe database client and schema modeling |
| **PostgreSQL** | `16-alpine` | Docker image digest | `@sha256:cf78e76683b9ca8c5733cbbdce6c9262b45b6767934dd0a95e671f9a0fc20685` |
| **Argon2** | `0.45.1` | `dependencies` (exact) | Native password hashing algorithm (Argon2id) |

---

## 5. Codebase Navigation Map

```text
D:/VipNailsSpa_Showcase_Workspace/
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma               # Authoritative Prisma schema & indexes
│   │   └── seed.example.ts             # Sanitized demo data seeder (Argon2id)
│   ├── scripts/
│   │   └── preflight-db.js             # Fail-closed local database validator
│   ├── src/
│   │   ├── appointments/               # Concurrency locking & multi-guest booking
│   │   ├── auth/                       # Argon2id, Google OAuth, Sessions & RBAC
│   │   ├── business-settings/          # Salon hours, capacity & settings management
│   │   ├── customers/                  # Customer directory & history tracking
│   │   ├── events/                     # Real-time kiosk event dispatching
│   │   ├── kiosk/                      # In-store tablet check-in & business date
│   │   ├── policies/                   # Cryptographic policy hashing & consent
│   │   ├── prisma/                     # Global Prisma database service
│   │   ├── public/                     # Public storefront APIs & availability
│   │   └── services/                   # Service menu & category management
│   ├── test/
│   │   ├── helpers/                    # TestDatabaseGuard security helper
│   │   ├── booking-domain.e2e-spec.ts  # Booking domain E2E test suite
│   │   ├── concurrency.e2e-spec.ts     # Pessimistic locking & idempotency E2E tests
│   │   ├── roles-guard.e2e-spec.ts     # RBAC authorization E2E test suite
│   │   ├── throttler.e2e-spec.ts       # Rate limiting E2E test suite
│   │   └── jest-e2e.json               # E2E test configuration
│   ├── run-db-push.js                  # Safe fail-closed Prisma schema push launcher
│   └── run-e2e.js                      # Safe fail-closed E2E test launcher
├── frontend/
│   ├── app/
│   │   ├── (public)/book/page.tsx      # 4-step multi-guest booking wizard
│   │   ├── checkin/page.tsx            # In-salon tablet kiosk check-in PWA
│   │   └── admin/                      # Admin login, queue monitor & customer profiles
│   ├── components/                     # UI components, layout headers, and footers
│   └── lib/api-client.ts               # Type-safe API client wrapper
├── infrastructure/
│   └── docker-compose.example.yml      # Isolated test PostgreSQL 16 container
├── docs/
│   ├── architecture.md                 # In-depth architectural patterns & diagrams
│   ├── security.md                     # Security models, threat mitigation & RBAC
│   ├── testing.md                      # Test runner mechanics & TestDatabaseGuard
│   └── migration-examples/             # Production DDL migration SQL references
└── .env.example                        # Minimal showcase environment template
```

---

## 6. Local Development & Testing Instructions

Follow these steps to run the isolated showcase environment on a local workstation:

### Prerequisites
- Node.js `22.21.0` and npm `10.9.4`
- Docker Engine & Docker Compose

### Step 1: Start Isolated PostgreSQL 16 Container
Start the test database bound strictly to loopback (`127.0.0.1:5432`):
```bash
docker compose -f infrastructure/docker-compose.example.yml up -d
```

### Step 2: Configure Environment Variables
Copy the template configuration:
```bash
cp .env.example .env
```
*Note: The canonical test database is strictly `vipnails_test` on `localhost`.*

### Step 3: Switch to Backend Workspace
Switch to the `backend` directory where database management scripts and schemas reside:
```bash
cd backend
npm ci
```

### Step 4: Safe Schema Initialization & Optional Demo Data
Schema synchronization is strictly restricted to the isolated local `vipnails_test` database. To eliminate human error, schema updates must always execute through the unified `run-db-push.js` launcher (`npm run db:push`):
- **Safety Boundaries:** The launcher validates that `DATABASE_URL` targets `vipnails_test` on loopback (`localhost`, `127.0.0.1`, `::1`). Never point it at staging or production.
- **Fixed Hardened Parameters:** The launcher executes local Prisma CLI with a fixed argument list pinning `backend/prisma/schema.prisma`. It rejects all caller-supplied arguments (flags like `--force-reset`, `--accept-data-loss`, and custom `--schema` are prohibited to prevent bypassing data-loss protections).
- **Schema Synchronization:** Does not run migration history; it synchronizes the authoritative Prisma schema directly with the local test database.

```bash
# Push schema via the unified fail-closed launcher
npm run db:push

# (Optional) Seed demonstration services, hours, and an optional demo admin
DEMO_ADMIN_PASSWORD="your-strong-test-password" npx ts-node prisma/seed.example.ts
```

### Step 5: Run Automated Test Suites
```bash
# Run backend unit test specs
npm test

# Run backend E2E concurrency and RBAC tests via the safe launcher
npm run test:e2e

# Run frontend unit tests
cd ../frontend
npm ci
npm test
```

### Step 6: Start Local Development Servers
```bash
# In backend directory:
npm run start:dev

# In frontend directory (new terminal):
npm run dev
```
Open [http://localhost:3000/book](http://localhost:3000/book) to access the booking wizard or [http://localhost:3000/checkin](http://localhost:3000/checkin) for the tablet kiosk.

---

## 7. Supporting Documentation

For deep technical dives, refer to the dedicated documents in `docs/`:

- [docs/architecture.md](docs/architecture.md): Detailed component architecture, sequence diagrams, and design trade-offs.
- [docs/security.md](docs/security.md): Threat modeling, session cryptographic lifecycle, OAuth state validation, and CSRF protection.
- [docs/testing.md](docs/testing.md): Automated testing strategy, `TestDatabaseGuard` mechanics, and safe E2E launcher validation.
- [docs/migration-examples/](docs/migration-examples/): Production PostgreSQL DDL migrations illustrating locking functions and composite constraints.

---

## 8. Portfolio Notice & Limitations

- **Showcase Scope:** This repository is an curated portfolio showcase extracted from an operational production application. Proprietary operational runbooks, backup scripts, and deployment pipelines remain private.
- **Sample Legal Texts:** Policy documents in `backend/src/policies/archive/` are fictional portfolio examples; they do not constitute operational legal advice or approved policies.
- **Build/Test Notice:** Source code and tests have been statically verified and reconciled; formal runtime build and test suite execution will be conducted during Phase 6.
- **Intellectual Property:** All rights reserved by the project owner. No open-source license is granted.
