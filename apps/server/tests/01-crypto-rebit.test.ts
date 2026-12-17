import crypto from 'node:crypto';
import { describe, it, expect } from 'vitest';
import { exportJWK, importSPKI } from 'jose';
import {
  generateX25519KeyPair,
  parseX25519PrivateKey,
  parseX25519PublicKey,
  computeX25519SharedSecret,
  encryptRebitPayload,
  decryptRebitPayload,
} from '../src/crypto/rebit-ecdh.js';
import { signDetachedJws, verifyDetachedJws } from '../src/crypto/jws.js';

describe('Phase 1 — ReBIT Cryptography Engine', () => {
  it('matches mandatory RFC 7748 Section 6.1 X25519 test vector', () => {
    const alicePrivHex = '77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a';
    const bobPubHex = 'de9edb7d7b7dc1b4d35b61c2ece435373f8343c85b78674dadfc7e146f882b4f';
    const expectedSharedHex = '4a5d9d5ba4ce2de1728e3bf480350f25e07e21c947d19e3376f09b3c1e161742';

    const alicePriv = parseX25519PrivateKey(alicePrivHex, 'hex');
    const bobPub = parseX25519PublicKey(bobPubHex, 'hex');
    const shared = computeX25519SharedSecret(alicePriv, bobPub);

    expect(shared.toString('hex')).toBe(expectedSharedHex);
  });

  it('encrypts and decrypts ReBIT FI payload with both 44-byte SPKI and 32-byte raw keys', () => {
    const fiuKeys = generateX25519KeyPair();
    const fipKeys = generateX25519KeyPair();
    const fiuNonce = crypto.randomBytes(32).toString('base64');
    const fipNonce = crypto.randomBytes(32).toString('base64');

    const payload = JSON.stringify({
      account: { maskedAccNumber: 'XXXXXX4821', currentBalance: '145000.00' },
    });

    // Encrypt using 44-byte SPKI DER public key
    const enc1 = encryptRebitPayload({
      plaintextJson: payload,
      senderPrivateKeyPkcs8B64: fipKeys.privateKeyPkcs8B64,
      recipientPublicKeyB64: fiuKeys.publicKeySpkiB64,
      senderNonceB64: fipNonce,
      recipientNonceB64: fiuNonce,
    });

    expect(enc1.trace.sharedSecretSha256).toHaveLength(64);
    expect(enc1.trace.saltHex).toHaveLength(40); // 20 bytes
    expect(enc1.trace.ivHex).toHaveLength(24); // 12 bytes
    expect(enc1.trace.authTagHex).toHaveLength(32); // 16 bytes

    // Decrypt using 32-byte raw public key
    const decrypted = decryptRebitPayload({
      encryptedBase64: enc1.encryptedBase64,
      recipientPrivateKeyPkcs8B64: fiuKeys.privateKeyPkcs8B64,
      senderPublicKeyB64: fipKeys.rawPublicKeyB64,
      senderNonceB64: fipNonce,
      recipientNonceB64: fiuNonce,
    });

    expect(decrypted).toBe(payload);

    // Tamper detection: flip 1 byte in ciphertext
    const rawBuf = Buffer.from(enc1.encryptedBase64, 'base64');
    rawBuf[0] ^= 0xff;
    expect(() =>
      decryptRebitPayload({
        encryptedBase64: rawBuf.toString('base64'),
        recipientPrivateKeyPkcs8B64: fiuKeys.privateKeyPkcs8B64,
        senderPublicKeyB64: fipKeys.publicKeySpkiB64,
        senderNonceB64: fipNonce,
        recipientNonceB64: fiuNonce,
      }),
    ).toThrow();
  });

  it('signs and verifies RFC 7515 Detached JWS (b64:false) and detects body tampering', async () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });

    const jwk = { ...(await exportJWK(await importSPKI(publicKey, 'RS256'))), kid: 'test-kid', alg: 'RS256' };
    const rawBody = Buffer.from('{"consentHandle":"ch_123","amount":"499.00"}', 'utf8');

    const jws = signDetachedJws(rawBody, privateKey, 'test-kid');
    const parts = jws.split('.');
    expect(parts).toHaveLength(3);
    expect(parts[1]).toBe('');

    const verifiedPem = await verifyDetachedJws(jws, rawBody, publicKey);
    expect(verifiedPem.valid).toBe(true);

    const verifiedJwks = await verifyDetachedJws(jws, rawBody, { keys: [jwk] });
    expect(verifiedJwks.valid).toBe(true);

    // Whitespace / byte tamper must fail
    const tamperedBody = Buffer.from('{"consentHandle": "ch_123","amount":"499.00"}', 'utf8');
    const failed = await verifyDetachedJws(jws, tamperedBody, { keys: [jwk] });
    expect(failed.valid).toBe(false);
  });
});
