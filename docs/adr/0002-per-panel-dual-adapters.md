# ADR 0002 — Independent per-panel dual adapters (`LiveFieldAdapter` -> `SampleStandaloneAdapter`)

- **Status:** Accepted
- **Decision ID:** D2

## Context

In the co-hosted Engagement A deployment, Project 7 (`/support/durable-approval-gate/api/v1/`) and Project 10 (`/support/shadow-replay-harness/`) share the same origin. When a visitor clones `client-admin-portal` on its own or when one upstream is offline, the console must still render cleanly without sibling repositories or blank spinners.

## Decision

Track connectivity independently for the approval-gate panel (`live_connected` | `unauthenticated_seed` | `standalone_sample`) and the replay panel (`verified_remote` | `standalone_sample` | `integrity_error`). Missing upstreams (`404`, `502`, `503`, or network failure) degrade per-panel to deterministic fixtures in `public/sample/` verified against `public/sample/manifest.json`, displaying **`Sample data · standalone mode — live approval sandbox not connected`**.

## Consequences

- A standalone clone builds, tests, and runs `./scripts/walkthrough.sh` with zero sibling checkouts.
- Provenance strips update honestly whenever sample fallback data is active.
