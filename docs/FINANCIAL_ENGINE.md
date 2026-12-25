# Deterministic financial engine

Phase 3 work begins with `packages/domain/src/money.ts`. New calculations use `bigint` minor units rather than JavaScript floating point.

- INR amounts are represented in paise.
- Decimal input is parsed from strings and rejects excess precision.
- Equal, exact, percentage, and weighted allocations reconcile exactly.
- Largest-remainder allocation uses stable input order for ties.
- Invalid amounts, duplicate participants, zero weights, and mismatched totals are rejected.

Existing MongoDB documents still contain floating-point `amount` values. They are not rewritten automatically. A future migration must inventory, validate, reconcile, and obtain explicit approval before changing existing data.

Tests include 1,000 seeded allocation scenarios covering equal and weighted splits. This is deterministic scenario testing, not exhaustive property-based proof.
