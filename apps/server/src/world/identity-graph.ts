import crypto from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import type { AppDatabase } from '../db/client.js';
import { entityIdentifiers, mockAccounts, mockCustomers } from '../db/schema.js';

export type IdentifierType =
  | 'PAN'
  | 'MOBILE'
  | 'VUA'
  | 'VPA'
  | 'ACCOUNT_IFSC'
  | 'GSTIN'
  | 'PRAN';

export type CustomerRow = typeof mockCustomers.$inferSelect;
export type AccountRow = typeof mockAccounts.$inferSelect;

export type ResolveIdentityResult =
  | { tier: 'MAGIC_FAULT'; code: string; message?: string }
  | {
      tier: 'LIVE_ENTITY';
      customer: CustomerRow;
      account: AccountRow | null;
      allAccounts: AccountRow[];
    }
  | { tier: 'FALLBACK' };

export function normalizeIdentifier(type: IdentifierType, rawValue: string): string {
  const trimmed = rawValue.trim();
  switch (type) {
    case 'PAN':
    case 'GSTIN':
    case 'PRAN':
      return trimmed.toUpperCase();
    case 'VUA':
    case 'VPA':
      return trimmed.toLowerCase();
    case 'MOBILE':
      return trimmed.replace(/\D/g, '').slice(-10);
    case 'ACCOUNT_IFSC': {
      const [acc, ifsc] = trimmed.split(':');
      return `${(acc ?? '').trim()}:${(ifsc ?? '').trim().toUpperCase()}`;
    }
  }
}

export function checkMagicFault(
  type: IdentifierType,
  rawValue: string,
): { code: string; message?: string } | null {
  const val = rawValue.trim();
  if (type === 'PAN') {
    const upper = val.toUpperCase();
    if (/^[A-Z]{5}0000[A-Z]$/.test(upper)) {
      return { code: 'INVALID_OR_DEACTIVATED', message: 'PAN is deactivated or invalid' };
    }
    if (upper === 'ABCDE9999F') {
      return { code: 'NAME_MISMATCH_TEST', message: 'Magic low name-match test PAN' };
    }
  } else if (type === 'ACCOUNT_IFSC') {
    const accPart = (val.split(':')[0] ?? val).trim();
    if (accPart.endsWith('0000')) {
      return { code: 'ACCOUNT_CLOSED', message: 'Beneficiary account is closed' };
    }
    if (accPart.endsWith('9999')) {
      return { code: 'BENE_BANK_TIMEOUT', message: 'Beneficiary bank timed out' };
    }
    if (accPart.endsWith('7777')) {
      return { code: 'MAGIC_AUTO_REVERSE', message: 'Magic bank reversal account' };
    }
  } else if (type === 'VPA') {
    const lower = val.toLowerCase();
    if (lower.startsWith('invalid@')) {
      return { code: 'INVALID_VPA', message: 'VPA does not exist' };
    }
    if (lower.startsWith('fail@')) {
      return { code: 'VPA_FAIL', message: 'Magic failure VPA' };
    }
    if (lower.startsWith('reverse@')) {
      return { code: 'MAGIC_AUTO_REVERSE', message: 'Magic reversal VPA' };
    }
  }
  return null;
}

type DbLike = Pick<AppDatabase, 'insert' | 'select'>;

