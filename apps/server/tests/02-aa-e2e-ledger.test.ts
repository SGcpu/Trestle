import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { inrStringToPaise } from '@opensetu/shared';
import { buildApp, type BuiltApp } from '../src/app.js';
import { generateX25519KeyPair, decryptRebitPayload } from '../src/crypto/rebit-ecdh.js';
import { verifyDetachedJws } from '../src/crypto/jws.js';
import {
  DEFAULT_CLIENT_ID,
  DEFAULT_CLIENT_SECRET,
  DEFAULT_PRODUCT_INSTANCE_ID,
} from '../src/db/seed.js';

describe('Phase 2 — Account Aggregator E2E & Ledger Invariants', () => {
  let built: BuiltApp;

  const authHeaders = {
    'x-client-id': DEFAULT_CLIENT_ID,
    'x-client-secret': DEFAULT_CLIENT_SECRET,
    'x-product-instance-id': DEFAULT_PRODUCT_INSTANCE_ID,
  };

  beforeAll(async () => {
    built = await buildApp({ databaseUrl: 'memory://', enableWorker: true });
  });

  afterAll(async () => {
    await built.close();
  });

  it('completes Consent -> Approve -> STRICT_REBIT ECDH Session -> Decrypt -> Ledger Balance Invariant', async () => {
    // Switch workspace to STRICT_REBIT
    await built.app.inject({
      method: 'PATCH',
      url: '/api/v2/workspaces/current',
      headers: authHeaders,
      payload: { cryptoMode: 'STRICT_REBIT' },
    });

    const from = new Date(Date.now() - 200 * 86_400_000).toISOString();
    const to = new Date(Date.now() + 86_400_000).toISOString();

    const consentRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/consents',
      headers: authHeaders,
      payload: {
        vua: '9876543210@openaa',
        fetchType: 'ONETIME',
        consentMode: 'STORE',
        fiTypes: ['DEPOSIT', 'TERM_DEPOSIT', 'MUTUAL_FUNDS'],
        purpose: { code: '101', text: 'Wealth Management' },
        dataRange: { from, to },
      },
    });
    expect(consentRes.statusCode).toBe(201);
    const { id: consentId } = consentRes.json();

    // Approve via Hosted Consent decision endpoint
    const decideRes = await built.app.inject({
      method: 'POST',
      url: `/api/v2/sim/consents/${consentId}/decide`,
      headers: authHeaders,
      payload: { action: 'APPROVE' },
    });
    expect(decideRes.statusCode).toBe(200);
    const approvedConsent = decideRes.json().consent;
    expect(approvedConsent.status).toBe('ACTIVE');
    expect(approvedConsent.signedConsentJws).toBeTruthy();

    // Verify ConsentArtefact Detached JWS against /.well-known/jwks.json
    const jwksRes = await built.app.inject({ method: 'GET', url: '/.well-known/jwks.json' });
    const jwks = jwksRes.json();
    const jwsCheck = await verifyDetachedJws(
      approvedConsent.signedConsentJws,
      Buffer.from(JSON.stringify(approvedConsent.artefactJson), 'utf8'),
      jwks,
    );
    expect(jwsCheck.valid).toBe(true);

    // STRICT_REBIT without KeyMaterial must fail
    const badSession = await built.app.inject({
      method: 'POST',
      url: '/api/v2/sessions',
      headers: authHeaders,
      payload: { consentId },
    });
    expect(badSession.statusCode).toBe(400);
    expect(badSession.json().error.code).toBe('INVALID_KEY_MATERIAL');

    // STRICT_REBIT with valid X25519 KeyMaterial
    const fiuKeys = generateX25519KeyPair();
    const fiuNonce = crypto.randomBytes(32).toString('base64');
    const sessionRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/sessions',
      headers: authHeaders,
      payload: {
        consentId,
        KeyMaterial: {
          cryptoAlg: 'ECDH',
          curve: 'Curve25519',
          DHPublicKey: {
            expiry: new Date(Date.now() + 3600_000).toISOString(),
            KeyValue: fiuKeys.publicKeySpkiB64,
          },
          Nonce: fiuNonce,
        },
      },
    });
    expect(sessionRes.statusCode).toBe(201);
    const { sessionId } = sessionRes.json();

    await built.worker!.tickNow();

    const getSession = await built.app.inject({
      method: 'GET',
      url: `/api/v2/sessions/${sessionId}`,
      headers: authHeaders,
    });
    expect(getSession.statusCode).toBe(200);
    const sBody = getSession.json();
    expect(sBody.status).toBe('COMPLETED');
    // Plaintext data MUST be omitted in STRICT_REBIT
    expect(sBody.data).toBeUndefined();
    expect(sBody.encryptedFI).toBeTruthy();
    expect(sBody.KeyMaterial).toBeTruthy();

    // Decrypt FI payload client-side
    const decryptedJson = decryptRebitPayload({
      encryptedBase64: sBody.encryptedFI,
      recipientPrivateKeyPkcs8B64: fiuKeys.privateKeyPkcs8B64,
      senderPublicKeyB64: sBody.KeyMaterial.DHPublicKey.KeyValue,
      senderNonceB64: sBody.KeyMaterial.Nonce,
      recipientNonceB64: fiuNonce,
    });
    const bundles = JSON.parse(decryptedJson) as Array<{
      fiType: string;
      Summary: { openingBalance: string; currentBalance: string };
      Transactions?: {
        Transaction: Array<{ type: 'CREDIT' | 'DEBIT'; amount: string; currentBalance: string }>;
      };
    }>;

    const depositBundles = bundles.filter((b) => b.fiType === 'DEPOSIT');
    expect(depositBundles.length).toBeGreaterThanOrEqual(2);

    // Verify Ledger Balance Invariant on every DEPOSIT account
    for (const acc of depositBundles) {
      const opening = inrStringToPaise(acc.Summary.openingBalance);
      const closing = inrStringToPaise(acc.Summary.currentBalance);
      let running = opening;
      let credits = 0n;
      let debits = 0n;

      for (const txn of acc.Transactions!.Transaction) {
        const amt = inrStringToPaise(txn.amount);
        if (txn.type === 'CREDIT') {
          credits += amt;
          running += amt;
        } else {
          debits += amt;
          running -= amt;
        }
        expect(inrStringToPaise(txn.currentBalance)).toBe(running);
      }

      expect(opening + credits - debits).toBe(closing);
    }
  });

  it('recalculates balances atomically on live transaction injection and handles OFFLINE FIPs as PARTIAL', async () => {
    // Switch back to PLAIN_SANDBOX
    await built.app.inject({
      method: 'PATCH',
      url: '/api/v2/workspaces/current',
      headers: authHeaders,
      payload: { cryptoMode: 'PLAIN_SANDBOX' },
    });

    const personasRes = await built.app.inject({
      method: 'GET',
      url: '/api/v2/sim/fip/personas',
      headers: authHeaders,
    });
    const aarav = personasRes.json().personas.find((p: { vua: string }) => p.vua === '9876543210@openaa');
    const hdfcAcc = aarav.accounts.find((a: { fipId: string; fiType: string }) => a.fipId === 'HDFC-FIP' && a.fiType === 'DEPOSIT');
    const beforePaise = BigInt(hdfcAcc.currentBalancePaise);

    // Inject ₹2,500.50 DEBIT
    const injectRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/sim/fip/inject-transaction',
      headers: authHeaders,
      payload: {
        accountId: hdfcAcc.id,
        type: 'DEBIT',
        mode: 'UPI',
        amount: '2500.50',
        narration: 'UPI/TEST/Injected debit',
      },
    });
    expect(injectRes.statusCode).toBe(200);
    expect(BigInt(injectRes.json().newCurrentBalancePaise)).toBe(beforePaise - 250050n);

    // Toggle HDFC-FIP OFFLINE and verify PARTIAL session
    await built.app.inject({
      method: 'PATCH',
      url: '/api/v2/sim/fip/institutions/HDFC-FIP',
      headers: authHeaders,
      payload: { status: 'OFFLINE' },
    });

    const from = new Date(Date.now() - 200 * 86_400_000).toISOString();
    const to = new Date(Date.now() + 86_400_000).toISOString();
    const cRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/consents',
      headers: authHeaders,
      payload: {
        vua: '9876543210@openaa',
        fiTypes: ['DEPOSIT'],
        purpose: { code: '101', text: 'Partial FIP test' },
        dataRange: { from, to },
      },
    });
    const cId = cRes.json().id;
    await built.app.inject({
      method: 'POST',
      url: `/api/v2/sim/consents/${cId}/decide`,
      headers: authHeaders,
      payload: { action: 'APPROVE' },
    });
    const sRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/sessions',
      headers: authHeaders,
      payload: { consentId: cId },
    });
    const sId = sRes.json().sessionId;
    await built.worker!.tickNow();

    const fetched = await built.app.inject({
      method: 'GET',
      url: `/api/v2/sessions/${sId}`,
      headers: authHeaders,
    });
    expect(fetched.json().status).toBe('PARTIAL');
    expect(fetched.json().fipErrors).toHaveLength(1);
    expect(fetched.json().fipErrors[0].fipId).toBe('HDFC-FIP');
    expect(fetched.json().data.some((d: { fipId: string }) => d.fipId === 'ICICI-FIP')).toBe(true);
  });
});
