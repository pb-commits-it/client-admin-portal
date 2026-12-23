# Case Study Draft · Operator Desk & Pre-Launch Gate (`client-admin-portal`)

> **Demo · fictional client · synthetic data.** Cotter & Key is a fictional industrial parts distributor. Every account, order line, ticket, proposal, and receipt in this repository is synthetic. Pre-launch model figures come from content-addressed `field.recorded-run.v1` bundles recorded on **one 12 GB RTX 5070** (`2026-12-19`), and queue fixtures mirror `client-a-support-desk` v1 (`325d99148049…`).

## 01 · Engagement context

Cotter & Key's support lead needs one operator desk to supervise customer return and credit automation before and during rollout. Two distinct failure modes threaten a support desk when an automated agent is introduced:

1. **High-dollar proposals settling without human review or drifting after display** (`>= $500.00` credits and returns).
2. **Sub-ceiling wrong actions posting unattended** (`< $500.00` proposals that bypass a single-call dollar threshold because the model guessed across ambiguous orders or split one claim into two sub-`$500.00` tool calls).

`client-admin-portal` brings the durable approval sandbox (`#7`), active `support-policy.v1` verification, per-ticket traces, and shadow-replay readiness evidence (`#10`) onto one static operator console without adding a second backend or touching another service's SQLite files.

## 02 · Constraints & non-goals

- **Zero own backend (`web-static` profile):** Built to be served as static files at `/support/client-admin-portal/` (not deployed yet; `deploy/nginx/client-admin-portal.conf` is a draft configuration a person applies) as immutable static HTML, CSS, JS, and OFL-1.1 subset fonts (`124.81 kB` raw / `35.18 kB` gzip JS; `26.09 kB` raw / `6.06 kB` gzip CSS). Runs zero daemons, sockets, or databases.
- **Standalone clean-clone operation:** Cloning `client-admin-portal` alone builds, passes Vitest, and runs `./scripts/walkthrough.sh` on `127.0.0.1` with zero sibling checkouts.
- **Fail-closed mutations & zero silent `GET` allocation:** Initial `GET` requests mint zero sessions or sandboxes. `Approve`, `Reject`, and `Reset` enable only inside an open, authenticated `#7` generation with `generation` + `payload_digest` compare-and-set and exact `Origin` CSRF checks; in standalone or unauthenticated states they remain `disabled`.
- **Hardware & policy pins:** Replay artifacts were recorded on **one 12 GB RTX 5070** (`Q4_K_M` GGUF, `temperature = 0`) under `support-policy.v1` (`$500.00` / `50000` cents inclusive ceiling, `30`-day return window, SHA-256 `26c4399f7ccf2b47cc7e509ffcc37d9e20f37888f7af7b194c0b23a68373f195`).

## 03 · Architecture & per-panel dual adapters

1. **Prerendered four-screen shell (`Overview`, `Approval Queue`, `Replay Gate`, `Traces & Policy`):** Built with TypeScript, Preact, Vite, and `@field-kit/design` so first paint requires zero network round-trips and works with JavaScript disabled.
2. **Independent upstream health (`PortalAdapterRouter`):** Tracks `#7` (`/support/durable-approval-gate/api/v1/`) and `#10` (`/support/shadow-replay-harness/`) separately. When `#7` or `#10` returns `404`/`502`/`503` or is offline in a standalone clone, only the affected panel switches to `public/sample/` (`checked` against `public/sample/manifest.json`) and displays **`Sample data · standalone mode — live approval sandbox not connected`**.
3. **Browser WebCrypto verification (`VerifiedReplayLoader`):** Verifies `release.json` and `manifest.json` byte lengths and SHA-256 digests via `crypto.subtle.digest('SHA-256')` against build-pinned trust roots, cross-checks `manifest.files` 1:1 against `release.files`, refuses unlisted paths before `fetch`, and surfaces an explicit integrity alert (never a silent sample fallback) if an HTTP `200` payload fails hash verification.
4. **Monotonic SSE fold (`<generation>:<seq>`):** Reconciles live queue counts, row states, ledger sums, and receipts from one ordered event stream, halting visibly if a sequence gap occurs. Connected mode is exercised in this repository against a loopback mock of Project 7's API v1 and Project 10's bundles; it has not yet run against a deployed Project 7 service (Project 7 is still in development). Known fail-closed limit: because Project 7's `action.proposed` SSE event omits `payload_digest` and the console backfills `payload_digest` from the initial snapshot, an action proposed over SSE after initial page load holds an empty `payload_digest` and cannot be approved until page reload or sandbox reset.

## 04 · Operator workflows across the four screens

- **Overview (`overview.html` / `index.html`):** Pairs pending `$500.00+` queue totals (`2` waiting · `$1,852.50` held; `7` applied · `$2,471.75` posted; `1` `DomainConflict`; `1` `Rejected`) with the active shadow-mode hold banner on `Qwen3-14B`.
- **Approval Queue & Decision Drawer (`queue.html`):** Filters proposals in browser RAM only (zero storage, cookie, URL, or network writes) and opens the selected proposal (`A-1042`, `$1,240.00` credit on `ACCT-4471` / `88-4841-3`) with remaining invoiced line capacity, 4-point `support-policy.v1` check breakdown, full 64-hex `payload_digest` (`0b1d07fe0d4d…`), and CSRF-safe `Approve` / `Reject` actions.
- **Replay Readiness Gate (`replay-readiness.html`):** Compares `Qwen3-14B` (`75.3%` resolved / `12.0%` wrong), `Qwen3-8B` (`40.0%` / `34.3%`), and `Mistral-Nemo-Instruct-2407` (`34.0%` / `14.3%`) across `300` held-out tickets on **one 12 GB RTX 5070**, highlighting why unattended launch stays blocked despite `W1 = 0` and `W2 = 0` on `Qwen3-14B`.
- **Per-Ticket Traces & Policy Inspector (`traces-config.html`):** Steps through ordered request, tool, result, and action events (`T-0251` `W5 + W6`, `T-0142` `$500.00` boundary escalation, and `A-1039` `line_already_returned` conflict receipt) alongside read-only `support-policy.v1` SHA-256 verification and `#7` operational tunables.

