export const CRYPTO_MODES = ['PLAIN_SANDBOX', 'STRICT_REBIT'] as const;
export type CryptoMode = (typeof CRYPTO_MODES)[number];

export const QR_SCAN_MODES = ['STANDARD_UPI', 'LAN_WEB_SCAN'] as const;
export type QrScanMode = (typeof QR_SCAN_MODES)[number];

export const FI_TYPES = [
  'DEPOSIT',
  'TERM_DEPOSIT',
  'RECURRING_DEPOSIT',
  'MUTUAL_FUNDS',
  'EQUITIES',
  'GST',
  'NPS',
  'INSURANCE_POLICIES',
] as const;
export type FiType = (typeof FI_TYPES)[number];

export const CONSENT_STATUSES = [
  'PENDING',
  'ACTIVE',
  'PAUSED',
  'REJECTED',
  'REVOKED',
  'EXPIRED',
] as const;
export type ConsentStatus = (typeof CONSENT_STATUSES)[number];

export const FETCH_TYPES = ['ONETIME', 'PERIODIC'] as const;
export type FetchType = (typeof FETCH_TYPES)[number];

export const CONSENT_MODES = ['VIEW', 'STORE', 'QUERY', 'STREAM'] as const;
export type ConsentMode = (typeof CONSENT_MODES)[number];

export const FI_SESSION_STATUSES = [
  'PENDING',
  'PROCESSING',
  'COMPLETED',
  'PARTIAL',
  'FAILED',
  'EXPIRED',
] as const;
export type FiSessionStatus = (typeof FI_SESSION_STATUSES)[number];

export const FIP_STATUSES = ['ONLINE', 'DEGRADED', 'OFFLINE'] as const;
export type FipStatus = (typeof FIP_STATUSES)[number];

export const TXN_TYPES = ['CREDIT', 'DEBIT'] as const;
export type TxnType = (typeof TXN_TYPES)[number];

export const TXN_MODES = [
  'UPI',
  'NEFT',
  'IMPS',
  'ATM',
  'CARD',
  'ACH',
  'INTEREST',
  'FT',
  'OTHERS',
] as const;
export type TxnMode = (typeof TXN_MODES)[number];

export const UPI_FAILURE_CODES = ['U30', 'ZM', 'BT', 'Z6', 'TPV_ERROR'] as const;
export type UpiFailureCode = (typeof UPI_FAILURE_CODES)[number];

export const MANDATE_FREQUENCIES = ['MONTHLY', 'WEEKLY', 'ON_PRESENTMENT'] as const;
export type MandateFrequency = (typeof MANDATE_FREQUENCIES)[number];

export const BBPS_CATEGORIES = [
  'ELECTRICITY',
  'BROADBAND',
  'LOAN_REPAYMENT',
  'FASTAG',
  'WATER',
] as const;
export type BbpsCategory = (typeof BBPS_CATEGORIES)[number];

export const SEEDED_MCC_CODES = [
  { code: '5812', description: 'Eating Places and Restaurants' },
  { code: '5814', description: 'Fast Food Restaurants' },
  { code: '5411', description: 'Grocery Stores, Supermarkets' },
  { code: '5311', description: 'Department Stores' },
  { code: '5541', description: 'Service Stations' },
  { code: '4900', description: 'Utilities - Electric, Gas, Water' },
  { code: '5999', description: 'Miscellaneous and Specialty Retail' },
  { code: '6211', description: 'Security Brokers/Dealers' },
  { code: '7372', description: 'Computer Programming, Data Processing' },
  { code: '8299', description: 'Schools and Educational Services' },
] as const;
