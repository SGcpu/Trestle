# OPENSETSU_V1_RELEASE_SPEC.md — Multi-Project Isolation, Concurrency Hardening, Postman/Bruno Exports, Cross-Platform CI & Open-Source v1.0 Readiness

> **DIRECTIVE TO AI CODING AGENT**
> OpenSetu's core v1 & v2 FinTech simulator rails and OpenBridge v2 UI are complete. Your job is to finalize OpenSetu for its **public `git clone` v1.0 open-source release**.
>
> **EXPLICIT RELEASE SCOPE CONSTRAINTS:**
> - **KEEP IT `git clone` ONLY:** Do **NOT** package an `npx opensetu` npm CLI binary for this release.
> - **NO DOCKER FOR THIS RELEASE:** Do **NOT** create or require `Dockerfile` / `docker-compose.yml`. If any Docker files or Docker instructions exist in `README.md`, remove them for this release so the setup stays focused on `git clone` → `npm install && npm run dev` (with embedded PGlite default or local PostgreSQL via `DATABASE_URL`).
> - **PRESERVE ALL EXISTING PASSING TESTS (`01`–`08`)** and all invariants (zero `node-gyp` C++ addons, 100% offline runtime, integer `BIGINT` paise accounting, raw body preservation for JWS/HMAC).
>
> **HOW YOU MUST WORK:**
> Execute **Phases G1 through G5** strictly in order. Run `npm run typecheck`, `npm run build`, and `npm test` after every phase. **STOP at every `🛑 HUMAN CHECKPOINT`** and give the user exact manual test steps before moving on.

---

## 1. Postman-Style Multi-Project Isolation (`Projects / Workspaces`)

Developers use OpenSetu across multiple apps (e.g., a Lending app today, a PFM app next week). Old logs, webhooks, consents, QRs, and mutated personas from Project A MUST NEVER mix with Project B.

### 1.1 Backend Project Management APIs (`apps/server/src/modules/workspace/`)
Keep this simple and built directly on top of the existing `workspaces` table:
1. **`GET /api/v2/projects`** (accessible without project-specific auth on local console, or via console session header): Lists all projects (`id`, `name`, `clientId`, `productInstanceId`, `cryptoMode`, `createdAt`, plus lightweight counts of requests/webhooks).
2. **`POST /api/v2/projects`**:
   - Input: `{ name: string, description?: string }` (generates slug/id `proj_<nanoid>`).
   - Auto-generates fresh, unique `client_id` (`cli_<slug>_<rand>`), `client_secret` (`sec_<rand>`), `product_instance_id` (`pi_<slug>_<rand>`), `webhook_secret` (`whsec_<rand>`), and sets default `webhook_url` to its own local sink (`http://localhost:4000/api/v2/sim/webhook-sink/<projectId>`).
   - **Auto-seeds its own isolated copy of the 8 Indian Personas** (`mock_customers`, `mock_accounts`, `mock_transactions`, `mock_mf_holdings`, `EQUITIES`/`GST`/`NPS`/`INSURANCE` records) inside a single transaction so mutating a persona in Project B never touches Project A.
   - Returns the newly created project + credentials.
3. **`PATCH /api/v2/projects/:id`**: Rename project or update description.
4. **`DELETE /api/v2/projects/:id`**:
   - Rejects deleting the last remaining project (`409 CANNOT_DELETE_LAST_PROJECT`) or deleting the built-in `dev_sandbox_01` default (or allow deleting any non-active project while guaranteeing at least 1 exists).
   - Cascades cleanly across all DB tables (`ON DELETE CASCADE`) AND deletes any `./data/esign/<projectId>/` PDFs on disk.
5. **Project-Scoped Reset (`POST /api/v2/sim/reset`):**
   - MUST reset **ONLY the authenticated/active `workspace_id`** (wiping only that project's runtime consents, sessions, QRs, payments, refunds, mandates, RPD, DigiLocker, eSign rows + `./data/esign/<workspaceId>/` files, BBPS bills, API logs, webhook deliveries/sink, and re-seeding only that project's 8 personas)—never wiping other projects!
6. **Strict Query & SSE Isolation Audit:**
   - Audit **every single** `SELECT` / `UPDATE` / `DELETE` route across `aa`, `upi`, `kyc`, `bbps`, `webhooks`, `observability` (`/api/v2/logs`, `/api/v2/inspector/:id`), and `sim` routes to verify 100% of queries filter by `workspace_id = req.workspace.id`.
   - Update `GET /api/v2/stream/events?workspaceId=<id>` (or authenticated workspace) so the SSE stream **only emits events belonging to that exact `workspaceId`**.

