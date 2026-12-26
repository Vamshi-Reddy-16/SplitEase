# SplitEase 2.0 implementation status

Updated: 2026-12-26

## Operating boundary

Phase 0 and Phase 1 remain verified in Git history. Atlas DNS previously failed with `ENOTFOUND`; all current verification uses isolated repositories and synthetic data. No live database, payment, public deployment, or external AI credential is used.

## Phase matrix

| Phase                                | Status                             | Evidence / limitation                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------ | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2 — Identity and authorization       | IMPLEMENTED BUT PARTIALLY VERIFIED | Authenticated ownership, stable group IDs, membership records, owner/administrator/member roles, hashed expiring invitations with revocation, opaque hashed sessions, safe auth DTOs, profile/password/session management, and cross-user tests are implemented. Mongo-backed auth remains isolated-test/CI verified rather than live Atlas verified.                                                                                                                            |
| 3 — Deterministic financial engine   | IMPLEMENTED BUT PARTIALLY VERIFIED | Minor-unit primitives are integrated through `/api/v1/precise-expenses` and the React expense form for equal/exact/percentage/weighted splits, exact conservation, Mongo-compatible string storage, and idempotency. Audited reversals, concurrency controls, settlement ledger records, and legacy migration execution remain.                                                                                                                                                  |
| 4 — Expense and settlement workflows | IMPLEMENTED BUT PARTIALLY VERIFIED | Precise expense details, backend-derived summaries, greedy settlement suggestions, explicit reversal semantics, scoped bookkeeping settlements with confirmation/reversal, over-settlement rejection, recurring occurrence materialization, append-only activity events, notification read state, role-management safeguards, search/filter/pagination, CSV export, and frontend member controls are implemented. Mongo transaction-level concurrency and richer reports remain. |
| 5 — AI receipts                      | IMPLEMENTED BUT PARTIALLY VERIFIED | Node now persists extraction/provenance, performs exact paise reconciliation, supports editable React review, participant assignment, explicit receipt-to-expense confirmation, approval history, and idempotent replay. FastAPI fixture contracts pass; live Gemini execution remains unverified.                                                                                                                                                                               |
| 6 — Assistant                        | IMPLEMENTED BUT PARTIALLY VERIFIED | Bounded fixture assistant supports expense-draft parsing, clarification, read-only authorized answers, source references, 50 deterministic safety scenarios, explicit human-confirmation, and persistent owner-scoped conversation history/retrieval/deletion. Live Gemini remains unverified.                                                                                                                                                                                   |
| 7 — ML                               | IMPLEMENTED BUT PARTIALLY VERIFIED | Synthetic v2 pipeline generates 320 records with held-out template families, trains TF-IDF Logistic Regression and Linear SVM, compares DummyClassifier/keyword baselines, evaluates Isolation Forest on labeled outliers, and reports rolling-origin weekly forecasts. Versioned checksummed artifacts and a read-only inference service are implemented; all metrics remain synthetic-only.                                                                                    |
| 8 — Premium UX                       | IMPLEMENTED BUT PARTIALLY VERIFIED | Responsive light/dark shell includes functional receipt review, recurring, activity, notifications, date-filtered reports, assistant history, account settings, and authenticated browser workflows at desktop/tablet/mobile.                                                                                                                                                                                                                                                    |
| 9 — Security/reliability             | IMPLEMENTED BUT PARTIALLY VERIFIED | Phase 1 headers, validation, audit, and isolated tests exist; auth/ledger/file-upload threat surface remains.                                                                                                                                                                                                                                                                                                                                                                    |
| 10 — Deployment/release candidate    | IMPLEMENTED BUT PARTIALLY VERIFIED | Non-root API/web/AI Dockerfiles, isolated Compose Mongo replica-set topology, Nginx same-origin proxy, deployment documentation, and CI container-build checks are implemented. Docker is unavailable locally, so image execution remains CI-only; no public deployment or stable release tag.                                                                                                                                                                                   |

## Current implementation plan

1. Integrate minor-unit domain primitives into versioned financial API workflows without changing existing MongoDB documents.
2. Add audited ledger mutations, idempotency, and migration dry-run tooling without touching Atlas.
3. Complete group membership, invitation, and browser-auth flows.
4. Add isolated receipt, assistant, ML, and deployment capabilities only where locally verifiable.

## Latest verification

