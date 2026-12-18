import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { eq, and, desc } from 'drizzle-orm';
import { z } from 'zod';
import {
  inrStringToPaise,
  paiseToInrString,
  TrestleError,
  ERROR_CODES,
} from '@trestle/shared';
import type { DbConnection } from '../../db/client.js';
import { enachMandates, enachPresentments, workspaces } from '../../db/schema.js';
import { enqueueWebhook } from '../webhooks/service.js';
import { observabilityHub } from '../observability/hub.js';
import { resolveIdentity } from '../../world/identity-graph.js';
import { executeTransfer } from '../../world/clearing-house.js';
import {
  onEnachPresentmentReturned,
  onEnachPresentmentSettled,
} from '../../world/causal-dag.js';

export const NPCI_RETURN_CODES: Record<
  string,
  {
    category: 'TECHNICAL_REJECT' | 'CAPACITY_RETURN' | 'INTENT_RETURN' | 'ACCOUNT_STATUS_RETURN';
    reason: string;
    status: 'REJECTED' | 'RETURNED';
  }
> = {
  '21': { category: 'TECHNICAL_REJECT', reason: 'Invalid UMRN or inactive mandate', status: 'REJECTED' },
  '26': { category: 'TECHNICAL_REJECT', reason: 'Amount exceeds mandate max amount', status: 'REJECTED' },
  '28': { category: 'TECHNICAL_REJECT', reason: 'Date before mandate start date', status: 'REJECTED' },
  '29': { category: 'TECHNICAL_REJECT', reason: 'Date after mandate end date', status: 'REJECTED' },
  '04': { category: 'CAPACITY_RETURN', reason: 'Insufficient Balance', status: 'RETURNED' },
  '55': { category: 'CAPACITY_RETURN', reason: 'A/c in Zero Balance / No Activity', status: 'RETURNED' },
  '06': { category: 'INTENT_RETURN', reason: 'Payment Stopped by Drawer', status: 'RETURNED' },
  '61': { category: 'INTENT_RETURN', reason: 'Mandate Cancelled by Customer', status: 'RETURNED' },
  '53': { category: 'ACCOUNT_STATUS_RETURN', reason: 'Account Inoperative', status: 'RETURNED' },
  '54': { category: 'ACCOUNT_STATUS_RETURN', reason: 'Account Dormant', status: 'RETURNED' },
  '68': { category: 'ACCOUNT_STATUS_RETURN', reason: 'Account Blocked or Frozen', status: 'RETURNED' },
};

export function generateUmrn(bankCode: string): string {
  const prefix = bankCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4).padEnd(4, 'X');
  const now = new Date();
  const dd = String(now.getUTCDate()).padStart(2, '0');
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const yy = String(now.getUTCFullYear()).slice(-2);
  const seq = String(crypto.randomInt(1000000, 9999999));
  return `${prefix}701${dd}${mm}${yy}${seq}`; // exact 20 chars
}

function generate12DigitUtr(): string {
  let out = String(crypto.randomInt(1, 9));
  while (out.length < 12) {
    out += String(crypto.randomInt(0, 10));
  }
  return out;
}

function serializeMandate(m: typeof enachMandates.$inferSelect) {
  return {
    id: m.id,
    workspaceId: m.workspaceId,
    umrn: m.umrn,
    status: m.status,
    authMode: m.authMode,
    customerName: m.customerName,
    customerEmail: m.customerEmail,
    customerMobile: m.customerMobile,
    bankCode: m.bankCode,
    ifscCode: m.ifscCode,
    accountNumber: m.accountNumber,
    accountType: m.accountType,
    amountType: m.amountType,
    maxAmountPaise: m.maxAmountPaise.toString(),
    maxAmountInr: paiseToInrString(m.maxAmountPaise),
    frequency: m.frequency,
    categoryCode: m.categoryCode,
    startDate: m.startDate,
    endDate: m.endDate,
    redirectUrl: m.redirectUrl,
    authUrl: `/sim/enach/${m.id}`,
    createdAt: m.createdAt.toISOString(),
    updatedAt: m.updatedAt.toISOString(),
  };
}

