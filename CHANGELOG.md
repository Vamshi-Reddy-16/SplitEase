# Changelog

## 2.0.0-rc.1 candidate

Unreleased release-candidate work on top of `eb422f0`:

- Added persisted receipt extraction and approval history.
- Added exact paise reconciliation at receipt review time.
- Added editable receipt review fields, participant assignment, and idempotent receipt-to-expense confirmation.
- Added authenticated API regression coverage for receipt review and replay.
- Retained fixture-only AI verification and synthetic-only ML disclosure.

The candidate is not a stable production release. Live Atlas connectivity, live Gemini execution, and dedicated MongoDB replica-set concurrency verification remain external release requirements.
