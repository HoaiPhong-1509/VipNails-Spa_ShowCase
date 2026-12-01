# Backend — NestJS API

Backend service for the VIP Nails & Spa showcase platform. For full setup,
architecture, and environment details, see the [root README](../README.md).

## Quick reference

```bash
npm ci
npx prisma generate
npm run db:push          # fail-closed launcher; local vipnails_test only
npm run seed             # optional demo data (requires DEMO_ADMIN_PASSWORD)
npm run start:dev        # http://localhost:3001, Swagger at /api/docs
```

| Command | Description |
| --- | --- |
| `npm run build` | Compile with `nest build` |
| `npm run start:dev` | Watch-mode development server |
| `npm run start:prod` | Run compiled `dist/main` |
| `npm test` | Jest unit tests |
| `npm run test:e2e` | E2E suites against an isolated `vipnails_test` database |
| `npm run db:push` | Validated Prisma schema push (loopback + `vipnails_test` only) |
| `npm run db:migrate:deploy` | Apply committed Prisma migrations |
| `npm run seed` | Seed fictional demo data from `prisma/seed.example.ts` |

## Safety guards

- `run-db-push.js` rejects remote hosts, non-`vipnails_test` databases, and any
  caller-supplied Prisma arguments.
- `run-e2e.js` performs a preflight check and never runs migrations automatically.
- `src/utils/test-database-guard.ts` provides a second, in-process layer for E2E.

All configuration is documented in the root [`.env.example`](../.env.example).
