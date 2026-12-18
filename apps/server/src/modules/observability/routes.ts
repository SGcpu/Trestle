import type { FastifyInstance } from 'fastify';
import { and, desc, eq, gte, lt } from 'drizzle-orm';
import { TrestleError, ERROR_CODES } from '@trestle/shared';
import type { DbConnection } from '../../db/client.js';
import {
  apiRequestLogs,
  bbpsBills,
  consents,
  digilockerRequests,
  esignRequests,
  fiSessions,
  reversePennyDrops,
  upiCollects,
  upiMandates,
  upiPayments,
  upiQrs,
  upiRefunds,
  webhookDeliveries,
  payouts,
  enachMandates,
  enachPresentments,
  bureauPullLogs,
  worldCausalEvents,
} from '../../db/schema.js';
import { observabilityHub, type StreamEvent } from './hub.js';

interface LifecycleStep {
  state: string;
  label: string;
  status: 'completed' | 'current' | 'upcoming' | 'failed';
  timestamp: string | null;
}

function buildSteps(
  flow: Array<{ state: string; label: string }>,
  currentStatus: string,
  createdAt: Date,
  updatedAt?: Date | null,
): LifecycleStep[] {
  const isFailed = ['REJECTED', 'REVOKED', 'EXPIRED', 'FAILED'].includes(currentStatus);
  const currentIdx = flow.findIndex((s) => s.state === currentStatus);

  return flow.map((step, idx) => {
    let status: LifecycleStep['status'] = 'upcoming';
    if (isFailed && currentStatus === step.state) {
      status = 'failed';
    } else if (currentIdx >= 0) {
      if (idx < currentIdx) status = 'completed';
      else if (idx === currentIdx) status = 'current';
    }
    return {
      state: step.state,
      label: step.label,
      status,
      timestamp:
        idx === 0
          ? createdAt.toISOString()
          : status === 'current' || status === 'completed'
            ? (updatedAt ?? createdAt).toISOString()
            : null,
    };
  });
}

function serializeBigInts(obj: unknown): unknown {
  return JSON.parse(
    JSON.stringify(obj, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)),
  );
}

