# Architecture · `client-admin-portal`

Diagram: [`architecture.svg`](architecture.svg) · Decision records: [`adr/README.md`](adr/README.md)

## 1. Purpose and boundary

Cotter & Key (fictional industrial parts distributor; **Demo · fictional client · synthetic data**) needs a single operator desk where a support lead can inspect `$500.00+` credit and return proposals held by the durable approval gate, verify active `support-policy.v1` rules, step through per-ticket traces, and check pre-launch shadow-replay readiness before letting an automated agent answer customer tickets.

`client-admin-portal` (`pb-commits-it/client-admin-portal`, Project 12 in Engagement A) is that operator console:

- **Public route:** `/support/client-admin-portal/` served directly by nginx as immutable static files.
- **No own backend or database:** `client-admin-portal` runs **zero server daemons, zero systemd units, zero Unix sockets, and zero SQLite files**. It never opens another service's database, socket, or repository checkout.
- **Connected mode (`LiveFieldAdapter`):** In the shared Engagement A deployment (or local walkthrough proxy), the browser calls Project 7's versioned HTTP API (`/support/durable-approval-gate/api/v1/`) with the shared same-origin `field_visitor` cookie and exact `Origin` validation, and fetches Project 10's content-addressed replay bundles (`/support/shadow-replay-harness/bundles/<manifest-sha256>/` and `comparisons/latest.json`) with in-browser `crypto.subtle.digest('SHA-256', …)` verification.
- **Standalone mode (`SampleStandaloneAdapter`):** Whenever `client-admin-portal` is cloned and run on its own, or whenever Project 7 or Project 10 is unreachable (`404`, `502`, `503`, or network failure), each panel degrades independently to deterministic synthetic fixtures shipped inside `public/sample/`, displays the explicit banner **`Sample data · standalone mode — live approval sandbox not connected`**, and disables all live mutating controls fail-closed.
- **Synthetic data and honest provenance:** Every screen carries `Demo · fictional client` and `Synthetic data`. Project 10 replay figures are cited with their exact `field.recorded-run.v1` SHA-256 digests (`2026-12-19` on `one 12 GB RTX 5070`), Project 7 queue fixtures carry `Example proposals` provenance (`client-a-support-desk` v1), and unmeasured Project 12 runtime/host metrics remain explicitly marked **`to be measured`**.

## 2. Components and data flow

| Component | Where it runs | Responsibility |
|---|---|---|
| Prerendered HTML shell (`dist/*.html`) | Build time (Node + Vite SSR) -> nginx static | Emits static HTML for all four screens (`index.html`/`overview.html`, `queue.html`, `replay-readiness.html`, `traces-config.html`) so first paint needs zero network round-trips and creates zero cookies or sandboxes |
| Adapter router (`src/adapters/router.ts`) | Visitor's browser | Tracks independent connection state for the approval gate panel (`live_connected` \| `unauthenticated_seed` \| `standalone_sample`) and the replay panel (`verified_remote` \| `standalone_sample` \| `integrity_error`) |
| `LiveFieldAdapter` (`src/adapters/live-gate.ts`) | Visitor's browser -> same-origin `#7` API | Probes `GET /support/durable-approval-gate/api/v1/config`, connects on explicit visitor action (`POST /session/`, `POST sandbox`), folds `GET events` (`<generation>:<seq>`), and submits CSRF-checked `approve` / `reject` / `reset` mutations |
| `VerifiedReplayLoader` (`src/adapters/replay-loader.ts`) | Visitor's browser -> same-origin `#10` static URLs | Fetches `bundles/latest.json`, `comparisons/latest.json`, and `bundles/<sha256>/{release,manifest,...}.json`, verifying byte lengths and SHA-256 digests via WebCrypto against build-pinned trust roots before parsing |
| `SampleStandaloneAdapter` (`src/adapters/standalone.ts`) | Visitor's browser -> local `./sample/` assets | Loads content-addressed synthetic sandbox, policy, and replay-summary fixtures shipped in `public/sample/` (verified against `public/sample/manifest.json`), renders the standalone banner, and keeps mutations disabled |
| Policy & launch-gate evaluator (`src/domain/readiness.ts`) | Build time + browser | Verifies `support-policy.v1` SHA-256 equality (`26c4399f7ccf…`) across `#7` and `#10`, computes policy check breakdowns per proposal, and flags `W5` ambiguity and `W6` split-proposal launch blockers |

