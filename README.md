<div align="center">
  <img src="docs/assets/logo-tra.png" alt="Trestle Logo" width="112" />
  <h1>Trestle</h1>
  <p>
    <strong>100% Offline, Self-Hosted Indian FinTech Infrastructure Simulator</strong>
  </p>
  <p>
    Account Aggregator (ReBIT v2.0) &bull; NPCI UPI &bull; Money-Out Payouts &bull; NPCI eNACH &bull; Credit Bureau &bull; KYC / eSign &bull; BBPS
  </p>
  <p>
    <a href="#60-second-quickstart">Quickstart</a> &bull;
    <a href="#visual-tour">Visual Tour</a> &bull;
    <a href="#connect-your-app--setu-compatibility">Setu Compatibility</a> &bull;
    <a href="#8-seeded-indian-financial-personas">Personas</a> &bull;
    <a href="#magic-test-inputs--scenarios">Magic Inputs</a> &bull;
    <a href="LICENSE">Apache 2.0</a>
  </p>
</div>

> [!CAUTION]
> **SIMULATOR ONLY:** Trestle is an offline developer/educational sandbox with no affiliation to RBI, ReBIT, NPCI, UIDAI, or Setu (Pine Labs). Never use with real customer PII or live financial credentials.

---

## Why Trestle?

Trestle gives Indian FinTech developers a **zero-gate, single-origin (`http://localhost:4000`)** local sandbox that mirrors real protocol flows—without waiting on sandbox approvals, external network calls, or native C++ build tools.

- **Zero native compilation (`node-gyp`-free):** Powered by `@electric-sql/pglite` (pure WASM PostgreSQL), Node `node:crypto`, `jose`, `qrcode`, `jsqr`, `pngjs`, and `pdf-lib`.
- **100% offline runtime:** Bundled `@fontsource/inter`, `@fontsource/jetbrains-mono`, and `lucide-react`. Works in Airplane Mode.
- **Full-stack single origin on Port `4000`:** REST APIs, OpenBridge Developer Console (`/`), Hosted AA Consent (`/consent/:id`), MockPay (`/sim/upi/*`), Reverse Penny Drop (`/sim/upi/rpd/:id`), Mock DigiLocker (`/sim/digilocker/:id`), Mock eSign (`/sim/esign/:id`), and Hosted NPCI ONMAGS eNACH (`/sim/enach/:id`).
- **Multi-project isolation, Snapshots & exports:** Isolated workspaces (`x-trestle-workspace-id`), exportable/importable `trestle.snapshot.v1` CI/CD fixtures (`--seed` / `TRESTLE_SEED_FILE`), per-workspace chaos/latency sliders, HAR 1.2 inspector capture, and CSV/JSON/Postman/Bruno exports.

---

## 60-Second Quickstart

```bash
git clone https://github.com/SGcpu/Trestle.git
cd Trestle
npm install
npm run dev
```

Open **`http://localhost:4000`** for OpenBridge Mission Control.

<details>
<summary><strong>Default Sandbox Credentials (<code>dev_sandbox_01</code>)</strong></summary>

| Header / Field | Value |
| :--- | :--- |
| **Base URL** | `http://localhost:4000` |
| **`x-client-id`** | `cli_trestle_dev_01` |
| **`x-client-secret`** | `sec_trestle_dev_secret_01` |
| **`x-product-instance-id`** | `pi_trestle_dev_01` |
| **`webhookSecret` (HMAC-SHA256)** | `whsec_trestle_dev_01` |
| **Sandbox OTP (AA / DigiLocker / eSign)** | `123456` |

</details>

---