### 1.2 Simple Postman-Like Project Switcher UI (`apps/web`)
- Replace the static `dev_sandbox_01` badge in the **Top Status Bar** with a clean **Project Switcher Dropdown**:
  - Shows active project name + subtle ID badge.
  - Dropdown lists all projects with a checkmark on the active one, plus **`+ New Project`** (opens a lightweight modal with Name input), **`Rename`**, **`Reset Current Project`**, and **`Delete`** (with confirmation).
- Store `activeProjectId` in `localStorage` and pass the active project's credentials automatically from the frontend API client (`apps/web/src/lib/api.ts`).
- **On Project Switch:**
  1. Immediately reconnect the SSE stream to the new `workspaceId`.
  2. Clear and reload the bottom **Workbench Drawer** (API Logs, Object Inspector, Webhooks, Sink) and active page data cleanly so zero stale logs from the previous project ever appear.
  3. Update Mission Control's **Connect Your App** credentials, code snippets, and **Postman/Bruno Export** links to use the newly selected project's keys.

---

## 2. Concurrency & Race-Condition Protection

Real FinTech apps and retry loops send concurrent requests within the same millisecond. Harden these three exact race conditions at the database level:

### 2.1 Dynamic QR Double-Spend Race
- In `POST /api/v2/sim/upi/pay` (when paying a `DYNAMIC` QR with a `SUCCESS` outcome):
  - Perform an **atomic conditional update** inside a transaction:
    ```sql
    UPDATE upi_qrs
    SET status = 'PAID'
    WHERE id = $1 AND workspace_id = $2 AND status = 'ACTIVE'
    RETURNING *;
    ```
  - If `0` rows are returned: inspect current status; if already `PAID`, return **`409 QR_ALREADY_PAID`**; if `EXPIRED`, return **`409 QR_EXPIRED`**. Never allow two simultaneous requests to both mint RRNs or fire two `PAYMENT_SUCCESS` webhooks on the same Dynamic QR.

### 2.2 Idempotency-Key In-Flight Race
- Update `idempotency_keys` table to add a `status` column (`'IN_FLIGHT' | 'COMPLETED'`, default `'COMPLETED'` for existing rows) and make `response_status`, `response_headers`, `response_body` nullable while `IN_FLIGHT`.
- When a mutating `POST` arrives with `Idempotency-Key`:
  1. Attempt atomic reservation:
     ```sql
     INSERT INTO idempotency_keys (workspace_id, idempotency_key, http_method, request_path, request_body_hash, status, expires_at)
     VALUES ($1, $2, $3, $4, $5, 'IN_FLIGHT', NOW() + INTERVAL '24 hours')
     ON CONFLICT (workspace_id, idempotency_key) DO NOTHING
     RETURNING *;
     ```
  2. If `0` rows returned (conflict): fetch the existing row:
     - If `request_body_hash !== incomingHash` → return **`409 IDEMPOTENCY_PAYLOAD_MISMATCH`**.
     - If `status === 'IN_FLIGHT'` → return **`409 IDEMPOTENCY_IN_PROGRESS`** (never a `500` unique-constraint crash!).
     - If `status === 'COMPLETED'` and `expires_at > NOW()` → replay cached `response_status`, headers (`x-idempotency-replayed: true`), and `response_body`.
     - If expired → atomically replace row and proceed.
  3. On handler completion (non-5xx), update the reserved row to `status = 'COMPLETED'` with cached response. If the handler throws an unhandled `5xx` error, delete the `IN_FLIGHT` row so the client can safely retry.

### 2.3 Worker Double-Dispatch Lock (Webhooks & FI Sessions)
- Prevent concurrent worker ticks or multi-instance Postgres deployments from dispatching the same webhook or processing the same FI session twice:
  - **Webhook Dispatcher Claim:** Claim due rows atomically before sending HTTP requests:
    ```sql
    UPDATE webhook_deliveries
    SET status = 'DELIVERING', updated_at = NOW()
    WHERE id IN (
      SELECT id FROM webhook_deliveries
      WHERE status IN ('PENDING', 'RETRY_SCHEDULED') AND next_retry_at <= NOW()
      ORDER BY next_retry_at ASC
      LIMIT 10
      FOR UPDATE SKIP LOCKED
    )
    RETURNING *;
    ```
  - **FI Session Worker Claim:** Same atomic claim transitioning `PENDING` → `PROCESSING` with `FOR UPDATE SKIP LOCKED` (supported natively by both PostgreSQL and PGlite!).
  - **Delayed UPI Payment & RPD Auto-Refund Workers:** Same atomic claim (`WHERE status = 'PENDING_SETTLEMENT' AND settle_after <= NOW()`) so refunds/settlements fire strictly once.

