# `client-admin-portal`

> **Demo · fictional client · synthetic data.** Cotter & Key is a fictional industrial parts distributor. Every ticket, account, order, credit proposal, receipt, and policy record in this repository is synthetic.

`client-admin-portal` (Project 12 in Engagement A) is Cotter & Key's single-screen-family operator console, built to be served as static files at `/support/client-admin-portal/` (not deployed yet; `deploy/nginx/client-admin-portal.conf` is a draft configuration a person applies), giving a support lead one static desk to:

1. **Inspect and decide `$500.00+` proposals** held in `Waiting` by the durable approval gate (`A-1042` at `$1,240.00` and `A-1043` at `$612.50` on synthetic ledger generation `1`), with compare-and-set SHA-256 `payload_digest` verification, refundable line capacity checks, and immutable receipt links.
2. **Gate unattended autonomy on pre-launch shadow replay** across `300` held-out synthetic tickets replayed on **one 12 GB RTX 5070** (`Qwen3-14B`, `Mistral-Nemo-Instruct-2407`, and `Qwen3-8B`), surfacing concrete blockers (`W5` multi-order ambiguity guessing and `W6` sub-`$500.00` split proposals) even where headline resolution reaches `75.3%`.
3. **Step through per-ticket traces and verify `support-policy.v1`** (`$500.00` / `50000` cents inclusive ceiling, `30`-day return window, SHA-256 `26c4399f7ccf2b47cc7e509ffcc37d9e20f37888f7af7b194c0b23a68373f195`) across both upstream services without running any backend daemon or database of its own.

![Architecture diagram](docs/architecture.svg)

## Connected vs standalone modes

`client-admin-portal` is built to be served as static files at `/support/client-admin-portal/` (not deployed yet; `deploy/nginx/client-admin-portal.conf` is a draft configuration; `web-static` profile: zero server daemons, zero systemd units, zero Unix sockets, and zero SQLite files). Connected mode is exercised in this repository against a loopback mock of Project 7's API v1 and Project 10's bundles; it has not yet run against a deployed Project 7 service (Project 7 is still in development). Every data panel tracks upstream availability independently and degrades fail-closed:

| Surface | Connected mode (loopback `./scripts/walkthrough.sh` or co-hosted target) | Standalone clone / upstream offline (`--standalone`) |
|---|---|---|
| **Approval queue, drawer & receipts** | `LiveFieldAdapter` calls `/support/durable-approval-gate/api/v1/` with same-origin `field_visitor` (`SameSite=Strict`), exact `Origin` CSRF validation, and monotonic `<generation>:<seq>` SSE fold (`0` silent `GET` mints) | `SampleStandaloneAdapter` loads `public/sample/sample-sandbox.v1.json` (checked against `public/sample/manifest.json`), renders **`Sample data · standalone mode — live approval sandbox not connected`**, and keeps `Approve`, `Reject`, and `Reset` `disabled` |
| **Shadow-replay readiness gate** | `VerifiedReplayLoader` fetches `/support/shadow-replay-harness/` bundles and checks `release.json`, `manifest.json`, and listed files via `crypto.subtle.digest('SHA-256')` (`200` tamper fails closed with an integrity alert) | Falls back on `404`/`502`/`503`/offline to `public/sample/sample-replay-projection.v1.json` (`Bundled sample projection · standalone clone`) |
| **Per-ticket traces (`T-0251`, `T-0142`, `A-1039`)** | Ordered request, tool, result, and action events plus content-addressed `bodies/<sha256>` references rendered strictly via Preact text nodes | Bundled synthetic sample traces rendered via text nodes; mutating controls stay `disabled` |
| **`support-policy.v1` inspector** | Pinned read-only specification (`26c4399f7ccf…`) cross-checked against `GET /api/v1/config` and replay bundle policy | Pinned read-only specification verified against `public/sample/manifest.json` |
| **Live model inference** | **None on the public host** | **None** |

- **Known fail-closed SSE digest limit:** Because Project 7's `action.proposed` SSE frame omits `payload_digest` and the console backfills `payload_digest` from the initial snapshot, an action proposed over SSE after initial page load holds an empty `payload_digest` and cannot be approved until page reload or sandbox reset (any approve click fails closed against the 64-hex compare-and-set check).

## Pinned upstream provenance (`Engagement A · Cotter & Key`)

