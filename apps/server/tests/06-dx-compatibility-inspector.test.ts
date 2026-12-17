import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp, type BuiltApp } from '../src/app.js';
import {
  DEFAULT_CLIENT_ID,
  DEFAULT_CLIENT_SECRET,
  DEFAULT_PRODUCT_INSTANCE_ID,
} from '../src/db/seed.js';

describe('Phase A — DX Compatibility, OpenAPI, Setu Aliases & Inspector', () => {
  let built: BuiltApp;

  const authHeaders = {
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

  it('supports permissive CORS preflight with custom FinTech headers', async () => {
    const res = await built.app.inject({
      method: 'OPTIONS',
      url: '/api/v2/consents',
      headers: {
        origin: 'http://localhost:3000',
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'x-client-id,x-client-secret,x-product-instance-id,idempotency-key',
      },
    });
    expect(res.statusCode).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(String(res.headers['access-control-allow-headers']).toLowerCase()).toContain('x-client-id');
  });

  it('serves valid OpenAPI 3.1 spec and downloadable Starter SDKs', async () => {
    const specRes = await built.app.inject({ method: 'GET', url: '/openapi.json' });
    expect(specRes.statusCode).toBe(200);
    const spec = specRes.json();
    expect(spec.openapi).toBe('3.1.0');
    expect(spec.paths['/api/v2/consents']).toBeDefined();
    expect(spec.paths['/api/v2/verify/reverse-penny-drop']).toBeDefined();

    const tsSdk = await built.app.inject({ method: 'GET', url: '/api/v2/sdk/typescript', headers: authHeaders });
    expect(tsSdk.statusCode).toBe(200);
    expect(tsSdk.body).toContain('export class OpenSetuClient');

    const pySdk = await built.app.inject({ method: 'GET', url: '/api/v2/sdk/python', headers: authHeaders });
    expect(pySdk.statusCode).toBe(200);
    expect(pySdk.body).toContain('class OpenSetuClient:');

    const envSdk = await built.app.inject({ method: 'GET', url: '/api/v2/sdk/env', headers: authHeaders });
    expect(envSdk.statusCode).toBe(200);
    expect(envSdk.body).toContain('OPENSETU_CLIENT_ID=');
  });

  it('supports Setu compatibility aliases, logs API traffic, and serves Unified Object Inspector', async () => {
    // Setu alias: POST /consents & GET /consents/:id
    const cRes = await built.app.inject({
      method: 'POST',
      url: '/consents',
      headers: authHeaders,
      payload: {
        vua: '9876543210@openaa',
        fiTypes: ['DEPOSIT'],
        purpose: { code: '101', text: 'Setu alias test' },
        dataRange: {
          from: '2026-01-01T00:00:00.000Z',
          to: '2026-12-31T23:59:59.000Z',
        },
      },
    });
    expect(cRes.statusCode).toBe(201);
    expect(cRes.headers['x-opensetu-trace-id']).toMatch(/^trc_/);
    const consentId = cRes.json().id;

    const cGet = await built.app.inject({
      method: 'GET',
      url: `/consents/${consentId}`,
      headers: authHeaders,
    });
    expect(cGet.statusCode).toBe(200);
    expect(cGet.json().consent.id).toBe(consentId);

    // Setu alias: POST /api/verify/pan & POST /api/verify/ban
    const panAlias = await built.app.inject({
      method: 'POST',
      url: '/api/verify/pan',
      headers: authHeaders,
      payload: { pan: 'ABCPD1234E', name: 'Aarav Deshmukh' },
    });
    expect(panAlias.statusCode).toBe(200);
    expect(panAlias.json().status).toBe('VALID');

    const banAlias = await built.app.inject({
      method: 'POST',
      url: '/api/verify/ban',
      headers: authHeaders,
      payload: { accountNumber: '111122223333', ifsc: 'HDFC0000001' },
    });
    expect(banAlias.statusCode).toBe(200);
    expect(banAlias.json().status).toBe('ACCOUNT_VERIFIED');

    // Verify api_request_logs captured external call with redacted secret
    const logsRes = await built.app.inject({
      method: 'GET',
      url: '/api/v2/logs',
      headers: authHeaders,
    });
    expect(logsRes.statusCode).toBe(200);
    const logEntry = logsRes.json().logs.find((l: { resourceId: string }) => l.resourceId === consentId);
    expect(logEntry).toBeDefined();
    expect(logEntry.source).toBe('EXTERNAL_APP');
    expect(logEntry.requestHeadersJson['x-client-secret']).not.toBe(DEFAULT_CLIENT_SECRET);

    // Unified Object Inspector
    const inspRes = await built.app.inject({
      method: 'GET',
      url: `/api/v2/inspector/${consentId}`,
      headers: authHeaders,
    });
    expect(inspRes.statusCode).toBe(200);
    const insp = inspRes.json();
    expect(insp.resourceType).toBe('CONSENT');
    expect(insp.currentStatus).toBe('PENDING');
    expect(insp.lifecycleSteps.length).toBeGreaterThanOrEqual(2);
    expect(insp.relatedRequests.length).toBeGreaterThanOrEqual(1);
  });
});
