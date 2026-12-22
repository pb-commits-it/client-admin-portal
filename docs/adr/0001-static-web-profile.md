# ADR 0001 — Pure static multi-page Preact + Vite application (`web-static` profile)

- **Status:** Accepted
- **Decision ID:** D1

## Context

`client-admin-portal` provides Cotter & Key's operator console at `/support/client-admin-portal/`. Adding a dedicated backend process, Unix socket, or database would duplicate Project 7's durable approval authority and increase memory consumption on the shared host.

## Decision

Build `client-admin-portal` as a prerendered multi-page TypeScript + Preact + Vite static bundle (`index.html`/`overview.html`, `queue.html`, `replay-readiness.html`, `traces-config.html`) adopting `field-kit`'s `web-static` CI and release profile (`.node-version` `24.8.0` and `package-lock.json` only, with no Python `pyproject.toml` or `uv.lock`). Nginx serves `dist/` directly and returns JSON `404` for `/support/client-admin-portal/api/*`.

## Consequences

- Zero server daemons, systemd units, sockets, or SQLite files in this repository.
- First paint requires zero network round-trips and works with JavaScript disabled.
