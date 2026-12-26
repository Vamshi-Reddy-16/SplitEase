# SplitEase

SplitEase is a collaborative expense workspace for named groups. Phase 1 adds a React/TypeScript web application, a strict TypeScript API, shared Zod contracts, and an authoritative backend summary service while preserving the Phase 0 prototype and MongoDB document compatibility.

## Implemented

- Responsive light/dark application shell with desktop sidebar and mobile drawer.
- Dashboard metrics derived from the selected group’s recorded expenses.
- Group creation with duplicate-member validation and group details.
- Equal-split expense creation with payer/participant validation and split preview.
- Expense search by description or payer.
- React Router, TanStack Query, React Hook Form, and Zod validation.
- `/api/v1` contracts and backend-authoritative balances and settlements.
- Isolated `SKIP_DATABASE=1` and clearly labelled `DEMO_MODE=1` repositories.

## Architecture

```text
apps/web (React + Vite + TypeScript)
        │ same-origin /api proxy
apps/api (Express + TypeScript)
        │ shared Zod contracts + domain package
packages/contracts ─── packages/domain
        │
MongoDB repositories (existing groups/expenses collections)
```

The root lockfile and npm workspaces provide one reproducible dependency graph. The original CommonJS prototype remains for historical compatibility and is not the Phase 1 runtime.

```text
apps/web/              React pages, API client, design system styles
apps/api/              application factory, repositories, v1 routes, server
packages/contracts/    Zod schemas and TypeScript API types
packages/domain/       pure balance and settlement functions
tests/                 browser workflows and Phase 0 regression tests
docs/                  architecture and migration decisions
```

## Local setup

```bash
npm install
npm run dev
```

The web app runs at `http://127.0.0.1:4174`; the API runs at `http://127.0.0.1:3001`. Vite proxies `/api` to the API. For an isolated empty workspace:

```bash
SKIP_DATABASE=1 CORS_ORIGINS=http://127.0.0.1:4174 npm run dev
```

For deterministic synthetic data, use `DEMO_MODE=1` in non-production only. Demo mode is labelled in the UI and uses an in-memory repository; it never reads or writes Atlas data. Production refuses demo mode and requires `MONGODB_URI`.

## Environment variables

Copy `.env.example` to `.env` and provide `MONGODB_URI` for a real database. For Atlas, copy the connection string from the authorized Atlas project (the hostname must be the exact current cluster hostname), URL-encode reserved characters in the username/password, allow the client IP in Atlas Network Access, and use a database name, for example:

```env
MONGODB_URI=mongodb+srv://<username>:<url-encoded-password>@<cluster-host>/<database>?retryWrites=true&w=majority&appName=SplitEase
```

Verify the SRV hostname with `dig SRV _mongodb._tcp.<cluster-host>` and run the non-destructive application readiness check; never paste the URI into logs or commit it. Set `CORS_ORIGINS` to exact allowed origins. `PORT`, `NODE_ENV`, `SKIP_DATABASE`, and `DEMO_MODE` are also supported.

Receipt and assistant Gemini adapters are disabled unless an authorized SplitEase key is configured in the AI service environment:

```env
SPLITEASE_GEMINI_API_KEY=<authorized-key>
SPLITEASE_GEMINI_MODEL=<supported-model-id>
AI_SERVICE_TOKEN=<shared-internal-service-token>
```

Use the model identifier supported by the currently installed Google SDK and keep these values in an untracked `.env`; the fixture provider remains the credential-free verification path. No live Atlas or Gemini request is claimed by the release-candidate tests.

## Verification

```bash
npm run lint
npm run format:check
npm run typecheck
npm run build
npm run test:unit
npm run test:integration
npx playwright install chromium
npx playwright test
npm audit
```

The browser suite runs at 1440×900, 768×1024, and 390×844 and checks the group/expense/balance workflow, reload behavior, theme persistence, mobile navigation, overflow, console errors, and failed requests.

## Financial and compatibility boundaries

Phase 1 preserves the verified floating-point equal-split behavior. The backend calculates balances and settlements; the frontend renders those results and does not duplicate financial logic. Existing documents remain in the `groups` and `expenses` collections with the current `groupName` relationship. No migration or destructive rewrite is performed. Stable group IDs and deterministic integer-paise calculations are deferred to Phase 3.

There is no authentication, identity model, payment action, percentage split, weighted split, recurring expense, or AI feature in Phase 1. “Group spending” means recorded group total, not a personal obligation.

## Current limitations

- Atlas connectivity depends on local DNS/network and credentials; CI does not require Atlas.
- The current schema remains name-linked for compatibility.
- Floating-point money semantics remain until the planned paise engine is designed and migrated safely.
- Demo/test repositories are intentionally non-persistent.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/ROADMAP.md](docs/ROADMAP.md).
