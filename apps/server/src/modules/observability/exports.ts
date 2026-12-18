import type { FastifyInstance, FastifyRequest } from 'fastify';
import { DEFAULT_CLIENT_SECRET } from '../../db/seed.js';

function getBaseUrl(request: FastifyRequest): string {
  const proto = (request.headers['x-forwarded-proto'] as string) || 'http';
  const host = request.headers.host || 'localhost:4000';
  return `${proto}://${host}`;
}

interface ExportEndpointDef {
  folder: string;
  name: string;
  method: string;
  path: string;
  body?: unknown;
  postmanTestScript?: string;
  brunoPostScript?: string;
}

const ENDPOINTS: ExportEndpointDef[] = [
  // Auth & Workspace
  { folder: 'Auth & Workspace', name: 'Health Check', method: 'GET', path: '/health' },
  {
    folder: 'Auth & Workspace',
    name: 'Issue OAuth2 Bearer Token',
    method: 'POST',
    path: '/v1/auth/token',
    body: { clientID: '{{clientId}}', secret: '{{clientSecret}}', grant_type: 'client_credentials' },
  },
  { folder: 'Auth & Workspace', name: 'Get Current Project', method: 'GET', path: '/api/v2/workspaces/current' },
  { folder: 'Auth & Workspace', name: 'Reset Current Project', method: 'POST', path: '/api/v2/sim/reset', body: {} },

  // Account Aggregator
  {
    folder: 'Account Aggregator (AA)',
    name: 'Create AA Consent',
    method: 'POST',
    path: '/api/v2/consents',
    body: {
      vua: '{{vua}}',
      fetchType: 'ONETIME',
      consentMode: 'STORE',
      fiTypes: ['DEPOSIT', 'MUTUAL_FUNDS', 'EQUITIES'],
      purpose: { code: '101', text: 'Wealth & Lending Audit' },
      dataRange: { from: '2026-01-01T00:00:00.000Z', to: '2026-12-31T23:59:59.000Z' },
    },
    postmanTestScript: 'pm.collectionVariables.set("consentId", pm.response.json().id);',
    brunoPostScript: 'bru.setVar("consentId", res.body.id);',
  },
  { folder: 'Account Aggregator (AA)', name: 'Get Consent Details', method: 'GET', path: '/api/v2/consents/{{consentId}}' },
  {
    folder: 'Account Aggregator (AA)',
    name: 'Approve Consent (Sandbox)',
    method: 'POST',
    path: '/api/v2/sim/consents/{{consentId}}/decide',
    body: { action: 'APPROVE' },
  },
  {
    folder: 'Account Aggregator (AA)',
    name: 'Create FI Session',
    method: 'POST',
    path: '/api/v2/sessions',
    body: { consentId: '{{consentId}}' },
    postmanTestScript: 'pm.collectionVariables.set("sessionId", pm.response.json().sessionId || pm.response.json().id);',
    brunoPostScript: 'bru.setVar("sessionId", res.body.sessionId || res.body.id);',
  },
  { folder: 'Account Aggregator (AA)', name: 'Fetch FI Session Data', method: 'GET', path: '/api/v2/sessions/{{sessionId}}' },

  // UPI QR, Collect, Refunds & AutoPay
  {
    folder: 'UPI QR, Collect, Refunds & AutoPay',
    name: 'Create Dynamic UPI QR',
    method: 'POST',
    path: '/api/v2/payments/qr',
    body: { qrType: 'DYNAMIC', payeeVpa: 'merchant@openupi', payeeName: 'OpenSetu Coffee', amount: '499.00', note: 'Order 101' },
    postmanTestScript: 'pm.collectionVariables.set("qrId", pm.response.json().id);',
    brunoPostScript: 'bru.setVar("qrId", res.body.id);',
  },
  {
    folder: 'UPI QR, Collect, Refunds & AutoPay',
    name: 'Pay UPI QR (MockPay)',
    method: 'POST',
    path: '/api/v2/sim/upi/pay',
    body: { qrId: '{{qrId}}', payerVpa: '{{vua}}', outcome: 'SUCCESS' },
    postmanTestScript: 'pm.collectionVariables.set("paymentId", pm.response.json().payment?.id || pm.response.json().paymentId || pm.response.json().id);',
    brunoPostScript: 'bru.setVar("paymentId", res.body.payment?.id || res.body.paymentId || res.body.id);',
  },
  {
    folder: 'UPI QR, Collect, Refunds & AutoPay',
    name: 'Issue Partial Refund',
    method: 'POST',
    path: '/api/v2/payments/{{paymentId}}/refund',
    body: { amount: '100.00', reason: 'Partial return' },
  },
  { folder: 'UPI QR, Collect, Refunds & AutoPay', name: 'Get Settlement Report', method: 'GET', path: '/api/v2/settlements' },
  {
    folder: 'UPI QR, Collect, Refunds & AutoPay',
    name: 'Create AutoPay Mandate',
    method: 'POST',
    path: '/api/v2/mandates',
    body: { vpa: '{{vua}}', maxAmount: '1500.00', frequency: 'MONTHLY', startDate: '2026-01-01', endDate: '2027-01-01' },
    postmanTestScript: 'pm.collectionVariables.set("mandateId", pm.response.json().mandate?.id || pm.response.json().id);',
    brunoPostScript: 'bru.setVar("mandateId", res.body.mandate?.id || res.body.id);',
  },

  // KYC, RPD, DigiLocker & eSign
  {
    folder: 'KYC, RPD, DigiLocker & eSign',
    name: 'Initiate Reverse Penny Drop (₹1)',
    method: 'POST',
    path: '/api/v2/verify/reverse-penny-drop',
    body: { expectedName: 'Aarav Deshmukh', expiryMinutes: 10 },
    postmanTestScript: 'pm.collectionVariables.set("rpdId", pm.response.json().id);',
    brunoPostScript: 'bru.setVar("rpdId", res.body.id);',
  },
  { folder: 'KYC, RPD, DigiLocker & eSign', name: 'Get RPD Status', method: 'GET', path: '/api/v2/verify/reverse-penny-drop/{{rpdId}}' },
  { folder: 'KYC, RPD, DigiLocker & eSign', name: 'Verify PAN', method: 'POST', path: '/api/v2/verify/pan', body: { pan: 'ABCPD1234E', name: 'Aarav Deshmukh' } },
  { folder: 'KYC, RPD, DigiLocker & eSign', name: 'Verify VPA', method: 'POST', path: '/api/v2/verify/vpa', body: { vpa: 'merchant@openupi' } },
  { folder: 'KYC, RPD, DigiLocker & eSign', name: 'Penny-Drop Bank Account', method: 'POST', path: '/api/v2/verify/bank-account', body: { accountNumber: '111122223333', ifsc: 'HDFC0000001', name: 'Aarav Deshmukh' } },
  { folder: 'KYC, RPD, DigiLocker & eSign', name: 'Lookup IFSC', method: 'GET', path: '/api/v2/verify/ifsc/HDFC0000001' },

  // BBPS
  { folder: 'Bharat Connect (BBPS)', name: 'List BBPS Billers', method: 'GET', path: '/api/v2/bbps/billers' },
  {
    folder: 'Bharat Connect (BBPS)',
    name: 'Fetch BBPS Bill',
    method: 'POST',
    path: '/api/v2/bbps/bills/fetch',
    body: { billerId: 'BESCOM0000KAR01', consumerNumber: '987654321' },
    postmanTestScript: 'pm.collectionVariables.set("billId", pm.response.json().bill?.id || pm.response.json().id);',
    brunoPostScript: 'bru.setVar("billId", res.body.bill?.id || res.body.id);',
  },
  { folder: 'Bharat Connect (BBPS)', name: 'Pay BBPS Bill', method: 'POST', path: '/api/v2/bbps/bills/pay', body: { billId: '{{billId}}' } },

  // Personas, Scenarios & Webhooks
  { folder: 'Personas, Scenarios & Webhooks', name: 'List 8 Personas & Ledgers', method: 'GET', path: '/api/v2/sim/fip/personas' },
  { folder: 'Personas, Scenarios & Webhooks', name: 'Trigger Fraud Mule Burst', method: 'POST', path: '/api/v2/sim/scenarios/fraud_mule_burst/trigger', body: {} },
  { folder: 'Personas, Scenarios & Webhooks', name: 'Send Test Ping Webhook', method: 'POST', path: '/api/v2/webhooks/test-ping', body: {} },
  { folder: 'Personas, Scenarios & Webhooks', name: 'List Webhook Sink Inbox', method: 'GET', path: '/api/v2/sim/webhook-sink' },

  // Money-Out Payouts
  { folder: 'Money-Out Payouts', name: 'Get Treasury Balance', method: 'GET', path: '/api/v2/payouts/treasury' },
  { folder: 'Money-Out Payouts', name: 'Top Up Treasury Balance', method: 'POST', path: '/api/v2/payouts/treasury/topup', body: { amountInr: '50000.00' } },
  {
    folder: 'Money-Out Payouts',
    name: 'Create Composite Payout (IMPS)',
    method: 'POST',
    path: '/api/v2/payouts',
    body: {
      mode: 'IMPS',
      purpose: 'loan_disbursal',
      amountInr: '25000.00',
      contact: { name: 'Aarav Deshmukh', contactType: 'borrower' },
      fundAccount: { accountType: 'bank_account', bankAccountNumber: '501000123456', bankIfsc: 'HDFC0000001' },
    },
    postmanTestScript: 'pm.collectionVariables.set("payoutId", pm.response.json().id);',
    brunoPostScript: 'bru.setVar("payoutId", res.body.id);',
  },
  { folder: 'Money-Out Payouts', name: 'Simulate Payout Bank Reversal', method: 'POST', path: '/api/v2/sim/payouts/{{payoutId}}/reverse', body: {} },

  // NPCI eNACH Mandates
  {
    folder: 'NPCI eNACH Mandates',
    name: 'Create eNACH Mandate',
    method: 'POST',
    path: '/api/v2/enach/mandates',
    body: {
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
    postmanTestScript: 'pm.collectionVariables.set("enachMandateId", pm.response.json().id);',
    brunoPostScript: 'bru.setVar("enachMandateId", res.body.id);',
  },
  {
    folder: 'NPCI eNACH Mandates',
    name: 'Authorize eNACH Mandate',
    method: 'POST',
    path: '/api/v2/sim/enach/mandates/{{enachMandateId}}/decide',
    body: { decision: 'AUTHORIZE' },
  },
  {
    folder: 'NPCI eNACH Mandates',
    name: 'Execute eNACH Presentment',
    method: 'POST',
    path: '/api/v2/enach/presentments',
    body: { mandateId: '{{enachMandateId}}', amountInr: '25000.00', presentmentDate: '2026-12-18' },
  },

  // Credit Bureau (CIC)
  {
    folder: 'Credit Bureau (CIC)',
    name: 'Pull CIBIL Credit Report',
    method: 'POST',
    path: '/api/v2/bureau/report',
    body: {
      bureau: 'CIBIL',
      pan: 'ABCPD1234E',
      consent: {
        purpose: 'CREDIT_UNDERWRITING',
        consentText: 'I authorize pulling my credit report for loan eligibility.',
        consentTimestamp: '2026-12-18T11:30:00.000Z',
      },
    },
  },
  { folder: 'Credit Bureau (CIC)', name: 'List Bureau Profiles', method: 'GET', path: '/api/v2/bureau/profiles' },

  // State Snapshots
  { folder: 'State Snapshots', name: 'Export Workspace Snapshot', method: 'GET', path: '/api/v2/snapshots/export' },
];

export function registerExportRoutes(app: FastifyInstance): void {
  // Postman Collection v2.1.0
  app.get('/api/v2/export/postman', async (request, reply) => {
    const ws = request.workspace!;
    const baseUrl = getBaseUrl(request);

    const folders = [...new Set(ENDPOINTS.map((e) => e.folder))];
    const item = folders.map((folderName) => ({
      name: folderName,
      item: ENDPOINTS.filter((e) => e.folder === folderName).map((e) => ({
        name: e.name,
        ...(e.postmanTestScript
          ? {
              event: [
                {
                  listen: 'test',
                  script: { type: 'text/javascript', exec: [e.postmanTestScript] },
                },
              ],
            }
          : {}),
        request: {
          method: e.method,
          header: [
            { key: 'Content-Type', value: 'application/json' },
            { key: 'x-client-id', value: '{{clientId}}' },
            { key: 'x-client-secret', value: '{{clientSecret}}' },
            { key: 'x-product-instance-id', value: '{{productInstanceId}}' },
          ],
          url: {
            raw: `{{baseUrl}}${e.path}`,
            host: ['{{baseUrl}}'],
            path: e.path.split('/').filter(Boolean),
          },
          ...(e.body !== undefined
            ? {
                body: {
                  mode: 'raw',
                  raw: JSON.stringify(e.body, null, 2),
                },
              }
            : {}),
        },
      })),
    }));

    const collection = {
      info: {
        name: `OpenSetu — ${ws.name}`,
        schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
      },
      variable: [
        { key: 'baseUrl', value: baseUrl },
        { key: 'clientId', value: ws.clientId },
        { key: 'clientSecret', value: ws.id === 'dev_sandbox_01' ? DEFAULT_CLIENT_SECRET : ws.clientSecretPreview },
        { key: 'productInstanceId', value: ws.productInstanceId },
        { key: 'webhookSecret', value: ws.webhookSecret },
        { key: 'vua', value: '9876543210@openaa' },
        { key: 'consentId', value: '' },
        { key: 'sessionId', value: '' },
        { key: 'qrId', value: '' },
        { key: 'paymentId', value: '' },
        { key: 'rpdId', value: '' },
        { key: 'mandateId', value: '' },
        { key: 'esignId', value: '' },
        { key: 'billId', value: '' },
      ],
      item,
    };

    return reply
      .header('content-disposition', `attachment; filename="opensetu-${ws.id}.postman_collection.json"`)
      .type('application/json')
      .send(collection);
  });

  // Bruno Collection JSON
  app.get('/api/v2/export/bruno', async (request, reply) => {
    const ws = request.workspace!;
    const baseUrl = getBaseUrl(request);

    const folders = [...new Set(ENDPOINTS.map((e) => e.folder))];
    const items = folders.map((folderName) => ({
      name: folderName,
      type: 'folder',
      items: ENDPOINTS.filter((e) => e.folder === folderName).map((e, idx) => ({
        name: e.name,
        type: 'http',
        seq: idx + 1,
        request: {
          url: `{{baseUrl}}${e.path}`,
          method: e.method,
          headers: [
            { name: 'Content-Type', value: 'application/json', enabled: true },
            { name: 'x-client-id', value: '{{clientId}}', enabled: true },
            { name: 'x-client-secret', value: '{{clientSecret}}', enabled: true },
            { name: 'x-product-instance-id', value: '{{productInstanceId}}', enabled: true },
          ],
          body:
            e.body !== undefined
              ? { mode: 'json', json: JSON.stringify(e.body, null, 2) }
              : { mode: 'none' },
          ...(e.brunoPostScript ? { script: { res: e.brunoPostScript } } : {}),
        },
      })),
    }));

    const bruno = {
      version: '1',
      name: `OpenSetu — ${ws.name}`,
      type: 'collection',
      items,
      environments: [
        {
          name: ws.id,
          variables: [
            { name: 'baseUrl', value: baseUrl, enabled: true },
            { name: 'clientId', value: ws.clientId, enabled: true },
            { name: 'clientSecret', value: ws.id === 'dev_sandbox_01' ? DEFAULT_CLIENT_SECRET : ws.clientSecretPreview, enabled: true },
            { name: 'productInstanceId', value: ws.productInstanceId, enabled: true },
            { name: 'vua', value: '9876543210@openaa', enabled: true },
            { name: 'consentId', value: '', enabled: true },
            { name: 'sessionId', value: '', enabled: true },
            { name: 'qrId', value: '', enabled: true },
            { name: 'paymentId', value: '', enabled: true },
            { name: 'rpdId', value: '', enabled: true },
            { name: 'mandateId', value: '', enabled: true },
            { name: 'billId', value: '', enabled: true },
          ],
        },
      ],
    };

    return reply
      .header('content-disposition', `attachment; filename="opensetu-${ws.id}.bruno.json"`)
      .type('application/json')
      .send(bruno);
  });
}
