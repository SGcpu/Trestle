export interface WorkbenchStep {
  label: string;
  method: 'POST' | 'GET' | 'WEBHOOK' | 'CRYPTO';
  path: string;
  status: string;
  latency: string;
  detail: string;
}

export interface WorkbenchScenario {
  id: string;
  label: string;
  subtitle: string;
  timeline: string[];
  steps: WorkbenchStep[];
  payloadTitle: string;
  payloadJson: string;
}

export const WORKBENCH_SCENARIOS: WorkbenchScenario[] = [
  {
    id: 'aa-ecdh',
    label: 'AA Consent + ECDH',
    subtitle: 'ReBIT v2.0 Consent → X25519 Key Exchange → Decrypted HDFC DEPOSIT Ledger',
    timeline: ['PENDING', 'APPROVED', 'ACTIVE', 'READY'],
    steps: [
      {
        label: 'Create Consent',
        method: 'POST',
        path: '/api/v2/consents',
        status: '201 CREATED',
        latency: '11ms',
        detail: 'vua: 9876543210@openaa · fiTypes: ["DEPOSIT", "MUTUAL_FUNDS"]',
      },
      {
        label: 'Hosted OTP Approval',
        method: 'POST',
        path: '/api/v2/sim/consents/cns_8a4f/decide',
        status: '200 ACTIVE',
        latency: '8ms',
        detail: 'OTP 123456 verified · Detached RS256 JWS signed',
      },
      {
        label: 'ECDH Session & Decrypt',
        method: 'CRYPTO',
        path: '/api/v2/sessions',
        status: '200 READY',
        latency: '14ms',
        detail: 'X25519 + 32B Nonce XOR → HKDF-SHA256 → AES-256-GCM',
      },
    ],
    payloadTitle: 'Decrypted FIP Payload (HDFC-FIP · DEPOSIT)',
    payloadJson: `{
  "fipId": "HDFC-FIP",
  "fiType": "DEPOSIT",
  "maskedAccNumber": "XXXX4821",
  "summary": {
    "currentBalance": "248910.50",
    "currency": "INR",
    "openingBalance": "195000.00"
  },
  "transactions": [
    {
      "txnId": "TXN_AARAV_001",
      "type": "CREDIT",
      "mode": "NEFT",
      "amount": "145000.00",
      "narration": "NEFT CR-HDFC0000019-ACME TECH INDIA PVT LTD-SALARY"
    }
  ]
}`,
  },
  {
    id: 'upi-tpv',
    label: 'UPI QR + TPV Check',
    subtitle: 'Dynamic QR Generation → TPV Account Mismatch Guard → 12-Digit RRN Settlement',
    timeline: ['CREATED', 'TPV_CHECK', 'PAID', 'SETTLED'],
    steps: [
      {
        label: 'Generate Dynamic QR',
        method: 'POST',
        path: '/api/v2/payments/qr',
        status: '201 CREATED',
        latency: '9ms',
        detail: 'upi://pay?pa=merchant@openupi&am=499.00&cu=INR · TPV enforced',
      },
      {
        label: 'TPV Mismatch Attempt',
        method: 'POST',
        path: '/api/v2/sim/upi/pay',
        status: '422 TPV_ERROR',
        latency: '6ms',
        detail: 'Payer account 009911 does not match bound TPV account',
      },
      {
        label: 'Valid TPV Settlement',
        method: 'POST',
        path: '/api/v2/sim/upi/pay',
        status: '200 PAID',
        latency: '13ms',
        detail: 'RRN 435190112233 · Atomic QR lock acquired',
      },
    ],
    payloadTitle: 'POST /api/v2/sim/upi/pay (200 OK)',
    payloadJson: `{
  "paymentId": "pay_9c21f8a04d",
  "qrId": "qr_358a620b79b0",
  "status": "PAID",
  "amount": "499.00",
  "currency": "INR",
  "rrn": "435190112233",
  "tpvVerified": true,
  "payerVpa": "9876543210@openaa"
}`,
  },
  {
    id: 'rpd-flow',
    label: '₹1 Reverse Penny Drop',
    subtitle: 'Initiate ₹1.00 Intent → UPI Checkout Verification → Automatic ₹1.00 Refund',
    timeline: ['CREATED', 'VERIFIED', 'REFUNDED'],
    steps: [
      {
        label: 'Initiate RPD Intent',
        method: 'POST',
        path: '/api/v2/verify/reverse-penny-drop',
        status: '201 CREATED',
        latency: '7ms',
        detail: 'Hosted checkout: /sim/upi/rpd/rpd_71fe9a · Amount: ₹1.00',
      },
      {
        label: 'Extract Bank Account',
        method: 'POST',
        path: '/api/v2/sim/upi/pay',
        status: '200 VERIFIED',
        latency: '12ms',
        detail: 'Account: 50100048219012 · IFSC: HDFC0000019 · Name Match: 100%',
      },
      {
        label: 'Auto-Refund Triggered',
        method: 'WEBHOOK',
        path: 'rpd.refunded',
        status: '200 REFUNDED',
        latency: '1.5s',
        detail: '₹1.00 automatically refunded · Signed HMAC-SHA256 delivered',
      },
    ],
    payloadTitle: 'GET /api/v2/verify/reverse-penny-drop/rpd_71fe9a',
    payloadJson: `{
  "id": "rpd_71fe9a",
  "status": "REFUNDED",
  "amount": "1.00",
  "bankAccount": {
    "accountNumber": "50100048219012",
    "ifsc": "HDFC0000019",
    "accountHolderName": "AARAV DESHMUKH",
    "nameMatchScore": 1.0
  },
  "refund": {
    "status": "PROCESSED",
    "amount": "1.00",
    "rrn": "435190884411"
  }
}`,
  },
  {
    id: 'webhook-sink',
    label: 'Webhook Retry & Sink',
    subtitle: 'Simulated 500 Failure → Exponential Backoff → Built-in HMAC-SHA256 Verification',
    timeline: ['QUEUED', 'RETRY_1S', 'DELIVERED', 'VERIFIED'],
    steps: [
      {
        label: 'Initial Delivery Attempt',
        method: 'WEBHOOK',
        path: '/api/v2/sim/webhook-sink/dev_sandbox_01',
        status: '500 CHAOS',
        latency: '15ms',
        detail: 'Attempt #1 failed · Scheduling 1s retry backoff',
      },
      {
        label: 'HMAC-SHA256 Replay',
        method: 'WEBHOOK',
        path: '/api/v2/sim/webhook-sink/dev_sandbox_01',
        status: '200 DELIVERED',
        latency: '9ms',
        detail: 'x-trestle-signature verified against whsec_opensetu_dev_01',
      },
      {
        label: 'Idempotent Deduplication',
        method: 'GET',
        path: '/api/v2/webhooks/deliveries',
        status: '200 OK',
        latency: '4ms',
        detail: 'eventId evt_9941a0 recorded once · Zero duplicate processing',
      },
    ],
    payloadTitle: 'Built-in Webhook Catcher Sink (Verified)',
    payloadJson: `{
  "eventId": "evt_9941a0d2",
  "eventType": "consent.activated",
  "signatureValid": true,
  "attemptCount": 2,
  "headers": {
    "x-opensetu-signature": "t=1797534900,v1=8c4f9b...e12a"
  },
  "payload": {
    "consentId": "cns_8a4f91b2",
    "vua": "9876543210@openaa",
    "status": "ACTIVE"
  }
}`,
  },
];

