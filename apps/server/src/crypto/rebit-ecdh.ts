import crypto from 'node:crypto';
import { OpenSetuError, ERROR_CODES } from '@opensetu/shared';

const X25519_SPKI_PREFIX = Buffer.from('302a300506032b656e032100', 'hex');
const X25519_PKCS8_PREFIX = Buffer.from('302e020100300506032b656e04220420', 'hex');

export interface X25519KeyPairB64 {
  publicKeySpkiB64: string;
  privateKeyPkcs8B64: string;
  rawPublicKeyB64: string;
}

export interface CryptoDebugTrace {
  sharedSecretSha256: string;
  saltHex: string;
  ivHex: string;
  authTagHex: string;
}

export function generateX25519KeyPair(): X25519KeyPairB64 {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('x25519');
  const spkiDer = publicKey.export({ type: 'spki', format: 'der' }) as Buffer;
  const pkcs8Der = privateKey.export({ type: 'pkcs8', format: 'der' }) as Buffer;
  const rawPub = spkiDer.subarray(X25519_SPKI_PREFIX.length);
  return {
    publicKeySpkiB64: spkiDer.toString('base64'),
    privateKeyPkcs8B64: pkcs8Der.toString('base64'),
    rawPublicKeyB64: rawPub.toString('base64'),
  };
}

export function parseX25519PublicKey(keyBase64OrHex: string, encoding: 'base64' | 'hex' = 'base64'): crypto.KeyObject {
  const buf = Buffer.from(keyBase64OrHex.trim(), encoding);
  let spkiDer: Buffer;
  if (buf.length === 32) {
    spkiDer = Buffer.concat([X25519_SPKI_PREFIX, buf]);
  } else if (
    buf.length === 44 &&
    buf.subarray(0, X25519_SPKI_PREFIX.length).equals(X25519_SPKI_PREFIX)
  ) {
    spkiDer = buf;
  } else {
    throw new OpenSetuError(
      400,
      ERROR_CODES.INVALID_KEY_MATERIAL,
      `Invalid X25519 public key length (${buf.length} bytes). Expected 32-byte raw or 44-byte SPKI DER.`,
    );
  }
  return crypto.createPublicKey({ key: spkiDer, format: 'der', type: 'spki' });
}

export function parseX25519PrivateKey(keyBase64OrHex: string, encoding: 'base64' | 'hex' = 'base64'): crypto.KeyObject {
  const buf = Buffer.from(keyBase64OrHex.trim(), encoding);
  let pkcs8Der: Buffer;
  if (buf.length === 32) {
    pkcs8Der = Buffer.concat([X25519_PKCS8_PREFIX, buf]);
  } else if (buf.length === 48) {
    pkcs8Der = buf;
  } else {
    throw new OpenSetuError(
      400,
      ERROR_CODES.INVALID_KEY_MATERIAL,
      `Invalid X25519 private key length (${buf.length} bytes). Expected 32-byte raw or 48-byte PKCS8 DER.`,
    );
  }
  return crypto.createPrivateKey({ key: pkcs8Der, format: 'der', type: 'pkcs8' });
}

export function computeX25519SharedSecret(
  privateKey: crypto.KeyObject,
  publicKey: crypto.KeyObject,
): Buffer {
  return crypto.diffieHellman({ privateKey, publicKey });
}

export function xorNonces(nonceA: Buffer, nonceB: Buffer): Buffer {
  if (nonceA.length !== 32 || nonceB.length !== 32) {
    throw new OpenSetuError(
      400,
      ERROR_CODES.INVALID_KEY_MATERIAL,
      `Both X25519 nonces must be exactly 32 bytes (got ${nonceA.length} and ${nonceB.length}).`,
    );
  }
  const out = Buffer.alloc(32);
  for (let i = 0; i < 32; i++) {
    out[i] = nonceA[i] ^ nonceB[i];
  }
  return out;
}

export function encryptRebitPayload(params: {
  plaintextJson: string;
  senderPrivateKeyPkcs8B64: string;
  recipientPublicKeyB64: string;
  senderNonceB64: string;
  recipientNonceB64: string;
}): { encryptedBase64: string; trace: CryptoDebugTrace } {
  const privKey = parseX25519PrivateKey(params.senderPrivateKeyPkcs8B64, 'base64');
  const pubKey = parseX25519PublicKey(params.recipientPublicKeyB64, 'base64');
  const sharedSecret = computeX25519SharedSecret(privKey, pubKey);

  const senderNonce = Buffer.from(params.senderNonceB64, 'base64');
  const recipientNonce = Buffer.from(params.recipientNonceB64, 'base64');
  const xored = xorNonces(senderNonce, recipientNonce);

  const salt = xored.subarray(0, 20);
  const iv = xored.subarray(20, 32);

  const aesKey = Buffer.from(crypto.hkdfSync('sha256', sharedSecret, salt, Buffer.alloc(0), 32));
  const cipher = crypto.createCipheriv('aes-256-gcm', aesKey, iv);
  const ciphertext = Buffer.concat([cipher.update(params.plaintextJson, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const encryptedBase64 = Buffer.concat([ciphertext, authTag]).toString('base64');

  return {
    encryptedBase64,
    trace: {
      sharedSecretSha256: crypto.createHash('sha256').update(sharedSecret).digest('hex'),
      saltHex: salt.toString('hex'),
      ivHex: iv.toString('hex'),
      authTagHex: authTag.toString('hex'),
    },
  };
}

export function decryptRebitPayload(params: {
  encryptedBase64: string;
  recipientPrivateKeyPkcs8B64: string;
  senderPublicKeyB64: string;
  senderNonceB64: string;
  recipientNonceB64: string;
}): string {
  const privKey = parseX25519PrivateKey(params.recipientPrivateKeyPkcs8B64, 'base64');
  const pubKey = parseX25519PublicKey(params.senderPublicKeyB64, 'base64');
  const sharedSecret = computeX25519SharedSecret(privKey, pubKey);

  const senderNonce = Buffer.from(params.senderNonceB64, 'base64');
  const recipientNonce = Buffer.from(params.recipientNonceB64, 'base64');
  const xored = xorNonces(senderNonce, recipientNonce);

  const salt = xored.subarray(0, 20);
  const iv = xored.subarray(20, 32);

  const aesKey = Buffer.from(crypto.hkdfSync('sha256', sharedSecret, salt, Buffer.alloc(0), 32));
  const combined = Buffer.from(params.encryptedBase64, 'base64');
  if (combined.length < 16) {
    throw new OpenSetuError(400, ERROR_CODES.INVALID_KEY_MATERIAL, 'Ciphertext too short to contain GCM authTag');
  }

  const ciphertext = combined.subarray(0, combined.length - 16);
  const authTag = combined.subarray(combined.length - 16);

  const decipher = crypto.createDecipheriv('aes-256-gcm', aesKey, iv);
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plaintext.toString('utf8');
}
