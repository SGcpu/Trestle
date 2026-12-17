import { source } from '@/lib/source';

export const revalidate = false;

export function GET() {
  const pages = source.getPages();
  const lines = [
    '# Trestle — Offline Indian FinTech Infrastructure Simulator',
    '',
    '> 100% offline, self-hosted Indian FinTech simulator on http://localhost:4000 (ReBIT Account Aggregator v2.0, NPCI UPI, KYC/DigiLocker/eSign, Bharat Connect BBPS).',
    '> SIMULATOR ONLY: No affiliation to RBI, ReBIT, NPCI, UIDAI, or Setu (Pine Labs). Never use with real PII.',
    '',
    '## Quickstart',
    'git clone https://github.com/SGcpu/Trestle.git && cd Trestle && npm install && npm run dev',
    '',
    '## Documentation Pages',
    ...pages.map((p) => `- ${p.data.title}: ${p.url} — ${p.data.description ?? ''}`),
    '',
    '## Core Endpoints (http://localhost:4000)',
    '- POST /api/v2/consents (alias: POST /consents)',
    '- POST /api/v2/sessions (alias: POST /sessions)',
    '- POST /api/v2/payments/qr',
    '- POST /api/v2/payments/collect',
    '- POST /api/v2/payments/:paymentId/refund',
    '- POST /api/v2/mandates',
    '- POST /api/v2/verify/reverse-penny-drop (alias: POST /api/verify/ban/reverse)',
    '- POST /api/v2/verify/pan (alias: POST /api/verify/pan)',
    '- POST /api/v2/verify/bank-account (alias: POST /api/verify/ban)',
    '- POST /api/v2/verify/vpa',
    '- POST /api/v2/verify/gstin',
    '- GET /api/v2/verify/ifsc/:code',
    '- POST /api/v2/digilocker/requests',
    '- POST /api/v2/esign/requests',
    '- POST /api/v2/bbps/bills/fetch',
    '- POST /api/v2/bbps/bills/pay',
    '- POST /api/v2/sim/reset',
    '',
    '## Magic Test Inputs',
    '- Sandbox OTP: 123456',
    '- PAN: ...0000[A-Z] -> INVALID_OR_DEACTIVATED; ABCDE9999F -> low nameMatchScore',
    '- Bank Account: ending 0000 -> ACCOUNT_CLOSED; ending 9999 -> 504 BENE_BANK_TIMEOUT',
    '- VPA: invalid@* -> INVALID_VPA; merchant@openupi -> VALID (isMerchant: true)',
    '- BBPS Consumer: ending 000 -> 404 NO_OUTSTANDING_BILL; 999 -> 503 BILLER_UNAVAILABLE; 888 -> 422 BBPS_PAYMENT_FAILED',
  ];

  return new Response(lines.join('\n'), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
