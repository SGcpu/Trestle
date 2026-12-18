import {
  pgTable,
  text,
  jsonb,
  timestamp,
  integer,
  numeric,
  boolean,
  bigint,
  date,
  primaryKey,
  unique,
  index,
} from 'drizzle-orm/pg-core';

export const systemKeys = pgTable('system_keys', {
  kid: text('kid').primaryKey(),
  alg: text('alg').notNull(),
  publicJwk: jsonb('public_jwk').$type<Record<string, unknown>>().notNull(),
  privatePem: text('private_pem').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const workspaces = pgTable('workspaces', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description'),
  clientId: text('client_id').notNull().unique(),
  clientSecretHash: text('client_secret_hash').notNull(),
  clientSecretPreview: text('client_secret_preview').notNull(),
  productInstanceId: text('product_instance_id').notNull().unique(),
  webhookUrl: text('webhook_url'),
  webhookSecret: text('webhook_secret').notNull(),
  clientJwksJson: jsonb('client_jwks_json').$type<Record<string, unknown> | null>(),
  cryptoMode: text('crypto_mode').notNull().default('PLAIN_SANDBOX'),
  qrScanMode: text('qr_scan_mode').notNull().default('STANDARD_UPI'),
  latencyMs: integer('latency_ms').notNull().default(0),
  chaosRate: numeric('chaos_rate', { precision: 5, scale: 4 }).notNull().default('0'),
  fastForwardPreDebit: boolean('fast_forward_pre_debit').notNull().default(true),
  worldMode: text('world_mode').notNull().default('CONNECTED'),
  virtualNow: timestamp('virtual_now', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const authTokens = pgTable('auth_tokens', {
  tokenHash: text('token_hash').primaryKey(),
  workspaceId: text('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    idempotencyKey: text('idempotency_key').notNull(),
    httpMethod: text('http_method').notNull(),
    requestPath: text('request_path').notNull(),
    requestBodyHash: text('request_body_hash').notNull(),
    status: text('status').notNull().default('COMPLETED'),
    responseStatus: integer('response_status'),
    responseHeaders: jsonb('response_headers').$type<Record<string, string>>(),
    responseBody: text('response_body'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.workspaceId, table.idempotencyKey] })],
);

export const fipInstitutions = pgTable('fip_institutions', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  fipType: text('fip_type').notNull(),
  status: text('status').notNull().default('ONLINE'),
  simulatedLatencyMs: integer('simulated_latency_ms').notNull().default(400),
});

export const mockCustomers = pgTable(
  'mock_customers',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    vua: text('vua').notNull(),
    mobile: text('mobile').notNull(),
    fullName: text('full_name').notNull(),
    dob: text('dob').notNull(),
    email: text('email').notNull(),
    pan: text('pan').notNull(),
    address: text('address').notNull(),
    personaTag: text('persona_tag').notNull(),
    primaryVpa: text('primary_vpa'),
    dnaProfileJson: jsonb('dna_profile_json').$type<Record<string, unknown> | null>(),
  },
  (table) => [unique('mock_customers_ws_vua_uniq').on(table.workspaceId, table.vua)],
);

export const mockAccounts = pgTable('mock_accounts', {
  id: text('id').primaryKey(),
  customerId: text('customer_id')
    .notNull()
    .references(() => mockCustomers.id, { onDelete: 'cascade' }),
  fipId: text('fip_id')
    .notNull()
    .references(() => fipInstitutions.id),
  fiType: text('fi_type').notNull(),
  accType: text('acc_type').notNull(),
  linkRefNumber: text('link_ref_number').notNull().unique(),
  maskedAccNumber: text('masked_acc_number').notNull(),
  ifscCode: text('ifsc_code'),
  branch: text('branch'),
  openingBalancePaise: bigint('opening_balance_paise', { mode: 'bigint' }).notNull().default(0n),
  currentBalancePaise: bigint('current_balance_paise', { mode: 'bigint' }).notNull().default(0n),
  metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const mockTransactions = pgTable(
  'mock_transactions',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id')
      .notNull()
      .references(() => mockAccounts.id, { onDelete: 'cascade' }),
    txnId: text('txn_id').notNull(),
    referenceRrn: text('reference_rrn').notNull(),
    type: text('type').notNull(),
    mode: text('mode').notNull(),
    amountPaise: bigint('amount_paise', { mode: 'bigint' }).notNull(),
    balanceAfterPaise: bigint('balance_after_paise', { mode: 'bigint' }).notNull(),
    narration: text('narration').notNull(),
    valueDate: date('value_date').notNull(),
    txnTimestamp: timestamp('txn_timestamp', { withTimezone: true }).notNull(),
  },
  (table) => [index('idx_mock_txns_acc_time').on(table.accountId, table.txnTimestamp)],
);

export const mockMfHoldings = pgTable('mock_mf_holdings', {
  id: text('id').primaryKey(),
  accountId: text('account_id')
    .notNull()
    .references(() => mockAccounts.id, { onDelete: 'cascade' }),
  amc: text('amc').notNull(),
  registrar: text('registrar').notNull(),
  schemeCode: text('scheme_code').notNull(),
  isin: text('isin').notNull(),
  amfiCode: text('amfi_code').notNull(),
  schemeName: text('scheme_name').notNull(),
  schemeCategory: text('scheme_category').notNull(),
  closingUnits: numeric('closing_units', { precision: 14, scale: 4 }).notNull(),
  nav: numeric('nav', { precision: 12, scale: 4 }).notNull(),
  costValuePaise: bigint('cost_value_paise', { mode: 'bigint' }).notNull(),
  currentValuePaise: bigint('current_value_paise', { mode: 'bigint' }).notNull(),
  navDate: date('nav_date').notNull(),
});

export const mockEquityHoldings = pgTable('mock_equity_holdings', {
  id: text('id').primaryKey(),
  accountId: text('account_id')
    .notNull()
    .references(() => mockAccounts.id, { onDelete: 'cascade' }),
  symbol: text('symbol').notNull(),
  companyName: text('company_name').notNull(),
  isin: text('isin').notNull(),
  exchange: text('exchange').notNull().default('NSE'),
  units: integer('units').notNull(),
  avgBuyPricePaise: bigint('avg_buy_price_paise', { mode: 'bigint' }).notNull(),
  ltpPaise: bigint('ltp_paise', { mode: 'bigint' }).notNull(),
  currentValuePaise: bigint('current_value_paise', { mode: 'bigint' }).notNull(),
});

export const mockEquityTxns = pgTable('mock_equity_txns', {
  id: text('id').primaryKey(),
  accountId: text('account_id')
    .notNull()
    .references(() => mockAccounts.id, { onDelete: 'cascade' }),
  orderId: text('order_id').notNull(),
  symbol: text('symbol').notNull(),
  isin: text('isin').notNull(),
  exchange: text('exchange').notNull().default('NSE'),
  txnType: text('txn_type').notNull(), // BUY | SELL | DIVIDEND
  units: integer('units').notNull(),
  pricePaise: bigint('price_paise', { mode: 'bigint' }).notNull(),
  brokeragePaise: bigint('brokerage_paise', { mode: 'bigint' }).notNull().default(0n),
  sttPaise: bigint('stt_paise', { mode: 'bigint' }).notNull().default(0n),
  txnTimestamp: timestamp('txn_timestamp', { withTimezone: true }).notNull(),
});

export const mockGstReturns = pgTable('mock_gst_returns', {
  id: text('id').primaryKey(),
  accountId: text('account_id')
    .notNull()
    .references(() => mockAccounts.id, { onDelete: 'cascade' }),
  returnType: text('return_type').notNull(), // GSTR1 | GSTR3B
  returnPeriod: text('return_period').notNull(), // e.g. 2026-01
  filingDate: date('filing_date').notNull(),
  dueDate: date('due_date').notNull(),
  filedOnTime: boolean('filed_on_time').notNull().default(true),
  taxableValuePaise: bigint('taxable_value_paise', { mode: 'bigint' }).notNull(),
  igstPaise: bigint('igst_paise', { mode: 'bigint' }).notNull().default(0n),
  cgstPaise: bigint('cgst_paise', { mode: 'bigint' }).notNull().default(0n),
  sgstPaise: bigint('sgst_paise', { mode: 'bigint' }).notNull().default(0n),
  itcClaimedPaise: bigint('itc_claimed_paise', { mode: 'bigint' }).notNull().default(0n),
  payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().notNull().default({}),
});

export const mockInsurancePolicies = pgTable('mock_insurance_policies', {
  id: text('id').primaryKey(),
  accountId: text('account_id')
    .notNull()
    .references(() => mockAccounts.id, { onDelete: 'cascade' }),
  policyNumber: text('policy_number').notNull(),
  insurerName: text('insurer_name').notNull(),
  policyType: text('policy_type').notNull(), // TERM_LIFE | HEALTH
  sumAssuredPaise: bigint('sum_assured_paise', { mode: 'bigint' }).notNull(),
  annualPremiumPaise: bigint('annual_premium_paise', { mode: 'bigint' }).notNull(),
  renewalDate: date('renewal_date').notNull(),
  nomineeName: text('nominee_name').notNull(),
  taxSection: text('tax_section').notNull(), // 80C | 80D
});

export const consents = pgTable('consents', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  consentHandle: text('consent_handle').notNull().unique(),
  consentId: text('consent_id').unique(),
  vua: text('vua').notNull(),
  status: text('status').notNull().default('PENDING'),
  fetchType: text('fetch_type').notNull(),
  consentMode: text('consent_mode').notNull(),
  fiTypes: jsonb('fi_types').$type<string[]>().notNull(),
  purposeJson: jsonb('purpose_json').$type<Record<string, unknown>>().notNull(),
  dataRangeFrom: timestamp('data_range_from', { withTimezone: true }).notNull(),
  dataRangeTo: timestamp('data_range_to', { withTimezone: true }).notNull(),
  consentStart: timestamp('consent_start', { withTimezone: true }).notNull(),
  consentExpiry: timestamp('consent_expiry', { withTimezone: true }).notNull(),
  redirectUrl: text('redirect_url'),
  webhookUrl: text('webhook_url'),
  linkedAccountIds: jsonb('linked_account_ids').$type<string[]>().notNull().default([]),
  artefactJson: jsonb('artefact_json').$type<Record<string, unknown> | null>(),
  signedConsentJws: text('signed_consent_jws'),
  useCount: integer('use_count').notNull().default(0),
  traceId: text('trace_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const fiSessions = pgTable('fi_sessions', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  consentId: text('consent_id')
    .notNull()
    .references(() => consents.id, { onDelete: 'cascade' }),
  status: text('status').notNull().default('PENDING'),
  cryptoMode: text('crypto_mode').notNull(),
  dataRangeFrom: timestamp('data_range_from', { withTimezone: true }).notNull(),
  dataRangeTo: timestamp('data_range_to', { withTimezone: true }).notNull(),
  fiuKeyMaterial: jsonb('fiu_key_material').$type<Record<string, unknown> | null>(),
  fipKeyMaterial: jsonb('fip_key_material').$type<Record<string, unknown> | null>(),
  payloadJson: jsonb('payload_json').$type<Record<string, unknown> | null>(),
  cryptoDebugTrace: jsonb('crypto_debug_trace').$type<Record<string, unknown> | null>(),
  errorCode: text('error_code'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
});

export const upiQrs = pgTable(
  'upi_qrs',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    qrType: text('qr_type').notNull(),
    status: text('status').notNull().default('ACTIVE'),
    merchantRefId: text('merchant_ref_id'),
    payeeVpa: text('payee_vpa').notNull(),
    payeeName: text('payee_name').notNull(),
    amountPaise: bigint('amount_paise', { mode: 'bigint' }),
    minAmountPaise: bigint('min_amount_paise', { mode: 'bigint' }),
    note: text('note'),
    mcc: text('mcc').notNull().default('5999'),
    upiUri: text('upi_uri').notNull(),
    tpvAccountNumber: text('tpv_account_number'),
    tpvIfsc: text('tpv_ifsc'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [unique('upi_qrs_ws_mref_uniq').on(table.workspaceId, table.merchantRefId)],
);

export const upiPayments = pgTable('upi_payments', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  qrId: text('qr_id').references(() => upiQrs.id, { onDelete: 'cascade' }),
  status: text('status').notNull().default('CREATED'),
  amountPaise: bigint('amount_paise', { mode: 'bigint' }).notNull(),
  payerVpa: text('payer_vpa'),
  payerAccountNumber: text('payer_account_number'),
  payerIfsc: text('payer_ifsc'),
  rrn: text('rrn').unique(),
  failureCode: text('failure_code'),
  failureReason: text('failure_reason'),
  settleAfter: timestamp('settle_after', { withTimezone: true }),
  settledAt: timestamp('settled_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const upiMandates = pgTable('upi_mandates', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  status: text('status').notNull().default('CREATED'),
  vpa: text('vpa').notNull(),
  maxAmountPaise: bigint('max_amount_paise', { mode: 'bigint' }).notNull(),
  frequency: text('frequency').notNull(),
  startDate: date('start_date').notNull(),
  endDate: date('end_date').notNull(),
  lastPreDebitNotifiedAt: timestamp('last_pre_debit_notified_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const upiMandateExecutions = pgTable('upi_mandate_executions', {
  id: text('id').primaryKey(),
  mandateId: text('mandate_id')
    .notNull()
    .references(() => upiMandates.id, { onDelete: 'cascade' }),
  amountPaise: bigint('amount_paise', { mode: 'bigint' }).notNull(),
  status: text('status').notNull(),
  rrn: text('rrn'),
  failureCode: text('failure_code'),
  executedAt: timestamp('executed_at', { withTimezone: true }).notNull().defaultNow(),
});

export const ifscDirectory = pgTable('ifsc_directory', {
  ifscCode: text('ifsc_code').primaryKey(),
  bankName: text('bank_name').notNull(),
  branch: text('branch').notNull(),
  city: text('city').notNull(),
  state: text('state').notNull(),
  micr: text('micr'),
});

export const esignRequests = pgTable('esign_requests', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  status: text('status').notNull().default('INITIATED'),
  signerName: text('signer_name').notNull(),
  signerEmail: text('signer_email'),
  redirectUrl: text('redirect_url'),
  sourcePdfPath: text('source_pdf_path').notNull(),
  signedPdfPath: text('signed_pdf_path'),
  documentSha256: text('document_sha256').notNull(),
  auditCertificateId: text('audit_certificate_id'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const bbpsBillers = pgTable('bbps_billers', {
  billerId: text('biller_id').primaryKey(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  customerParamsSchema: jsonb('customer_params_schema')
    .$type<Record<string, unknown>>()
    .notNull(),
});

export const bbpsBills = pgTable('bbps_bills', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  billerId: text('biller_id')
    .notNull()
    .references(() => bbpsBillers.billerId),
  consumerNumber: text('consumer_number').notNull(),
  billNumber: text('bill_number').notNull(),
  customerName: text('customer_name').notNull(),
  amountPaise: bigint('amount_paise', { mode: 'bigint' }).notNull(),
  dueDate: date('due_date').notNull(),
  status: text('status').notNull().default('FETCHED'),
  npciRefId: text('npci_ref_id').unique(),
  paidAt: timestamp('paid_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const webhookDeliveries = pgTable(
  'webhook_deliveries',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    eventId: text('event_id').notNull(),
    eventType: text('event_type').notNull(),
    targetUrl: text('target_url').notNull(),
    payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().notNull(),
    signature: text('signature').notNull(),
    status: text('status').notNull().default('PENDING'),
    attemptCount: integer('attempt_count').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(4),
    nextRetryAt: timestamp('next_retry_at', { withTimezone: true }).notNull().defaultNow(),
    lastHttpStatus: integer('last_http_status'),
    lastResponseBody: text('last_response_body'),
    lastLatencyMs: integer('last_latency_ms'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_webhooks_pending').on(table.status, table.nextRetryAt)],
);

export const webhookSinkMessages = pgTable('webhook_sink_messages', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  eventId: text('event_id'),
  eventType: text('event_type'),
  headersJson: jsonb('headers_json').$type<Record<string, string>>().notNull(),
  bodyText: text('body_text').notNull(),
  signatureValid: boolean('signature_valid').notNull(),
  receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
});

export const apiRequestLogs = pgTable(
  'api_request_logs',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id').notNull(),
    traceId: text('trace_id').notNull(),
    method: text('method').notNull(),
    path: text('path').notNull(),
    queryJson: jsonb('query_json').$type<Record<string, unknown>>().notNull().default({}),
    statusCode: integer('status_code').notNull(),
    latencyMs: integer('latency_ms').notNull(),
    requestHeadersJson: jsonb('request_headers_json').$type<Record<string, string>>().notNull().default({}),
    requestBodyText: text('request_body_text'),
    responseBodyText: text('response_body_text'),
    resourceId: text('resource_id'),
    source: text('source').notNull().default('EXTERNAL_APP'),
    errorCode: text('error_code'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_api_logs_ws_time').on(table.workspaceId, table.createdAt)],
);

export const reversePennyDrops = pgTable('reverse_penny_drops', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  status: text('status').notNull().default('CREATED'),
  payeeVpa: text('payee_vpa').notNull(),
  amountPaise: bigint('amount_paise', { mode: 'bigint' }).notNull().default(100n),
  expectedName: text('expected_name'),
  upiUri: text('upi_uri').notNull(),
  shortUrl: text('short_url').notNull(),
  verifiedAccountNumber: text('verified_account_number'),
  verifiedIfsc: text('verified_ifsc'),
  verifiedAccountHolderName: text('verified_account_holder_name'),
  verifiedPayerVpa: text('verified_payer_vpa'),
  nameMatchScore: integer('name_match_score'),
  paymentUtr: text('payment_utr'),
  refundUtr: text('refund_utr'),
  refundAfter: timestamp('refund_after', { withTimezone: true }),
  redirectUrl: text('redirect_url'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const digilockerRequests = pgTable('digilocker_requests', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  status: text('status').notNull().default('INITIATED'),
  requestedDocs: jsonb('requested_docs').$type<string[]>().notNull(),
  redirectUrl: text('redirect_url'),
  documentsJson: jsonb('documents_json').$type<Record<string, unknown> | null>(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const upiCollects = pgTable('upi_collects', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  status: text('status').notNull().default('PENDING'),
  payerVpa: text('payer_vpa').notNull(),
  amountPaise: bigint('amount_paise', { mode: 'bigint' }).notNull(),
  merchantRefId: text('merchant_ref_id'),
  note: text('note'),
  rrn: text('rrn'),
  failureCode: text('failure_code'),
  paymentId: text('payment_id'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const upiRefunds = pgTable('upi_refunds', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  paymentId: text('payment_id')
    .notNull()
    .references(() => upiPayments.id, { onDelete: 'cascade' }),
  amountPaise: bigint('amount_paise', { mode: 'bigint' }).notNull(),
  reason: text('reason'),
  status: text('status').notNull().default('PROCESSED'),
  refundUtr: text('refund_utr').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const payoutTreasuryAccounts = pgTable('payout_treasury_accounts', {
  workspaceId: text('workspace_id')
    .primaryKey()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  accountNumber: text('account_number').notNull(),
  ifscCode: text('ifsc_code').notNull().default('TRST0000001'),
  balancePaise: bigint('balance_paise', { mode: 'bigint' }).notNull().default(100000000n),
  reservedPaise: bigint('reserved_paise', { mode: 'bigint' }).notNull().default(0n),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const payoutContacts = pgTable('payout_contacts', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  email: text('email'),
  phone: text('phone'),
  contactType: text('contact_type').notNull().default('vendor'),
  referenceId: text('reference_id'),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const payoutFundAccounts = pgTable('payout_fund_accounts', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  contactId: text('contact_id')
    .notNull()
    .references(() => payoutContacts.id, { onDelete: 'cascade' }),
  accountType: text('account_type').notNull(),
  bankAccountName: text('bank_account_name'),
  bankAccountNumber: text('bank_account_number'),
  bankIfsc: text('bank_ifsc'),
  vpaAddress: text('vpa_address'),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const payouts = pgTable(
  'payouts',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    fundAccountId: text('fund_account_id')
      .notNull()
      .references(() => payoutFundAccounts.id),
    referenceId: text('reference_id'),
    mode: text('mode').notNull(),
    purpose: text('purpose').notNull().default('payout'),
    amountPaise: bigint('amount_paise', { mode: 'bigint' }).notNull(),
    feePaise: bigint('fee_paise', { mode: 'bigint' }).notNull().default(0n),
    status: text('status').notNull(),
    queueReason: text('queue_reason'),
    utr: text('utr').unique(),
    failureReason: text('failure_reason'),
    reversalReason: text('reversal_reason'),
    narration: text('narration'),
    processAfter: timestamp('process_after', { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    reversedAt: timestamp('reversed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('payouts_ws_ref_uniq').on(table.workspaceId, table.referenceId),
    index('idx_payouts_worker').on(table.status, table.processAfter),
  ],
);

export const enachMandates = pgTable('enach_mandates', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  umrn: text('umrn').unique(),
  status: text('status').notNull().default('INITIATED'),
  authMode: text('auth_mode').notNull(),
  customerName: text('customer_name').notNull(),
  customerEmail: text('customer_email'),
  customerMobile: text('customer_mobile').notNull(),
  bankCode: text('bank_code').notNull(),
  ifscCode: text('ifsc_code').notNull(),
  accountNumber: text('account_number').notNull(),
  accountType: text('account_type').notNull().default('SAVINGS'),
  amountType: text('amount_type').notNull().default('MAXIMUM'),
  maxAmountPaise: bigint('max_amount_paise', { mode: 'bigint' }).notNull(),
  frequency: text('frequency').notNull(),
  categoryCode: text('category_code').notNull().default('L001'),
  startDate: date('start_date').notNull(),
  endDate: date('end_date').notNull(),
  redirectUrl: text('redirect_url'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const enachPresentments = pgTable('enach_presentments', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  batchId: text('batch_id').notNull(),
  mandateId: text('mandate_id')
    .notNull()
    .references(() => enachMandates.id, { onDelete: 'cascade' }),
  umrn: text('umrn').notNull(),
  amountPaise: bigint('amount_paise', { mode: 'bigint' }).notNull(),
  presentmentDate: date('presentment_date').notNull(),
  status: text('status').notNull(),
  npciCode: text('npci_code'),
  npciCategory: text('npci_category'),
  npciReason: text('npci_reason'),
  utr: text('utr').unique(),
  settledAt: timestamp('settled_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const bureauProfiles = pgTable(
  'bureau_profiles',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    pan: text('pan').notNull(),
    vua: text('vua'),
    fullName: text('full_name').notNull(),
    score: integer('score').notNull(),
    scoreBand: text('score_band').notNull(),
    tradelinesJson: jsonb('tradelines_json').$type<Array<Record<string, unknown>>>().notNull(),
    enquiriesJson: jsonb('enquiries_json').$type<Array<Record<string, unknown>>>().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [unique('bureau_profiles_ws_pan_uniq').on(table.workspaceId, table.pan)],
);

export const bureauPullLogs = pgTable('bureau_pull_logs', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  bureauProvider: text('bureau_provider').notNull(),
  pan: text('pan').notNull(),
  score: integer('score').notNull(),
  consentPurpose: text('consent_purpose').notNull(),
  consentTimestamp: timestamp('consent_timestamp', { withTimezone: true }).notNull(),
  responseJson: jsonb('response_json').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const entityIdentifiers = pgTable(
  'entity_identifiers',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    customerId: text('customer_id')
      .notNull()
      .references(() => mockCustomers.id, { onDelete: 'cascade' }),
    accountId: text('account_id').references(() => mockAccounts.id, { onDelete: 'set null' }),
    identifierType: text('identifier_type').notNull(),
    normalizedValue: text('normalized_value').notNull(),
    isPrimary: boolean('is_primary').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique('entity_id_ws_type_val_uniq').on(
      table.workspaceId,
      table.identifierType,
      table.normalizedValue,
    ),
    index('idx_entity_id_lookup').on(
      table.workspaceId,
      table.identifierType,
      table.normalizedValue,
    ),
    index('idx_entity_id_customer').on(table.workspaceId, table.customerId),
  ],
);

export const clearingTransfers = pgTable(
  'clearing_transfers',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    rail: text('rail').notNull(),
    utr: text('utr').notNull(),
    sourceType: text('source_type').notNull(),
    sourceAccountId: text('source_account_id').references(() => mockAccounts.id, {
      onDelete: 'set null',
    }),
    destType: text('dest_type').notNull(),
    destAccountId: text('dest_account_id').references(() => mockAccounts.id, {
      onDelete: 'set null',
    }),
    amountPaise: bigint('amount_paise', { mode: 'bigint' }).notNull(),
    feePaise: bigint('fee_paise', { mode: 'bigint' }).notNull().default(0n),
    status: text('status').notNull(),
    failureCode: text('failure_code'),
    failureReason: text('failure_reason'),
    narration: text('narration').notNull(),
    relatedObjectId: text('related_object_id'),
    effectiveAt: timestamp('effective_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_clearing_workspace_time').on(table.workspaceId, table.effectiveAt)],
);

export const worldCausalEvents = pgTable(
  'world_causal_events',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    customerId: text('customer_id').references(() => mockCustomers.id, { onDelete: 'cascade' }),
    triggerEvent: text('trigger_event').notNull(),
    sourceObjectId: text('source_object_id'),
    sideEffectsJson: jsonb('side_effects_json')
      .$type<Array<{ target: string; action: string; summary: string; delta?: string }>>()
      .notNull()
      .default([]),
    effectiveAt: timestamp('effective_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_world_causal_customer').on(
      table.workspaceId,
      table.customerId,
      table.effectiveAt,
    ),
  ],
);
