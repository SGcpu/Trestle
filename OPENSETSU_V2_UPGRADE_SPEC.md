# OPENSETSU_V2_UPGRADE_SPEC.md — Developer Compatibility, Setu-Grade Mock Data & OpenBridge UI/UX Overhaul

> **DIRECTIVE TO AI CODING AGENT**
> OpenSetu's core v1 simulation engine (AA Consents/Sessions, ReBIT X25519+JWS, UPI QR/MockPay/AutoPay, PAN/Penny-Drop/GSTIN/IFSC/eSign, BBPS, Webhooks/Sink) is already built.
>
> Your mission is to upgrade OpenSetu into a **universal, plug-and-play developer FinTech sandbox** that ANY external developer app (PFM, Lending, MSME GST Cashflow, WealthTech, E-Commerce Checkout, Fraud Detection, KYC Onboarding) can connect to in under 60 seconds, backed by **genuine Setu/ReBIT-grade Indian mock data** and a **best-in-class dark-mode-first Developer Console (OpenBridge v2)** modeled on Stripe Workbench, Linear, and Supabase Studio.
>
> **EXECUTION RULES:**
> 1. **Inspect existing codebase first** (`apps/server`, `apps/web`, `packages/shared`) before editing. Preserve 100% backward compatibility with all existing `/api/v2/*` endpoints and passing test suites (`01`–`05`).
> 2. **Maintain all v1 Non-Negotiable Invariants:** Zero `node-gyp` native C++ addons, 100% offline runtime (zero external CDN/font/API calls), integer `BIGINT` paise accounting, raw body preservation for JWS/HMAC, and dual PGlite + PostgreSQL (`DATABASE_URL`) compatibility.
> 3. **Safe Sandbox Identifiers Only:** Never generate or embed real government personal ID digits. For Mock DigiLocker/OKYC/eSign flows, always use synthetic sandbox tokens (e.g., `SIM-VID-0001`, `DL-MH02-2020-0019283`, masked strings like `XXXX-XXXX-4821`).
> 4. **Follow Phases A–F strictly in order.** Run `npm run typecheck` and `npm test` after every phase.
> 5. **STOP at every `🛑 HUMAN CHECKPOINT`**, summarize changes, provide exact URLs and manual test steps, and wait for user sign-off.

---

## 1. Universal Developer Plug-and-Play Compatibility Layer

### 1.1 Permissive Local & LAN CORS + Preflight Support
- Add `@fastify/cors` configured via `CORS_ORIGINS` env var (default `"*"` in local sandbox mode, or comma-separated allowlist).
- Explicitly allow custom FinTech headers: `Content-Type`, `Authorization`, `x-client-id`, `x-client-secret`, `x-product-instance-id`, `Idempotency-Key`, `x-jws-signature`, `x-opensetu-crypto-mode`.
- Expose `x-opensetu-trace-id` and `x-idempotency-replayed` response headers to browser clients.

### 1.2 Live Incoming HTTP Request Logger & Real-Time SSE Stream
- Add a Fastify `onRequest` / `onResponse` hook that records every incoming API call (`/api/v2/*`, `/v1/*`, and Setu alias routes — excluding internal OpenBridge polling/SSE paths) into a DB table `api_request_logs` (capped/pruned to latest 1,000 rows per workspace):
  - Fields: `id`, `workspace_id`, `trace_id`, `method`, `path`, `query_json`, `status_code`, `latency_ms`, `request_headers_json` (redact `client_secret` preview), `request_body_text` (max 16KB), `response_body_text` (max 16KB), `resource_id` (auto-extracted `cns_*`, `ses_*`, `qr_*`, `pay_*`, `rpd_*`, `mnd_*`, `esg_*`), `source` (`EXTERNAL_APP | CONSOLE_UI`), `error_code`, `created_at`.
- Broadcast live events via an in-process `EventEmitter` over **Server-Sent Events (`GET /api/v2/stream/events`)**:
  - Event types streamed to OpenBridge: `api.request`, `webhook.delivery`, `webhook.sink`, `object.transition`, `topology.pulse`.
  - Enables the Mission Control live topology map and bottom Workbench drawer to update instantaneously with zero polling lag.

### 1.3 OpenAPI 3.1 Auto-Generation, Setu Compatibility Aliases & Copyable Starter SDKs
1. **OpenAPI 3.1 Spec (`GET /openapi.json`):** Generate a complete OpenAPI 3.1 JSON document covering every endpoint, header auth scheme, Zod request/response schema, and error envelope so developers can import it into Postman, Bruno, Insomnia, or OpenBridge's built-in API Explorer.
2. **Setu Route Compatibility Aliases:** Mount lightweight alias routes delegating to OpenSetu handlers so developers migrating to/from Setu only change `BASE_URL`:
   - `POST /consents` & `GET /consents/:id` → `/api/v2/consents`
   - `POST /sessions` & `GET /sessions/:id` → `/api/v2/sessions`
   - `POST /api/verify/pan` → `/api/v2/verify/pan`
   - `POST /api/verify/ban` → `/api/v2/verify/bank-account`
   - `POST /api/verify/ban/reverse` → `/api/v2/verify/reverse-penny-drop`