function serializePresentment(p: typeof enachPresentments.$inferSelect) {
  return {
    id: p.id,
    workspaceId: p.workspaceId,
    batchId: p.batchId,
    mandateId: p.mandateId,
    umrn: p.umrn,
    amountPaise: p.amountPaise.toString(),
    amountInr: paiseToInrString(p.amountPaise),
    presentmentDate: p.presentmentDate,
    status: p.status,
    npciCode: p.npciCode,
    npciCategory: p.npciCategory,
    npciReason: p.npciReason,
    utr: p.utr,
    settledAt: p.settledAt ? p.settledAt.toISOString() : null,
    createdAt: p.createdAt.toISOString(),
  };
}

const CreateEnachMandateSchema = z.object({
  authMode: z.enum(['NETBANKING', 'DEBIT_CARD', 'ESIGN_SANDBOX', 'PHYSICAL_NACH']).default('NETBANKING'),
  customerName: z.string().min(1).max(120),
  customerEmail: z.string().email().optional().nullable(),
  customerMobile: z.string().min(10).max(15),
  bankCode: z.string().min(3).max(10).default('HDFC'),
  ifscCode: z.string().min(4).max(15),
  accountNumber: z.string().min(4).max(32),
  accountType: z.enum(['SAVINGS', 'CURRENT']).default('SAVINGS'),
  amountType: z.enum(['FIXED', 'MAXIMUM']).default('MAXIMUM'),
  maxAmountInr: z.string().optional(),
  maxAmountPaise: z.union([z.string(), z.number()]).optional(),
  frequency: z.enum(['MONTHLY', 'QUARTERLY', 'YEARLY', 'AS_PRESENTED']).default('MONTHLY'),
  categoryCode: z.string().min(2).max(10).default('L001'),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  redirectUrl: z.string().url().optional().nullable(),
});

const SinglePresentmentItemSchema = z.object({
  mandateId: z.string().min(1).optional(),
  umrn: z.string().min(1).optional(),
  amountInr: z.string().optional(),
  amountPaise: z.union([z.string(), z.number()]).optional(),
  presentmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  simulateCode: z.string().optional().nullable(),
});

