# OPENSETSU_BUILD_SPEC.md — Master Engineering & Execution Blueprint

> **DIRECTIVE TO AI CODING AGENT**
> You are building **OpenSetu** — a 100% offline, self-hosted, zero-external-dependency Indian FinTech Infrastructure Simulator inspired by Setu (Pine Labs), ReBIT Account Aggregator v2.0, NPCI UPI, Data Gateway KYC/eSign, and Bharat Connect (BBPS).
>
> **HOW YOU MUST WORK:**
> 1. Follow the **Phased Execution Plan (Phases 0–8)** strictly in order. Never skip ahead.
> 2. Enforce every **Non-Negotiable Engineering Invariant** below.
> 3. After finishing each phase, run all automated verification commands (`npm run typecheck`, `npm test`, etc.) and fix every failure until green.
> 4. Whenever a phase ends with a **`🛑 HUMAN CHECKPOINT`**, **STOP IMMEDIATELY**, start or confirm the local server if needed, print the exact URLs, test credentials, and manual test steps for the user, and **WAIT for the user's explicit "proceed" / feedback** before starting the next phase.
> 5. Never introduce external runtime network calls (no Google Fonts, no CDN scripts, no external QR APIs, no cloud DBs, no external OAuth).

---

## 1. Non-Negotiable Engineering Invariants

1. **Zero Native C++ Compilation (`node-gyp` Free):** Do NOT install `better-sqlite3`, `bcrypt`, `sharp`, or `canvas`. Use `@electric-sql/pglite` (pure WASM PostgreSQL), Node built-in `node:crypto`, pure-JS `qrcode`, `jsqr`, `pngjs`, and `pdf-lib`. `npm install` MUST succeed on fresh Windows, macOS, and Linux machines without Python or Visual Studio C++ Build Tools.
2. **100% Offline Runtime:** Bundle fonts (`@fontsource/inter`, `@fontsource/jetbrains-mono`) and icons (`lucide-react`) locally inside `apps/web`. Zero external HTTP requests when loading `http://localhost:4000`.
3. **Single-Origin Serving on Port `4000`:** Fastify mounts Vite dev middleware in development and `@fastify/static` in production on `http://0.0.0.0:4000`. All REST APIs (`/api/v2/*`, `/v1/*`, `/.well-known/jwks.json`), OpenBridge Console (`/`), Hosted Consent UI (`/consent/:id`), MockPay (`/sim/upi/*`), and Mock eSign (`/sim/esign/:id`) share origin `http://localhost:4000`.
4. **Integer Monetary Precision (`BIGINT` Paise):** Never use JavaScript floating-point math for financial ledgers, balances, or totals. Store all monetary amounts as integer **paise** (`bigint` / PostgreSQL `BIGINT`) and serialize deterministically to 2-decimal INR strings (e.g., `49900n` -> `"499.00"`). Every `DEPOSIT` statement MUST satisfy:
   `openingBalancePaise + sum(creditsPaise) - sum(debitsPaise) === closingBalancePaise`
   with monotonically consistent `balance_after_paise` on every transaction row.
5. **Raw Body Preservation for Cryptography:** Capture exact raw HTTP body bytes via `fastify-raw-body` before JSON parsing so RFC 7515 Detached JWS (`b64: false`) and Webhook HMAC verification never break on JSON key-ordering or whitespace.
6. **Strict Schema Validation & Error Envelope:** Validate every API input with Zod (`fastify-type-provider-zod`) and return canonical errors:
   ```json
   {
     "error": {
       "code": "CONSENT_NOT_ACTIVE",
       "message": "Human-readable explanation",
       "traceId": "trc_...",
       "details": {}
     }
   }
   ```
7. **Deterministic Seeding & Reset:** Boot auto-seeds idempotently (default workspace `dev_sandbox_01`, RSA signing keys, 7 Mock FIPs, 4 Indian personas with balanced 6-month ledgers, offline IFSC table, 10 BBPS billers). `POST /api/v2/sim/reset` cleanly wipes and re-seeds state.
8. **Webhook Loopback Safety:** All outbound webhook `fetch()` calls MUST use `AbortSignal.timeout(5000)` and truncate stored response bodies to 4 KB. Never allow a hanging developer webhook server to stall the simulator.

---

## 2. Locked Technology Stack & Repository Layout

- **Runtime:** Node.js 22 LTS + TypeScript 5.x (ESM)
- **Backend:** Fastify v5 + `fastify-type-provider-zod` + `fastify-raw-body` + `@fastify/multipart` + `@fastify/static`
- **Database:** Drizzle ORM + `@electric-sql/pglite` (default zero-setup persisted to `./data/opensetu-pg`) with drop-in `drizzle-orm/node-postgres` adapter when `DATABASE_URL=postgres://...` is set
- **Async Workers:** DB-backed Transactional Outbox + in-process 250ms polling worker (FI Session generator, Webhook retry dispatcher, Expiry reaper)
- **Frontend:** React 19 + Vite + React Router v7 + Tailwind CSS v4 + `lucide-react` + `@fontsource/inter` + `@fontsource/jetbrains-mono`
- **Crypto / QR / PDF:** Built-in `node:crypto` + `jose` + `qrcode` + `jsqr` + `pngjs` + `pdf-lib`
- **Testing:** Vitest + Supertest (running against ephemeral in-memory `new PGlite()`)

