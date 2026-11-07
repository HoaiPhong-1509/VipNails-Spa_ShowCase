# VIP NAILS & SPA — Security & Access Control Architecture

> **Technical Reference Document**  
> Comprehensive specification of authentication, authorization, session lifecycles, CSRF mitigations, database isolation guards, and threat prevention mechanisms.

---

## 1. Threat Model & Security Boundaries

The application handles appointment reservations, customer contact details, in-salon tablet queue tickets, and administrative salon controls. The threat model addresses the following core risks:

| Threat Vector | Mitigation Strategy | Implemented Component |
|---|---|---|
| **Double-Booking & Capacity Race Conditions** | Pessimistic row locking on singleton settings inside serializable transactions. | `AppointmentsService.createAppointment` |
| **Duplicate Form Submissions / Network Retries** | Client-generated UUID idempotency keys + sorted canonical payload SHA-256 hashing. | `PoliciesService.computePayloadHash` |
| **Credential Stuffing & Brute Force** | IP & account-level rate limiting on login endpoints + progressive account lockout. | `@nestjs/throttler`, `AdminUser.lockedUntil` |
| **Session Hijacking & Token Replay** | 32-byte cryptographically random session tokens; stored only as SHA-256 hashes in DB. | `AuthService.issueSession` |
| **Cross-Site Request Forgery (CSRF)** | `HttpOnly`, `SameSite=Lax` cookies; strict `Origin` and `Referer` verification on state-changing calls. | `CsrfGuard` |
| **OAuth Consent Replay & State Tampering** | High-entropy 32-byte CSPRNG state tokens with rolling cookie TTL and in-memory single-use replay consumption. | `GoogleAuthService.generateAuthUrl` |
| **Accidental Production Database Overwrite** | Multi-layer fail-closed guards blocking test suites from targeting non-test databases. | `TestDatabaseGuard`, `run-e2e.js`, `preflight-db.js` |
| **Tampered Legal & Compliance Documents** | Startup SHA-256 byte hashing of on-disk legal policy archives against compiled constants. | `PoliciesService.verifyArchiveIntegrity` |

---

## 2. Authentication & Session Cryptography

The platform strictly segregates administrative access from customer booking (customers never register accounts or hold persistent credentials; they identify via phone verification at check-in).

```mermaid
flowchart LR
    subgraph ClientSession["Client Browser"]
        Cookie["HttpOnly Cookie\n(vip_admin_session=32-byte-hex)"]
    end

    subgraph AuthPipeline["NestJS Auth Pipeline"]
        Guard["AdminAuthGuard"]
        HashEngine["crypto.createHash('sha256')"]
    end

    subgraph Database["PostgreSQL Database"]
        SessionTable[("Session Table\n(tokenHash=SHA256, expiresAt)")]
        AdminTable[("AdminUser Table\n(passwordHash=Argon2id, role)")]
    end

    Cookie -->|Inbound Request| Guard
    Guard --> HashEngine
    HashEngine -->|Lookup tokenHash| SessionTable
    SessionTable -->|adminUserId| AdminTable
```

### A. Argon2id Password Hashing
Local administrative credentials use Argon2id, the winner of the Password Hashing Competition (PHC), providing superior resistance against GPU/ASIC-accelerated offline attacks:
```typescript
// backend/src/auth/auth.service.ts
const isPasswordValid = await argon2.verify(adminUser.passwordHash, loginDto.password);
```

### B. Session Token Lifecycle & Storage
1. **Token Generation:** When an admin authenticates, the server generates 32 bytes of secure random entropy:
   ```typescript
   const sessionToken = crypto.randomBytes(32).toString('hex');
   ```
2. **One-Way Token Hashing:** The raw `sessionToken` is transmitted **only** to the client browser inside an `HttpOnly`, `SameSite=Lax`, `Secure` cookie (`vip_admin_session`).
3. **Database Storage:** The database stores **only** the SHA-256 hash of the token (`tokenHash`). Even in the event of an unauthorized database dump, raw session tokens cannot be recovered or replayed.
4. **Time-To-Live (TTL):** Sessions expire after a configurable TTL (default 7 days) and are purged automatically.

---

## 3. Google OAuth 2.0 State Protection

Google Single Sign-On protects against OAuth CSRF and replay attacks through high-entropy state tracking:
1. **State Generation:**
   ```typescript
   // backend/src/auth/google-auth.service.ts
   // Generates 32-byte CSPRNG state and appends to a rolling active state list (max 5) in a base64 cookie
   const state = crypto.randomBytes(32).toString('hex');
   stateList.push({ state, createdAt: now });
   const stateCookieValue = Buffer.from(JSON.stringify(stateList)).toString('base64');
   ```
2. **Callback Verification:** Upon return from Google, `validateAndConsumeState()` asserts that `!this.consumedStates.has(incomingState)`, verifies TTL (`Date.now() - createdAt < 600000` [10 minutes]), compares tokens using constant-time `crypto.timingSafeEqual`, records the token in the in-memory `consumedStates` Map (preventing single-use replays), and removes the state from the cookie.
3. **Verified Email Enforcement:** The server verifies the Google ID token payload and requires `email_verified: true` before granting administrative access.