export function registerEnachRoutes(app: FastifyInstance, conn: DbConnection): void {
  const { db } = conn;

  // 1. Create eNACH Mandate
  app.post('/api/v2/enach/mandates', async (request, reply) => {
    const ws = request.workspace!;
    const body = CreateEnachMandateSchema.parse(request.body);

    const maxAmountPaise =
      body.maxAmountPaise !== undefined
        ? BigInt(body.maxAmountPaise)
        : body.maxAmountInr !== undefined
          ? inrStringToPaise(body.maxAmountInr)
          : 0n;

    if (maxAmountPaise <= 0n || maxAmountPaise > 1000000000n) {
      throw new TrestleError(
        400,
        ERROR_CODES.VALIDATION_ERROR,
        'maxAmount must be between ₹0.01 and ₹1,00,00,000.00 (₹1 Cr)',
      );
    }

    const id = `enm_${crypto.randomBytes(8).toString('hex')}`;
    const [created] = await db
      .insert(enachMandates)
      .values({
        id,
        workspaceId: ws.id,
        status: 'INITIATED',
        authMode: body.authMode,
        customerName: body.customerName,
        customerEmail: body.customerEmail ?? null,
        customerMobile: body.customerMobile,
        bankCode: body.bankCode.toUpperCase(),
        ifscCode: body.ifscCode.toUpperCase(),
        accountNumber: body.accountNumber,
        accountType: body.accountType,
        amountType: body.amountType,
        maxAmountPaise,
        frequency: body.frequency,
        categoryCode: body.categoryCode.toUpperCase(),
        startDate: body.startDate,
        endDate: body.endDate,
        redirectUrl: body.redirectUrl ?? null,
      })
      .returning();

    observabilityHub.emitEvent('object.transition', {
      workspaceId: ws.id,
      resourceId: created.id,
      status: created.status,
    });

    return reply.status(201).send(serializeMandate(created));
  });

  // 2. List & Get Mandates
  app.get('/api/v2/enach/mandates', async (request) => {
    const ws = request.workspace!;
    const rows = await db
      .select()
      .from(enachMandates)
      .where(eq(enachMandates.workspaceId, ws.id))
      .orderBy(desc(enachMandates.createdAt))
      .limit(100);
    return { mandates: rows.map(serializeMandate) };
  });

  app.get<{ Params: { id: string } }>('/api/v2/enach/mandates/:id', async (request) => {
    const ws = request.workspace!;
    const [row] = await db
      .select()
      .from(enachMandates)
      .where(and(eq(enachMandates.id, request.params.id), eq(enachMandates.workspaceId, ws.id)))
      .limit(1);
    if (!row) {
      throw new TrestleError(404, ERROR_CODES.NOT_FOUND, `eNACH mandate ${request.params.id} not found`);
    }
    return serializeMandate(row);
  });

  // 3. Hosted ONMAGS Decision (Authorize / Reject)
  app.post<{ Params: { id: string } }>('/api/v2/sim/enach/mandates/:id/decide', async (request) => {
    const ws = request.workspace!;
    const body = z
      .object({
        decision: z.enum(['AUTHORIZE', 'REJECT']),
        authMode: z.enum(['NETBANKING', 'DEBIT_CARD', 'ESIGN_SANDBOX', 'PHYSICAL_NACH']).optional(),
        reason: z.string().optional(),
      })
      .parse(request.body);

    const [existing] = await db
      .select()
      .from(enachMandates)
      .where(and(eq(enachMandates.id, request.params.id), eq(enachMandates.workspaceId, ws.id)))
      .limit(1);

    if (!existing) {
      throw new TrestleError(404, ERROR_CODES.NOT_FOUND, `eNACH mandate ${request.params.id} not found`);
    }

    if (existing.status !== 'INITIATED') {
      throw new TrestleError(
        409,
        ERROR_CODES.VALIDATION_ERROR,
        `Mandate already decided (status: ${existing.status})`,
      );
    }

    const isAuthorize = body.decision === 'AUTHORIZE';
    const umrn = isAuthorize ? generateUmrn(existing.bankCode) : null;
    const newStatus = isAuthorize ? 'ACTIVE' : 'REJECTED';

    const [updated] = await db
      .update(enachMandates)
      .set({
        status: newStatus,
        umrn,
        ...(body.authMode ? { authMode: body.authMode } : {}),
        updatedAt: new Date(),
      })
      .where(eq(enachMandates.id, existing.id))
      .returning();

    const [wsRow] = await db.select().from(workspaces).where(eq(workspaces.id, ws.id)).limit(1);
    if (wsRow) {
      await enqueueWebhook(
        db,
        wsRow,
        isAuthorize ? 'ENACH_MANDATE_ACTIVE' : 'ENACH_MANDATE_REJECTED',
        {
          mandateId: updated.id,
          umrn: updated.umrn,
          status: updated.status,
          reason: body.reason ?? null,
        },
      );
    }

    observabilityHub.emitEvent('object.transition', {
      workspaceId: ws.id,
      resourceId: updated.id,
      status: updated.status,
    });

    return serializeMandate(updated);
  });

  // 4. Amend, Suspend, Resume, Cancel
  app.post<{ Params: { id: string } }>('/api/v2/enach/mandates/:id/amend', async (request) => {
    const ws = request.workspace!;
    const body = z
      .object({
        maxAmountInr: z.string().optional(),
        maxAmountPaise: z.union([z.string(), z.number()]).optional(),
        endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      })
      .parse(request.body);

    const [existing] = await db
      .select()
      .from(enachMandates)
      .where(and(eq(enachMandates.id, request.params.id), eq(enachMandates.workspaceId, ws.id)))
      .limit(1);
    if (!existing) {
      throw new TrestleError(404, ERROR_CODES.NOT_FOUND, `eNACH mandate ${request.params.id} not found`);
    }

    const updates: Partial<typeof enachMandates.$inferInsert> = { updatedAt: new Date() };
    if (body.maxAmountPaise !== undefined) {
      updates.maxAmountPaise = BigInt(body.maxAmountPaise);
    } else if (body.maxAmountInr !== undefined) {
      updates.maxAmountPaise = inrStringToPaise(body.maxAmountInr);
    }
    if (body.endDate) updates.endDate = body.endDate;

    const [updated] = await db
      .update(enachMandates)
      .set(updates)
      .where(eq(enachMandates.id, existing.id))
      .returning();

    return serializeMandate(updated);
  });

  for (const action of ['suspend', 'resume', 'cancel'] as const) {
    app.post<{ Params: { id: string } }>(`/api/v2/enach/mandates/:id/${action}`, async (request) => {
      const ws = request.workspace!;
      const [existing] = await db
        .select()
        .from(enachMandates)
        .where(and(eq(enachMandates.id, request.params.id), eq(enachMandates.workspaceId, ws.id)))
        .limit(1);
      if (!existing) {
        throw new TrestleError(404, ERROR_CODES.NOT_FOUND, `eNACH mandate ${request.params.id} not found`);
      }

      const targetStatus =
        action === 'suspend' ? 'SUSPENDED' : action === 'resume' ? 'ACTIVE' : 'CANCELLED';

      if (action === 'resume' && existing.status !== 'SUSPENDED') {
        throw new TrestleError(409, ERROR_CODES.VALIDATION_ERROR, 'Only SUSPENDED mandates can be resumed');
      }

      const [updated] = await db
        .update(enachMandates)
        .set({ status: targetStatus, updatedAt: new Date() })
        .where(eq(enachMandates.id, existing.id))
        .returning();

      observabilityHub.emitEvent('object.transition', {
        workspaceId: ws.id,
        resourceId: updated.id,
        status: updated.status,
      });

      return serializeMandate(updated);
    });
  }

  // 5. Execute Single or Batch Presentments
  app.post('/api/v2/enach/presentments', async (request, reply) => {
    const ws = request.workspace!;
    const raw = request.body as Record<string, unknown>;
    const batchMode = Array.isArray(raw?.presentments);

    const parsed = batchMode
      ? z
          .object({
            batchId: z.string().optional(),
            presentments: z.array(SinglePresentmentItemSchema).min(1).max(100),
          })
          .parse(raw)
      : {
          batchId: undefined,
          presentments: [SinglePresentmentItemSchema.parse(raw)],
        };

    const batchId = parsed.batchId || `batch_${crypto.randomBytes(5).toString('hex')}`;
    const todayStr = new Date().toISOString().slice(0, 10);
    const [wsRow] = await db.select().from(workspaces).where(eq(workspaces.id, ws.id)).limit(1);

    const results = [];

    for (const item of parsed.presentments) {
      const amountPaise =
        item.amountPaise !== undefined
          ? BigInt(item.amountPaise)
          : item.amountInr !== undefined
            ? inrStringToPaise(item.amountInr)
            : 0n;

      if (amountPaise <= 0n) {
        throw new TrestleError(400, ERROR_CODES.VALIDATION_ERROR, 'Presentment amount must be > 0');
      }

      const mandateQuery = item.mandateId
        ? and(eq(enachMandates.id, item.mandateId), eq(enachMandates.workspaceId, ws.id))
        : item.umrn
          ? and(eq(enachMandates.umrn, item.umrn), eq(enachMandates.workspaceId, ws.id))
          : null;

      if (!mandateQuery) {
        throw new TrestleError(400, ERROR_CODES.VALIDATION_ERROR, 'Provide mandateId or umrn');
      }

      const [mandate] = await db.select().from(enachMandates).where(mandateQuery).limit(1);
      if (!mandate) {
        throw new TrestleError(404, ERROR_CODES.NOT_FOUND, 'eNACH mandate not found');
      }

      const presentmentDate = item.presentmentDate || todayStr;
      const prsId = `prs_${crypto.randomBytes(8).toString('hex')}`;

      // Evaluate Technical Rejects first
      let npciCode: string | null = null;
      if (mandate.status !== 'ACTIVE' || !mandate.umrn) {
        npciCode = '21';
      } else if (amountPaise > mandate.maxAmountPaise) {
        npciCode = '26';
      } else if (presentmentDate < mandate.startDate) {
        npciCode = '28';
      } else if (presentmentDate > mandate.endDate) {
        npciCode = '29';
      } else if (item.simulateCode && NPCI_RETURN_CODES[item.simulateCode]) {
        npciCode = item.simulateCode;
      } else if (mandate.accountNumber.endsWith('0404')) {
        npciCode = '04';
      } else if (mandate.accountNumber.endsWith('0606')) {
        npciCode = '06';
      } else if (mandate.accountNumber.endsWith('6868')) {
        npciCode = '68';
      }

      let bounce = npciCode ? NPCI_RETURN_CODES[npciCode] : null;
      let utr: string | null = null;
      let resolvedEntity: { customer: { id: string; pan: string }; accountId: string | null } | null = null;

      if (ws.worldMode !== 'CLASSIC_STUB') {
        const res = await resolveIdentity(
          db,
          ws.id,
          'ACCOUNT_IFSC',
          `${mandate.accountNumber}:${mandate.ifscCode}`,
        );
        if (res.tier === 'LIVE_ENTITY') {
          resolvedEntity = { customer: res.customer, accountId: res.account?.id ?? null };
          if (!npciCode && res.account) {
            const candidateUtr = generate12DigitUtr();
            const clr = await executeTransfer(db, {
              workspaceId: ws.id,
              rail: 'ENACH',
              utr: candidateUtr,
              source: { type: 'MOCK_ACCOUNT', accountId: res.account.id },
              destination: { type: 'EXTERNAL_WORLD', label: `eNACH ${mandate.umrn}` },
              amountPaise,
              enforceBalance: true,
              narrationDebit: `ACH D-${mandate.umrn}-${mandate.categoryCode}`,
              narrationCredit: `ACH/CR/${candidateUtr}/${mandate.umrn}`,
              relatedObjectId: prsId,
            });
            if (!clr.ok) {
              npciCode = clr.failureCode || '04';
              bounce = NPCI_RETURN_CODES[npciCode] || NPCI_RETURN_CODES['04'];
            } else {
              utr = candidateUtr;
            }
          }
        }
      }

      const status = bounce ? bounce.status : 'SETTLED';
      if (status === 'SETTLED' && !utr) {
        utr = generate12DigitUtr();
      }
      const settledAt = status === 'SETTLED' ? new Date() : null;

      const [created] = await db
        .insert(enachPresentments)
        .values({
          id: prsId,
          workspaceId: ws.id,
          batchId,
          mandateId: mandate.id,
          umrn: mandate.umrn || 'UNASSIGNED',
          amountPaise,
          presentmentDate,
          status,
          npciCode,
          npciCategory: bounce ? bounce.category : null,
          npciReason: bounce ? bounce.reason : null,
          utr,
          settledAt,
        })
        .returning();

      const serialized = serializePresentment(created);
      results.push(serialized);

      if (ws.worldMode !== 'CLASSIC_STUB' && resolvedEntity) {
        if (status === 'SETTLED') {
          await onEnachPresentmentSettled(
            db,
            ws.id,
            resolvedEntity.customer,
            mandate,
            created,
            ws.virtualNow,
          );
        } else if (status === 'RETURNED') {
          await onEnachPresentmentReturned(
            db,
            ws.id,
            resolvedEntity.customer,
            resolvedEntity.accountId,
            mandate,
            created,
            ws.virtualNow,
          );
        }
      }

      if (wsRow) {
        const eventType =
          status === 'SETTLED'
            ? 'ENACH_PRESENTMENT_SETTLED'
            : status === 'RETURNED'
              ? 'ENACH_PRESENTMENT_RETURNED'
              : 'ENACH_PRESENTMENT_REJECTED';
        await enqueueWebhook(db, wsRow, eventType, serialized);
      }

      observabilityHub.emitEvent('object.transition', {
        workspaceId: ws.id,
        resourceId: created.id,
        status: created.status,
      });
    }

    if (!batchMode) {
      return reply.status(201).send(results[0]);
    }
    return reply.status(201).send({ batchId, count: results.length, presentments: results });
  });

  // 6. List Presentments + Return vs Reject Analytics
  app.get('/api/v2/enach/presentments', async (request) => {
    const ws = request.workspace!;
    const rows = await db
      .select()
      .from(enachPresentments)
      .where(eq(enachPresentments.workspaceId, ws.id))
      .orderBy(desc(enachPresentments.createdAt))
      .limit(200);

    const analytics = {
      total: rows.length,
      settled: rows.filter((r) => r.status === 'SETTLED').length,
      technicalRejects: rows.filter((r) => r.npciCategory === 'TECHNICAL_REJECT').length,
      capacityReturns: rows.filter((r) => r.npciCategory === 'CAPACITY_RETURN').length,
      intentReturns: rows.filter((r) => r.npciCategory === 'INTENT_RETURN').length,
      accountStatusReturns: rows.filter((r) => r.npciCategory === 'ACCOUNT_STATUS_RETURN').length,
    };

    return {
      presentments: rows.map(serializePresentment),
      analytics,
    };
  });
}
