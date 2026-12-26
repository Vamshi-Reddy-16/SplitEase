# AI receipt and assistant architecture

`services/ai` is an independent FastAPI service. It validates receipt input, stores private content under randomized identifiers derived from SHA-256 duplicate detection, and returns a typed extraction draft. `FixtureReceiptProvider` is deterministic and intended for synthetic contract tests. `GeminiReceiptProvider` is configurable through `SPLITEASE_GEMINI_API_KEY` and `SPLITEASE_GEMINI_MODEL`; no live provider result is claimed without those credentials.

The Node API remains authoritative for identity, authorization, financial validation, and database writes. The fixture assistant in `apps/api/src/assistant.ts` is bounded to read-only group data and structured expense drafts. A future mutation flow must validate the draft again and require explicit user confirmation.