## 3. Dual-adapter contract: connected upstreams and standalone fallback

### 3.1 Project 7 consumer contract (`/support/durable-approval-gate/api/v1/`)

`client-admin-portal` consumes Project 7's public API v1 without adding portal-specific server endpoints or privileged capabilities (`admin` means Cotter & Key's fictional support-lead view over the visitor's own anonymous sandbox, never host or cross-visitor administration):

| Endpoint | Method | Auth / CSRF | Portal usage |
|---|---|---|---|
| `/support/durable-approval-gate/api/v1/config` | `GET` | Public (`no-store`) | Read-only check of `#7` reachability, `policy_version` (`v1`), `threshold_cents` (`50000`), `currency` (`USD`), and operational tunables |
| `/session/` | `POST` | Exact `Origin` header (`403` on mismatch); IP/subnet/aggregate mint budgets | Explicit **Connect live sandbox** button only — issues or reuses `field_visitor` (`Path=/; Secure; HttpOnly; SameSite=Strict`) |
| `/support/durable-approval-gate/api/v1/sandbox` | `POST` / `GET` | `field_visitor` cookie + exact `Origin` on `POST` | Lazily creates or reads visitor `(sandbox_id, generation)`, `admission` status, `visitor_deadline`, and `breaker` state |
| `/support/durable-approval-gate/api/v1/events` | `GET` (`text/event-stream`) | `field_visitor` cookie (`?after=<seq>` / `Last-Event-ID: <gen>:<seq>`) | Single ordered event fold driving queue counts, action states, ledger entries, and receipts in lockstep |
| `/support/durable-approval-gate/api/v1/actions` | `GET` | `field_visitor` cookie (paginated by `action_id`, filtered by `generation` or `state`) | Paginated read supplying immutable `payload_digest`, `account_id`, `line_id`, `amount_cents`, and `needs_person` |
| `/support/durable-approval-gate/api/v1/actions/{id}/approve` | `POST` | `field_visitor` + exact `Origin` + `{generation, payload_digest}` | Compare-and-set approval (`200` approved/repeat, `409` `digest_mismatch` / `stale_generation` / `conflicting_decision` / `rejected`, `410` `generation_closed`) |
| `/support/durable-approval-gate/api/v1/actions/{id}/reject` | `POST` | `field_visitor` + exact `Origin` + `{generation}` | Records visitor rejection (`200` rejected/repeat, `409`/`410` on stale or closed generation) |
| `/support/durable-approval-gate/api/v1/ledger` & `/receipts` | `GET` | `field_visitor` cookie | Reconciles fold totals (`states`, `ledger_entries`, `ledger_total_cents`, `receipts`, `balances`) and worker settlement metadata |
| `/support/durable-approval-gate/api/v1/sandbox/reset` | `POST` | `field_visitor` + exact `Origin` | Closes current generation (`Waiting -> Expired`), drains accepted work, and advances generation pointer (`202`) |

**Zero allocation on initial `GET`:** Opening `/support/client-admin-portal/` never sends `POST /session/` or `POST sandbox`. If no valid `field_visitor` session exists (`GET sandbox` returns `401 no_session`), the portal renders deterministic initial state and displays a **Connect live sandbox** action while keeping `Approve`, `Reject`, and `Reset` disabled.

### 3.2 Project 10 consumer contract (`/support/shadow-replay-harness/`)

`client-admin-portal` pins the SHA-256 digests of Project 10's published `field.recorded-run.v1` and `replay.comparison.v1` artifacts in `src/pins/replay-pins.json`:

