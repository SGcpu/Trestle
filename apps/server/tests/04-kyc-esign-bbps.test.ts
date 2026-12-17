import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { buildApp, type BuiltApp } from '../src/app.js';
import {
  DEFAULT_CLIENT_ID,
  DEFAULT_CLIENT_SECRET,
  DEFAULT_PRODUCT_INSTANCE_ID,
} from '../src/db/seed.js';

describe('Phase 4 — KYC, Offline IFSC, Mock eSign & BBPS', () => {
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

  it('handles PAN, Penny-Drop, GSTIN, and offline IFSC magic inputs', async () => {
    // PAN deactivated
    const panBad = await built.app.inject({
      method: 'POST',
      url: '/api/v2/verify/pan',
      headers: authHeaders,
      payload: { pan: 'ABCDE0000F' },
    });
    expect(panBad.statusCode).toBe(200);
    expect(panBad.json().status).toBe('INVALID_OR_DEACTIVATED');

    // PAN mismatch name
    const panMismatch = await built.app.inject({
      method: 'POST',
      url: '/api/v2/verify/pan',
      headers: authHeaders,
      payload: { pan: 'ABCDE9999F', name: 'AARAV DESHMUKH' },
    });
    expect(panMismatch.statusCode).toBe(200);
    expect(panMismatch.json().registeredName).toBe('VIKRAMADITYA SHARMA');
    expect(panMismatch.json().nameMatchScore).toBeLessThan(65);

    // Penny-Drop closed / timeout / valid
    const accClosed = await built.app.inject({
      method: 'POST',
      url: '/api/v2/verify/bank-account',
      headers: authHeaders,
      payload: { accountNumber: '111122220000', ifsc: 'HDFC0000001' },
    });
    expect(accClosed.json().status).toBe('ACCOUNT_CLOSED');

    const accTimeout = await built.app.inject({
      method: 'POST',
      url: '/api/v2/verify/bank-account',
      headers: authHeaders,
      payload: { accountNumber: '111122229999', ifsc: 'HDFC0000001' },
    });
    expect(accTimeout.statusCode).toBe(504);
    expect(accTimeout.json().error.code).toBe('BENE_BANK_TIMEOUT');

    const accValid = await built.app.inject({
      method: 'POST',
      url: '/api/v2/verify/bank-account',
      headers: authHeaders,
      payload: { accountNumber: '111122223333', ifsc: 'OPEN0000001', name: 'Aarav Deshmukh' },
    });
    expect(accValid.statusCode).toBe(200);
    expect(accValid.json().status).toBe('ACCOUNT_VERIFIED');
    expect(accValid.json().amountDeposited).toBe('1.00');
    expect(accValid.json().utr).toMatch(/^\d{12}$/);

    // Offline IFSC
    const ifscRes = await built.app.inject({
      method: 'GET',
      url: '/api/v2/verify/ifsc/OPEN0000001',
      headers: authHeaders,
    });
    expect(ifscRes.statusCode).toBe(200);
    expect(ifscRes.json().ifsc.bankName).toBe('OpenSetu Sandbox Bank');

    // GSTIN
    const gstCancelled = await built.app.inject({
      method: 'POST',
      url: '/api/v2/verify/gstin',
      headers: authHeaders,
      payload: { gstin: '29ABCDE1234F1Z0' },
    });
    expect(gstCancelled.json().status).toBe('CANCELLED');
  });

  it('stamps Mock eSign audit certificate page onto uploaded PDF via pdf-lib', async () => {
    const srcDoc = await PDFDocument.create();
    srcDoc.addPage([595.28, 841.89]);
    const srcBytes = await srcDoc.save();
    const pdfBase64 = Buffer.from(srcBytes).toString('base64');

    const createRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/esign/requests',
      headers: authHeaders,
      payload: {
        signerName: 'Aarav Deshmukh',
        signerEmail: 'aarav@example.in',
        pdfBase64,
      },
    });
    expect(createRes.statusCode).toBe(201);
    const { id } = createRes.json();

    const signRes = await built.app.inject({
      method: 'POST',
      url: `/api/v2/sim/esign/${id}/complete`,
      headers: authHeaders,
      payload: { action: 'SIGN', vidToken: 'SIM-VID-0001', otp: '123456' },
    });
    expect(signRes.statusCode).toBe(200);
    expect(signRes.json().request.status).toBe('SIGNED');

    const pdfRes = await built.app.inject({
      method: 'GET',
      url: `/api/v2/esign/requests/${id}/signed-pdf`,
      headers: authHeaders,
    });
    expect(pdfRes.statusCode).toBe(200);
    const signedDoc = await PDFDocument.load(pdfRes.rawPayload);
    expect(signedDoc.getPageCount()).toBe(2);
  });

  it('handles BBPS billers, bill fetch magic numbers, and bill payment', async () => {
    const billersRes = await built.app.inject({
      method: 'GET',
      url: '/api/v2/bbps/billers',
      headers: authHeaders,
    });
    expect(billersRes.statusCode).toBe(200);
    expect(billersRes.json().billers).toHaveLength(10);

    const noBill = await built.app.inject({
      method: 'POST',
      url: '/api/v2/bbps/bills/fetch',
      headers: authHeaders,
      payload: { billerId: 'BESCOM0000KAR01', consumerNumber: '12345000' },
    });
    expect(noBill.statusCode).toBe(404);
    expect(noBill.json().error.code).toBe('NO_OUTSTANDING_BILL');

    const down = await built.app.inject({
      method: 'POST',
      url: '/api/v2/bbps/bills/fetch',
      headers: authHeaders,
      payload: { billerId: 'BESCOM0000KAR01', consumerNumber: '12345999' },
    });
    expect(down.statusCode).toBe(503);
    expect(down.json().error.code).toBe('BILLER_UNAVAILABLE');

    const failFetch = await built.app.inject({
      method: 'POST',
      url: '/api/v2/bbps/bills/fetch',
      headers: authHeaders,
      payload: { billerId: 'BESCOM0000KAR01', consumerNumber: '12345888' },
    });
    const failPay = await built.app.inject({
      method: 'POST',
      url: '/api/v2/bbps/bills/pay',
      headers: authHeaders,
      payload: { billId: failFetch.json().bill.id },
    });
    expect(failPay.statusCode).toBe(422);
    expect(failPay.json().error.code).toBe('BBPS_PAYMENT_FAILED');

    const okFetch = await built.app.inject({
      method: 'POST',
      url: '/api/v2/bbps/bills/fetch',
      headers: authHeaders,
      payload: { billerId: 'BESCOM0000KAR01', consumerNumber: '987654321' },
    });
    expect(okFetch.statusCode).toBe(200);
    const okPay = await built.app.inject({
      method: 'POST',
      url: '/api/v2/bbps/bills/pay',
      headers: authHeaders,
      payload: { billId: okFetch.json().bill.id },
    });
    expect(okPay.statusCode).toBe(200);
    expect(okPay.json().bill.status).toBe('PAID');
    expect(okPay.json().bill.npciRefId).toMatch(/^NPCI/);
  });
});
