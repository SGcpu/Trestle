import { z } from 'zod';
import {
  CRYPTO_MODES,
  QR_SCAN_MODES,
  FI_TYPES,
  FETCH_TYPES,
  CONSENT_MODES,
  MANDATE_FREQUENCIES,
  UPI_FAILURE_CODES,
} from './enums.js';

export const AuthTokenRequestSchema = z.object({
  clientID: z.string().min(1),
  secret: z.string().min(1),
  grant_type: z.literal('client_credentials').default('client_credentials'),
});

export const WorkspaceUpdateSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  webhookUrl: z.string().url().nullable().optional(),
  clientJwksJson: z.record(z.unknown()).nullable().optional(),
  cryptoMode: z.enum(CRYPTO_MODES).optional(),
  qrScanMode: z.enum(QR_SCAN_MODES).optional(),
  latencyMs: z.number().int().min(0).max(10000).optional(),
  chaosRate: z.number().min(0).max(1).optional(),
  fastForwardPreDebit: z.boolean().optional(),
  worldMode: z.enum(['CONNECTED', 'CLASSIC_STUB']).optional(),
});

export const ConsentCreateSchema = z.object({
  vua: z.string().min(3),
  fetchType: z.enum(FETCH_TYPES).default('ONETIME'),
  consentMode: z.enum(CONSENT_MODES).default('STORE'),
  fiTypes: z.array(z.enum(FI_TYPES)).min(1),
  purpose: z.object({
    code: z.string().min(1),
    text: z.string().min(1),
    category: z.string().optional(),
  }),
  dataRange: z.object({
    from: z.string().datetime(),
    to: z.string().datetime(),
  }),
  consentExpiry: z.string().datetime().optional(),
  redirectUrl: z.string().url().optional(),
  webhookUrl: z.string().url().optional(),
});

export const ConsentDecideSchema = z.object({
  action: z.enum(['APPROVE', 'REJECT', 'EXPIRE']),
  linkedAccountIds: z.array(z.string()).optional(),
});

export const RebitKeyMaterialSchema = z.object({
  cryptoAlg: z.literal('ECDH'),
  curve: z.literal('Curve25519'),
  params: z.string().optional(),
  DHPublicKey: z.object({
    expiry: z.string(),
    Parameters: z.string().optional(),
    KeyValue: z.string().min(1),
  }),
  Nonce: z.string().min(1),
});

export const FiSessionCreateSchema = z.object({
  consentId: z.string().min(1),
  dataRange: z
    .object({
      from: z.string().datetime(),
      to: z.string().datetime(),
    })
    .optional(),
  KeyMaterial: RebitKeyMaterialSchema.optional(),
});

export const UpiQrCreateSchema = z.object({
  qrType: z.enum(['DYNAMIC', 'STATIC']).default('DYNAMIC'),
  merchantRefId: z.string().min(1).max(64).optional(),
  payeeVpa: z.string().min(3),
  payeeName: z.string().min(1).max(100),
  amount: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
  minAmount: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
  note: z.string().max(100).optional(),
  mcc: z.string().regex(/^\d{4}$/).default('5999'),
  tpvAccountNumber: z.string().optional(),
  tpvIfsc: z.string().optional(),
  expiresInSeconds: z.number().int().min(30).max(86400).optional(),
});

export const UpiMockPaySchema = z.object({
  qrId: z.string().min(1),
  amount: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
  payerVpa: z.string().min(3),
  payerAccountNumber: z.string().optional(),
  payerIfsc: z.string().optional(),
  outcome: z.enum(['SUCCESS', ...UPI_FAILURE_CODES]).default('SUCCESS'),
  delaySeconds: z.number().int().min(0).max(30).default(0),
});

export const UpiMandateCreateSchema = z.object({
  vpa: z.string().min(3),
  maxAmount: z.string().regex(/^\d+(\.\d{1,2})?$/),
  frequency: z.enum(MANDATE_FREQUENCIES).default('MONTHLY'),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const PanVerifySchema = z.object({
  pan: z.string().min(1),
  name: z.string().optional(),
  consent: z.literal('Y').optional(),
  reason: z.string().optional(),
});

export const BankAccountVerifySchema = z.object({
  accountNumber: z.string().min(4).max(32),
  ifsc: z.string().min(11).max(11),
  name: z.string().optional(),
});

export const GstinVerifySchema = z.object({
  gstin: z.string().min(1),
});

export const BbpsFetchSchema = z.object({
  billerId: z.string().min(1),
  consumerNumber: z.string().min(1),
});

export const BbpsPaySchema = z.object({
  billId: z.string().min(1),
  amount: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
});
