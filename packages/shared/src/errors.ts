import { z } from 'zod';

export const ErrorEnvelopeSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    traceId: z.string(),
    details: z.record(z.unknown()).optional(),
  }),
});

export type ErrorEnvelope = z.infer<typeof ErrorEnvelopeSchema>;

export function buildErrorEnvelope(
  code: string,
  message: string,
  traceId: string,
  details?: Record<string, unknown>,
): ErrorEnvelope {
  return {
    error: {
      code,
      message,
      traceId,
      ...(details !== undefined ? { details } : {}),
    },
  };
}

export class OpenSetuError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'OpenSetuError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export const ERROR_CODES = {
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CANNOT_DELETE_LAST_PROJECT: 'CANNOT_DELETE_LAST_PROJECT',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  IDEMPOTENCY_KEY_CONFLICT: 'IDEMPOTENCY_KEY_CONFLICT',
  IDEMPOTENCY_IN_PROGRESS: 'IDEMPOTENCY_IN_PROGRESS',
  CHAOS_INJECTED: 'CHAOS_INJECTED',
  RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_EXCEEDED',
  INVALID_JWS_SIGNATURE: 'INVALID_JWS_SIGNATURE',
  CONSENT_NOT_FOUND: 'CONSENT_NOT_FOUND',
  CONSENT_NOT_ACTIVE: 'CONSENT_NOT_ACTIVE',
  CONSENT_EXPIRED: 'CONSENT_EXPIRED',
  CONSENT_INVALID_STATE: 'CONSENT_INVALID_STATE',
  INVALID_KEY_MATERIAL: 'INVALID_KEY_MATERIAL',
  FIP_OFFLINE: 'FIP_OFFLINE',
  DUPLICATE_MERCHANT_REF: 'DUPLICATE_MERCHANT_REF',
  QR_ALREADY_PAID: 'QR_ALREADY_PAID',
  QR_EXPIRED: 'QR_EXPIRED',
  TPV_ERROR: 'TPV_ERROR',
  REFUND_EXCEEDS_PAYMENT: 'REFUND_EXCEEDS_PAYMENT',
  AMOUNT_EXCEEDS_MANDATE: 'AMOUNT_EXCEEDS_MANDATE',
  PRE_DEBIT_REQUIRED: 'PRE_DEBIT_REQUIRED',
  MANDATE_NOT_ACTIVE: 'MANDATE_NOT_ACTIVE',
  INVALID_OR_DEACTIVATED: 'INVALID_OR_DEACTIVATED',
  ACCOUNT_CLOSED: 'ACCOUNT_CLOSED',
  BENE_BANK_TIMEOUT: 'BENE_BANK_TIMEOUT',
  INVALID_IFSC: 'INVALID_IFSC',
  INVALID_PDF: 'INVALID_PDF',
  NO_OUTSTANDING_BILL: 'NO_OUTSTANDING_BILL',
  BILLER_UNAVAILABLE: 'BILLER_UNAVAILABLE',
  BBPS_PAYMENT_FAILED: 'BBPS_PAYMENT_FAILED',
  INVALID_SNAPSHOT_SCHEMA: 'INVALID_SNAPSHOT_SCHEMA',
  RAIL_LIMIT_EXCEEDED: 'RAIL_LIMIT_EXCEEDED',
  RTGS_MINIMUM_AMOUNT: 'RTGS_MINIMUM_AMOUNT',
  INSUFFICIENT_TREASURY_BALANCE: 'INSUFFICIENT_TREASURY_BALANCE',
  RAIL_ACCOUNT_TYPE_MISMATCH: 'RAIL_ACCOUNT_TYPE_MISMATCH',
  CONSENT_REQUIRED: 'CONSENT_REQUIRED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;