## Visual Tour

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>OpenBridge Mission Control</strong><br />
      <sub>Workspace credentials, quick-start SDK downloads, and 100% offline status.</sub>
      <br /><br />
      <img src="docs/assets/mission-control.png" alt="OpenBridge Mission Control" />
    </td>
    <td width="50%" valign="top">
      <strong>Interactive Workbench &amp; HTTP Inspector</strong><br />
      <sub>Live AA, UPI, KYC/eSign, and BBPS flows with JWS/HMAC payload inspection.</sub>
      <br /><br />
      <img src="docs/assets/workbench-inspector.png" alt="Workbench Inspector" />
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>MockPay &amp; Virtual UPI Scanner</strong><br />
      <sub>Dynamic QR PNG generation, QR image upload (<code>jsqr</code>), and UPI Collect inbox.</sub>
      <br /><br />
      <img src="docs/assets/mockpay-scanner.png" alt="MockPay Scanner" />
    </td>
    <td width="50%" valign="top">
      <strong>ReBIT Crypto Playground</strong><br />
      <sub>Live X25519 ECDH + HKDF-SHA256 + AES-256-GCM decryptor &amp; detached JWS verifier.</sub>
      <br /><br />
      <img src="docs/assets/crypto-playground.png" alt="ReBIT Crypto Playground" />
    </td>
  </tr>
</table>

---

## Connect Your App & Setu Compatibility

Includes drop-in compatibility aliases for Setu-style AA & Data Gateway routes so you can test locally and swap to production providers with a single `BASE_URL` change.

Trestle exposes Setu-compatible route aliases (`/consents`, `/sessions`, `/api/verify/pan`, `/api/verify/ban`, `/api/verify/ban/reverse`), an auto-generated **OpenAPI 3.1** spec, and downloadable zero-dependency Starter SDKs:

| Endpoint | Output |
| :--- | :--- |
| `GET /openapi.json` | Auto-generated OpenAPI 3.1 specification |
| `GET /api/v2/sdk/typescript` | Zero-dependency `trestle-client.ts` |
| `GET /api/v2/sdk/python` | Zero-dependency `trestle_client.py` |
| `GET /api/v2/sdk/env` | Ready-to-use `.env.trestle` |

---

## 8 Seeded Indian Financial Personas

Every persona comes with deterministic 12-month ledgers and integer `BIGINT` paise accounting:

| VUA | Name | Profile &amp; FI Types |
| :--- | :--- | :--- |
| `9876543210@openaa` | **Aarav Deshmukh** | Salaried Tech (`DEPOSIT`, `TERM_DEPOSIT`, `MUTUAL_FUNDS`, `EQUITIES`, `NPS`) |
| `9876500001@openaa` | **Priya Nair** | MSME / Freelance Studio (`DEPOSIT`, `GST` with 12 months `GSTR1`/`GSTR3B`) |
| `9876500002@openaa` | **Rohan Kulkarni** | High-Risk / Over-Leveraged (`DEPOSIT` >62% FOIR, bounced ACH EMIs) |
| `9876500003@openaa` | **Meera Joshi** | New-to-Bank / Empty (`DEPOSIT` ₹500.00 balance, 0 txns) |
| `9876500004@openaa` | **Vikram Yadav** | Gig Economy (`DEPOSIT` daily payouts, `RECURRING_DEPOSIT`) |
| `9876500005@openaa` | **Ananya Singhania** | HNI Multi-Asset (`DEPOSIT`, `TERM_DEPOSIT`, `EQUITIES`, `MUTUAL_FUNDS`, `NPS`, `INSURANCE_POLICIES`) |
| `9876500006@openaa` | **Karan Verma** | Fraud / Mule Pattern (`DEPOSIT` dormancy + rapid split-debit bursts) |
| `9876500007@openaa` | **Suresh Kulkarni** | Retiree / Pensioner (`DEPOSIT`, Senior `TERM_DEPOSIT`, `INSURANCE_POLICIES`) |

---

## Magic Test Inputs & Scenarios

