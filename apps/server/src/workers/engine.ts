import fs from 'node:fs';
import path from 'node:path';
import { eq, inArray, sql } from 'drizzle-orm';
import type { DbConnection } from '../db/client.js';
import { esignRequests, webhookDeliveries, workspaces } from '../db/schema.js';
import { computeWebhookSignature } from '../crypto/webhook-hmac.js';
import { observabilityHub } from '../modules/observability/hub.js';

const RETRY_DELAYS_MS = [1000, 5000, 15000];
const MAX_RESPONSE_BODY_BYTES = 4096;

export interface WorkerHandle {
  stop: () => void;
  tickNow: () => Promise<void>;
}

export type WorkerHook = (conn: DbConnection) => Promise<void>;

export async function runStorageHygieneCleanup(conn: DbConnection): Promise<void> {
  const { db } = conn;

  // 1. Prune expired auth tokens & expired/stale IN_FLIGHT idempotency keys
  await db.execute(sql`DELETE FROM auth_tokens WHERE expires_at < NOW()`);
  await db.execute(sql`
    DELETE FROM idempotency_keys
    WHERE expires_at < NOW()
       OR (status = 'IN_FLIGHT' AND created_at < NOW() - INTERVAL '5 minutes')
  `);

  // 2. Cap api_request_logs & webhook_sink_messages to latest 1,000 rows per workspace
  const allWs = await db.select({ id: workspaces.id }).from(workspaces);
  for (const ws of allWs) {
    await db.execute(sql`
      DELETE FROM api_request_logs
      WHERE workspace_id = ${ws.id}
        AND id NOT IN (
          SELECT id FROM api_request_logs
          WHERE workspace_id = ${ws.id}
          ORDER BY created_at DESC
          LIMIT 1000
        )
    `);
    await db.execute(sql`
      DELETE FROM webhook_sink_messages
      WHERE workspace_id = ${ws.id}
        AND id NOT IN (
          SELECT id FROM webhook_sink_messages
          WHERE workspace_id = ${ws.id}
          ORDER BY received_at DESC
          LIMIT 1000
        )
    `);
  }

  // 3. Prune expired/rejected eSign PDFs > 24h & orphaned files in ./data/esign/
  const esignBase = path.resolve(process.env.ESIGN_DIR || './data/esign');
  if (fs.existsSync(esignBase)) {
    const allReqs = await db.select().from(esignRequests);
    const validIds = new Set(allReqs.map((r) => r.id));
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;

    for (const req of allReqs) {
      if ((req.status === 'EXPIRED' || req.status === 'REJECTED') && req.createdAt.getTime() < cutoff) {
        for (const p of [req.sourcePdfPath, req.signedPdfPath]) {
          if (p && fs.existsSync(p)) {
            try { fs.unlinkSync(p); } catch { /* ignore */ }
          }
        }
      }
    }

    const walkAndPrune = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walkAndPrune(full);
        } else if (entry.name.endsWith('.pdf')) {
          const m = entry.name.match(/^(esg_[a-zA-Z0-9]+)-/);
          if (m && !validIds.has(m[1])) {
            try { fs.unlinkSync(full); } catch { /* ignore */ }
          }
        }
      }
    };
    walkAndPrune(esignBase);
  }
}

