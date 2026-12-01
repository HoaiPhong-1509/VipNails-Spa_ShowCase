# VIP NAILS & SPA — System Architecture & Design Patterns

> **Technical Reference Document**  
> In-depth analysis of component architecture, request lifecycles, database modeling, and trade-off decisions.

---

## 1. Architectural Philosophy & Principles

VIP NAILS & SPA is engineered as a decoupled monolith monorepo. It prioritizes simplicity, operational predictability, and strong ACID guarantees over distributed system complexity.

### Core Architectural Decisions:
1. **Single Source of Truth:** The NestJS backend is the sole authority for business logic, capacity calculations, service pricing, and appointment availability. The frontend never computes or dictates availability.
2. **Pessimistic Over Optimistic Concurrency:** High-volume booking contention during peak hours requires strict serialization rather than retry loops. We use database row locks (`SELECT ... FOR UPDATE`) to guarantee zero double-booking.
3. **Decoupled Boundary Contracts:** Frontend and backend run in isolated runtimes and communicate strictly via HTTP REST APIs. They do not share memory or processes.
4. **Data Integrity Over Eventual Consistency:** Key business constraints (such as daily walk-in check-in limits) are enforced at the database layer via composite unique constraints.

---

## 2. Component Architecture & Domain Boundaries

The application is decomposed into cohesive domain modules:

```mermaid
flowchart TD
    subgraph Frontend["Frontend Layer (Next.js 16)"]
        PublicRouter["App Router (Public)"]
        AdminRouter["App Router (Admin)"]
        KioskRouter["App Router (Kiosk PWA)"]
        ApiClient["API Client (lib/api-client.ts)"]
        
        PublicRouter --> ApiClient
        AdminRouter --> ApiClient
        KioskRouter --> ApiClient
    end

    subgraph BackendCore["NestJS 11 Core API"]
        GlobalGuards["Global Security (CsrfGuard, Throttler)"]
        GlobalGuards --> AuthModule["AuthModule (Argon2, Google SSO, Sessions)"]
        
        AuthModule --> ApptModule["AppointmentsModule (Booking, Concurrency, Locking)"]
        AuthModule --> KioskModule["KioskModule (Tablet Check-In, Business Date)"]
        AuthModule --> CustModule["CustomersModule (History, CRM)"]
        AuthModule --> SettingsModule["BusinessSettingsModule (Hours, Capacity)"]
        AuthModule --> PolicyModule["PoliciesModule (SHA-256 Archive Auditing)"]
        
        ApptModule --> EventsModule["EventsModule (Kiosk Live Dispatch)"]
        KioskModule --> EventsModule
    end

    subgraph DataAccess["Persistence Layer"]
        PrismaService["PrismaService (Global @prisma/client)"]
        PostgresDB[("PostgreSQL 16 Relational Engine")]
        
        ApptModule --> PrismaService
        KioskModule --> PrismaService
        CustModule --> PrismaService
        SettingsModule --> PrismaService
        PolicyModule --> PrismaService
        
        PrismaService --> PostgresDB
    end
```

### Supporting domains

The diagram above highlights the booking-critical path. The same NestJS
application also hosts these cohesive modules:

| Module | Responsibility |
| --- | --- |
| `admin-users` | SUPER_ADMIN-only lifecycle, protected root accounts, role/security events |
| `media` | Validated image uploads, free-space guards, concurrency-safe storage |
| `monitoring` | Health checks, backup status, worker telemetry, retention controls |
| `notifications` | Transactional outbox, notification fan-out, SSE + Web Push + SMTP escalation |
| `operational-events` | SSE connection registry and realtime admin activity stream |
| `public` | Read-only endpoints for marketing content and public service data |
| `policies` | Versioned legal archive, SHA-256 integrity checks, consent evidence |

### Notification delivery pipeline

Domain services append events to a transactional outbox inside the same database
transaction as the business change. A leased worker then fans each event out to
eligible recipients based on category subscriptions:

