import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { JWK } from 'jose';
import { z } from 'zod';
import {
  generateX25519KeyPair,
  encryptRebitPayload,
  decryptRebitPayload,
} from '../../crypto/rebit-ecdh.js';
import { signDetachedJws, verifyDetachedJws } from '../../crypto/jws.js';
import { systemKeys } from '../../db/schema.js';
import { DEFAULT_KID } from '../../db/seed.js';
import { eq } from 'drizzle-orm';
import type { DbConnection } from '../../db/client.js';

export function registerCryptoPlaygroundRoutes(app: FastifyInstance, conn: DbConnection): void {
  const { db } = conn;

  app.post('/api/v2/sim/crypto/keygen', async () => {
    const kp = generateX25519KeyPair();
    const nonceB64 = crypto.randomBytes(32).toString('base64');
    return { ...kp, nonceB64 };
  });

  app.post('/api/v2/sim/crypto/encrypt', async (request) => {
    const body = z
      .object({
        plaintextJson: z.string(),
        senderPrivateKeyPkcs8B64: z.string(),
        recipientPublicKeyB64: z.string(),
        senderNonceB64: z.string(),
        recipientNonceB64: z.string(),
      })
      .parse(request.body);

    return encryptRebitPayload(body);
  });

  app.post('/api/v2/sim/crypto/decrypt', async (request) => {
    const body = z
      .object({
        encryptedBase64: z.string(),
        recipientPrivateKeyPkcs8B64: z.string(),
        senderPublicKeyB64: z.string(),
        senderNonceB64: z.string(),
        recipientNonceB64: z.string(),
      })
      .parse(request.body);

    const plaintext = decryptRebitPayload(body);
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(plaintext);
    } catch {
      // keep raw
    }
    return { plaintext, parsed };
  });

  app.post('/api/v2/sim/crypto/jws', async (request) => {
    const body = z
      .object({
        rawBody: z.string(),
        jwsSignature: z.string().optional(),
      })
      .parse(request.body);

    const keyRows = await db
      .select()
      .from(systemKeys)
      .where(eq(systemKeys.kid, DEFAULT_KID))
      .limit(1);

    if (keyRows.length === 0) {
      return { error: 'System key not initialized' };
    }

    const buf = Buffer.from(body.rawBody, 'utf8');
    if (body.jwsSignature) {
      const result = await verifyDetachedJws(body.jwsSignature, buf, {
        keys: [keyRows[0].publicJwk as unknown as JWK],
      });
      return { mode: 'VERIFY', ...result };
    }

    const signature = signDetachedJws(buf, keyRows[0].privatePem, DEFAULT_KID);
    const [headerB64] = signature.split('.');
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    return { mode: 'SIGN', signature, header };
  });
}
