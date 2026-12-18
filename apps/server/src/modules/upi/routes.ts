import crypto from 'node:crypto';
import os from 'node:os';
import type { FastifyInstance } from 'fastify';
import QRCode from 'qrcode';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  UpiQrCreateSchema,
  UpiMockPaySchema,
  UpiMandateCreateSchema,
  TrestleError,
  ERROR_CODES,
  inrStringToPaise,
  paiseToInrString,
} from '@trestle/shared';
import type { DbConnection } from '../../db/client.js';
import { upiQrs, upiPayments, upiMandates, upiMandateExecutions } from '../../db/schema.js';
import { enqueueWebhook } from '../webhooks/service.js';
import { resolveIdentity } from '../../world/identity-graph.js';
import { executeTransfer } from '../../world/clearing-house.js';

function detectLanIpv4(): string {
  const ifaces = os.networkInterfaces();
  for (const entries of Object.values(ifaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family === 'IPv4' && !entry.internal) {
        return entry.address;
      }
    }
  }
  return '127.0.0.1';
}

export function buildNpciUpiUri(params: {
  pa: string;
  pn: string;
  tr?: string;
  tn?: string;
  am?: string;
  mc: string;
  mode: '02' | '15';
}): string {
  const parts: string[] = [
    `pa=${encodeURIComponent(params.pa)}`,
    `pn=${encodeURIComponent(params.pn)}`,
  ];
  if (params.tr) parts.push(`tr=${encodeURIComponent(params.tr)}`);
  if (params.tn) parts.push(`tn=${encodeURIComponent(params.tn)}`);
  if (params.am) parts.push(`am=${encodeURIComponent(params.am)}`);
  parts.push('cu=INR');
  parts.push(`mc=${encodeURIComponent(params.mc)}`);
  parts.push(`mode=${params.mode}`);
  return `upi://pay?${parts.join('&')}`;
}

function generateRrn(): string {
  return `${Math.floor(100000000000 + Math.random() * 899999999999)}`;
}

const FAILURE_REASONS: Record<string, string> = {
  U30: 'Insufficient funds in payer account',
  ZM: 'Invalid MPIN / UPI PIN',
  BT: 'Issuer bank timeout',
  Z6: 'Daily transaction limit exceeded',
};