3. **Downloadable Single-File Starter SDKs:**
   - `GET /api/v2/sdk/typescript` → returns a clean, zero-dependency `opensetu-client.ts` pre-configured with active workspace URL & helper methods (`createConsent`, `createSession`, `decryptRebitFI`, `verifyWebhookSignature`, `createUpiQr`, `initiateReversePennyDrop`, `verifyPan`).
   - `GET /api/v2/sdk/python` → returns a clean `opensetu_client.py` (using `requests` + `hmac` + `cryptography` / `hashlib`) with identical helpers.
   - `GET /api/v2/sdk/env` → returns a copy-ready `.env.opensetu` block for external projects.

### 1.4 Unified Object Inspector API (`GET /api/v2/inspector/:resourceId`)
- Given ANY OpenSetu object ID (`cns_*`, `ses_*`, `qr_*`, `pay_*`, `rpd_*`, `mnd_*`, `esg_*`, `bill_*`), return a unified response for the Workbench Object Inspector:
  ```json
  {
    "resourceType": "CONSENT",
    "resourceId": "cns_...",
    "currentStatus": "ACTIVE",
    "lifecycleSteps": [
      { "state": "PENDING", "label": "Consent Created", "status": "completed", "timestamp": "..." },
      { "state": "ACTIVE", "label": "User Approved (OTP + JWS Signed)", "status": "current", "timestamp": "..." },
      { "state": "REVOKED", "label": "Revoked / Expired", "status": "upcoming", "timestamp": null }
    ],
    "object": { "...": "full JSON object" },
    "relatedRequests": [ "...matching api_request_logs" ],
    "relatedWebhooks": [ "...matching webhook_deliveries" ]
  }
  ```

---

## 2. Missing Real-World Indian FinTech Flows (Closing App Archetype Gaps)

### 2.1 Reverse Penny Drop (RPD) — Setu's Flagship Bank Ownership Verification
Essential for Lending disbursals, Broking apps, and Marketplaces:
- **DB Table `reverse_penny_drops`:** `id` (`rpd_*`), `workspace_id`, `status` (`CREATED | PAID | VERIFIED | REFUNDED | FAILED | EXPIRED`), `payee_vpa`, `amount_paise` (`100` = ₹1.00), `upi_uri`, `short_url` (`/sim/upi/rpd/:id`), `verified_account_number`, `verified_ifsc`, `verified_account_holder_name`, `verified_payer_vpa`, `name_match_score`, `payment_utr`, `refund_utr`, `expires_at`, `created_at`, `updated_at`.
- **Endpoints:**
  - `POST /api/v2/verify/reverse-penny-drop`: Accepts optional `expectedName`, `expiryMinutes` (default 10), `redirectUrl`. Generates ₹1.00 NPCI `upi://pay` intent URI + offline QR PNG/SVG + hosted checkout URL `/sim/upi/rpd/:id`.
  - `GET /api/v2/verify/reverse-penny-drop/:id`: Returns current verification status, extracted bank details, and refund status.
  - `POST /api/v2/sim/rpd/:id/complete`: Invoked by hosted MockPay RPD UI or automated tests. User selects a mock bank account (e.g. HDFC `XXXXXX4821` / `HDFC0000019`), pays ₹1.00 → immediately extracts verified account number, IFSC, holder name, computes Jaro-Winkler `nameMatchScore` against `expectedName`, emits `RPD_VERIFIED` webhook, and schedules an automatic ₹1.00 simulated refund (after 1.5s in worker) transitioning status to `REFUNDED` with `refund_utr` and firing `RPD_REFUNDED` webhook.

### 2.2 VPA-to-Bank Validation & Mock DigiLocker (OKYC)
1. **VPA Validation (`POST /api/v2/verify/vpa`):**
   - Validates VPA regex `^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$`.
   - Magic inputs: `invalid@*` or `*fail@*` → `status: "INVALID_VPA"`; `merchant@openupi` → `VALID` (`isMerchant: true`, `mcc: "5812"`); any seeded persona VPA or valid handle → `VALID` with deterministic `registeredName`, `bankName`, and `ifsc`.
