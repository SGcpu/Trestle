import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { buildApp, type BuiltApp } from '../src/app.js';
import {
  DEFAULT_CLIENT_ID,
  DEFAULT_CLIENT_SECRET,
  DEFAULT_PRODUCT_INSTANCE_ID,
} from '../src/db/seed.js';
import { mockAccounts, mockTransactions } from '../src/db/schema.js';

describe('Phase L2 — Central Double-Entry ClearingHouse Kernel', () => {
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

  it('debits Aarav HDFC ledger on UPI QR pay with matching UTR and credits back on partial refund', async () => {
    const db = built.conn.db;
    const [beforeAcc] = await db
      .select()
      .from(mockAccounts)
      .where(eq(mockAccounts.id, 'acc_aarav_hdfc'))
      .limit(1);
    const initialBal = beforeAcc.currentBalancePaise;

    const qrRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/payments/qr',
      headers,
      payload: {
        qrType: 'DYNAMIC',
        payeeVpa: 'merchant@openupi',
        payeeName: 'Trestle Coffee',
        amount: '499.00',
      },
    });
    expect(qrRes.statusCode).toBe(201);
    const qrId = qrRes.json().id;

    const payRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/sim/upi/pay',
      headers,
      payload: { qrId, payerVpa: 'aarav@openupi', outcome: 'SUCCESS' },
    });
    expect(payRes.statusCode).toBe(200);
    const payment = payRes.json().payment;
    expect(payment.status).toBe('PAID');
    const utr = payment.rrn;

    const [afterPayAcc] = await db
      .select()
      .from(mockAccounts)
      .where(eq(mockAccounts.id, 'acc_aarav_hdfc'))
      .limit(1);
    expect(afterPayAcc.currentBalancePaise).toBe(initialBal - 49900n);

    const txnsAfterPay = await db
      .select()
      .from(mockTransactions)
      .where(eq(mockTransactions.referenceRrn, utr));
    expect(txnsAfterPay).toHaveLength(1);
    expect(txnsAfterPay[0].type).toBe('DEBIT');
    expect(txnsAfterPay[0].amountPaise).toBe(49900n);

    // Partial refund ₹100.00
    const refRes = await built.app.inject({
      method: 'POST',
      url: `/api/v2/payments/${payment.id}/refund`,
      headers,
      payload: { amount: '100.00', reason: 'Partial refund test' },
    });
    expect(refRes.statusCode).toBe(201);

    const [afterRefAcc] = await db
      .select()
      .from(mockAccounts)
      .where(eq(mockAccounts.id, 'acc_aarav_hdfc'))
      .limit(1);
    expect(afterRefAcc.currentBalancePaise).toBe(initialBal - 49900n + 10000n);
  });

  it('organically fails UPI with U30 when Meera has insufficient ₹500 balance and returns 04 on eNACH overdraft', async () => {
    const qrRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/payments/qr',
      headers,
      payload: {
        qrType: 'DYNAMIC',
        payeeVpa: 'merchant@openupi',
        payeeName: 'Luxury Store',
        amount: '1500.00',
      },
    });
    const payRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/sim/upi/pay',
      headers,
      payload: { qrId: qrRes.json().id, payerVpa: 'meera@openupi', outcome: 'SUCCESS' },
    });
    expect(payRes.statusCode).toBe(200);
    expect(payRes.json().payment.status).toBe('FAILED');
    expect(payRes.json().payment.failureCode).toBe('U30');

    // eNACH mandate on Meera's SBI account (₹500 balance)
    const mRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/enach/mandates',
      headers,
      payload: {
        customerName: 'Meera Joshi',
        customerMobile: '9876500003',
        bankCode: 'SBIN',
        ifscCode: 'SBIN0000001',
        accountNumber: '301000000001',
        maxAmountInr: '50000.00',
        frequency: 'MONTHLY',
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

    const prsRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/enach/presentments',
      headers,
      payload: { mandateId, amountInr: '2000.00', presentmentDate: '2026-12-18' },
    });
    expect(prsRes.statusCode).toBe(201);
    expect(prsRes.json().status).toBe('RETURNED');
    expect(prsRes.json().npciCode).toBe('04');
    expect(prsRes.json().npciCategory).toBe('CAPACITY_RETURN');
  });

  it('credits Aarav HDFC ledger on ₹1,00,000 Payout PROCESSED', async () => {
    const db = built.conn.db;
    const [beforeAcc] = await db
      .select()
      .from(mockAccounts)
      .where(eq(mockAccounts.id, 'acc_aarav_hdfc'))
      .limit(1);
    const initialBal = beforeAcc.currentBalancePaise;

    const pRes = await built.app.inject({
      method: 'POST',
      url: '/api/v2/payouts',
      headers,
      payload: {
        mode: 'IMPS',
        purpose: 'loan_disbursal',
        amountInr: '100000.00',
        contact: { name: 'Aarav Deshmukh', contactType: 'borrower' },
        fundAccount: {
          accountType: 'bank_account',
          bankAccountNumber: '501000004821',
          bankIfsc: 'HDFC0000001',
        },
      },
    });
    expect(pRes.statusCode).toBe(201);

    await built.worker!.tickNow();

    const [afterAcc] = await db
      .select()
      .from(mockAccounts)
      .where(eq(mockAccounts.id, 'acc_aarav_hdfc'))
      .limit(1);
    expect(afterAcc.currentBalancePaise).toBe(initialBal + 10000000n);
  });
});