export function registerObservabilityRoutes(app: FastifyInstance, conn: DbConnection): void {
  const { db } = conn;

  app.get<{ Querystring: { status?: string; limit?: string } }>('/api/v2/logs', async (request) => {
    const ws = request.workspace!;
    const limit = Math.min(Math.max(Number(request.query.limit || 100), 1), 500);
    const statusFilter = request.query.status;

    const conditions = [eq(apiRequestLogs.workspaceId, ws.id)];
    if (statusFilter === '2xx') {
      conditions.push(gte(apiRequestLogs.statusCode, 200), lt(apiRequestLogs.statusCode, 300));
    } else if (statusFilter === '4xx') {
      conditions.push(gte(apiRequestLogs.statusCode, 400), lt(apiRequestLogs.statusCode, 500));
    } else if (statusFilter === '5xx') {
      conditions.push(gte(apiRequestLogs.statusCode, 500));
    }

    const rows = await db
      .select()
      .from(apiRequestLogs)
      .where(and(...conditions))
      .orderBy(desc(apiRequestLogs.createdAt))
      .limit(limit);

    return { logs: rows };
  });

  app.delete('/api/v2/logs', async (request) => {
    const ws = request.workspace!;
    await db.delete(apiRequestLogs).where(eq(apiRequestLogs.workspaceId, ws.id));
    return { cleared: true };
  });

  // SSE Real-time Event Stream (scoped to active workspaceId)
  app.get('/api/v2/stream/events', async (request, reply) => {
    const queryWs = (request.query as { workspaceId?: string }).workspaceId;
    const targetWorkspaceId = queryWs || request.workspace?.id || 'dev_sandbox_01';

    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });

    const sendSse = (evt: StreamEvent) => {
      if (evt.data.workspaceId && evt.data.workspaceId !== targetWorkspaceId) {
        return;
      }
      reply.raw.write(`event: ${evt.type}\ndata: ${JSON.stringify(evt)}\n\n`);
    };

    reply.raw.write(
      `event: connected\ndata: ${JSON.stringify({ ok: true, workspaceId: targetWorkspaceId, timestamp: new Date().toISOString() })}\n\n`,
    );

    const onEvent = (evt: StreamEvent) => sendSse(evt);
    observabilityHub.on('event', onEvent);

    const keepalive = setInterval(() => {
      reply.raw.write(': ping\n\n');
    }, 15000);

    request.raw.on('close', () => {
      clearInterval(keepalive);
      observabilityHub.off('event', onEvent);
    });

    return reply.hijack();
  });

  // Unified Object Inspector
  app.get<{ Params: { resourceId: string } }>('/api/v2/inspector/:resourceId', async (request) => {
    const ws = request.workspace!;
    const id = request.params.resourceId.trim();

    let resourceType = 'UNKNOWN';
    let currentStatus = 'UNKNOWN';
    let lifecycleSteps: LifecycleStep[] = [];
    let object: unknown = null;

    if (id.startsWith('cns_')) {
      const rows = await db.select().from(consents).where(and(eq(consents.id, id), eq(consents.workspaceId, ws.id))).limit(1);
      if (rows.length > 0) {
        const c = rows[0];
        resourceType = 'CONSENT';
        currentStatus = c.status;
        object = c;
        lifecycleSteps = buildSteps(
          [
            { state: 'PENDING', label: 'Consent Created' },
            { state: 'ACTIVE', label: 'User Approved (JWS Signed)' },
            ...(c.status === 'PAUSED' ? [{ state: 'PAUSED', label: 'Consent Paused' }] : []),
            ...(['REJECTED', 'REVOKED', 'EXPIRED'].includes(c.status)
              ? [{ state: c.status, label: `Consent ${c.status}` }]
              : [{ state: 'REVOKED', label: 'Revoked / Expired' }]),
          ],
          c.status,
          c.createdAt,
          c.updatedAt,
        );
      }
    } else if (id.startsWith('fis_') || id.startsWith('ses_')) {
      const rows = await db.select().from(fiSessions).where(and(eq(fiSessions.id, id), eq(fiSessions.workspaceId, ws.id))).limit(1);
      if (rows.length > 0) {
        const s = rows[0];
        resourceType = 'FI_SESSION';
        currentStatus = s.status;
        object = s;
        lifecycleSteps = buildSteps(
          [
            { state: 'PENDING', label: 'Session Queued' },
            { state: 'PROCESSING', label: 'Fetching FIP Data' },
            {
              state: s.status === 'PARTIAL' ? 'PARTIAL' : s.status === 'FAILED' ? 'FAILED' : 'COMPLETED',
              label: s.status === 'PARTIAL' ? 'Partial Data Ready' : s.status === 'FAILED' ? 'FIP Fetch Failed' : 'FI Data Ready',
            },
          ],
          s.status,
          s.createdAt,
          s.completedAt,
        );
      }
    } else if (id.startsWith('qr_')) {
      const rows = await db.select().from(upiQrs).where(and(eq(upiQrs.id, id), eq(upiQrs.workspaceId, ws.id))).limit(1);
      if (rows.length > 0) {
        const q = rows[0];
        resourceType = 'UPI_QR';
        currentStatus = q.status;
        object = serializeBigInts(q);
        lifecycleSteps = buildSteps(
          [
            { state: 'ACTIVE', label: 'QR Generated' },
            { state: q.status === 'EXPIRED' ? 'EXPIRED' : 'PAID', label: q.status === 'EXPIRED' ? 'QR Expired' : 'Payment Settled' },
          ],
          q.status,
          q.createdAt,
          q.createdAt,
        );
      }
    } else if (id.startsWith('pay_')) {
      const rows = await db.select().from(upiPayments).where(and(eq(upiPayments.id, id), eq(upiPayments.workspaceId, ws.id))).limit(1);
      if (rows.length > 0) {
        const p = rows[0];
        resourceType = 'UPI_PAYMENT';
        currentStatus = p.status;
        object = serializeBigInts(p);
        lifecycleSteps = buildSteps(
          [
            { state: 'CREATED', label: 'Payment Initiated' },
            ...(p.status === 'PENDING_SETTLEMENT' ? [{ state: 'PENDING_SETTLEMENT', label: 'Pending Settlement' }] : []),
            { state: p.status === 'FAILED' ? 'FAILED' : 'PAID', label: p.status === 'FAILED' ? 'Payment Failed' : 'Paid & Settled' },
          ],
          p.status,
          p.createdAt,
          p.settledAt,
        );
      }
    } else if (id.startsWith('mnd_')) {
      const rows = await db.select().from(upiMandates).where(and(eq(upiMandates.id, id), eq(upiMandates.workspaceId, ws.id))).limit(1);
      if (rows.length > 0) {
        const m = rows[0];
        resourceType = 'UPI_MANDATE';
        currentStatus = m.status;
        object = serializeBigInts(m);
        lifecycleSteps = buildSteps(
          [
            { state: 'CREATED', label: 'Mandate Created' },
            { state: 'ACTIVE', label: 'User Authorized' },
            ...(['REJECTED', 'REVOKED', 'PAUSED'].includes(m.status) ? [{ state: m.status, label: m.status }] : []),
          ],
          m.status,
          m.createdAt,
          m.updatedAt,
        );
      }
    } else if (id.startsWith('esg_')) {
      const rows = await db.select().from(esignRequests).where(and(eq(esignRequests.id, id), eq(esignRequests.workspaceId, ws.id))).limit(1);
      if (rows.length > 0) {
        const e = rows[0];
        resourceType = 'ESIGN_REQUEST';
        currentStatus = e.status;
        object = e;
        lifecycleSteps = buildSteps(
          [
            { state: 'INITIATED', label: 'PDF Uploaded' },
            { state: e.status === 'REJECTED' ? 'REJECTED' : 'SIGNED', label: e.status === 'REJECTED' ? 'Rejected' : 'Signed & Stamped' },
          ],
          e.status,
          e.createdAt,
          e.completedAt,
        );
      }
    } else if (id.startsWith('bill_')) {
      const rows = await db.select().from(bbpsBills).where(and(eq(bbpsBills.id, id), eq(bbpsBills.workspaceId, ws.id))).limit(1);
      if (rows.length > 0) {
        const b = rows[0];
        resourceType = 'BBPS_BILL';
        currentStatus = b.status;
        object = serializeBigInts(b);
        lifecycleSteps = buildSteps(
          [
            { state: 'FETCHED', label: 'Bill Fetched' },
            { state: b.status === 'FAILED' ? 'FAILED' : 'PAID', label: b.status === 'FAILED' ? 'Payment Failed' : 'Bill Paid' },
          ],
          b.status,
          b.createdAt,
          b.paidAt,
        );
      }
    } else if (id.startsWith('rpd_')) {
      const rows = await db.select().from(reversePennyDrops).where(and(eq(reversePennyDrops.id, id), eq(reversePennyDrops.workspaceId, ws.id))).limit(1);
      if (rows.length > 0) {
        const r = rows[0];
        resourceType = 'REVERSE_PENNY_DROP';
        currentStatus = r.status;
        object = serializeBigInts(r);
        lifecycleSteps = buildSteps(
          [
            { state: 'CREATED', label: 'RPD Intent Created' },
            { state: 'VERIFIED', label: '₹1 Paid & Bank Verified' },
            { state: 'REFUNDED', label: '₹1 Auto-Refunded' },
          ],
          r.status,
          r.createdAt,
          r.updatedAt,
        );
      }
    } else if (id.startsWith('dl_')) {
      const rows = await db.select().from(digilockerRequests).where(and(eq(digilockerRequests.id, id), eq(digilockerRequests.workspaceId, ws.id))).limit(1);
      if (rows.length > 0) {
        const d = rows[0];
        resourceType = 'DIGILOCKER';
        currentStatus = d.status;
        object = d;
        lifecycleSteps = buildSteps(
          [
            { state: 'INITIATED', label: 'Request Created' },
            { state: d.status === 'REJECTED' ? 'REJECTED' : 'APPROVED', label: d.status === 'REJECTED' ? 'User Rejected' : 'Docs Verified' },
          ],
          d.status,
          d.createdAt,
          d.completedAt,
        );
      }
    } else if (id.startsWith('col_')) {
      const rows = await db.select().from(upiCollects).where(and(eq(upiCollects.id, id), eq(upiCollects.workspaceId, ws.id))).limit(1);
      if (rows.length > 0) {
        const c = rows[0];
        resourceType = 'UPI_COLLECT';
        currentStatus = c.status;
        object = serializeBigInts(c);
        lifecycleSteps = buildSteps(
          [
            { state: 'PENDING', label: 'Collect Sent' },
            { state: c.status === 'DECLINED' ? 'FAILED' : 'PAID', label: c.status === 'DECLINED' ? 'Declined' : 'Paid' },
          ],
          c.status,
          c.createdAt,
          c.updatedAt,
        );
      }
    } else if (id.startsWith('ref_')) {
      const rows = await db.select().from(upiRefunds).where(and(eq(upiRefunds.id, id), eq(upiRefunds.workspaceId, ws.id))).limit(1);
      if (rows.length > 0) {
        const r = rows[0];
        resourceType = 'UPI_REFUND';
        currentStatus = r.status;
        object = serializeBigInts(r);
        lifecycleSteps = buildSteps([{ state: 'PROCESSED', label: 'Refund Processed' }], r.status, r.createdAt, r.createdAt);
      }
    } else if (id.startsWith('pout_')) {
      const rows = await db.select().from(payouts).where(and(eq(payouts.id, id), eq(payouts.workspaceId, ws.id))).limit(1);
      if (rows.length > 0) {
        const p = rows[0];
        resourceType = 'PAYOUT';
        currentStatus = p.status;
        object = serializeBigInts(p);
        const terminal =
          p.status === 'FAILED'
            ? { state: 'FAILED', label: 'Beneficiary Failed (Refunded)' }
            : p.status === 'REVERSED'
              ? { state: 'REVERSED', label: 'Bank Reversed (Refunded)' }
              : p.status === 'CANCELLED'
                ? { state: 'CANCELLED', label: 'Cancelled' }
                : { state: 'PROCESSED', label: 'Settled (UTR Minted)' };
        lifecycleSteps = buildSteps(
          [
            ...(p.status === 'QUEUED' || p.status === 'CANCELLED'
              ? [{ state: 'QUEUED', label: 'Queued (Low Balance)' }]
              : []),
            { state: 'PROCESSING', label: `Processing (${p.mode})` },
            terminal,
          ],
          p.status,
          p.createdAt,
          p.reversedAt || p.processedAt || p.updatedAt,
        );
      }
    } else if (id.startsWith('enm_')) {
      const rows = await db.select().from(enachMandates).where(and(eq(enachMandates.id, id), eq(enachMandates.workspaceId, ws.id))).limit(1);
      if (rows.length > 0) {
        const m = rows[0];
        resourceType = 'ENACH_MANDATE';
        currentStatus = m.status;
        object = serializeBigInts(m);
        lifecycleSteps = buildSteps(
          [
            { state: 'INITIATED', label: 'Mandate Initiated' },
            {
              state: m.status === 'REJECTED' ? 'REJECTED' : 'ACTIVE',
              label: m.status === 'REJECTED' ? 'Rejected by Customer' : `UMRN Active (${m.umrn || 'Pending'})`,
            },
            ...(m.status === 'SUSPENDED' || m.status === 'CANCELLED'
              ? [{ state: m.status, label: `Mandate ${m.status}` }]
              : []),
          ],
          m.status,
          m.createdAt,
          m.updatedAt,
        );
      }
    } else if (id.startsWith('prs_')) {
      const rows = await db.select().from(enachPresentments).where(and(eq(enachPresentments.id, id), eq(enachPresentments.workspaceId, ws.id))).limit(1);
      if (rows.length > 0) {
        const pr = rows[0];
        resourceType = 'ENACH_PRESENTMENT';
        currentStatus = pr.status;
        object = serializeBigInts(pr);
        lifecycleSteps = buildSteps(
          [
            { state: 'SUBMITTED', label: `Batch ${pr.batchId}` },
            {
              state: pr.status,
              label: pr.npciCode ? `${pr.status} (NPCI ${pr.npciCode})` : `Settled (${pr.utr || 'UTR'})`,
            },
          ],
          pr.status,
          pr.createdAt,
          pr.settledAt || pr.createdAt,
        );
      }
    } else if (id.startsWith('bur_')) {
      const rows = await db.select().from(bureauPullLogs).where(and(eq(bureauPullLogs.id, id), eq(bureauPullLogs.workspaceId, ws.id))).limit(1);
      if (rows.length > 0) {
        const b = rows[0];
        resourceType = 'BUREAU_REPORT';
        currentStatus = b.score === -1 ? 'NTC' : String(b.score);
        object = b;
        lifecycleSteps = buildSteps(
          [{ state: currentStatus, label: `${b.bureauProvider} Report Pulled (Score: ${b.score})` }],
          currentStatus,
          b.createdAt,
          b.createdAt,
        );
      }
    }

    if (!object) {
      throw new TrestleError(404, ERROR_CODES.NOT_FOUND, `Object ${id} not found`);
    }

    const relatedRequests = await db
      .select()
      .from(apiRequestLogs)
      .where(and(eq(apiRequestLogs.workspaceId, ws.id), eq(apiRequestLogs.resourceId, id)))
      .orderBy(desc(apiRequestLogs.createdAt))
      .limit(20);

    const allDeliveries = await db
      .select()
      .from(webhookDeliveries)
      .where(eq(webhookDeliveries.workspaceId, ws.id))
      .orderBy(desc(webhookDeliveries.createdAt))
      .limit(50);

    const relatedWebhooks = allDeliveries.filter((w) => JSON.stringify(w.payloadJson).includes(id));

    const causalEvents = await db
      .select()
      .from(worldCausalEvents)
      .where(and(eq(worldCausalEvents.workspaceId, ws.id), eq(worldCausalEvents.sourceObjectId, id)))
      .orderBy(desc(worldCausalEvents.createdAt))
      .limit(20);

    return {
      resourceType,
      resourceId: id,
      currentStatus,
      lifecycleSteps,
      object,
      relatedRequests,
      relatedWebhooks,
      causalEvents,
    };
  });
}