2. **Mock DigiLocker Document Fetch (`POST /api/v2/digilocker/requests`, `GET /api/v2/digilocker/requests/:id`, `POST /api/v2/sim/digilocker/:id/decide`):**
   - Accepts `requestedDocs` (`["PAN", "DRIVING_LICENSE", "IDENTITY_CARD"]`) and `redirectUrl`. Returns hosted consent URL `/sim/digilocker/:id`.
   - Hosted UI lets developer click **"Approve with OTP 123456"** (using synthetic sandbox token `SIM-DL-USER-01`, never real government ID digits) → returns structured verified document JSONs + SHA-256 checksums and fires `DIGILOCKER_COMPLETED` webhook.

### 2.3 UPI Collect Requests, Full/Partial Refunds & Settlement Reports
1. **UPI Collect (`POST /api/v2/payments/collect`):** Initiates a collect request to a `payerVpa` with `amount`, `merchantRefId`, `note`, `expiryMinutes`. Appears inside MockPay Inbox (`/sim/upi/scanner` → "Pending Collect Requests" tab) where the developer can click **Approve** or **Decline (`U30`/`ZM`)**, firing `PAYMENT_SUCCESS` or `PAYMENT_FAILED`.
2. **Payment Refunds (`POST /api/v2/payments/:paymentId/refund`, `GET /api/v2/payments/:paymentId/refunds`):**
   - DB Table `upi_refunds` (`id` `ref_*`, `workspace_id`, `payment_id`, `amount_paise`, `reason`, `status`: `PROCESSED | FAILED`, `refund_utr`, `created_at`).
   - Enforces `sum(previousRefunds) + refundAmount <= payment.amount_paise` (using `BIGINT` paise; rejects overpayment with `422 REFUND_EXCEEDS_PAYMENT`). Supports multiple partial refunds and emits `REFUND_PROCESSED` webhook.
3. **Settlement Reconciliation Report (`GET /api/v2/settlements`):** Aggregates all `PAID` UPI payments minus `PROCESSED` refunds grouped by settlement date with gross volume, refund deductions, net settled amount (paise/INR), and generated bank settlement UTRs.

---

## 3. Genuine Setu-Grade Indian Mock Data & Expanded ReBIT FI Types

### 3.1 Add 5 New Canonical ReBIT v2.0 FI Types + 3 New Mock FIPs
Add FIPs: `CDSL-FIP` (Depository — Equities), `CAMS-NPS-FIP` (CRA — NPS), `GSTN-FIP` (Tax — GSTR-1 & GSTR-3B), `HDFC-LIFE-FIP` (Insurance).
Extend `mock_accounts.fi_type` check constraint and FI Session payload builders to support full ReBIT v2.0 JSON for:
1. **`EQUITIES` (`CDSL-FIP`):** Demat account (`DP ID + Client ID`), `Summary.Investment.Holdings.Holding[]` (real NSE/BSE stocks like `RELIANCE`, `TCS`, `HDFCBANK`, `INFY`, `ICICIBANK`, `ITC` with ISIN, units, avg buy price, LTP, current value) + `Transactions.Transaction[]` (BUY/SELL/DIVIDEND trades with order IDs, equity exchange, brokerage, STT — enabling Wealth & Capital Gains Tax apps).
2. **`GST` (`GSTN-FIP`):** `Profile` (GSTIN, legal name, trade name, state code, registration date, filing frequency `MONTHLY`), `Summary` (12-month aggregate taxable turnover, IGST/CGST/SGST paid, ITC claimed, on-time filing percentage), and `Transactions`:
   - `GSTR1[]`: Monthly outward supplies (B2B invoice list with buyer GSTINs, taxable values, tax breakup).
   - `GSTR3B[]`: Monthly self-declared tax returns, Input Tax Credit (ITC) availed, cash ledger tax paid, and exact filing dates (showing both disciplined on-time and occasional late filing patterns).
3. **`NPS` (`CAMS-NPS-FIP`):** `Profile` (PRAN ID, subscriber name, DOB, nominee), `Summary` (`currentValue`, `tier1Status`, `tier2Status`, `equityAssetValue`, `corporateDebtValue`, `govtSecuritiesValue`, `navDate`), and `Transactions[]` (monthly employer/employee Tier-I contributions).
4. **`RECURRING_DEPOSIT`:** Monthly recurring deposit installments, interest rate, maturity date, maturity value, missed installment count.
5. **`INSURANCE_POLICIES`:** Term Life & Health policies (policy number, insurer, sum assured, annual premium, renewal date, nominee, tax eligibility tag `80C` / `80D`).

