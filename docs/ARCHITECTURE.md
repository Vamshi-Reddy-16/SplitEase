# SplitEase Architecture

## Current Phase 0 architecture

SplitEase is a small Express application serving a vanilla JavaScript frontend
from `public/`. The API is under `/api`, with MongoDB persistence through
Mongoose models for groups and expenses.

```text
Browser
  -> public/index.html + public/js/app.js + public/css/style.css
  -> Express app (app.js)
  -> routes/groups.js and routes/expenses.js
  -> Mongoose models
  -> MongoDB
```

Pure balance and settlement calculations are available in `lib/calculations.js`
for testing. The current prototype still uses floating-point rupee values;
integer paise/Decimal128 calculations are planned for the financial-engine
phase.

## Planned architecture

- React and TypeScript frontend with typed API contracts
- Versioned API and service/domain layer
- Secure authentication and group membership authorization
- Immutable financial ledger and deterministic money calculations
- Receipt processing pipeline using AI with human-review safeguards
- Analytics/ML services isolated from transaction integrity paths
- Managed deployment with observability, backups, CI/CD, and secret management
