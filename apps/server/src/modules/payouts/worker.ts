import crypto from 'node:crypto';
import { eq, asc, and, inArray, sql } from 'drizzle-orm';
import { paiseToInrString, TrestleError, ERROR_CODES } from '@trestle/shared';
import type { AppDatabase, DbConnection } from '../../db/client.js';
import {
  payoutTreasuryAccounts,
  payoutFundAccounts,
  payouts,
  workspaces,
} from '../../db/schema.js';
import { enqueueWebhook } from '../webhooks/service.js';
import { observabilityHub } from '../observability/hub.js';
import { resolveIdentity } from '../../world/identity-graph.js';
import { executeTransfer } from '../../world/clearing-house.js';
import { onLoanPayoutProcessed, onLoanPayoutReversed } from '../../world/causal-dag.js';

export function generateUtr(mode: string): string {
  const digits = (len: number) => {
    let out = '';
    while (out.length < len) {
      out += String(crypto.randomInt(0, 10));
    }
    return out;
  };
  if (mode === 'NEFT') {
    return `NTRST${digits(11)}`; // 16 chars
  }
  if (mode === 'RTGS') {
    return `RTRST${digits(17)}`; // 22 chars
  }
  // IMPS & UPI: 12-digit RRN
  return `${crypto.randomInt(1, 9)}${digits(11)}`;
}

export function isMagicFailDestination(fa: {
  accountType: string;
  bankAccountNumber: string | null;
  vpaAddress: string | null;
}): boolean {
  if (fa.accountType === 'bank_account' && fa.bankAccountNumber?.endsWith('0000')) {
    return true;
  }
  if (fa.accountType === 'vpa' && fa.vpaAddress?.toLowerCase().startsWith('fail@')) {
    return true;
  }
  return false;
}

export function isMagicReverseDestination(fa: {
  accountType: string;
  bankAccountNumber: string | null;
  vpaAddress: string | null;
}): boolean {
  if (fa.accountType === 'bank_account' && fa.bankAccountNumber?.endsWith('7777')) {
    return true;
  }
  if (fa.accountType === 'vpa' && fa.vpaAddress?.toLowerCase().startsWith('reverse@')) {
    return true;
  }
  return false;
}

