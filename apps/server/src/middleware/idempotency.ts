import type { FastifyRequest, FastifyReply } from 'fastify';
import { and, eq, gt } from 'drizzle-orm';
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

  const existing = await db
    .select()
    .from(idempotencyKeys)
    .where(
      and(
        eq(idempotencyKeys.workspaceId, request.workspace.id),
        eq(idempotencyKeys.idempotencyKey, key),
        gt(idempotencyKeys.expiresAt, new Date()),
      ),
    )
    .limit(1);

  if (existing.length > 0) {
    const record = existing[0];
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

    for (const [hKey, hVal] of Object.entries(record.responseHeaders)) {
      if (hKey.toLowerCase() !== 'content-length') {
        reply.header(hKey, hVal);
      }
    }
    reply.header('x-idempotent-replayed', 'true');
    reply.status(record.responseStatus).send(JSON.parse(record.responseBody));
    return true;
  }

  return false;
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
  if (statusCode >= 500) return;

  const rawBodyStr = request.rawBody ? request.rawBody.toString('utf8') : '';
  const bodyHash = sha256Hex(rawBodyStr);
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  await db
    .insert(idempotencyKeys)
    .values({
      workspaceId: request.workspace.id,
      idempotencyKey: key,
      httpMethod: request.method,
      requestPath: request.url,
      requestBodyHash: bodyHash,
      responseStatus: statusCode,
      responseHeaders: headers,
      responseBody: payload,
      expiresAt,
    })
    .onConflictDoNothing();
}