---

## 4. Cross-Site Request Forgery (CSRF) & Origin Defense

`CsrfGuard` operates as an application-wide guard registered via `APP_GUARD`:
- **Safe Methods:** `GET`, `HEAD`, and `OPTIONS` requests pass without origin validation (enforcing that no state changes occur in safe methods).
- **State-Changing Methods:** For `POST`, `PUT`, `PATCH`, and `DELETE` requests:
  1. Inspects the `Origin` header; if absent, falls back to `Referer`.
  2. Parses the header via the WHATWG `URL` parser.
  3. Validates that `protocol://host[:port]` strictly matches `process.env.APP_ORIGIN`.
  4. If origin headers are forged, mismatching, or unparseable, the request is terminated with `403 Forbidden`.

---

## 5. Role-Based Access Control (RBAC)

Administrative authorization is governed by the `@Roles()` decorator and `RolesGuard`:
```typescript
export enum Role {
  SUPER_ADMIN = 'SUPER_ADMIN',
  ADMIN = 'ADMIN',
  MANAGER = 'MANAGER',
}
```
- **`SUPER_ADMIN`:** Full privileges including system settings, operating hours, capacity tuning, and administrator account management.
- **`ADMIN`:** Daily salon operations, customer directory management, walk-in queue oversight, and booking modifications.
- **`MANAGER`:** Restricted queue viewing and staff oversight (prohibited from altering business settings or deleting records).

`RolesGuard` extracts required role metadata via `Reflector` and verifies that the authenticated user possesses one of the allowed roles (`requiredRoles.includes(user.role)`).

---

## 6. Database Safety & Multi-Layer Test Isolation

To eliminate the catastrophic risk of test runners or migration scripts mutating persistent staging or production databases, the project enforces a three-tier fail-closed security perimeter:

```mermaid
flowchart TD
    RunCmd["Developer invokes: npm run test:e2e"] --> Launcher["Tier 1: backend/run-e2e.js Preflight"]
    
    subgraph PreflightChecks["Launcher Validation Checks"]
        Launcher --> Check1["1. Protocol check: postgresql: or postgres:"]
        Check1 --> Check2["2. Host check: strictly localhost, 127.0.0.1, ::1"]
        Check2 --> Check3["3. DB name check: strictly 'vipnails_test'"]
        Check3 --> Check4["4. Synchronize process.env.DATABASE_URL = rawUrl"]
    end

    Check4 -->|All checks pass| JestSpawn["Spawn Jest Process"]
    Check1 -.->|Any check fails| Abort1["Abort process.exit(1) - JEST NEVER SPAWNED"]
    Check2 -.->|Any check fails| Abort1
    Check3 -.->|Any check fails| Abort1

    subgraph JestExecution["Tier 2: Jest Test Execution"]
        JestSpawn --> TestHook["beforeAll() hook in *.e2e-spec.ts"]
        TestHook --> Guard2["TestDatabaseGuard.assertSafeTestDatabaseUrl()"]
        Guard2 -->|Valid| NestInit["Initialize NestJS Application & Connect"]
        Guard2 -.->|Invalid| Abort2["Throw TestDatabaseSecurityError - HALT TEST"]
    end

    subgraph SchemaPush["Tier 3: Schema DDL Push Guard"]
        SchemaCmd["Developer invokes: npm run db:push"] --> PushLauncher["backend/run-db-push.js\n(Hardened Execution Boundary)"]
        PushLauncher -->|Validates vipnails_test on localhost| PushExec["Spawns local Prisma CLI with validated DATABASE_URL\n& pinned schema (rejects user arguments)"]
    end
```

### Invariants Enforced by `TestDatabaseGuard`:
1. **Loopback Only:** Disallows all non-local hostnames, public IP addresses, and remote host domains.
2. **Exact Database Allowlist:** In Showcase mode, tests are strictly confined to `vipnails_test`. Target names such as `vipnails`, `vipnails_production`, or persistent staging names trigger immediate process abortion.
3. **Double Verification:** Even if the outer launcher was somehow bypassed, every E2E test suite executes `assertSafeTestDatabaseUrl` in its `beforeAll()` hook before compiling the NestJS test module.

---

## 7. Legal Policy Startup Integrity Hashing

`PoliciesService` calculates the SHA-256 hash of on-disk policy archives (`backend/src/policies/archive/*.txt`) on application bootstrap:
```typescript
// backend/src/policies/policies.service.ts
const calculatedHash = crypto.createHash('sha256').update(fileBuffer).digest('hex');
if (calculatedHash !== policy.hash) {
  throw new PolicyArchiveIntegrityError(`Hash mismatch for version '${policy.version}'`);
}
```
If an archive file is tampered with or corrupted on disk, the NestJS module throws `PolicyArchiveIntegrityError`, preventing the application from starting in an inconsistent compliance state.
