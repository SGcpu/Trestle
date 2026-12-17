import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { buildApp, type BuiltApp } from '../src/app.js';
import { apiRequestLogs, authTokens } from '../src/db/schema.js';
import { runStorageHygieneCleanup } from '../src/workers/engine.js';
import {
  DEFAULT_CLIENT_ID,
  DEFAULT_CLIENT_SECRET,
  DEFAULT_PRODUCT_INSTANCE_ID,
  DEFAULT_WORKSPACE_ID,
} from '../src/db/seed.js';

describe('Phase G2 — Concurrency Hardening & Storage Hygiene', () => {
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

  it('prevents Dynamic QR double-spend under 5 simultaneous Promise.all payments', async () => {
    const qrRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/payments/qr',
      headers: authHeaders,
      payload: {
        qrType: 'DYNAMIC',
        payeeVpa: 'merchant@openupi',
        payeeName: 'Race Store',
        amount: '499.00',
      },
    });
    expect(qrRes.statusCode).toBe(201);
    const qrId = qrRes.json().id;

    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        built.app.inject({
          method: 'POST',
          url: '/api/v2/sim/upi/pay',
          headers: authHeaders,
          payload: {
            qrId,
            payerVpa: `user${i}@okicici`,
            outcome: 'SUCCESS',
          },
        }),
      ),
    );

    const successes = results.filter((r) => r.statusCode === 200);
    const conflicts = results.filter((r) => r.statusCode === 409 && r.json().error.code === 'QR_ALREADY_PAID');

    expect(successes).toHaveLength(1);
    expect(conflicts).toHaveLength(4);
  });

  it('handles simultaneous POST requests with the same Idempotency-Key with zero 500s', async () => {
    const headers = { ...authHeaders, 'idempotency-key': 'concurrent-idem-001' };
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        built.app.inject({
          method: 'POST',
          url: '/api/v2/webhooks/test-ping',
          headers,
          payload: { concurrent: true },
        }),
      ),
    );

    expect(results.every((r) => r.statusCode < 500)).toBe(true);
    const okCount = results.filter((r) => r.statusCode === 200).length;
    expect(okCount).toBeGreaterThanOrEqual(1);
  });

  it('caps logs to 1,000 rows, prunes expired tokens, and deletes orphaned eSign PDFs', async () => {
    const { db } = built.conn;

    // Insert 1,050 log rows
    const batch = Array.from({ length: 1050 }, (_, i) => ({
      id: `req_hyg_${i}`,
      workspaceId: DEFAULT_WORKSPACE_ID,
      traceId: `trc_hyg_${i}`,
      method: 'GET',
      path: '/api/v2/health-sim',
      statusCode: 200,
      latencyMs: 5,
      source: 'EXTERNAL_APP',
      createdAt: new Date(Date.now() - (1050 - i) * 1000),
    }));
    for (let i = 0; i < batch.length; i += 200) {
      await db.insert(apiRequestLogs).values(batch.slice(i, i + 200));
    }

    // Insert expired auth token
    await db.insert(authTokens).values({
      tokenHash: 'expired_tok_hash_001',
      workspaceId: DEFAULT_WORKSPACE_ID,
      expiresAt: new Date(Date.now() - 60_000),
    });

    // Create orphaned eSign PDF file on disk
    const esignDir = path.resolve(process.env.ESIGN_DIR || './data/esign', DEFAULT_WORKSPACE_ID);
    fs.mkdirSync(esignDir, { recursive: true });
    const orphanPath = path.join(esignDir, 'esg_orphan999999-orig.pdf');
    fs.writeFileSync(orphanPath, '%PDF-1.4\n%%EOF');

    await runStorageHygieneCleanup(built.conn);

    const remainingLogs = await db
      .select({ id: apiRequestLogs.id })
      .from(apiRequestLogs)
      .where(eq(apiRequestLogs.workspaceId, DEFAULT_WORKSPACE_ID));
    expect(remainingLogs).toHaveLength(1000);

    const remainingExpired = await db
      .select()
      .from(authTokens)
      .where(eq(authTokens.tokenHash, 'expired_tok_hash_001'));
    expect(remainingExpired).toHaveLength(0);

    expect(fs.existsSync(orphanPath)).toBe(false);
  });
});
