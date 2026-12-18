import type { FastifyInstance } from 'fastify';
import {
  DEFAULT_CLIENT_ID,
  DEFAULT_CLIENT_SECRET,
  DEFAULT_PRODUCT_INSTANCE_ID,
  DEFAULT_WEBHOOK_SECRET,
} from '../db/seed.js';

export const MAGIC_INPUTS_DATA = {
  otp: '123456',
  pan: {
    invalidOrDeactivated: 'ABCDE0000A (pattern ^[A-Z]{5}0000[A-Z]$)',
    lowNameMatch: 'ABCDE9999F (returns VIKRAMADITYA SHARMA)',
  },
  bankPennyDrop: {
    accountClosed: 'ending in 0000',
    timeout504: 'ending in 9999',
  },
  vpa: {
    invalidVpa: 'invalid@*',
    merchantVpa: 'merchant@openupi (MCC 5812)',
  },
  payouts: {
    failedRefund: 'account ending 0000 or VPA fail@*',
    autoReverse3s: 'account ending 7777 or VPA reverse@*',
  },
  enach: {
    capacityReturn04: 'account ending 0404 or simulateCode="04"',
    intentReturn06: 'account ending 0606 or simulateCode="06"',
    accountStatus68: 'account ending 6868 or simulateCode="68"',
  },
  bureau: {
    ntc: 'PAN containing 0000 (score: -1)',
    subprime90Dpd: 'PAN containing 5555 (score: 540, 090 DPD)',
    personas: {
      Aarav: { pan: 'ABCPD1234E', score: 782 },
      Priya: { pan: 'ABCPN5678K', score: 744 },
      Rohan: { pan: 'ABCPK9012M', score: 595 },
      Meera: { pan: 'ABCPJ3456P', score: -1 },
      Vikram: { pan: 'ABCPY7812R', score: -1 },
      Ananya: { pan: 'ABCPS4411L', score: 818 },
      Karan: { pan: 'ABCPV2299Q', score: 612 },
      Suresh: { pan: 'ABCPK1122N', score: 765 },
    },
  },
};

