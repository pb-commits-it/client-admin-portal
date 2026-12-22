# ADR 0003 — Zero silent `GET` allocation and fail-closed mutations

- **Status:** Accepted
- **Decision ID:** D3

## Context

Automatic session or sandbox creation on initial page load would spend per-address mint budgets and allocate SQLite files for passive readers, while client-side fake mutations in standalone mode would misrepresent Project 7's transactional guarantees.

## Decision

Initial page loads issue only read-only `GET` probes (`GET /api/v1/config`, `GET /api/v1/sandbox`) and never call `POST /session/` or `POST /api/v1/sandbox` without explicit visitor action (**Connect live sandbox**). Mutating buttons (`Approve`, `Reject`, `Reset`) enable only inside an open, authenticated `#7` sandbox generation using `generation` + `payload_digest` compare-and-set; in standalone, unauthenticated, or closing states they stay `disabled`.

## Consequences

- Zero cookies or sandboxes are created on initial `GET`.
- Offline and unauthenticated views never mutate a fake in-memory store.