### 3.2 Authentic Indian Bank Narration & Deterministic Seeder (`apps/server/src/db/mock-generator.ts`)
- Build a **deterministic seeded PRNG (`mulberry32`)** generator producing **12 months** of realistic Indian transactions (reproducible across every `POST /api/v2/sim/reset`).
- Enforce real Indian banking narration patterns:
  - `UPI/DR/<12-digit-UTR>/<MERCHANT>/<BANK>/<VPA>/<NOTE>`
  - `UPI/CR/<12-digit-UTR>/<SENDER>/<BANK>/<VPA>/<NOTE>`
  - `NEFT CR-<IFSC>-<EMPLOYER/CLIENT>-<DESC>-<REF>`
  - `IMPS/P2A/<12-digit-UTR>/<NAME>/<IFSC>/<NOTE>`
  - `ACH D-<LENDER/AMC>-<MANDATE_REF>`
  - `ACH RTN CHG-INSUFFICIENT FUNDS-<REF>`
  - `POS 4111XXXXXXXX4821 <MERCHANT> <CITY>`
  - `INT.PD:<QTR_START> TO <QTR_END>` (credited on exact quarter-ends)
- Enforce strict Indian calendar physics (salaries on 1st/last working day, rent 2nd–3rd, EMIs 5th, SIPs 10th, utility bills 18th, weekend Swiggy/Zomato/entertainment spikes) and **100% exact `BIGINT` paise balance continuity**.

### 3.3 Seed All 8 Rich Indian Personas + 1-Click Scenario Presets
Seed all 8 personas in `dev_sandbox_01`:
1. `9876543210@openaa` — **Aarav Deshmukh (Salaried Tech Professional):** `DEPOSIT` (HDFC + ICICI), `TERM_DEPOSIT`, `MUTUAL_FUNDS` (CAMS), `EQUITIES` (CDSL), `NPS` (CAMS-NPS).
2. `9876500001@openaa` — **Priya Nair (MSME / Freelance Studio):** `DEPOSIT` (Axis Current + SBI Savings), `GST` (`GSTN-FIP` 12 months GSTR-1 + GSTR-3B).
3. `9876500002@openaa` — **Rohan Kulkarni (High-Risk / Over-Leveraged):** `DEPOSIT` (Kotak + Yes Bank) with >62% FOIR/DTI, 3 bounced ACH EMI debits, late-night transfers.
4. `9876500003@openaa` — **Meera Joshi (New-to-Bank / Empty State):** `DEPOSIT` (SBI Savings, ₹500.00 balance, 0 txns).
5. `9876500004@openaa` — **Vikram Yadav (Gig Economy / Thin-File):** `DEPOSIT` (SBI Savings with daily Swiggy/Zomato/Uber payouts + micro UPI spends), `RECURRING_DEPOSIT` (₹2,000/month RD).
6. `9876500005@openaa` — **Ananya Singhania (HNI Multi-Asset Investor):** `DEPOSIT` (HDFC), `TERM_DEPOSIT`, `EQUITIES` (CDSL — 8 blue-chip stocks + buy/sell capital gains trades + dividends), `MUTUAL_FUNDS`, `NPS`, `INSURANCE_POLICIES` (Life + Health).
7. `9876500006@openaa` — **Karan Verma (Fraud / Mule Pattern Account):** `DEPOSIT` (Yes Bank) — 4 months dormancy followed by rapid pass-through credit-and-split-debit velocity bursts across 6 new VPAs.
8. `9876500007@openaa` — **Suresh Kulkarni (Retiree / Pensioner):** `DEPOSIT` (SBI Pension Savings), `TERM_DEPOSIT` (Senior Citizen FD), `INSURANCE_POLICIES` (Senior Health Policy).

**1-Click Scenario Presets (`POST /api/v2/sim/scenarios/:scenarioId/trigger`):**
- `fraud_mule_burst`: Injects 6 rapid pass-through UPI transactions into a chosen account within seconds to trigger fraud/anomaly engines.
- `bank_outage_partial`: Sets `HDFC-FIP` to `OFFLINE` and `SBI-FIP` to `DEGRADED (2500ms)` for resilience testing.
- `emi_bounce_event`: Injects an unpaid ACH EMI debit + `ACH RTN CHG-INSUFFICIENT FUNDS` penalty pair.
- `webhook_retry_storm`: Dispatches 3 concurrent events while simulating transient failures.
- `reset_all_healthy`: Restores all FIPs to `ONLINE`, latency `0ms`, chaos `0%`.

---

## 4. OpenBridge v2 UI/UX Architecture (Developer-First Design System)

Redesign `apps/web` into a calm, ultra-crisp, high-information-density developer workbench inspired by **Stripe Workbench**, **Linear**, and **Supabase Studio**.

