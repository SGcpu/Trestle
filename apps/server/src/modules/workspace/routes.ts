import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { eq, and } from 'drizzle-orm';
import {
  AuthTokenRequestSchema,
  WorkspaceUpdateSchema,
  OpenSetuError,
  ERROR_CODES,
} from '@opensetu/shared';
import type { DbConnection } from '../../db/client.js';
import { workspaces, authTokens } from '../../db/schema.js';
import { resetAllAndReseed, sha256Hex, secretPreview } from '../../db/seed.js';
import { authenticateRequest, type WorkspaceRow } from '../../middleware/auth.js';

function serializeWorkspace(ws: WorkspaceRow) {
  return {
    id: ws.id,
    name: ws.name,
    clientId: ws.clientId,
    clientSecretPreview: ws.clientSecretPreview,
    productInstanceId: ws.productInstanceId,
    webhookUrl: ws.webhookUrl,
    webhookSecret: ws.webhookSecret,
    clientJwksJson: ws.clientJwksJson,
    cryptoMode: ws.cryptoMode,
    qrScanMode: ws.qrScanMode,
    latencyMs: ws.latencyMs,
    chaosRate: Number(ws.chaosRate),
    fastForwardPreDebit: ws.fastForwardPreDebit,
    createdAt: ws.createdAt.toISOString(),
    updatedAt: ws.updatedAt.toISOString(),
  };
}

export function registerWorkspaceRoutes(app: FastifyInstance, conn: DbConnection): void {
  const { db } = conn;

  // OAuth2 client_credentials token endpoint
  app.post('/v1/auth/token', async (request, reply) => {
    const body = AuthTokenRequestSchema.parse(request.body);
    const rows = await db
      .select()
      .from(workspaces)
      .where(
        and(
          eq(workspaces.clientId, body.clientID),
          eq(workspaces.clientSecretHash, sha256Hex(body.secret)),
        ),
      )
      .limit(1);

    if (rows.length === 0) {
      throw new OpenSetuError(401, ERROR_CODES.UNAUTHORIZED, 'Invalid clientID or secret');
    }

    const token = `ost_${crypto.randomBytes(24).toString('hex')}`;
    const expiresIn = 86400;
    const expiresAt = new Date(Date.now() + expiresIn * 1000);

    await db.insert(authTokens).values({
      tokenHash: sha256Hex(token),
      workspaceId: rows[0].id,
      expiresAt,
    });

    return reply.send({
      access_token: token,
      token_type: 'Bearer',
      expires_in: expiresIn,
    });
  });

  // Get current workspace config
  app.get('/api/v2/workspaces/current', async (request) => {
    const ws = await authenticateRequest(db, request, undefined as never, {
      allowConsoleBypass: true,
    });
    return { workspace: serializeWorkspace(ws) };
  });

  // Update current workspace config
  app.patch('/api/v2/workspaces/current', async (request) => {
    const ws = await authenticateRequest(db, request, undefined as never, {
      allowConsoleBypass: true,
    });
    const body = WorkspaceUpdateSchema.parse(request.body);

    const updates: Partial<typeof workspaces.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (body.name !== undefined) updates.name = body.name;
    if (body.webhookUrl !== undefined) updates.webhookUrl = body.webhookUrl;
    if (body.clientJwksJson !== undefined) updates.clientJwksJson = body.clientJwksJson;
    if (body.cryptoMode !== undefined) updates.cryptoMode = body.cryptoMode;
    if (body.qrScanMode !== undefined) updates.qrScanMode = body.qrScanMode;
    if (body.latencyMs !== undefined) updates.latencyMs = body.latencyMs;
    if (body.chaosRate !== undefined) updates.chaosRate = String(body.chaosRate);
    if (body.fastForwardPreDebit !== undefined) {
      updates.fastForwardPreDebit = body.fastForwardPreDebit;
    }

    const [updated] = await db
      .update(workspaces)
      .set(updates)
      .where(eq(workspaces.id, ws.id))
      .returning();

    return { workspace: serializeWorkspace(updated) };
  });

  // Rotate client secret and webhook secret
  app.post('/api/v2/workspaces/rotate-keys', async (request) => {
    const ws = await authenticateRequest(db, request, undefined as never, {
      allowConsoleBypass: true,
    });

    const newSecret = `sec_${crypto.randomBytes(16).toString('hex')}`;
    const newWebhookSecret = `whsec_${crypto.randomBytes(16).toString('hex')}`;

    const [updated] = await db
      .update(workspaces)
      .set({
        clientSecretHash: sha256Hex(newSecret),
        clientSecretPreview: secretPreview(newSecret),
        webhookSecret: newWebhookSecret,
        updatedAt: new Date(),
      })
      .where(eq(workspaces.id, ws.id))
      .returning();

    return {
      workspace: serializeWorkspace(updated),
      clientSecret: newSecret,
      webhookSecret: newWebhookSecret,
    };
  });

  // Reset entire sandbox state cleanly
  app.post('/api/v2/sim/reset', async (request) => {
    await authenticateRequest(db, request, undefined as never, {
      allowConsoleBypass: true,
    });
    await resetAllAndReseed(conn);
    return {
      status: 'RESET_COMPLETE',
      workspaceId: 'dev_sandbox_01',
    };
  });
}
