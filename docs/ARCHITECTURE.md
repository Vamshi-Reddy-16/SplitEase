# SplitEase architecture

## Decisions

1. Phase 1 is a root npm workspace with `apps/web`, `apps/api`, `packages/contracts`, and `packages/domain`.
2. HTTP transport, repository access, and pure financial calculations are separate. The API receives repositories through `createApiApp`, keeping integration tests isolated.
3. Zod schemas in `packages/contracts` define supported request and response shapes. The web client consumes documented `/api/v1` envelopes.
4. The existing `groups` and `expenses` collections remain unchanged. `groupName` remains the compatibility join until a later stable-ID migration.
5. Demo and test memory repositories are explicitly enabled. Production has no implicit fallback.
6. Authentication, identity, payments, and AI are out of scope for this phase.

## Request flow

```text
React page → TanStack Query → /api/v1 route → Zod validation
                                  ↓
                    repository → domain summary → response envelope
```

`GET /api/v1/groups/:name/summary` loads the group and its expenses, invokes `calculateBalances` and `makeSettlements` from `packages/domain`, and returns the authoritative result. The browser never recalculates the official summary.

## API contract

- `GET /api/health` — liveness.
- `GET /api/ready` — readiness response.
- `GET /api/v1/groups` — list groups.
- `POST /api/v1/groups` — create a group with named members.
- `GET /api/v1/expenses?groupName=` — list expenses.
- `POST /api/v1/expenses` — create an equal-split expense.
- `GET /api/v1/groups/:name/summary` — group, expenses, balances, settlements, total spending.

Success responses use `{ success: true, data }`; failures use `{ success: false, error: { code, message } }`. No authentication or authorization claim is implied.

## Compatibility and rollback

The Phase 0 CommonJS app, models, routes, tests, and commit remain in Git history. Phase 1 uses the same collection names and field names. Rollback is a Git revert or deployment selection of the Phase 0 commit; no data rollback is required because Phase 1 performs no destructive migration.
