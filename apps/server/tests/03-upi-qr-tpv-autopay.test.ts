import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PNG } from 'pngjs';
import jsQR from 'jsqr';
import { buildApp, type BuiltApp } from '../src/app.js';
import {
  DEFAULT_CLIENT_ID,
  DEFAULT_CLIENT_SECRET,
  DEFAULT_PRODUCT_INSTANCE_ID,
} from '../src/db/seed.js';

function decodeQrPng(pngBuffer: Buffer): string {
  const png = PNG.sync.read(pngBuffer);
  const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  if (!decoded) throw new Error('Failed to decode QR from PNG');
  return decoded.data;
}

describe('Phase 3 — UPI QR, TPV, MockPay & AutoPay Mandates', () => {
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

  it('builds RFC 3986 upi://pay URIs, encodes/decodes PNG QR via pngjs + jsQR, and supports LAN_WEB_SCAN', async () => {
    const createRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/payments/qr',
      headers: authHeaders,
      payload: {
        qrType: 'DYNAMIC',
        merchantRefId: 'ORD_1001',
        payeeVpa: 'merchant@openupi',
        payeeName: 'Acme Coffee House',
        amount: '499.00',
        note: 'Order 1001 Latte',
        mcc: '5812',
        tpvAccountNumber: '123456789012',
        tpvIfsc: 'HDFC0000001',
      },
    });
    expect(createRes.statusCode).toBe(201);
    const qr = createRes.json();
    expect(qr.upiUri).toContain('pn=Acme%20Coffee%20House');
    expect(qr.upiUri).not.toContain('+');
    expect(qr.upiUri).toContain('am=499.00');
    expect(qr.upiUri).toContain('mode=15');

    // Duplicate merchantRefId -> 409 DUPLICATE_MERCHANT_REF
    const dupRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/payments/qr',
      headers: authHeaders,
      payload: {
        qrType: 'DYNAMIC',
        merchantRefId: 'ORD_1001',
        payeeVpa: 'merchant@openupi',
        payeeName: 'Acme Coffee House',
        amount: '499.00',
      },
    });
    expect(dupRes.statusCode).toBe(409);
    expect(dupRes.json().error.code).toBe('DUPLICATE_MERCHANT_REF');

    // Decode PNG QR in STANDARD_UPI mode
    const pngRes = await built.app.inject({
      method: 'GET',
      url: qr.qrImageUrl,
      headers: authHeaders,
    });
    expect(pngRes.statusCode).toBe(200);
    expect(decodeQrPng(pngRes.rawPayload)).toBe(qr.upiUri);

    // Switch to LAN_WEB_SCAN and decode PNG QR
    await built.app.inject({
      method: 'PATCH',
      url: '/api/v2/workspaces/current',
      headers: authHeaders,
      payload: { qrScanMode: 'LAN_WEB_SCAN' },
    });
    const lanPngRes = await built.app.inject({
      method: 'GET',
      url: qr.qrImageUrl,
      headers: authHeaders,
    });
    expect(decodeQrPng(lanPngRes.rawPayload)).toMatch(new RegExp(`^http://.+:\\d+/sim/upi/pay/${qr.id}$`));

    // TPV mismatch -> 422 TPV_ERROR
    const tpvFail = await built.app.inject({
      method: 'POST',
      url: '/api/v2/sim/upi/pay',
      headers: authHeaders,
      payload: {
        qrId: qr.id,
        payerVpa: 'aarav@okhdfc',
        payerAccountNumber: '999999999999',
        payerIfsc: 'SBIN0000001',
        outcome: 'SUCCESS',
      },
    });
    expect(tpvFail.statusCode).toBe(422);
    expect(tpvFail.json().error.code).toBe('TPV_ERROR');

    // TPV match -> 200 PAID with 12-digit RRN
    const tpvOk = await built.app.inject({
      method: 'POST',
      url: '/api/v2/sim/upi/pay',
      headers: authHeaders,
      payload: {
        qrId: qr.id,
        payerVpa: 'aarav@okhdfc',
        payerAccountNumber: '123456789012',
        payerIfsc: 'HDFC0000001',
        outcome: 'SUCCESS',
      },
    });
    expect(tpvOk.statusCode).toBe(200);
    expect(tpvOk.json().payment.status).toBe('PAID');
    expect(tpvOk.json().payment.rrn).toMatch(/^\d{12}$/);

    // Double payment on Dynamic QR -> 409 QR_ALREADY_PAID
    const doublePay = await built.app.inject({
      method: 'POST',
      url: '/api/v2/sim/upi/pay',
      headers: authHeaders,
      payload: {
        qrId: qr.id,
        payerVpa: 'aarav@okhdfc',
        payerAccountNumber: '123456789012',
        payerIfsc: 'HDFC0000001',
        outcome: 'SUCCESS',
      },
    });
    expect(doublePay.statusCode).toBe(409);
    expect(doublePay.json().error.code).toBe('QR_ALREADY_PAID');
  });

  it('supports AutoPay mandate approval, pre-debit guard, maxAmount check, and execution', async () => {
    await built.app.inject({
      method: 'PATCH',
      url: '/api/v2/workspaces/current',
      headers: authHeaders,
      payload: { fastForwardPreDebit: false },
    });

    const mRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/mandates',
      headers: authHeaders,
      payload: {
        vpa: '9876543210@openaa',
        maxAmount: '1500.00',
        frequency: 'MONTHLY',
        startDate: '2026-01-01',
        endDate: '2027-01-01',
      },
    });
    expect(mRes.statusCode).toBe(201);
    const mandateId = mRes.json().mandate.id;

    // Approve mandate
    await built.app.inject({
      method: 'POST',
      url: `/api/v2/sim/mandates/${mandateId}/decide`,
      headers: authHeaders,
      payload: { action: 'APPROVE' },
    });

    // Execute without pre-debit notify when fastForwardPreDebit=false -> 409 PRE_DEBIT_REQUIRED
    const noNotify = await built.app.inject({
      method: 'POST',
      url: `/api/v2/mandates/${mandateId}/execute`,
      headers: authHeaders,
      payload: { amount: '500.00' },
    });
    expect(noNotify.statusCode).toBe(409);
    expect(noNotify.json().error.code).toBe('PRE_DEBIT_REQUIRED');

    // Notify
    const notifyRes = await built.app.inject({
      method: 'POST',
      url: `/api/v2/mandates/${mandateId}/notify`,
      headers: authHeaders,
    });
    expect(notifyRes.statusCode).toBe(200);

    // Exceeding maxAmount -> 422 AMOUNT_EXCEEDS_MANDATE
    const overMax = await built.app.inject({
      method: 'POST',
      url: `/api/v2/mandates/${mandateId}/execute`,
      headers: authHeaders,
      payload: { amount: '2000.00' },
    });
    expect(overMax.statusCode).toBe(422);
    expect(overMax.json().error.code).toBe('AMOUNT_EXCEEDS_MANDATE');

    // Valid execution -> SUCCESS
    const execOk = await built.app.inject({
      method: 'POST',
      url: `/api/v2/mandates/${mandateId}/execute`,
      headers: authHeaders,
      payload: { amount: '1200.00' },
    });
    expect(execOk.statusCode).toBe(200);
    expect(execOk.json().execution.status).toBe('SUCCESS');
    expect(execOk.json().execution.rrn).toMatch(/^\d{12}$/);
  });
});