```text
opensetu/
├── package.json                  # npm workspaces root ("dev", "build", "start", "typecheck", "test")
├── docker-compose.yml            # Optional PostgreSQL + OpenSetu container profile
├── .env.example                  # PORT=4000, HOST=0.0.0.0, DATABASE_URL=pglite://./data/opensetu-pg
├── .gitattributes                # * text=auto eol=lf
├── packages/
│   └── shared/                   # Shared Zod schemas, ReBIT types, error codes, paise money helpers
├── apps/
│   ├── server/
│   │   ├── src/
│   │   │   ├── app.ts            # Fastify bootstrap, middleware, Vite/static mount
│   │   │   ├── index.ts          # Entry point, LAN IP detection, startup banner
│   │   │   ├── db/
│   │   │   │   ├── schema.ts     # Drizzle PG schema (identical for PGlite & Postgres)
│   │   │   │   ├── client.ts     # PGlite / node-postgres connection factory
│   │   │   │   ├── migrate.ts    # Idempotent SQL migration runner
│   │   │   │   └── seed.ts       # Idempotent seeder (workspace, FIPs, personas, IFSC, BBPS)
│   │   │   ├── crypto/
│   │   │   │   ├── rebit-ecdh.ts # X25519 ECDH + Nonce XOR + HKDF-SHA256 + AES-256-GCM
│   │   │   │   ├── jws.ts        # RFC 7515 Detached JWS (RS256, b64:false) + JWKS
│   │   │   │   └── webhook-hmac.ts
│   │   │   ├── middleware/
│   │   │   │   ├── auth.ts       # API keys (x-client-id/secret/product-instance-id) & Bearer token
│   │   │   │   ├── idempotency.ts# 24h Idempotency-Key cache + body hash mismatch detection
│   │   │   │   ├── chaos.ts      # Per-workspace latencyMs + chaosRate (500/429) injector
│   │   │   │   └── jws-guard.ts  # Optional/strict x-jws-signature verification
│   │   │   ├── modules/
│   │   │   │   ├── workspace/    # Auth token, workspace config, rotate keys, sim reset
│   │   │   │   ├── aa/           # Consents, Consent Artefacts, FI Sessions, Mock FIP ledger engine
│   │   │   │   ├── upi/          # NPCI URI builder, QR gen, MockPay settlement, AutoPay mandates
│   │   │   │   ├── kyc/          # PAN, Penny-Drop, GSTIN, offline IFSC, Mock eSign PDF stamper
│   │   │   │   ├── bbps/         # Billers, bill fetch, bill pay
│   │   │   │   └── webhooks/     # Outbox enqueue, inspector API, replay, dummy webhook sink
│   │   │   └── workers/
│   │   │       └── engine.ts     # FI session processor, webhook retry dispatcher, TTL reaper
│   │   └── tests/                # 5 Vitest + Supertest E2E & unit test suites
│   └── web/
│       └── src/
│           ├── pages/
│           │   ├── console/      # OpenBridge: Overview, API Keys, Personas/Ledger, Crypto Playground,
│           │   │                 # Webhooks Inspector, Webhook Sink, UPI/KYC/BBPS Simulators
│           │   ├── hosted/
│           │   │   ├── ConsentFlow.tsx   # /consent/:id (AA Consent Approval UI)
│           │   │   ├── MockPay.tsx       # /sim/upi/pay/:id & /sim/upi/scanner (Virtual UPI App)
│           │   │   ├── MandateFlow.tsx   # /sim/upi/mandate/:id (AutoPay Approval UI)
│           │   │   └── ESignFlow.tsx     # /sim/esign/:id (Mock Aadhaar eSign UI)
└── data/                         # Local PGlite data + eSign PDFs (gitignored)
```

---

## 3. Database Schema (PostgreSQL / PGlite Unified DDL)

Implement these exact tables in `apps/server/src/db/schema.ts` and `migrate.ts`:

