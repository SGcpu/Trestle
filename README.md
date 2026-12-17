# OpenSetu

**100% Offline, Self-Hosted Indian FinTech Infrastructure Simulator** inspired by Setu (Pine Labs), ReBIT Account Aggregator v2.0, NPCI UPI, Data Gateway KYC/eSign/DigiLocker, and Bharat Connect (BBPS).

- **Zero native C++ compilation (`node-gyp`-free):** Powered by `@electric-sql/pglite` (pure WASM PostgreSQL), Node `node:crypto`, `jose`, `qrcode`, `jsqr`, `pngjs`, and `pdf-lib`.
- **100% offline runtime:** Bundled `@fontsource/inter`, `@fontsource/jetbrains-mono`, and `lucide-react`. Zero external HTTP calls.
- **Single-origin on Port `4000`:** REST APIs, OpenBridge Developer Console (`/`), Hosted AA Consent (`/consent/:id`), MockPay (`/sim/upi/*`), Reverse Penny Drop (`/sim/upi/rpd/:id`), Mock DigiLocker (`/sim/digilocker/:id`), and Mock eSign (`/sim/esign/:id`).

---

## 60-Second Quickstart

```bash
npm install
npm run dev
```

Open **`http://localhost:4000`** for OpenBridge Mission Control.

### Default Sandbox Credentials (`dev_sandbox_01`)

| Header / Field | Value |
| :--- | :--- |
| Base URL | `http://localhost:4000` |
| `x-client-id` | `cli_opensetu_dev_01` |
| `x-client-secret` | `sec_opensetu_dev_secret_01` |
| `x-product-instance-id` | `pi_opensetu_dev_01` |
| `webhookSecret` (HMAC-SHA256) | `whsec_opensetu_dev_01` |
| Sandbox OTP (AA / DigiLocker / eSign) | `123456` |

---

## Connect Your App & Setu Compatibility

OpenSetu exposes Setu-compatible route aliases (`/consents`, `/sessions`, `/api/verify/pan`, `/api/verify/ban`, `/api/verify/ban/reverse`), an auto-generated **OpenAPI 3.1** spec, and downloadable zero-dependency Starter SDKs:

- `GET http://localhost:4000/openapi.json`
- `GET http://localhost:4000/api/v2/sdk/typescript` (`opensetu-client.ts`)
- `GET http://localhost:4000/api/v2/sdk/python` (`opensetu_client.py`)
- `GET http://localhost:4000/api/v2/sdk/env` (`.env.opensetu`)

---

## 8 Seeded Indian Financial Personas (12-Month Deterministic Ledgers)

| VUA | Name | Profile & FI Types |
| :--- | :--- | :--- |
| `9876543210@openaa` | Aarav Deshmukh | Salaried Tech (`DEPOSIT`, `TERM_DEPOSIT`, `MUTUAL_FUNDS`, `EQUITIES`, `NPS`) |
| `9876500001@openaa` | Priya Nair | MSME / Freelance Studio (`DEPOSIT`, `GST` with 12 months `GSTR1`/`GSTR3B`) |
| `9876500002@openaa` | Rohan Kulkarni | High-Risk / Over-Leveraged (`DEPOSIT` >62% FOIR, bounced ACH EMIs) |
| `9876500003@openaa` | Meera Joshi | New-to-Bank / Empty (`DEPOSIT` ₹500.00 balance, 0 txns) |
| `9876500004@openaa` | Vikram Yadav | Gig Economy (`DEPOSIT` daily payouts, `RECURRING_DEPOSIT`) |
| `9876500005@openaa` | Ananya Singhania | HNI Multi-Asset (`DEPOSIT`, `TERM_DEPOSIT`, `EQUITIES`, `MUTUAL_FUNDS`, `NPS`, `INSURANCE_POLICIES`) |
| `9876500006@openaa` | Karan Verma | Fraud / Mule Pattern (`DEPOSIT` dormancy + rapid split-debit bursts) |
| `9876500007@openaa` | Suresh Kulkarni | Retiree / Pensioner (`DEPOSIT`, Senior `TERM_DEPOSIT`, `INSURANCE_POLICIES`) |

---

## Magic Test Inputs & Scenarios

- **PAN (`POST /api/v2/verify/pan`):** `...0000[A-Z]` → `INVALID_OR_DEACTIVATED`; `ABCDE9999F` → `VALID` with `"VIKRAMADITYA SHARMA"` (low `nameMatchScore`).
- **Penny-Drop (`POST /api/v2/verify/bank-account`):** Account ending `0000` → `ACCOUNT_CLOSED`; `9999` → `504 BENE_BANK_TIMEOUT`.
- **Reverse Penny Drop (`POST /api/v2/verify/reverse-penny-drop`):** ₹1.00 UPI checkout at `/sim/upi/rpd/:id` → `VERIFIED` → automatic ₹1.00 refund (`REFUNDED`) after 1.5s.
- **VPA (`POST /api/v2/verify/vpa`):** `invalid@*` → `INVALID_VPA`; `merchant@openupi` → `VALID` (`isMerchant: true`).
- **UPI Collect & Refunds:** `POST /api/v2/payments/collect` (approve/decline in `/sim/upi/scanner`), `POST /api/v2/payments/:id/refund` (partial/full with `BIGINT` guard), `GET /api/v2/settlements`.
- **BBPS (`POST /api/v2/bbps/bills/fetch` & `/pay`):** Consumer ending `000` → `404 NO_OUTSTANDING_BILL`; `999` → `503 BILLER_UNAVAILABLE`; `888` → `422 BBPS_PAYMENT_FAILED`.
- **Reset State:** `POST /api/v2/sim/reset` wipes and deterministically re-seeds the entire database.

---

## PostgreSQL / pgAdmin Mode (Optional)

By default OpenSetu persists to `./data/opensetu-pg` via PGlite. To connect to an external PostgreSQL 16 instance:

```bash
DATABASE_URL=postgres://postgres:postgres@localhost:5432/opensetu npm run dev
```
