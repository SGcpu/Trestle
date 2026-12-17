import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { desc, eq, and } from 'drizzle-orm';
import { OpenSetuError, ERROR_CODES } from '@opensetu/shared';
import type { DbConnection } from '../../db/client.js';
import { workspaces, webhookDeliveries, webhookSinkMessages } from '../../db/schema.js';
import { authenticateRequest } from '../../middleware/auth.js';
import { verifyWebhookSignature } from '../../crypto/webhook-hmac.js';
import { observabilityHub } from '../observability/hub.js';
import { enqueueWebhook } from './service.js';

export function registerWebhookRoutes(app: FastifyInstance, conn: DbConnection): void {
  const { db } = conn;

  // List outbound webhook deliveries
  app.get('/api/v2/webhooks/deliveries', async (request) => {
    const ws = await authenticateRequest(db, request, undefined as never, {
      allowConsoleBypass: true,
    });
    const rows = await db
      .select()
      .from(webhookDeliveries)
      .where(eq(webhookDeliveries.workspaceId, ws.id))
      .orderBy(desc(webhookDeliveries.createdAt))
      .limit(100);

    return { deliveries: rows };
  });

  // Replay a webhook delivery
  app.post<{ Params: { id: string } }>('/api/v2/webhooks/deliveries/:id/replay', async (request) => {
    const ws = await authenticateRequest(db, request, undefined as never, {
      allowConsoleBypass: true,
    });
    const [updated] = await db
      .update(webhookDeliveries)
      .set({
        status: 'PENDING',
        attemptCount: 0,
        nextRetryAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(webhookDeliveries.id, request.params.id), eq(webhookDeliveries.workspaceId, ws.id)))
      .returning();

    if (!updated) {
      throw new OpenSetuError(404, ERROR_CODES.NOT_FOUND, 'Webhook delivery not found');
    }

    return { delivery: updated };
  });

  // Send a test ping webhook
  app.post('/api/v2/webhooks/test-ping', async (request) => {
    const ws = await authenticateRequest(db, request, undefined as never, {
      allowConsoleBypass: true,
    });
    if (!ws.webhookUrl) {
      throw new OpenSetuError(400, ERROR_CODES.VALIDATION_ERROR, 'Workspace webhookUrl is not configured');
    }
    const deliveryId = await enqueueWebhook(db, ws, 'TEST_PING', {
      message: 'Hello from OpenSetu Webhook Engine',
      pingAt: new Date().toISOString(),
    });
    return { deliveryId, targetUrl: ws.webhookUrl };
  });

  // Built-in Dummy Webhook Sink receiver (unauthenticated, verifies HMAC signature)
  app.post<{ Params: { workspaceId: string } }>(
    '/api/v2/sim/webhook-sink/:workspaceId',
    async (request, reply) => {
      const { workspaceId } = request.params;
      const wsRows = await db
        .select()
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId))
        .limit(1);

      if (wsRows.length === 0) {
        throw new OpenSetuError(404, ERROR_CODES.NOT_FOUND, 'Workspace not found');
      }

      const ws = wsRows[0];
      const rawText = Buffer.isBuffer(request.rawBody)
        ? request.rawBody.toString('utf8')
        : typeof request.rawBody === 'string'
          ? request.rawBody
          : JSON.stringify(request.body ?? {});

      const timestamp = (request.headers['x-opensetu-timestamp'] as string) || '';
      const signature = (request.headers['x-opensetu-signature'] as string) || '';
      const eventId = (request.headers['x-opensetu-event-id'] as string) || null;

      let eventType: string | null = null;
      try {
        const parsed = JSON.parse(rawText) as { eventType?: string };
        eventType = parsed.eventType ?? null;
      } catch {
        // ignore parse error
      }

      const signatureValid = verifyWebhookSignature(ws.webhookSecret, timestamp, rawText, signature);

      const flatHeaders: Record<string, string> = {};
      for (const [k, v] of Object.entries(request.headers)) {
        if (typeof v === 'string') flatHeaders[k] = v;
        else if (Array.isArray(v)) flatHeaders[k] = v.join(', ');
      }

      const id = `sink_${crypto.randomBytes(10).toString('hex')}`;
      await db.insert(webhookSinkMessages).values({
        id,
        workspaceId: ws.id,
        eventId,
        eventType,
        headersJson: flatHeaders,
        bodyText: rawText,
        signatureValid,
      });

      observabilityHub.emitEvent('webhook.sink', {
        id,
        workspaceId: ws.id,
        eventId,
        eventType,
        signatureValid,
      });

      return reply.status(200).send({ received: true, id, signatureValid });
    },
  );

  // List messages received by the built-in sink
  app.get('/api/v2/sim/webhook-sink', async (request) => {
    const ws = await authenticateRequest(db, request, undefined as never, {
      allowConsoleBypass: true,
    });
    const rows = await db
      .select()
      .from(webhookSinkMessages)
      .where(eq(webhookSinkMessages.workspaceId, ws.id))
      .orderBy(desc(webhookSinkMessages.receivedAt))
      .limit(100);

    return { messages: rows };
  });

  // Clear sink messages
  app.delete('/api/v2/sim/webhook-sink', async (request) => {
    const ws = await authenticateRequest(db, request, undefined as never, {
      allowConsoleBypass: true,
    });
    await db.delete(webhookSinkMessages).where(eq(webhookSinkMessages.workspaceId, ws.id));
    return { cleared: true };
  });
}