```sql
CREATE TABLE IF NOT EXISTS system_keys (
  kid TEXT PRIMARY KEY,
  alg TEXT NOT NULL,
  public_jwk JSONB NOT NULL,
  private_pem TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  client_id TEXT UNIQUE NOT NULL,
  client_secret_hash TEXT NOT NULL,
  client_secret_preview TEXT NOT NULL,
  product_instance_id TEXT UNIQUE NOT NULL,
  webhook_url TEXT,
  webhook_secret TEXT NOT NULL,
  client_jwks_json JSONB,
  crypto_mode TEXT NOT NULL DEFAULT 'PLAIN_SANDBOX' CHECK (crypto_mode IN ('PLAIN_SANDBOX', 'STRICT_REBIT')),
  qr_scan_mode TEXT NOT NULL DEFAULT 'STANDARD_UPI' CHECK (qr_scan_mode IN ('STANDARD_UPI', 'LAN_WEB_SCAN')),
  latency_ms INTEGER NOT NULL DEFAULT 0 CHECK (latency_ms BETWEEN 0 AND 10000),
  chaos_rate NUMERIC(5,4) NOT NULL DEFAULT 0 CHECK (chaos_rate BETWEEN 0 AND 1),
  fast_forward_pre_debit BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS auth_tokens (
  token_hash TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  http_method TEXT NOT NULL,
  request_path TEXT NOT NULL,
  request_body_hash TEXT NOT NULL,
  response_status INTEGER NOT NULL,
  response_headers JSONB NOT NULL,
  response_body TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (workspace_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS fip_institutions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  fip_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ONLINE' CHECK (status IN ('ONLINE', 'DEGRADED', 'OFFLINE')),
  simulated_latency_ms INTEGER NOT NULL DEFAULT 400
);

CREATE TABLE IF NOT EXISTS mock_customers (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  vua TEXT NOT NULL,
  mobile TEXT NOT NULL,
  full_name TEXT NOT NULL,
  dob TEXT NOT NULL,
  email TEXT NOT NULL,
  pan TEXT NOT NULL,
  address TEXT NOT NULL,
  persona_tag TEXT NOT NULL,
  UNIQUE (workspace_id, vua)
);

CREATE TABLE IF NOT EXISTS mock_accounts (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES mock_customers(id) ON DELETE CASCADE,
  fip_id TEXT NOT NULL REFERENCES fip_institutions(id),
  fi_type TEXT NOT NULL CHECK (fi_type IN ('DEPOSIT', 'TERM_DEPOSIT', 'RECURRING_DEPOSIT', 'MUTUAL_FUNDS', 'EQUITIES', 'GST')),
  acc_type TEXT NOT NULL,
  link_ref_number TEXT UNIQUE NOT NULL,
  masked_acc_number TEXT NOT NULL,
  ifsc_code TEXT,
  branch TEXT,
  opening_balance_paise BIGINT NOT NULL DEFAULT 0,
  current_balance_paise BIGINT NOT NULL DEFAULT 0,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mock_transactions (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES mock_accounts(id) ON DELETE CASCADE,
  txn_id TEXT NOT NULL,
  reference_rrn TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('CREDIT', 'DEBIT')),
  mode TEXT NOT NULL CHECK (mode IN ('UPI', 'NEFT', 'IMPS', 'ATM', 'CARD', 'ACH', 'INTEREST', 'FT', 'OTHERS')),
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  balance_after_paise BIGINT NOT NULL,
  narration TEXT NOT NULL,
  value_date DATE NOT NULL,
  txn_timestamp TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mock_txns_acc_time ON mock_transactions (account_id, txn_timestamp ASC);

CREATE TABLE IF NOT EXISTS mock_mf_holdings (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES mock_accounts(id) ON DELETE CASCADE,
  amc TEXT NOT NULL,
  registrar TEXT NOT NULL,
  scheme_code TEXT NOT NULL,
  isin TEXT NOT NULL,
  amfi_code TEXT NOT NULL,
  scheme_name TEXT NOT NULL,
  scheme_category TEXT NOT NULL,
  closing_units NUMERIC(14,4) NOT NULL,
  nav NUMERIC(12,4) NOT NULL,
  cost_value_paise BIGINT NOT NULL,
  current_value_paise BIGINT NOT NULL,
  nav_date DATE NOT NULL
);

CREATE TABLE IF NOT EXISTS consents (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  consent_handle TEXT UNIQUE NOT NULL,
  consent_id TEXT UNIQUE,
  vua TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACTIVE', 'PAUSED', 'REJECTED', 'REVOKED', 'EXPIRED')),
  fetch_type TEXT NOT NULL CHECK (fetch_type IN ('ONETIME', 'PERIODIC')),
  consent_mode TEXT NOT NULL CHECK (consent_mode IN ('VIEW', 'STORE', 'QUERY', 'STREAM')),
  fi_types JSONB NOT NULL,
  purpose_json JSONB NOT NULL,
  data_range_from TIMESTAMPTZ NOT NULL,
  data_range_to TIMESTAMPTZ NOT NULL,
  consent_start TIMESTAMPTZ NOT NULL,
  consent_expiry TIMESTAMPTZ NOT NULL,
  redirect_url TEXT,
  webhook_url TEXT,
  linked_account_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  artefact_json JSONB,
  signed_consent_jws TEXT,
  use_count INTEGER NOT NULL DEFAULT 0,
  trace_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fi_sessions (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  consent_id TEXT NOT NULL REFERENCES consents(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PROCESSING', 'COMPLETED', 'PARTIAL', 'FAILED', 'EXPIRED')),
  crypto_mode TEXT NOT NULL,
  data_range_from TIMESTAMPTZ NOT NULL,
  data_range_to TIMESTAMPTZ NOT NULL,
  fiu_key_material JSONB,
  fip_key_material JSONB,
  payload_json JSONB,
  crypto_debug_trace JSONB,
  error_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS upi_qrs (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  qr_type TEXT NOT NULL CHECK (qr_type IN ('DYNAMIC', 'STATIC')),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'PAID', 'EXPIRED', 'CANCELLED')),
  merchant_ref_id TEXT,
  payee_vpa TEXT NOT NULL,
  payee_name TEXT NOT NULL,
  amount_paise BIGINT,
  min_amount_paise BIGINT,
  note TEXT,
  mcc TEXT NOT NULL DEFAULT '5999',
  upi_uri TEXT NOT NULL,
  tpv_account_number TEXT,
  tpv_ifsc TEXT,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (workspace_id, merchant_ref_id)
);

CREATE TABLE IF NOT EXISTS upi_payments (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  qr_id TEXT NOT NULL REFERENCES upi_qrs(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'CREATED' CHECK (status IN ('CREATED', 'PENDING_SETTLEMENT', 'PAID', 'FAILED', 'EXPIRED')),
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  payer_vpa TEXT,
  payer_account_number TEXT,
  payer_ifsc TEXT,
  rrn TEXT UNIQUE,
  failure_code TEXT,
  failure_reason TEXT,
  settle_after TIMESTAMPTZ,
  settled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS upi_mandates (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'CREATED' CHECK (status IN ('CREATED', 'ACTIVE', 'PAUSED', 'REJECTED', 'REVOKED', 'EXPIRED')),
  vpa TEXT NOT NULL,
  max_amount_paise BIGINT NOT NULL CHECK (max_amount_paise > 0),
  frequency TEXT NOT NULL CHECK (frequency IN ('MONTHLY', 'WEEKLY', 'ON_PRESENTMENT')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  last_pre_debit_notified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS upi_mandate_executions (
  id TEXT PRIMARY KEY,
  mandate_id TEXT NOT NULL REFERENCES upi_mandates(id) ON DELETE CASCADE,
  amount_paise BIGINT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('SUCCESS', 'FAILED')),
  rrn TEXT,
  failure_code TEXT,
  executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ifsc_directory (
  ifsc_code TEXT PRIMARY KEY,
  bank_name TEXT NOT NULL,
  branch TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  micr TEXT
);

CREATE TABLE IF NOT EXISTS esign_requests (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'INITIATED' CHECK (status IN ('INITIATED', 'OTP_VERIFIED', 'SIGNED', 'REJECTED', 'EXPIRED')),
  signer_name TEXT NOT NULL,
  signer_email TEXT,
  redirect_url TEXT,
  source_pdf_path TEXT NOT NULL,
  signed_pdf_path TEXT,
  document_sha256 TEXT NOT NULL,
  audit_certificate_id TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bbps_billers (
  biller_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('ELECTRICITY', 'BROADBAND', 'LOAN_REPAYMENT', 'FASTAG', 'WATER')),
  customer_params_schema JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS bbps_bills (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  biller_id TEXT NOT NULL REFERENCES bbps_billers(biller_id),
  consumer_number TEXT NOT NULL,
  bill_number TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  amount_paise BIGINT NOT NULL,
  due_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'FETCHED' CHECK (status IN ('FETCHED', 'PAYMENT_INITIATED', 'PAID', 'FAILED')),
  npci_ref_id TEXT UNIQUE,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  target_url TEXT NOT NULL,
  payload_json JSONB NOT NULL,
  signature TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'DELIVERING', 'RETRY_SCHEDULED', 'DELIVERED', 'DEAD_LETTER')),
  attempt_count INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 4,
  next_retry_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_http_status INTEGER,
  last_response_body TEXT,
  last_latency_ms INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_webhooks_pending ON webhook_deliveries (status, next_retry_at);

CREATE TABLE IF NOT EXISTS webhook_sink_messages (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  event_id TEXT,
  event_type TEXT,
  headers_json JSONB NOT NULL,
  body_text TEXT NOT NULL,
  signature_valid BOOLEAN NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

---

## 4. Technical Protocol Specifications

### 4.1 ReBIT Cryptographic Handshake (Sahamati Rahasya + RFC 7515)
1. **X25519 ECDH + HKDF-SHA256 + AES-256-GCM:**
   - Accept **both** 44-byte X.509 SPKI DER Base64 (prefix `302a300506032b656e032100`) and 32-byte raw Base64 X25519 public keys; always emit standard 44-byte SPKI DER Base64.
   - `sharedSecret = crypto.diffieHellman({ privateKey: fipPriv, publicKey: fiuPub })` (32 bytes).
   - `xored = fipNonce XOR fiuNonce` (both MUST be 32 bytes).
   - `salt = xored.subarray(0, 20)` (20 bytes), `iv = xored.subarray(20, 32)` (12 bytes).
   - `aesKey = crypto.hkdfSync('sha256', sharedSecret, salt, Buffer.alloc(0), 32)`.
   - Encrypt UTF-8 JSON with `aes-256-gcm` (empty AAD). Append the 16-byte `authTag` directly after ciphertext: `Buffer.concat([ciphertext, authTag]).toString('base64')`.
   - **Mandatory RFC 7748 Section 6.1 Test Vector:**
     - Alice Priv: `77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a`
     - Bob Pub: `de9edb7d7b7dc1b4d35b61c2ece435373f8343c85b78674dadfc7e146f882b4f`
     - Expected Shared Secret: `4a5d9d5ba4ce2de1728e3bf480350f25e07e21c947d19e3376f09b3c1e161742`
2. **RFC 7515 Detached JWS (`x-jws-signature`):**
   - Header: `{"alg":"RS256","b64":false,"crit":["b64"],"kid":"opensetu-rs256-v1"}`.
   - Signing Input: `Buffer.concat([Buffer.from(base64url(header) + '.', 'ascii'), rawBodyBuffer])`.
   - Output Format: `${base64url(header)}..${base64url(rs256Signature)}`.
   - Serve OpenSetu RSA public key at `GET /.well-known/jwks.json`.
3. **Dual Modes (`PLAIN_SANDBOX` default vs `STRICT_REBIT`):**
   - In `PLAIN_SANDBOX`, return both plaintext `data` and optional `encryptedFI` + `cryptoDebugTrace` (`sharedSecretSha256`, `saltHex`, `ivHex`, `authTagHex`).
   - In `STRICT_REBIT`, require valid `KeyMaterial` on `POST /api/v2/sessions`, enforce `x-jws-signature` if `client_jwks_json` is set, and omit plaintext `data` from `GET /api/v2/sessions/:id`.

### 4.2 Seeded Mock FIPs & Indian Financial Personas
Seed these 7 FIPs: `HDFC-FIP`, `SBI-FIP`, `ICICI-FIP`, `KOTAK-FIP`, `AXIS-FIP`, `YES-FIP`, `CAMS-MF-FIP`.
Seed these 4 personas inside `dev_sandbox_01` with 6 months of realistic, integer-balanced transactions:
1. **`9876543210@openaa` (Salaried Tech Professional — Aarav Deshmukh):**
   - `HDFC-FIP` Savings (`XXXXXX4821`): ₹1,45,000 monthly `NEFT-SALARY`, Swiggy/Zomato/Zepto UPI debits, ₹28,000 `ACH-DR` EMI, FD (`TERM_DEPOSIT`).
   - `ICICI-FIP` Savings (`XXXXXX9012`): secondary spends & card bill payments.
   - `CAMS-MF-FIP` Mutual Funds (`FOLIO-XXXX9012`): UTI Nifty 50 Index Direct Growth + ELSS SIP holdings.
2. **`9876500001@openaa` (Freelancer / MSME — Priya Nair):**
   - `AXIS-FIP` Current (`XXXXXX7710`): variable client `NEFT`/`IMPS` credits, 10% TDS narrations, SaaS cloud spends, quarterly advance tax debits.
   - `SBI-FIP` Savings (`XXXXXX1104`): personal transfer credits and household spends.
3. **`9876500002@openaa` (High-Risk / Anomaly Profile — Rohan Kulkarni):**
   - `KOTAK-FIP` Savings (`XXXXXX3390`) + `YES-FIP` Savings (`XXXXXX5512`): >60% DTI EMI outflows, 2 bounced ECS/NACH penalty charges, sudden late-night high-value UPI transfers to new VPAs.
4. **`9876500003@openaa` (Empty / New-to-Bank — Meera Joshi):**
   - `SBI-FIP` Savings (`XXXXXX0001`): 0 transactions, exact ₹500.00 (`50000n` paise) opening/closing balance.

### 4.3 NPCI UPI URI, Dual-Mode QR & AutoPay Rules
- Build URI with `encodeURIComponent` (spaces MUST be `%20`, NEVER `+`):
  `upi://pay?pa=<vpa>&pn=<name>&tr=<ref>&tn=<note>&am=<INR.2dec>&cu=INR&mc=<4digit>&mode=<02|15>`
  - Omit `am` for `STATIC` QR; enforce unique `tr` per workspace for `DYNAMIC` QR (`409 DUPLICATE_MERCHANT_REF`).
  - Seed MCC table: `5812`, `5814`, `5411`, `5311`, `5541`, `4900`, `5999`, `6211`, `7372`, `8299`.