| Rail / Endpoint | Magic Input | Simulated Outcome |
| :--- | :--- | :--- |
| **PAN** (`POST /api/v2/verify/pan`) | `...0000[A-Z]` / `ABCDE9999F` | `INVALID_OR_DEACTIVATED` / `VALID` (`"VIKRAMADITYA SHARMA"`, low `nameMatchScore`) |
| **Penny-Drop** (`POST /api/v2/verify/bank-account`) | Account ending `0000` / `9999` | `ACCOUNT_CLOSED` / `504 BENE_BANK_TIMEOUT` |
| **Reverse Penny Drop** (`POST /api/v2/verify/reverse-penny-drop`) | Checkout at `/sim/upi/rpd/:id` | ₹1.00 `VERIFIED` → automatic ₹1.00 `REFUNDED` after 1.5s |
| **VPA** (`POST /api/v2/verify/vpa`) | `invalid@*` / `merchant@openupi` | `INVALID_VPA` / `VALID` (`isMerchant: true`) |
| **UPI Collect &amp; Refunds** | `POST /api/v2/payments/collect` &amp; `/:id/refund` | Approve/decline in `/sim/upi/scanner`; partial/full `BIGINT` refunds &amp; `/api/v2/settlements` |
| **BBPS** (`POST /api/v2/bbps/bills/fetch` &amp; `/pay`) | Consumer ending `000` / `999` / `888` | `404 NO_OUTSTANDING_BILL` / `503 BILLER_UNAVAILABLE` / `422 BBPS_PAYMENT_FAILED` |
| **Money-Out Payouts** (`POST /api/v2/payouts`) | Account ending `0000` / `7777` (or `fail@` / `reverse@`) | `FAILED` (`BENEFICIARY_ACCOUNT_CLOSED`) / `PROCESSED` → `REVERSED` after 3s (with atomic treasury refund) |
| **NPCI eNACH** (`POST /api/v2/enach/presentments`) | Account ending `0404` / `0606` / `6868` or `simulateCode` | `04` (`CAPACITY_RETURN`), `06`/`61` (`INTENT_RETURN`), `68` (`ACCOUNT_STATUS_RETURN`), `21`/`26`/`28`/`29` (`TECHNICAL_REJECT`) |
| **Credit Bureau** (`POST /api/v2/bureau/report`) | PAN `*0000*` / `*5555*` / 8 persona PANs | `-1` (`NTC`) / `540` (`090` DPD) / deterministic persona scores (`782`, `744`, `595`, `-1`, `818`, `612`, `765`) |
| **State Snapshots** (`GET /api/v2/snapshots/export`) | `--seed ./trestle-seed.json` or `TRESTLE_SEED_FILE` | Deterministic `trestle.snapshot.v1` boot &amp; `POST /api/v2/snapshots/import?mode=replace\|new_project` |
| **Reset State** (`POST /api/v2/sim/reset`) | Any active workspace | Wipes &amp; deterministically re-seeds only the active project |

---

## Living Financial World Engine

Trestle runs in **Connected World Mode** (`worldMode: "CONNECTED"`, default) so every rail reads from and mutates one shared, causally consistent financial graph:

- **Unified Identity Graph (`entity_identifiers`):** PAN, Mobile, VUA, VPA (`aarav@openupi`), Bank Account+IFSC, GSTIN, and PRAN resolve to the same live customer while preserving all Tier-1 magic fault inputs.
- **Double-Entry `ClearingHouse`:** UPI QR payments, refunds, payouts, eNACH presentments, penny-drops, and BBPS bill payments check real balances (organically failing with `U30` or `04`) and post atomic `BIGINT` paise ledger entries with matching UTRs.
- **Causal Propagation DAG & Weighted Credit Scoring:** Loan disbursal payouts append active Bureau tradelines; eNACH bounces post ₹590 `ACH RTN CHG` fees, escalate DPD (`000 -> 030`), and drop Credit Scores; underwriting pulls append hard enquiries.
- **Financial DNA Persona Synthesizer & Virtual Time-Warp Clock:** Generate custom constraint-solved personas via `POST /api/v2/world/personas/synthesize` (or the **Synthesize Custom Persona** drawer in `/personas`) and fast-forward time (`+1d / +7d / +1m`) from the Top Status Bar clock to trigger salaries, eNACH EMIs, MF SIPs, and Bureau rollovers.

---

## PostgreSQL / pgAdmin Mode (Optional)

By default Trestle persists to `./data/trestle-pg` via PGlite. To connect to an external PostgreSQL 16 instance:

```bash
DATABASE_URL=postgres://postgres:postgres@localhost:5432/trestle npm run dev
```

## Verification & Tests

```bash
npm run typecheck
npm run build
npm test
```

---

## Contributing, Security & License

- **Contributing:** See [CONTRIBUTING.md](CONTRIBUTING.md) for adding new Mock FIPs, deterministic Personas, or BBPS Billers.
- **Security:** See [SECURITY.md](SECURITY.md) for non-production boundaries and private vulnerability reporting.
- **License:** Released under the [Apache License 2.0](LICENSE).