---

## 3. Disk & Database Storage Hygiene (Background Cleanup Worker)

Extend the background reaper loop (`apps/server/src/workers/engine.ts`, running every 60 seconds and also exposed via a testable helper `runStorageHygieneCleanup(db)`):
1. **eSign PDF Disk Scoping & Pruning:**
   - Store eSign files under `./data/esign/<workspaceId>/<esignId>-orig.pdf` and `-signed.pdf`.
   - When `POST /api/v2/sim/reset` runs for a workspace, delete `./data/esign/<workspaceId>/` cleanly from disk.
   - Reaper deletes PDF files for `EXPIRED` or `REJECTED` eSign requests older than 24 hours, plus any orphaned PDF files inside `./data/esign/` whose `esignId` no longer exists in `esign_requests`.
2. **Expired Token & Idempotency Pruning:**
   - `DELETE FROM auth_tokens WHERE expires_at < NOW();`
   - `DELETE FROM idempotency_keys WHERE expires_at < NOW();` (also clean stale `IN_FLIGHT` rows older than 5 minutes in case of hard process kill).
3. **Per-Project Log & Sink Retention Cap (Latest 1,000 Rows):**
   - For each workspace, prune `api_request_logs` and `webhook_sink_messages` keeping only the latest `1,000` rows ordered by `created_at DESC` / `received_at DESC`.

---

## 4. Postman & Bruno Collection Export (Active Project Pre-Populated)

### 4.1 Backend Export Endpoints (`apps/server/src/modules/observability/exports.ts`)
Both endpoints read the **active authenticated workspace** (`baseUrl`, `clientId`, `clientSecretPreview`, `productInstanceId`, `webhookSecret`) so every exported request works immediately upon import:

1. **`GET /api/v2/export/postman`** (`Content-Disposition: attachment; filename="opensetu-<workspaceId>.postman_collection.json"`):
   - Valid **Postman Collection v2.1.0** schema.
   - Includes collection-level `variable[]` pre-populated with: `baseUrl`, `clientId`, `clientSecret`, `productInstanceId`, `webhookSecret`, `vua` (`9876543210@openaa`), plus empty chain variables `consentId`, `sessionId`, `qrId`, `paymentId`, `rpdId`, `mandateId`, `esignId`, `billId`.
   - Organized cleanly into folders: **Auth & Workspace**, **Account Aggregator (AA)**, **UPI QR, Collect, Refunds & AutoPay**, **KYC, RPD, DigiLocker & eSign**, **Bharat Connect (BBPS)**, **Personas, Scenarios & Webhooks**.
   - Includes Postman `event` (`listen: "test"`) auto-save scripts on creation endpoints so chaining flows requires zero manual copy-paste:
     - `POST /api/v2/consents` → `pm.collectionVariables.set("consentId", pm.response.json().id);`
     - `POST /api/v2/sessions` → `pm.collectionVariables.set("sessionId", pm.response.json().id);`
     - `POST /api/v2/payments/qr` → `pm.collectionVariables.set("qrId", pm.response.json().id);`
     - `POST /api/v2/sim/upi/pay` → `pm.collectionVariables.set("paymentId", pm.response.json().paymentId || pm.response.json().id);`
     - `POST /api/v2/verify/reverse-penny-drop` → `pm.collectionVariables.set("rpdId", pm.response.json().id);`
     - `POST /api/v2/mandates` → `pm.collectionVariables.set("mandateId", pm.response.json().id);`
     - `POST /api/v2/bbps/bills/fetch` → `pm.collectionVariables.set("billId", pm.response.json().id);`