- **Dual-Mode QR:**
  - `STANDARD_UPI` (default): PNG/SVG QR encodes raw `upi://pay?...`.
  - `LAN_WEB_SCAN`: PNG/SVG QR encodes `http://<detected-LAN-IPv4>:4000/sim/upi/pay/<qrId>` so real phones on Wi-Fi open MockPay checkout directly (API still returns canonical `upiUri`).
- **MockPay Settlement:** Enforces QR expiry, prevents double-payment on Dynamic QRs (`409 QR_ALREADY_PAID`), enforces TPV (`accountNumber` + `ifsc` match, else `422 TPV_ERROR`), generates unique 12-digit banking RRN on success, supports `U30` (Insufficient Funds), `ZM` (Invalid PIN), `BT` (Bank Timeout), `Z6` (Daily Limit), and `delaySeconds` (`PENDING_SETTLEMENT` -> settled by background worker).
- **UPI AutoPay:** Create mandate -> Hosted approval (`/sim/upi/mandate/:id`) -> `POST /notify` (pre-debit guard; enforced when `fast_forward_pre_debit=false`) -> `POST /execute` (rejects `amount > maxAmount` with `422 AMOUNT_EXCEEDS_MANDATE`).

### 4.4 Deterministic Verification (KYC), Mock eSign & BBPS
- **PAN (`POST /api/v2/verify/pan`):** Strict regex `^[A-Z]{5}[0-9]{4}[A-Z]{1}$`. Ending `0000[A-Z]` -> `INVALID_OR_DEACTIVATED`; `ABCDE9999F` -> `VALID` with mismatched registered name `"VIKRAMADITYA SHARMA"` (low Jaro-Winkler `nameMatchScore`); `ABCP...` / other valid -> `VALID` + deterministic name + `aadhaarSeedingStatus: true` + `nameMatchScore` (`0–100`).
- **Penny-Drop (`POST /api/v2/verify/bank-account`):** Validates IFSC against seeded offline `ifsc_directory` (major Indian banks + `OPEN0000001`–`OPEN0000010`). Account ending `0000` -> `ACCOUNT_CLOSED`; ending `9999` -> `504 BENE_BANK_TIMEOUT`; other valid -> `ACCOUNT_VERIFIED` + `"1.00"` INR + 12-digit UTR + `nameMatchScore`.
- **GSTIN (`POST /api/v2/verify/gstin`):** Strict 15-char regex; ending `Z0` -> `CANCELLED`, else `ACTIVE`.
- **IFSC (`GET /api/v2/verify/ifsc/:code`):** Offline lookup from `ifsc_directory`.
- **Mock eSign (`POST /api/v2/esign/requests`):** Accepts multipart or base64 PDF (<= 10MB, `%PDF-` header check). Hosted UI `/sim/esign/:id` accepts sandbox token (e.g. `SIM-VID-0001`) + OTP `123456` -> stamps an additional **"OpenSetu Simulated eSign Audit Certificate & Signature Block"** page locally via `pdf-lib` -> serves downloadable signed PDF at `GET /api/v2/esign/requests/:id/signed-pdf` -> fires `ESIGN_COMPLETED`.
- **BBPS (`GET /api/v2/bbps/billers`, `POST /api/v2/bbps/bills/fetch`, `POST /api/v2/bbps/bills/pay`):** Seed 10 billers across `ELECTRICITY`, `BROADBAND`, `LOAN_REPAYMENT`, `FASTAG`, `WATER`. Consumer ending `000` -> `404 NO_OUTSTANDING_BILL`; ending `999` -> `503 BILLER_UNAVAILABLE`; ending `888` -> fails on pay (`BBPS_PAYMENT_FAILED`); others -> deterministic bill & `BBPS_PAYMENT_SUCCESS` with unique `npciRefId`.