export function serializePayout(p: typeof payouts.$inferSelect) {
  return {
    id: p.id,
    workspaceId: p.workspaceId,
    fundAccountId: p.fundAccountId,
    referenceId: p.referenceId,
    mode: p.mode,
    purpose: p.purpose,
    amountPaise: p.amountPaise.toString(),
    amountInr: paiseToInrString(p.amountPaise),
    feePaise: p.feePaise.toString(),
    feeInr: paiseToInrString(p.feePaise),
    status: p.status,
    queueReason: p.queueReason,
    utr: p.utr,
    failureReason: p.failureReason,
    reversalReason: p.reversalReason,
    narration: p.narration,
    processAfter: p.processAfter.toISOString(),
    processedAt: p.processedAt ? p.processedAt.toISOString() : null,
    reversedAt: p.reversedAt ? p.reversedAt.toISOString() : null,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

export async function drainQueuedPayoutsForWorkspace(
  db: AppDatabase,
  workspaceId: string,
): Promise<string[]> {
  const queued = await db
    .select()
    .from(payouts)
    .where(and(eq(payouts.workspaceId, workspaceId), eq(payouts.status, 'QUEUED')))
    .orderBy(asc(payouts.createdAt));

  if (queued.length === 0) return [];

  const [ws] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  const transitionedIds: string[] = [];

  for (const p of queued) {
    const total = p.amountPaise + p.feePaise;
    const processAfter =
      p.mode === 'NEFT' ? new Date(Date.now() + 2000) : new Date();

    const reserved = await db.transaction(async (tx) => {
      const debited = await tx.execute(sql`
        UPDATE payout_treasury_accounts
        SET balance_paise = balance_paise - ${total},
            reserved_paise = reserved_paise + ${total},
            updated_at = NOW()
        WHERE workspace_id = ${workspaceId}
          AND balance_paise >= ${total}
        RETURNING workspace_id
      `);
      if (debited.rows.length === 0) return false;

      const updated = await tx.execute(sql`
        UPDATE payouts
        SET status = 'PROCESSING',
            queue_reason = NULL,
            process_after = ${processAfter.toISOString()},
            updated_at = NOW()
        WHERE id = ${p.id} AND status = 'QUEUED'
        RETURNING id
      `);
      return updated.rows.length > 0;
    });

    if (!reserved) {
      // Strict FIFO: stop draining when head-of-line cannot be funded
      break;
    }

    transitionedIds.push(p.id);
    observabilityHub.emitEvent('object.transition', {
      workspaceId,
      resourceId: p.id,
      status: 'PROCESSING',
    });

    if (ws) {
      await enqueueWebhook(db, ws, 'PAYOUT_PROCESSING', {
        payoutId: p.id,
        mode: p.mode,
        amount: paiseToInrString(p.amountPaise),
        status: 'PROCESSING',
      });
    }
  }

  return transitionedIds;
}

export async function reversePayoutById(
  db: AppDatabase,
  workspaceId: string,
  payoutId: string,
  reason = 'BENEFICIARY_BANK_REJECTION',
) {
  const [existing] = await db
    .select()
    .from(payouts)
    .where(and(eq(payouts.id, payoutId), eq(payouts.workspaceId, workspaceId)))
    .limit(1);

  if (!existing) {
    throw new TrestleError(404, ERROR_CODES.NOT_FOUND, `Payout ${payoutId} not found`);
  }
  if (existing.status !== 'PROCESSED') {
    throw new TrestleError(
      409,
      ERROR_CODES.VALIDATION_ERROR,
      `Only PROCESSED payouts can be reversed (current status: ${existing.status})`,
    );
  }

  const total = existing.amountPaise + existing.feePaise;
  const now = new Date();

  const updated = await db.transaction(async (tx) => {
    const claimed = await tx.execute(sql`
      UPDATE payouts
      SET status = 'REVERSED',
          reversal_reason = ${reason},
          reversed_at = ${now.toISOString()},
          updated_at = ${now.toISOString()}
      WHERE id = ${payoutId} AND status = 'PROCESSED'
      RETURNING id
    `);
    if (claimed.rows.length === 0) return null;

    await tx.execute(sql`
      UPDATE payout_treasury_accounts
      SET balance_paise = balance_paise + ${total},
          updated_at = NOW()
      WHERE workspace_id = ${workspaceId}
    `);

    const [row] = await tx.select().from(payouts).where(eq(payouts.id, payoutId)).limit(1);
    return row;
  });

  if (!updated) {
    throw new TrestleError(409, ERROR_CODES.VALIDATION_ERROR, 'Payout could not be reversed');
  }

  observabilityHub.emitEvent('object.transition', {
    workspaceId,
    resourceId: payoutId,
    status: 'REVERSED',
  });

  const [ws] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  if (ws) {
    if (ws.worldMode !== 'CLASSIC_STUB') {
      const [fa] = await db
        .select()
        .from(payoutFundAccounts)
        .where(eq(payoutFundAccounts.id, updated.fundAccountId))
        .limit(1);
      if (fa) {
        const res =
          fa.accountType === 'bank_account' && fa.bankAccountNumber && fa.bankIfsc
            ? await resolveIdentity(db, workspaceId, 'ACCOUNT_IFSC', `${fa.bankAccountNumber}:${fa.bankIfsc}`)
            : fa.accountType === 'vpa' && fa.vpaAddress
              ? await resolveIdentity(db, workspaceId, 'VPA', fa.vpaAddress)
              : ({ tier: 'FALLBACK' } as const);
        if (res.tier === 'LIVE_ENTITY' && res.account) {
          // Debit beneficiary's persona account back on reversal
          await executeTransfer(db, {
            workspaceId,
            rail: updated.mode as 'IMPS' | 'NEFT' | 'RTGS' | 'UPI',
            utr: updated.utr || generateUtr(updated.mode),
            source: { type: 'MOCK_ACCOUNT', accountId: res.account.id },
            destination: { type: 'EXTERNAL_WORLD', label: 'Payout Treasury Reversal' },
            amountPaise: updated.amountPaise,
            enforceBalance: false,
            narrationDebit: `${updated.mode}/REV/${updated.utr || updated.id}/BANK REVERSAL`,
            narrationCredit: `TREASURY/REV/${updated.id}`,
            relatedObjectId: updated.id,
          });
          if (updated.purpose === 'loan_disbursal') {
            await onLoanPayoutReversed(db, workspaceId, res.customer, updated, ws.virtualNow);
          }
        }
      }
    }

    await enqueueWebhook(db, ws, 'PAYOUT_REVERSED', {
      payoutId: updated.id,
      utr: updated.utr,
      amount: paiseToInrString(updated.amountPaise),
      reversalReason: reason,
      status: 'REVERSED',
    });
  }

  return updated;
}

export async function processPayouts(conn: DbConnection): Promise<void> {
  const { db } = conn;

  // 1. Drain any QUEUED payouts whose workspaces now have sufficient balance
  const queuedWorkspaces = await db
    .selectDistinct({ workspaceId: payouts.workspaceId })
    .from(payouts)
    .where(eq(payouts.status, 'QUEUED'));

  for (const row of queuedWorkspaces) {
    await drainQueuedPayoutsForWorkspace(db, row.workspaceId);
  }

  // 2. Process due PROCESSING payouts atomically via FOR UPDATE SKIP LOCKED
  const claimedProc = await db.execute(sql`
    UPDATE payouts
    SET updated_at = NOW()
    WHERE id IN (
      SELECT id FROM payouts
      WHERE status = 'PROCESSING' AND process_after <= NOW()
      ORDER BY process_after ASC
      LIMIT 10
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id
  `);
  const procIds = (claimedProc.rows as Array<{ id: string }>).map((r) => r.id);

  if (procIds.length > 0) {
    const duePayouts = await db.select().from(payouts).where(inArray(payouts.id, procIds));
    for (const p of duePayouts) {
      const [fa] = await db
        .select()
        .from(payoutFundAccounts)
        .where(eq(payoutFundAccounts.id, p.fundAccountId))
        .limit(1);

      const [ws] = await db
        .select()
        .from(workspaces)
        .where(eq(workspaces.id, p.workspaceId))
        .limit(1);

      const total = p.amountPaise + p.feePaise;
      const now = new Date();

      if (fa && isMagicFailDestination(fa)) {
        const failureReason = 'BENEFICIARY_ACCOUNT_CLOSED';
        await db.transaction(async (tx) => {
          await tx
            .update(payouts)
            .set({
              status: 'FAILED',
              failureReason,
              updatedAt: now,
            })
            .where(eq(payouts.id, p.id));

          await tx.execute(sql`
            UPDATE payout_treasury_accounts
            SET balance_paise = balance_paise + ${total},
                reserved_paise = GREATEST(0, reserved_paise - ${total}),
                updated_at = NOW()
            WHERE workspace_id = ${p.workspaceId}
          `);
        });

        observabilityHub.emitEvent('object.transition', {
          workspaceId: p.workspaceId,
          resourceId: p.id,
          status: 'FAILED',
        });

        if (ws) {
          await enqueueWebhook(db, ws, 'PAYOUT_FAILED', {
            payoutId: p.id,
            mode: p.mode,
            amount: paiseToInrString(p.amountPaise),
            failureReason,
            status: 'FAILED',
          });
        }
        continue;
      }

      const utr = p.utr || generateUtr(p.mode);
      const isMagicReverse = fa ? isMagicReverseDestination(fa) : false;
      const nextProcessAfter = isMagicReverse ? new Date(Date.now() + 3000) : p.processAfter;

      await db.transaction(async (tx) => {
        await tx
          .update(payouts)
          .set({
            status: 'PROCESSED',
            utr,
            processedAt: now,
            processAfter: nextProcessAfter,
            updatedAt: now,
          })
          .where(eq(payouts.id, p.id));

        await tx.execute(sql`
          UPDATE payout_treasury_accounts
          SET reserved_paise = GREATEST(0, reserved_paise - ${total}),
              updated_at = NOW()
          WHERE workspace_id = ${p.workspaceId}
        `);
      });

      observabilityHub.emitEvent('object.transition', {
        workspaceId: p.workspaceId,
        resourceId: p.id,
        status: 'PROCESSED',
      });

      if (ws) {
        if (ws.worldMode !== 'CLASSIC_STUB' && fa) {
          const res =
            fa.accountType === 'bank_account' && fa.bankAccountNumber && fa.bankIfsc
              ? await resolveIdentity(db, p.workspaceId, 'ACCOUNT_IFSC', `${fa.bankAccountNumber}:${fa.bankIfsc}`)
              : fa.accountType === 'vpa' && fa.vpaAddress
                ? await resolveIdentity(db, p.workspaceId, 'VPA', fa.vpaAddress)
                : ({ tier: 'FALLBACK' } as const);

          if (res.tier === 'LIVE_ENTITY' && res.account) {
            await executeTransfer(db, {
              workspaceId: p.workspaceId,
              rail: p.mode as 'IMPS' | 'NEFT' | 'RTGS' | 'UPI',
              utr,
              source: { type: 'EXTERNAL_WORLD', label: 'Payout Treasury' },
              destination: { type: 'MOCK_ACCOUNT', accountId: res.account.id },
              amountPaise: p.amountPaise,
              narrationDebit: `TREASURY/${p.mode}/${utr}`,
              narrationCredit: `${p.mode}/CR/${utr}/${p.purpose.toUpperCase()}/${p.narration || p.id}`,
              relatedObjectId: p.id,
            });
            if (p.purpose === 'loan_disbursal') {
              await onLoanPayoutProcessed(db, p.workspaceId, res.customer, p, ws.virtualNow);
            }
          }
        }

        await enqueueWebhook(db, ws, 'PAYOUT_PROCESSED', {
          payoutId: p.id,
          mode: p.mode,
          utr,
          amount: paiseToInrString(p.amountPaise),
          status: 'PROCESSED',
        });
      }
    }
  }

  // 3. Auto-reverse PROCESSED magic-reversal (...7777 / reverse@) payouts after 3 seconds
  const claimedRev = await db.execute(sql`
    SELECT p.id
    FROM payouts p
    JOIN payout_fund_accounts fa ON fa.id = p.fund_account_id
    WHERE p.status = 'PROCESSED'
      AND p.reversed_at IS NULL
      AND p.process_after <= NOW()
      AND (
        (fa.account_type = 'bank_account' AND fa.bank_account_number LIKE '%7777')
        OR (fa.account_type = 'vpa' AND LOWER(fa.vpa_address) LIKE 'reverse@%')
      )
    LIMIT 10
  `);

  for (const row of claimedRev.rows as Array<{ id: string }>) {
    const [p] = await db.select().from(payouts).where(eq(payouts.id, row.id)).limit(1);
    if (p && p.status === 'PROCESSED') {
      await reversePayoutById(db, p.workspaceId, p.id, 'BENEFICIARY_BANK_REJECTION');
    }
  }
}