export function startBackgroundWorker(
  conn: DbConnection,
  extraHooks: WorkerHook[] = [],
  intervalMs = 250,
): WorkerHandle {
  let stopped = false;
  let timer: NodeJS.Timeout | null = null;
  let currentTick: Promise<void> | null = null;
  let lastCleanupAt = Date.now();

  async function processWebhooks() {
    const { db } = conn;
    const claimed = await db.execute(sql`
      UPDATE webhook_deliveries
      SET status = 'DELIVERING', updated_at = NOW()
      WHERE id IN (
        SELECT id FROM webhook_deliveries
        WHERE status IN ('PENDING', 'RETRY_SCHEDULED') AND next_retry_at <= NOW()
        ORDER BY next_retry_at ASC
        LIMIT 10
        FOR UPDATE SKIP LOCKED
      )
      RETURNING id
    `);
    const claimedIds = (claimed.rows as Array<{ id: string }>).map((r) => r.id);
    if (claimedIds.length === 0) return;

    const due = await db
      .select()
      .from(webhookDeliveries)
      .where(inArray(webhookDeliveries.id, claimedIds));

    for (const delivery of due) {
      const wsRows = await db
        .select()
        .from(workspaces)
        .where(eq(workspaces.id, delivery.workspaceId))
        .limit(1);

      if (wsRows.length === 0) {
        await db
          .update(webhookDeliveries)
          .set({ status: 'DEAD_LETTER', updatedAt: new Date() })
          .where(eq(webhookDeliveries.id, delivery.id));
        continue;
      }

      const ws = wsRows[0];
      const timestamp = Math.floor(Date.now() / 1000).toString();
      const bodyStr = JSON.stringify(delivery.payloadJson);
      const sig = computeWebhookSignature(ws.webhookSecret, timestamp, bodyStr);

      await db
        .update(webhookDeliveries)
        .set({ signature: sig, updatedAt: new Date() })
        .where(eq(webhookDeliveries.id, delivery.id));

      const started = Date.now();
      let httpStatus: number | null = null;
      let respText = '';
      let ok = false;

      try {
        const res = await fetch(delivery.targetUrl, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-opensetu-event-id': delivery.eventId,
            'x-opensetu-timestamp': timestamp,
            'x-opensetu-signature': sig,
          },
          body: bodyStr,
          signal: AbortSignal.timeout(5000),
        });
        httpStatus = res.status;
        const text = await res.text();
        respText = text.slice(0, MAX_RESPONSE_BODY_BYTES);
        ok = res.ok;
      } catch (err) {
        respText = ((err as Error).message || 'Fetch failed').slice(0, MAX_RESPONSE_BODY_BYTES);
      }

      const latencyMs = Date.now() - started;
      const nextAttempt = delivery.attemptCount + 1;

      if (ok) {
        await db
          .update(webhookDeliveries)
          .set({
            status: 'DELIVERED',
            attemptCount: nextAttempt,
            lastHttpStatus: httpStatus,
            lastResponseBody: respText,
            lastLatencyMs: latencyMs,
            updatedAt: new Date(),
          })
          .where(eq(webhookDeliveries.id, delivery.id));
        observabilityHub.emitEvent('webhook.delivery', {
          id: delivery.id,
          workspaceId: delivery.workspaceId,
          eventType: delivery.eventType,
          status: 'DELIVERED',
          httpStatus,
          latencyMs,
        });
      } else if (nextAttempt >= delivery.maxAttempts) {
        await db
          .update(webhookDeliveries)
          .set({
            status: 'DEAD_LETTER',
            attemptCount: nextAttempt,
            lastHttpStatus: httpStatus,
            lastResponseBody: respText,
            lastLatencyMs: latencyMs,
            updatedAt: new Date(),
          })
          .where(eq(webhookDeliveries.id, delivery.id));
      } else {
        const delayMs = RETRY_DELAYS_MS[Math.min(nextAttempt - 1, RETRY_DELAYS_MS.length - 1)];
        await db
          .update(webhookDeliveries)
          .set({
            status: 'RETRY_SCHEDULED',
            attemptCount: nextAttempt,
            nextRetryAt: new Date(Date.now() + delayMs),
            lastHttpStatus: httpStatus,
            lastResponseBody: respText,
            lastLatencyMs: latencyMs,
            updatedAt: new Date(),
          })
          .where(eq(webhookDeliveries.id, delivery.id));
      }
    }
  }

  async function runTick() {
    try {
      await processWebhooks();
      for (const hook of extraHooks) {
        await hook(conn);
      }
      if (Date.now() - lastCleanupAt >= 60_000) {
        lastCleanupAt = Date.now();
        await runStorageHygieneCleanup(conn);
      }
    } catch {
      // keep worker alive
    } finally {
      currentTick = null;
    }
  }

  async function tickNow() {
    if (currentTick) {
      await currentTick;
    }
    currentTick = runTick();
    await currentTick;
  }

  function scheduleNext() {
    if (stopped) return;
    timer = setTimeout(async () => {
      await tickNow();
      scheduleNext();
    }, intervalMs);
    timer.unref();
  }

  scheduleNext();

  return {
    stop: () => {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    },
    tickNow,
  };
}
