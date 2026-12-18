import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import QRCode from 'qrcode';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { TrestleError, ERROR_CODES, paiseToInrString } from '@trestle/shared';
import type { DbConnection } from '../../db/client.js';
import { digilockerRequests, reversePennyDrops, workspaces } from '../../db/schema.js';
import { buildNpciUpiUri } from '../upi/routes.js';
import { enqueueWebhook } from '../webhooks/service.js';
import { observabilityHub } from '../observability/hub.js';
import { jaroWinklerScore } from './routes.js';
import { resolveIdentity } from '../../world/identity-graph.js';

const VPA_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;

export async function processRpdRefunds(conn: DbConnection): Promise<void> {
  const { db } = conn;
  const now = new Date();
  const claimed = await db.execute(sql`
    UPDATE reverse_penny_drops
    SET status = 'REFUNDED', updated_at = NOW()
    WHERE id IN (
      SELECT id FROM reverse_penny_drops
      WHERE status = 'VERIFIED' AND refund_after <= NOW()
      ORDER BY refund_after ASC
      LIMIT 10
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id
  `);
  const claimedIds = (claimed.rows as Array<{ id: string }>).map((r) => r.id);
  if (claimedIds.length === 0) return;

  const due = await db.select().from(reversePennyDrops).where(inArray(reversePennyDrops.id, claimedIds));

  for (const rpd of due) {
    const refundUtr = `RFD${Math.floor(100000000000 + Math.random() * 899999999999)}`;
    await db
      .update(reversePennyDrops)
      .set({
        status: 'REFUNDED',
        refundUtr,
        updatedAt: now,
      })
      .where(eq(reversePennyDrops.id, rpd.id));

    const wsRows = await db.select().from(workspaces).where(eq(workspaces.id, rpd.workspaceId)).limit(1);
    if (wsRows.length > 0) {
      await enqueueWebhook(db, wsRows[0], 'RPD_REFUNDED', {
        rpdId: rpd.id,
        refundUtr,
        amount: paiseToInrString(rpd.amountPaise),
      });
    }
    observabilityHub.emitEvent('object.transition', {
      resourceId: rpd.id,
      resourceType: 'REVERSE_PENNY_DROP',
      status: 'REFUNDED',
    });
  }
}

