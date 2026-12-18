import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp, type BuiltApp } from '../src/app.js';
import {
  DEFAULT_CLIENT_ID,
  DEFAULT_CLIENT_SECRET,
  DEFAULT_PRODUCT_INSTANCE_ID,
} from '../src/db/seed.js';
import { resolveIdentity } from '../src/world/identity-graph.js';

describe('Phase L1 — Unified Identity Graph & 3-Tier Cascade', () => {
  let built: BuiltApp;

  const headers = {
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

  it('resolves PAN, Mobile, VUA, VPA, Account+IFSC, and PRAN to the exact same Aarav entity', async () => {
    const db = built.conn.db;
    const wsId = 'dev_sandbox_01';

    const byPan = await resolveIdentity(db, wsId, 'PAN', 'abcpd1234e');
    const byMobile = await resolveIdentity(db, wsId, 'MOBILE', '9876543210');
    const byVua = await resolveIdentity(db, wsId, 'VUA', '9876543210@openaa');
    const byVpa = await resolveIdentity(db, wsId, 'VPA', 'aarav@openupi');
    const byAcc = await resolveIdentity(db, wsId, 'ACCOUNT_IFSC', '501000004821:hdfc0000001');
    const byPran = await resolveIdentity(db, wsId, 'PRAN', '110099884821');

    for (const r of [byPan, byMobile, byVua, byVpa, byAcc, byPran]) {
      expect(r.tier).toBe('LIVE_ENTITY');
      if (r.tier === 'LIVE_ENTITY') {
        expect(r.customer.id).toBe('cust_aarav');
        expect(r.customer.fullName).toBe('Aarav Deshmukh');
      }
    }

    // Verify PAN, Penny-Drop, VPA, and Bureau routes all resolve to live personas
    const panRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/verify/pan',
      headers,
      payload: { pan: 'ABCPN5678K', name: 'Priya Nair' },
    });
    expect(panRes.statusCode).toBe(200);
    expect(panRes.json().registeredName).toBe('PRIYA NAIR');
    expect(panRes.json().linkedGstin).toBe('32ABCPN5678K1Z5');

    const pdRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/verify/bank-account',
      headers,
      payload: { accountNumber: '441000003390', ifsc: 'KKBK0000001', name: 'Rohan' },
    });
    expect(pdRes.statusCode).toBe(200);
    expect(pdRes.json().beneficiaryName).toBe('ROHAN KULKARNI');

    const vpaRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/verify/vpa',
      headers,
      payload: { vpa: 'ananya@openupi' },
    });
    expect(vpaRes.statusCode).toBe(200);
    expect(vpaRes.json().registeredName).toBe('ANANYA SINGHANIA');
  });

  it('preserves Tier-1 magic fault intercepts across PAN, Bank Account, and VPA', async () => {
    const panBad = await built.app.inject({
      method: 'POST',
      url: '/api/v2/verify/pan',
      headers,
      payload: { pan: 'ABCDE0000K' },
    });
    expect(panBad.statusCode).toBe(200);
    expect(panBad.json().status).toBe('INVALID_OR_DEACTIVATED');

    const panMismatch = await built.app.inject({
      method: 'POST',
      url: '/api/v2/verify/pan',
      headers,
      payload: { pan: 'ABCDE9999F', name: 'Aarav' },
    });
    expect(panMismatch.statusCode).toBe(200);
    expect(panMismatch.json().registeredName).toBe('VIKRAMADITYA SHARMA');

    const accClosed = await built.app.inject({
      method: 'POST',
      url: '/api/v2/verify/bank-account',
      headers,
      payload: { accountNumber: '12340000', ifsc: 'HDFC0000001' },
    });
    expect(accClosed.statusCode).toBe(200);
    expect(accClosed.json().status).toBe('ACCOUNT_CLOSED');

    const vpaInvalid = await built.app.inject({
      method: 'POST',
      url: '/api/v2/verify/vpa',
      headers,
      payload: { vpa: 'invalid@openupi' },
    });
    expect(vpaInvalid.statusCode).toBe(200);
    expect(vpaInvalid.json().status).toBe('INVALID_VPA');
  });
});
