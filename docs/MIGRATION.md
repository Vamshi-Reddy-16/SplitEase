# Data migration policy

No live Atlas migration is run by the repository or CI.

The compatibility model remains:

- `groups` documents use named members and a group name.
- `expenses` documents use `groupName` and floating-point `amount`.
- Existing records remain untouched.
- New deterministic minor-unit helpers are available in the domain package but are not silently applied to legacy documents.

Any future migration must provide an inventory, dry-run report, ambiguity report, reconciliation totals, backup, idempotency, and rollback procedure. Historical free-form members must never be assigned to registered users without explicit evidence.
