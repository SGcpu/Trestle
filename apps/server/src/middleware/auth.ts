import type { FastifyRequest, FastifyReply } from 'fastify';
import { eq, and, gt } from 'drizzle-orm';
import { OpenSetuError, ERROR_CODES } from '@opensetu/shared';
import type { AppDatabase } from '../db/client.js';
import { workspaces, authTokens } from '../db/schema.js';
import { DEFAULT_WORKSPACE_ID, sha256Hex } from '../db/seed.js';

export type WorkspaceRow = typeof workspaces.$inferSelect;

declare module 'fastify' {
  interface FastifyRequest {
    workspace?: WorkspaceRow;
    traceId: string;
  }
}

export async function authenticateRequest(
  db: AppDatabase,
  request: FastifyRequest,
  _reply: FastifyReply,
  options: { allowConsoleBypass?: boolean } = {},
): Promise<WorkspaceRow> {
  if (request.workspace) {
    return request.workspace;
  }

  const authHeader = request.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new OpenSetuError(401, ERROR_CODES.UNAUTHORIZED, 'Empty Bearer token');
    }
    const tokenHash = sha256Hex(token);
    const rows = await db
      .select({ workspace: workspaces })
      .from(authTokens)
      .innerJoin(workspaces, eq(authTokens.workspaceId, workspaces.id))
      .where(and(eq(authTokens.tokenHash, tokenHash), gt(authTokens.expiresAt, new Date())))
      .limit(1);

    if (rows.length === 0) {
      throw new OpenSetuError(401, ERROR_CODES.UNAUTHORIZED, 'Invalid or expired Bearer token');
    }
    request.workspace = rows[0].workspace;
    return rows[0].workspace;
  }

  const clientId = request.headers['x-client-id'] as string | undefined;
  const clientSecret = request.headers['x-client-secret'] as string | undefined;
  const productInstanceId = request.headers['x-product-instance-id'] as string | undefined;

  if (clientId && clientSecret && productInstanceId) {
    const rows = await db
      .select()
      .from(workspaces)
      .where(
        and(
          eq(workspaces.clientId, clientId),
          eq(workspaces.clientSecretHash, sha256Hex(clientSecret)),
          eq(workspaces.productInstanceId, productInstanceId),
        ),
      )
      .limit(1);

    if (rows.length === 0) {
      throw new OpenSetuError(401, ERROR_CODES.UNAUTHORIZED, 'Invalid API credentials');
    }
    request.workspace = rows[0];
    return rows[0];
  }

  if (options.allowConsoleBypass && request.headers['x-opensetu-console'] === '1') {
    const requestedWsId = (request.headers['x-opensetu-workspace-id'] as string | undefined)?.trim();
    const targetId = requestedWsId || DEFAULT_WORKSPACE_ID;
    let rows = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, targetId))
      .limit(1);
    if (rows.length === 0 && targetId !== DEFAULT_WORKSPACE_ID) {
      rows = await db
        .select()
        .from(workspaces)
        .where(eq(workspaces.id, DEFAULT_WORKSPACE_ID))
        .limit(1);
    }
    if (rows.length > 0) {
      request.workspace = rows[0];
      return rows[0];
    }
  }

  throw new OpenSetuError(
    401,
    ERROR_CODES.UNAUTHORIZED,
    'Missing authentication. Provide Bearer token or x-client-id, x-client-secret, and x-product-instance-id headers.',
  );
}