### 4.5 Webhook Signing, Retries & Built-in Sink
- Outbound headers:
  - `x-opensetu-event-id`: `evt_<id>`
  - `x-opensetu-timestamp`: Unix epoch seconds
  - `x-opensetu-signature`: Hex `HMAC-SHA256(webhookSecret, "${timestamp}.${rawBody}")`
- Outbox retry schedule on non-2xx or timeout (`5000ms`): `1s`, `5s`, `15s` -> then `DEAD_LETTER`.
- Built-in local webhook catcher: `POST /api/v2/sim/webhook-sink/:workspaceId` verifies signature and saves to `webhook_sink_messages` (default workspace `webhook_url` points to its own local sink on first boot so webhooks work out-of-the-box!).

---

## 5. Phased Execution Plan (With Mandatory Human Checkpoints)

### Phase 0 — Monorepo Foundation, PGlite DB, Auth, Middleware & Seeder
**Build:**
1. Initialize npm workspaces (`packages/shared`, `apps/server`, `apps/web`), strict TypeScript configs, `.env.example`, `.gitattributes`, and root scripts (`dev`, `build`, `start`, `typecheck`, `test`).
2. Implement `packages/shared` (Zod schemas, paise money serializer `paiseToInrString` / `inrStringToPaise`, canonical error builder, ReBIT/UPI/KYC/BBPS enums).
3. Implement `apps/server/src/db/` (Drizzle schema, PGlite + Postgres adapter, idempotent SQL migration runner, idempotent seeder for `dev_sandbox_01`, RSA keypair, 7 FIPs, 4 balanced Indian personas, offline IFSC directory, 10 BBPS billers).
4. Implement Fastify core + middleware: Auth (`x-client-id`/`x-client-secret`/`x-product-instance-id` + `POST /v1/auth/token` Bearer), `Idempotency-Key` (24h cache + mismatch `409`), Chaos/Latency injector, `GET /health`, `GET /.well-known/jwks.json`, `GET/PATCH /api/v2/workspaces/current`, `POST /api/v2/workspaces/rotate-keys`, and `POST /api/v2/sim/reset`.

