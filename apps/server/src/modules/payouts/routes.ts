import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { eq, and, desc, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  inrStringToPaise,
  paiseToInrString,
  OpenSetuError,
  ERROR_CODES,
} from '@opensetu/shared';
import type { DbConnection } from '../../db/client.js';
import {
  payoutTreasuryAccounts,
  payoutContacts,
  payoutFundAccounts,
  payouts,
  workspaces,
} from '../../db/schema.js';
import { enqueueWebhook } from '../webhooks/service.js';
import { observabilityHub } from '../observability/hub.js';
import {
  drainQueuedPayoutsForWorkspace,
  reversePayoutById,
  serializePayout,
} from './worker.js';

const ContactCreateSchema = z.object({
  name: z.string().min(1).max(120),
  email: z.string().email().optional().nullable(),
  phone: z.string().min(6).max(20).optional().nullable(),
  contactType: z.enum(['vendor', 'customer', 'employee', 'driver', 'borrower']).default('vendor'),
  referenceId: z.string().max(80).optional().nullable(),
});

const FundAccountCreateSchema = z.object({
  contactId: z.string().min(1),
  accountType: z.enum(['bank_account', 'vpa']),
  bankAccountName: z.string().optional().nullable(),
  bankAccountNumber: z.string().optional().nullable(),
  bankIfsc: z.string().optional().nullable(),
  vpaAddress: z.string().optional().nullable(),
});

const PayoutCreateSchema = z.object({
  fundAccountId: z.string().min(1).optional(),
  contact: ContactCreateSchema.optional(),
  fundAccount: FundAccountCreateSchema.omit({ contactId: true }).optional(),
  mode: z.enum(['IMPS', 'NEFT', 'RTGS', 'UPI']),
  purpose: z
    .enum(['payout', 'loan_disbursal', 'vendor_settlement', 'salary', 'refund', 'cashback'])
    .default('payout'),
  amountInr: z.string().optional(),
  amountPaise: z.union([z.string(), z.number()]).optional(),
  referenceId: z.string().max(100).optional().nullable(),
  narration: z.string().max(200).optional().nullable(),
  queueIfLowBalance: z.boolean().default(true),
});

const RAIL_RULES: Record<
  'IMPS' | 'NEFT' | 'RTGS' | 'UPI',
  { requiredAccountType: 'bank_account' | 'vpa'; minPaise?: bigint; maxPaise?: bigint; feePaise: bigint }
> = {
  UPI: { requiredAccountType: 'vpa', maxPaise: 10000000n, feePaise: 0n },
  IMPS: { requiredAccountType: 'bank_account', maxPaise: 50000000n, feePaise: 500n },
  NEFT: { requiredAccountType: 'bank_account', feePaise: 200n },
  RTGS: { requiredAccountType: 'bank_account', minPaise: 20000000n, feePaise: 2500n },
};

async function ensureTreasury(conn: DbConnection, workspaceId: string) {
  const { db } = conn;
  const [existing] = await db
    .select()
    .from(payoutTreasuryAccounts)
    .where(eq(payoutTreasuryAccounts.workspaceId, workspaceId))
    .limit(1);

  if (existing) return existing;

  const [created] = await db
    .insert(payoutTreasuryAccounts)
    .values({
      workspaceId,
      accountNumber:
        workspaceId === 'dev_sandbox_01'
          ? '990011223344'
          : `99${crypto.createHash('sha256').update(workspaceId).digest('hex').slice(0, 10).replace(/[a-f]/g, (c) => String(c.charCodeAt(0) % 10))}`,
      ifscCode: 'TRST0000001',
      balancePaise: 100000000n,
      reservedPaise: 0n,
    })
    .returning();
  return created;
}

function serializeTreasury(t: typeof payoutTreasuryAccounts.$inferSelect, queuedCount = 0) {
  return {
    workspaceId: t.workspaceId,
    accountNumber: t.accountNumber,
    ifscCode: t.ifscCode,
    balancePaise: t.balancePaise.toString(),
    balanceInr: paiseToInrString(t.balancePaise),
    reservedPaise: t.reservedPaise.toString(),
    reservedInr: paiseToInrString(t.reservedPaise),
    queuedCount,
    updatedAt: t.updatedAt.toISOString(),
  };
}

