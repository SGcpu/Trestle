import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { and, eq } from 'drizzle-orm';
import {
  BbpsFetchSchema,
  BbpsPaySchema,
  TrestleError,
  ERROR_CODES,
  paiseToInrString,
  inrStringToPaise,
} from '@trestle/shared';
import type { DbConnection } from '../../db/client.js';
import { bbpsBillers, bbpsBills } from '../../db/schema.js';
import { enqueueWebhook } from '../webhooks/service.js';
import { resolveIdentity } from '../../world/identity-graph.js';
import { executeTransfer } from '../../world/clearing-house.js';

export function registerBbpsRoutes(app: FastifyInstance, conn: DbConnection): void {
  const { db } = conn;

  app.get<{ Querystring: { category?: string } }>('/api/v2/bbps/billers', async (request) => {
    const cat = request.query.category;
    const rows = cat
      ? await db.select().from(bbpsBillers).where(eq(bbpsBillers.category, cat))
      : await db.select().from(bbpsBillers);
    return { billers: rows };
  });

  app.post('/api/v2/bbps/bills/fetch', async (request) => {
    const ws = request.workspace!;
    const body = BbpsFetchSchema.parse(request.body);

    const billerRows = await db
      .select()
      .from(bbpsBillers)
      .where(eq(bbpsBillers.billerId, body.billerId))
      .limit(1);

    if (billerRows.length === 0) {
      throw new TrestleError(404, ERROR_CODES.NOT_FOUND, `Biller ${body.billerId} not found`);
    }

    const consumer = body.consumerNumber.trim();
    if (consumer.endsWith('000')) {
      throw new TrestleError(
        404,
        ERROR_CODES.NO_OUTSTANDING_BILL,
        `No outstanding bill found for consumer ${consumer}.`,
      );
    }
    if (consumer.endsWith('999')) {
      throw new TrestleError(
        503,
        ERROR_CODES.BILLER_UNAVAILABLE,
        `Biller ${body.billerId} is temporarily unavailable.`,
      );
    }

    // Deterministic amount from consumer number hash
    const hashByte = crypto.createHash('sha256').update(consumer).digest()[0];
    const amountPaise = BigInt((hashByte + 50) * 1000); // ₹500 to ₹3,050
    const dueDate = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
    const id = `bill_${crypto.randomBytes(8).toString('hex')}`;
    const billNumber = `INV-${consumer.slice(-4)}-${new Date().getMonth() + 1}`;

    const [created] = await db
      .insert(bbpsBills)
      .values({
        id,
        workspaceId: ws.id,
        billerId: body.billerId,
        consumerNumber: consumer,
        billNumber,
        customerName: 'Aarav Deshmukh',
        amountPaise,
        dueDate,
        status: 'FETCHED',
      })
      .returning();

    return {
      bill: {
        ...created,
        amount: paiseToInrString(created.amountPaise),
        amountPaise: created.amountPaise.toString(),
      },
    };
  });

  app.post('/api/v2/bbps/bills/pay', async (request) => {
    const ws = request.workspace!;
    const body = BbpsPaySchema.parse(request.body);
    const rawBody = (request.body ?? {}) as { payerAccountId?: string; payerVpa?: string };

    const rows = await db
      .select()
      .from(bbpsBills)
      .where(and(eq(bbpsBills.id, body.billId), eq(bbpsBills.workspaceId, ws.id)))
      .limit(1);

    if (rows.length === 0) {
      throw new TrestleError(404, ERROR_CODES.NOT_FOUND, 'BBPS bill not found');
    }
    const bill = rows[0];

    if (bill.consumerNumber.endsWith('888')) {
      await db.update(bbpsBills).set({ status: 'FAILED' }).where(eq(bbpsBills.id, bill.id));
      await enqueueWebhook(db, ws, 'BBPS_PAYMENT_FAILED', {
        billId: bill.id,
        billerId: bill.billerId,
        consumerNumber: bill.consumerNumber,
      });
      throw new TrestleError(
        422,
        ERROR_CODES.BBPS_PAYMENT_FAILED,
        `BBPS payment failed at biller switch for consumer ${bill.consumerNumber}.`,
      );
    }

    const payPaise = body.amount ? inrStringToPaise(body.amount) : bill.amountPaise;
    const npciRefId = `NPCI${Date.now()}${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    if (ws.worldMode !== 'CLASSIC_STUB' && (rawBody.payerAccountId || rawBody.payerVpa)) {
      let accountId = rawBody.payerAccountId;
      if (!accountId && rawBody.payerVpa) {
        const res = await resolveIdentity(db, ws.id, 'VPA', rawBody.payerVpa);
        if (res.tier === 'LIVE_ENTITY' && res.account) accountId = res.account.id;
      }
      if (accountId) {
        const clr = await executeTransfer(db, {
          workspaceId: ws.id,
          rail: 'BBPS',
          utr: npciRefId,
          source: { type: 'MOCK_ACCOUNT', accountId },
          destination: { type: 'EXTERNAL_WORLD', label: `BBPS ${bill.billerId}` },
          amountPaise: payPaise,
          enforceBalance: true,
          narrationDebit: `BBPS/DR/${npciRefId}/${bill.billerId}/${bill.consumerNumber}`,
          narrationCredit: `BBPS/CR/${npciRefId}/${bill.billerId}`,
          relatedObjectId: bill.id,
        });
        if (!clr.ok) {
          throw new TrestleError(
            422,
            ERROR_CODES.BBPS_PAYMENT_FAILED,
            clr.failureReason || 'Insufficient balance for BBPS payment',
          );
        }
      }
    }

    const [updated] = await db
      .update(bbpsBills)
      .set({
        status: 'PAID',
        amountPaise: payPaise,
        npciRefId,
        paidAt: new Date(),
      })
      .where(eq(bbpsBills.id, bill.id))
      .returning();

    await enqueueWebhook(db, ws, 'BBPS_PAYMENT_SUCCESS', {
      billId: updated.id,
      billerId: updated.billerId,
      npciRefId,
      amount: paiseToInrString(updated.amountPaise),
    });

    return {
      bill: {
        ...updated,
        amount: paiseToInrString(updated.amountPaise),
        amountPaise: updated.amountPaise.toString(),
      },
    };
  });
}