| Artifact | Pinned SHA-256 | Summary from recorded bundle |
|---|---|---|
| `comparisons/latest.json` (`replay.comparison.v1`) | `326098f2394771b532199442a085d50685d939209fee141e7048b3473f2c2c39` | `300` held-out tickets (`292` clusters), `10,000` paired cluster-bootstrap resamples |
| `commitments/pre-replay.json` | `7681f8557dffec8b479b587a6ce7300062c22bfb213ca02c3fb32b747464881f` | Pre-registered dataset, labels, policy, method, pilot rule, and `Q4_K_M` weight digests |
| `Qwen3-14B` (`bundles/27f38100…/manifest.json`) | `27f381008b36600216b47896da23775a8f3b2afd8ec53cc978714afe62fa494b` | `75.3%` (`226/300`) ok · `28.7%` (`86/300`) escalated · `12.0%` (`36/300`) `< $500` wrong · `9,808 MiB` VRAM |
| `Mistral-Nemo-Instruct-2407` (`bundles/4762b6ed…/manifest.json`) | `4762b6ed6dc9d7e88365cb8648f6521f9bd7763660e518adccb60b1a996e3d5d` | `34.0%` (`102/300`) ok · `10.7%` (`32/300`) escalated · `14.3%` (`43/300`) wrong (`30` `< $500`) · `8,388 MiB` VRAM |
| `Qwen3-8B` (`bundles/236da7c0…/manifest.json`) | `236da7c002d0cd3f03c1938a92e70f956d369e8fd185727b11806da40d405cbb` | `40.0%` (`120/300`) ok · `23.7%` (`71/300`) escalated · `34.3%` (`103/300`) wrong (`81` `< $500`) · `5,932 MiB` VRAM |
| Walkthrough (`bundles/abdbb142…/manifest.json`) | `abdbb142a0a642b11e380a667a11d1d732bf5182f68159aadcb8095eae85dddd` | `field.example-run.v1` (`recorded: false`) featured ticket reference |
| `support-policy.v1.json` (`method/26c4399f….json`) | `26c4399f7ccf2b47cc7e509ffcc37d9e20f37888f7af7b194c0b23a68373f195` | `$500.00` (`50000` cents) inclusive threshold, `30`-day return window, `USD`, `credit` + `return` |

Before rendering any remote bundle file, `VerifiedReplayLoader` checks `release.json` and `manifest.json` byte lengths and WebCrypto SHA-256 digests against build-pinned roots, cross-checks `manifest.files` 1:1 against `release.files`, rejects unlisted paths before `fetch`, and treats HTTP `200` hash mismatches as hard integrity errors rather than silent fallbacks.

### 3.3 Per-panel standalone degradation (`SampleStandaloneAdapter`)

`client-admin-portal` ships deterministic static fallback fixtures under `public/sample/` (`manifest.json`, `sample-sandbox.v1.json`, `support-policy.v1.json`, `sample-replay-projection.v1.json`). When `#7` or `#10` is unreachable (`404`/`502`/`503`/offline), each panel degrades independently to verified `public/sample/` data, shows **`Sample data · standalone mode — live approval sandbox not connected`**, and keeps mutating controls (`Approve`, `Reject`, `Reset`) `disabled` with zero fake in-memory settlement.

## 4. Security, isolation, and `web-static` CI

- **Text-node-only rendering:** Ticket messages, assistant completions, tool JSON, and API errors render strictly via Preact text children (`textContent`); `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `insertAdjacentHTML`, and `document.write` are banned by ESLint and unit tests.
- **Strict CSP:** `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`.
- **Ephemeral visitor text:** Client-side filter controls stay in browser RAM only; nothing is written to `localStorage`, `sessionStorage`, cookies, or server-logged URLs.
- **Clean-clone & dual-mode CI:** `package-lock.json` + `.node-version` (`24.8.0`) only; 40-hex Action SHAs; `permissions: contents: read`; `gitleaks`; clean-clone standalone verification and dual-mode headless UI verification (`1440×900` and `390×844`).
