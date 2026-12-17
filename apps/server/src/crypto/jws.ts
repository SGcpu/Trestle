import crypto from 'node:crypto';
import { importJWK, type JWK } from 'jose';
import { DEFAULT_KID } from '../db/seed.js';

function base64UrlEncode(buf: Buffer | string): string {
  const b = typeof buf === 'string' ? Buffer.from(buf, 'utf8') : buf;
  return b.toString('base64url');
}

function base64UrlDecode(str: string): Buffer {
  return Buffer.from(str, 'base64url');
}

/**
 * Signs raw HTTP body bytes using RFC 7515 Detached JWS (RS256, b64: false).
 * Output: `${base64url(header)}..${base64url(rs256Signature)}`
 */
export function signDetachedJws(
  rawBody: Buffer,
  privatePem: string,
  kid: string = DEFAULT_KID,
): string {
  const headerJson = JSON.stringify({
    alg: 'RS256',
    b64: false,
    crit: ['b64'],
    kid,
  });
  const encodedHeader = base64UrlEncode(headerJson);
  const signingInput = Buffer.concat([Buffer.from(`${encodedHeader}.`, 'ascii'), rawBody]);

  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(privatePem);

  return `${encodedHeader}..${base64UrlEncode(signature)}`;
}

/**
 * Verifies an RFC 7515 Detached JWS (`x-jws-signature`) against raw HTTP body bytes.
 */
export async function verifyDetachedJws(
  jws: string,
  rawBody: Buffer,
  publicKeyOrJwks: string | { keys: JWK[] } | JWK,
): Promise<{ valid: boolean; reason?: string; header?: Record<string, unknown> }> {
  const parts = jws.split('.');
  if (parts.length !== 3 || parts[1] !== '') {
    return { valid: false, reason: 'Malformed detached JWS (expected header..signature)' };
  }

  const [encodedHeader, , encodedSig] = parts;
  let header: Record<string, unknown>;
  try {
    header = JSON.parse(base64UrlDecode(encodedHeader).toString('utf8'));
  } catch {
    return { valid: false, reason: 'Invalid base64url JWS header' };
  }

  if (header.alg !== 'RS256' || header.b64 !== false) {
    return { valid: false, reason: 'Unsupported JWS header (must be alg=RS256, b64=false)', header };
  }

  let verifyKey: crypto.KeyObject;
  try {
    if (typeof publicKeyOrJwks === 'string') {
      verifyKey = crypto.createPublicKey(publicKeyOrJwks);
    } else if ('keys' in publicKeyOrJwks && Array.isArray(publicKeyOrJwks.keys)) {
      const matched = header.kid
        ? publicKeyOrJwks.keys.find((k) => k.kid === header.kid)
        : publicKeyOrJwks.keys[0];
      if (!matched) {
        return { valid: false, reason: `No matching JWK found for kid=${String(header.kid)}`, header };
      }
      verifyKey = (await importJWK(matched, 'RS256')) as crypto.KeyObject;
    } else {
      verifyKey = (await importJWK(publicKeyOrJwks as JWK, 'RS256')) as crypto.KeyObject;
    }
  } catch (err) {
    return { valid: false, reason: `Failed to load public key: ${(err as Error).message}`, header };
  }

  const signingInput = Buffer.concat([Buffer.from(`${encodedHeader}.`, 'ascii'), rawBody]);
  const signature = base64UrlDecode(encodedSig);

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(signingInput);
  verifier.end();
  const ok = verifier.verify(verifyKey, signature);

  return ok ? { valid: true, header } : { valid: false, reason: 'RS256 signature mismatch', header };
}