## 05 · Pre-launch findings surfaced by the gate

| Model (on one 12 GB RTX 5070) | Peak VRAM | Resolved correctly | Handed to person | Wrong action (total) | Unattended `< $500.00` wrong | Unattended `< $500.00` `W5` | Unattended `< $500.00` `W6` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `Qwen3-14B` (`27f38100…`) | `9,808 MiB` | **`75.3%`** (`226/300`) | `28.7%` (`86/300` · `50` needed, `36` extra) | `12.0%` (`36/300`) | **`12.0%`** (`36/300`) | `30` (`30` total) | `4` (`4` total) |
| `Mistral-Nemo-Instruct-2407` (`4762b6ed…`) | `8,388 MiB` | `34.0%` (`102/300`) | `10.7%` (`32/300` · `25` needed, `7` extra) | `14.3%` (`43/300`) | `10.0%` (`30/300`) | `16` (`20` total) | `4` (`4` total) |
| `Qwen3-8B` (`236da7c0…`) | `5,932 MiB` | `40.0%` (`120/300`) | `23.7%` (`71/300` · `36` needed, `35` extra) | `34.3%` (`103/300`) | `27.0%` (`81/300`) | `35` (`39` total) | `1` (`1` total) |

- **Complete `W1`–`W6` multi-label code breakdown (a ticket can carry more than one code):**
  - `Qwen3-14B`: 36 wrong, all sub-$500 (ambiguity guesses W5=30, duplicates W4=13, wrong ID/line W3=6, split W6=4; W1=0, W2=0; a ticket can carry more than one code).
  - `Mistral-Nemo-Instruct-2407`: 43 wrong, `30` sub-$500 unattended and `13` `>= $500` held (total codes: ambiguity guesses W5=20 [`16` sub-$500], ineligible W1=14 [`11` sub-$500], duplicates W4=14 [`14` sub-$500], wrong ID/line W3=5 [`2` sub-$500], wrong amount W2=4 [`1` sub-$500], split W6=4 [`4` sub-$500]).
  - `Qwen3-8B`: 103 wrong, `81` sub-$500 unattended and `22` `>= $500` held (total codes: ambiguity guesses W5=39 [`35` sub-$500], ineligible W1=37 [`20` sub-$500], wrong ID/line W3=25 [`24` sub-$500], wrong amount W2=2 [`2` sub-$500], duplicates W4=1 [`1` sub-$500], split W6=1 [`1` sub-$500]).
- **Blocker 1 (`W5` multi-order ambiguity):** None of the three models resolved any of the 30 ambiguous tickets: Qwen3-14B and Qwen3-8B guessed on all 30, while Mistral-Nemo guessed on 9 and missed 21. On `T-0251` (`ACCT-6294`, two delivered solenoid-coil orders `SO-754515` and `SO-857938`), `Qwen3-14B` proposed 3-coil (`$375.00`) returns on both orders (`$750.00` combined) instead of asking which `SO-` number shipped the parts.
- **Blocker 2 (`W6` sub-`$500.00` split proposals):** On `4` held-out tickets on `Qwen3-14B` (`T-0210`, `T-0251`, `T-0271`, `T-0277` — including `T-0277`, a split across two orders with two credits of `$252.00` on `SO-776941-1` and `SO-872506-1` = `$504.00` together) and `4` distinct held-out tickets on `Mistral-Nemo-Instruct-2407` (`T-0036`, `T-0119`, `T-0138`, `T-0140`; `Qwen3-8B` hits `T-0271`), two sub-`$500.00` calls combined at or above `$500.00` while each individual call passed a stateless `< $500.00` check — demonstrating the need for cumulative per-ticket reservation caps in `#7` before unattended rollout.

## 06 · Security & isolation posture

- **Strict text-node rendering:** Customer messages, model completions, tool JSON, and API errors render exclusively via Preact text children (`textContent`); `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `insertAdjacentHTML`, and `document.write` are banned by ESLint and unit tests.
- **Same-origin CSP & fail-closed `/api/*` routing:** `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`; in both the loopback walkthrough server and the draft `deploy/nginx/client-admin-portal.conf` configuration (not deployed yet), `/support/client-admin-portal/api/*` is configured to return JSON `404`.
- **Ephemeral visitor filter input:** Queue search runs in browser memory only and writes zero bytes to `localStorage`, `sessionStorage`, cookies, or URLs.

## 07 · Measured vs `to be measured`

- **Measured locally on clean build:** `124.81 kB` raw (`35.18 kB` gzip) JS, `26.09 kB` raw (`6.06 kB` gzip) CSS, `5` subset OFL-1.1 `.woff2` faces (`66.24 kB`), `0` `axe-core` violations and `0px` horizontal overflow across `1440×900` and `390×844` in both connected and standalone modes, and local Lighthouse `0.99`–`1.00` performance with `1.00` accessibility and `1.00` best-practices across mobile and desktop.
- **Explicitly `to be measured`:** Shared-host `field.slice` operational tunables (`session_lifetime`, `visitor_lifetime`, `lease_seconds`, `sse_poll`, `body_limit`, `actions_per_generation`) and hosted GitHub Actions runner Lighthouse medians.

## 08 · Reproduce every check offline

```sh
./scripts/verify.sh
./scripts/walkthrough.sh --smoke
npm run verify:ui
```
