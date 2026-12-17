import crypto from 'node:crypto';
import type { AppDatabase } from '../../db/client.js';
import { webhookDeliveries } from '../../db/schema.js';
import type { WorkspaceRow } from '../../middleware/auth.js';
import { computeWebhookSignature } from '../../crypto/webhook-hmac.js';

export async function enqueueWebhook(
  db: AppDatabase,
  workspace: WorkspaceRow,
  eventType: string,
  data: Record<string, unknown>,
  overrideUrl?: string | null,
): Promise<string | null> {
  const targetUrl = overrideUrl || workspace.webhookUrl;
  if (!targetUrl) return null;

  const id = `whd_${crypto.randomBytes(10).toString('hex')}`;
  const eventId = `evt_${crypto.randomBytes(10).toString('hex')}`;
  const timestamp = Math.floor(Date.now() / 1000).toString();

  const payload = {
    eventId,
    eventType,
    workspaceId: workspace.id,
    timestamp,
    data,
  };

  const initialSig = computeWebhookSignature(
    workspace.webhookSecret,
    timestamp,
    JSON.stringify(payload),
  );

  await db.insert(webhookDeliveries).values({
    id,
    workspaceId: workspace.id,
    eventId,
    eventType,
    targetUrl,
    payloadJson: payload,
    signature: initialSig,
    status: 'PENDING',
    attemptCount: 0,
    maxAttempts: 4,
    nextRetryAt: new Date(),
  });

  return id;
}
