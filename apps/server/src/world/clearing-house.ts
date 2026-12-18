import crypto from 'node:crypto';
import { asc, eq, sql } from 'drizzle-orm';
import type { AppDatabase } from '../db/client.js';
import {
  clearingTransfers,
  mockAccounts,
  mockTransactions,
  payoutTreasuryAccounts,
  workspaces,
} from '../db/schema.js';
import { observabilityHub } from '../modules/observability/hub.js';

export type ClearingRail =
  | 'UPI'
  | 'IMPS'
  | 'NEFT'
  | 'RTGS'
  | 'ENACH'
  | 'BBPS'
  | 'PENNY_DROP'
  | 'RPD'
  | 'REFUND'
  | 'SALARY'
  | 'SIP'
  | 'FEE';

export type ClearingParty =
  | { type: 'MOCK_ACCOUNT'; accountId: string }
  | { type: 'TREASURY' }
  | { type: 'EXTERNAL_WORLD'; label?: string };

export interface ClearingTransferInput {
  workspaceId: string;
  rail: ClearingRail;
  utr: string;
  source: ClearingParty;
  destination: ClearingParty;
  amountPaise: bigint;
  feePaise?: bigint;
  narrationDebit: string;
  narrationCredit: string;
  relatedObjectId?: string;
  enforceBalance?: boolean;
  effectiveAt?: Date;
}

export interface ClearingTransferResult {
  ok: boolean;
  transferId: string;
  utr: string;
  failureCode?: string;
  failureCategory?: string;
  failureReason?: string;
  sourceNewBalancePaise?: bigint;
  destNewBalancePaise?: bigint;
}

function mapRailToRebitMode(
  rail: ClearingRail,
): 'UPI' | 'NEFT' | 'IMPS' | 'ATM' | 'CARD' | 'ACH' | 'INTEREST' | 'FT' | 'OTHERS' {
  switch (rail) {
    case 'UPI':
    case 'RPD':
    case 'REFUND':
    case 'SIP':
      return 'UPI';
    case 'IMPS':
    case 'PENNY_DROP':
      return 'IMPS';
    case 'NEFT':
    case 'SALARY':
      return 'NEFT';
    case 'RTGS':
      return 'FT';
    case 'ENACH':
      return 'ACH';
    case 'BBPS':
    case 'FEE':
      return 'OTHERS';
  }
}

function mapInsufficientFundsError(rail: ClearingRail): {
  failureCode: string;
  failureCategory?: string;
  failureReason: string;
} {
  if (rail === 'UPI') {
    return {
      failureCode: 'U30',
      failureReason: 'Insufficient funds in payer account',
    };
  }
  if (rail === 'ENACH') {
    return {
      failureCode: '04',
      failureCategory: 'CAPACITY_RETURN',
      failureReason: 'Insufficient Balance',
    };
  }
  return {
    failureCode: 'INSUFFICIENT_FUNDS',
    failureReason: 'Insufficient account balance',
  };
}

async function recalculateAccountBalances(
  tx: Parameters<Parameters<AppDatabase['transaction']>[0]>[0],
  accountId: string,
  openingBalancePaise: bigint,
): Promise<bigint> {
  const rows = await tx
    .select()
    .from(mockTransactions)
    .where(eq(mockTransactions.accountId, accountId))
    .orderBy(asc(mockTransactions.txnTimestamp), asc(mockTransactions.id));

  let running = openingBalancePaise;
  for (const row of rows) {
    running = row.type === 'CREDIT' ? running + row.amountPaise : running - row.amountPaise;
    if (row.balanceAfterPaise !== running) {
      await tx
        .update(mockTransactions)
        .set({ balanceAfterPaise: running })
        .where(eq(mockTransactions.id, row.id));
    }
  }

  await tx
    .update(mockAccounts)
    .set({ currentBalancePaise: running })
    .where(eq(mockAccounts.id, accountId));

  return running;
}