```mermaid
flowchart LR
    Domain["Domain service<br/>(appointment, security, system alert)"]
    Outbox[("NotificationOutbox")]
    Worker["Outbox worker<br/>(lease + retry)"]
    Prefs["Recipient preferences<br/>& category routing"]
    SSE["SSE stream<br/>(in-app)"]
    Push["Web Push worker<br/>(VAPID)"]
    Mail["SMTP escalation<br/>(optional)"]
    Retention["Retention sweeps<br/>(configurable)"]

    Domain -->|same tx| Outbox
    Outbox --> Worker
    Worker --> Prefs
    Prefs --> SSE
    Prefs --> Push
    Prefs --> Mail
    Outbox --> Retention
```

This guarantees that a browser refresh or transient delivery failure never loses a
notification, while keeping the booking transaction fast.

---

## 3. High-Concurrency Multi-Guest Booking Flow

When a client submits an appointment request, the request passes through multi-layer validation and pessimistic row locking:

```mermaid
sequenceDiagram
    autonumber
    actor Client as Customer (Browser)
    participant API as AppointmentsController
    participant Svc as AppointmentsService
    participant DB as PostgreSQL (Prisma tx)

    Client->>API: POST /api/public/appointments (payload + idempotencyKey)
    API->>Svc: createAppointment(dto, idempotencyKey)
    
    rect rgb(240, 248, 255)
        Note over Svc,DB: Atomic Interactive Transaction ($transaction)
        Svc->>DB: SELECT id FROM "BusinessSettings" WHERE "isSingleton" = true FOR UPDATE
        Note over DB: Serializes concurrent booking requests
        
        Svc->>DB: Check existing appointment by idempotencyKey
        alt Key exists with identical payload hash
            Svc-->>Client: Return existing appointment (Idempotent 200 OK)
        else Key exists with DIFFERENT payload hash
            Svc-->>Client: Throw 409 Conflict (Idempotency conflict)
        end
        
        Svc->>DB: Aggregate overlapping bookings SUM(partySize) in [startAt, endAt)
        alt Overlapping partySize + dto.partySize > settings.totalCapacity
            Svc-->>Client: Throw 409 Conflict (Salon capacity reached)
        end

        Svc->>DB: Upsert Customer record (by normalized phone)
        Svc->>DB: Insert Appointment header (PENDING status, UTC times)
        Svc->>DB: Insert AppointmentService records (Immutable price & duration snapshots)
        Svc->>DB: Record PolicyAgreement (consent audit record)
        Note over DB: Transaction commits & row lock releases
    end

    Svc-->>Client: 201 Created (Appointment Details & Guest Summary)
```

---

## 4. Google OAuth 2.0 Single Sign-On (SSO) Sequence

Administrative authentication supports Google OAuth 2.0 with state verification preventing replay and session hijacking attacks:

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Salon Administrator
    participant Browser as Browser Client
    participant AuthCtrl as AuthController
    participant GoogleSvc as GoogleAuthService
    participant Google as Google Identity Server
    participant DB as PostgreSQL (Prisma)

    Admin->>Browser: Clicks "Sign in with Google"
    Browser->>AuthCtrl: GET /api/auth/google
    AuthCtrl->>GoogleSvc: generateAuthUrl()
    Note over GoogleSvc: Generates 32-byte CSPRNG state & rolling cookie (TTL 10m)
    GoogleSvc-->>Browser: 302 Redirect to accounts.google.com/o/oauth2/v2/auth

    Admin->>Google: Authenticates with Google account
    Google-->>Browser: 302 Redirect to /api/auth/google/callback?code=...&state=...
    Browser->>AuthCtrl: GET /api/auth/google/callback?code=...&state=...
    
    AuthCtrl->>GoogleSvc: handleCallback(code, state)
    GoogleSvc->>GoogleSvc: Validate state token, TTL (< 10 mins) & single-use consumption
    GoogleSvc->>Google: Exchange authorization code for tokens
    Google-->>GoogleSvc: Returns ID token & access token
    GoogleSvc->>GoogleSvc: Verify ID token signature & extract subject ID (sub)
    GoogleSvc->>DB: Find AdminUser by googleSubjectId or email
    
    alt User not found or inactive
        GoogleSvc-->>Browser: 302 Redirect to /admin/login?error=unauthorized
    else User authorized (ACTIVE)
        GoogleSvc->>DB: Create Session record (32-byte entropy, SHA-256 tokenHash)
        GoogleSvc-->>Browser: 302 Redirect to /admin/check-in with Set-Cookie: vip_admin_session
    end
