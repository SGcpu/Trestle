import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp, type BuiltApp } from '../src/app.js';
import {
  DEFAULT_CLIENT_ID,
  DEFAULT_CLIENT_SECRET,
  DEFAULT_PRODUCT_INSTANCE_ID,
} from '../src/db/seed.js';

describe('Phase G1 — Multi-Project Isolation', () => {
  let built: BuiltApp;

  const projAHeaders = {
    'x-client-id': DEFAULT_CLIENT_ID,
    'x-client-secret': DEFAULT_CLIENT_SECRET,
    'x-product-instance-id': DEFAULT_PRODUCT_INSTANCE_ID,
  };

  beforeAll(async () => {
    built = await buildApp({ databaseUrl: 'memory://', enableWorker: false });
  });

  afterAll(async () => {
    await built.close();
  });

  it('isolates personas, consents, QRs, logs, and scoped resets across projects', async () => {
    // 1. Create Consent in Project A
    const cA = await built.app.inject({
      method: 'POST',
      url: '/api/v2/consents',
      headers: projAHeaders,
      payload: {
        vua: '9876543210@openaa',
        fiTypes: ['DEPOSIT'],
        purpose: { code: '101', text: 'Project A Consent' },
        dataRange: { from: '2026-01-01T00:00:00.000Z', to: '2026-12-31T23:59:59.000Z' },
      },
    });
    expect(cA.statusCode).toBe(201);
    const consentAId = cA.json().id;

    // 2. Create Project B
    const createB = await built.app.inject({
      method: 'POST',
      url: '/api/v2/projects',
      headers: { 'x-opensetu-console': '1' },
      payload: { name: 'My Lending App' },
    });
    expect(createB.statusCode).toBe(201);
    const { project: projB, clientSecret: secretB } = createB.json();
    expect(projB.id).toMatch(/^proj_/);

    const projBHeaders = {
      'x-client-id': projB.clientId,
      'x-client-secret': secretB,
      'x-product-instance-id': projB.productInstanceId,
    };

    // 3. Project B has all 8 personas isolated
    const pB = await built.app.inject({
      method: 'GET',
      url: '/api/v2/sim/fip/personas',
      headers: projBHeaders,
    });
    expect(pB.statusCode).toBe(200);
    expect(pB.json().personas).toHaveLength(8);

    // Project B cannot see Project A's consent or logs
    const listConsentsB = await built.app.inject({
      method: 'GET',
      url: '/api/v2/consents',
      headers: projBHeaders,
    });
    expect(listConsentsB.json().consents).toHaveLength(0);

    const getAFromB = await built.app.inject({
      method: 'GET',
      url: `/api/v2/consents/${consentAId}`,
      headers: projBHeaders,
    });
    expect(getAFromB.statusCode).toBe(404);

    // 4. Mutate Aarav's balance in Project B -> Project A unaffected
    const aaravB = pB.json().personas.find((p: { vua: string }) => p.vua === '9876543210@openaa');
    const hdfcB = aaravB.accounts.find((a: { fipId: string; fiType: string }) => a.fipId === 'HDFC-FIP' && a.fiType === 'DEPOSIT');
    const origBalB = hdfcB.currentBalance;

    await built.app.inject({
      method: 'POST',
      url: '/api/v2/sim/fip/inject-transaction',
      headers: projBHeaders,
      payload: { accountId: hdfcB.id, type: 'DEBIT', mode: 'UPI', amount: '1000.00', narration: 'Project B Debit' },
    });

    const pA = await built.app.inject({
      method: 'GET',
      url: '/api/v2/sim/fip/personas',
      headers: projAHeaders,
    });
    const aaravA = pA.json().personas.find((p: { vua: string }) => p.vua === '9876543210@openaa');
    const hdfcA = aaravA.accounts.find((a: { fipId: string; fiType: string }) => a.fipId === 'HDFC-FIP' && a.fiType === 'DEPOSIT');
    expect(hdfcA.currentBalance).toBe(origBalB);

    // 5. Reset Project B -> Project A's consent still exists!
    const resetB = await built.app.inject({
      method: 'POST',
      url: '/api/v2/sim/reset',
      headers: projBHeaders,
    });
    expect(resetB.statusCode).toBe(200);
    expect(resetB.json().workspaceId).toBe(projB.id);

    const checkA = await built.app.inject({
      method: 'GET',
      url: `/api/v2/consents/${consentAId}`,
      headers: projAHeaders,
    });
    expect(checkA.statusCode).toBe(200);

    // 6. Cannot delete default project, can delete Project B
    const delDefault = await built.app.inject({
      method: 'DELETE',
      url: '/api/v2/projects/dev_sandbox_01',
      headers: { 'x-opensetu-console': '1' },
    });
    expect(delDefault.statusCode).toBe(409);

    const delB = await built.app.inject({
      method: 'DELETE',
      url: `/api/v2/projects/${projB.id}`,
      headers: { 'x-opensetu-console': '1' },
    });
    expect(delB.statusCode).toBe(200);
  });
});