export async function executeTransfer(
  db: AppDatabase,
  input: ClearingTransferInput,
): Promise<ClearingTransferResult> {
  const transferId = `clr_${crypto.randomBytes(8).toString('hex')}`;
  const feePaise = input.feePaise ?? 0n;
  const enforceBalance = input.enforceBalance !== false;
  const rebitMode = mapRailToRebitMode(input.rail);

  const result = await db.transaction(async (tx) => {
    let effectiveAt = input.effectiveAt;
    if (!effectiveAt) {
      const [ws] = await tx
        .select({ virtualNow: workspaces.virtualNow })
        .from(workspaces)
        .where(eq(workspaces.id, input.workspaceId))
        .limit(1);
      effectiveAt = ws?.virtualNow ?? new Date();
    }
    const valueDate = effectiveAt.toISOString().slice(0, 10);

    // 1. Lock MOCK_ACCOUNT rows deterministically in ascending id order
    const accountIdsToLock = new Set<string>();
    if (input.source.type === 'MOCK_ACCOUNT') accountIdsToLock.add(input.source.accountId);
    if (input.destination.type === 'MOCK_ACCOUNT') accountIdsToLock.add(input.destination.accountId);
    const sortedIds = [...accountIdsToLock].sort();

    const lockedAccounts = new Map<string, typeof mockAccounts.$inferSelect>();
    for (const accId of sortedIds) {
      const locked = await tx.execute(sql`
        SELECT id FROM mock_accounts WHERE id = ${accId} FOR UPDATE
      `);
      if (locked.rows.length > 0) {
        const [acc] = await tx
          .select()
          .from(mockAccounts)
          .where(eq(mockAccounts.id, accId))
          .limit(1);
        if (acc) lockedAccounts.set(accId, acc);
      }
    }

    // 2. Real Solvency Check
    if (enforceBalance && input.source.type === 'MOCK_ACCOUNT') {
      const srcAcc = lockedAccounts.get(input.source.accountId);
      if (!srcAcc) {
        return {
          ok: false,
          transferId,
          utr: input.utr,
          failureCode: 'ACCOUNT_NOT_FOUND',
          failureReason: `Source account ${input.source.accountId} not found`,
        } satisfies ClearingTransferResult;
      }

      if (srcAcc.currentBalancePaise < input.amountPaise + feePaise) {
        const mapped = mapInsufficientFundsError(input.rail);
        await tx.insert(clearingTransfers).values({
          id: transferId,
          workspaceId: input.workspaceId,
          rail: input.rail,
          utr: input.utr,
          sourceType: input.source.type,
          sourceAccountId: input.source.accountId,
          destType: input.destination.type,
          destAccountId:
            input.destination.type === 'MOCK_ACCOUNT' ? input.destination.accountId : null,
          amountPaise: input.amountPaise,
          feePaise,
          status: 'FAILED',
          failureCode: mapped.failureCode,
          failureReason: mapped.failureReason,
          narration: input.narrationDebit,
          relatedObjectId: input.relatedObjectId ?? null,
          effectiveAt,
        });

        return {
          ok: false,
          transferId,
          utr: input.utr,
          failureCode: mapped.failureCode,
          failureCategory: mapped.failureCategory,
          failureReason: mapped.failureReason,
        } satisfies ClearingTransferResult;
      }
    }

    let sourceNewBalancePaise: bigint | undefined;
    let destNewBalancePaise: bigint | undefined;

    // 3a. Debit Leg
    if (input.source.type === 'MOCK_ACCOUNT') {
      const srcAcc = lockedAccounts.get(input.source.accountId);
      if (srcAcc) {
        const debitTotal = input.amountPaise + feePaise;
        await tx.insert(mockTransactions).values({
          id: `txn_${crypto.randomBytes(8).toString('hex')}`,
          accountId: srcAcc.id,
          txnId: `TXN${crypto.randomBytes(5).toString('hex').toUpperCase()}`,
          referenceRrn: input.utr,
          type: 'DEBIT',
          mode: rebitMode,
          amountPaise: debitTotal,
          balanceAfterPaise: srcAcc.currentBalancePaise - debitTotal,
          narration: input.narrationDebit,
          valueDate,
          txnTimestamp: effectiveAt,
        });
        sourceNewBalancePaise = await recalculateAccountBalances(
          tx,
          srcAcc.id,
          srcAcc.openingBalancePaise,
        );
      }
    } else if (input.source.type === 'TREASURY') {
      const total = input.amountPaise + feePaise;
      await tx.execute(sql`
        UPDATE payout_treasury_accounts
        SET balance_paise = balance_paise - ${total}, updated_at = NOW()
        WHERE workspace_id = ${input.workspaceId} AND balance_paise >= ${total}
      `);
    }

    // 3b. Credit Leg
    if (input.destination.type === 'MOCK_ACCOUNT') {
      const dstAcc = lockedAccounts.get(input.destination.accountId);
      if (dstAcc) {
        await tx.insert(mockTransactions).values({
          id: `txn_${crypto.randomBytes(8).toString('hex')}`,
          accountId: dstAcc.id,
          txnId: `TXN${crypto.randomBytes(5).toString('hex').toUpperCase()}`,
          referenceRrn: input.utr,
          type: 'CREDIT',
          mode: rebitMode,
          amountPaise: input.amountPaise,
          balanceAfterPaise: dstAcc.currentBalancePaise + input.amountPaise,
          narration: input.narrationCredit,
          valueDate,
          txnTimestamp: effectiveAt,
        });
        destNewBalancePaise = await recalculateAccountBalances(
          tx,
          dstAcc.id,
          dstAcc.openingBalancePaise,
        );
      }
    } else if (input.destination.type === 'TREASURY') {
      await tx.execute(sql`
        UPDATE payout_treasury_accounts
        SET balance_paise = balance_paise + ${input.amountPaise}, updated_at = NOW()
        WHERE workspace_id = ${input.workspaceId}
      `);
    }

    // 4. Record Clearing Entry
    await tx.insert(clearingTransfers).values({
      id: transferId,
      workspaceId: input.workspaceId,
      rail: input.rail,
      utr: input.utr,
      sourceType: input.source.type,
      sourceAccountId: input.source.type === 'MOCK_ACCOUNT' ? input.source.accountId : null,
      destType: input.destination.type,
      destAccountId:
        input.destination.type === 'MOCK_ACCOUNT' ? input.destination.accountId : null,
      amountPaise: input.amountPaise,
      feePaise,
      status: 'CLEARED',
      narration: input.narrationDebit || input.narrationCredit,
      relatedObjectId: input.relatedObjectId ?? null,
      effectiveAt,
    });

    return {
      ok: true,
      transferId,
      utr: input.utr,
      sourceNewBalancePaise,
      destNewBalancePaise,
    } satisfies ClearingTransferResult;
  });

  observabilityHub.emitEvent('topology.pulse', {
    workspaceId: input.workspaceId,
    rail: input.rail,
    status: result.ok ? 'CLEARED' : 'FAILED',
    utr: result.utr,
    transferId: result.transferId,
  });

  return result;
}