**Agent Auto-Verify:** Run `npm run typecheck`, start server briefly, verify `GET /health` returns `200`, `GET /.well-known/jwks.json` returns valid RSA JWK, and DB persists across restart.

---

### Phase 1 — ReBIT Cryptography Engine & Webhook Outbox Engine
**Build:**
1. `apps/server/src/crypto/rebit-ecdh.ts`: Full X25519 ECDH + 32B Nonce XOR + HKDF-SHA256 + AES-256-GCM encryption/decryption + debug trace.
2. `apps/server/src/crypto/jws.ts`: RFC 7515 Detached JWS (`RS256`, `b64: false`) signer & verifier operating on raw body buffers.
3. `apps/server/src/crypto/webhook-hmac.ts` + `apps/server/src/modules/webhooks/` + `apps/server/src/workers/engine.ts`: Outbox enqueue, 250ms background worker with exponential backoff (`1s`, `5s`, `15s`), `5000ms` timeout, Replay endpoint, Test Ping endpoint, and Built-in Dummy Webhook Sink (`/api/v2/sim/webhook-sink/:workspaceId`).
4. Write & run `apps/server/tests/01-crypto-rebit.test.ts` (including RFC 7748 test vectors & tamper detection) and `apps/server/tests/05-resilience-idempotency-webhooks.test.ts`.

**Agent Auto-Verify:** Both test suites pass 100% via `npx vitest run`.

---

### Phase 2 — Account Aggregator (AA) Gateway, Mock FIPs & Ledger Engine
**Build:**
1. Consent APIs: `POST /api/v2/consents`, `GET /api/v2/consents`, `GET /api/v2/consents/:id`, `/revoke`, `/pause`, `/resume`, and `POST /api/v2/sim/consents/:id/decide`.
2. ReBIT v2.0 `ConsentArtefact` generator with RS256 `signedConsent` JWS.
3. FI Session APIs (`POST /api/v2/sessions`, `GET /api/v2/sessions/:id`) + async FI assembly worker supporting `DEPOSIT`, `TERM_DEPOSIT`, and `MUTUAL_FUNDS` canonical ReBIT v2.0 schemas, `PLAIN_SANDBOX` vs `STRICT_REBIT` mode, and `PARTIAL`/`FAILED` statuses when Mock FIPs are toggled `OFFLINE`.
4. Mock FIP Simulator APIs: `GET/POST /api/v2/sim/fip/personas`, `PATCH /api/v2/sim/fip/institutions/:id`, and `POST /api/v2/sim/fip/inject-transaction` (with atomic chronological balance recalculation).
5. Write & run `apps/server/tests/02-aa-e2e-ledger.test.ts`.

