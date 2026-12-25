# SplitEase

SplitEase is a shared-expense management prototype for creating groups,
recording expenses, calculating member balances, and suggesting settlements.
Phase 0 restores the existing vanilla JavaScript dashboard and establishes
basic engineering, testing, and security foundations without changing the
existing MongoDB data model or implementing authentication.

## Implemented features

- Create and retrieve groups with named members
- Add expenses with a payer and equal participant split
- View total spending and member balances
- Generate suggested payments between members
- Persist groups and expenses in MongoDB
- Serve a responsive dashboard from Express
- Health and database-readiness endpoints
- Input validation, request body limits, security headers, safe errors, and graceful shutdown

## Technology stack

- Node.js
- Express 5
- MongoDB and Mongoose
- Vanilla HTML, CSS, and JavaScript
- Node's built-in test runner
- GitHub Actions CI

## Architecture

The browser loads the authoritative frontend from `public/`. Express exposes
the REST API under `/api/groups` and `/api/expenses`. Mongoose models persist
the current prototype data. Pure balance and settlement logic is in
`lib/calculations.js` so it can be tested independently.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and
[docs/ROADMAP.md](docs/ROADMAP.md).

## Prerequisites

- Node.js 20 or newer
- npm
- A MongoDB database for persistence

## Local setup

```bash
npm install
cp .env.example .env
```

Set `MONGODB_URI` in `.env` to a development or test database. Never commit
`.env`, credentials, or production connection strings.

## Running the application

```bash
npm start
```

Development mode:

```bash
npm run dev
```

The dashboard is served at `http://localhost:3000` by default. The API health
endpoint is `/api/health`; `/api/ready` reports whether MongoDB is connected.

## Verification commands

```bash
npm run lint
npm run format:check
npm test
npm run smoke
```

The local smoke command performs a static entry-point check because some
sandboxed environments prohibit TCP socket binding. CI runs the HTTP smoke
check and socket-based API test where networking is available.

## Current limitations

- No authentication or authorization
- Groups use free-form member names and are not user-owned
- Money is stored as floating-point rupee values
- Only equal splits are supported
- Settlement suggestions are not persisted or marked paid
- No expense editing, deletion, receipts, notifications, or payment execution
- Database-backed integration tests require an isolated test MongoDB URI
- ESLint and Prettier packages could not be downloaded in the offline recovery environment; committed configs and baseline checks are ready for installation in a networked environment

## Roadmap

Future phases will introduce React and TypeScript, secure authentication,
stable user and group identities, deterministic financial calculations, AI
receipt processing, ML analytics, collaborative workflows, and production
deployment controls. Planned functionality is not represented as implemented
in this Phase 0 release.