2. **`GET /api/v2/export/bruno`** (`Content-Disposition: attachment; filename="opensetu-<workspaceId>.bruno.json"`):
   - Valid **Bruno Collection JSON** import format (OpenCollection / Bruno JSON v1 schema importable via Bruno's *Import Collection → Bruno JSON*).
   - Includes identical folder organization, pre-populated environment/collection variables (`baseUrl`, `clientId`, `clientSecret`, `productInstanceId`), and Bruno post-response scripts (`bru.setVar("consentId", res.body.id);`, `bru.setVar("qrId", res.body.id);`, etc.).

### 4.2 OpenBridge UI Export Buttons
- Add crisp 1-click **"Download Postman"** and **"Download Bruno"** buttons next to **"Download OpenAPI"** in:
  1. **Mission Control (`/` → "Connect Your App in 60 Seconds" card)**
  2. **API Explorer (`/api-explorer` header bar)**
- Verify downloads always use the **currently selected Project's** credentials.

---

## 5. Official ReBIT / Setu Cross-Language Interop Smoke Check (Python)

Create **`scripts/verify-rebit-interop.py`** (and add `npm run test:interop` to root `package.json`) using Python's `cryptography` library (completely independent of Node.js `node:crypto`) to eliminate Node-to-Node confirmation bias:
1. Checks Python 3 + `cryptography` package availability (prints clear `pip install cryptography` instruction if missing locally).
2. Connects to a running OpenSetu instance (`OPENSETU_URL`, default `http://localhost:4000`) using Python's built-in `urllib.request` (zero `requests` dependency needed!).
3. **Tests Full `STRICT_REBIT` Handshake purely in Python:**
   - Creates a temporary isolated project (`POST /api/v2/projects`) and switches it to `STRICT_REBIT`.
   - Fetches `GET /.well-known/jwks.json` and parses OpenSetu's RSA public key `(n, e)` in Python.
   - Creates a Consent (`POST /api/v2/consents`) for `9876543210@openaa`, approves it (`OTP 123456`), and verifies the `signedConsent` RS256 JWS signature using the fetched RSA public key in Python.
   - Generates an ephemeral **X25519 keypair** (`X25519PrivateKey.generate()`) and **32-byte random Nonce** in Python, exports the public key as standard 44-byte X.509 SPKI DER Base64, and calls `POST /api/v2/sessions`.
   - Polls `GET /api/v2/sessions/:id` until `COMPLETED`, asserts plaintext `data` is omitted, extracts FIP `KeyMaterial` (`KeyValue` + `Nonce`) and `encryptedFI`.
   - Runs **independent Python Rahasya decryption**:
     - X25519 shared secret via `fiu_private_key.exchange(fip_public_key)`
     - 32-byte XOR → `salt = xored[:20]`, `iv = xored[20:32]`
     - `HKDF(algorithm=hashes.SHA256(), length=32, salt=salt, info=b"").derive(shared_secret)`
     - `AESGCM(aes_key).decrypt(iv, base64.b64decode(encryptedFI), None)` (proving exact 16-byte trailing GCM auth-tag interop!)
   - Parses decrypted JSON and validates `DEPOSIT` balance invariant in integer paise (`opening + credits - debits == closing`).
   - Cleans up the temporary project via `DELETE /api/v2/projects/:id` and exits with code `0` and a crisp summary!

---

## 6. Cross-Platform GitHub Actions CI Matrix

Create **`.github/workflows/ci.yml`** running on every `push` to `main` and every `pull_request`:
1. **Job 1 — `verify-matrix`:**
   - Strategy matrix: `os: [ubuntu-latest, macos-latest, windows-latest]`, `node-version: [22]`.
   - Steps:
     - `actions/checkout@v4`
     - `actions/setup-node@v4` (Node 22 + npm cache)
     - `npm ci` (continuously proves zero `node-gyp` / Python / C++ build failures across all 3 OSes)
     - `npm run typecheck`
     - `npm run build`
     - `npm test`
2. **Job 2 — `rebit-python-interop` (`ubuntu-latest`):**
   - Sets up Node 22 + Python 3.12 (`pip install cryptography`).
   - Runs `npm ci && npm run build`.
   - Starts the built OpenSetu server in the background, waits for `GET http://localhost:4000/health` to return `200`, runs `python scripts/verify-rebit-interop.py`, and stops the server cleanly in an `always()` step.

---

## 7. Open-Source Repo Governance, Compliance Disclaimers & Visual README Prep

1. **`LICENSE`:** Standard MIT License (`Copyright (c) 2026 OpenSetu Contributors`).
2. **`CONTRIBUTING.md`:** Clear, developer-friendly guide covering:
   - Local `git clone` setup (`npm install`, `npm run dev`, `npm test`, `npm run test:interop`)
   - Step-by-step instructions for:
     - Adding a new **Mock FIP Bank**
     - Adding a new **Indian Financial Persona** (preserving deterministic PRNG & integer paise balance invariants)
     - Adding a new **BBPS Biller**
   - Coding standards & PR checklist (zero `node-gyp`, zero external runtime URLs, Vitest coverage).
3. **`SECURITY.md`:**
   - Clear non-production boundary statement + private vulnerability disclosure contact/GitHub Security Advisories workflow.
4. **Compliance & Non-Production Disclaimer (Two Places):**
   - **Startup CLI Banner (`apps/server/src/index.ts`):** Print a crisp, boxed warning on every boot:
     > `SIMULATOR ONLY: OpenSetu is an offline developer/educational sandbox with no affiliation to RBI, ReBIT, NPCI, UIDAI, or Setu (Pine Labs). Never use with real customer PII or live financial credentials.`
   - **Top of `README.md`:** Prominent `> [!CAUTION]` / Compliance & Non-Production Disclaimer block with the exact same legal boundary.
5. **Clean `git clone`-Focused `README.md` + Visual Showcase Section:**
   - Remove any Docker or `npx` npm package instructions for this release; highlight the 60-second `git clone` → `npm install && npm run dev` quickstart and local PostgreSQL (`pgAdmin`) `.env` option.
   - Add a **Visual Tour** section referencing:
     - `docs/assets/live-demo.gif` (30-second end-to-end live flow GIF)
     - `docs/assets/mission-control.png` (Mission Control Live Topology & Quick Connect)
     - `docs/assets/workbench-inspector.png` (Workbench Drawer & Visual Object Lifecycle State Machine)
     - `docs/assets/mockpay-scanner.png` (MockPay Virtual QR Scanner & TPV Checkout)
     - `docs/assets/crypto-playground.png` (ReBIT X25519 ECDH & Detached JWS Playground)
   - Create `docs/assets/.gitkeep` and a short `docs/assets/CAPTURE_GUIDE.md` so the user can drop their screenshots & GIF straight in and see them render immediately on GitHub.

---

## 8. Phased Execution Plan (With Mandatory Human Checkpoints)

### Phase G1 — Postman-Style Multi-Project Isolation (Backend + Frontend Switcher)
**Build:**
1. Implement `/api/v2/projects` (`GET`, `POST`, `PATCH`, `DELETE`), project-scoped `POST /api/v2/sim/reset`, per-project persona seeding, full `workspace_id` isolation audit across all endpoints, and `workspaceId`-filtered SSE streaming.
2. Build the Top-Bar **Project Switcher Dropdown** (`+ New Project`, `Rename`, `Reset Current Project`, `Delete`) and wire active project context cleanly across OpenBridge, Workbench Drawer, Connect snippets, and API Explorer.
3. Write & run `apps/server/tests/09-project-isolation.test.ts` proving: creating Project B clones all 8 personas with isolated credentials, requests/consents/QRs/logs/webhooks in Project B are invisible to Project A, and resetting Project B leaves Project A untouched.

**Agent Auto-Verify:** `npm run typecheck`, `npm run build`, and `npm test` (suites `01`–`09`) pass 100%.

> **`🛑 HUMAN CHECKPOINT 1 — Multi-Project Isolation Verification`**
> STOP HERE. Start `npm run dev` on `http://localhost:4000` and guide the user to verify:
> 1. Create a new project (e.g. `"My Lending App"`) from the Top-Bar Project Switcher.
> 2. Confirm Mission Control shows brand-new API keys and an empty Workbench API Logs / Webhooks drawer.
> 3. Trigger a consent or UPI QR inside `"My Lending App"`, then switch back to `"Default Sandbox"` and verify zero logs or objects mixed between the two projects.
> 4. Click **Reset Current Project** in `"My Lending App"` and confirm `"Default Sandbox"` data remains intact.

---

### Phase G2 — Concurrency Hardening & Storage Hygiene Worker
**Build:**
1. Implement atomic Dynamic QR double-spend protection (`UPDATE upi_qrs ... WHERE status = 'ACTIVE' RETURNING *`).
2. Implement atomic `Idempotency-Key` `IN_FLIGHT` reservation (`409 IDEMPOTENCY_IN_PROGRESS` on concurrent collisions, clean rollback on unhandled `5xx`).
3. Implement `FOR UPDATE SKIP LOCKED` atomic claiming in webhook dispatcher, FI session worker, delayed UPI settlement worker, and RPD refund worker.
4. Scope eSign files to `./data/esign/<workspaceId>/` and extend the background reaper worker (`runStorageHygieneCleanup`) to prune expired/orphaned eSign PDFs, expired auth tokens & idempotency keys, and cap `api_request_logs` & `webhook_sink_messages` to latest 1,000 rows per project.
5. Write & run `apps/server/tests/10-concurrency-hygiene.test.ts`:
   - Fires 5 simultaneous `Promise.all` payments against the same Dynamic QR → asserts **exactly 1 succeeds (`200`)** and **4 deterministically fail (`409 QR_ALREADY_PAID`)**.
   - Fires simultaneous `POST` requests with the same `Idempotency-Key` → asserts zero `500` errors and consistent idempotent handling.
   - Inserts >1,050 log rows + expired tokens + orphaned eSign file on disk, runs `runStorageHygieneCleanup()`, and asserts cap enforcement (`=== 1000`) and file deletion.

**Agent Auto-Verify:** `npm run typecheck` and `npm test` (suites `01`–`10`) pass 100%.

---

### Phase G3 — Postman & Bruno Collection Exports + Python ReBIT Interop Smoke Check
**Build:**
1. Implement `GET /api/v2/export/postman` (v2.1 JSON with pre-populated active project variables & auto-saving `pm.collectionVariables.set(...)` test scripts) and `GET /api/v2/export/bruno` (Bruno JSON with `bru.setVar(...)` scripts).
2. Add 1-click **"Download Postman"** and **"Download Bruno"** buttons in Mission Control and API Explorer.
3. Add export schema assertions to tests (`apps/server/tests/06-dx-compatibility-inspector.test.ts` or `11-exports.test.ts`).
4. Create `scripts/verify-rebit-interop.py` + `npm run test:interop` script and verify it end-to-end against a running local OpenSetu server (if Python + `cryptography` are installed locally, run it directly and report output).

**Agent Auto-Verify:** `npm run typecheck`, `npm run build`, `npm test` (all suites green), and run `scripts/verify-rebit-interop.py` if Python `cryptography` is present.

> **`🛑 HUMAN CHECKPOINT 2 — Postman/Bruno Export & Python ReBIT Interop Test`**
> STOP HERE. Guide the user to test:
> 1. Click **"Download Postman"** (or **"Download Bruno"**) from Mission Control for a custom project, import it into Postman/Bruno, and run `Create Consent` → `Get Consent` to verify `consentId` auto-saves and project credentials work out of the box.
> 2. Run `python scripts/verify-rebit-interop.py` (with `pip install cryptography` if not installed) against running `http://localhost:4000` to watch independent Python X25519 + AES-GCM decryption & RS256 JWS verification pass live.

---

### Phase G4 — Cross-Platform GitHub Actions CI & Open-Source Repo Governance
**Build:**
1. Create `.github/workflows/ci.yml` (`ubuntu-latest`, `macos-latest`, `windows-latest` Node 22 matrix + `rebit-python-interop` job).
2. Create `LICENSE` (MIT), `CONTRIBUTING.md`, `SECURITY.md`.
3. Add the **Compliance & Non-Production Disclaimer** to both the CLI startup banner (`apps/server/src/index.ts`) and top of `README.md`.
4. Clean up `README.md` (remove Docker / npm CLI references, keep crisp `git clone` quickstart + local PostgreSQL/pgAdmin guide + Visual Tour image/GIF slots) and create `docs/assets/.gitkeep` + `docs/assets/CAPTURE_GUIDE.md`.
5. Run final `npm run typecheck`, `npm run build`, and `npm test`.

> **`🛑 HUMAN CHECKPOINT 3 — Final Pre-Publish Check & Visual Asset Capture`**
> STOP HERE. Provide the user with the final pre-GitHub checklist:
> 1. Confirm the Compliance Disclaimer prints cleanly on `npm run dev` startup.
> 2. Capture the 4 dark-mode screenshots (`mission-control.png`, `workbench-inspector.png`, `mockpay-scanner.png`, `crypto-playground.png`) and 30-second flow GIF (`live-demo.gif`) into `docs/assets/` using `docs/assets/CAPTURE_GUIDE.md`.
> 3. Do a quick Airplane Mode check in Chrome DevTools (`0` external requests) and push to GitHub to watch the 3-OS GitHub Actions CI matrix turn green!