export interface PersonaShowcaseItem {
  id: string;
  vua: string;
  name: string;
  tag: string;
  shortLabel: string;
  pan: string;
  fips: string[];
  fiTypes: string[];
  signals: string[];
  summary: string;
  narrations: Array<{
    date: string;
    type: 'CREDIT' | 'DEBIT';
    mode: string;
    amount: string;
    narration: string;
  }>;
}

export const PERSONAS_SHOWCASE: PersonaShowcaseItem[] = [
  {
    id: 'aarav',
    vua: '9876543210@openaa',
    name: 'Aarav Deshmukh',
    tag: 'Salaried Tech Professional',
    shortLabel: 'Aarav · Salaried',
    pan: 'ABCPD1234E',
    fips: ['HDFC-FIP', 'SBI-FIP', 'CDSL-FIP', 'CAMS-NPS-FIP'],
    fiTypes: ['DEPOSIT', 'TERM_DEPOSIT', 'MUTUAL_FUNDS', 'EQUITIES', 'NPS'],
    signals: ['₹1.45L/mo Net Salary', 'Consistent SIPs', 'Low Credit Utilization'],
    summary: 'Bengaluru senior engineer with monthly NEFT payroll, HDFC term deposit, CDSL equity portfolio, and Tier-1 NPS.',
    narrations: [
      { date: '2026-12-01', type: 'CREDIT', mode: 'NEFT', amount: '₹1,45,000.00', narration: 'NEFT CR-HDFC0000019-ACME TECH INDIA PVT LTD-SALARY' },
      { date: '2026-12-05', type: 'DEBIT', mode: 'ACH', amount: '₹25,000.00', narration: 'ACH DR-PPFAS FLEXI CAP DIRECT GROWTH-SIP' },
      { date: '2026-12-10', type: 'DEBIT', mode: 'UPI', amount: '₹642.00', narration: 'UPI/DR/435189201442/SWIGGY/ICICI/swiggy@icici' },
    ],
  },
  {
    id: 'priya',
    vua: '9876500001@openaa',
    name: 'Priya Nair',
    tag: 'MSME / Freelance Studio',
    shortLabel: 'Priya · MSME + GST',
    pan: 'ABCPN5678K',
    fips: ['ICICI-FIP', 'GSTN-FIP'],
    fiTypes: ['DEPOSIT', 'GST'],
    signals: ['12M GSTR-1/3B Filed', 'Invoice Lumpy Cashflow', 'Zero Filing Delays'],
    summary: 'Kochi design & software studio with B2B RTGS/NEFT retainer inflows and 12 months of reconciled GSTR1/GSTR3B returns.',
    narrations: [
      { date: '2026-12-03', type: 'CREDIT', mode: 'RTGS', amount: '₹2,85,000.00', narration: 'RTGS CR-UTIB0000120-ORBIT RETAIL INV-2026-114' },
      { date: '2026-12-14', type: 'DEBIT', mode: 'NEFT', amount: '₹51,300.00', narration: 'GSTPMT-IGST/CGST CHALLAN NOV-2026 GSTR3B' },
      { date: '2026-12-15', type: 'DEBIT', mode: 'IMPS', amount: '₹38,000.00', narration: 'IMPS DR-CLOUD INFRA & STUDIO RENT KOCHI' },
    ],
  },
  {
    id: 'rohan',
    vua: '9876500002@openaa',
    name: 'Rohan Kulkarni',
    tag: 'High-Risk / Over-Leveraged',
    shortLabel: 'Rohan · High-Risk',
    pan: 'ABCPK9012M',
    fips: ['AXIS-FIP', 'KOTAK-FIP'],
    fiTypes: ['DEPOSIT'],
    signals: ['>62% FOIR', '3 Bounced ACH EMIs', 'Penal Bounce Charges'],
    summary: 'Pune borrower exhibiting stacked NBFC loan EMIs, recurring ACH return penalties, and near-zero month-end liquidity.',
    narrations: [
      { date: '2026-12-02', type: 'CREDIT', mode: 'NEFT', amount: '₹68,000.00', narration: 'NEFT CR-AXIS0000401-APEX LOGISTICS SALARY' },
      { date: '2026-12-05', type: 'DEBIT', mode: 'ACH', amount: '₹19,450.00', narration: 'ACH DR-BAJAJ FINSRV LOAN EMI-88412' },
      { date: '2026-12-06', type: 'DEBIT', mode: 'FEE', amount: '₹590.00', narration: 'ECS/ACH RETURN CHARGE INSUFFICIENT FUNDS' },
    ],
  },
  {
    id: 'meera',
    vua: '9876500003@openaa',
    name: 'Meera Joshi',
    tag: 'New-to-Bank / Empty State',
    shortLabel: 'Meera · Empty',
    pan: 'ABCPJ3456P',
    fips: ['SBI-FIP'],
    fiTypes: ['DEPOSIT'],
    signals: ['₹500.00 Opening Balance', '0 Transactions', 'Edge-Case Guard'],
    summary: 'Jaipur first-time account holder ideal for testing empty-state UI handling, zero-division guards, and thin-file fallback.',
    narrations: [
      { date: '2026-12-01', type: 'CREDIT', mode: 'CASH', amount: '₹500.00', narration: 'INITIAL ACCOUNT OPENING DEPOSIT BRANCH JAIPUR' },
    ],
  },
  {
    id: 'vikram',
    vua: '9876500004@openaa',
    name: 'Vikram Yadav',
    tag: 'Gig Economy / Thin-File',
    shortLabel: 'Vikram · Gig Worker',
    pan: 'ABCPY7812R',
    fips: ['PAYTM-PAY-FIP', 'SBI-FIP'],
    fiTypes: ['DEPOSIT', 'RECURRING_DEPOSIT'],
    signals: ['Daily Platform Payouts', 'High UPI Velocity', 'Active ₹2K RD'],
    summary: 'Lucknow delivery partner receiving daily IMPS platform settlements and maintaining a disciplined micro-recurring deposit.',
    narrations: [
      { date: '2026-12-11', type: 'CREDIT', mode: 'IMPS', amount: '₹1,240.00', narration: 'IMPS CR-ZOMATO DELIVERY PARTNER DAILY SETTLEMENT' },
      { date: '2026-12-11', type: 'DEBIT', mode: 'UPI', amount: '₹320.00', narration: 'UPI/DR/435190011223/INDIAN OIL FUEL/SBI' },
      { date: '2026-12-12', type: 'DEBIT', mode: 'SI', amount: '₹2,000.00', narration: 'RD INSTALLMENT AUTO-DEBIT SBI RD-9910' },
    ],
  },
  {
    id: 'ananya',
    vua: '9876500005@openaa',
    name: 'Ananya Singhania',
    tag: 'HNI Multi-Asset Investor',
    shortLabel: 'Ananya · HNI',
    pan: 'ABCPS4411L',
    fips: ['HDFC-FIP', 'CDSL-FIP', 'KFintech-FIP', 'CAMS-NPS-FIP', 'LIC-FIP'],
    fiTypes: ['DEPOSIT', 'TERM_DEPOSIT', 'EQUITIES', 'MUTUAL_FUNDS', 'NPS', 'INSURANCE_POLICIES'],
    signals: ['6 FI Types Linked', '₹48L+ Multi-Asset', '80C / 80D Policies'],
    summary: 'Mumbai HNI portfolio spanning savings, sweep FDs, direct equities, mutual funds, NPS, and term/health insurance policies.',
    narrations: [
      { date: '2026-12-01', type: 'CREDIT', mode: 'RTGS', amount: '₹4,20,000.00', narration: 'RTGS CR-SINGHANIA ADVISORY CONSULTING RETAINER' },
      { date: '2026-12-08', type: 'DEBIT', mode: 'NEFT', amount: '₹1,50,000.00', narration: 'NEFT DR-CDSL DEMAT EQUITY ALLOCATION' },
      { date: '2026-12-12', type: 'DEBIT', mode: 'NACH', amount: '₹48,500.00', narration: 'NACH DR-HDFC ERGO & TERM COVER ANNUAL PREMIUM' },
    ],
  },
  {
    id: 'karan',
    vua: '9876500006@openaa',
    name: 'Karan Verma',
    tag: 'Fraud / Mule Pattern Account',
    shortLabel: 'Karan · Mule Fraud',
    pan: 'ABCPV2299Q',
    fips: ['INDUS-FIP'],
    fiTypes: ['DEPOSIT'],
    signals: ['90D Dormancy Break', 'Rapid Split-Debit Burst', 'Near-Zero Retention'],
    summary: 'Noida mule-pattern test profile: sudden large credit after dormancy followed within minutes by split IMPS/UPI outflows.',
    narrations: [
      { date: '2026-12-14', type: 'CREDIT', mode: 'IMPS', amount: '₹1,80,000.00', narration: 'IMPS CR-UNKNOWN SENDER REF-9901827364' },
      { date: '2026-12-14', type: 'DEBIT', mode: 'IMPS', amount: '₹49,900.00', narration: 'IMPS DR-SPLIT TRANSFER-OUT #1' },
      { date: '2026-12-14', type: 'DEBIT', mode: 'UPI', amount: '₹49,850.00', narration: 'UPI/DR/435199001122/WALLET LOAD #2' },
    ],
  },
  {
    id: 'suresh',
    vua: '9876500007@openaa',
    name: 'Suresh Kulkarni',
    tag: 'Retiree / Pensioner',
    shortLabel: 'Suresh · Retiree',
    pan: 'ABCPK1122N',
    fips: ['SBI-FIP', 'LIC-FIP'],
    fiTypes: ['DEPOSIT', 'TERM_DEPOSIT', 'INSURANCE_POLICIES'],
    signals: ['Monthly Pension Credit', 'Senior Citizen FD', 'Low Debit Volatility'],
    summary: 'Nagpur retiree with predictable monthly pension credits, quarterly senior-citizen FD interest payouts, and medical cover.',
    narrations: [
      { date: '2026-12-01', type: 'CREDIT', mode: 'NEFT', amount: '₹54,200.00', narration: 'NEFT CR-CPPC PENSION CELL NAGPUR DEC-2026' },
      { date: '2026-12-07', type: 'CREDIT', mode: 'INT', amount: '₹12,840.00', narration: 'SENIOR CITIZEN FD QUARTERLY INTEREST PAYOUT' },
      { date: '2026-12-13', type: 'DEBIT', mode: 'UPI', amount: '₹1,850.00', narration: 'UPI/DR/435188220011/APOLLO PHARMACY NAGPUR' },
    ],
  },
];
