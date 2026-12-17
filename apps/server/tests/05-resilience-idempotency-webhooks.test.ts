import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp, type BuiltApp } from '../src/app.js';
import {
  DEFAULT_CLIENT_ID,
  DEFAULT_CLIENT_SECRET,
  DEFAULT_PRODUCT_INSTANCE_ID,
} from '../src/db/seed.js';

describe('Phase 1 — Resilience, Idempotency & Webhook Outbox', () => {
  let built: BuiltApp;
  let baseUrl: string;
  let bearerToken: string;

  beforeAll(async () => {
    built = await buildApp({ databaseUrl: 'memory://', enableWorker: true });
    await built.app.listen({ port: 0, host: '127.0.0.1' });
    const addr = built.app.server.address();
    if (!addr || typeof addr === 'string') throw new Error('Invalid address');
    baseUrl = `http://127.0.0.1:${addr.port}`;

    // Point workspace webhookUrl to our ephemeral server's built-in sink
    const res = await built.app.inject({
      method: 'PATCH',
      url: '/api/v2/workspaces/current',
      headers: { 'x-opensetu-console': '1' },
      payload: {
        webhookUrl: `${baseUrl}/api/v2/sim/webhook-sink/dev_sandbox_01`,
      },
    });
    expect(res.statusCode).toBe(200);
  });

  afterAll(async () => {
    await built.close();
  });

  it('rejects unauthenticated requests and issues Bearer token via /v1/auth/token', async () => {
    const unauth = await built.app.inject({
      method: 'GET',
      url: '/api/v2/workspaces/current',
    });
    expect(unauth.statusCode).toBe(401);
    expect(unauth.json().error.code).toBe('UNAUTHORIZED');

    const tokenRes = await built.app.inject({
      method: 'POST',
      url: '/v1/auth/token',
      payload: {
        clientID: DEFAULT_CLIENT_ID,
        secret: DEFAULT_CLIENT_SECRET,
        grant_type: 'client_credentials',
      },
    });
    expect(tokenRes.statusCode).toBe(200);
    bearerToken = tokenRes.json().access_token;
    expect(bearerToken).toMatch(/^ost_/);

    const authed = await built.app.inject({
      method: 'GET',
      url: '/api/v2/workspaces/current',
      headers: { authorization: `Bearer ${bearerToken}` },
    });
    expect(authed.statusCode).toBe(200);
    expect(authed.json().workspace.id).toBe('dev_sandbox_01');
  });

  it('enforces 24h Idempotency-Key replay and 409 conflict on body mismatch', async () => {
    const headers = {
      'x-client-id': DEFAULT_CLIENT_ID,
      'x-client-secret': DEFAULT_CLIENT_SECRET,
      'x-product-instance-id': DEFAULT_PRODUCT_INSTANCE_ID,
      'idempotency-key': 'idem-test-001',
    };

    const first = await built.app.inject({
      method: 'POST',
      url: '/api/v2/webhooks/test-ping',
      headers,
      payload: { note: 'ping-1' },
    });
    expect(first.statusCode).toBe(200);
    const firstId = first.json().deliveryId;

    const replay = await built.app.inject({
      method: 'POST',
      url: '/api/v2/webhooks/test-ping',
      headers,
      payload: { note: 'ping-1' },
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.headers['x-idempotent-replayed']).toBe('true');
    expect(replay.json().deliveryId).toBe(firstId);

    const conflict = await built.app.inject({
      method: 'POST',
      url: '/api/v2/webhooks/test-ping',
      headers,
      payload: { note: 'ping-different' },
    });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json().error.code).toBe('IDEMPOTENCY_KEY_CONFLICT');
  });

  it('delivers signed webhooks to built-in sink with valid HMAC signature', async () => {
    const pingRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/webhooks/test-ping',
      headers: { authorization: `Bearer ${bearerToken}` },
    });
    expect(pingRes.statusCode).toBe(200);
    const { deliveryId } = pingRes.json();

    await built.worker!.tickNow();

    const deliveriesRes = await built.app.inject({
      method: 'GET',
      url: '/api/v2/webhooks/deliveries',
      headers: { authorization: `Bearer ${bearerToken}` },
    });
    const found = deliveriesRes.json().deliveries.find((d: { id: string }) => d.id === deliveryId);
    expect(found).toBeDefined();
    expect(found.status).toBe('DELIVERED');
    expect(found.lastHttpStatus).toBe(200);

    const sinkRes = await built.app.inject({
      method: 'GET',
      url: '/api/v2/sim/webhook-sink',
      headers: { authorization: `Bearer ${bearerToken}` },
    });
    expect(sinkRes.statusCode).toBe(200);
    const msg = sinkRes.json().messages[0];
    expect(msg.eventType).toBe('TEST_PING');
    expect(msg.signatureValid).toBe(true);
  });
});
