import type { FastifyRequest, FastifyReply } from 'fastify';
import { and, eq } from 'drizzle-orm';
import { OpenSetuError, ERROR_CODES } from '@opensetu/shared';
import type { AppDatabase } from '../db/client.js';
import { idempotencyKeys } from '../db/schema.js';
import { sha256Hex } from '../db/seed.js';

const IDEMPOTENT_METHODS = new Set(['POST', 'PUT', 'PATCH']);

export async function checkIdempotency(
  db: AppDatabase,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<boolean> {
  if (!IDEMPOTENT_METHODS.has(request.method)) return false;

  const key = request.headers['idempotency-key'] as string | undefined;
  if (!key || !request.workspace) return false;

  const rawBodyStr = request.rawBody ? request.rawBody.toString('utf8') : '';
  const bodyHash = sha256Hex(rawBodyStr);
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  // Atomic IN_FLIGHT reservation
  const inserted = await db
    .insert(idempotencyKeys)
    .values({
      workspaceId: request.workspace.id,
      idempotencyKey: key,
      httpMethod: request.method,
      requestPath: request.url,
      requestBodyHash: bodyHash,
      status: 'IN_FLIGHT',
      expiresAt,
    })
    .onConflictDoNothing()
    .returning();

  if (inserted.length > 0) {
    (request as unknown as { _idempotencyReserved?: boolean })._idempotencyReserved = true;
    return false;
  }

  // Conflict: inspect existing row
  const existing = await db
    .select()
    .from(idempotencyKeys)
    .where(
      and(
        eq(idempotencyKeys.workspaceId, request.workspace.id),
        eq(idempotencyKeys.idempotencyKey, key),
      ),
    )
    .limit(1);

  if (existing.length === 0) return false;
  const record = existing[0];

  // If expired, replace atomically and proceed
  if (record.expiresAt.getTime() <= Date.now()) {
    await db
      .update(idempotencyKeys)
      .set({
        httpMethod: request.method,
        requestPath: request.url,
        requestBodyHash: bodyHash,
        status: 'IN_FLIGHT',
        responseStatus: null,
        responseHeaders: null,
        responseBody: null,
        expiresAt,
      })
      .where(
        and(
          eq(idempotencyKeys.workspaceId, request.workspace.id),
          eq(idempotencyKeys.idempotencyKey, key),
        ),
      );
    (request as unknown as { _idempotencyReserved?: boolean })._idempotencyReserved = true;
    return false;
  }

  if (
    record.requestBodyHash !== bodyHash ||
    record.httpMethod !== request.method ||
    record.requestPath !== request.url
  ) {
    throw new OpenSetuError(
      409,
      ERROR_CODES.IDEMPOTENCY_KEY_CONFLICT,
      'Idempotency-Key already used with a different request method, path, or body.',
    );
  }

  if (record.status === 'IN_FLIGHT') {
    throw new OpenSetuError(
      409,
      ERROR_CODES.IDEMPOTENCY_IN_PROGRESS,
      'A request with this Idempotency-Key is currently in progress.',
    );
  }

  for (const [hKey, hVal] of Object.entries(record.responseHeaders ?? {})) {
    if (hKey.toLowerCase() !== 'content-length') {
      reply.header(hKey, hVal);
    }
  }
  reply.header('x-idempotent-replayed', 'true');
  reply.header('x-idempotency-replayed', 'true');
  reply.status(record.responseStatus ?? 200).send(record.responseBody ? JSON.parse(record.responseBody) : {});
  return true;
}

export async function storeIdempotencyResult(
  db: AppDatabase,
  request: FastifyRequest,
  statusCode: number,
  headers: Record<string, string>,
  payload: string,
): Promise<void> {
  if (!IDEMPOTENT_METHODS.has(request.method)) return;
  const key = request.headers['idempotency-key'] as string | undefined;
  if (!key || !request.workspace) return;
  if (!(request as unknown as { _idempotencyReserved?: boolean })._idempotencyReserved) return;

  if (statusCode >= 500) {
    await db
      .delete(idempotencyKeys)
      .where(
        and(
          eq(idempotencyKeys.workspaceId, request.workspace.id),
          eq(idempotencyKeys.idempotencyKey, key),
          eq(idempotencyKeys.status, 'IN_FLIGHT'),
        ),
      );
    return;
  }

  await db
    .update(idempotencyKeys)
    .set({
      status: 'COMPLETED',
      responseStatus: statusCode,
      responseHeaders: headers,
      responseBody: payload,
    })
    .where(
      and(
        eq(idempotencyKeys.workspaceId, request.workspace.id),
        eq(idempotencyKeys.idempotencyKey, key),
      ),
    );
}