### 4.1 Design Tokens & Visual Language (`apps/web/src/styles/tokens.css`)
- **Default Dark Mode + Light Mode Toggle** (persisted in `localStorage`, respects clean CSS variables):
  - Dark Canvas: `--bg-canvas: #09090B`, `--bg-surface: #111114`, `--bg-elevated: #18181B`, `--border-subtle: #27272A`, `--border-strong: #3F3F46`.
  - Dark Text: `--text-primary: #FAFAFA`, `--text-secondary: #A1A1AA`, `--text-muted: #71717A`.
  - Light Canvas: `--bg-canvas: #FAFAFA`, `--bg-surface: #FFFFFF`, `--bg-elevated: #F4F4F5`, `--border-subtle: #E4E4E7`.
  - Brand & Semantic Accents:
    - Primary Rail Accent: `--accent-primary: #10B981` (Emerald — hover `#059669`)
    - Secondary Technical Accent: `--accent-indigo: #6366F1`
    - Status Success (`2xx / ACTIVE / PAID`): `#22C55E`
    - Status Warning (`PENDING / PARTIAL / RETRY`): `#F59E0B`
    - Status Error (`4xx-5xx / FAILED / OFFLINE`): `#EF4444`
    - Crypto / Event Highlight: `#06B6D4`
- **Typography:** Bundle `@fontsource/inter` (400/500/600/700) and `@fontsource/jetbrains-mono` (400/500/600) locally. Apply `font-mono tabular-nums` to EVERY rupee figure (`₹1,45,000.00`), object ID, HTTP status code, latency badge, timestamp, UTR, and JSON view.
- **No Visual Clutter:** Zero cheesy gradients, zero oversized marketing hero banners, crisp 1px borders (`rounded-lg`), generous negative space, and keyboard-first shortcuts.

### 4.2 3-Zone Application Shell ("Single Pane of Glass")
1. **Top Status Bar (48px fixed):**
   - Left: OpenSetu logo mark + active workspace badge (`dev_sandbox_01`) + DB Engine pill (`PGlite` or `PostgreSQL`).
   - Center: **`Cmd+K` / `Ctrl+K` Global Command Palette** button (searches pages, personas/VUAs, live object IDs, and API endpoints; lets developers jump or trigger actions from the keyboard).
   - Right: Live Connection Pill (`localhost:4000` + copyable LAN IP for phone testing), **Active Chaos/Latency Warning Pill** (glows amber if `latencyMs > 0` or `chaosRate > 0`), Crypto Mode Pill (`PLAIN` / `STRICT_REBIT`), Theme Toggle (Dark/Light), and **Quick Reset** button.
2. **Collapsible Left Navigation Rail (224px):**
   - **START:**
     - `Mission Control` (`/`) — Live Topology Visualizer + 60s Quick Connect + Guided E2E Flows
     - `API Explorer` (`/api-explorer`) — Offline interactive OpenAPI 3.1 runner with live cURL / TS / Python / Go code generator
   - **FINTECH RAILS:**
     - `Account Aggregator` (`/aa`) — Consents, FI Sessions, FI Type explorer (`DEPOSIT`, `MUTUAL_FUNDS`, `EQUITIES`, `GST`, `NPS`, `INSURANCE`)
     - `UPI, QR & AutoPay` (`/upi`) — Dynamic/Static QR, Collect, Refunds, Settlements, AutoPay Mandates, direct link to MockPay Scanner
     - `KYC, RPD & eSign` (`/kyc`) — Reverse Penny Drop, PAN, Penny-Drop, VPA, GSTIN, IFSC, Mock DigiLocker, Mock eSign
     - `Bharat Connect (BBPS)` (`/bbps`) — Billers, Fetch & Pay playground
   - **DATA & RESILIENCE:**
     - `Personas & FIPs` (`/personas`) — All 8 Indian personas, multi-FI asset breakdown, FIP Online/Offline switches, Transaction Injector, Scenario Presets
     - `Chaos & Settings` (`/settings`) — API key rotation, CORS/Webhook config, Latency slider, Chaos rate, QR Scan mode, Crypto mode
   - **INSPECT:**
     - `Crypto Playground` (`/crypto`) — Interactive X25519 ECDH + HKDF + AES-GCM step-by-step decryptor & Detached JWS verifier
     - `Webhooks & Sink` (`/webhooks`) — Outbound deliveries, Retry inspector, Replay, Built-in Webhook Sink inbox
