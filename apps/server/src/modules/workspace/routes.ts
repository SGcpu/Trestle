import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { eq, and, asc } from 'drizzle-orm';
import { z } from 'zod';
import {
  AuthTokenRequestSchema,
  WorkspaceUpdateSchema,
  TrestleError,
  ERROR_CODES,
} from '@trestle/shared';
import type { DbConnection } from '../../db/client.js';
import { workspaces, authTokens, apiRequestLogs, webhookDeliveries } from '../../db/schema.js';
import {
  DEFAULT_WORKSPACE_ID,
  resetWorkspaceData,
  seedPersonasForWorkspace,
  sha256Hex,
  secretPreview,
} from '../../db/seed.js';
import { authenticateRequest, type WorkspaceRow } from '../../middleware/auth.js';

function serializeWorkspace(ws: WorkspaceRow) {
  return {
    id: ws.id,
    name: ws.name,
    description: ws.description ?? null,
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
    worldMode: ws.worldMode,
    virtualNow: ws.virtualNow.toISOString(),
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
      throw new TrestleError(401, ERROR_CODES.UNAUTHORIZED, 'Invalid clientID or secret');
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
    if (body.worldMode !== undefined) {
      updates.worldMode = body.worldMode;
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

  // Project-scoped reset (wipes & re-seeds ONLY active workspace)
  app.post('/api/v2/sim/reset', async (request) => {
    const ws = await authenticateRequest(db, request, undefined as never, {
      allowConsoleBypass: true,
    });
    await resetWorkspaceData(db, ws.id);
    return {
      status: 'RESET_COMPLETE',
      workspaceId: ws.id,
    };
  });

  // --- Multi-Project Management APIs ---
  app.get('/api/v2/projects', async () => {
    const rows = await db.select().from(workspaces).orderBy(asc(workspaces.createdAt));
    const projects = [];
    for (const ws of rows) {
      const reqRows = await db
        .select({ id: apiRequestLogs.id })
        .from(apiRequestLogs)
        .where(eq(apiRequestLogs.workspaceId, ws.id));
      const whRows = await db
        .select({ id: webhookDeliveries.id })
        .from(webhookDeliveries)
        .where(eq(webhookDeliveries.workspaceId, ws.id));
      projects.push({
        ...serializeWorkspace(ws),
        requestCount: reqRows.length,
        webhookCount: whRows.length,
      });
    }
    return { projects };
  });

  app.post('/api/v2/projects', async (request, reply) => {
    const body = z
      .object({
        name: z.string().min(1).max(100),
        description: z.string().max(300).optional(),
      })
      .parse(request.body);

    const slug = body.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 14) || 'proj';
    const rand = crypto.randomBytes(4).toString('hex');
    const id = `proj_${crypto.randomBytes(6).toString('hex')}`;
    const clientId = `cli_${slug}_${rand}`;
    const clientSecret = `sec_${crypto.randomBytes(12).toString('hex')}`;
    const productInstanceId = `pi_${slug}_${rand}`;
    const webhookSecret = `whsec_${crypto.randomBytes(12).toString('hex')}`;
    const port = Number(process.env.PORT || 4000);

    const [created] = await db
      .insert(workspaces)
      .values({
        id,
        name: body.name.trim(),
        description: body.description?.trim() ?? null,
        clientId,
        clientSecretHash: sha256Hex(clientSecret),
        clientSecretPreview: secretPreview(clientSecret),
        productInstanceId,
        webhookUrl: `http://localhost:${port}/api/v2/sim/webhook-sink/${id}`,
        webhookSecret,
        cryptoMode: 'PLAIN_SANDBOX',
        qrScanMode: 'STANDARD_UPI',
        latencyMs: 0,
        chaosRate: '0',
        fastForwardPreDebit: true,
      })
      .returning();

    await seedPersonasForWorkspace(db, created.id);

    return reply.status(201).send({
      project: serializeWorkspace(created),
      clientSecret,
      webhookSecret,
    });
  });

  app.patch<{ Params: { id: string } }>('/api/v2/projects/:id', async (request) => {
    const body = z
      .object({
        name: z.string().min(1).max(100).optional(),
        description: z.string().max(300).nullable().optional(),
      })
      .parse(request.body);

    const [updated] = await db
      .update(workspaces)
      .set({
        ...(body.name !== undefined ? { name: body.name.trim() } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        updatedAt: new Date(),
      })
      .where(eq(workspaces.id, request.params.id))
      .returning();

    if (!updated) {
      throw new TrestleError(404, ERROR_CODES.NOT_FOUND, 'Project not found');
    }
    return { project: serializeWorkspace(updated) };
  });

  app.delete<{ Params: { id: string } }>('/api/v2/projects/:id', async (request) => {
    const targetId = request.params.id;
    if (targetId === DEFAULT_WORKSPACE_ID) {
      throw new TrestleError(
        409,
        ERROR_CODES.CANNOT_DELETE_LAST_PROJECT,
        'Cannot delete the built-in default workspace.',
      );
    }

    const allWs = await db.select({ id: workspaces.id }).from(workspaces);
    if (allWs.length <= 1) {
      throw new TrestleError(
        409,
        ERROR_CODES.CANNOT_DELETE_LAST_PROJECT,
        'Cannot delete the last remaining project.',
      );
    }

    const [deleted] = await db
      .delete(workspaces)
      .where(eq(workspaces.id, targetId))
      .returning();

    if (!deleted) {
      throw new TrestleError(404, ERROR_CODES.NOT_FOUND, 'Project not found');
    }

    const esignWsDir = path.resolve(process.env.ESIGN_DIR || './data/esign', targetId);
    if (fs.existsSync(esignWsDir)) {
      fs.rmSync(esignWsDir, { recursive: true, force: true });
    }

    return { deleted: true, id: targetId };
  });
}