**Agent Auto-Verify:** `02-aa-e2e-ledger.test.ts` passes 100% (Consent -> Approve -> Strict ECDH Session -> Decrypt -> Ledger Balance Invariant -> Live Txn Injection -> Offline FIP Partial Session).

---

### Phase 3 — UPI QR/DeepLinks, MockPay Settlement & AutoPay Mandates
**Build:**
1. NPCI `upi://pay` URI builder (RFC 3986 `%20` encoding) + offline PNG/SVG QR generator (`qrcode`) + `STANDARD_UPI` vs `LAN_WEB_SCAN` mode.
2. Endpoints: `POST /api/v2/payments/qr`, `GET /api/v2/payments/qr/:id`, `GET /api/v2/payments/qr/:id/image`, `POST /api/v2/sim/upi/parse-uri`, `POST /api/v2/sim/upi/pay` (supporting TPV checks, `U30`/`ZM`/`BT`/`Z6`/`TPV_ERROR`, and delayed settlement worker).
3. AutoPay endpoints: `POST /api/v2/mandates`, `GET /api/v2/mandates/:id`, `/sim/mandates/:id/decide`, `/notify`, `/execute`, `/pause`, `/revoke`.
4. Write & run `apps/server/tests/03-upi-qr-tpv-autopay.test.ts` (including decoding generated PNG QR bytes with `pngjs` + `jsqr` to prove valid `upi://pay` encoding!).

**Agent Auto-Verify:** `03-upi-qr-tpv-autopay.test.ts` passes 100%.

---

### Phase 4 — Data Gateway (KYC, Offline IFSC, Mock eSign) & Bharat Connect (BBPS)
**Build:**
1. Verification routes: `POST /api/v2/verify/pan`, `POST /api/v2/verify/bank-account`, `POST /api/v2/verify/gstin`, `GET /api/v2/verify/ifsc/:code` with exact magic test inputs and Jaro-Winkler fuzzy name matching.
2. Mock eSign routes: `POST /api/v2/esign/requests`, `POST /api/v2/sim/esign/:id/complete` (`pdf-lib` audit certificate page stamper), `GET /api/v2/esign/requests/:id/signed-pdf`.
3. BBPS routes: `GET /api/v2/bbps/billers`, `POST /api/v2/bbps/bills/fetch`, `POST /api/v2/bbps/bills/pay`.
4. Write & run `apps/server/tests/04-kyc-esign-bbps.test.ts`.

**Agent Auto-Verify:** Run full backend suite `npm test` — all 5 test suites (`01` through `05`) MUST pass 100%.

> **`🛑 HUMAN CHECKPOINT 1 — Backend API & Automated Suite Verification`**
> STOP HERE. Report the `npm test` summary (all 5 suites green) and ask the user to confirm before building the frontend UI. Give the user 2 quick `curl`/PowerShell smoke commands (`GET /health` and `POST /api/v2/payments/qr`) if they want to sanity-check the API now.

---

### Phase 5 — OpenBridge Developer Console (Core UI, Personas, Crypto Playground & Webhooks)
**Build (`apps/web`, bundled 100% offline with local fonts & icons, served via Fastify on `:4000`):**
1. **Console Shell & Workspace Overview:** Instant zero-gate access into `dev_sandbox_01` with API keys display/copy/rotate, Global Simulation Controls (Latency slider `0–10000ms`, Chaos Rate %, Crypto Mode toggle `PLAIN_SANDBOX` / `STRICT_REBIT`, QR Scan Mode toggle `STANDARD_UPI` / `LAN_WEB_SCAN`, Reset Sandbox button).
2. **Mock FIP & Personas Manager:** Inspect all 4 personas, toggle FIP status (`ONLINE`/`OFFLINE`), inspect balanced account ledgers, and a **"Time Travel / Inject Transaction"** form that mutates balances live.
3. **Interactive ReBIT Crypto Playground:** Generate ephemeral X25519 keypairs in-browser or paste keys, inspect `sharedSecretSha256`, `saltHex`, `ivHex`, `authTagHex`, decrypt session `encryptedFI` payloads side-by-side, and inspect Detached JWS headers/signatures.
4. **Webhook Inspector & Built-in Webhook Catcher Sink:** Live table of outbound webhook deliveries (HTTP status, latency, headers, payload, **Replay** & **Send Test Ping** buttons) + Built-in Dummy Sink inbox view showing signature validity badges.

**Agent Auto-Verify:** `npm run build` and `npm run typecheck` succeed cleanly; zero external URLs (`fonts.googleapis.com`, `cdn.jsdelivr.net`, etc.) appear anywhere in `apps/web`.