3. **Persistent Bottom "OpenSetu Workbench" Drawer (Stripe Workbench Pattern):**
   - Docked across EVERY OpenBridge route. Minimized height `36px` showing live badges (`API Logs`, `Object Inspector`, `Webhooks`, `Quick Shell`) + error counter. Toggle via click or `` Ctrl+` ``; resizable drag handle (`260px`–`65vh`).
   - **Tab 1 — Live API Traffic (SSE):** Real-time stream of incoming requests from external apps & UI, status filter (`All / 2xx / 4xx / 5xx`), clickable split view (Headers + formatted JSON Body + **Copy as cURL**).
   - **Tab 2 — Object Lifecycle Inspector:** Paste or click any object ID (`cns_*`, `ses_*`, `qr_*`, `pay_*`, `rpd_*`, `mnd_*`, `esg_*`) to render its **interactive horizontal state machine timeline** (`PENDING -> ACTIVE -> COMPLETED`), raw JSON, and linked requests/webhooks side-by-side.
   - **Tab 3 — Live Webhooks & Sink:** Real-time webhook stream with HMAC validity pill and 1-click Replay.
   - **Tab 4 — Quick Shell:** Instant authenticated `GET`/`POST` JSON tester without leaving the current page.

### 4.3 Mission Control Landing Page ("Visualize & Utilize in One Go")
1. **Live Interactive System Topology Canvas (SVG/React):**
   - Renders clean architectural nodes: `[Your App / Client]` → `[OpenSetu Gateway]` → `[AA Engine | UPI Engine | KYC & RPD | BBPS]` → `[Mock FIPs & Ledger]` → `[Signed Webhook Outbox]`.
   - Subscribes to `/api/v2/stream/events`: whenever a request hits any rail, the connecting edge animates briefly in Emerald (2xx) or Red (4xx/5xx) and displays the live endpoint + latency pill right on the diagram! Clicking any node navigates straight to that module.
2. **"Connect Your App in 60 Seconds" Card:**
   - Displays copyable Base URL, API headers, Webhook Secret, and instant tabbed code snippets (`cURL`, `TypeScript`, `Python`, `Go`, `.env`) + download buttons for `opensetu-client.ts`, `opensetu_client.py`, and `openapi.json`.
3. **4 Interactive End-to-End Flow Launchers (Guided Split-Screen Cards):**
   - *Flow 1: AA Consent → Strict ECDH Decrypt → Ledger Check*
   - *Flow 2: UPI Dynamic QR → Virtual Scanner / Phone Scan → Partial Refund*
   - *Flow 3: Reverse Penny Drop (₹1 UPI Verify + Auto Refund)*
   - *Flow 4: MSME Cashflow Lending (Current Account + GST GSTR-1/3B)*
   - Clicking any card executes/guides Step 1 → opens the hosted flow (in an inline modal or new tab) → highlights the resulting state transition and webhook automatically inside the bottom Workbench Drawer!

### 4.4 Hosted User Screens Polish (Consistent, Authentic Indian UX)
Polish `/consent/:id`, `/sim/upi/pay/:id`, `/sim/upi/rpd/:id`, `/sim/upi/scanner`, `/sim/upi/mandate/:id`, `/sim/esign/:id`, and `/sim/digilocker/:id`:
- Clean mobile-first frame (420px centered card with subtle "OpenSetu Simulator Sandbox" top ribbon so developers always know it's local, plus a **"Return to OpenBridge"** link and **"1-Click Dev Auto-Fill"** bar at the top for fast testing).

---

## 5. Phased Execution Plan (With Mandatory Human Checkpoints)

### Phase A — Developer Compatibility Layer (CORS, Request Logger, SSE Stream, OpenAPI, Setu Aliases, SDKs, Inspector API)
**Build:**
1. Add `@fastify/cors` with configurable `CORS_ORIGINS` + custom FinTech header allowlist.
2. Add `api_request_logs` table migration + Fastify request/response capture hook + `GET /api/v2/logs` + `GET /api/v2/stream/events` SSE hub (`apps/server/src/modules/observability/`).
3. Build OpenAPI 3.1 generator (`GET /openapi.json`), Setu compatibility alias routes, single-file SDK endpoints (`/api/v2/sdk/typescript`, `/api/v2/sdk/python`, `/api/v2/sdk/env`), and Unified Object Inspector (`GET /api/v2/inspector/:resourceId`).
4. Write & run `apps/server/tests/06-dx-compatibility-inspector.test.ts` testing CORS preflight, request logging, Setu alias parity, OpenAPI JSON validity, SDK downloads, and Inspector lifecycle responses.

**Agent Auto-Verify:** `npm run typecheck` and `npm test` pass 100% (suites `01`–`06`).

---

### Phase B — New Real-World FinTech Flows (Reverse Penny Drop, VPA, Mock DigiLocker, UPI Collect, Refunds & Settlements)
**Build:**
1. Add DB migrations for `reverse_penny_drops`, `digilocker_requests`, `upi_refunds`, and UPI collect support (`upi_payments` / `upi_qrs` updates).
2. Implement Reverse Penny Drop (`POST/GET /api/v2/verify/reverse-penny-drop`, `POST /api/v2/sim/rpd/:id/complete`, automatic worker ₹1 refund + `RPD_VERIFIED` & `RPD_REFUNDED` webhooks).
3. Implement VPA Validation (`POST /api/v2/verify/vpa`) and Mock DigiLocker (`POST/GET /api/v2/digilocker/requests`, `POST /api/v2/sim/digilocker/:id/decide`).
4. Implement UPI Collect (`POST /api/v2/payments/collect`), Payment Refunds (`POST/GET /api/v2/payments/:id/refund`), and Settlement Reports (`GET /api/v2/settlements`).
5. Write & run `apps/server/tests/07-rpd-digilocker-refunds.test.ts`.

**Agent Auto-Verify:** `npm run typecheck` and `npm test` pass 100% (suites `01`–`07`).

---

### Phase C — Genuine Setu-Grade Mock Data Engine, 5 New ReBIT FI Types & 8 Indian Personas
**Build:**
1. Add DB tables/columns for `EQUITIES` holdings/trades, `GST` (`GSTR-1`/`GSTR-3B` monthly returns), `NPS` accounts, `RECURRING_DEPOSIT`, and `INSURANCE_POLICIES`, plus FIPs `CDSL-FIP`, `CAMS-NPS-FIP`, `GSTN-FIP`, `HDFC-LIFE-FIP`.
2. Build deterministic seeded PRNG generator (`apps/server/src/db/mock-generator.ts`) with authentic Indian banking narration templates, 12-month calendar physics, and strict `BIGINT` paise balance invariants.
3. Seed all 8 Indian personas idempotently and update FI Session payload builders to emit canonical ReBIT v2.0 JSON for all 8 FI types (including `STRICT_REBIT` ECDH encryption support).
4. Implement 1-Click Scenario Presets (`POST /api/v2/sim/scenarios/:scenarioId/trigger`: `fraud_mule_burst`, `bank_outage_partial`, `emi_bounce_event`, `webhook_retry_storm`, `reset_all_healthy`).
5. Write & run `apps/server/tests/08-mock-data-fi-types-scenarios.test.ts` verifying all 8 personas, all 8 FI types, ledger paise balance invariants over 12 months, deterministic reproducibility after reset, and scenario preset triggers.

**Agent Auto-Verify:** Full backend suite `npm test` (suites `01`–`08`) passes 100%.

> **`🛑 HUMAN CHECKPOINT 1 — Backend Compatibility, New FinTech Rails & 8-Persona Data Audit`**
> STOP HERE. Report full `npm test` results (`01`–`08` green). Provide the user with quick verification commands to inspect:
> 1. `GET http://localhost:4000/openapi.json` and `GET http://localhost:4000/api/v2/sdk/typescript`.
> 2. `GET http://localhost:4000/api/v2/sim/fip/personas` (confirming all 8 personas and new FI types like `GST`, `EQUITIES`, `NPS`).
> 3. A quick `POST /api/v2/verify/reverse-penny-drop` call.
> Wait for user confirmation before starting the UI/UX overhaul.

