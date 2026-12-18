import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  TrestleError,
  ERROR_CODES,
  inrStringToPaise,
  paiseToInrString,
} from '@trestle/shared';
import type { DbConnection } from '../../db/client.js';
import { upiCollects, upiPayments, upiRefunds } from '../../db/schema.js';
import { enqueueWebhook } from '../webhooks/service.js';
import { resolveIdentity } from '../../world/identity-graph.js';
import { executeTransfer } from '../../world/clearing-house.js';
import { observabilityHub } from '../observability/hub.js';

export function registerUpiCollectAndRefundRoutes(app: FastifyInstance, conn: DbConnection): void {
  const { db } = conn;

  // --- UPI Collect Requests ---
  app.post('/api/v2/payments/collect', async (request, reply) => {
    const ws = request.workspace!;
    const body = z
      .object({
        payerVpa: z.string().min(3),
        amount: z.string().regex(/^\d+(\.\d{1,2})?$/),
        merchantRefId: z.string().optional(),
        note: z.string().optional(),
        expiryMinutes: z.number().int().min(1).max(1440).default(15),
      })
      .parse(request.body);

    const amountPaise = inrStringToPaise(body.amount);
    if (amountPaise <= 0n) {
      throw new TrestleError(400, ERROR_CODES.VALIDATION_ERROR, 'Amount must be positive');
    }

    const id = `col_${crypto.randomBytes(10).toString('hex')}`;
    const [created] = await db
      .insert(upiCollects)
      .values({
        id,
        workspaceId: ws.id,
        status: 'PENDING',
        payerVpa: body.payerVpa,
        amountPaise,
        merchantRefId: body.merchantRefId ?? `cref_${crypto.randomBytes(5).toString('hex')}`,
        note: body.note ?? 'UPI Collect Request',
        expiresAt: new Date(Date.now() + body.expiryMinutes * 60_000),
      })
      .returning();

    return reply.status(201).send({
      collect: {
        ...created,
        amount: paiseToInrString(created.amountPaise),
        amountPaise: created.amountPaise.toString(),
      },
    });
  });

  app.get('/api/v2/payments/collect', async (request) => {
    const ws = request.workspace!;
    const rows = await db
      .select()
      .from(upiCollects)
      .where(eq(upiCollects.workspaceId, ws.id))
      .orderBy(desc(upiCollects.createdAt))
      .limit(50);

    return {
      collects: rows.map((c) => ({
        ...c,
        amount: paiseToInrString(c.amountPaise),
        amountPaise: c.amountPaise.toString(),
      })),
    };
  });

  app.post<{ Params: { id: string } }>('/api/v2/sim/upi/collect/:id/decide', async (request) => {
    const ws = request.workspace!;
    const body = z
      .object({
        action: z.enum(['APPROVE', 'DECLINE']),
        failureCode: z.enum(['U30', 'ZM']).default('U30'),
      })
      .parse(request.body);

    const rows = await db
      .select()
      .from(upiCollects)
      .where(and(eq(upiCollects.id, request.params.id), eq(upiCollects.workspaceId, ws.id)))
      .limit(1);
    if (rows.length === 0) throw new TrestleError(404, ERROR_CODES.NOT_FOUND, 'Collect request not found');
    const col = rows[0];

    if (body.action === 'DECLINE') {
      const [updated] = await db
        .update(upiCollects)
        .set({
          status: 'DECLINED',
          failureCode: body.failureCode,
          updatedAt: new Date(),
        })
        .where(eq(upiCollects.id, col.id))
        .returning();

      await enqueueWebhook(db, ws, 'PAYMENT_FAILED', {
        collectId: col.id,
        payerVpa: col.payerVpa,
        failureCode: body.failureCode,
      });

      return {
        collect: {
          ...updated,
          amount: paiseToInrString(updated.amountPaise),
          amountPaise: updated.amountPaise.toString(),
        },
      };
    }

    // APPROVE -> create PAID upi_payments row + update collect
    const rrn = `${Math.floor(100000000000 + Math.random() * 899999999999)}`;
    const paymentId = `pay_${crypto.randomBytes(10).toString('hex')}`;
    const now = new Date();

    const [payment] = await db
      .insert(upiPayments)
      .values({
        id: paymentId,
        workspaceId: ws.id,
        qrId: null,
        status: 'PAID',
        amountPaise: col.amountPaise,
        payerVpa: col.payerVpa,
        rrn,
        settledAt: now,
      })
      .returning();

    const [updated] = await db
      .update(upiCollects)
      .set({
        status: 'PAID',
        rrn,
        paymentId: payment.id,
        updatedAt: now,
      })
      .where(eq(upiCollects.id, col.id))
      .returning();

    await enqueueWebhook(db, ws, 'PAYMENT_SUCCESS', {
      paymentId: payment.id,
      collectId: col.id,
      amount: paiseToInrString(payment.amountPaise),
      rrn,
      payerVpa: col.payerVpa,
    });

    observabilityHub.emitEvent('object.transition', {
      resourceId: col.id,
      resourceType: 'UPI_COLLECT',
      status: 'PAID',
    });

    return {
      collect: {
        ...updated,
        amount: paiseToInrString(updated.amountPaise),
        amountPaise: updated.amountPaise.toString(),
      },
      payment: {
        ...payment,
        amount: paiseToInrString(payment.amountPaise),
        amountPaise: payment.amountPaise.toString(),
      },
    };
  });

  // --- Full & Partial UPI Refunds ---
  app.post<{ Params: { paymentId: string } }>(
    '/api/v2/payments/:paymentId/refund',
    async (request, reply) => {
      const ws = request.workspace!;
      const body = z
        .object({
          amount: z.string().regex(/^\d+(\.\d{1,2})?$/),
          reason: z.string().default('Customer requested refund'),
        })
        .parse(request.body);

      const payRows = await db
        .select()
        .from(upiPayments)
        .where(and(eq(upiPayments.id, request.params.paymentId), eq(upiPayments.workspaceId, ws.id)))
        .limit(1);

      if (payRows.length === 0) {
        throw new TrestleError(404, ERROR_CODES.NOT_FOUND, 'Payment not found');
      }
      const payment = payRows[0];
      if (payment.status !== 'PAID') {
        throw new TrestleError(409, ERROR_CODES.VALIDATION_ERROR, `Only PAID payments can be refunded (current: ${payment.status})`);
      }

      const refundPaise = inrStringToPaise(body.amount);
      if (refundPaise <= 0n) {
        throw new TrestleError(400, ERROR_CODES.VALIDATION_ERROR, 'Refund amount must be positive');
      }

      const existingRefunds = await db
        .select()
        .from(upiRefunds)
        .where(eq(upiRefunds.paymentId, payment.id));

      const alreadyRefunded = existingRefunds
        .filter((r) => r.status === 'PROCESSED')
        .reduce((sum, r) => sum + r.amountPaise, 0n);

      if (alreadyRefunded + refundPaise > payment.amountPaise) {
        throw new TrestleError(
          422,
          ERROR_CODES.REFUND_EXCEEDS_PAYMENT,
          `Total refund (${paiseToInrString(alreadyRefunded + refundPaise)}) exceeds payment amount (${paiseToInrString(payment.amountPaise)}).`,
        );
      }

      const id = `ref_${crypto.randomBytes(10).toString('hex')}`;
      const refundUtr = `RFD${Math.floor(100000000000 + Math.random() * 899999999999)}`;

      const [refund] = await db
        .insert(upiRefunds)
        .values({
          id,
          workspaceId: ws.id,
          paymentId: payment.id,
          amountPaise: refundPaise,
          reason: body.reason,
          status: 'PROCESSED',
          refundUtr,
        })
        .returning();

      if (ws.worldMode !== 'CLASSIC_STUB') {
        const payerRes =
          payment.payerAccountNumber && payment.payerIfsc
            ? await resolveIdentity(db, ws.id, 'ACCOUNT_IFSC', `${payment.payerAccountNumber}:${payment.payerIfsc}`)
            : payment.payerVpa?.endsWith('@openaa')
              ? await resolveIdentity(db, ws.id, 'VUA', payment.payerVpa)
              : payment.payerVpa
                ? await resolveIdentity(db, ws.id, 'VPA', payment.payerVpa)
                : ({ tier: 'FALLBACK' } as const);

        if (payerRes.tier === 'LIVE_ENTITY' && payerRes.account) {
          await executeTransfer(db, {
            workspaceId: ws.id,
            rail: 'REFUND',
            utr: refundUtr,
            source: { type: 'EXTERNAL_WORLD', label: 'Merchant Refund' },
            destination: { type: 'MOCK_ACCOUNT', accountId: payerRes.account.id },
            amountPaise: refundPaise,
            narrationDebit: `REFUND/${refundUtr}/${payment.id}`,
            narrationCredit: `UPI/CR/${refundUtr}/REFUND/${payment.id}`,
            relatedObjectId: refund.id,
          });
        }
      }

      await enqueueWebhook(db, ws, 'REFUND_PROCESSED', {
        refundId: refund.id,
        paymentId: payment.id,
        amount: paiseToInrString(refund.amountPaise),
        refundUtr,
      });

      return reply.status(201).send({
        refund: {
          ...refund,
          amount: paiseToInrString(refund.amountPaise),
          amountPaise: refund.amountPaise.toString(),
        },
      });
    },
  );

  app.get<{ Params: { paymentId: string } }>(
    '/api/v2/payments/:paymentId/refunds',
    async (request) => {
      const ws = request.workspace!;
      const rows = await db
        .select()
        .from(upiRefunds)
        .where(and(eq(upiRefunds.paymentId, request.params.paymentId), eq(upiRefunds.workspaceId, ws.id)))
        .orderBy(desc(upiRefunds.createdAt));

      return {
        refunds: rows.map((r) => ({
          ...r,
          amount: paiseToInrString(r.amountPaise),
          amountPaise: r.amountPaise.toString(),
        })),
      };
    },
  );

  // --- Settlement Reconciliation Report ---
  app.get('/api/v2/settlements', async (request) => {
    const ws = request.workspace!;
    const payments = await db
      .select()
      .from(upiPayments)
      .where(and(eq(upiPayments.workspaceId, ws.id), eq(upiPayments.status, 'PAID')));

    const refunds = await db
      .select()
      .from(upiRefunds)
      .where(and(eq(upiRefunds.workspaceId, ws.id), eq(upiRefunds.status, 'PROCESSED')));

    const byDate = new Map<
      string,
      { grossPaise: bigint; refundPaise: bigint; paymentCount: number; refundCount: number }
    >();

    for (const p of payments) {
      const dateKey = (p.settledAt ?? p.createdAt).toISOString().slice(0, 10);
      const entry = byDate.get(dateKey) || { grossPaise: 0n, refundPaise: 0n, paymentCount: 0, refundCount: 0 };
      entry.grossPaise += p.amountPaise;
      entry.paymentCount += 1;
      byDate.set(dateKey, entry);
    }

    for (const r of refunds) {
      const dateKey = r.createdAt.toISOString().slice(0, 10);
      const entry = byDate.get(dateKey) || { grossPaise: 0n, refundPaise: 0n, paymentCount: 0, refundCount: 0 };
      entry.refundPaise += r.amountPaise;
      entry.refundCount += 1;
      byDate.set(dateKey, entry);
    }

    const settlements = Array.from(byDate.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([date, agg]) => {
        const netPaise = agg.grossPaise - agg.refundPaise;
        const utrHash = crypto.createHash('sha256').update(`${ws.id}:${date}`).digest('hex').slice(0, 10).toUpperCase();
        return {
          settlementDate: date,
          settlementUtr: `STL${date.replace(/-/g, '')}${utrHash}`,
          paymentCount: agg.paymentCount,
          refundCount: agg.refundCount,
          grossAmount: paiseToInrString(agg.grossPaise),
          grossAmountPaise: agg.grossPaise.toString(),
          refundAmount: paiseToInrString(agg.refundPaise),
          refundAmountPaise: agg.refundPaise.toString(),
          netSettledAmount: paiseToInrString(netPaise),
          netSettledAmountPaise: netPaise.toString(),
        };
      });

    return { settlements };
  });
}
