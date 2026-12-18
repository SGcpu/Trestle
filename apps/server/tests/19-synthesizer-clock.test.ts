import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { buildApp, type BuiltApp } from '../src/app.js';
import {
  DEFAULT_CLIENT_ID,
  DEFAULT_CLIENT_SECRET,
  DEFAULT_PRODUCT_INSTANCE_ID,
} from '../src/db/seed.js';
import { mockAccounts, mockGstReturns, mockTransactions } from '../src/db/schema.js';

describe('Phase L4 — Financial DNA Persona Synthesizer & Virtual Time-Warp Clock', () => {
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

  it('synthesizes a Salaried persona with balanced 12-month AA ledger, eNACH UMRN, and Bureau profile', async () => {
    const res = await built.app.inject({
      method: 'POST',
      url: '/api/v2/world/personas/synthesize',
      headers,
      payload: {
        name: 'Siddharth Rao',
        city: 'Bengaluru',
        employmentType: 'SALARIED',
        monthlyNetIncomeInr: 120000,
        foirTargetPct: 40,
        savingsRatePct: 22,
        riskProfile: 'MODERATE',
        creditHistoryMonths: 48,
        modules: ['DEPOSIT', 'MUTUAL_FUNDS', 'EQUITIES', 'ENACH_EMI', 'BUREAU'],
        seed: 4201,
      },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().count).toBe(1);
    const p = res.json().personas[0];
    expect(p.enachMandatesCreated).toBe(1);
    expect(p.bureauScore).toBeGreaterThanOrEqual(600);

    // Verify exact BIGINT ledger continuity
    const db = built.conn.db;
    const [acc] = await db
      .select()
      .from(mockAccounts)
      .where(eq(mockAccounts.id, p.depositAccountId))
      .limit(1);
    const txns = await db
      .select()
      .from(mockTransactions)
      .where(eq(mockTransactions.accountId, p.depositAccountId));

    const net = txns.reduce(
      (sum, t) => (t.type === 'CREDIT' ? sum + t.amountPaise : sum - t.amountPaise),
      acc.openingBalancePaise,
    );
    expect(net).toBe(acc.currentBalancePaise);
    expect(txns.length).toBeGreaterThan(30);

    // Verify Customer 360° endpoint works
    const c360 = await built.app.inject({
      method: 'GET',
      url: `/api/v2/world/customer-360/${p.customerId}`,
      headers,
    });
    expect(c360.statusCode).toBe(200);
    expect(c360.json().kpis.activeMandatesCount).toBeGreaterThanOrEqual(1);
    expect(c360.json().identifiers.length).toBeGreaterThanOrEqual(4);
  });

  it('synthesizes an MSME persona with correlated GSTN-FIP GSTR-3B returns', async () => {
    const res = await built.app.inject({
      method: 'POST',
      url: '/api/v2/world/personas/synthesize',
      headers,
      payload: {
        name: 'Kavita Traders',
        city: 'Mumbai',
        employmentType: 'MSME',
        monthlyNetIncomeInr: 200000,
        foirTargetPct: 25,
        savingsRatePct: 20,
        riskProfile: 'LOW',
        modules: ['DEPOSIT', 'GST', 'ENACH_EMI', 'BUREAU'],
        seed: 8801,
      },
    });
    expect(res.statusCode).toBe(201);
    const p = res.json().personas[0];

    const c360 = await built.app.inject({
      method: 'GET',
      url: `/api/v2/world/customer-360/${p.customerId}`,
      headers,
    });
    const gstAcc = c360.json().accounts.find((a: { fiType: string }) => a.fiType === 'GST');
    expect(gstAcc).toBeDefined();

    const gstRows = await built.conn.db
      .select()
      .from(mockGstReturns)
      .where(eq(mockGstReturns.accountId, gstAcc.id));
    expect(gstRows).toHaveLength(12);
    expect(gstRows[0].taxableValuePaise).toBe(20000000n);
  });

  it('advances Virtual Clock +30 days, executes salaries/eNACH/SIPs, and resets clock', async () => {
    const beforeClock = await built.app.inject({
      method: 'GET',
      url: '/api/v2/world/clock',
      headers,
    });
    expect(beforeClock.statusCode).toBe(200);

    const advRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/world/clock/advance',
      headers,
      payload: { days: 30 },
    });
    expect(advRes.statusCode).toBe(200);
    const body = advRes.json();
    expect(body.daysAdvanced).toBe(30);
    expect(body.eventsExecuted.salariesCredited).toBeGreaterThanOrEqual(2);
    expect(body.eventsExecuted.enachSettled + body.eventsExecuted.enachBounced).toBeGreaterThanOrEqual(1);
    expect(body.eventsExecuted.sipsExecuted).toBeGreaterThanOrEqual(1);
    expect(body.eventsExecuted.bureauScoresUpdated).toBeGreaterThanOrEqual(1);

    const resetRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/world/clock/reset',
      headers,
    });
    expect(resetRes.statusCode).toBe(200);
    expect(resetRes.json().offsetDays).toBe(0);
  });
});
