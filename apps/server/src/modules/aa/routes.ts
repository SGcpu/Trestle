import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { z } from 'zod';
import {
  ConsentCreateSchema,
  ConsentDecideSchema,
  FiSessionCreateSchema,
  OpenSetuError,
  ERROR_CODES,
} from '@opensetu/shared';
import type { DbConnection } from '../../db/client.js';
import {
  consents,
  fiSessions,
  fipInstitutions,
  mockAccounts,
  mockCustomers,
  systemKeys,
  workspaces,
} from '../../db/schema.js';
import { DEFAULT_KID } from '../../db/seed.js';
import { signDetachedJws } from '../../crypto/jws.js';
import { parseX25519PublicKey, xorNonces } from '../../crypto/rebit-ecdh.js';
import { enforceDetachedJwsIfStrict } from '../../middleware/jws-guard.js';
import { enqueueWebhook } from '../webhooks/service.js';
import {
  injectTransactionAndRebalance,
  listPersonasWithAccounts,
  updateFipInstitution,
} from './fip-service.js';

export function registerAaRoutes(app: FastifyInstance, conn: DbConnection): void {
  const { db } = conn;

  // --- Consent APIs ---
  app.post('/api/v2/consents', async (request, reply) => {
    const ws = request.workspace!;
    const body = ConsentCreateSchema.parse(request.body);

    const id = `cns_${crypto.randomBytes(10).toString('hex')}`;
    const consentHandle = `ch_${crypto.randomBytes(10).toString('hex')}`;
    const now = new Date();
    const consentExpiry = body.consentExpiry
      ? new Date(body.consentExpiry)
      : new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    const [created] = await db
      .insert(consents)
      .values({
        id,
        workspaceId: ws.id,
        consentHandle,
        vua: body.vua,
        status: 'PENDING',
        fetchType: body.fetchType,
        consentMode: body.consentMode,
        fiTypes: body.fiTypes,
        purposeJson: body.purpose,
        dataRangeFrom: new Date(body.dataRange.from),
        dataRangeTo: new Date(body.dataRange.to),
        consentStart: now,
        consentExpiry,
        redirectUrl: body.redirectUrl ?? null,
        webhookUrl: body.webhookUrl ?? null,
        traceId: request.traceId,
      })
      .returning();

    await enqueueWebhook(
      db,
      ws,
      'CONSENT_CREATED',
      {
        id: created.id,
        consentHandle: created.consentHandle,
        status: created.status,
        vua: created.vua,
      },
      created.webhookUrl,
    );

    const proto = request.headers['x-forwarded-proto'] || 'http';
    const host = request.headers.host || 'localhost:4000';

    return reply.status(201).send({
      id: created.id,
      consentHandle: created.consentHandle,
      status: created.status,
      vua: created.vua,
      hostedConsentUrl: `${proto}://${host}/consent/${created.id}`,
      traceId: created.traceId,
      createdAt: created.createdAt.toISOString(),
    });
  });

  app.get('/api/v2/consents', async (request) => {
    const ws = request.workspace!;
    const rows = await db
      .select()
      .from(consents)
      .where(eq(consents.workspaceId, ws.id))
      .orderBy(desc(consents.createdAt))
      .limit(100);
    return { consents: rows };
  });

  app.get<{ Params: { id: string } }>('/api/v2/consents/:id', async (request) => {
    const ws = request.workspace!;
    const rows = await db
      .select()
      .from(consents)
      .where(
        and(
          eq(consents.workspaceId, ws.id),
          or(
            eq(consents.id, request.params.id),
            eq(consents.consentHandle, request.params.id),
            eq(consents.consentId, request.params.id),
          ),
        ),
      )
      .limit(1);

    if (rows.length === 0) {
      throw new OpenSetuError(404, ERROR_CODES.CONSENT_NOT_FOUND, 'Consent not found');
    }
    const consent = rows[0];

    // Also find matching customer accounts for the Hosted Consent UI
    const custRows = await db
      .select()
      .from(mockCustomers)
      .where(and(eq(mockCustomers.workspaceId, ws.id), eq(mockCustomers.vua, consent.vua)))
      .limit(1);

    const availableAccounts =
      custRows.length > 0
        ? await db
            .select()
            .from(mockAccounts)
            .where(eq(mockAccounts.customerId, custRows[0].id))
        : [];

    return {
      consent,
      customer: custRows[0] ?? null,
      availableAccounts: availableAccounts.map((a) => ({
        id: a.id,
        fipId: a.fipId,
        fiType: a.fiType,
        accType: a.accType,
        maskedAccNumber: a.maskedAccNumber,
        linkRefNumber: a.linkRefNumber,
      })),
    };
  });

  app.post<{ Params: { id: string } }>('/api/v2/consents/:id/revoke', async (request) => {
    const ws = request.workspace!;
    const [updated] = await db
      .update(consents)
      .set({ status: 'REVOKED', updatedAt: new Date() })
      .where(and(eq(consents.id, request.params.id), eq(consents.workspaceId, ws.id)))
      .returning();
    if (!updated) throw new OpenSetuError(404, ERROR_CODES.CONSENT_NOT_FOUND, 'Consent not found');

    await enqueueWebhook(
      db,
      ws,
      'CONSENT_STATUS_UPDATE',
      { id: updated.id, consentId: updated.consentId, status: updated.status },
      updated.webhookUrl,
    );
    return { consent: updated };
  });

  app.post<{ Params: { id: string } }>('/api/v2/consents/:id/pause', async (request) => {
    const ws = request.workspace!;
    const [updated] = await db
      .update(consents)
      .set({ status: 'PAUSED', updatedAt: new Date() })
      .where(
        and(
          eq(consents.id, request.params.id),
          eq(consents.workspaceId, ws.id),
          eq(consents.status, 'ACTIVE'),
        ),
      )
      .returning();
    if (!updated) {
      throw new OpenSetuError(409, ERROR_CODES.CONSENT_INVALID_STATE, 'Only ACTIVE consents can be paused');
    }

    await enqueueWebhook(
      db,
      ws,
      'CONSENT_STATUS_UPDATE',
      { id: updated.id, consentId: updated.consentId, status: updated.status },
      updated.webhookUrl,
    );
    return { consent: updated };
  });

  app.post<{ Params: { id: string } }>('/api/v2/consents/:id/resume', async (request) => {
    const ws = request.workspace!;
    const [updated] = await db
      .update(consents)
      .set({ status: 'ACTIVE', updatedAt: new Date() })
      .where(
        and(
          eq(consents.id, request.params.id),
          eq(consents.workspaceId, ws.id),
          eq(consents.status, 'PAUSED'),
        ),
      )
      .returning();
    if (!updated) {
      throw new OpenSetuError(409, ERROR_CODES.CONSENT_INVALID_STATE, 'Only PAUSED consents can be resumed');
    }

    await enqueueWebhook(
      db,
      ws,
      'CONSENT_STATUS_UPDATE',
      { id: updated.id, consentId: updated.consentId, status: updated.status },
      updated.webhookUrl,
    );
    return { consent: updated };
  });

  // Hosted Consent UI decision endpoint
  app.post<{ Params: { id: string } }>('/api/v2/sim/consents/:id/decide', async (request) => {
    const ws = request.workspace!;
    const body = ConsentDecideSchema.parse(request.body);

    const rows = await db
      .select()
      .from(consents)
      .where(and(eq(consents.id, request.params.id), eq(consents.workspaceId, ws.id)))
      .limit(1);

    if (rows.length === 0) {
      throw new OpenSetuError(404, ERROR_CODES.CONSENT_NOT_FOUND, 'Consent not found');
    }
    const consent = rows[0];

    if (body.action === 'REJECT' || body.action === 'EXPIRE') {
      const nextStatus = body.action === 'REJECT' ? 'REJECTED' : 'EXPIRED';
      const [updated] = await db
        .update(consents)
        .set({ status: nextStatus, updatedAt: new Date() })
        .where(eq(consents.id, consent.id))
        .returning();

      await enqueueWebhook(
        db,
        ws,
        'CONSENT_STATUS_UPDATE',
        { id: updated.id, consentHandle: updated.consentHandle, status: updated.status },
        updated.webhookUrl,
      );
      return { consent: updated };
    }

    // APPROVE
    let linkedIds = body.linkedAccountIds ?? [];
    if (linkedIds.length === 0) {
      const custRows = await db
        .select()
        .from(mockCustomers)
        .where(and(eq(mockCustomers.workspaceId, ws.id), eq(mockCustomers.vua, consent.vua)))
        .limit(1);

      if (custRows.length > 0) {
        const accs = await db
          .select()
          .from(mockAccounts)
          .where(
            and(
              eq(mockAccounts.customerId, custRows[0].id),
              inArray(mockAccounts.fiType, consent.fiTypes),
            ),
          );
        linkedIds = accs.map((a) => a.id);
      }
    }

    const consentId = `cid_${crypto.randomBytes(10).toString('hex')}`;
    const artefactJson = {
      ver: '2.0',
      txnid: consent.traceId,
      consentId,
      status: 'ACTIVE',
      createTimestamp: new Date().toISOString(),
      ConsentDetail: {
        consentStart: consent.consentStart.toISOString(),
        consentExpiry: consent.consentExpiry.toISOString(),
        consentMode: consent.consentMode,
        fetchType: consent.fetchType,
        consentTypes: ['PROFILE', 'SUMMARY', 'TRANSACTIONS'],
        fiTypes: consent.fiTypes,
        Customer: { id: consent.vua },
        Purpose: consent.purposeJson,
        FIDataRange: {
          from: consent.dataRangeFrom.toISOString(),
          to: consent.dataRangeTo.toISOString(),
        },
        Accounts: linkedIds,
      },
    };

    const [savedArtefactRow] = await db
      .update(consents)
      .set({
        status: 'ACTIVE',
        consentId,
        linkedAccountIds: linkedIds,
        artefactJson,
        updatedAt: new Date(),
      })
      .where(eq(consents.id, consent.id))
      .returning();

    const keyRows = await db
      .select()
      .from(systemKeys)
      .where(eq(systemKeys.kid, DEFAULT_KID))
      .limit(1);

    const signedConsentJws =
      keyRows.length > 0
        ? signDetachedJws(
            Buffer.from(JSON.stringify(savedArtefactRow.artefactJson), 'utf8'),
            keyRows[0].privatePem,
            DEFAULT_KID,
          )
        : null;

    const [updated] = await db
      .update(consents)
      .set({ signedConsentJws })
      .where(eq(consents.id, consent.id))
      .returning();

    await enqueueWebhook(
      db,
      ws,
      'CONSENT_STATUS_UPDATE',
      {
        id: updated.id,
        consentHandle: updated.consentHandle,
        consentId: updated.consentId,
        status: updated.status,
      },
      updated.webhookUrl,
    );

    return { consent: updated };
  });

  // --- FI Session APIs ---
  app.post('/api/v2/sessions', async (request, reply) => {
    const ws = request.workspace!;
    await enforceDetachedJwsIfStrict(ws, request);
    const body = FiSessionCreateSchema.parse(request.body);

    const consentRows = await db
      .select()
      .from(consents)
      .where(
        and(
          eq(consents.workspaceId, ws.id),
          or(eq(consents.id, body.consentId), eq(consents.consentId, body.consentId)),
        ),
      )
      .limit(1);

    if (consentRows.length === 0) {
      throw new OpenSetuError(404, ERROR_CODES.CONSENT_NOT_FOUND, 'Consent not found');
    }
    const consent = consentRows[0];

    if (consent.status !== 'ACTIVE') {
      throw new OpenSetuError(
        409,
        ERROR_CODES.CONSENT_NOT_ACTIVE,
        `Consent is ${consent.status}; must be ACTIVE to create an FI session.`,
      );
    }

    if (consent.consentExpiry.getTime() < Date.now()) {
      await db.update(consents).set({ status: 'EXPIRED' }).where(eq(consents.id, consent.id));
      throw new OpenSetuError(409, ERROR_CODES.CONSENT_EXPIRED, 'Consent has expired');
    }

    if (ws.cryptoMode === 'STRICT_REBIT' && !body.KeyMaterial) {
      throw new OpenSetuError(
        400,
        ERROR_CODES.INVALID_KEY_MATERIAL,
        'KeyMaterial is required when workspace cryptoMode is STRICT_REBIT.',
      );
    }

    if (body.KeyMaterial) {
      // Validate X25519 key & 32-byte nonce upfront
      parseX25519PublicKey(body.KeyMaterial.DHPublicKey.KeyValue, 'base64');
      const nonceBuf = Buffer.from(body.KeyMaterial.Nonce, 'base64');
      xorNonces(nonceBuf, Buffer.alloc(32));
    }

    const sessionId = `fis_${crypto.randomBytes(10).toString('hex')}`;
    const [created] = await db
      .insert(fiSessions)
      .values({
        id: sessionId,
        workspaceId: ws.id,
        consentId: consent.id,
        status: 'PENDING',
        cryptoMode: ws.cryptoMode,
        dataRangeFrom: body.dataRange ? new Date(body.dataRange.from) : consent.dataRangeFrom,
        dataRangeTo: body.dataRange ? new Date(body.dataRange.to) : consent.dataRangeTo,
        fiuKeyMaterial: (body.KeyMaterial as Record<string, unknown>) ?? null,
      })
      .returning();

    await db
      .update(consents)
      .set({ useCount: consent.useCount + 1, updatedAt: new Date() })
      .where(eq(consents.id, consent.id));

    return reply.status(201).send({
      sessionId: created.id,
      consentId: consent.id,
      status: created.status,
      cryptoMode: created.cryptoMode,
      createdAt: created.createdAt.toISOString(),
    });
  });

  app.get<{ Params: { id: string } }>('/api/v2/sessions/:id', async (request) => {
    const ws = request.workspace!;
    const rows = await db
      .select()
      .from(fiSessions)
      .where(and(eq(fiSessions.id, request.params.id), eq(fiSessions.workspaceId, ws.id)))
      .limit(1);

    if (rows.length === 0) {
      throw new OpenSetuError(404, ERROR_CODES.NOT_FOUND, 'FI session not found');
    }
    const s = rows[0];
    const payload = (s.payloadJson ?? {}) as Record<string, unknown>;

    return {
      sessionId: s.id,
      consentId: s.consentId,
      status: s.status,
      cryptoMode: s.cryptoMode,
      errorCode: s.errorCode,
      KeyMaterial: s.fipKeyMaterial,
      ...(s.cryptoMode === 'STRICT_REBIT' ? {} : { data: payload.data }),
      ...(payload.encryptedFI !== undefined ? { encryptedFI: payload.encryptedFI } : {}),
      ...(payload.fipErrors !== undefined ? { fipErrors: payload.fipErrors } : {}),
      cryptoDebugTrace: s.cryptoDebugTrace,
      createdAt: s.createdAt.toISOString(),
      completedAt: s.completedAt?.toISOString() ?? null,
    };
  });

  // --- Mock FIP & Ledger Simulator APIs ---
  app.get('/api/v2/sim/fip/institutions', async () => {
    const rows = await db.select().from(fipInstitutions);
    return { institutions: rows };
  });

  app.patch<{ Params: { id: string } }>('/api/v2/sim/fip/institutions/:id', async (request) => {
    const body = z
      .object({
        status: z.enum(['ONLINE', 'DEGRADED', 'OFFLINE']).optional(),
        simulatedLatencyMs: z.number().int().min(0).max(10000).optional(),
      })
      .parse(request.body);
    const updated = await updateFipInstitution(db, request.params.id, body);
    return { institution: updated };
  });

  app.get('/api/v2/sim/fip/personas', async (request) => {
    const ws = request.workspace!;
    const personas = await listPersonasWithAccounts(db, ws.id);
    return { personas };
  });

  app.post('/api/v2/sim/fip/inject-transaction', async (request) => {
    const body = z
      .object({
        accountId: z.string().min(1),
        type: z.enum(['CREDIT', 'DEBIT']),
        mode: z
          .enum(['UPI', 'NEFT', 'IMPS', 'ATM', 'CARD', 'ACH', 'INTEREST', 'FT', 'OTHERS'])
          .default('UPI'),
        amount: z.string().regex(/^\d+(\.\d{1,2})?$/),
        narration: z.string().min(1),
        txnTimestamp: z.string().datetime().optional(),
      })
      .parse(request.body);

    return injectTransactionAndRebalance(db, {
      workspaceId: request.workspace!.id,
      accountId: body.accountId,
      type: body.type,
      mode: body.mode,
      amountInr: body.amount,
      narration: body.narration,
      txnTimestamp: body.txnTimestamp,
    });
  });

  // --- 1-Click Scenario Presets ---
  app.post<{ Params: { scenarioId: string } }>(
    '/api/v2/sim/scenarios/:scenarioId/trigger',
    async (request) => {
      const ws = request.workspace!;
      const { scenarioId } = request.params;
      const body = z
        .object({ accountId: z.string().optional() })
        .parse(request.body ?? {});

      if (scenarioId === 'fraud_mule_burst') {
        let targetAcc = body.accountId;
        if (!targetAcc) {
          const karanCust = await db
            .select()
            .from(mockCustomers)
            .where(and(eq(mockCustomers.workspaceId, ws.id), eq(mockCustomers.vua, '9876500006@openaa')))
            .limit(1);
          if (karanCust.length > 0) {
            const accs = await db
              .select()
              .from(mockAccounts)
              .where(eq(mockAccounts.customerId, karanCust[0].id))
              .limit(1);
            targetAcc = accs[0]?.id;
          }
        }
        if (!targetAcc) throw new OpenSetuError(404, ERROR_CODES.NOT_FOUND, 'Target account not found');
        await injectTransactionAndRebalance(db, {
          workspaceId: ws.id,
          accountId: targetAcc,
          type: 'CREDIT',
          mode: 'IMPS',
          amountInr: '120000.00',
          narration: 'IMPS/P2A/990011223344/SHELL ENTITY/YESB0000001/BURST IN',
        });
        for (let i = 1; i <= 5; i++) {
          await injectTransactionAndRebalance(db, {
            workspaceId: ws.id,
            accountId: targetAcc,
            type: 'DEBIT',
            mode: 'UPI',
            amountInr: '23500.00',
            narration: `UPI/DR/99001122335${i}/MULE${i}/YESB/mule${i}@ybl/BURST OUT`,
          });
        }
        return { scenarioId, status: 'TRIGGERED', targetAccount: targetAcc, injectedCount: 6 };
      }

      if (scenarioId === 'bank_outage_partial') {
        await updateFipInstitution(db, 'HDFC-FIP', { status: 'OFFLINE' });
        await updateFipInstitution(db, 'SBI-FIP', { status: 'DEGRADED', simulatedLatencyMs: 2500 });
        return { scenarioId, status: 'TRIGGERED', affectedFips: ['HDFC-FIP', 'SBI-FIP'] };
      }

      if (scenarioId === 'emi_bounce_event') {
        let targetAcc = body.accountId;
        if (!targetAcc) {
          const rohanCust = await db
            .select()
            .from(mockCustomers)
            .where(and(eq(mockCustomers.workspaceId, ws.id), eq(mockCustomers.vua, '9876500002@openaa')))
            .limit(1);
          if (rohanCust.length > 0) {
            const accs = await db
              .select()
              .from(mockAccounts)
              .where(eq(mockAccounts.customerId, rohanCust[0].id))
              .limit(1);
            targetAcc = accs[0]?.id;
          }
        }
        if (!targetAcc) throw new OpenSetuError(404, ERROR_CODES.NOT_FOUND, 'Target account not found');
        await injectTransactionAndRebalance(db, {
          workspaceId: ws.id,
          accountId: targetAcc,
          type: 'DEBIT',
          mode: 'ACH',
          amountInr: '18500.00',
          narration: 'ACH D-BAJAJ FINSERV EMI-RETURNED',
        });
        const penalty = await injectTransactionAndRebalance(db, {
          workspaceId: ws.id,
          accountId: targetAcc,
          type: 'DEBIT',
          mode: 'OTHERS',
          amountInr: '590.00',
          narration: 'ACH RTN CHG-INSUFFICIENT FUNDS-99812',
        });
        return { scenarioId, status: 'TRIGGERED', targetAccount: targetAcc, newBalance: penalty.newCurrentBalance };
      }

      if (scenarioId === 'webhook_retry_storm') {
        const events = [
          enqueueWebhook(db, ws, 'TEST_PING', { storm: 1 }),
          enqueueWebhook(db, ws, 'CONSENT_STATUS_UPDATE', { storm: 2, status: 'ACTIVE' }),
          enqueueWebhook(db, ws, 'PAYMENT_SUCCESS', { storm: 3, amount: '499.00' }),
        ];
        const ids = await Promise.all(events);
        return { scenarioId, status: 'TRIGGERED', deliveryIds: ids };
      }

      if (scenarioId === 'reset_all_healthy') {
        const allFips = await db.select().from(fipInstitutions);
        for (const fip of allFips) {
          await db
            .update(fipInstitutions)
            .set({ status: 'ONLINE', simulatedLatencyMs: 350 })
            .where(eq(fipInstitutions.id, fip.id));
        }
        await db
          .update(workspaces)
          .set({ latencyMs: 0, chaosRate: '0', updatedAt: new Date() })
          .where(eq(workspaces.id, ws.id));
        return { scenarioId, status: 'TRIGGERED', healthy: true };
      }

      throw new OpenSetuError(400, ERROR_CODES.VALIDATION_ERROR, `Unknown scenarioId: ${scenarioId}`);
    },
  );
}
