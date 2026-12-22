# ADR 0004 — Single ordered SSE fold (`<generation>:<seq>`)

- **Status:** Accepted
- **Decision ID:** D4

## Context

Polling separate endpoints independently for badge counts, table rows, and ledger totals risks transient cross-widget inconsistency during approvals, settlements, or resets.

## Decision

Derive live sandbox state from a single monotonic fold over `GET /support/durable-approval-gate/api/v1/events` (`<generation>:<seq>`), reconciled with paginated `actions`, `ledger`, and `receipts` snapshots. If an event arrives out of sequence (`seq !== lastSeq + 1`) or for an unexpected generation, the fold records the problem and halts optimistic progression until reconciled.

## Consequences

- Queue counts, row chips, ledger sums, and receipt traces advance in lockstep.
- Sequence gaps surface explicitly rather than being silently ignored.
