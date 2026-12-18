import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp, type BuiltApp } from '../src/app.js';
import {
  DEFAULT_CLIENT_ID,
  DEFAULT_CLIENT_SECRET,
  DEFAULT_PRODUCT_INSTANCE_ID,
} from '../src/db/seed.js';

describe('Phase V2 — Money-Out Payouts Engine', () => {
  let built: BuiltApp;

  const headers = {
    'x-client-id': DEFAULT_CLIENT_ID,
    'x-client-secret': DEFAULT_CLIENT_SECRET,
    'x-product-instance-id': DEFAULT_PRODUCT_INSTANCE_ID,
  };

  beforeAll(async () => {
    built = await buildApp({ databaseUrl: 'memory://', enableWorker: true });
  });

  afterAll(async () => {
    await built.close();
  });

  it('seeds ₹10,00,000.00 treasury and enforces IMPS/NEFT/RTGS/UPI rail limits & idempotency', async () => {
    const trRes = await built.app.inject({
      method: 'GET',
      url: '/api/v2/payouts/treasury',
      headers,
    });
    expect(trRes.statusCode).toBe(200);
    expect(trRes.json().treasury.balancePaise).toBe('100000000');
    expect(trRes.json().treasury.balanceInr).toBe('1000000.00');

    // UPI > ₹1L rejected
    const upiOver = await built.app.inject({
      method: 'POST',
      url: '/api/v2/payouts',
      headers,
      payload: {
        mode: 'UPI',
        amountInr: '100001.00',
        contact: { name: 'Vendor A', contactType: 'vendor' },
        fundAccount: { accountType: 'vpa', vpaAddress: 'vendor@okicici' },
      },
    });
    expect(upiOver.statusCode).toBe(422);
    expect(upiOver.json().error.code).toBe('RAIL_LIMIT_EXCEEDED');

    // IMPS > ₹5L rejected
    const impsOver = await built.app.inject({
      method: 'POST',
      url: '/api/v2/payouts',
      headers,
      payload: {
        mode: 'IMPS',
        amountInr: '500001.00',
        contact: { name: 'Vendor B', contactType: 'vendor' },
        fundAccount: {
          accountType: 'bank_account',
          bankAccountNumber: '123456789012',
          bankIfsc: 'HDFC0000001',
        },
      },
    });
    expect(impsOver.statusCode).toBe(422);
    expect(impsOver.json().error.code).toBe('RAIL_LIMIT_EXCEEDED');

    // RTGS < ₹2L rejected
    const rtgsUnder = await built.app.inject({
      method: 'POST',
      url: '/api/v2/payouts',
      headers,
      payload: {
        mode: 'RTGS',
        amountInr: '199999.00',
        contact: { name: 'Vendor C', contactType: 'vendor' },
        fundAccount: {
          accountType: 'bank_account',
          bankAccountNumber: '123456789012',
          bankIfsc: 'HDFC0000001',
        },
      },
    });
    expect(rtgsUnder.statusCode).toBe(422);
    expect(rtgsUnder.json().error.code).toBe('RTGS_MINIMUM_AMOUNT');

    // Valid RTGS Composite Payout with Idempotency-Key
    const rtgsPayload = {
      mode: 'RTGS',
      purpose: 'vendor_settlement',
      amountInr: '250000.00',
      referenceId: 'INV-RTGS-001',
      contact: { name: 'Acme Logistics', contactType: 'vendor' },
      fundAccount: {
        accountType: 'bank_account',
        bankAccountNumber: '501000123456',
        bankIfsc: 'HDFC0000001',
      },
    };
    const r1 = await built.app.inject({
      method: 'POST',
      url: '/api/v2/payouts',
      headers: { ...headers, 'Idempotency-Key': 'idem-rtgs-1' },
      payload: rtgsPayload,
    });
    expect(r1.statusCode).toBe(201);
    const pId = r1.json().id;
    expect(pId).toMatch(/^pout_/);

    // Replay same Idempotency-Key
    const r2 = await built.app.inject({
      method: 'POST',
      url: '/api/v2/payouts',
      headers: { ...headers, 'Idempotency-Key': 'idem-rtgs-1' },
      payload: rtgsPayload,
    });
    expect(r2.statusCode).toBe(201);
    expect(r2.json().id).toBe(pId);

    await built.worker!.tickNow();

    const getRes = await built.app.inject({
      method: 'GET',
      url: `/api/v2/payouts/${pId}`,
      headers,
    });
    expect(getRes.statusCode).toBe(200);
    expect(getRes.json().status).toBe('PROCESSED');
    expect(getRes.json().utr).toMatch(/^RTRST\d{17}$/);
    expect(getRes.json().feePaise).toBe('2500');
  });

  it('queues payouts FIFO when treasury is low and drains automatically on top-up', async () => {
    // Set treasury balance to ₹1,000.00
    await built.app.inject({
      method: 'POST',
      url: '/api/v2/payouts/treasury/topup',
      headers,
      payload: { setBalanceInr: '1000.00' },
    });

    // queueIfLowBalance=false rejects immediately
    const rejectRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/payouts',
      headers,
      payload: {
        mode: 'UPI',
        amountInr: '2000.00',
        queueIfLowBalance: false,
        contact: { name: 'Driver 1', contactType: 'driver' },
        fundAccount: { accountType: 'vpa', vpaAddress: 'driver1@okaxis' },
      },
    });
    expect(rejectRes.statusCode).toBe(422);
    expect(rejectRes.json().error.code).toBe('INSUFFICIENT_TREASURY_BALANCE');

    // Create 2 queued payouts (₹2,000 + ₹3,000) and 1 to cancel
    const q1 = await built.app.inject({
      method: 'POST',
      url: '/api/v2/payouts',
      headers,
      payload: {
        mode: 'UPI',
        amountInr: '2000.00',
        contact: { name: 'Driver 1', contactType: 'driver' },
        fundAccount: { accountType: 'vpa', vpaAddress: 'driver1@okaxis' },
      },
    });
    expect(q1.statusCode).toBe(201);
    expect(q1.json().status).toBe('QUEUED');
    expect(q1.json().queueReason).toBe('INSUFFICIENT_BALANCE');

    const q2 = await built.app.inject({
      method: 'POST',
      url: '/api/v2/payouts',
      headers,
      payload: {
        mode: 'UPI',
        amountInr: '3000.00',
        contact: { name: 'Driver 2', contactType: 'driver' },
        fundAccount: { accountType: 'vpa', vpaAddress: 'driver2@okaxis' },
      },
    });
    expect(q2.statusCode).toBe(201);
    expect(q2.json().status).toBe('QUEUED');

    // Cancel q2, then top-up ₹1,500 (total ₹2,500 -> drains q1!)
    const cancelRes = await built.app.inject({
      method: 'POST',
      url: `/api/v2/payouts/${q2.json().id}/cancel`,
      headers,
    });
    expect(cancelRes.statusCode).toBe(200);
    expect(cancelRes.json().status).toBe('CANCELLED');

    const topupRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/payouts/treasury/topup',
      headers,
      payload: { amountInr: '1500.00' },
    });
    expect(topupRes.statusCode).toBe(200);
    expect(topupRes.json().drainedPayoutIds).toContain(q1.json().id);

    await built.worker!.tickNow();
    const q1After = await built.app.inject({
      method: 'GET',
      url: `/api/v2/payouts/${q1.json().id}`,
      headers,
    });
    expect(q1After.json().status).toBe('PROCESSED');
    expect(q1After.json().utr).toMatch(/^\d{12}$/);
  });

  it('refunds treasury atomically on ...0000 failure and ...7777 delayed bank reversal', async () => {
    await built.app.inject({
      method: 'POST',
      url: '/api/v2/payouts/treasury/topup',
      headers,
      payload: { setBalanceInr: '50000.00' },
    });

    // 1. Magic ...0000 failure
    const failRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/payouts',
      headers,
      payload: {
        mode: 'IMPS',
        amountInr: '1000.00',
        contact: { name: 'Closed Acc', contactType: 'borrower' },
        fundAccount: {
          accountType: 'bank_account',
          bankAccountNumber: '99990000',
          bankIfsc: 'SBIN0000001',
        },
      },
    });
    expect(failRes.statusCode).toBe(201);
    await built.worker!.tickNow();

    const failAfter = await built.app.inject({
      method: 'GET',
      url: `/api/v2/payouts/${failRes.json().id}`,
      headers,
    });
    expect(failAfter.json().status).toBe('FAILED');
    expect(failAfter.json().failureReason).toBe('BENEFICIARY_ACCOUNT_CLOSED');

    // Treasury should be fully refunded (₹50,000.00)
    const trAfterFail = await built.app.inject({
      method: 'GET',
      url: '/api/v2/payouts/treasury',
      headers,
    });
    expect(trAfterFail.json().treasury.balanceInr).toBe('50000.00');

    // 2. Magic ...7777 delayed bank reversal (auto-reverses 3s after PROCESSED)
    const revRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/payouts',
      headers,
      payload: {
        mode: 'IMPS',
        amountInr: '2000.00',
        contact: { name: 'Reverse Acc', contactType: 'borrower' },
        fundAccount: {
          accountType: 'bank_account',
          bankAccountNumber: '88887777',
          bankIfsc: 'ICIC0000001',
        },
      },
    });
    expect(revRes.statusCode).toBe(201);
    await built.worker!.tickNow();

    const procCheck = await built.app.inject({
      method: 'GET',
      url: `/api/v2/payouts/${revRes.json().id}`,
      headers,
    });
    expect(procCheck.json().status).toBe('PROCESSED');
    expect(procCheck.json().utr).toBeTruthy();

    // Wait 3.2s and tick worker to trigger delayed reversal
    await new Promise((r) => setTimeout(r, 3200));
    await built.worker!.tickNow();

    const revAfter = await built.app.inject({
      method: 'GET',
      url: `/api/v2/payouts/${revRes.json().id}`,
      headers,
    });
    expect(revAfter.json().status).toBe('REVERSED');
    expect(revAfter.json().reversalReason).toBe('BENEFICIARY_BANK_REJECTION');

    // Treasury refunded back to ₹50,000.00
    const trAfterRev = await built.app.inject({
      method: 'GET',
      url: '/api/v2/payouts/treasury',
      headers,
    });
    expect(trAfterRev.json().treasury.balanceInr).toBe('50000.00');
  }, 15000);
});
