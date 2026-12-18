import { z } from 'zod';

const BigIntStringSchema = z.string().regex(/^-?\d+$/, 'Must be an integer string (paise)');
const NonNegBigIntStringSchema = z.string().regex(/^\d+$/, 'Must be a non-negative integer string (paise)');

export const SnapshotFipStatusSchema = z.object({
  id: z.string().min(1),
  status: z.enum(['ONLINE', 'DEGRADED', 'OFFLINE']),
  simulatedLatencyMs: z.number().int().min(0).default(400),
});

export const SnapshotTransactionSchema = z.object({
  id: z.string().optional(),
  txnId: z.string().min(1),
  referenceRrn: z.string().min(1),
  type: z.enum(['CREDIT', 'DEBIT']),
  mode: z.enum(['UPI', 'NEFT', 'IMPS', 'ATM', 'CARD', 'ACH', 'INTEREST', 'FT', 'OTHERS']),
  amountPaise: NonNegBigIntStringSchema,
  balanceAfterPaise: BigIntStringSchema,
  narration: z.string(),
  valueDate: z.string().min(1),
  txnTimestamp: z.string().min(1),
});

export const SnapshotMfHoldingSchema = z.object({
  id: z.string().optional(),
  amc: z.string(),
  registrar: z.string(),
  schemeCode: z.string(),
  isin: z.string(),
  amfiCode: z.string(),
  schemeName: z.string(),
  schemeCategory: z.string(),
  closingUnits: z.string(),
  nav: z.string(),
  costValuePaise: BigIntStringSchema,
  currentValuePaise: BigIntStringSchema,
  navDate: z.string(),
});

export const SnapshotEquityHoldingSchema = z.object({
  id: z.string().optional(),
  symbol: z.string(),
  companyName: z.string(),
  isin: z.string(),
  exchange: z.string().default('NSE'),
  units: z.number().int(),
  avgBuyPricePaise: BigIntStringSchema,
  ltpPaise: BigIntStringSchema,
  currentValuePaise: BigIntStringSchema,
});

export const SnapshotEquityTxnSchema = z.object({
  id: z.string().optional(),
  orderId: z.string(),
  symbol: z.string(),
  isin: z.string(),
  exchange: z.string().default('NSE'),
  txnType: z.string(),
  units: z.number().int(),
  pricePaise: BigIntStringSchema,
  brokeragePaise: BigIntStringSchema.default('0'),
  sttPaise: BigIntStringSchema.default('0'),
  txnTimestamp: z.string(),
});

export const SnapshotGstReturnSchema = z.object({
  id: z.string().optional(),
  returnType: z.string(),
  returnPeriod: z.string(),
  filingDate: z.string(),
  dueDate: z.string(),
  filedOnTime: z.boolean().default(true),
  taxableValuePaise: BigIntStringSchema,
  igstPaise: BigIntStringSchema.default('0'),
  cgstPaise: BigIntStringSchema.default('0'),
  sgstPaise: BigIntStringSchema.default('0'),
  itcClaimedPaise: BigIntStringSchema.default('0'),
  payloadJson: z.record(z.unknown()).default({}),
});

export const SnapshotInsurancePolicySchema = z.object({
  id: z.string().optional(),
  policyNumber: z.string(),
  insurerName: z.string(),
  policyType: z.string(),
  sumAssuredPaise: BigIntStringSchema,
  annualPremiumPaise: BigIntStringSchema,
  renewalDate: z.string(),
  nomineeName: z.string(),
  taxSection: z.string(),
});

export const SnapshotAccountSchema = z.object({
  id: z.string().optional(),
  fipId: z.string().min(1),
  fiType: z.enum([
    'DEPOSIT',
    'TERM_DEPOSIT',
    'RECURRING_DEPOSIT',
    'MUTUAL_FUNDS',
    'EQUITIES',
    'GST',
    'NPS',
    'INSURANCE_POLICIES',
  ]),
  accType: z.string().min(1),
  linkRefNumber: z.string().min(1),
  maskedAccNumber: z.string().min(1),
  ifscCode: z.string().nullable().optional(),
  branch: z.string().nullable().optional(),
  openingBalancePaise: BigIntStringSchema.default('0'),
  currentBalancePaise: BigIntStringSchema.default('0'),
  metadataJson: z.record(z.unknown()).default({}),
  transactions: z.array(SnapshotTransactionSchema).default([]),
  mfHoldings: z.array(SnapshotMfHoldingSchema).default([]),
  equityHoldings: z.array(SnapshotEquityHoldingSchema).default([]),
  equityTxns: z.array(SnapshotEquityTxnSchema).default([]),
  gstReturns: z.array(SnapshotGstReturnSchema).default([]),
  insurancePolicies: z.array(SnapshotInsurancePolicySchema).default([]),
});

export const SnapshotCustomerSchema = z.object({
  id: z.string().optional(),
  vua: z.string().min(1),
  mobile: z.string().min(1),
  fullName: z.string().min(1),
  dob: z.string().min(1),
  email: z.string().min(1),
  pan: z.string().min(1),
  address: z.string().min(1),
  personaTag: z.string().min(1),
  primaryVpa: z.string().nullable().optional(),
  dnaProfileJson: z.record(z.unknown()).nullable().optional(),
});

export const SnapshotBureauOverrideSchema = z.object({
  score: z.number().int().min(-1).max(900),
  scoreBand: z.string().optional(),
  tradelines: z.array(z.record(z.unknown())).default([]),
  enquiries: z.array(z.record(z.unknown())).default([]),
});