export function buildLlmsTxt(serverUrl: string): string {
  return `# Trestle — Offline Indian FinTech Infrastructure Simulator

> Base URL: ${serverUrl}
> Mode: 100% Offline, Self-Hosted, Integer BIGINT Paise, Living Financial World Engine

## Authentication & Project Isolation
Default Workspace (\`dev_sandbox_01\`):
- \`x-client-id\`: \`${DEFAULT_CLIENT_ID}\`
- \`x-client-secret\`: \`${DEFAULT_CLIENT_SECRET}\`
- \`x-product-instance-id\`: \`${DEFAULT_PRODUCT_INSTANCE_ID}\`
- \`webhookSecret\` (HMAC-SHA256): \`${DEFAULT_WEBHOOK_SECRET}\`

Create isolated projects via \`POST /api/v2/projects\` or pass \`x-trestle-workspace-id\` in Console mode.

## Grouped REST API Endpoints

### Account Aggregator (ReBIT v2.0 + Setu Aliases)
- \`POST /api/v2/consents\` (alias: \`POST /consents\`) — Create AA consent
- \`GET /api/v2/consents/:id\` (alias: \`GET /consents/:id\`) — Poll consent status
- \`POST /api/v2/sim/consents/:id/decide\` — Approve/Reject consent in sandbox
- \`POST /api/v2/sessions\` (alias: \`POST /sessions\`) — Create FI fetch session (X25519 ECDH in STRICT_REBIT)
- \`GET /api/v2/sessions/:id\` (alias: \`GET /sessions/:id\`) — Fetch FI data
- \`GET /api/v2/sim/fip/personas\` — List all personas, accounts & 12-month ledgers

### UPI QR, Collect, Refunds & AutoPay
- \`POST /api/v2/payments/qr\` — Create Dynamic/Static UPI QR (with optional TPV)
- \`POST /api/v2/sim/upi/pay\` — Simulate QR payment (Connected World debits real persona balance)
- \`POST /api/v2/payments/:id/refund\` — Issue partial/full refund
- \`POST /api/v2/payments/collect\` — Send UPI Collect request
- \`POST /api/v2/mandates\` — Create UPI AutoPay mandate
- \`GET /api/v2/settlements\` — Daily T+1 settlement summary

### Money-Out Payouts (IMPS / NEFT / RTGS / UPI)
- \`GET /api/v2/payouts/treasury\` — Virtual treasury balance (default ₹10,00,000.00)
- \`POST /api/v2/payouts/treasury/topup\` — Add funds & drain FIFO queued payouts
- \`POST /api/v2/payouts\` — Create payout (fundAccountId or inline Composite \`{ contact, fundAccount }\`)
- \`POST /api/v2/payouts/:id/cancel\` — Cancel QUEUED payout
- \`POST /api/v2/sim/payouts/:id/reverse\` — Simulate delayed bank reversal

### NPCI eNACH / NACH Mandates
- \`POST /api/v2/enach/mandates\` — Initiate eNACH mandate (up to ₹1 Cr)
- \`POST /api/v2/sim/enach/mandates/:id/decide\` — Authorize (mints 20-char UMRN) or Reject
- \`POST /api/v2/enach/presentments\` — Execute single or batch debit presentments
- \`GET /api/v2/enach/presentments\` — List presentments + Return vs Reject analytics

### Synthetic Credit Bureau (CIBIL / Experian / CRIF)
- \`POST /api/v2/bureau/report\` — Pull credit report (requires mandatory \`consent\` object)
- \`GET /api/v2/bureau/profiles\` — List all stored bureau profiles
- \`PUT /api/v2/bureau/profiles/:pan\` — Live override score / tradelines / enquiries

### KYC, Reverse Penny Drop, DigiLocker & eSign
- \`POST /api/v2/verify/pan\` (alias: \`/api/verify/pan\`) — Verify PAN
- \`POST /api/v2/verify/bank-account\` (alias: \`/api/verify/ban\`) — Penny-drop verification
- \`POST /api/v2/verify/reverse-penny-drop\` (alias: \`/api/verify/ban/reverse\`) — ₹1 RPD verify + auto-refund
- \`POST /api/v2/verify/vpa\` — Verify UPI VPA
- \`POST /api/v2/digilocker/requests\` — Mock DigiLocker OKYC
- \`POST /api/v2/esign/requests\` — Mock Aadhaar eSign

### Bharat Connect (BBPS)
- \`GET /api/v2/bbps/billers\` — List 10 seeded billers
- \`POST /api/v2/bbps/bills/fetch\` — Fetch bill
- \`POST /api/v2/bbps/bills/pay\` — Pay bill

### State Snapshots & Living World Engine
- \`GET /api/v2/snapshots/export\` — Export workspace as \`trestle.snapshot.v1\` JSON
- \`POST /api/v2/snapshots/import?mode=replace|new_project\` — Import snapshot
- \`POST /api/v2/world/personas/synthesize\` — Synthesize custom DNA persona
- \`POST /api/v2/world/clock/advance\` — Advance Virtual Clock (\`{ days }\` or \`{ months }\`)
- \`GET /api/v2/world/customer-360/:customerId\` — Unified Customer 360° profile

### Webhooks & Observability
- \`GET /api/v2/logs\` — Recent HTTP request logs
- \`GET /api/v2/inspector/:resourceId\` — Unified object lifecycle & causal ripples
- \`GET /api/v2/webhooks/deliveries\` — Outbound webhook delivery logs
- \`GET /openapi.json\` — Full OpenAPI 3.1 specification

## Master Magic Test Inputs
- Sandbox OTP: \`123456\`
- PAN: \`...0000[A-Z]\` (Invalid), \`ABCDE9999F\` (VIKRAMADITYA SHARMA low match)
- Penny-Drop: \`...0000\` (Closed), \`...9999\` (504 Timeout)
- Payouts: \`...0000\` / \`fail@*\` (Fail + refund), \`...7777\` / \`reverse@*\` (Auto-reverse in 3s)
- eNACH: \`...0404\` / \`04\` (Insufficient Balance), \`...0606\` / \`06\` (Payment Stopped), \`...6868\` / \`68\` (Frozen)
- Bureau PANs: \`ABCPD1234E\` (Aarav 782), \`ABCPK9012M\` (Rohan 595), \`ABCPY7812R\` (Vikram -1 NTC), \`*0000*\` (-1 NTC), \`*5555*\` (540 / 090 DPD)

## Connect via Model Context Protocol (MCP)
- **Streamable HTTP:** \`${serverUrl}/mcp\`
- **Local stdio:** \`npm run mcp\` (connects to \`TRESTLE_URL=${serverUrl}\`)
- **Antigravity (\`~/.gemini/config/mcp_config.json\`):**
  \`\`\`json
  {
    "mcpServers": {
      "trestle": {
        "url": "${serverUrl}/mcp"
      }
    }
  }
  \`\`\``;
}

export function registerLlmsRoute(app: FastifyInstance): void {
  app.get('/llms.txt', async (request, reply) => {
    const proto = (request.headers['x-forwarded-proto'] as string) || 'http';
    const host = request.headers.host || 'localhost:4000';
    const serverUrl = `${proto}://${host}`;
    return reply.type('text/plain; charset=utf-8').send(buildLlmsTxt(serverUrl));
  });
}
