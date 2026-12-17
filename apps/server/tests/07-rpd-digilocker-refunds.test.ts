import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp, type BuiltApp } from '../src/app.js';
import {
  DEFAULT_CLIENT_ID,
  DEFAULT_CLIENT_SECRET,
  DEFAULT_PRODUCT_INSTANCE_ID,
} from '../src/db/seed.js';

describe('Phase B — Reverse Penny Drop, VPA, Mock DigiLocker, Collect, Refunds & Settlements', () => {
  let built: BuiltApp;

  const authHeaders = {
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

  it('completes Reverse Penny Drop (₹1 verify + automatic refund) and Setu alias /api/verify/ban/reverse', async () => {
    const createRes = await built.app.inject({
      method: 'POST',
      url: '/api/verify/ban/reverse',
      headers: authHeaders,
      payload: { expectedName: 'Aarav Deshmukh', expiryMinutes: 10 },
    });
    expect(createRes.statusCode).toBe(201);
    const { id, upiUri, amount } = createRes.json();
    expect(id).toMatch(/^rpd_/);
    expect(amount).toBe('1.00');
    expect(upiUri).toContain('am=1.00');

    const completeRes = await built.app.inject({
      method: 'POST',
      url: `/api/v2/sim/rpd/${id}/complete`,
      headers: authHeaders,
      payload: {
        accountNumber: '0000123456784821',
        ifsc: 'HDFC0000001',
        accountHolderName: 'AARAV DESHMUKH',
        payerVpa: '9876543210@openaa',
      },
    });
    expect(completeRes.statusCode).toBe(200);
    expect(completeRes.json().rpd.status).toBe('VERIFIED');
    expect(completeRes.json().rpd.nameMatchScore).toBe(100);

    // Wait 1.6s for worker auto-refund
    await new Promise((r) => setTimeout(r, 1650));
    await built.worker!.tickNow();

    const getRes = await built.app.inject({
      method: 'GET',
      url: `/api/v2/verify/reverse-penny-drop/${id}`,
      headers: authHeaders,
    });
    expect(getRes.statusCode).toBe(200);
    expect(getRes.json().rpd.status).toBe('REFUNDED');
    expect(getRes.json().rpd.refundUtr).toMatch(/^RFD/);
  });

  it('validates VPAs and completes Mock DigiLocker OKYC flow', async () => {
    const vpaInvalid = await built.app.inject({
      method: 'POST',
      url: '/api/v2/verify/vpa',
      headers: authHeaders,
      payload: { vpa: 'invalid@ybl' },
    });
    expect(vpaInvalid.statusCode).toBe(200);
    expect(vpaInvalid.json().status).toBe('INVALID_VPA');

    const vpaMerchant = await built.app.inject({
      method: 'POST',
      url: '/api/v2/verify/vpa',
      headers: authHeaders,
      payload: { vpa: 'merchant@openupi' },
    });
    expect(vpaMerchant.json().status).toBe('VALID');
    expect(vpaMerchant.json().isMerchant).toBe(true);

    const dlCreate = await built.app.inject({
      method: 'POST',
      url: '/api/v2/digilocker/requests',
      headers: authHeaders,
      payload: { requestedDocs: ['PAN', 'DRIVING_LICENSE', 'IDENTITY_CARD'] },
    });
    expect(dlCreate.statusCode).toBe(201);
    const dlId = dlCreate.json().id;

    const dlDecide = await built.app.inject({
      method: 'POST',
      url: `/api/v2/sim/digilocker/${dlId}/decide`,
      headers: authHeaders,
      payload: { action: 'APPROVE', otp: '123456' },
    });
    expect(dlDecide.statusCode).toBe(200);
    expect(dlDecide.json().request.status).toBe('APPROVED');
    expect(dlDecide.json().request.documentsJson.PAN.sandboxToken).toBe('SIM-DL-USER-01');
    expect(dlDecide.json().request.documentsJson.DRIVING_LICENSE.licenseNumber).toBe('DL-MH02-2020-0019283');
  });

  it('supports UPI Collect, partial refunds with BIGINT guard, and daily settlement reports', async () => {
    const colRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/payments/collect',
      headers: authHeaders,
      payload: { payerVpa: '9876543210@openaa', amount: '500.00', note: 'Invoice 1' },
    });
    expect(colRes.statusCode).toBe(201);
    const collectId = colRes.json().collect.id;

    const approveRes = await built.app.inject({
      method: 'POST',
      url: `/api/v2/sim/upi/collect/${collectId}/decide`,
      headers: authHeaders,
      payload: { action: 'APPROVE' },
    });
    expect(approveRes.statusCode).toBe(200);
    const paymentId = approveRes.json().payment.id;
    expect(approveRes.json().payment.status).toBe('PAID');

    // Partial refund 1: ₹200.00
    const ref1 = await built.app.inject({
      method: 'POST',
      url: `/api/v2/payments/${paymentId}/refund`,
      headers: authHeaders,
      payload: { amount: '200.00', reason: 'Partial item return' },
    });
    expect(ref1.statusCode).toBe(201);
    expect(ref1.json().refund.status).toBe('PROCESSED');

    // Over-refund ₹350.00 (200 + 350 > 500) -> 422 REFUND_EXCEEDS_PAYMENT
    const refOver = await built.app.inject({
      method: 'POST',
      url: `/api/v2/payments/${paymentId}/refund`,
      headers: authHeaders,
      payload: { amount: '350.00' },
    });
    expect(refOver.statusCode).toBe(422);
    expect(refOver.json().error.code).toBe('REFUND_EXCEEDS_PAYMENT');

    // Settlement report
    const stlRes = await built.app.inject({
      method: 'GET',
      url: '/api/v2/settlements',
      headers: authHeaders,
    });
    expect(stlRes.statusCode).toBe(200);
    const today = stlRes.json().settlements[0];
    expect(today.grossAmount).toBe('500.00');
    expect(today.refundAmount).toBe('200.00');
    expect(today.netSettledAmount).toBe('300.00');
  });
});
