import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp, type BuiltApp } from '../src/app.js';
import {
  DEFAULT_CLIENT_ID,
  DEFAULT_CLIENT_SECRET,
  DEFAULT_PRODUCT_INSTANCE_ID,
} from '../src/db/seed.js';

describe('Phase V3 — NPCI eNACH & Synthetic Credit Bureau', () => {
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

  it('creates eNACH mandate, mints 20-char UMRN, and classifies Technical Rejects vs Bank Returns', async () => {
    const createRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/enach/mandates',
      headers,
      payload: {
        authMode: 'NETBANKING',
        customerName: 'Aarav Deshmukh',
        customerMobile: '9876543210',
        bankCode: 'HDFC',
        ifscCode: 'HDFC0000001',
        accountNumber: '501000991122',
        maxAmountInr: '250000.00',
        frequency: 'MONTHLY',
        categoryCode: 'L001',
        startDate: '2026-01-01',
        endDate: '2030-12-31',
      },
    });
    expect(createRes.statusCode).toBe(201);
    const mandateId = createRes.json().id;
    expect(mandateId).toMatch(/^enm_/);

    // Authorize via hosted ONMAGS decision
    const authRes = await built.app.inject({
      method: 'POST',
      url: `/api/v2/sim/enach/mandates/${mandateId}/decide`,
      headers,
      payload: { decision: 'AUTHORIZE', authMode: 'ESIGN_SANDBOX' },
    });
    expect(authRes.statusCode).toBe(200);
    const umrn: string = authRes.json().umrn;
    expect(umrn).toMatch(/^HDFC701\d{13}$/);
    expect(umrn).toHaveLength(20);
    expect(authRes.json().status).toBe('ACTIVE');

    // Batch Presentment: valid debit, amount > max (code 26), simulated 04 (Capacity), simulated 06 (Intent)
    const batchRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/enach/presentments',
      headers,
      payload: {
        presentments: [
          { mandateId, amountInr: '25000.00', presentmentDate: '2026-12-18' },
          { mandateId, amountInr: '300000.00', presentmentDate: '2026-12-18' },
          { mandateId, amountInr: '25000.00', presentmentDate: '2026-12-18', simulateCode: '04' },
          { mandateId, amountInr: '25000.00', presentmentDate: '2026-12-18', simulateCode: '06' },
        ],
      },
    });
    expect(batchRes.statusCode).toBe(201);
    const items = batchRes.json().presentments;
    expect(items).toHaveLength(4);

    expect(items[0].status).toBe('SETTLED');
    expect(items[0].utr).toMatch(/^\d{12}$/);

    expect(items[1].status).toBe('REJECTED');
    expect(items[1].npciCode).toBe('26');
    expect(items[1].npciCategory).toBe('TECHNICAL_REJECT');

    expect(items[2].status).toBe('RETURNED');
    expect(items[2].npciCode).toBe('04');
    expect(items[2].npciCategory).toBe('CAPACITY_RETURN');

    expect(items[3].status).toBe('RETURNED');
    expect(items[3].npciCode).toBe('06');
    expect(items[3].npciCategory).toBe('INTENT_RETURN');

    // Analytics strip
    const listPrs = await built.app.inject({
      method: 'GET',
      url: '/api/v2/enach/presentments',
      headers,
    });
    expect(listPrs.json().analytics.settled).toBe(1);
    expect(listPrs.json().analytics.technicalRejects).toBe(1);
    expect(listPrs.json().analytics.capacityReturns).toBe(1);
    expect(listPrs.json().analytics.intentReturns).toBe(1);

    // Suspend -> Resume -> Cancel
    const susp = await built.app.inject({
      method: 'POST',
      url: `/api/v2/enach/mandates/${mandateId}/suspend`,
      headers,
    });
    expect(susp.json().status).toBe('SUSPENDED');

    const resm = await built.app.inject({
      method: 'POST',
      url: `/api/v2/enach/mandates/${mandateId}/resume`,
      headers,
    });
    expect(resm.json().status).toBe('ACTIVE');

    // Inspector works for enm_* and prs_*
    const inspEnm = await built.app.inject({
      method: 'GET',
      url: `/api/v2/inspector/${mandateId}`,
      headers,
    });
    expect(inspEnm.statusCode).toBe(200);
    expect(inspEnm.json().resourceType).toBe('ENACH_MANDATE');

    const inspPrs = await built.app.inject({
      method: 'GET',
      url: `/api/v2/inspector/${items[0].id}`,
      headers,
    });
    expect(inspPrs.statusCode).toBe(200);
    expect(inspPrs.json().resourceType).toBe('ENACH_PRESENTMENT');
  });

  it('enforces mandatory consent, returns all 8 persona credit scores, and supports live score override', async () => {
    // Missing consent -> 400 CONSENT_REQUIRED
    const noConsent = await built.app.inject({
      method: 'POST',
      url: '/api/v2/bureau/report',
      headers,
      payload: {
        bureau: 'CIBIL',
        pan: 'ABCPD1234E',
      },
    });
    expect(noConsent.statusCode).toBe(400);
    expect(noConsent.json().error.code).toBe('CONSENT_REQUIRED');

    const consent = {
      purpose: 'CREDIT_UNDERWRITING',
      consentText: 'I authorize pulling my credit report for loan eligibility.',
      consentTimestamp: '2026-12-18T11:30:00.000Z',
    };

    const expectedPersonas = [
      { pan: 'ABCPD1234E', score: 782, band: 'PRIME' },
      { pan: 'ABCPN5678K', score: 744, band: 'PRIME' },
      { pan: 'ABCPK9012M', score: 595, band: 'SUBPRIME' },
      { pan: 'ABCPJ3456P', score: -1, band: 'NTC' },
      { pan: 'ABCPY7812R', score: -1, band: 'NTC' },
      { pan: 'ABCPS4411L', score: 818, band: 'SUPER_PRIME' },
      { pan: 'ABCPV2299Q', score: 612, band: 'NEAR_PRIME' },
      { pan: 'ABCPK1122N', score: 765, band: 'PRIME' },
    ];

    let lastReportId = '';
    for (const p of expectedPersonas) {
      const res = await built.app.inject({
        method: 'POST',
        url: '/api/v2/bureau/report',
        headers,
        payload: { bureau: 'CIBIL', pan: p.pan, consent },
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.score).toBe(p.score);
      expect(body.scoreBand).toBe(p.band);
      expect(body.reportId).toMatch(/^bur_/);
      lastReportId = body.reportId;

      if (p.pan === 'ABCPV2299Q') {
        expect(body.derivedAttributes.enquiriesLast30Days).toBe(11);
      }
      if (p.pan === 'ABCPK9012M') {
        expect(body.derivedAttributes.creditCardUtilizationPct).toBe(88);
        expect(body.derivedAttributes.maxDpdLast12Months).toBe(90);
      }
    }

    // Inspector works for bur_*
    const inspBur = await built.app.inject({
      method: 'GET',
      url: `/api/v2/inspector/${lastReportId}`,
      headers,
    });
    expect(inspBur.statusCode).toBe(200);
    expect(inspBur.json().resourceType).toBe('BUREAU_REPORT');

    // Live override Aarav's score to 580
    const ovrRes = await built.app.inject({
      method: 'PUT',
      url: '/api/v2/bureau/profiles/ABCPD1234E',
      headers,
      payload: { score: 580 },
    });
    expect(ovrRes.statusCode).toBe(200);
    expect(ovrRes.json().profile.score).toBe(580);
    expect(ovrRes.json().profile.scoreBand).toBe('SUBPRIME');

    const rePull = await built.app.inject({
      method: 'POST',
      url: '/api/v2/bureau/report',
      headers,
      payload: { bureau: 'EXPERIAN', pan: 'ABCPD1234E', consent },
    });
    expect(rePull.statusCode).toBe(200);
    expect(rePull.json().score).toBe(580);
    expect(rePull.json().bureau).toBe('EXPERIAN');
  });
});
