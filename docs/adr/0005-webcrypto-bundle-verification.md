# ADR 0005 — Build-pinned SHA-256 trust roots and WebCrypto bundle verification

- **Status:** Accepted
- **Decision ID:** D5

## Context

Project 10 publishes immutable `field.recorded-run.v1` and `replay.comparison.v1` static files. Rendering remote JSON or SSE bodies without cryptographic verification would trust unauthenticated bytes if a static file were truncated or altered.

## Decision

Pin SHA-256 digests for `comparisons/latest.json` (`326098f2…`), `commitments/pre-replay.json` (`7681f855…`), and all recorded manifests (`27f38100…`, `4762b6ed…`, `236da7c0…`, `abdbb142…`) in `src/pins/replay-pins.json`. Verify `release.json` and `manifest.json` byte lengths and `crypto.subtle.digest('SHA-256')` digests before building the allowlist map, reject unlisted paths before `fetch`, and treat HTTP `200` hash mismatches as hard integrity errors rather than falling back to sample data.

## Consequences

- Corrupted or tampered HTTP `200` bundle files fail closed with an explicit integrity diagnostic.
- Only `404`/`502`/`503`/network unavailability triggers standalone sample degradation.
