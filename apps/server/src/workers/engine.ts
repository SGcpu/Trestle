import { and, eq, inArray, lte } from 'drizzle-orm';
import type { DbConnection } from '../db/client.js';
import { webhookDeliveries, workspaces } from '../db/schema.js';
import { computeWebhookSignature } from '../crypto/webhook-hmac.js';
import { observabilityHub } from '../modules/observability/hub.js';

const RETRY_DELAYS_MS = [1000, 5000, 15000];
const MAX_RESPONSE_BODY_BYTES = 4096;

export interface WorkerHandle {
  stop: () => void;
  tickNow: () => Promise<void>;
}

export type WorkerHook = (conn: DbConnection) => Promise<void>;

export function startBackgroundWorker(
  conn: DbConnection,
  extraHooks: WorkerHook[] = [],
  intervalMs = 250,
): WorkerHandle {
  let stopped = false;
  let timer: NodeJS.Timeout | null = null;
  let currentTick: Promise<void> | null = null;

  async function processWebhooks() {
    const { db } = conn;
    const now = new Date();
    const due = await db
      .select()
      .from(webhookDeliveries)
      .where(
        and(
          inArray(webhookDeliveries.status, ['PENDING', 'RETRY_SCHEDULED']),
          lte(webhookDeliveries.nextRetryAt, now),
        ),
      )
      .limit(10);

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
        .set({ status: 'DELIVERING', signature: sig, updatedAt: new Date() })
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
