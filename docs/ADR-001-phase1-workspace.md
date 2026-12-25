# ADR-001: Phase 1 workspace and authoritative summaries

## Status

Accepted for Phase 1.

## Context

The verified prototype provided working equal-split behavior but combined HTTP transport, persistence, and browser calculations. The application needs a typed boundary without changing existing financial semantics or requiring Atlas in CI.

## Decision

Use npm workspaces for a React/Vite web app, Express TypeScript API, shared Zod contracts, and a pure domain package. Inject repositories into the API app. Keep summary calculations in the domain package behind the API service boundary. Use explicit memory repositories for tests and demo mode.

## Consequences

The frontend has a maintainable contract and cache strategy, while the existing data model remains compatible. A future stable-ID and integer-paise migration can be introduced behind repository/domain boundaries. Current floating-point limitations remain documented instead of being silently changed.