```

---

## 5. Domain Data Model & Entity Relationships

The Prisma relational schema enforces referential integrity and composite business constraints:

```mermaid
erDiagram
    BusinessSettings ||--o{ BusinessHour : "defines operating schedule"
    ServiceCategory ||--o{ Service : "categorizes"
    Customer ||--o{ Appointment : "books"
    Customer ||--o{ CheckIn : "checks in"
    Customer ||--o{ PolicyAgreement : "consents to"
    Appointment ||--o{ AppointmentService : "contains service snapshots"
    AdminUser ||--o{ Session : "authenticates"

    BusinessSettings {
        uuid id PK
        boolean isSingleton UK
        string businessName
        int totalCapacity
        string timezone
    }

    Customer {
        uuid id PK
        string phone UK
        string fullName
        string email
    }

    Appointment {
        uuid id PK
        uuid customerId FK
        datetime startAt
        datetime endAt
        int partySize
        string status
        string idempotencyKey UK
        string payloadHash
    }

    AppointmentService {
        uuid id PK
        uuid appointmentId FK
        string serviceName
        decimal servicePrice
        int serviceDurationMinutes
    }

    CheckIn {
        uuid id PK
        uuid customerId FK
        string checkInBusinessDate
        string status
        datetime checkInTime
    }

    AdminUser {
        uuid id PK
        string email UK
        string googleSubjectId UK
        string passwordHash
        string role
        boolean isActive
    }

    Session {
        uuid id PK
        uuid adminUserId FK
        string tokenHash UK
        datetime expiresAt
    }
```

### Key Data Integrity Invariants:
- `@@unique([customerId, checkInBusinessDate])` in `CheckIn`: Guarantees at the database level that a customer cannot check in twice on the same calendar business day.
- `idempotencyKey` Unique Index in `Appointment`: Ensures hardware-level uniqueness on client submission tokens.
- `isSingleton` Unique Index in `BusinessSettings`: Enforces a single settings record in the table, enabling deterministic row locking.

---

## 6. Architecture Trade-Offs & Design Decisions

### A. Decoupled Monolith vs. Microservices
- **Decision:** Build as an independent monolith with clean modular boundaries rather than microservices.
- **Rationale:** The application serves a single business entity with unified transactional requirements (booking capacity, customer records, and kiosk queues). Microservices would introduce distributed transaction overhead (Saga/2PC), network latency, and operational fragility without providing scaling benefits.

### B. PostgreSQL Row Locking vs. Redis Distributed Locks
- **Decision:** Use PostgreSQL row-level locks (`SELECT ... FOR UPDATE`) within Prisma interactive transactions instead of Redis (`Redlock`).
- **Rationale:** The booking engine requires strict atomicity across customer upsert, capacity validation, appointment creation, and service snapshot recording. Using PostgreSQL's native engine ensures that if the lock is acquired, the transaction commits or rolls back atomically in the same engine. Introducing Redis would require two-phase coordination and add an external stateful infrastructure failure point.

### C. Client Timezone vs. Server Timezone Authority
- **Decision:** The server is the absolute authority on salon time. All database timestamps are persisted in UTC, while daily business dates are computed dynamically using `date-fns-tz` against the configured salon timezone (`America/New_York`).
- **Rationale:** Prevents client clock skew, daylight saving anomalies, and mobile browser timezone discrepancies from corrupting appointment slots or walk-in queue dates.