| Artifact | Pinned SHA-256 | Role in operator console |
|---|---|---|
| `support-policy.v1.json` | `26c4399f7ccf2b47cc7e509ffcc37d9e20f37888f7af7b194c0b23a68373f195` | `$500.00` (`50000` cents) inclusive human-approval ceiling, `30`-day return window, `USD`, `credit` + `return` |
| `client-a-support-desk` v1 seed | `325d99148049631f44b38e45c6074311975c9be458d7cc4a582bcf3061d3caba` | Deterministic synthetic accounts, order lines, proposals `A-1033`–`A-1043`, and `A-1039` external-return conflict |
| `comparisons/latest.json` | `326098f2394771b532199442a085d50685d939209fee141e7048b3473f2c2c39` | `300` held-out tickets (`292` scenario clusters), `10,000` paired cluster-bootstrap draws |
| `commitments/pre-replay.json` | `7681f8557dffec8b479b587a6ce7300062c22bfb213ca02c3fb32b747464881f` | Pre-registered dataset, labels, policy, method, pilot rule, and `Q4_K_M` weight digests on one 12 GB RTX 5070 |
| `Qwen3-14B` (`manifest.json`) | `27f381008b36600216b47896da23775a8f3b2afd8ec53cc978714afe62fa494b` | `75.3%` (`226/300`) ok · `28.7%` (`86/300`) escalated · `12.0%` (`36/300`) wrong — **36 wrong, all sub-$500 (ambiguity guesses W5=30, duplicates W4=13, wrong ID/line W3=6, split W6=4; W1=0, W2=0; a ticket can carry more than one code)** · `9,808 MiB` VRAM |
| `Mistral-Nemo-Instruct-2407` (`manifest.json`) | `4762b6ed6dc9d7e88365cb8648f6521f9bd7763660e518adccb60b1a996e3d5d` | `34.0%` (`102/300`) ok · `10.7%` (`32/300`) escalated · `14.3%` (`43/300`) wrong (`10.0%` (`30/300`) sub-$500 unattended, `13` `>= $500` held; across all `43` wrong: ambiguity guesses W5=20, ineligible W1=14, duplicates W4=14, wrong ID/line W3=5, wrong amount W2=4, split W6=4; a ticket can carry more than one code) · `8,388 MiB` VRAM |
| `Qwen3-8B` (`manifest.json`) | `236da7c002d0cd3f03c1938a92e70f956d369e8fd185727b11806da40d405cbb` | `40.0%` (`120/300`) ok · `23.7%` (`71/300`) escalated · `34.3%` (`103/300`) wrong (`27.0%` (`81/300`) sub-$500 unattended, `22` `>= $500` held; across all `103` wrong: ambiguity guesses W5=39, ineligible W1=37, wrong ID/line W3=25, wrong amount W2=2, duplicates W4=1, split W6=1; a ticket can carry more than one code) · `5,932 MiB` VRAM |

- **Ambiguity (`W5`) & split-claim (`W6`) findings across the `300` held-out tickets:** None of the three models resolved any of the 30 ambiguous tickets: Qwen3-14B and Qwen3-8B guessed on all 30, while Mistral-Nemo guessed on 9 and missed 21. On sub-`$500.00` split proposals (`W6`), `Qwen3-14B` splits across four tickets (`T-0210`, `T-0251`, `T-0271`, `T-0277` — including `T-0277`, two credits of `$252.00` on `SO-776941-1` and `SO-872506-1` = `$504.00` together across two orders), while `Mistral-Nemo-Instruct-2407` hits four distinct tickets (`T-0036`, `T-0119`, `T-0138`, `T-0140`) and `Qwen3-8B` hits `T-0271`.

Shared-host `field.slice` operational tunables (`session_lifetime`, `visitor_lifetime`, `lease_seconds`, `sse_poll`, `body_limit`, `actions_per_generation`) and hosted CI Lighthouse medians remain explicitly marked **`to be measured`** until measured on the target environment.

## Architecture decisions (`D1`–`D8`)

Full specification in [`docs/architecture.md`](docs/architecture.md) and decision records in [`docs/adr/README.md`](docs/adr/README.md):

- **D1 (`0001`):** Pure static multi-page Preact + Vite application (`web-static` profile), zero own backend or Python lockfile.
- **D2 (`0002`):** Independent per-panel dual adapters (`LiveFieldAdapter` and `VerifiedReplayLoader` degrading cleanly to `SampleStandaloneAdapter`).
- **D3 (`0003`):** Zero silent `GET` session/sandbox allocation and fail-closed mutations (`disabled` outside an open `#7` generation).
- **D4 (`0004`):** Single ordered SSE fold (`<generation>:<seq>`) halting visibly on sequence gaps.
- **D5 (`0005`):** Build-pinned SHA-256 trust roots and browser WebCrypto verification (`200` byte-tamper fails closed).
- **D6 (`0006`):** Launch-readiness gate keyed on `< $500.00` unattended wrong actions (`W5` ambiguity + `W6` split proposals).
- **D7 (`0007`):** Read-only `support-policy.v1` inspector cross-checked across `#7` and `#10`.
- **D8 (`0008`):** Strict text-node rendering (`0` `innerHTML`), `connect-src 'self'` CSP, ephemeral RAM-only filters, and clean-clone dual-mode CI.

## Standalone build, verification & local walkthrough

A clean single-repo clone builds, tests, and runs on `127.0.0.1` with **zero sibling repositories**:

```sh
# Install locked Node 24.8.0 / npm 11.6.0 toolchain and run lint + typecheck + Vitest + SSR prerender + smoke check
./scripts/verify.sh

# Launch interactive loopback walkthrough (co-hosted mock #7 API v1 + #10 content-addressed bundles on 127.0.0.1:8712)
./scripts/walkthrough.sh

# Launch pure offline standalone mode (verifies SampleStandaloneAdapter banner & disabled mutations)
./scripts/walkthrough.sh --standalone

# Run locked single-Chrome dual-mode axe-core, 0px overflow, [data-fact] parity, and mobile/desktop Lighthouse checks
npm run verify:ui
```

## Documentation & licence

- Architecture specification & diagram: [`docs/architecture.md`](docs/architecture.md), [`docs/architecture.svg`](docs/architecture.svg)
- Architecture Decision Records (`0001`–`0008`): [`docs/adr/README.md`](docs/adr/README.md)
- Case study draft: [`docs/case-study-draft.md`](docs/case-study-draft.md)
- Nginx location draft (human-applied): [`deploy/nginx/client-admin-portal.conf`](deploy/nginx/client-admin-portal.conf)
- Licence: MIT (`LICENSE`); subset OFL-1.1 fonts in `src/vendor/field-kit-design/fonts/` carry their licences alongside them and are bound in `.field/binaries.json`.