---

### Phase D — OpenBridge v2 Design System, 3-Zone Shell, `Cmd+K` Palette & Persistent Bottom Workbench Drawer
**Build (`apps/web`):**
1. Implement the Dark-Mode-First Obsidian design tokens (`tokens.css`), local `@fontsource/inter` + `@fontsource/jetbrains-mono` typography with `tabular-nums`, and Dark/Light theme toggle.
2. Build the 3-Zone Shell:
   - Compact collapsible left navigation rail (4 logical groups).
   - Fixed 48px top status bar with DB engine badge, LAN IP copy pill, active Chaos/Latency amber warning badge, Crypto Mode pill, and **`Cmd+K` Global Command Palette**.
   - **Persistent Collapsible Bottom "OpenSetu Workbench" Drawer** connected to `/api/v2/stream/events` (SSE) with 4 live tabs: *Live API Traffic* (with Copy as cURL), *Object Lifecycle Inspector* (visual state machine timeline + raw JSON + correlated logs/webhooks), *Live Webhooks & Sink*, and *Quick Shell*.

**Agent Auto-Verify:** `npm run build` and `npm run typecheck` succeed with zero external font/CDN URLs anywhere in `apps/web`.

---

### Phase E — Mission Control Live Topology Visualizer, Offline OpenAPI Explorer & Upgraded Rail Dashboards
**Build (`apps/web`):**
1. **Mission Control (`/`):**
   - Live SVG/React **System Topology Canvas** pulsing in real time via SSE when API requests or webhooks fire.
   - **"Connect Your App in 60 Seconds"** panel with active credentials, tabbed `cURL` / `TypeScript` / `Python` / `Go` / `.env` snippets, and 1-click downloads for `opensetu-client.ts`, `opensetu_client.py`, and `openapi.json`.
   - **4 Guided End-to-End Journey Cards** wired directly to the Workbench Object Inspector.