export function registerUpiRoutes(app: FastifyInstance, conn: DbConnection): void {
  const { db } = conn;

  // --- UPI QR APIs ---
  app.post('/api/v2/payments/qr', async (request, reply) => {
    const ws = request.workspace!;
    const body = UpiQrCreateSchema.parse(request.body);

    const merchantRefId = body.merchantRefId || `ref_${crypto.randomBytes(6).toString('hex')}`;
    if (body.merchantRefId) {
      const existing = await db
        .select()
        .from(upiQrs)
        .where(and(eq(upiQrs.workspaceId, ws.id), eq(upiQrs.merchantRefId, body.merchantRefId)))
        .limit(1);
      if (existing.length > 0) {
        throw new TrestleError(
          409,
          ERROR_CODES.DUPLICATE_MERCHANT_REF,
          `merchantRefId "${body.merchantRefId}" already exists in this workspace.`,
        );
      }
    }

    let amountPaise: bigint | null = null;
    let amountStr: string | undefined;
    if (body.qrType === 'DYNAMIC') {
      if (!body.amount) {
        throw new TrestleError(400, ERROR_CODES.VALIDATION_ERROR, 'amount is required for DYNAMIC QR');
      }
      amountPaise = inrStringToPaise(body.amount);
      amountStr = paiseToInrString(amountPaise);
    }

    const minAmountPaise = body.minAmount ? inrStringToPaise(body.minAmount) : null;
    const id = `qr_${crypto.randomBytes(10).toString('hex')}`;
    const upiUri = buildNpciUpiUri({
      pa: body.payeeVpa,
      pn: body.payeeName,
      tr: merchantRefId,
      tn: body.note,
      am: amountStr,
      mc: body.mcc,
      mode: body.qrType === 'DYNAMIC' ? '15' : '02',
    });

    const expiresAt = body.expiresInSeconds
      ? new Date(Date.now() + body.expiresInSeconds * 1000)
      : body.qrType === 'DYNAMIC'
        ? new Date(Date.now() + 900 * 1000)
        : null;

    const [created] = await db
      .insert(upiQrs)
      .values({
        id,
        workspaceId: ws.id,
        qrType: body.qrType,
        status: 'ACTIVE',
        merchantRefId,
        payeeVpa: body.payeeVpa,
        payeeName: body.payeeName,
        amountPaise,
        minAmountPaise,
        note: body.note ?? null,
        mcc: body.mcc,
        upiUri,
        tpvAccountNumber: body.tpvAccountNumber ?? null,
        tpvIfsc: body.tpvIfsc ?? null,
        expiresAt,
      })
      .returning();

    return reply.status(201).send({
      id: created.id,
      qrType: created.qrType,
      status: created.status,
      merchantRefId: created.merchantRefId,
      payeeVpa: created.payeeVpa,
      payeeName: created.payeeName,
      amount: created.amountPaise !== null ? paiseToInrString(created.amountPaise) : null,
      upiUri: created.upiUri,
      qrImageUrl: `/api/v2/payments/qr/${created.id}/image`,
      hostedPayUrl: `/sim/upi/pay/${created.id}`,
      tpvEnabled: Boolean(created.tpvAccountNumber && created.tpvIfsc),
      expiresAt: created.expiresAt?.toISOString() ?? null,
      createdAt: created.createdAt.toISOString(),
    });
  });

  app.get('/api/v2/payments/qr', async (request) => {
    const ws = request.workspace!;
    const rows = await db
      .select()
      .from(upiQrs)
      .where(eq(upiQrs.workspaceId, ws.id))
      .orderBy(desc(upiQrs.createdAt))
      .limit(50);

    return {
      qrs: rows.map((q) => ({
        ...q,
        amount: q.amountPaise !== null ? paiseToInrString(q.amountPaise) : null,
        amountPaise: q.amountPaise?.toString() ?? null,
        minAmountPaise: q.minAmountPaise?.toString() ?? null,
      })),
    };
  });

  app.get<{ Params: { id: string } }>('/api/v2/payments/qr/:id', async (request) => {
    const ws = request.workspace!;
    const rows = await db
      .select()
      .from(upiQrs)
      .where(and(eq(upiQrs.id, request.params.id), eq(upiQrs.workspaceId, ws.id)))
      .limit(1);

    if (rows.length === 0) {
      throw new TrestleError(404, ERROR_CODES.NOT_FOUND, 'UPI QR not found');
    }
    const q = rows[0];
    const payments = await db
      .select()
      .from(upiPayments)
      .where(eq(upiPayments.qrId, q.id))
      .orderBy(desc(upiPayments.createdAt));

    return {
      qr: {
        ...q,
        amount: q.amountPaise !== null ? paiseToInrString(q.amountPaise) : null,
        amountPaise: q.amountPaise?.toString() ?? null,
        minAmountPaise: q.minAmountPaise?.toString() ?? null,
      },
      payments: payments.map((p) => ({
        ...p,
        amount: paiseToInrString(p.amountPaise),
        amountPaise: p.amountPaise.toString(),
      })),
    };
  });

  app.get<{ Params: { id: string }; Querystring: { format?: string } }>(
    '/api/v2/payments/qr/:id/image',
    async (request, reply) => {
      const ws = request.workspace!;
      const rows = await db
        .select()
        .from(upiQrs)
        .where(and(eq(upiQrs.id, request.params.id), eq(upiQrs.workspaceId, ws.id)))
        .limit(1);

      if (rows.length === 0) {
        throw new TrestleError(404, ERROR_CODES.NOT_FOUND, 'UPI QR not found');
      }
      const qr = rows[0];
      const port = Number(process.env.PORT || 4000);
      const qrPayload =
        ws.qrScanMode === 'LAN_WEB_SCAN'
          ? `http://${detectLanIpv4()}:${port}/sim/upi/pay/${qr.id}`
          : qr.upiUri;

      const format = (request.query.format || 'png').toLowerCase();
      if (format === 'svg') {
        const svg = await QRCode.toString(qrPayload, { type: 'svg', margin: 2, width: 280 });
        return reply.type('image/svg+xml').send(svg);
      }

      const pngBuf = await QRCode.toBuffer(qrPayload, { type: 'png', margin: 2, width: 280 });
      return reply.type('image/png').send(pngBuf);
    },
  );

  // Parse a raw upi://pay URI
  app.post('/api/v2/sim/upi/parse-uri', async (request) => {
    const body = z.object({ uri: z.string().min(1) }).parse(request.body);
    if (!body.uri.startsWith('upi://pay?')) {
      throw new TrestleError(400, ERROR_CODES.VALIDATION_ERROR, 'URI must start with upi://pay?');
    }
    const queryStr = body.uri.slice('upi://pay?'.length);
    const params: Record<string, string> = {};
    for (const pair of queryStr.split('&')) {
      if (!pair) continue;
      const eqIdx = pair.indexOf('=');
      if (eqIdx === -1) continue;
      const k = decodeURIComponent(pair.slice(0, eqIdx));
      const v = decodeURIComponent(pair.slice(eqIdx + 1));
      params[k] = v;
    }
    return {
      validNpci: Boolean(params.pa && params.pn && params.cu === 'INR'),
      params,
    };
  });

  // MockPay Settlement endpoint
  app.post('/api/v2/sim/upi/pay', async (request, reply) => {
    const ws = request.workspace!;
    const body = UpiMockPaySchema.parse(request.body);

    const rows = await db
      .select()
      .from(upiQrs)
      .where(and(eq(upiQrs.id, body.qrId), eq(upiQrs.workspaceId, ws.id)))
      .limit(1);

    if (rows.length === 0) {
      throw new TrestleError(404, ERROR_CODES.NOT_FOUND, 'UPI QR not found');
    }
    const qr = rows[0];

    if (qr.expiresAt && qr.expiresAt.getTime() < Date.now()) {
      await db.update(upiQrs).set({ status: 'EXPIRED' }).where(eq(upiQrs.id, qr.id));
      throw new TrestleError(409, ERROR_CODES.QR_EXPIRED, 'UPI QR has expired');
    }

    if (qr.qrType === 'DYNAMIC' && qr.status === 'PAID') {
      throw new TrestleError(409, ERROR_CODES.QR_ALREADY_PAID, 'Dynamic QR has already been paid');
    }

    const amountPaise =
      qr.amountPaise !== null
        ? qr.amountPaise
        : body.amount
          ? inrStringToPaise(body.amount)
          : 0n;

    if (amountPaise <= 0n) {
      throw new TrestleError(400, ERROR_CODES.VALIDATION_ERROR, 'Valid positive payment amount is required');
    }

    const paymentId = `pay_${crypto.randomBytes(10).toString('hex')}`;

    // TPV enforcement
    if (qr.tpvAccountNumber && qr.tpvIfsc) {
      if (
        body.payerAccountNumber !== qr.tpvAccountNumber ||
        body.payerIfsc?.toUpperCase() !== qr.tpvIfsc.toUpperCase()
      ) {
        await db.insert(upiPayments).values({
          id: paymentId,
          workspaceId: ws.id,
          qrId: qr.id,
          status: 'FAILED',
          amountPaise,
          payerVpa: body.payerVpa,
          payerAccountNumber: body.payerAccountNumber ?? null,
          payerIfsc: body.payerIfsc ?? null,
          failureCode: 'TPV_ERROR',
          failureReason: 'Payer bank account / IFSC does not match Third-Party Validation (TPV) mandate.',
        });

        await enqueueWebhook(db, ws, 'PAYMENT_FAILED', {
          paymentId,
          qrId: qr.id,
          failureCode: 'TPV_ERROR',
        });

        throw new TrestleError(
          422,
          ERROR_CODES.TPV_ERROR,
          'Payer account/IFSC does not match TPV-whitelisted account.',
          { paymentId },
        );
      }
    }

    // Explicit failure simulation
    if (body.outcome !== 'SUCCESS') {
      const reason = FAILURE_REASONS[body.outcome] || 'Simulated UPI failure';
      const [failedPay] = await db
        .insert(upiPayments)
        .values({
          id: paymentId,
          workspaceId: ws.id,
          qrId: qr.id,
          status: 'FAILED',
          amountPaise,
          payerVpa: body.payerVpa,
          payerAccountNumber: body.payerAccountNumber ?? null,
          payerIfsc: body.payerIfsc ?? null,
          failureCode: body.outcome,
          failureReason: reason,
        })
        .returning();

      await enqueueWebhook(db, ws, 'PAYMENT_FAILED', {
        paymentId: failedPay.id,
        qrId: qr.id,
        failureCode: body.outcome,
        failureReason: reason,
      });

      return reply.status(200).send({
        payment: {
          ...failedPay,
          amount: paiseToInrString(failedPay.amountPaise),
          amountPaise: failedPay.amountPaise.toString(),
        },
      });
    }

    // Delayed settlement
    if (body.delaySeconds > 0) {
      const settleAfter = new Date(Date.now() + body.delaySeconds * 1000);
      const [pendingPay] = await db
        .insert(upiPayments)
        .values({
          id: paymentId,
          workspaceId: ws.id,
          qrId: qr.id,
          status: 'PENDING_SETTLEMENT',
          amountPaise,
          payerVpa: body.payerVpa,
          payerAccountNumber: body.payerAccountNumber ?? null,
          payerIfsc: body.payerIfsc ?? null,
          settleAfter,
        })
        .returning();

      return reply.status(202).send({
        payment: {
          ...pendingPay,
          amount: paiseToInrString(pendingPay.amountPaise),
          amountPaise: pendingPay.amountPaise.toString(),
        },
      });
    }

    const rrn = generateRrn();

    // Connected World: run ClearingHouse solvency check & double-entry posting
    if (ws.worldMode !== 'CLASSIC_STUB') {
      const payerRes =
        body.payerAccountNumber && body.payerIfsc
          ? await resolveIdentity(db, ws.id, 'ACCOUNT_IFSC', `${body.payerAccountNumber}:${body.payerIfsc}`)
          : body.payerVpa?.endsWith('@openaa')
            ? await resolveIdentity(db, ws.id, 'VUA', body.payerVpa)
            : body.payerVpa
              ? await resolveIdentity(db, ws.id, 'VPA', body.payerVpa)
              : ({ tier: 'FALLBACK' } as const);

      const payeeRes = await resolveIdentity(db, ws.id, 'VPA', qr.payeeVpa);

      const sourceParty =
        payerRes.tier === 'LIVE_ENTITY' && payerRes.account
          ? ({ type: 'MOCK_ACCOUNT', accountId: payerRes.account.id } as const)
          : ({ type: 'EXTERNAL_WORLD', label: body.payerVpa || 'External Payer' } as const);

      const destParty =
        payeeRes.tier === 'LIVE_ENTITY' && payeeRes.account
          ? ({ type: 'MOCK_ACCOUNT', accountId: payeeRes.account.id } as const)
          : ({ type: 'EXTERNAL_WORLD', label: qr.payeeVpa } as const);

      if (sourceParty.type === 'MOCK_ACCOUNT' || destParty.type === 'MOCK_ACCOUNT') {
        const clr = await executeTransfer(db, {
          workspaceId: ws.id,
          rail: 'UPI',
          utr: rrn,
          source: sourceParty,
          destination: destParty,
          amountPaise,
          narrationDebit: `UPI/DR/${rrn}/${qr.payeeName}/${qr.payeeVpa}`,
          narrationCredit: `UPI/CR/${rrn}/${body.payerVpa || 'PAYER'}/QR_${qr.id}`,
          relatedObjectId: paymentId,
        });

        if (!clr.ok) {
          const [failedPay] = await db
            .insert(upiPayments)
            .values({
              id: paymentId,
              workspaceId: ws.id,
              qrId: qr.id,
              status: 'FAILED',
              amountPaise,
              payerVpa: body.payerVpa,
              payerAccountNumber: body.payerAccountNumber ?? null,
              payerIfsc: body.payerIfsc ?? null,
              failureCode: clr.failureCode || 'U30',
              failureReason: clr.failureReason || 'Insufficient funds in payer account',
            })
            .returning();

          await enqueueWebhook(db, ws, 'PAYMENT_FAILED', {
            paymentId: failedPay.id,
            qrId: qr.id,
            failureCode: failedPay.failureCode,
            failureReason: failedPay.failureReason,
          });

          return reply.status(200).send({
            payment: {
              ...failedPay,
              amount: paiseToInrString(failedPay.amountPaise),
              amountPaise: failedPay.amountPaise.toString(),
            },
          });
        }
      }
    }

    // Immediate SUCCESS — atomic conditional claim for DYNAMIC QR to prevent double-spend race
    if (qr.qrType === 'DYNAMIC') {
      const claimedQr = await db
        .update(upiQrs)
        .set({ status: 'PAID' })
        .where(and(eq(upiQrs.id, qr.id), eq(upiQrs.workspaceId, ws.id), eq(upiQrs.status, 'ACTIVE')))
        .returning();

      if (claimedQr.length === 0) {
        const latest = await db.select().from(upiQrs).where(eq(upiQrs.id, qr.id)).limit(1);
        if (latest[0]?.status === 'EXPIRED') {
          throw new TrestleError(409, ERROR_CODES.QR_EXPIRED, 'UPI QR has expired');
        }
        throw new TrestleError(409, ERROR_CODES.QR_ALREADY_PAID, 'Dynamic QR has already been paid');
      }
    }

    const [paid] = await db
      .insert(upiPayments)
      .values({
        id: paymentId,
        workspaceId: ws.id,
        qrId: qr.id,
        status: 'PAID',
        amountPaise,
        payerVpa: body.payerVpa,
        payerAccountNumber: body.payerAccountNumber ?? null,
        payerIfsc: body.payerIfsc ?? null,
        rrn,
        settledAt: new Date(),
      })
      .returning();

    await enqueueWebhook(db, ws, 'PAYMENT_SUCCESS', {
      paymentId: paid.id,
      qrId: qr.id,
      amount: paiseToInrString(paid.amountPaise),
      rrn,
      payerVpa: paid.payerVpa,
    });

    return reply.status(200).send({
      payment: {
        ...paid,
        amount: paiseToInrString(paid.amountPaise),
        amountPaise: paid.amountPaise.toString(),
      },
    });
  });

  // --- UPI AutoPay Mandate APIs ---
  app.post('/api/v2/mandates', async (request, reply) => {
    const ws = request.workspace!;
    const body = UpiMandateCreateSchema.parse(request.body);
    const id = `mnd_${crypto.randomBytes(10).toString('hex')}`;
    const maxAmountPaise = inrStringToPaise(body.maxAmount);

    const [created] = await db
      .insert(upiMandates)
      .values({
        id,
        workspaceId: ws.id,
        status: 'CREATED',
        vpa: body.vpa,
        maxAmountPaise,
        frequency: body.frequency,
        startDate: body.startDate,
        endDate: body.endDate,
      })
      .returning();

    return reply.status(201).send({
      mandate: {
        ...created,
        maxAmount: paiseToInrString(created.maxAmountPaise),
        maxAmountPaise: created.maxAmountPaise.toString(),
        hostedMandateUrl: `/sim/upi/mandate/${created.id}`,
      },
    });
  });

  app.get('/api/v2/mandates', async (request) => {
    const ws = request.workspace!;
    const rows = await db
      .select()
      .from(upiMandates)
      .where(eq(upiMandates.workspaceId, ws.id))
      .orderBy(desc(upiMandates.createdAt));

    return {
      mandates: rows.map((m) => ({
        ...m,
        maxAmount: paiseToInrString(m.maxAmountPaise),
        maxAmountPaise: m.maxAmountPaise.toString(),
      })),
    };
  });

  app.get<{ Params: { id: string } }>('/api/v2/mandates/:id', async (request) => {
    const ws = request.workspace!;
    const rows = await db
      .select()
      .from(upiMandates)
      .where(and(eq(upiMandates.id, request.params.id), eq(upiMandates.workspaceId, ws.id)))
      .limit(1);

    if (rows.length === 0) {
      throw new TrestleError(404, ERROR_CODES.NOT_FOUND, 'Mandate not found');
    }
    const m = rows[0];
    const executions = await db
      .select()
      .from(upiMandateExecutions)
      .where(eq(upiMandateExecutions.mandateId, m.id))
      .orderBy(desc(upiMandateExecutions.executedAt));

    return {
      mandate: {
        ...m,
        maxAmount: paiseToInrString(m.maxAmountPaise),
        maxAmountPaise: m.maxAmountPaise.toString(),
      },
      executions: executions.map((e) => ({
        ...e,
        amount: paiseToInrString(e.amountPaise),
        amountPaise: e.amountPaise.toString(),
      })),
    };
  });

  app.post<{ Params: { id: string } }>('/api/v2/sim/mandates/:id/decide', async (request) => {
    const ws = request.workspace!;
    const body = z.object({ action: z.enum(['APPROVE', 'REJECT']) }).parse(request.body);
    const nextStatus = body.action === 'APPROVE' ? 'ACTIVE' : 'REJECTED';

    const [updated] = await db
      .update(upiMandates)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(and(eq(upiMandates.id, request.params.id), eq(upiMandates.workspaceId, ws.id)))
      .returning();

    if (!updated) throw new TrestleError(404, ERROR_CODES.NOT_FOUND, 'Mandate not found');

    await enqueueWebhook(db, ws, 'MANDATE_STATUS_UPDATE', {
      mandateId: updated.id,
      status: updated.status,
    });

    return {
      mandate: {
        ...updated,
        maxAmount: paiseToInrString(updated.maxAmountPaise),
        maxAmountPaise: updated.maxAmountPaise.toString(),
      },
    };
  });

  app.post<{ Params: { id: string } }>('/api/v2/mandates/:id/notify', async (request) => {
    const ws = request.workspace!;
    const [updated] = await db
      .update(upiMandates)
      .set({ lastPreDebitNotifiedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(upiMandates.id, request.params.id), eq(upiMandates.workspaceId, ws.id)))
      .returning();

    if (!updated) throw new TrestleError(404, ERROR_CODES.NOT_FOUND, 'Mandate not found');

    await enqueueWebhook(db, ws, 'MANDATE_PRE_DEBIT_NOTIFIED', {
      mandateId: updated.id,
      notifiedAt: updated.lastPreDebitNotifiedAt?.toISOString(),
    });

    return { notified: true, mandateId: updated.id };
  });

  app.post<{ Params: { id: string } }>('/api/v2/mandates/:id/execute', async (request) => {
    const ws = request.workspace!;
    const body = z
      .object({ amount: z.string().regex(/^\d+(\.\d{1,2})?$/) })
      .parse(request.body);

    const rows = await db
      .select()
      .from(upiMandates)
      .where(and(eq(upiMandates.id, request.params.id), eq(upiMandates.workspaceId, ws.id)))
      .limit(1);

    if (rows.length === 0) throw new TrestleError(404, ERROR_CODES.NOT_FOUND, 'Mandate not found');
    const mandate = rows[0];

    if (mandate.status !== 'ACTIVE') {
      throw new TrestleError(409, ERROR_CODES.MANDATE_NOT_ACTIVE, `Mandate is ${mandate.status}`);
    }

    const amountPaise = inrStringToPaise(body.amount);
    if (amountPaise > mandate.maxAmountPaise) {
      throw new TrestleError(
        422,
        ERROR_CODES.AMOUNT_EXCEEDS_MANDATE,
        `Requested amount ${body.amount} exceeds mandate maxAmount ${paiseToInrString(mandate.maxAmountPaise)}.`,
      );
    }

    if (!ws.fastForwardPreDebit && !mandate.lastPreDebitNotifiedAt) {
      throw new TrestleError(
        409,
        ERROR_CODES.PRE_DEBIT_REQUIRED,
        'Pre-debit notification required before executing mandate when fastForwardPreDebit is false.',
      );
    }

    const rrn = generateRrn();
    const execId = `mexec_${crypto.randomBytes(8).toString('hex')}`;
    const [exec] = await db
      .insert(upiMandateExecutions)
      .values({
        id: execId,
        mandateId: mandate.id,
        amountPaise,
        status: 'SUCCESS',
        rrn,
      })
      .returning();

    await enqueueWebhook(db, ws, 'MANDATE_EXECUTION_SUCCESS', {
      mandateId: mandate.id,
      executionId: exec.id,
      amount: paiseToInrString(amountPaise),
      rrn,
    });

    return {
      execution: {
        ...exec,
        amount: paiseToInrString(exec.amountPaise),
        amountPaise: exec.amountPaise.toString(),
      },
    };
  });

  app.post<{ Params: { id: string } }>('/api/v2/mandates/:id/pause', async (request) => {
    const ws = request.workspace!;
    const [updated] = await db
      .update(upiMandates)
      .set({ status: 'PAUSED', updatedAt: new Date() })
      .where(and(eq(upiMandates.id, request.params.id), eq(upiMandates.workspaceId, ws.id)))
      .returning();
    if (!updated) throw new TrestleError(404, ERROR_CODES.NOT_FOUND, 'Mandate not found');
    return { mandate: updated };
  });

  app.post<{ Params: { id: string } }>('/api/v2/mandates/:id/revoke', async (request) => {
    const ws = request.workspace!;
    const [updated] = await db
      .update(upiMandates)
      .set({ status: 'REVOKED', updatedAt: new Date() })
      .where(and(eq(upiMandates.id, request.params.id), eq(upiMandates.workspaceId, ws.id)))
      .returning();
    if (!updated) throw new TrestleError(404, ERROR_CODES.NOT_FOUND, 'Mandate not found');
    return { mandate: updated };
  });
}