export function registerRpdAndDigilockerRoutes(app: FastifyInstance, conn: DbConnection): void {
  const { db } = conn;

  // --- Reverse Penny Drop (RPD) ---
  app.post('/api/v2/verify/reverse-penny-drop', async (request, reply) => {
    const ws = request.workspace!;
    const body = z
      .object({
        expectedName: z.string().optional(),
        expiryMinutes: z.number().int().min(1).max(1440).default(10),
        redirectUrl: z.string().url().optional(),
      })
      .parse(request.body ?? {});

    const id = `rpd_${crypto.randomBytes(10).toString('hex')}`;
    const payeeVpa = 'rpd@openupi';
    const upiUri = buildNpciUpiUri({
      pa: payeeVpa,
      pn: 'Trestle RPD Verify',
      tr: id,
      tn: 'Rs 1 Bank Account Verification',
      am: '1.00',
      mc: '5999',
      mode: '15',
    });
    const shortUrl = `/sim/upi/rpd/${id}`;
    const expiresAt = new Date(Date.now() + body.expiryMinutes * 60_000);

    const [created] = await db
      .insert(reversePennyDrops)
      .values({
        id,
        workspaceId: ws.id,
        status: 'CREATED',
        payeeVpa,
        amountPaise: 100n,
        expectedName: body.expectedName ?? null,
        upiUri,
        shortUrl,
        redirectUrl: body.redirectUrl ?? null,
        expiresAt,
      })
      .returning();

    return reply.status(201).send({
      id: created.id,
      status: created.status,
      amount: paiseToInrString(created.amountPaise),
      payeeVpa: created.payeeVpa,
      upiUri: created.upiUri,
      shortUrl: created.shortUrl,
      qrImageUrl: `/api/v2/verify/reverse-penny-drop/${created.id}/image`,
      expiresAt: created.expiresAt.toISOString(),
    });
  });

  app.get('/api/v2/verify/reverse-penny-drop', async (request) => {
    const ws = request.workspace!;
    const rows = await db
      .select()
      .from(reversePennyDrops)
      .where(eq(reversePennyDrops.workspaceId, ws.id))
      .orderBy(desc(reversePennyDrops.createdAt))
      .limit(50);

    return {
      items: rows.map((r) => ({ ...r, amount: paiseToInrString(r.amountPaise), amountPaise: r.amountPaise.toString() })),
    };
  });

  app.get<{ Params: { id: string } }>('/api/v2/verify/reverse-penny-drop/:id', async (request) => {
    const ws = request.workspace!;
    const rows = await db
      .select()
      .from(reversePennyDrops)
      .where(and(eq(reversePennyDrops.id, request.params.id), eq(reversePennyDrops.workspaceId, ws.id)))
      .limit(1);

    if (rows.length === 0) {
      throw new TrestleError(404, ERROR_CODES.NOT_FOUND, 'Reverse Penny Drop request not found');
    }
    const r = rows[0];
    return {
      rpd: {
        ...r,
        amount: paiseToInrString(r.amountPaise),
        amountPaise: r.amountPaise.toString(),
      },
    };
  });

  app.get<{ Params: { id: string }; Querystring: { format?: string } }>(
    '/api/v2/verify/reverse-penny-drop/:id/image',
    async (request, reply) => {
      const ws = request.workspace!;
      const rows = await db
        .select()
        .from(reversePennyDrops)
        .where(and(eq(reversePennyDrops.id, request.params.id), eq(reversePennyDrops.workspaceId, ws.id)))
        .limit(1);
      if (rows.length === 0) throw new TrestleError(404, ERROR_CODES.NOT_FOUND, 'RPD not found');

      const format = (request.query.format || 'png').toLowerCase();
      if (format === 'svg') {
        const svg = await QRCode.toString(rows[0].upiUri, { type: 'svg', margin: 2, width: 240 });
        return reply.type('image/svg+xml').send(svg);
      }
      const png = await QRCode.toBuffer(rows[0].upiUri, { type: 'png', margin: 2, width: 240 });
      return reply.type('image/png').send(png);
    },
  );

  app.post<{ Params: { id: string } }>('/api/v2/sim/rpd/:id/complete', async (request) => {
    const ws = request.workspace!;
    const body = z
      .object({
        accountNumber: z.string().default('0000123456784821'),
        ifsc: z.string().default('HDFC0000001'),
        accountHolderName: z.string().default('AARAV DESHMUKH'),
        payerVpa: z.string().default('9876543210@openaa'),
      })
      .parse(request.body ?? {});

    const rows = await db
      .select()
      .from(reversePennyDrops)
      .where(and(eq(reversePennyDrops.id, request.params.id), eq(reversePennyDrops.workspaceId, ws.id)))
      .limit(1);
    if (rows.length === 0) throw new TrestleError(404, ERROR_CODES.NOT_FOUND, 'RPD not found');

    const rpd = rows[0];
    const paymentUtr = `${Math.floor(100000000000 + Math.random() * 899999999999)}`;
    const nameMatchScore = rpd.expectedName
      ? jaroWinklerScore(body.accountHolderName, rpd.expectedName)
      : 100;

    const [updated] = await db
      .update(reversePennyDrops)
      .set({
        status: 'VERIFIED',
        verifiedAccountNumber: body.accountNumber,
        verifiedIfsc: body.ifsc.toUpperCase(),
        verifiedAccountHolderName: body.accountHolderName.toUpperCase(),
        verifiedPayerVpa: body.payerVpa,
        nameMatchScore,
        paymentUtr,
        refundAfter: new Date(Date.now() + 1500),
        updatedAt: new Date(),
      })
      .where(eq(reversePennyDrops.id, rpd.id))
      .returning();

    await enqueueWebhook(db, ws, 'RPD_VERIFIED', {
      rpdId: updated.id,
      verifiedAccountNumber: updated.verifiedAccountNumber,
      verifiedIfsc: updated.verifiedIfsc,
      verifiedAccountHolderName: updated.verifiedAccountHolderName,
      nameMatchScore,
      paymentUtr,
    });

    observabilityHub.emitEvent('object.transition', {
      resourceId: updated.id,
      resourceType: 'REVERSE_PENNY_DROP',
      status: 'VERIFIED',
    });

    return {
      rpd: {
        ...updated,
        amount: paiseToInrString(updated.amountPaise),
        amountPaise: updated.amountPaise.toString(),
      },
    };
  });

  // --- VPA Validation ---
  app.post('/api/v2/verify/vpa', async (request) => {
    const body = z.object({ vpa: z.string().min(1) }).parse(request.body);
    const vpa = body.vpa.trim();

    if (!VPA_REGEX.test(vpa)) {
      throw new TrestleError(400, ERROR_CODES.VALIDATION_ERROR, 'Invalid VPA format');
    }

    const lower = vpa.toLowerCase();
    if (lower.startsWith('invalid@') || lower.includes('fail@')) {
      return { vpa, valid: false, status: 'INVALID_VPA' };
    }

    if (lower === 'merchant@openupi') {
      return {
        vpa,
        valid: true,
        status: 'VALID',
        isMerchant: true,
        mcc: '5812',
        registeredName: 'ACME COFFEE HOUSE',
        bankName: 'HDFC Bank',
        ifsc: 'HDFC0000001',
      };
    }

    const ws = request.workspace!;
    if (ws.worldMode !== 'CLASSIC_STUB') {
      const res = await resolveIdentity(db, ws.id, 'VPA', vpa);
      if (res.tier === 'LIVE_ENTITY') {
        return {
          vpa,
          valid: true,
          status: 'VALID',
          isMerchant: false,
          registeredName: res.customer.fullName.toUpperCase(),
          bankName: res.account?.fipId?.replace('-FIP', ' Bank') || 'HDFC Bank',
          ifsc: res.account?.ifscCode || 'HDFC0000001',
          customerId: res.customer.id,
        };
      }
    }

    return {
      vpa,
      valid: true,
      status: 'VALID',
      isMerchant: false,
      registeredName: lower.startsWith('9876543210') ? 'AARAV DESHMUKH' : 'SANDBOX UPI USER',
      bankName: 'HDFC Bank',
      ifsc: 'HDFC0000001',
    };
  });

  // --- Mock DigiLocker (OKYC) ---
  app.post('/api/v2/digilocker/requests', async (request, reply) => {
    const ws = request.workspace!;
    const body = z
      .object({
        requestedDocs: z
          .array(z.enum(['PAN', 'DRIVING_LICENSE', 'IDENTITY_CARD']))
          .min(1)
          .default(['PAN', 'DRIVING_LICENSE']),
        redirectUrl: z.string().url().optional(),
      })
      .parse(request.body ?? {});

    const id = `dl_${crypto.randomBytes(10).toString('hex')}`;
    const [created] = await db
      .insert(digilockerRequests)
      .values({
        id,
        workspaceId: ws.id,
        status: 'INITIATED',
        requestedDocs: body.requestedDocs,
        redirectUrl: body.redirectUrl ?? null,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      })
      .returning();

    return reply.status(201).send({
      id: created.id,
      status: created.status,
      requestedDocs: created.requestedDocs,
      hostedUrl: `/sim/digilocker/${created.id}`,
      createdAt: created.createdAt.toISOString(),
    });
  });

  app.get('/api/v2/digilocker/requests', async (request) => {
    const ws = request.workspace!;
    const rows = await db
      .select()
      .from(digilockerRequests)
      .where(eq(digilockerRequests.workspaceId, ws.id))
      .orderBy(desc(digilockerRequests.createdAt))
      .limit(50);
    return { requests: rows };
  });

  app.get<{ Params: { id: string } }>('/api/v2/digilocker/requests/:id', async (request) => {
    const ws = request.workspace!;
    const rows = await db
      .select()
      .from(digilockerRequests)
      .where(and(eq(digilockerRequests.id, request.params.id), eq(digilockerRequests.workspaceId, ws.id)))
      .limit(1);
    if (rows.length === 0) throw new TrestleError(404, ERROR_CODES.NOT_FOUND, 'DigiLocker request not found');
    return { request: rows[0] };
  });

  app.post<{ Params: { id: string } }>('/api/v2/sim/digilocker/:id/decide', async (request) => {
    const ws = request.workspace!;
    const body = z
      .object({
        action: z.enum(['APPROVE', 'REJECT']).default('APPROVE'),
        otp: z.string().optional(),
      })
      .parse(request.body ?? {});

    const rows = await db
      .select()
      .from(digilockerRequests)
      .where(and(eq(digilockerRequests.id, request.params.id), eq(digilockerRequests.workspaceId, ws.id)))
      .limit(1);
    if (rows.length === 0) throw new TrestleError(404, ERROR_CODES.NOT_FOUND, 'DigiLocker request not found');
    const dl = rows[0];

    if (body.action === 'REJECT') {
      const [updated] = await db
        .update(digilockerRequests)
        .set({ status: 'REJECTED', completedAt: new Date() })
        .where(eq(digilockerRequests.id, dl.id))
        .returning();
      return { request: updated };
    }

    if (body.otp !== '123456') {
      throw new TrestleError(400, ERROR_CODES.VALIDATION_ERROR, 'Invalid sandbox OTP (expected 123456)');
    }

    const docs: Record<string, unknown> = {};
    for (const docType of dl.requestedDocs) {
      if (docType === 'PAN') {
        const docPayload = {
          sandboxToken: 'SIM-DL-USER-01',
          panNumber: 'ABCPD1234E',
          name: 'AARAV DESHMUKH',
          dob: '1994-06-15',
          verifiedAt: new Date().toISOString(),
        };
        docs.PAN = {
          ...docPayload,
          sha256: crypto.createHash('sha256').update(JSON.stringify(docPayload)).digest('hex'),
        };
      } else if (docType === 'DRIVING_LICENSE') {
        const docPayload = {
          sandboxToken: 'SIM-DL-USER-01',
          licenseNumber: 'DL-MH02-2020-0019283',
          name: 'AARAV DESHMUKH',
          validUpto: '2040-06-14',
          vehicleClasses: ['LMV', 'MCWG'],
        };
        docs.DRIVING_LICENSE = {
          ...docPayload,
          sha256: crypto.createHash('sha256').update(JSON.stringify(docPayload)).digest('hex'),
        };
      } else if (docType === 'IDENTITY_CARD') {
        const docPayload = {
          sandboxToken: 'SIM-DL-USER-01',
          maskedId: 'XXXX-XXXX-4821',
          name: 'AARAV DESHMUKH',
          address: '402 Indiranagar 100ft Rd, Bengaluru, KA 560038',
        };
        docs.IDENTITY_CARD = {
          ...docPayload,
          sha256: crypto.createHash('sha256').update(JSON.stringify(docPayload)).digest('hex'),
        };
      }
    }

    const [updated] = await db
      .update(digilockerRequests)
      .set({
        status: 'APPROVED',
        documentsJson: docs,
        completedAt: new Date(),
      })
      .where(eq(digilockerRequests.id, dl.id))
      .returning();

    await enqueueWebhook(db, ws, 'DIGILOCKER_COMPLETED', {
      digilockerRequestId: updated.id,
      status: updated.status,
      requestedDocs: updated.requestedDocs,
    });

    return { request: updated };
  });
}