2. **Offline Interactive API Explorer (`/api-explorer`):** Parses local `/openapi.json`, groups endpoints by rail, provides live parameter forms, executes authenticated requests, displays formatted JSON + latency, and generates `cURL` / `TypeScript` / `Python` / `Go` code snippets.
3. **Upgraded Rail & Data Pages:**
   - `/personas`: Rich viewer for all 8 personas with tabbed FI breakdowns (Bank Ledger with narration search/filter, Equities Portfolio table, Mutual Funds, GST GSTR-1/3B filings table, NPS split, Insurance), FIP toggles, Transaction Injector, and **1-Click Scenario Preset buttons**.
   - `/aa`, `/upi`, `/kyc`, `/bbps`, `/crypto`, `/webhooks`, `/settings`: Refactored cleanly into the new dark-mode design system with clickable object IDs that immediately open in the bottom Workbench Object Inspector.

**Agent Auto-Verify:** `npm run build` and `npm run typecheck` pass cleanly.

> **`🛑 HUMAN CHECKPOINT 2 — Visual Design, Mission Control & Live Workbench Drawer Review`**
> STOP HERE. Start `npm run dev` on `http://localhost:4000` and guide the user to manually test:
> 1. Open `http://localhost:4000` (inspect Dark Mode aesthetics, crisp typography, and Light Mode toggle; verify 0 external network calls in DevTools Network tab).
> 2. Press `Cmd+K` / `Ctrl+K` to test global search and `` Ctrl+` `` to expand/resize the bottom Workbench Drawer.
> 3. Fire an API call from `/api-explorer` (or an external terminal `curl`) and watch the **Mission Control Topology Map pulse live** and the request appear instantaneously in **Workbench → Live API Logs**.
> 4. Click any created object ID (`cns_*`, `qr_*`, `rpd_*`) to verify the **Visual Lifecycle State Machine** inside the Workbench Object Inspector.
> 5. Explore `/personas` across the 8 personas (check `Priya Nair`'s GST returns, `Ananya Singhania`'s Equities/NPS, and `Karan Verma`'s Mule pattern) and trigger a 1-click Scenario Preset.
> Wait for user feedback before Phase F.

---

### Phase F — New Hosted User Flows (Reverse Penny Drop & Mock DigiLocker), Hosted Screen Polish & Final Verification
**Build:**
1. **Hosted Reverse Penny Drop Checkout (`/sim/upi/rpd/:id`):** Authentic ₹1 UPI verification mobile card with mock bank account picker, instant verification summary, and live ₹1 refund countdown indicator.
2. **Hosted Mock DigiLocker Consent (`/sim/digilocker/:id`):** Document checklist (PAN, Driving License, Masked Identity Card), sandbox token pre-fill, OTP `123456`, and 1-Click Auto-Fill bar.
3. **MockPay Scanner Upgrade (`/sim/upi/scanner`):** Add **"Pending Collect Requests"** tab alongside the QR scanner so developers can approve/decline UPI Collect requests interactively.
4. **Polish All Hosted Flows** (`/consent/:id`, `/sim/upi/pay/:id`, `/sim/upi/mandate/:id`, `/sim/esign/:id`) to match the crisp mobile-first simulator frame with a subtle "Return to OpenBridge" link.
5. Update `README.md` with the new 8-persona cheat sheet, Connect-in-60s guide (including Setu `BASE_URL` swap & SDK usage), Reverse Penny Drop / DigiLocker / Refund docs, and PostgreSQL/pgAdmin connection instructions.
6. Run full production build (`npm run build`) and full automated test suite (`npm test`, all 8 suites `01`–`08`).

> **`🛑 HUMAN CHECKPOINT 3 — End-to-End External App Integration & Final Acceptance`**
> STOP HERE. Guide the user through the final acceptance test:
> 1. Download `opensetu-client.ts` or copy a snippet from Mission Control and run it from a separate terminal/script (simulating an external FinTech app connecting to `http://localhost:4000`).
> 2. Complete a **Reverse Penny Drop** flow in `/sim/upi/rpd/:id` and watch `RPD_VERIFIED` followed by `RPD_REFUNDED` arrive in the bottom Workbench Webhook tab.
> 3. Create a UPI QR, pay it via MockPay, issue a **partial refund**, and inspect the **Settlement Report**.
> 4. Confirm `npm test` exits with code `0` completely offline across all 8 test suites.