- Domain typecheck: passed.
- Domain tests: 4 passed, including 1,000 seeded allocation scenarios.
- API typecheck: passed.
- API tests: 4 passed, including registration/session/CSRF/logout security coverage plus paise API integration for all four strategies and idempotent replay.
- Web typecheck and lint: passed after adding precise split controls.
- API regression tests also cover precise summaries, reversal, pagination, and CSV export.
- Playwright demo smoke: 3 passed at desktop, tablet, and mobile viewports after auth-gate integration.
- Security regression suite: 5 API tests passed, including session expiry, password-hash exclusion, cross-user isolation, invitation acceptance, and idempotency conflict/replay.
- API suite: 6 passed, adding pending → confirmed → reversed settlement lifecycle coverage.
- API suite: 10 passed, adding recurring state, activity persistence, role/invitation regression coverage, and settlement overage rejection.
- Receipt boundary: TypeScript contracts/repositories, internal service token, ownership-scoped SHA-256 deduplication, private content proxy, and Receipt Studio upload/review route implemented; isolated FastAPI runtime and browser upload workflow remain to be added.
- Receipt closure: persisted extraction and approval history, editable merchant/date/currency/totals/line items, exact Node-side reconciliation, participant assignment, and idempotent confirmation are implemented. API receipt review regression: 1 passed.
- Assistant confirmation: fixture drafts now require an explicit `/api/v1/assistant/confirm` call before a precise expense is persisted; typecheck and lint passed.
- ML v2 training: 320 records, 192 train / 128 held-out classification rows, Logistic Regression accuracy 0.328 / macro-F1 0.330, Linear SVM accuracy 0.352 / macro-F1 0.337, keyword baseline accuracy 0.953 / macro-F1 0.954, and Isolation Forest labeled-outlier metrics recorded in `services/ml/artifacts/evaluation.json`; model artifact integrity checksums and inference service added.
- CI runtime: Compose runtime job added for Mongo readiness, Nginx same-origin registration/group persistence, ML evaluation routing, and API restart recovery; not yet executed for the current commit.
- Assistant suite: 3 tests passed, including 50 deterministic safety scenarios.
- Synthetic ML evaluation: 240 records; 60 holdout classification cases; majority accuracy 0.25 / macro-F1 0.10; keyword baseline accuracy 1.00 / macro-F1 1.00; naive forecast MAE 826.45 paise / RMSE 1246.68 paise; no statistical anomaly flags in this generated run.
- Python service syntax: passed with local `py_compile`; FastAPI/Pydantic runtime verification is delegated to the new CI `ai-ml` job because those packages are not installed in the local environment.
- Auth implementation: local memory store verified; MongoDB adapter implemented but not live-verified.
- Release-closure additions: 12 API tests pass (including owner-scoped conversations, profile/password/session controls, and date-filtered reports); 12 authenticated browser tests pass across desktop, tablet, and mobile.
- Report API: `GET /api/v1/groups/:name/reports?from=YYYY-MM-DD&to=YYYY-MM-DD`; CSV export accepts the same filters. Reports expose persisted expense rows, settlements, and per-member paid/allocated/net minor-unit totals.
- Account API: `PATCH /api/v1/auth/me/profile`, `POST /api/v1/auth/me/password`, `GET /api/v1/auth/me/sessions`, `DELETE /api/v1/auth/me/sessions/:id`, and `POST /api/v1/auth/me/sessions/revoke-others`.
- Assistant API: `GET/POST /api/v1/assistant/conversations`, `GET/DELETE /api/v1/assistant/conversations/:id`; query responses persist user and assistant messages under the authenticated owner.
- Live Atlas: not accessed; previous DNS failure remains unresolved.
- Release closure run: Node 11 API tests, 11 root/domain tests, Python receipt 2 tests, Python ML 1 regression test, lint, formatting, typecheck, production build, and high-severity npm audit passed locally. GitHub Actions run 51905406297 passed for commit `4a6eabc75bc54d3fa67b07c9467acb7bdaf909a6`, including the 9-test browser matrix and Compose runtime.

## Security considerations

- No credentials are printed or committed.
- No live Atlas data is read or migrated.
- Existing floating-point records are not silently rewritten.
- New auth storage is isolated from legacy financial records; legacy routes still require a dedicated authorization migration before being exposed as authenticated resources.
- Mongo session bearer values are random opaque tokens; only SHA-256 token hashes are persisted. Legacy Mongo session documents without token hashes are not accepted.
- Group resources require authenticated membership when auth is enabled; unowned legacy group documents are excluded.
- Receipt fixture mode is explicitly deterministic; Gemini is only used when an authorized key is configured.

## External blockers

- Atlas DNS/connectivity remains unverified.
- No authorized Gemini provider configuration is present.
- Public hosting, HTTPS, production secrets, and migration approval are unavailable and intentionally not fabricated.
