# Frontend — Next.js App

Next.js 16 App Router frontend for the VIP Nails & Spa showcase platform. For full
setup, architecture, and environment details, see the [root README](../README.md).

## Quick reference

```bash
npm ci
npm run dev      # http://localhost:3000
npm run build    # production build
npm start        # serve the production build
```

| Command | Description |
| --- | --- |
| `npm run dev` | Development server with hot reload |
| `npm run build` | Optimized production build |
| `npm run start` | Serve the production build |
| `npm run lint` | ESLint |
| `npm test` | Node test-runner suites (`test/*.test.mjs`) |
| `npm run test:e2e` | Playwright browser tests |

## Main routes

- `/` — public marketing site, services, gallery, reviews, contact.
- `/book` — multi-step booking flow.
- `/checkin` — tablet kiosk check-in PWA (`/checkin/setup` for provisioning).
- `/admin` — protected operations dashboard and notification center.

The frontend expects the backend at `API_URL` (default `http://localhost:3001`).
See the root [`.env.example`](../.env.example) for all variables.
