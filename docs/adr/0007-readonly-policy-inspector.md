# ADR 0007 — Read-only `support-policy.v1` inspector with cross-service digest check

- **Status:** Accepted
- **Decision ID:** D7

## Context

Allowing browser edits to policy thresholds mid-generation would let displayed rules drift from the `policy_version` (`v1`) committed inside each proposal's SHA-256 `payload_digest`.

## Decision

Keep `support-policy.v1` (`$500.00` / `50000` cents inclusive ceiling, `30`-day return window, `USD`, `credit` and `return`, SHA-256 `26c4399f7ccf2b47cc7e509ffcc37d9e20f37888f7af7b194c0b23a68373f195`) read-only in v1 and cross-check its parameters against Project 7's `GET /api/v1/config` and Project 10's recorded policy file.

## Consequences

- Policy parameters shown in the decision drawer and inspector always match the digest committed in `payload_digest`.