> **`🛑 HUMAN CHECKPOINT 2 — OpenBridge Console, Offline Audit & Crypto Playground Test`**
> STOP HERE. Start `npm run dev` on `http://localhost:4000` and instruct the user to manually test:
> 1. Open `http://localhost:4000` with browser DevTools Network tab open (optional: turn off Wi-Fi) and verify **0 failed external network requests**.
> 2. Inspect API keys, toggle `HDFC-FIP` offline/online, and inject a live debit transaction on `9876543210@openaa`—verify closing balance updates accurately.
> 3. Send a Test Ping webhook and verify it lands in the Built-in Webhook Sink with a green `Signature Valid` badge.
> 4. Test the Crypto Playground decryption view.
> Wait for user confirmation before proceeding to Phase 6.

---

### Phase 6 — Hosted Interactive Flows (AA Consent UI, MockPay Virtual UPI App, AutoPay & eSign UI)
**Build (`apps/web/src/pages/hosted/`):**
1. **Hosted AA Consent Screen (`/consent/:id`):** Authentic Indian AA look (FIU name, requested FI types, date range, purpose). Shows hint for test VUA (`9876543210@openaa`) & OTP `123456`, **"1-Click Auto-Fill & Approve"** button, linked bank account checkboxes, and `Approve` / `Reject` / `Simulate Expired` actions that fire webhooks and redirect to `redirectUrl`.
2. **Virtual UPI App — MockPay (`/sim/upi/pay/:id` & `/sim/upi/scanner`):**
   - **Virtual Scanner:** Upload/paste a QR PNG (or webcam scan), decode client-side via `jsQR`, display NPCI spec validation badge + parsed `pa`/`pn`/`am`/`tr`/`tn`/`mc`.
   - **Mobile-Responsive Checkout:** Works both on desktop and on a real phone browser over LAN Wi-Fi. Includes payer bank account switcher (to test TPV match vs `TPV_ERROR`), dummy UPI PIN keypad, and 1-click outcome triggers (`Success`, `U30`, `ZM`, `BT`, `Z6`, `Delayed Settlement`).
3. **Hosted AutoPay Mandate UI (`/sim/upi/mandate/:id`):** Shows frequency, max amount, validity window, and `Authorize` / `Reject` actions.
4. **Hosted Mock eSign UI (`/sim/esign/:id`):** Shows uploaded PDF preview, consent checkbox, sandbox VID placeholder + OTP `123456`, signs PDF via backend `pdf-lib`, and exposes instant download of the stamped signed PDF.
5. **Interactive Simulator Playgrounds inside OpenBridge:** Add quick-launch tabs in OpenBridge so the user can create a Consent, create a Dynamic/Static QR (and immediately preview/scan it), run KYC/BBPS magic input tests, and upload a PDF for eSign directly from the UI without writing curl commands.

**Agent Auto-Verify:** `npm run build`, `npm run typecheck`, and `npm test` all pass.

> **`🛑 HUMAN CHECKPOINT 3 — End-to-End Interactive UI, QR Scanning & PDF eSign Test`**
> STOP HERE. Keep `npm run dev` running and guide the user through testing:
> 1. **AA Consent Flow:** Create a consent in OpenBridge -> open `/consent/:id` -> test 1-Click Auto-Fill & Approve -> create an FI Session -> verify decrypted data & webhook delivery.
> 2. **UPI QR Dual-Mode Test:**
>    - In `STANDARD_UPI` mode: Create a Dynamic QR with TPV enabled -> download/copy QR image -> drop it into OpenBridge's **Virtual Scanner** (`jsQR`) -> test TPV mismatch failure (`TPV_ERROR`), then switch to matching payer bank and pay `Success` -> verify RRN & webhook.
>    - *(Optional Phone Test)* Switch workspace to `LAN_WEB_SCAN` mode -> create a QR -> scan it with a real phone camera on the same Wi-Fi -> complete payment on the phone and watch the webhook appear live on laptop OpenBridge.
> 3. **Mock eSign PDF Test:** Upload any sample PDF -> complete `/sim/esign/:id` with OTP `123456` -> download the signed PDF and visually inspect the appended **Simulated eSign Audit Certificate** page.
> 4. **KYC & BBPS Quick Test:** Test PAN (`ABCDE9999F` mismatch vs `ABCP...` valid), Penny-Drop (`...0000` closed vs valid), and BBPS fetch/pay.
> Wait for user confirmation and fix any UI/UX issues reported.

---

### Phase 7 — Docker Profile, Documentation & Final Cross-Platform Verification
**Build:**
1. Create optional `docker-compose.yml` (PostgreSQL 16 + OpenSetu container with `extra_hosts: ["host.docker.internal:host-gateway"]` for Docker-to-host webhook delivery) and multi-stage `Dockerfile`.
2. Write comprehensive `README.md` (60-second quickstart, default credentials, test VUAs, KYC/BBPS magic test table, Setu-to-OpenSetu adapter swap guide, Docker webhook loopback note).
3. Run full production build (`npm run build`), full test suite (`npm test`), and server restart persistence check (`./data/opensetu-pg`).

> **`🛑 HUMAN CHECKPOINT 4 — Final Acceptance & Release Sign-Off`**
> STOP HERE. Guide the user to perform the final 3-minute acceptance check:
> 1. Stop the server (`Ctrl+C`), restart with `npm run dev`, and confirm previously created consents/QRs persisted in `./data/opensetu-pg`.
> 2. Click **Reset Sandbox** in OpenBridge and confirm clean reset back to seeded defaults.
> 3. Confirm `npm test` exits with code `0` with Wi-Fi disabled.