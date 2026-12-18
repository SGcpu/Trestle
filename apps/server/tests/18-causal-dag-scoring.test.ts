import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { buildApp, type BuiltApp } from '../src/app.js';
import {
  DEFAULT_CLIENT_ID,
  DEFAULT_CLIENT_SECRET,
  DEFAULT_PRODUCT_INSTANCE_ID,
} from '../src/db/seed.js';
import { mockAccounts, mockTransactions, worldCausalEvents } from '../src/db/schema.js';

describe('Phase L3 — Causal Event Propagation DAG & Dynamic Credit Scoring', () => {
  let built: BuiltApp;

  const headers = {
    'x-client-id': DEFAULT_CLIENT_ID,
    'x-client-secret': DEFAULT_CLIENT_SECRET,
    'x-product-instance-id': DEFAULT_PRODUCT_INSTANCE_ID,
  };

  const consent = {
    purpose: 'CREDIT_UNDERWRITING',
    consentText: 'I authorize pulling my credit report for loan eligibility.',
    consentTimestamp: '2026-12-18T11:30:00.000Z',
  };

  beforeAll(async () => {
    built = await buildApp({ databaseUrl: 'memory://', enableWorker: true });
  });

  afterAll(async () => {
    await built.close();
  });

  it('adds an active Loan Tradeline to Bureau when a loan_disbursal payout is processed', async () => {
    const beforeBur = await built.app.inject({
      method: 'POST',
      url: '/api/v2/bureau/report',
      headers,
      payload: { bureau: 'CIBIL', pan: 'ABCPD1234E', consent },
    });
    const beforeCount = beforeBur.json().tradelines.length;

    const pRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/payouts',
      headers,
      payload: {
        mode: 'IMPS',
        purpose: 'loan_disbursal',
        amountInr: '150000.00',
        contact: { name: 'Aarav Deshmukh', contactType: 'borrower' },
        fundAccount: {
          accountType: 'bank_account',
          bankAccountNumber: '501000004821',
          bankIfsc: 'HDFC0000001',
        },
      },
    });
    expect(pRes.statusCode).toBe(201);
    const payoutId = pRes.json().id;

    await built.worker!.tickNow();

    const afterBur = await built.app.inject({
      method: 'POST',
      url: '/api/v2/bureau/report',
      headers,
      payload: { bureau: 'CIBIL', pan: 'ABCPD1234E', consent },
    });
    expect(afterBur.json().tradelines.length).toBe(beforeCount + 1);
    const added = afterBur.json().tradelines.find(
      (t: { accountId: string }) => t.accountId === `TL-${payoutId.slice(5, 13).toUpperCase()}`,
    );
    expect(added).toBeDefined();
    expect(added.status).toBe('ACTIVE');
    expect(added.sanctionedAmountPaise).toBe('15000000');

    const causal = await built.conn.db
      .select()
      .from(worldCausalEvents)
      .where(eq(worldCausalEvents.sourceObjectId, payoutId));
    expect(causal).toHaveLength(1);
    expect(causal[0].triggerEvent).toBe('PAYOUT_PROCESSED');
  });

  it('posts ₹590 ACH bounce fee, escalates DPD 000->030, and drops Credit Score on eNACH return', async () => {
    const db = built.conn.db;
    const [beforeAcc] = await db
      .select()
      .from(mockAccounts)
      .where(eq(mockAccounts.id, 'acc_priya_axis'))
      .limit(1);
    const balBefore = beforeAcc.currentBalancePaise;

    const burBefore = await built.app.inject({
      method: 'POST',
      url: '/api/v2/bureau/report',
      headers,
      payload: { bureau: 'CIBIL', pan: 'ABCPN5678K', consent },
    });
    const scoreBefore = burBefore.json().score;

    // Create & authorize eNACH mandate on Priya's Axis account
    const mRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/enach/mandates',
      headers,
      payload: {
        customerName: 'Priya Nair',
        customerMobile: '9876500001',
        bankCode: 'UTIB',
        ifscCode: 'UTIB0000001',
        accountNumber: '912000007710',
        maxAmountInr: '100000.00',
        frequency: 'MONTHLY',
        categoryCode: 'L001',
        startDate: '2026-01-01',
        endDate: '2030-12-31',
      },
    });
    const mandateId = mRes.json().id;
    await built.app.inject({
      method: 'POST',
      url: `/api/v2/sim/enach/mandates/${mandateId}/decide`,
      headers,
      payload: { decision: 'AUTHORIZE' },
    });

    // Trigger simulated 04 bounce
    const prsRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/enach/presentments',
      headers,
      payload: {
        mandateId,
        amountInr: '25000.00',
        presentmentDate: '2026-12-18',
        simulateCode: '04',
      },
    });
    expect(prsRes.statusCode).toBe(201);
    expect(prsRes.json().status).toBe('RETURNED');

    // Verify ₹590.00 (59000n paise) ACH RTN CHG fee debited
    const [afterAcc] = await db
      .select()
      .from(mockAccounts)
      .where(eq(mockAccounts.id, 'acc_priya_axis'))
      .limit(1);
    expect(afterAcc.currentBalancePaise).toBe(balBefore - 59000n);

    const txns = await db
      .select()
      .from(mockTransactions)
      .where(eq(mockTransactions.accountId, 'acc_priya_axis'));
    expect(txns.some((t) => t.narration.includes('ACH RTN CHG'))).toBe(true);

    // Verify DPD escalated & score dropped
    const burAfter = await built.app.inject({
      method: 'POST',
      url: '/api/v2/bureau/report',
      headers,
      payload: { bureau: 'CIBIL', pan: 'ABCPN5678K', consent },
    });
    expect(burAfter.json().score).toBeLessThan(scoreBefore);
    const tl = burAfter.json().tradelines[0];
    expect(tl.dpdHistory36m.some((c: { dpd: string }) => c.dpd === '030')).toBe(true);
  });

  it('appends Hard Enquiries on each CREDIT_UNDERWRITING bureau pull', async () => {
    const first = await built.app.inject({
      method: 'POST',
      url: '/api/v2/bureau/report',
      headers,
      payload: { bureau: 'CIBIL', pan: 'ABCPK1122N', consent },
    });
    const baseEnq = first.json().derivedAttributes.enquiriesLast30Days;

    for (let i = 0; i < 4; i++) {
      await built.app.inject({
        method: 'POST',
        url: '/api/v2/bureau/report',
        headers,
        payload: { bureau: 'CIBIL', pan: 'ABCPK1122N', consent },
      });
    }

    const sixth = await built.app.inject({
      method: 'POST',
      url: '/api/v2/bureau/report',
      headers,
      payload: { bureau: 'CIBIL', pan: 'ABCPK1122N', consent },
    });
    expect(sixth.json().derivedAttributes.enquiriesLast30Days).toBe(baseEnq + 5);
  });
});
