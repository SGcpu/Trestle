import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp, type BuiltApp } from '../src/app.js';
import {
  DEFAULT_CLIENT_ID,
  DEFAULT_CLIENT_SECRET,
  DEFAULT_PRODUCT_INSTANCE_ID,
} from '../src/db/seed.js';

describe('Phase V1 — Exportable / Importable State Snapshots & --seed Boot', () => {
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

  it('round-trips mutated persona balance, consent, and QR via export -> reset -> import(replace)', async () => {
    // 1. Inspect Aarav's HDFC account before mutation
    const pBefore = await built.app.inject({
      method: 'GET',
      url: '/api/v2/sim/fip/personas',
      headers,
    });
    expect(pBefore.statusCode).toBe(200);
    const aarav = pBefore.json().personas.find((p: { vua: string }) => p.vua === '9876543210@openaa');
    expect(aarav).toBeDefined();
    const hdfcAcc = aarav.accounts.find((a: { fipId: string; fiType: string }) => a.fipId === 'HDFC-FIP' && a.fiType === 'DEPOSIT');
    const originalBalancePaise = BigInt(hdfcAcc.currentBalancePaise);

    // 2. Inject a custom ₹60,000 salary bonus credit
    const injectRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/sim/fip/inject-transaction',
      headers,
      payload: {
        accountId: hdfcAcc.id,
        type: 'CREDIT',
        mode: 'NEFT',
        amount: '60000.00',
        narration: 'SNAPSHOT TEST BONUS CREDIT',
      },
    });
    expect(injectRes.statusCode).toBe(200);
    const mutatedBalancePaise = (originalBalancePaise + 6000000n).toString();

    // 3. Create a Consent and a UPI QR
    const consentRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/consents',
      headers,
      payload: {
        vua: '9876543210@openaa',
        fiTypes: ['DEPOSIT'],
        purpose: { code: '101', text: 'Snapshot Roundtrip Test' },
        dataRange: { from: '2026-01-01T00:00:00.000Z', to: '2026-12-31T23:59:59.000Z' },
      },
    });
    expect(consentRes.statusCode).toBe(201);
    const consentId = consentRes.json().id;

    const qrRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/payments/qr',
      headers,
      payload: {
        qrType: 'DYNAMIC',
        payeeVpa: 'merchant@openupi',
        payeeName: 'Snapshot Merchant',
        amount: '1499.00',
        note: 'Snapshot QR',
      },
    });
    expect(qrRes.statusCode).toBe(201);
    const qrId = qrRes.json().id;

    // 4. Export snapshot
    const exportRes = await built.app.inject({
      method: 'GET',
      url: '/api/v2/snapshots/export',
      headers,
    });
    expect(exportRes.statusCode).toBe(200);
    expect(exportRes.headers['content-disposition']).toContain('trestle-seed-dev_sandbox_01.json');

    const snapshot = exportRes.json();
    expect(snapshot.schemaVersion).toBe('trestle.snapshot.v1');
    expect(snapshot.personas).toHaveLength(8);
    expect(typeof snapshot.payoutAccount.balancePaise).toBe('string');

    const exportedAarav = snapshot.personas.find(
      (p: { customer: { vua: string } }) => p.customer.vua === '9876543210@openaa',
    );
    const exportedHdfc = exportedAarav.accounts.find(
      (a: { fipId: string; fiType: string }) => a.fipId === 'HDFC-FIP' && a.fiType === 'DEPOSIT',
    );
    expect(exportedHdfc.currentBalancePaise).toBe(mutatedBalancePaise);
    expect(snapshot.consents.some((c: { id: string }) => c.id === consentId)).toBe(true);
    expect(snapshot.upiQrs.some((q: { id: string }) => q.id === qrId)).toBe(true);

    // 5. Reset workspace (wipes mutated balance, consent, QR)
    const resetRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/sim/reset',
      headers,
    });
    expect(resetRes.statusCode).toBe(200);

    const pAfterReset = await built.app.inject({
      method: 'GET',
      url: '/api/v2/sim/fip/personas',
      headers,
    });
    const resetAarav = pAfterReset
      .json()
      .personas.find((p: { vua: string }) => p.vua === '9876543210@openaa');
    const resetHdfc = resetAarav.accounts.find((a: { fipId: string; fiType: string }) => a.fipId === 'HDFC-FIP' && a.fiType === 'DEPOSIT');
    expect(resetHdfc.currentBalancePaise).toBe(originalBalancePaise.toString());

    // 6. Import snapshot back with mode=replace
    const importRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/snapshots/import?mode=replace',
      headers,
      payload: snapshot,
    });
    expect(importRes.statusCode).toBe(200);
    const importBody = importRes.json();
    expect(importBody.importedWorkspaceId).toBe('dev_sandbox_01');
    expect(importBody.summary.personas).toBe(8);
    expect(importBody.summary.accounts).toBeGreaterThan(0);
    expect(importBody.summary.transactions).toBeGreaterThan(0);

    // 7. Verify exact state restored
    const pRestored = await built.app.inject({
      method: 'GET',
      url: '/api/v2/sim/fip/personas',
      headers,
    });
    const restoredAarav = pRestored
      .json()
      .personas.find((p: { vua: string }) => p.vua === '9876543210@openaa');
    const restoredHdfc = restoredAarav.accounts.find((a: { fipId: string; fiType: string }) => a.fipId === 'HDFC-FIP' && a.fiType === 'DEPOSIT');
    expect(restoredHdfc.currentBalancePaise).toBe(mutatedBalancePaise);

    const consentCheck = await built.app.inject({
      method: 'GET',
      url: `/api/v2/consents/${consentId}`,
      headers,
    });
    expect(consentCheck.statusCode).toBe(200);

    const qrCheck = await built.app.inject({
      method: 'GET',
      url: `/api/v2/payments/qr/${qrId}`,
      headers,
    });
    expect(qrCheck.statusCode).toBe(200);
  });

  it('imports snapshot into a brand-new isolated project with mode=new_project and rejects invalid schema', async () => {
    const badRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/snapshots/import',
      headers,
      payload: { schemaVersion: 'wrong.version', personas: 'not-an-array' },
    });
    expect(badRes.statusCode).toBe(400);
    expect(badRes.json().error.code).toBe('INVALID_SNAPSHOT_SCHEMA');
    expect(Array.isArray(badRes.json().error.details.issues)).toBe(true);

    const exportRes = await built.app.inject({
      method: 'GET',
      url: '/api/v2/snapshots/export',
      headers,
    });
    const snapshot = exportRes.json();
    snapshot.projectMeta.name = 'CI Lending Fixture';

    const newProjRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/snapshots/import?mode=new_project',
      headers,
      payload: snapshot,
    });
    expect(newProjRes.statusCode).toBe(200);
    const body = newProjRes.json();
    expect(body.importedWorkspaceId).toMatch(/^proj_/);
    expect(body.summary.personas).toBe(8);
  });

  it('boots with seedFile option and populates default workspace', async () => {
    const exportRes = await built.app.inject({
      method: 'GET',
      url: '/api/v2/snapshots/export',
      headers,
    });
    const snapshot = exportRes.json();
    snapshot.projectMeta.name = 'Boot Seeded Project';

    const tmpFile = path.join(os.tmpdir(), `trestle-seed-${Date.now()}.json`);
    fs.writeFileSync(tmpFile, JSON.stringify(snapshot), 'utf8');

    const seededApp = await buildApp({
      databaseUrl: 'memory://',
      enableWorker: false,
      seedFile: tmpFile,
    });
    try {
      expect(seededApp.seedSummary).toContain('Loaded seed snapshot:');
      expect(seededApp.seedSummary).toContain('8 personas');
      const wsRes = await seededApp.app.inject({
        method: 'GET',
        url: '/api/v2/workspaces/current',
        headers: { 'x-opensetu-console': '1' },
      });
      expect(wsRes.statusCode).toBe(200);
      expect(wsRes.json().workspace.name).toBe('Boot Seeded Project');
    } finally {
      await seededApp.close();
      fs.unlinkSync(tmpFile);
    }
  });
});