export function registerPayoutRoutes(app: FastifyInstance, conn: DbConnection): void {
  const { db } = conn;

  // 1. Treasury Balance & Top-Up
  app.get('/api/v2/payouts/treasury', async (request) => {
    const ws = request.workspace!;
    const t = await ensureTreasury(conn, ws.id);
    const queuedRows = await db
      .select({ id: payouts.id })
      .from(payouts)
      .where(and(eq(payouts.workspaceId, ws.id), eq(payouts.status, 'QUEUED')));
    return { treasury: serializeTreasury(t, queuedRows.length) };
  });

  app.post('/api/v2/payouts/treasury/topup', async (request) => {
    const ws = request.workspace!;
    await ensureTreasury(conn, ws.id);

    const body = z
      .object({
        amountInr: z.string().optional(),
        amountPaise: z.union([z.string(), z.number()]).optional(),
        setBalanceInr: z.string().optional(),
        setBalancePaise: z.union([z.string(), z.number()]).optional(),
      })
      .parse(request.body ?? {});

    if (body.setBalanceInr !== undefined || body.setBalancePaise !== undefined) {
      const targetPaise =
        body.setBalancePaise !== undefined
          ? BigInt(body.setBalancePaise)
          : inrStringToPaise(body.setBalanceInr!);
      if (targetPaise < 0n) {
        throw new OpenSetuError(400, ERROR_CODES.VALIDATION_ERROR, 'Balance cannot be negative');
      }
      await db
        .update(payoutTreasuryAccounts)
        .set({ balancePaise: targetPaise, updatedAt: new Date() })
        .where(eq(payoutTreasuryAccounts.workspaceId, ws.id));
    } else {
      const addPaise =
        body.amountPaise !== undefined
          ? BigInt(body.amountPaise)
          : body.amountInr !== undefined
            ? inrStringToPaise(body.amountInr)
            : 0n;
      if (addPaise <= 0n) {
        throw new OpenSetuError(400, ERROR_CODES.VALIDATION_ERROR, 'Top-up amount must be > 0');
      }
      await db.execute(sql`
        UPDATE payout_treasury_accounts
        SET balance_paise = balance_paise + ${addPaise}, updated_at = NOW()
        WHERE workspace_id = ${ws.id}
      `);
    }

    const drainedPayoutIds = await drainQueuedPayoutsForWorkspace(db, ws.id);
    const updated = await ensureTreasury(conn, ws.id);
    const queuedRows = await db
      .select({ id: payouts.id })
      .from(payouts)
      .where(and(eq(payouts.workspaceId, ws.id), eq(payouts.status, 'QUEUED')));

    return {
      treasury: serializeTreasury(updated, queuedRows.length),
      drainedPayoutIds,
    };
  });

  // 2. Contacts
  app.post('/api/v2/payouts/contacts', async (request, reply) => {
    const ws = request.workspace!;
    const body = ContactCreateSchema.parse(request.body);
    const id = `cnt_${crypto.randomBytes(6).toString('hex')}`;
    const [created] = await db
      .insert(payoutContacts)
      .values({
        id,
        workspaceId: ws.id,
        name: body.name,
        email: body.email ?? null,
        phone: body.phone ?? null,
        contactType: body.contactType,
        referenceId: body.referenceId ?? null,
      })
      .returning();
    return reply.status(201).send(created);
  });

  app.get('/api/v2/payouts/contacts', async (request) => {
    const ws = request.workspace!;
    const contacts = await db
      .select()
      .from(payoutContacts)
      .where(eq(payoutContacts.workspaceId, ws.id))
      .orderBy(desc(payoutContacts.createdAt));
    return { contacts };
  });

  // 3. Fund Accounts
  app.post('/api/v2/payouts/fund-accounts', async (request, reply) => {
    const ws = request.workspace!;
    const body = FundAccountCreateSchema.parse(request.body);

    const [contact] = await db
      .select()
      .from(payoutContacts)
      .where(and(eq(payoutContacts.id, body.contactId), eq(payoutContacts.workspaceId, ws.id)))
      .limit(1);

    if (!contact) {
      throw new OpenSetuError(404, ERROR_CODES.NOT_FOUND, `Contact ${body.contactId} not found`);
    }

    if (body.accountType === 'bank_account' && (!body.bankAccountNumber || !body.bankIfsc)) {
      throw new OpenSetuError(
        400,
        ERROR_CODES.VALIDATION_ERROR,
        'bankAccountNumber and bankIfsc are required for bank_account',
      );
    }
    if (body.accountType === 'vpa' && !body.vpaAddress) {
      throw new OpenSetuError(400, ERROR_CODES.VALIDATION_ERROR, 'vpaAddress is required for vpa');
    }

    const id = `fa_${crypto.randomBytes(6).toString('hex')}`;
    const [created] = await db
      .insert(payoutFundAccounts)
      .values({
        id,
        workspaceId: ws.id,
        contactId: contact.id,
        accountType: body.accountType,
        bankAccountName: body.bankAccountName ?? contact.name,
        bankAccountNumber: body.bankAccountNumber ?? null,
        bankIfsc: body.bankIfsc?.toUpperCase() ?? null,
        vpaAddress: body.vpaAddress ?? null,
      })
      .returning();

    return reply.status(201).send(created);
  });

  app.get('/api/v2/payouts/fund-accounts', async (request) => {
    const ws = request.workspace!;
    const fundAccounts = await db
      .select()
      .from(payoutFundAccounts)
      .where(eq(payoutFundAccounts.workspaceId, ws.id))
      .orderBy(desc(payoutFundAccounts.createdAt));
    return { fundAccounts };
  });

  // 4. Create Payout (supports fundAccountId OR inline Composite { contact, fundAccount })
  app.post('/api/v2/payouts', async (request, reply) => {
    const ws = request.workspace!;
    const body = PayoutCreateSchema.parse(request.body);

    const amountPaise =
      body.amountPaise !== undefined
        ? BigInt(body.amountPaise)
        : body.amountInr !== undefined
          ? inrStringToPaise(body.amountInr)
          : 0n;

    if (amountPaise <= 0n) {
      throw new OpenSetuError(400, ERROR_CODES.VALIDATION_ERROR, 'amountInr or amountPaise must be > 0');
    }

    const rule = RAIL_RULES[body.mode];
    if (rule.minPaise !== undefined && amountPaise < rule.minPaise) {
      throw new OpenSetuError(
        422,
        ERROR_CODES.RTGS_MINIMUM_AMOUNT,
        `${body.mode} requires minimum ₹${paiseToInrString(rule.minPaise)}`,
      );
    }
    if (rule.maxPaise !== undefined && amountPaise > rule.maxPaise) {
      throw new OpenSetuError(
        422,
        ERROR_CODES.RAIL_LIMIT_EXCEEDED,
        `${body.mode} maximum limit is ₹${paiseToInrString(rule.maxPaise)}`,
      );
    }

    let fundAccount: typeof payoutFundAccounts.$inferSelect | undefined;

    if (body.fundAccountId) {
      const [found] = await db
        .select()
        .from(payoutFundAccounts)
        .where(
          and(
            eq(payoutFundAccounts.id, body.fundAccountId),
            eq(payoutFundAccounts.workspaceId, ws.id),
          ),
        )
        .limit(1);
      if (!found) {
        throw new OpenSetuError(
          404,
          ERROR_CODES.NOT_FOUND,
          `Fund account ${body.fundAccountId} not found`,
        );
      }
      fundAccount = found;
    } else if (body.contact && body.fundAccount) {
      if (
        body.fundAccount.accountType === 'bank_account' &&
        (!body.fundAccount.bankAccountNumber || !body.fundAccount.bankIfsc)
      ) {
        throw new OpenSetuError(
          400,
          ERROR_CODES.VALIDATION_ERROR,
          'bankAccountNumber and bankIfsc are required for bank_account',
        );
      }
      if (body.fundAccount.accountType === 'vpa' && !body.fundAccount.vpaAddress) {
        throw new OpenSetuError(400, ERROR_CODES.VALIDATION_ERROR, 'vpaAddress is required for vpa');
      }

      const cntId = `cnt_${crypto.randomBytes(6).toString('hex')}`;
      const faId = `fa_${crypto.randomBytes(6).toString('hex')}`;
      await db.insert(payoutContacts).values({
        id: cntId,
        workspaceId: ws.id,
        name: body.contact.name,
        email: body.contact.email ?? null,
        phone: body.contact.phone ?? null,
        contactType: body.contact.contactType,
        referenceId: body.contact.referenceId ?? null,
      });
      const [createdFa] = await db
        .insert(payoutFundAccounts)
        .values({
          id: faId,
          workspaceId: ws.id,
          contactId: cntId,
          accountType: body.fundAccount.accountType,
          bankAccountName: body.fundAccount.bankAccountName ?? body.contact.name,
          bankAccountNumber: body.fundAccount.bankAccountNumber ?? null,
          bankIfsc: body.fundAccount.bankIfsc?.toUpperCase() ?? null,
          vpaAddress: body.fundAccount.vpaAddress ?? null,
        })
        .returning();
      fundAccount = createdFa;
    } else {
      throw new OpenSetuError(
        400,
        ERROR_CODES.VALIDATION_ERROR,
        'Provide either fundAccountId or composite { contact, fundAccount }',
      );
    }

    if (fundAccount.accountType !== rule.requiredAccountType) {
      throw new OpenSetuError(
        422,
        ERROR_CODES.RAIL_ACCOUNT_TYPE_MISMATCH,
        `Mode ${body.mode} requires fund account type ${rule.requiredAccountType}`,
      );
    }

    await ensureTreasury(conn, ws.id);
    const feePaise = rule.feePaise;
    const totalDebit = amountPaise + feePaise;
    const payoutId = `pout_${crypto.randomBytes(8).toString('hex')}`;
    const processAfter =
      body.mode === 'NEFT' ? new Date(Date.now() + 2000) : new Date();

    const created = await db.transaction(async (tx) => {
      const debited = await tx.execute(sql`
        UPDATE payout_treasury_accounts
        SET balance_paise = balance_paise - ${totalDebit},
            reserved_paise = reserved_paise + ${totalDebit},
            updated_at = NOW()
        WHERE workspace_id = ${ws.id}
          AND balance_paise >= ${totalDebit}
        RETURNING workspace_id
      `);

      const hasFunds = debited.rows.length > 0;
      if (!hasFunds && !body.queueIfLowBalance) {
        throw new OpenSetuError(
          422,
          ERROR_CODES.INSUFFICIENT_TREASURY_BALANCE,
          'Insufficient treasury balance for payout + fee',
        );
      }

      const [row] = await tx
        .insert(payouts)
        .values({
          id: payoutId,
          workspaceId: ws.id,
          fundAccountId: fundAccount!.id,
          referenceId: body.referenceId ?? null,
          mode: body.mode,
          purpose: body.purpose,
          amountPaise,
          feePaise,
          status: hasFunds ? 'PROCESSING' : 'QUEUED',
          queueReason: hasFunds ? null : 'INSUFFICIENT_BALANCE',
          narration: body.narration ?? null,
          processAfter,
        })
        .returning();

      return row;
    });

    const [wsRow] = await db.select().from(workspaces).where(eq(workspaces.id, ws.id)).limit(1);
    if (wsRow) {
      await enqueueWebhook(
        db,
        wsRow,
        created.status === 'QUEUED' ? 'PAYOUT_QUEUED' : 'PAYOUT_PROCESSING',
        {
          payoutId: created.id,
          mode: created.mode,
          amount: paiseToInrString(created.amountPaise),
          status: created.status,
          queueReason: created.queueReason,
        },
      );
    }

    observabilityHub.emitEvent('object.transition', {
      workspaceId: ws.id,
      resourceId: created.id,
      status: created.status,
    });

    return reply.status(201).send(serializePayout(created));
  });

  // 5. List & Get Payouts
  app.get('/api/v2/payouts', async (request) => {
    const ws = request.workspace!;
    const rows = await db
      .select()
      .from(payouts)
      .where(eq(payouts.workspaceId, ws.id))
      .orderBy(desc(payouts.createdAt))
      .limit(100);
    return { payouts: rows.map(serializePayout) };
  });

  app.get<{ Params: { id: string } }>('/api/v2/payouts/:id', async (request) => {
    const ws = request.workspace!;
    const [row] = await db
      .select()
      .from(payouts)
      .where(and(eq(payouts.id, request.params.id), eq(payouts.workspaceId, ws.id)))
      .limit(1);
    if (!row) {
      throw new OpenSetuError(404, ERROR_CODES.NOT_FOUND, `Payout ${request.params.id} not found`);
    }
    return serializePayout(row);
  });

  // 6. Cancel QUEUED payout
  app.post<{ Params: { id: string } }>('/api/v2/payouts/:id/cancel', async (request) => {
    const ws = request.workspace!;
    const [existing] = await db
      .select()
      .from(payouts)
      .where(and(eq(payouts.id, request.params.id), eq(payouts.workspaceId, ws.id)))
      .limit(1);
    if (!existing) {
      throw new OpenSetuError(404, ERROR_CODES.NOT_FOUND, `Payout ${request.params.id} not found`);
    }
    if (existing.status !== 'QUEUED') {
      throw new OpenSetuError(
        409,
        ERROR_CODES.VALIDATION_ERROR,
        `Only QUEUED payouts can be cancelled (current status: ${existing.status})`,
      );
    }

    const [updated] = await db
      .update(payouts)
      .set({ status: 'CANCELLED', updatedAt: new Date() })
      .where(eq(payouts.id, existing.id))
      .returning();

    const [wsRow] = await db.select().from(workspaces).where(eq(workspaces.id, ws.id)).limit(1);
    if (wsRow) {
      await enqueueWebhook(db, wsRow, 'PAYOUT_CANCELLED', {
        payoutId: updated.id,
        status: 'CANCELLED',
      });
    }

    observabilityHub.emitEvent('object.transition', {
      workspaceId: ws.id,
      resourceId: updated.id,
      status: 'CANCELLED',
    });

    return serializePayout(updated);
  });

  // 7. Manual Simulator Reversal Trigger
  app.post<{ Params: { id: string } }>('/api/v2/sim/payouts/:id/reverse', async (request) => {
    const ws = request.workspace!;
    const body = z
      .object({ reason: z.string().max(120).optional() })
      .parse(request.body ?? {});
    const reversed = await reversePayoutById(
      db,
      ws.id,
      request.params.id,
      body.reason ?? 'SIMULATED_BANK_REVERSAL',
    );
    return serializePayout(reversed);
  });
}
