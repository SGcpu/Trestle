export function buildOpenApiSpec(serverUrl: string) {
  const errResponse = {
    description: 'Canonical Trestle Error Envelope',
    content: {
      'application/json': {
        schema: {
          type: 'object',
          properties: {
            error: {
              type: 'object',
              properties: {
                code: { type: 'string', example: 'VALIDATION_ERROR' },
                message: { type: 'string' },
                traceId: { type: 'string', example: 'trc_9a8b7c6d' },
                details: { type: 'object' },
              },
              required: ['code', 'message', 'traceId'],
            },
          },
        },
      },
    },
  };

  const jsonBody = (schema: Record<string, unknown>) => ({
    required: true,
    content: { 'application/json': { schema } },
  });

  const okJson = (desc: string, example?: unknown) => ({
    description: desc,
    content: { 'application/json': { schema: { type: 'object' }, ...(example ? { example } : {}) } },
  });

  return {
    openapi: '3.1.0',
    info: {
      title: 'Trestle — Indian FinTech Infrastructure Simulator API',
      version: '2.0.0',
      description:
        '100% offline, self-hosted Indian FinTech simulator (Account Aggregator ReBIT v2.0, NPCI UPI QR/Collect/AutoPay/Refunds, KYC/PAN/Penny-Drop/Reverse Penny Drop/DigiLocker/eSign, BBPS, and Signed Webhooks).',
    },
    servers: [{ url: serverUrl, description: 'Local Trestle Simulator' }],
    components: {
      securitySchemes: {
        BearerAuth: { type: 'http', scheme: 'bearer' },
        ClientId: { type: 'apiKey', in: 'header', name: 'x-client-id' },
        ClientSecret: { type: 'apiKey', in: 'header', name: 'x-client-secret' },
        ProductInstanceId: { type: 'apiKey', in: 'header', name: 'x-product-instance-id' },
      },
    },
    security: [
      { BearerAuth: [] },
      { ClientId: [], ClientSecret: [], ProductInstanceId: [] },
    ],
    tags: [
      { name: 'Auth & Workspace' },
      { name: 'Account Aggregator' },
      { name: 'UPI & Settlements' },
      { name: 'KYC, RPD & eSign' },
      { name: 'Bharat Connect (BBPS)' },
      { name: 'Money-Out Payouts' },
      { name: 'NPCI eNACH Mandates' },
      { name: 'Credit Bureau (CIC)' },
      { name: 'State Snapshots' },
      { name: 'Webhooks & Observability' },
    ],
    paths: {
      '/health': {
        get: { tags: ['Auth & Workspace'], summary: 'Health check', security: [], responses: { '200': okJson('Healthy') } },
      },
      '/.well-known/jwks.json': {
        get: { tags: ['Auth & Workspace'], summary: 'RSA-2048 JWKS Public Keys', security: [], responses: { '200': okJson('JWKS') } },
      },
      '/v1/auth/token': {
        post: {
          tags: ['Auth & Workspace'],
          summary: 'Issue OAuth2 Bearer Token',
          security: [],
          requestBody: jsonBody({
            type: 'object',
            required: ['clientID', 'secret'],
            properties: {
              clientID: { type: 'string', example: 'cli_opensetu_dev_01' },
              secret: { type: 'string', example: 'sec_opensetu_dev_secret_01' },
              grant_type: { type: 'string', default: 'client_credentials' },
            },
          }),
          responses: { '200': okJson('Bearer token issued'), '401': errResponse },
        },
      },
      '/api/v2/workspaces/current': {
        get: { tags: ['Auth & Workspace'], summary: 'Get active workspace config', responses: { '200': okJson('Workspace config') } },
        patch: {
          tags: ['Auth & Workspace'],
          summary: 'Update simulation controls (cryptoMode, qrScanMode, latencyMs, chaosRate, webhookUrl)',
          requestBody: jsonBody({
            type: 'object',
            properties: {
              cryptoMode: { type: 'string', enum: ['PLAIN_SANDBOX', 'STRICT_REBIT'] },
              qrScanMode: { type: 'string', enum: ['STANDARD_UPI', 'LAN_WEB_SCAN'] },
              latencyMs: { type: 'integer', minimum: 0, maximum: 10000 },
              chaosRate: { type: 'number', minimum: 0, maximum: 1 },
              webhookUrl: { type: 'string', nullable: true },
            },
          }),
          responses: { '200': okJson('Updated workspace') },
        },
      },
      '/api/v2/sim/reset': {
        post: { tags: ['Auth & Workspace'], summary: 'Wipe and re-seed default sandbox', responses: { '200': okJson('Reset complete') } },
      },
      '/api/v2/consents': {
        post: {
          tags: ['Account Aggregator'],
          summary: 'Create AA Consent Request (alias: POST /consents)',
          requestBody: jsonBody({
            type: 'object',
            required: ['vua', 'fiTypes', 'purpose', 'dataRange'],
            properties: {
              vua: { type: 'string', example: '9876543210@openaa' },
              fetchType: { type: 'string', enum: ['ONETIME', 'PERIODIC'], default: 'ONETIME' },
              consentMode: { type: 'string', enum: ['VIEW', 'STORE', 'QUERY', 'STREAM'], default: 'STORE' },
              fiTypes: { type: 'array', items: { type: 'string' }, example: ['DEPOSIT', 'MUTUAL_FUNDS'] },
              purpose: { type: 'object', properties: { code: { type: 'string', example: '101' }, text: { type: 'string', example: 'Wealth Management' } } },
              dataRange: {
                type: 'object',
                properties: {
                  from: { type: 'string', format: 'date-time', example: '2026-01-01T00:00:00.000Z' },
                  to: { type: 'string', format: 'date-time', example: '2026-12-31T23:59:59.000Z' },
                },
              },
            },
          }),
          responses: { '201': okJson('Consent created'), '400': errResponse },
        },
        get: { tags: ['Account Aggregator'], summary: 'List AA Consents', responses: { '200': okJson('Consents list') } },
      },
      '/api/v2/consents/{id}': {
        get: {
          tags: ['Account Aggregator'],
          summary: 'Get Consent details & ConsentArtefact (alias: GET /consents/{id})',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': okJson('Consent details'), '404': errResponse },
        },
      },
      '/api/v2/sessions': {
        post: {
          tags: ['Account Aggregator'],
          summary: 'Create FI Data Session (alias: POST /sessions)',
          requestBody: jsonBody({
            type: 'object',
            required: ['consentId'],
            properties: {
              consentId: { type: 'string' },
              KeyMaterial: { type: 'object', description: 'Required in STRICT_REBIT mode' },
            },
          }),
          responses: { '201': okJson('FI Session queued'), '409': errResponse },
        },
      },
      '/api/v2/sessions/{id}': {
        get: {
          tags: ['Account Aggregator'],
          summary: 'Fetch FI Session Data (alias: GET /sessions/{id})',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': okJson('FI Session payload'), '404': errResponse },
        },
      },
      '/api/v2/payments/qr': {
        post: {
          tags: ['UPI & Settlements'],
          summary: 'Create Dynamic or Static UPI QR',
          requestBody: jsonBody({
            type: 'object',
            required: ['payeeVpa', 'payeeName'],
            properties: {
              qrType: { type: 'string', enum: ['DYNAMIC', 'STATIC'], default: 'DYNAMIC' },
              payeeVpa: { type: 'string', example: 'merchant@openupi' },
              payeeName: { type: 'string', example: 'Acme Coffee House' },
              amount: { type: 'string', example: '499.00' },
              note: { type: 'string', example: 'Order 1001' },
              mcc: { type: 'string', default: '5999' },
              tpvAccountNumber: { type: 'string' },
              tpvIfsc: { type: 'string' },
            },
          }),
          responses: { '201': okJson('UPI QR created'), '409': errResponse },
        },
        get: { tags: ['UPI & Settlements'], summary: 'List UPI QRs', responses: { '200': okJson('QR list') } },
      },
      '/api/v2/payments/collect': {
        post: {
          tags: ['UPI & Settlements'],
          summary: 'Initiate UPI Collect Request',
          requestBody: jsonBody({
            type: 'object',
            required: ['payerVpa', 'amount'],
            properties: {
              payerVpa: { type: 'string', example: '9876543210@openaa' },
              amount: { type: 'string', example: '250.00' },
              note: { type: 'string', example: 'Invoice #42' },
            },
          }),
          responses: { '201': okJson('Collect initiated') },
        },
      },
      '/api/v2/payments/{id}/refund': {
        post: {
          tags: ['UPI & Settlements'],
          summary: 'Issue Full or Partial UPI Refund',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          requestBody: jsonBody({
            type: 'object',
            required: ['amount'],
            properties: { amount: { type: 'string', example: '100.00' }, reason: { type: 'string' } },
          }),
          responses: { '201': okJson('Refund processed'), '422': errResponse },
        },
      },
      '/api/v2/settlements': {
        get: { tags: ['UPI & Settlements'], summary: 'Get Daily Settlement Reconciliation Report', responses: { '200': okJson('Settlement report') } },
      },
      '/api/v2/mandates': {
        post: {
          tags: ['UPI & Settlements'],
          summary: 'Create UPI AutoPay Mandate',
          requestBody: jsonBody({
            type: 'object',
            required: ['vpa', 'maxAmount', 'startDate', 'endDate'],
            properties: {
              vpa: { type: 'string', example: '9876543210@openaa' },
              maxAmount: { type: 'string', example: '1500.00' },
              frequency: { type: 'string', enum: ['MONTHLY', 'WEEKLY', 'ON_PRESENTMENT'], default: 'MONTHLY' },
              startDate: { type: 'string', example: '2026-01-01' },
              endDate: { type: 'string', example: '2027-01-01' },
            },
          }),
          responses: { '201': okJson('Mandate created') },
        },
      },
      '/api/v2/verify/pan': {
        post: {
          tags: ['KYC, RPD & eSign'],
          summary: 'Verify PAN (alias: POST /api/verify/pan)',
          requestBody: jsonBody({
            type: 'object',
            required: ['pan'],
            properties: { pan: { type: 'string', example: 'ABCPD1234E' }, name: { type: 'string', example: 'Aarav Deshmukh' } },
          }),
          responses: { '200': okJson('PAN result') },
        },
      },
      '/api/v2/verify/bank-account': {
        post: {
          tags: ['KYC, RPD & eSign'],
          summary: 'Forward Penny-Drop Bank Verification (alias: POST /api/verify/ban)',
          requestBody: jsonBody({
            type: 'object',
            required: ['accountNumber', 'ifsc'],
            properties: { accountNumber: { type: 'string', example: '111122223333' }, ifsc: { type: 'string', example: 'HDFC0000001' }, name: { type: 'string', example: 'Aarav Deshmukh' } },
          }),
          responses: { '200': okJson('Penny-drop result'), '504': errResponse },
        },
      },
      '/api/v2/verify/reverse-penny-drop': {
        post: {
          tags: ['KYC, RPD & eSign'],
          summary: 'Initiate ₹1 Reverse Penny Drop (alias: POST /api/verify/ban/reverse)',
          requestBody: jsonBody({
            type: 'object',
            properties: { expectedName: { type: 'string', example: 'Aarav Deshmukh' }, expiryMinutes: { type: 'integer', default: 10 } },
          }),
          responses: { '201': okJson('RPD created') },
        },
      },
      '/api/v2/verify/vpa': {
        post: {
          tags: ['KYC, RPD & eSign'],
          summary: 'Validate UPI VPA',
          requestBody: jsonBody({ type: 'object', required: ['vpa'], properties: { vpa: { type: 'string', example: '9876543210@openaa' } } }),
          responses: { '200': okJson('VPA result') },
        },
      },
      '/api/v2/verify/gstin': {
        post: {
          tags: ['KYC, RPD & eSign'],
          summary: 'Verify GSTIN',
          requestBody: jsonBody({ type: 'object', required: ['gstin'], properties: { gstin: { type: 'string', example: '29ABCDE1234F1Z5' } } }),
          responses: { '200': okJson('GSTIN result') },
        },
      },
      '/api/v2/verify/ifsc/{code}': {
        get: {
          tags: ['KYC, RPD & eSign'],
          summary: 'Offline IFSC Directory Lookup',
          parameters: [{ name: 'code', in: 'path', required: true, schema: { type: 'string', example: 'HDFC0000001' } }],
          responses: { '200': okJson('IFSC details'), '404': errResponse },
        },
      },
      '/api/v2/digilocker/requests': {
        post: {
          tags: ['KYC, RPD & eSign'],
          summary: 'Create Mock DigiLocker OKYC Request',
          requestBody: jsonBody({
            type: 'object',
            properties: { requestedDocs: { type: 'array', items: { type: 'string' }, example: ['PAN', 'DRIVING_LICENSE'] } },
          }),
          responses: { '201': okJson('DigiLocker request created') },
        },
      },
      '/api/v2/esign/requests': {
        post: { tags: ['KYC, RPD & eSign'], summary: 'Create Mock Aadhaar eSign PDF Request', responses: { '201': okJson('eSign request created') } },
      },
      '/api/v2/bbps/billers': {
        get: { tags: ['Bharat Connect (BBPS)'], summary: 'List 10 Seeded BBPS Billers', responses: { '200': okJson('Billers list') } },
      },
      '/api/v2/bbps/bills/fetch': {
        post: {
          tags: ['Bharat Connect (BBPS)'],
          summary: 'Fetch BBPS Bill',
          requestBody: jsonBody({
            type: 'object',
            required: ['billerId', 'consumerNumber'],
            properties: { billerId: { type: 'string', example: 'BESCOM0000KAR01' }, consumerNumber: { type: 'string', example: '987654321' } },
          }),
          responses: { '200': okJson('Bill fetched'), '404': errResponse, '503': errResponse },
        },
      },
      '/api/v2/bbps/bills/pay': {
        post: {
          tags: ['Bharat Connect (BBPS)'],
          summary: 'Pay BBPS Bill',
          requestBody: jsonBody({ type: 'object', required: ['billId'], properties: { billId: { type: 'string' } } }),
          responses: { '200': okJson('Bill paid'), '422': errResponse },
        },
      },
      '/api/v2/sim/fip/personas': {
        get: { tags: ['Account Aggregator'], summary: 'List all 8 Seeded Indian Personas & Accounts', responses: { '200': okJson('Personas list') } },
      },
      '/api/v2/sim/scenarios/{scenarioId}/trigger': {
        post: {
          tags: ['Webhooks & Observability'],
          summary: 'Trigger 1-Click Scenario Preset',
          parameters: [{ name: 'scenarioId', in: 'path', required: true, schema: { type: 'string', enum: ['fraud_mule_burst', 'bank_outage_partial', 'emi_bounce_event', 'webhook_retry_storm', 'reset_all_healthy'] } }],
          responses: { '200': okJson('Scenario executed') },
        },
      },
      '/api/v2/logs': {
        get: { tags: ['Webhooks & Observability'], summary: 'List captured API request logs', responses: { '200': okJson('Logs list') } },
      },
      '/api/v2/inspector/{resourceId}': {
        get: {
          tags: ['Webhooks & Observability'],
          summary: 'Unified Object Lifecycle Inspector',
          parameters: [{ name: 'resourceId', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': okJson('Object lifecycle & correlated logs'), '404': errResponse },
        },
      },
      '/api/v2/webhooks/deliveries': {
        get: { tags: ['Webhooks & Observability'], summary: 'List outbound webhook deliveries', responses: { '200': okJson('Deliveries list') } },
      },
      '/api/v2/webhooks/test-ping': {
        post: { tags: ['Webhooks & Observability'], summary: 'Send Test Ping webhook', responses: { '200': okJson('Ping queued') } },
      },
      '/api/v2/payouts/treasury': {
        get: { tags: ['Money-Out Payouts'], summary: 'Get virtual treasury balance', responses: { '200': okJson('Treasury balance') } },
      },
      '/api/v2/payouts/treasury/topup': {
        post: { tags: ['Money-Out Payouts'], summary: 'Top up virtual treasury balance & drain FIFO queue', responses: { '200': okJson('Treasury updated') } },
      },
      '/api/v2/payouts/contacts': {
        get: { tags: ['Money-Out Payouts'], summary: 'List payout contacts', responses: { '200': okJson('Contacts list') } },
        post: { tags: ['Money-Out Payouts'], summary: 'Create payout contact', responses: { '201': okJson('Contact created') } },
      },
      '/api/v2/payouts/fund-accounts': {
        get: { tags: ['Money-Out Payouts'], summary: 'List payout fund accounts', responses: { '200': okJson('Fund accounts list') } },
        post: { tags: ['Money-Out Payouts'], summary: 'Create payout fund account', responses: { '201': okJson('Fund account created') } },
      },
      '/api/v2/payouts': {
        get: { tags: ['Money-Out Payouts'], summary: 'List payouts', responses: { '200': okJson('Payouts list') } },
        post: { tags: ['Money-Out Payouts'], summary: 'Create payout (fundAccountId or Composite)', responses: { '201': okJson('Payout created'), '422': errResponse } },
      },
      '/api/v2/payouts/{id}/cancel': {
        post: { tags: ['Money-Out Payouts'], summary: 'Cancel QUEUED payout', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': okJson('Payout cancelled') } },
      },
      '/api/v2/sim/payouts/{id}/reverse': {
        post: { tags: ['Money-Out Payouts'], summary: 'Simulate bank reversal on PROCESSED payout', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': okJson('Payout reversed') } },
      },
      '/api/v2/enach/mandates': {
        get: { tags: ['NPCI eNACH Mandates'], summary: 'List eNACH mandates', responses: { '200': okJson('Mandates list') } },
        post: { tags: ['NPCI eNACH Mandates'], summary: 'Create eNACH mandate', responses: { '201': okJson('Mandate initiated') } },
      },
      '/api/v2/sim/enach/mandates/{id}/decide': {
        post: { tags: ['NPCI eNACH Mandates'], summary: 'Authorize or Reject eNACH mandate', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': okJson('Mandate decided') } },
      },
      '/api/v2/enach/presentments': {
        get: { tags: ['NPCI eNACH Mandates'], summary: 'List eNACH presentments & Return vs Reject analytics', responses: { '200': okJson('Presentments list') } },
        post: { tags: ['NPCI eNACH Mandates'], summary: 'Execute single or batch eNACH presentment', responses: { '201': okJson('Presentments processed') } },
      },
      '/api/v2/bureau/report': {
        post: { tags: ['Credit Bureau (CIC)'], summary: 'Pull synthetic CIBIL/Experian/CRIF credit report (consent required)', responses: { '200': okJson('Credit report'), '400': errResponse } },
      },
      '/api/v2/bureau/profiles': {
        get: { tags: ['Credit Bureau (CIC)'], summary: 'List stored bureau profiles', responses: { '200': okJson('Profiles list') } },
      },
      '/api/v2/bureau/profiles/{pan}': {
        put: { tags: ['Credit Bureau (CIC)'], summary: 'Live override bureau score & tradelines', parameters: [{ name: 'pan', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': okJson('Profile updated') } },
      },
      '/api/v2/bureau/pulls': {
        get: { tags: ['Credit Bureau (CIC)'], summary: 'List bureau pull logs', responses: { '200': okJson('Pull logs') } },
      },
      '/api/v2/snapshots/export': {
        get: { tags: ['State Snapshots'], summary: 'Export active workspace as trestle.snapshot.v1 JSON', responses: { '200': okJson('Snapshot JSON') } },
      },
      '/api/v2/snapshots/import': {
        post: { tags: ['State Snapshots'], summary: 'Import trestle.snapshot.v1 JSON (mode=replace | new_project)', responses: { '200': okJson('Snapshot imported'), '400': errResponse } },
      },
    },
  };
}
