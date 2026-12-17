import type { FastifyRequest } from 'fastify';
import type { JWK } from 'jose';
import { OpenSetuError, ERROR_CODES } from '@opensetu/shared';
import type { WorkspaceRow } from './auth.js';
import { verifyDetachedJws } from '../crypto/jws.js';

export async function enforceDetachedJwsIfStrict(
  workspace: WorkspaceRow,
  request: FastifyRequest,
): Promise<void> {
  if (workspace.cryptoMode !== 'STRICT_REBIT') return;
  if (!workspace.clientJwksJson) return;

  const sigHeader = request.headers['x-jws-signature'] as string | undefined;
  if (!sigHeader) {
    throw new OpenSetuError(
      401,
      ERROR_CODES.INVALID_JWS_SIGNATURE,
      'Missing x-jws-signature header required in STRICT_REBIT mode when client_jwks_json is configured.',
    );
  }

  const rawBuf = Buffer.isBuffer(request.rawBody)
    ? request.rawBody
    : Buffer.from(request.rawBody ?? '', 'utf8');

  const result = await verifyDetachedJws(
    sigHeader,
    rawBuf,
    workspace.clientJwksJson as { keys: JWK[] } | JWK,
  );

  if (!result.valid) {
    throw new OpenSetuError(
      401,
      ERROR_CODES.INVALID_JWS_SIGNATURE,
      `Detached JWS verification failed: ${result.reason}`,
    );
  }
}