export const SnapshotPersonaSchema = z.object({
  customer: SnapshotCustomerSchema,
  accounts: z.array(SnapshotAccountSchema).default([]),
  bureauOverride: SnapshotBureauOverrideSchema.optional(),
});

export const SnapshotConsentSchema = z.object({
  id: z.string().min(1),
  consentHandle: z.string().min(1),
  consentId: z.string().nullable().optional(),
  vua: z.string().min(1),
  status: z.string().min(1),
  fetchType: z.string().min(1),
  consentMode: z.string().min(1),
  fiTypes: z.array(z.string()),
  purposeJson: z.record(z.unknown()),
  dataRangeFrom: z.string(),
  dataRangeTo: z.string(),
  consentStart: z.string(),
  consentExpiry: z.string(),
  redirectUrl: z.string().nullable().optional(),
  webhookUrl: z.string().nullable().optional(),
  linkedAccountIds: z.array(z.string()).default([]),
  artefactJson: z.record(z.unknown()).nullable().optional(),
  signedConsentJws: z.string().nullable().optional(),
  useCount: z.number().int().default(0),
  traceId: z.string().min(1),
});

export const SnapshotUpiQrSchema = z.object({
  id: z.string().min(1),
  qrType: z.enum(['DYNAMIC', 'STATIC']),
  status: z.string().min(1),
  merchantRefId: z.string().nullable().optional(),
  payeeVpa: z.string().min(1),
  payeeName: z.string().min(1),
  amountPaise: BigIntStringSchema.nullable().optional(),
  minAmountPaise: BigIntStringSchema.nullable().optional(),
  note: z.string().nullable().optional(),
  mcc: z.string().default('5999'),
  upiUri: z.string().min(1),
  tpvAccountNumber: z.string().nullable().optional(),
  tpvIfsc: z.string().nullable().optional(),
  expiresAt: z.string().nullable().optional(),
});

export const SnapshotUpiMandateSchema = z.object({
  id: z.string().min(1),
  status: z.string().min(1),
  vpa: z.string().min(1),
  maxAmountPaise: NonNegBigIntStringSchema,
  frequency: z.string().min(1),
  startDate: z.string().min(1),
  endDate: z.string().min(1),
  lastPreDebitNotifiedAt: z.string().nullable().optional(),
});

export const SnapshotEnachMandateSchema = z.object({
  id: z.string().min(1),
  umrn: z.string().nullable().optional(),
  status: z.string().min(1),
  authMode: z.string().min(1),
  customerName: z.string().min(1),
  customerEmail: z.string().nullable().optional(),
  customerMobile: z.string().min(1),
  bankCode: z.string().min(1),
  ifscCode: z.string().min(1),
  accountNumber: z.string().min(1),
  accountType: z.string().default('SAVINGS'),
  amountType: z.string().default('MAXIMUM'),
  maxAmountPaise: NonNegBigIntStringSchema,
  frequency: z.string().min(1),
  categoryCode: z.string().default('L001'),
  startDate: z.string().min(1),
  endDate: z.string().min(1),
  redirectUrl: z.string().nullable().optional(),
});

export const SnapshotPayoutContactSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  email: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  contactType: z.string().default('vendor'),
  referenceId: z.string().nullable().optional(),
  active: z.boolean().default(true),
});

export const SnapshotPayoutFundAccountSchema = z.object({
  id: z.string().min(1),
  contactId: z.string().min(1),
  accountType: z.enum(['bank_account', 'vpa']),
  bankAccountName: z.string().nullable().optional(),
  bankAccountNumber: z.string().nullable().optional(),
  bankIfsc: z.string().nullable().optional(),
  vpaAddress: z.string().nullable().optional(),
  active: z.boolean().default(true),
});

export const TrestleSnapshotV1Schema = z.object({
  schemaVersion: z.literal('trestle.snapshot.v1'),
  exportedAt: z.string().min(1),
  projectMeta: z.object({
    name: z.string().min(1),
    cryptoMode: z.enum(['PLAIN_SANDBOX', 'STRICT_REBIT']).default('PLAIN_SANDBOX'),
    qrScanMode: z.enum(['STANDARD_UPI', 'LAN_WEB_SCAN']).default('STANDARD_UPI'),
    latencyMs: z.number().int().min(0).max(10000).default(0),
    chaosRate: z.number().min(0).max(1).default(0),
    fastForwardPreDebit: z.boolean().default(true),
    worldMode: z.enum(['CONNECTED', 'CLASSIC_STUB']).default('CONNECTED'),
    virtualNow: z.string().optional(),
  }),
  fipStatuses: z.array(SnapshotFipStatusSchema).default([]),
  payoutAccount: z
    .object({
      balancePaise: NonNegBigIntStringSchema.default('100000000'),
      reservedPaise: NonNegBigIntStringSchema.default('0'),
    })
    .default({ balancePaise: '100000000', reservedPaise: '0' }),
  personas: z.array(SnapshotPersonaSchema).default([]),
  consents: z.array(SnapshotConsentSchema).default([]),
  upiQrs: z.array(SnapshotUpiQrSchema).default([]),
  upiMandates: z.array(SnapshotUpiMandateSchema).default([]),
  enachMandates: z.array(SnapshotEnachMandateSchema).default([]),
  payoutContacts: z.array(SnapshotPayoutContactSchema).default([]),
  payoutFundAccounts: z.array(SnapshotPayoutFundAccountSchema).default([]),
});

export type TrestleSnapshotV1 = z.infer<typeof TrestleSnapshotV1Schema>;
