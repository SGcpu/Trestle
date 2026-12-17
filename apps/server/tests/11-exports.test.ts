import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp, type BuiltApp } from '../src/app.js';
import {
  DEFAULT_CLIENT_ID,
  DEFAULT_CLIENT_SECRET,
  DEFAULT_PRODUCT_INSTANCE_ID,
} from '../src/db/seed.js';

describe('Phase G3 — Postman & Bruno Collection Exports', () => {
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

  it('exports valid Postman v2.1.0 collection with pre-populated active project vars and chaining scripts', async () => {
    const res = await built.app.inject({
      method: 'GET',
      url: '/api/v2/export/postman',
      headers: authHeaders,
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-disposition']).toContain('opensetu-dev_sandbox_01.postman_collection.json');

    const col = res.json();
    expect(col.info.schema).toBe('https://schema.getpostman.com/json/collection/v2.1.0/collection.json');
    expect(col.variable.find((v: { key: string }) => v.key === 'clientId').value).toBe(DEFAULT_CLIENT_ID);
    expect(col.item.length).toBeGreaterThanOrEqual(6);

    const aaFolder = col.item.find((f: { name: string }) => f.name.includes('Account Aggregator'));
    const createConsent = aaFolder.item.find((i: { name: string }) => i.name === 'Create AA Consent');
    expect(createConsent.event[0].script.exec[0]).toContain('pm.collectionVariables.set("consentId"');
  });

  it('exports valid Bruno JSON collection scoped to custom project credentials', async () => {
    const projRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/projects',
      headers: { 'x-opensetu-console': '1' },
      payload: { name: 'Export Test Project' },
    });
    const { project, clientSecret } = projRes.json();

    const res = await built.app.inject({
      method: 'GET',
      url: '/api/v2/export/bruno',
      headers: {
        'x-client-id': project.clientId,
        'x-client-secret': clientSecret,
        'x-product-instance-id': project.productInstanceId,
      },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-disposition']).toContain(`opensetu-${project.id}.bruno.json`);

    const bruno = res.json();
    expect(bruno.version).toBe('1');
    expect(bruno.type).toBe('collection');
    expect(bruno.environments[0].variables.find((v: { name: string }) => v.name === 'clientId').value).toBe(project.clientId);

    const aaFolder = bruno.items.find((f: { name: string }) => f.name.includes('Account Aggregator'));
    const createConsent = aaFolder.items.find((i: { name: string }) => i.name === 'Create AA Consent');
    expect(createConsent.request.script.res).toContain('bru.setVar("consentId"');
  });
});