export async function indexCustomerIdentifiers(
  db: DbLike,
  workspaceId: string,
  customer: Pick<CustomerRow, 'id' | 'pan' | 'mobile' | 'vua' | 'primaryVpa'>,
  accounts: Array<Pick<AccountRow, 'id' | 'fiType' | 'ifscCode' | 'metadataJson'>>,
): Promise<void> {
  const depositAccounts = accounts.filter((a) => a.fiType === 'DEPOSIT');
  const primaryDeposit = depositAccounts[0] ?? null;

  const entries: Array<{
    identifierType: IdentifierType;
    normalizedValue: string;
    accountId: string | null;
    isPrimary: boolean;
  }> = [
    {
      identifierType: 'PAN',
      normalizedValue: normalizeIdentifier('PAN', customer.pan),
      accountId: primaryDeposit?.id ?? null,
      isPrimary: true,
    },
    {
      identifierType: 'MOBILE',
      normalizedValue: normalizeIdentifier('MOBILE', customer.mobile),
      accountId: primaryDeposit?.id ?? null,
      isPrimary: true,
    },
    {
      identifierType: 'VUA',
      normalizedValue: normalizeIdentifier('VUA', customer.vua),
      accountId: primaryDeposit?.id ?? null,
      isPrimary: true,
    },
  ];

  if (customer.primaryVpa) {
    entries.push({
      identifierType: 'VPA',
      normalizedValue: normalizeIdentifier('VPA', customer.primaryVpa),
      accountId: primaryDeposit?.id ?? null,
      isPrimary: true,
    });
  }

  for (const acc of accounts) {
    const meta = (acc.metadataJson ?? {}) as Record<string, unknown>;
    if (acc.fiType === 'DEPOSIT' && typeof meta.accountNumber === 'string' && acc.ifscCode) {
      entries.push({
        identifierType: 'ACCOUNT_IFSC',
        normalizedValue: normalizeIdentifier('ACCOUNT_IFSC', `${meta.accountNumber}:${acc.ifscCode}`),
        accountId: acc.id,
        isPrimary: acc.id === primaryDeposit?.id,
      });
    }
    if (acc.fiType === 'GST' && typeof meta.gstin === 'string') {
      entries.push({
        identifierType: 'GSTIN',
        normalizedValue: normalizeIdentifier('GSTIN', meta.gstin),
        accountId: acc.id,
        isPrimary: false,
      });
    }
    if (acc.fiType === 'NPS' && typeof meta.pran === 'string') {
      entries.push({
        identifierType: 'PRAN',
        normalizedValue: normalizeIdentifier('PRAN', meta.pran),
        accountId: acc.id,
        isPrimary: false,
      });
    }
  }

  for (const entry of entries) {
    await db
      .insert(entityIdentifiers)
      .values({
        id: `eid_${crypto.randomBytes(8).toString('hex')}`,
        workspaceId,
        customerId: customer.id,
        accountId: entry.accountId,
        identifierType: entry.identifierType,
        normalizedValue: entry.normalizedValue,
        isPrimary: entry.isPrimary,
      })
      .onConflictDoNothing();
  }
}

export async function resolveIdentity(
  db: AppDatabase,
  workspaceId: string,
  type: IdentifierType,
  rawValue: string,
): Promise<ResolveIdentityResult> {
  // Tier 1: Explicit Magic Fault Intercept
  const magic = checkMagicFault(type, rawValue);
  if (magic) {
    return { tier: 'MAGIC_FAULT', code: magic.code, message: magic.message };
  }

  // Tier 2: Live World Entity Graph
  const normalized = normalizeIdentifier(type, rawValue);
  const [eid] = await db
    .select()
    .from(entityIdentifiers)
    .where(
      and(
        eq(entityIdentifiers.workspaceId, workspaceId),
        eq(entityIdentifiers.identifierType, type),
        eq(entityIdentifiers.normalizedValue, normalized),
      ),
    )
    .limit(1);

  if (eid) {
    const [customer] = await db
      .select()
      .from(mockCustomers)
      .where(eq(mockCustomers.id, eid.customerId))
      .limit(1);

    if (customer) {
      const allAccounts = await db
        .select()
        .from(mockAccounts)
        .where(eq(mockAccounts.customerId, customer.id));
      const matchedAccount =
        (eid.accountId ? allAccounts.find((a) => a.id === eid.accountId) : null) ??
        allAccounts.find((a) => a.fiType === 'DEPOSIT') ??
        allAccounts[0] ??
        null;

      return {
        tier: 'LIVE_ENTITY',
        customer,
        account: matchedAccount,
        allAccounts,
      };
    }
  }

  // Tier 3: Stateless Deterministic Fallback
  return { tier: 'FALLBACK' };
}
