# Architecture Decision Records · `client-admin-portal`

| ADR | Decision | Summary |
|---|---|---|
| [`0001`](0001-static-web-profile.md) | D1 · Pure static multi-page Preact + Vite application (`web-static` profile) | Zero own daemon, socket, SQLite file, or Python lockfile; served directly by nginx at `/support/client-admin-portal/` |
| [`0002`](0002-per-panel-dual-adapters.md) | D2 · Independent per-panel dual adapters (`LiveFieldAdapter` -> `SampleStandaloneAdapter`) | Approval gate (`#7`) and replay (`#10`) health are tracked separately and degrade fail-closed to `public/sample/` |
| [`0003`](0003-zero-get-allocation-and-fail-closed-mutations.md) | D3 · Zero silent `GET` allocation and fail-closed mutations | Initial `GET` mints no session or sandbox; `Approve`, `Reject`, and `Reset` stay disabled outside an open `#7` generation |
| [`0004`](0004-monotonic-sse-fold.md) | D4 · Single ordered SSE fold (`<generation>:<seq>`) | Queue counts, action states, ledger totals, and receipts derive from one monotonic stream reconciled with snapshots |
| [`0005`](0005-webcrypto-bundle-verification.md) | D5 · Build-pinned SHA-256 trust roots and WebCrypto bundle verification | Every remote `#10` manifest and file is checked via `crypto.subtle.digest('SHA-256')`; HTTP `200` tamper fails closed |
| [`0006`](0006-unattended-wrong-action-launch-gate.md) | D6 · Launch-readiness gate keyed on `< $500.00` unattended wrong actions (`W5` and `W6`) | Gates autonomy on sub-`$500.00` wrong actions (`12.0%` / `36` tickets on `Qwen3-14B`), highlighting `W5` and `W6` blockers |
| [`0007`](0007-readonly-policy-inspector.md) | D7 · Read-only `support-policy.v1` inspector with cross-service digest check | Verifies `support-policy.v1` (`26c4399f7ccf…`, `$500.00` inclusive) across `#7` and `#10` without mid-generation policy mutation |
| [`0008`](0008-text-node-csp-and-clean-clone-ci.md) | D8 · Strict text-node rendering, `connect-src 'self'` CSP, and dual-mode clean-clone CI | Untrusted strings render only as text nodes under a strict CSP; CI verifies clean-clone standalone and mock-upstream modes |
