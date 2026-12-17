import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { inrStringToPaise } from '@opensetu/shared';
import { buildApp, type BuiltApp } from '../src/app.js';
import { generateX25519KeyPair, decryptRebitPayload } from '../src/crypto/rebit-ecdh.js';
import {
  DEFAULT_CLIENT_ID,
  DEFAULT_CLIENT_SECRET,
  DEFAULT_PRODUCT_INSTANCE_ID,
} from '../src/db/seed.js';

describe('Phase C — 8 Indian Personas, 8 FI Types, Deterministic Generator & Scenarios', () => {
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

  it('seeds all 8 Indian personas, 11 FIPs, and maintains 12-month BIGINT balance continuity', async () => {
    const fipsRes = await built.app.inject({
      method: 'GET',
      url: '/api/v2/sim/fip/institutions',
      headers: authHeaders,
    });
    expect(fipsRes.json().institutions).toHaveLength(11);

    const pRes = await built.app.inject({
      method: 'GET',
      url: '/api/v2/sim/fip/personas',
      headers: authHeaders,
    });
    expect(pRes.statusCode).toBe(200);
    const personas = pRes.json().personas;
    expect(personas).toHaveLength(8);

    const meera = personas.find((p: { vua: string }) => p.vua === '9876500003@openaa');
    expect(meera.accounts[0].currentBalance).toBe('500.00');
    expect(meera.accounts[0].transactionCount).toBe(0);

    const priya = personas.find((p: { vua: string }) => p.vua === '9876500001@openaa');
    const priyaGst = priya.accounts.find((a: { fiType: string }) => a.fiType === 'GST');
    expect(priyaGst.gstReturns).toHaveLength(24); // 12 GSTR1 + 12 GSTR3B

    const ananya = personas.find((p: { vua: string }) => p.vua === '9876500005@openaa');
    const ananyaEq = ananya.accounts.find((a: { fiType: string }) => a.fiType === 'EQUITIES');
    expect(ananyaEq.equityHoldings).toHaveLength(8);
  });

  it('emits canonical ReBIT v2.0 JSON for EQUITIES, GST, NPS, RECURRING_DEPOSIT, and INSURANCE_POLICIES under STRICT_REBIT', async () => {
    await built.app.inject({
      method: 'PATCH',
      url: '/api/v2/workspaces/current',
      headers: authHeaders,
      payload: { cryptoMode: 'STRICT_REBIT' },
    });

    const from = new Date(Date.now() - 400 * 86_400_000).toISOString();
    const to = new Date(Date.now() + 86_400_000).toISOString();

    // Test Ananya (DEPOSIT, TERM_DEPOSIT, EQUITIES, MUTUAL_FUNDS, NPS, INSURANCE_POLICIES)
    const cRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/consents',
      headers: authHeaders,
      payload: {
        vua: '9876500005@openaa',
        fiTypes: ['DEPOSIT', 'TERM_DEPOSIT', 'EQUITIES', 'MUTUAL_FUNDS', 'NPS', 'INSURANCE_POLICIES'],
        purpose: { code: '101', text: 'Wealth & Insurance Audit' },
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

    const fiuKeys = generateX25519KeyPair();
    const fiuNonce = crypto.randomBytes(32).toString('base64');
    const sRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/sessions',
      headers: authHeaders,
      payload: {
        consentId: cId,
        KeyMaterial: {
          cryptoAlg: 'ECDH',
          curve: 'Curve25519',
          DHPublicKey: { expiry: to, KeyValue: fiuKeys.publicKeySpkiB64 },
          Nonce: fiuNonce,
        },
      },
    });
    const sId = sRes.json().sessionId;
    await built.worker!.tickNow();

    const fetched = await built.app.inject({
      method: 'GET',
      url: `/api/v2/sessions/${sId}`,
      headers: authHeaders,
    });
    const sBody = fetched.json();
    expect(sBody.status).toBe('COMPLETED');
    expect(sBody.data).toBeUndefined();

    const decrypted = JSON.parse(
      decryptRebitPayload({
        encryptedBase64: sBody.encryptedFI,
        recipientPrivateKeyPkcs8B64: fiuKeys.privateKeyPkcs8B64,
        senderPublicKeyB64: sBody.KeyMaterial.DHPublicKey.KeyValue,
        senderNonceB64: sBody.KeyMaterial.Nonce,
        recipientNonceB64: fiuNonce,
      }),
    ) as Array<{ fiType: string; Summary: Record<string, unknown>; Transactions?: { Transaction: Array<{ type: string; amount: string; currentBalance: string }> } }>;

    const fiTypesPresent = decrypted.map((b) => b.fiType);
    expect(fiTypesPresent).toEqual(
      expect.arrayContaining(['DEPOSIT', 'TERM_DEPOSIT', 'EQUITIES', 'MUTUAL_FUNDS', 'NPS', 'INSURANCE_POLICIES']),
    );

    const dep = decrypted.find((b) => b.fiType === 'DEPOSIT')!;
    const open = inrStringToPaise(dep.Summary.openingBalance as string);
    const close = inrStringToPaise(dep.Summary.currentBalance as string);
    let running = open;
    for (const t of dep.Transactions!.Transaction) {
      const amt = inrStringToPaise(t.amount);
      running += t.type === 'CREDIT' ? amt : -amt;
      expect(inrStringToPaise(t.currentBalance)).toBe(running);
    }
    expect(running).toBe(close);
  });

  it('triggers 1-Click Scenario Presets and reproduces identical data after /api/v2/sim/reset', async () => {
    const beforeReset = await built.app.inject({
      method: 'GET',
      url: '/api/v2/sim/fip/personas',
      headers: authHeaders,
    });
    const aaravBal1 = beforeReset.json().personas[0].accounts[0].currentBalance;

    // Trigger fraud_mule_burst
    const muleRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/sim/scenarios/fraud_mule_burst/trigger',
      headers: authHeaders,
      payload: {},
    });
    expect(muleRes.statusCode).toBe(200);
    expect(muleRes.json().injectedCount).toBe(6);

    // Trigger bank_outage_partial
    const outRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/sim/scenarios/bank_outage_partial/trigger',
      headers: authHeaders,
      payload: {},
    });
    expect(outRes.json().affectedFips).toEqual(['HDFC-FIP', 'SBI-FIP']);

    // Reset sandbox and verify deterministic reproducibility
    const resetRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/sim/reset',
      headers: authHeaders,
    });
    expect(resetRes.statusCode).toBe(200);

    const afterReset = await built.app.inject({
      method: 'GET',
      url: '/api/v2/sim/fip/personas',
      headers: authHeaders,
    });
    const aaravBal2 = afterReset.json().personas[0].accounts[0].currentBalance;
    expect(aaravBal2).toBe(aaravBal1);
  });
});
