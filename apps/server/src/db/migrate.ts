import type { DbConnection } from './client.js';

const MIGRATION_SQL = `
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
  status TEXT NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('IN_FLIGHT', 'COMPLETED')),
  response_status INTEGER,
  response_headers JSONB,
  response_body TEXT,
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
  fi_type TEXT NOT NULL CHECK (fi_type IN ('DEPOSIT', 'TERM_DEPOSIT', 'RECURRING_DEPOSIT', 'MUTUAL_FUNDS', 'EQUITIES', 'GST', 'NPS', 'INSURANCE_POLICIES')),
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
  qr_id TEXT REFERENCES upi_qrs(id) ON DELETE CASCADE,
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

CREATE TABLE IF NOT EXISTS api_request_logs (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  trace_id TEXT NOT NULL,
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  query_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  status_code INTEGER NOT NULL,
  latency_ms INTEGER NOT NULL,
  request_headers_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  request_body_text TEXT,
  response_body_text TEXT,
  resource_id TEXT,
  source TEXT NOT NULL DEFAULT 'EXTERNAL_APP',
  error_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_api_logs_ws_time ON api_request_logs (workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS reverse_penny_drops (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'CREATED' CHECK (status IN ('CREATED', 'PAID', 'VERIFIED', 'REFUNDED', 'FAILED', 'EXPIRED')),
  payee_vpa TEXT NOT NULL,
  amount_paise BIGINT NOT NULL DEFAULT 100,
  expected_name TEXT,
  upi_uri TEXT NOT NULL,
  short_url TEXT NOT NULL,
  verified_account_number TEXT,
  verified_ifsc TEXT,
  verified_account_holder_name TEXT,
  verified_payer_vpa TEXT,
  name_match_score INTEGER,
  payment_utr TEXT,
  refund_utr TEXT,
  refund_after TIMESTAMPTZ,
  redirect_url TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS digilocker_requests (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'INITIATED' CHECK (status IN ('INITIATED', 'APPROVED', 'REJECTED', 'EXPIRED')),
  requested_docs JSONB NOT NULL,
  redirect_url TEXT,
  documents_json JSONB,
  expires_at TIMESTAMPTZ NOT NULL,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS upi_collects (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PAID', 'DECLINED', 'EXPIRED')),
  payer_vpa TEXT NOT NULL,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  merchant_ref_id TEXT,
  note TEXT,
  rrn TEXT,
  failure_code TEXT,
  payment_id TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS upi_refunds (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  payment_id TEXT NOT NULL REFERENCES upi_payments(id) ON DELETE CASCADE,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'PROCESSED' CHECK (status IN ('PROCESSED', 'FAILED')),
  refund_utr TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mock_equity_holdings (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES mock_accounts(id) ON DELETE CASCADE,
  symbol TEXT NOT NULL,
  company_name TEXT NOT NULL,
  isin TEXT NOT NULL,
  exchange TEXT NOT NULL DEFAULT 'NSE',
  units INTEGER NOT NULL,
  avg_buy_price_paise BIGINT NOT NULL,
  ltp_paise BIGINT NOT NULL,
  current_value_paise BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS mock_equity_txns (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES mock_accounts(id) ON DELETE CASCADE,
  order_id TEXT NOT NULL,
  symbol TEXT NOT NULL,
  isin TEXT NOT NULL,
  exchange TEXT NOT NULL DEFAULT 'NSE',
  txn_type TEXT NOT NULL CHECK (txn_type IN ('BUY', 'SELL', 'DIVIDEND')),
  units INTEGER NOT NULL,
  price_paise BIGINT NOT NULL,
  brokerage_paise BIGINT NOT NULL DEFAULT 0,
  stt_paise BIGINT NOT NULL DEFAULT 0,
  txn_timestamp TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS mock_gst_returns (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES mock_accounts(id) ON DELETE CASCADE,
  return_type TEXT NOT NULL CHECK (return_type IN ('GSTR1', 'GSTR3B')),
  return_period TEXT NOT NULL,
  filing_date DATE NOT NULL,
  due_date DATE NOT NULL,
  filed_on_time BOOLEAN NOT NULL DEFAULT TRUE,
  taxable_value_paise BIGINT NOT NULL,
  igst_paise BIGINT NOT NULL DEFAULT 0,
  cgst_paise BIGINT NOT NULL DEFAULT 0,
  sgst_paise BIGINT NOT NULL DEFAULT 0,
  itc_claimed_paise BIGINT NOT NULL DEFAULT 0,
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS mock_insurance_policies (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES mock_accounts(id) ON DELETE CASCADE,
  policy_number TEXT NOT NULL,
  insurer_name TEXT NOT NULL,
  policy_type TEXT NOT NULL CHECK (policy_type IN ('TERM_LIFE', 'HEALTH')),
  sum_assured_paise BIGINT NOT NULL,
  annual_premium_paise BIGINT NOT NULL,
  renewal_date DATE NOT NULL,
  nominee_name TEXT NOT NULL,
  tax_section TEXT NOT NULL
);

ALTER TABLE upi_payments ALTER COLUMN qr_id DROP NOT NULL;
ALTER TABLE mock_accounts DROP CONSTRAINT IF EXISTS mock_accounts_fi_type_check;
ALTER TABLE mock_accounts ADD CONSTRAINT mock_accounts_fi_type_check CHECK (fi_type IN ('DEPOSIT', 'TERM_DEPOSIT', 'RECURRING_DEPOSIT', 'MUTUAL_FUNDS', 'EQUITIES', 'GST', 'NPS', 'INSURANCE_POLICIES'));
ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE idempotency_keys ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'COMPLETED';
ALTER TABLE idempotency_keys ALTER COLUMN response_status DROP NOT NULL;
ALTER TABLE idempotency_keys ALTER COLUMN response_headers DROP NOT NULL;
ALTER TABLE idempotency_keys ALTER COLUMN response_body DROP NOT NULL;

CREATE TABLE IF NOT EXISTS payout_treasury_accounts (
  workspace_id TEXT PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  account_number TEXT NOT NULL,
  ifsc_code TEXT NOT NULL DEFAULT 'TRST0000001',
  balance_paise BIGINT NOT NULL DEFAULT 100000000 CHECK (balance_paise >= 0),
  reserved_paise BIGINT NOT NULL DEFAULT 0 CHECK (reserved_paise >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payout_contacts (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  contact_type TEXT NOT NULL DEFAULT 'vendor' CHECK (contact_type IN ('vendor', 'customer', 'employee', 'driver', 'borrower')),
  reference_id TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payout_fund_accounts (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  contact_id TEXT NOT NULL REFERENCES payout_contacts(id) ON DELETE CASCADE,
  account_type TEXT NOT NULL CHECK (account_type IN ('bank_account', 'vpa')),
  bank_account_name TEXT,
  bank_account_number TEXT,
  bank_ifsc TEXT,
  vpa_address TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payouts (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  fund_account_id TEXT NOT NULL REFERENCES payout_fund_accounts(id),
  reference_id TEXT,
  mode TEXT NOT NULL CHECK (mode IN ('IMPS', 'NEFT', 'RTGS', 'UPI')),
  purpose TEXT NOT NULL DEFAULT 'payout' CHECK (purpose IN ('payout', 'loan_disbursal', 'vendor_settlement', 'salary', 'refund', 'cashback')),
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  fee_paise BIGINT NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('QUEUED', 'PROCESSING', 'PROCESSED', 'REVERSED', 'FAILED', 'CANCELLED')),
  queue_reason TEXT,
  utr TEXT UNIQUE,
  failure_reason TEXT,
  reversal_reason TEXT,
  narration TEXT,
  process_after TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ,
  reversed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (workspace_id, reference_id)
);
CREATE INDEX IF NOT EXISTS idx_payouts_worker ON payouts (status, process_after);

CREATE TABLE IF NOT EXISTS enach_mandates (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  umrn TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'INITIATED' CHECK (status IN ('INITIATED', 'ACTIVE', 'SUSPENDED', 'REJECTED', 'CANCELLED', 'EXPIRED')),
  auth_mode TEXT NOT NULL CHECK (auth_mode IN ('NETBANKING', 'DEBIT_CARD', 'ESIGN_SANDBOX', 'PHYSICAL_NACH')),
  customer_name TEXT NOT NULL,
  customer_email TEXT,
  customer_mobile TEXT NOT NULL,
  bank_code TEXT NOT NULL,
  ifsc_code TEXT NOT NULL,
  account_number TEXT NOT NULL,
  account_type TEXT NOT NULL DEFAULT 'SAVINGS' CHECK (account_type IN ('SAVINGS', 'CURRENT')),
  amount_type TEXT NOT NULL DEFAULT 'MAXIMUM' CHECK (amount_type IN ('FIXED', 'MAXIMUM')),
  max_amount_paise BIGINT NOT NULL CHECK (max_amount_paise > 0 AND max_amount_paise <= 1000000000),
  frequency TEXT NOT NULL CHECK (frequency IN ('MONTHLY', 'QUARTERLY', 'YEARLY', 'AS_PRESENTED')),
  category_code TEXT NOT NULL DEFAULT 'L001',
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  redirect_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS enach_presentments (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  batch_id TEXT NOT NULL,
  mandate_id TEXT NOT NULL REFERENCES enach_mandates(id) ON DELETE CASCADE,
  umrn TEXT NOT NULL,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  presentment_date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('SCHEDULED', 'SUBMITTED', 'SETTLED', 'RETURNED', 'REJECTED')),
  npci_code TEXT,
  npci_category TEXT CHECK (npci_category IN ('TECHNICAL_REJECT', 'CAPACITY_RETURN', 'INTENT_RETURN', 'ACCOUNT_STATUS_RETURN')),
  npci_reason TEXT,
  utr TEXT UNIQUE,
  settled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bureau_profiles (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  pan TEXT NOT NULL,
  vua TEXT,
  full_name TEXT NOT NULL,
  score INTEGER NOT NULL,
  score_band TEXT NOT NULL,
  tradelines_json JSONB NOT NULL,
  enquiries_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (workspace_id, pan)
);

CREATE TABLE IF NOT EXISTS bureau_pull_logs (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  bureau_provider TEXT NOT NULL CHECK (bureau_provider IN ('CIBIL', 'EXPERIAN', 'CRIF')),
  pan TEXT NOT NULL,
  score INTEGER NOT NULL,
  consent_purpose TEXT NOT NULL,
  consent_timestamp TIMESTAMPTZ NOT NULL,
  response_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE workspaces
  ADD COLUMN IF NOT EXISTS world_mode TEXT NOT NULL DEFAULT 'CONNECTED' CHECK (world_mode IN ('CONNECTED', 'CLASSIC_STUB')),
  ADD COLUMN IF NOT EXISTS virtual_now TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE mock_customers
  ADD COLUMN IF NOT EXISTS primary_vpa TEXT,
  ADD COLUMN IF NOT EXISTS dna_profile_json JSONB;

CREATE TABLE IF NOT EXISTS entity_identifiers (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  customer_id TEXT NOT NULL REFERENCES mock_customers(id) ON DELETE CASCADE,
  account_id TEXT REFERENCES mock_accounts(id) ON DELETE SET NULL,
  identifier_type TEXT NOT NULL CHECK (
    identifier_type IN ('PAN', 'MOBILE', 'VUA', 'VPA', 'ACCOUNT_IFSC', 'GSTIN', 'PRAN')
  ),
  normalized_value TEXT NOT NULL,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (workspace_id, identifier_type, normalized_value)
);
CREATE INDEX IF NOT EXISTS idx_entity_id_lookup
  ON entity_identifiers (workspace_id, identifier_type, normalized_value);
CREATE INDEX IF NOT EXISTS idx_entity_id_customer
  ON entity_identifiers (workspace_id, customer_id);

CREATE TABLE IF NOT EXISTS clearing_transfers (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  rail TEXT NOT NULL CHECK (rail IN ('UPI', 'IMPS', 'NEFT', 'RTGS', 'ENACH', 'BBPS', 'PENNY_DROP', 'RPD', 'REFUND', 'SALARY', 'SIP', 'FEE')),
  utr TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('MOCK_ACCOUNT', 'TREASURY', 'EXTERNAL_WORLD')),
  source_account_id TEXT REFERENCES mock_accounts(id) ON DELETE SET NULL,
  dest_type TEXT NOT NULL CHECK (dest_type IN ('MOCK_ACCOUNT', 'TREASURY', 'EXTERNAL_WORLD')),
  dest_account_id TEXT REFERENCES mock_accounts(id) ON DELETE SET NULL,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  fee_paise BIGINT NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('CLEARED', 'FAILED', 'REVERSED')),
  failure_code TEXT,
  failure_reason TEXT,
  narration TEXT NOT NULL,
  related_object_id TEXT,
  effective_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_clearing_workspace_time
  ON clearing_transfers (workspace_id, effective_at DESC);

CREATE TABLE IF NOT EXISTS world_causal_events (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  customer_id TEXT REFERENCES mock_customers(id) ON DELETE CASCADE,
  trigger_event TEXT NOT NULL,
  source_object_id TEXT,
  side_effects_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  effective_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_world_causal_customer
  ON world_causal_events (workspace_id, customer_id, effective_at DESC);
`;

export async function runMigrations(conn: DbConnection): Promise<void> {
  await conn.execRawSql(MIGRATION_SQL);
}
