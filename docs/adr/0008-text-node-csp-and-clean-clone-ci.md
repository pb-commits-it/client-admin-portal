# ADR 0008 — Strict text-node rendering, `connect-src 'self'` CSP, and dual-mode clean-clone CI

- **Status:** Accepted
- **Decision ID:** D8

## Context

The operator console renders synthetic customer messages, model completions, tool JSON, and API error strings. Rendering any untrusted string as HTML or persisting visitor filter text would create XSS or privacy surface.

## Decision

Render all dynamic strings exclusively via Preact text children (`textContent`), banning `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `insertAdjacentHTML`, and `document.write` via ESLint and unit tests. Enforce `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`, keep client filter inputs in RAM only, and gate CI on both clean-clone standalone verification and dual-mode headless UI checks.

## Consequences

- Adversarial HTML/script payloads in tickets or tool outputs render inertly as literal text.
- Clean single-repo checkouts pass build, unit, contract, and UI checks with zero sibling repositories.
