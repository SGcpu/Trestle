import crypto from 'node:crypto';
import { exportJWK, importSPKI } from 'jose';
import { eq } from 'drizzle-orm';
import type { AppDatabase, DbConnection } from './client.js';
import {
  systemKeys,
  workspaces,
  fipInstitutions,
  mockCustomers,
  mockAccounts,
  mockTransactions,
  mockMfHoldings,
  ifscDirectory,
  bbpsBillers,
} from './schema.js';

export const DEFAULT_WORKSPACE_ID = 'dev_sandbox_01';
export const DEFAULT_CLIENT_ID = 'cli_opensetu_dev_01';
export const DEFAULT_CLIENT_SECRET = 'sec_opensetu_dev_secret_01';
export const DEFAULT_PRODUCT_INSTANCE_ID = 'pi_opensetu_dev_01';
export const DEFAULT_WEBHOOK_SECRET = 'whsec_opensetu_dev_01';
export const DEFAULT_KID = 'opensetu-rs256-v1';

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function secretPreview(secret: string): string {
  if (secret.length <= 8) return '****';
  return `${secret.slice(0, 4)}...${secret.slice(-4)}`;
}

interface RawTxnSpec {
  daysAgo: number;
  hour?: number;
  type: 'CREDIT' | 'DEBIT';
  mode: 'UPI' | 'NEFT' | 'IMPS' | 'ATM' | 'CARD' | 'ACH' | 'INTEREST' | 'FT' | 'OTHERS';
  amountPaise: bigint;
  narration: string;
}

function buildBalancedTxns(
  accountId: string,
  openingBalancePaise: bigint,
  specs: RawTxnSpec[],
  prefix: string,
) {
  // Sort chronologically (oldest first = largest daysAgo first)
  const sorted = [...specs].sort((a, b) => b.daysAgo - a.daysAgo);
  let running = openingBalancePaise;
  const now = Date.now();
  const rows = sorted.map((spec, idx) => {
    const ts = new Date(now - spec.daysAgo * 86_400_000);
    if (spec.hour !== undefined) {
      ts.setUTCHours(spec.hour, 15, 0, 0);
    } else {
      ts.setUTCHours(10, (idx * 7) % 55, 0, 0);
    }
    if (spec.type === 'CREDIT') {
      running += spec.amountPaise;
    } else {
      running -= spec.amountPaise;
    }
    const seq = String(idx + 1).padStart(4, '0');
    return {
      id: `${prefix}_txn_${seq}`,
      accountId,
      txnId: `TXN${prefix.toUpperCase()}${seq}`,
      referenceRrn: `${410000000000 + idx * 13 + prefix.length}`,
      type: spec.type,
      mode: spec.mode,
      amountPaise: spec.amountPaise,
      balanceAfterPaise: running,
      narration: spec.narration,
      valueDate: ts.toISOString().slice(0, 10),
      txnTimestamp: ts,
    };
  });

  return { rows, closingBalancePaise: running };
}

export async function seedDatabase(db: AppDatabase, port = Number(process.env.PORT || 4000)): Promise<void> {
  // 1. System RSA-2048 Keypair for Detached JWS & Consent Artefacts
  const existingKey = await db
    .select()
    .from(systemKeys)
    .where(eq(systemKeys.kid, DEFAULT_KID))
    .limit(1);

  if (existingKey.length === 0) {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    const josePub = await importSPKI(publicKey, 'RS256');
    const jwk = await exportJWK(josePub);
    const publicJwk = {
      ...jwk,
      kid: DEFAULT_KID,
      alg: 'RS256',
      use: 'sig',
    };
    await db
      .insert(systemKeys)
      .values({
        kid: DEFAULT_KID,
        alg: 'RS256',
        publicJwk,
        privatePem: privateKey,
      })
      .onConflictDoNothing();
  }

  // 2. Default Workspace
  await db
    .insert(workspaces)
    .values({
      id: DEFAULT_WORKSPACE_ID,
      name: 'OpenSetu Default Sandbox',
      clientId: DEFAULT_CLIENT_ID,
      clientSecretHash: sha256Hex(DEFAULT_CLIENT_SECRET),
      clientSecretPreview: secretPreview(DEFAULT_CLIENT_SECRET),
      productInstanceId: DEFAULT_PRODUCT_INSTANCE_ID,
      webhookUrl: `http://localhost:${port}/api/v2/sim/webhook-sink/${DEFAULT_WORKSPACE_ID}`,
      webhookSecret: DEFAULT_WEBHOOK_SECRET,
      cryptoMode: 'PLAIN_SANDBOX',
      qrScanMode: 'STANDARD_UPI',
      latencyMs: 0,
      chaosRate: '0',
      fastForwardPreDebit: true,
    })
    .onConflictDoNothing();

  // 3. 7 Mock FIPs
  const fips = [
    { id: 'HDFC-FIP', name: 'HDFC Bank Ltd.', fipType: 'BANK', status: 'ONLINE', simulatedLatencyMs: 350 },
    { id: 'SBI-FIP', name: 'State Bank of India', fipType: 'BANK', status: 'ONLINE', simulatedLatencyMs: 450 },
    { id: 'ICICI-FIP', name: 'ICICI Bank Ltd.', fipType: 'BANK', status: 'ONLINE', simulatedLatencyMs: 300 },
    { id: 'KOTAK-FIP', name: 'Kotak Mahindra Bank', fipType: 'BANK', status: 'ONLINE', simulatedLatencyMs: 380 },
    { id: 'AXIS-FIP', name: 'Axis Bank Ltd.', fipType: 'BANK', status: 'ONLINE', simulatedLatencyMs: 360 },
    { id: 'YES-FIP', name: 'Yes Bank Ltd.', fipType: 'BANK', status: 'ONLINE', simulatedLatencyMs: 420 },
    { id: 'CAMS-MF-FIP', name: 'CAMS Mutual Fund Central', fipType: 'MUTUAL_FUNDS', status: 'ONLINE', simulatedLatencyMs: 500 },
  ];
  for (const fip of fips) {
    await db.insert(fipInstitutions).values(fip).onConflictDoNothing();
  }

  // 4. 4 Indian Financial Personas
  const existingCustomers = await db
    .select()
    .from(mockCustomers)
    .where(eq(mockCustomers.workspaceId, DEFAULT_WORKSPACE_ID));

  if (existingCustomers.length === 0) {
    await db.insert(mockCustomers).values([
      {
        id: 'cust_aarav',
        workspaceId: DEFAULT_WORKSPACE_ID,
        vua: '9876543210@openaa',
        mobile: '9876543210',
        fullName: 'Aarav Deshmukh',
        dob: '1994-06-15',
        email: 'aarav.deshmukh@example.in',
        pan: 'ABCPD1234E',
        address: '402 Indiranagar 100ft Rd, Bengaluru, KA 560038',
        personaTag: 'Salaried Tech Professional',
      },
      {
        id: 'cust_priya',
        workspaceId: DEFAULT_WORKSPACE_ID,
        vua: '9876500001@openaa',
        mobile: '9876500001',
        fullName: 'Priya Nair',
        dob: '1991-11-22',
        email: 'priya.nair@studio.in',
        pan: 'ABCPN5678K',
        address: '18 Panampilly Nagar, Kochi, KL 682036',
        personaTag: 'Freelancer / MSME',
      },
      {
        id: 'cust_rohan',
        workspaceId: DEFAULT_WORKSPACE_ID,
        vua: '9876500002@openaa',
        mobile: '9876500002',
        fullName: 'Rohan Kulkarni',
        dob: '1989-03-08',
        email: 'rohan.kulkarni@example.in',
        pan: 'ABCPK9012M',
        address: '72 Kothrud Paud Rd, Pune, MH 411038',
        personaTag: 'High-Risk / Anomaly Profile',
      },
      {
        id: 'cust_meera',
        workspaceId: DEFAULT_WORKSPACE_ID,
        vua: '9876500003@openaa',
        mobile: '9876500003',
        fullName: 'Meera Joshi',
        dob: '2001-09-12',
        email: 'meera.joshi@example.in',
        pan: 'ABCPJ3456P',
        address: '11 Malviya Nagar, Jaipur, RJ 302017',
        personaTag: 'Empty / New-to-Bank',
      },
    ]);

    // --- Persona 1: Aarav Deshmukh ---
    const aaravHdfcSpecs: RawTxnSpec[] = [];
    for (let m = 5; m >= 0; m--) {
      const base = m * 30;
      aaravHdfcSpecs.push(
        { daysAgo: base + 27, type: 'CREDIT', mode: 'NEFT', amountPaise: 14500000n, narration: 'NEFT-SALARY-ACME TECH INDIA PVT LTD' },
        { daysAgo: base + 24, type: 'DEBIT', mode: 'ACH', amountPaise: 2800000n, narration: 'ACH-DR-HDFC HOME LOAN EMI' },
        { daysAgo: base + 20, type: 'DEBIT', mode: 'UPI', amountPaise: 84500n, narration: 'UPI/SWIGGY/swiggy@icici/Dinner order' },
        { daysAgo: base + 15, type: 'DEBIT', mode: 'UPI', amountPaise: 142000n, narration: 'UPI/ZEPTO/zepto@ybl/Groceries' },
        { daysAgo: base + 10, type: 'DEBIT', mode: 'UPI', amountPaise: 65000n, narration: 'UPI/ZOMATO/zomato@hdfcbank/Lunch' },
        { daysAgo: base + 5, type: 'DEBIT', mode: 'NEFT', amountPaise: 1500000n, narration: 'NEFT-SIP-CAMS MUTUAL FUND' },
      );
    }
    const aaravHdfcOpen = 12000000n; // ₹1,20,000.00
    const aaravHdfc = buildBalancedTxns('acc_aarav_hdfc', aaravHdfcOpen, aaravHdfcSpecs, 'ahdfc');

    const aaravIciciSpecs: RawTxnSpec[] = [];
    for (let m = 5; m >= 0; m--) {
      const base = m * 30;
      aaravIciciSpecs.push(
        { daysAgo: base + 22, type: 'CREDIT', mode: 'IMPS', amountPaise: 2500000n, narration: 'IMPS/SELF TRANSFER FROM HDFC' },
        { daysAgo: base + 18, type: 'DEBIT', mode: 'CARD', amountPaise: 1245000n, narration: 'CC BILL PAYMENT ICICI SAPPHIRO' },
        { daysAgo: base + 12, type: 'DEBIT', mode: 'UPI', amountPaise: 199900n, narration: 'UPI/AMAZON/amazon@apl/Electronics' },
        { daysAgo: base + 4, type: 'DEBIT', mode: 'ATM', amountPaise: 500000n, narration: 'ATM WDL INDIRANAGAR BLR' },
      );
    }
    const aaravIciciOpen = 4500000n; // ₹45,000.00
    const aaravIcici = buildBalancedTxns('acc_aarav_icici', aaravIciciOpen, aaravIciciSpecs, 'aicici');

    // --- Persona 2: Priya Nair ---
    const priyaAxisSpecs: RawTxnSpec[] = [];
    const clientAmounts = [9500000n, 13200000n, 7800000n, 16500000n, 11000000n, 14800000n];
    for (let m = 5; m >= 0; m--) {
      const base = m * 30;
      const amt = clientAmounts[m];
      priyaAxisSpecs.push(
        { daysAgo: base + 25, type: 'CREDIT', mode: 'NEFT', amountPaise: amt, narration: `NEFT-CLIENT INV-${106 - m} LESS 10% TDS SEC 194J` },
        { daysAgo: base + 19, type: 'DEBIT', mode: 'CARD', amountPaise: 1450000n, narration: 'AWS / CLOUDFLARE SAAS INFRA' },
        { daysAgo: base + 11, type: 'DEBIT', mode: 'IMPS', amountPaise: 3000000n, narration: 'IMPS/SELF TRANSFER SBI SAVINGS' },
      );
      if (m === 3 || m === 0) {
        priyaAxisSpecs.push({
          daysAgo: base + 6,
          type: 'DEBIT',
          mode: 'NEFT',
          amountPaise: 4500000n,
          narration: 'CHALLAN 280 QUARTERLY ADVANCE TAX',
        });
      }
    }
    const priyaAxisOpen = 21000000n; // ₹2,10,000.00
    const priyaAxis = buildBalancedTxns('acc_priya_axis', priyaAxisOpen, priyaAxisSpecs, 'paxis');

    const priyaSbiSpecs: RawTxnSpec[] = [];
    for (let m = 5; m >= 0; m--) {
      const base = m * 30;
      priyaSbiSpecs.push(
        { daysAgo: base + 11, type: 'CREDIT', mode: 'IMPS', amountPaise: 3000000n, narration: 'IMPS/FROM AXIS CURRENT' },
        { daysAgo: base + 7, type: 'DEBIT', mode: 'UPI', amountPaise: 620000n, narration: 'UPI/BIGBASKET/bb@icici/Household' },
        { daysAgo: base + 2, type: 'DEBIT', mode: 'UPI', amountPaise: 340000n, narration: 'UPI/KSEB/kseb@sbi/Electricity Bill' },
      );
    }
    const priyaSbiOpen = 8200000n;
    const priyaSbi = buildBalancedTxns('acc_priya_sbi', priyaSbiOpen, priyaSbiSpecs, 'psbi');

    // --- Persona 3: Rohan Kulkarni ---
    const rohanKotakSpecs: RawTxnSpec[] = [];
    for (let m = 5; m >= 0; m--) {
      const base = m * 30;
      rohanKotakSpecs.push(
        { daysAgo: base + 26, type: 'CREDIT', mode: 'NEFT', amountPaise: 7500000n, narration: 'NEFT-SALARY-APEX LOGISTICS' },
        { daysAgo: base + 22, type: 'DEBIT', mode: 'ACH', amountPaise: 2950000n, narration: 'ACH-DR-BAJAJ FINSERV PERSONAL LOAN' },
        { daysAgo: base + 18, type: 'DEBIT', mode: 'ACH', amountPaise: 1850000n, narration: 'ACH-DR-CRED CASH EMI' },
        { daysAgo: base + 14, type: 'DEBIT', mode: 'UPI', amountPaise: 1500000n, hour: 2, narration: 'UPI/P2P/unknown99@ybl/Late night transfer' },
      );
      if (m === 2 || m === 1) {
        rohanKotakSpecs.push({
          daysAgo: base + 10,
          type: 'DEBIT',
          mode: 'OTHERS',
          amountPaise: 59000n,
          narration: 'ECS/NACH RETURN PENALTY CHG + GST',
        });
      }
    }
    const rohanKotakOpen = 3200000n;
    const rohanKotak = buildBalancedTxns('acc_rohan_kotak', rohanKotakOpen, rohanKotakSpecs, 'rkotak');

    const rohanYesSpecs: RawTxnSpec[] = [];
    for (let m = 5; m >= 0; m--) {
      const base = m * 30;
      rohanYesSpecs.push(
        { daysAgo: base + 15, type: 'CREDIT', mode: 'UPI', amountPaise: 1000000n, narration: 'UPI/CASH DEPOSIT REF' },
        { daysAgo: base + 9, type: 'DEBIT', mode: 'UPI', amountPaise: 980000n, hour: 1, narration: 'UPI/GAMING/spinwin@yesbank/Transfer' },
      );
    }
    const rohanYesOpen = 1200000n;
    const rohanYes = buildBalancedTxns('acc_rohan_yes', rohanYesOpen, rohanYesSpecs, 'ryes');

    // Insert Accounts
    await db.insert(mockAccounts).values([
      {
        id: 'acc_aarav_hdfc',
        customerId: 'cust_aarav',
        fipId: 'HDFC-FIP',
        fiType: 'DEPOSIT',
        accType: 'SAVINGS',
        linkRefNumber: 'LNK-HDFC-4821',
        maskedAccNumber: 'XXXXXX4821',
        ifscCode: 'HDFC0000001',
        branch: 'Indiranagar, Bengaluru',
        openingBalancePaise: aaravHdfcOpen,
        currentBalancePaise: aaravHdfc.closingBalancePaise,
        metadataJson: { micrCode: '560240002', currency: 'INR' },
      },
      {
        id: 'acc_aarav_fd',
        customerId: 'cust_aarav',
        fipId: 'HDFC-FIP',
        fiType: 'TERM_DEPOSIT',
        accType: 'FIXED_DEPOSIT',
        linkRefNumber: 'LNK-HDFC-FD99',
        maskedAccNumber: 'XXXXXX4899',
        ifscCode: 'HDFC0000001',
        branch: 'Indiranagar, Bengaluru',
        openingBalancePaise: 50000000n,
        currentBalancePaise: 53625000n,
        metadataJson: { interestRate: '7.25', tenureMonths: 24, maturityDate: '2027-06-15' },
      },
      {
        id: 'acc_aarav_icici',
        customerId: 'cust_aarav',
        fipId: 'ICICI-FIP',
        fiType: 'DEPOSIT',
        accType: 'SAVINGS',
        linkRefNumber: 'LNK-ICICI-9012',
        maskedAccNumber: 'XXXXXX9012',
        ifscCode: 'ICIC0000001',
        branch: 'Koramangala, Bengaluru',
        openingBalancePaise: aaravIciciOpen,
        currentBalancePaise: aaravIcici.closingBalancePaise,
        metadataJson: { micrCode: '560229004', currency: 'INR' },
      },
      {
        id: 'acc_aarav_mf',
        customerId: 'cust_aarav',
        fipId: 'CAMS-MF-FIP',
        fiType: 'MUTUAL_FUNDS',
        accType: 'FOLIO',
        linkRefNumber: 'LNK-CAMS-9012',
        maskedAccNumber: 'FOLIO-XXXX9012',
        ifscCode: null,
        branch: 'CAMS Central',
        openingBalancePaise: 0n,
        currentBalancePaise: 48500000n,
        metadataJson: { folioNumber: '9102837465' },
      },
      {
        id: 'acc_priya_axis',
        customerId: 'cust_priya',
        fipId: 'AXIS-FIP',
        fiType: 'DEPOSIT',
        accType: 'CURRENT',
        linkRefNumber: 'LNK-AXIS-7710',
        maskedAccNumber: 'XXXXXX7710',
        ifscCode: 'UTIB0000001',
        branch: 'MG Road, Kochi',
        openingBalancePaise: priyaAxisOpen,
        currentBalancePaise: priyaAxis.closingBalancePaise,
        metadataJson: { micrCode: '682211002', currency: 'INR' },
      },
      {
        id: 'acc_priya_sbi',
        customerId: 'cust_priya',
        fipId: 'SBI-FIP',
        fiType: 'DEPOSIT',
        accType: 'SAVINGS',
        linkRefNumber: 'LNK-SBI-1104',
        maskedAccNumber: 'XXXXXX1104',
        ifscCode: 'SBIN0000001',
        branch: 'Panampilly Nagar, Kochi',
        openingBalancePaise: priyaSbiOpen,
        currentBalancePaise: priyaSbi.closingBalancePaise,
        metadataJson: { micrCode: '682002001', currency: 'INR' },
      },
      {
        id: 'acc_rohan_kotak',
        customerId: 'cust_rohan',
        fipId: 'KOTAK-FIP',
        fiType: 'DEPOSIT',
        accType: 'SAVINGS',
        linkRefNumber: 'LNK-KOTAK-3390',
        maskedAccNumber: 'XXXXXX3390',
        ifscCode: 'KKBK0000001',
        branch: 'Kothrud, Pune',
        openingBalancePaise: rohanKotakOpen,
        currentBalancePaise: rohanKotak.closingBalancePaise,
        metadataJson: { micrCode: '411485002', currency: 'INR' },
      },
      {
        id: 'acc_rohan_yes',
        customerId: 'cust_rohan',
        fipId: 'YES-FIP',
        fiType: 'DEPOSIT',
        accType: 'SAVINGS',
        linkRefNumber: 'LNK-YES-5512',
        maskedAccNumber: 'XXXXXX5512',
        ifscCode: 'YESB0000001',
        branch: 'Shivajinagar, Pune',
        openingBalancePaise: rohanYesOpen,
        currentBalancePaise: rohanYes.closingBalancePaise,
        metadataJson: { micrCode: '411532001', currency: 'INR' },
      },
      {
        id: 'acc_meera_sbi',
        customerId: 'cust_meera',
        fipId: 'SBI-FIP',
        fiType: 'DEPOSIT',
        accType: 'SAVINGS',
        linkRefNumber: 'LNK-SBI-0001',
        maskedAccNumber: 'XXXXXX0001',
        ifscCode: 'SBIN0000001',
        branch: 'Malviya Nagar, Jaipur',
        openingBalancePaise: 50000n,
        currentBalancePaise: 50000n,
        metadataJson: { micrCode: '302002011', currency: 'INR' },
      },
    ]);

    const allTxns = [
      ...aaravHdfc.rows,
      ...aaravIcici.rows,
      ...priyaAxis.rows,
      ...priyaSbi.rows,
      ...rohanKotak.rows,
      ...rohanYes.rows,
    ];
    await db.insert(mockTransactions).values(allTxns);

    // MF Holdings for Aarav
    await db.insert(mockMfHoldings).values([
      {
        id: 'mf_aarav_nifty50',
        accountId: 'acc_aarav_mf',
        amc: 'UTI Mutual Fund',
        registrar: 'CAMS',
        schemeCode: 'UTIN50DG',
        isin: 'INF789F01XA0',
        amfiCode: '120716',
        schemeName: 'UTI Nifty 50 Index Fund - Direct Plan - Growth',
        schemeCategory: 'EQUITY',
        closingUnits: '1850.4250',
        nav: '168.4200',
        costValuePaise: 24000000n,
        currentValuePaise: 31164858n,
        navDate: new Date().toISOString().slice(0, 10),
      },
      {
        id: 'mf_aarav_elss',
        accountId: 'acc_aarav_mf',
        amc: 'Mirae Asset Mutual Fund',
        registrar: 'KFINTECH',
        schemeCode: 'MAELSSDG',
        isin: 'INF769K01DM9',
        amfiCode: '135781',
        schemeName: 'Mirae Asset ELSS Tax Saver Fund - Direct Plan - Growth',
        schemeCategory: 'ELSS',
        closingUnits: '3620.1100',
        nav: '47.8850',
        costValuePaise: 13500000n,
        currentValuePaise: 17335142n,
        navDate: new Date().toISOString().slice(0, 10),
      },
    ]);
  }

  // 5. Offline IFSC Directory
  const ifscRows = [
    { ifscCode: 'HDFC0000001', bankName: 'HDFC Bank', branch: 'Nariman Point, Mumbai', city: 'Mumbai', state: 'Maharashtra', micr: '400240002' },
    { ifscCode: 'HDFC0001234', bankName: 'HDFC Bank', branch: 'Indiranagar, Bengaluru', city: 'Bengaluru', state: 'Karnataka', micr: '560240012' },
    { ifscCode: 'SBIN0000001', bankName: 'State Bank of India', branch: 'Mumbai Main', city: 'Mumbai', state: 'Maharashtra', micr: '400002001' },
    { ifscCode: 'SBIN0001234', bankName: 'State Bank of India', branch: 'Connaught Place, New Delhi', city: 'New Delhi', state: 'Delhi', micr: '110002014' },
    { ifscCode: 'ICIC0000001', bankName: 'ICICI Bank', branch: 'Bandra Kurla Complex', city: 'Mumbai', state: 'Maharashtra', micr: '400229002' },
    { ifscCode: 'ICIC0001234', bankName: 'ICICI Bank', branch: 'Koramangala, Bengaluru', city: 'Bengaluru', state: 'Karnataka', micr: '560229010' },
    { ifscCode: 'KKBK0000001', bankName: 'Kotak Mahindra Bank', branch: 'Nariman Point, Mumbai', city: 'Mumbai', state: 'Maharashtra', micr: '400485002' },
    { ifscCode: 'UTIB0000001', bankName: 'Axis Bank', branch: 'Fort, Mumbai', city: 'Mumbai', state: 'Maharashtra', micr: '400211002' },
    { ifscCode: 'YESB0000001', bankName: 'Yes Bank', branch: 'Lower Parel, Mumbai', city: 'Mumbai', state: 'Maharashtra', micr: '400532001' },
    { ifscCode: 'BARB0000001', bankName: 'Bank of Baroda', branch: 'Mandvi, Vadodara', city: 'Vadodara', state: 'Gujarat', micr: '390012002' },
    { ifscCode: 'PUNB0000001', bankName: 'Punjab National Bank', branch: 'Sansad Marg, New Delhi', city: 'New Delhi', state: 'Delhi', micr: '110024001' },
    { ifscCode: 'CNRB0000001', bankName: 'Canara Bank', branch: 'JC Road, Bengaluru', city: 'Bengaluru', state: 'Karnataka', micr: '560015001' },
  ];
  for (let i = 1; i <= 10; i++) {
    const num = String(i).padStart(7, '0');
    ifscRows.push({
      ifscCode: `OPEN${num}`,
      bankName: 'OpenSetu Sandbox Bank',
      branch: `Virtual Branch ${i}`,
      city: 'Bengaluru',
      state: 'Karnataka',
      micr: `560999${String(i).padStart(3, '0')}`,
    });
  }
  for (const row of ifscRows) {
    await db.insert(ifscDirectory).values(row).onConflictDoNothing();
  }

  // 6. 10 BBPS Billers
  const billers = [
    { billerId: 'BESCOM0000KAR01', name: 'BESCOM (Bangalore Electricity)', category: 'ELECTRICITY', customerParamsSchema: { consumerNumber: { label: 'Account ID', regex: '^[0-9]{6,12}$' } } },
    { billerId: 'MAHADISCOM00MH1', name: 'MSEDCL / Mahavitaran', category: 'ELECTRICITY', customerParamsSchema: { consumerNumber: { label: 'Consumer Number', regex: '^[0-9]{8,12}$' } } },
    { billerId: 'TATAPOWER00MUM1', name: 'Tata Power - Mumbai', category: 'ELECTRICITY', customerParamsSchema: { consumerNumber: { label: 'CA Number', regex: '^[0-9]{8,12}$' } } },
    { billerId: 'AIRTELBB000NAT1', name: 'Airtel Xstream Fiber', category: 'BROADBAND', customerParamsSchema: { consumerNumber: { label: 'DSL / Landline ID', regex: '^[0-9]{6,12}$' } } },
    { billerId: 'JIOFIBER000NAT1', name: 'JioFiber Postpaid', category: 'BROADBAND', customerParamsSchema: { consumerNumber: { label: 'Service ID', regex: '^[0-9]{6,12}$' } } },
    { billerId: 'ACTFIBER000BLR1', name: 'ACT Fibernet', category: 'BROADBAND', customerParamsSchema: { consumerNumber: { label: 'Account No', regex: '^[0-9]{6,12}$' } } },
    { billerId: 'BAJAJFIN000LOA1', name: 'Bajaj Finance Loan Repayment', category: 'LOAN_REPAYMENT', customerParamsSchema: { consumerNumber: { label: 'Loan Account Number', regex: '^[A-Z0-9]{6,16}$' } } },
    { billerId: 'HDFCLN00000LOA1', name: 'HDFC Bank Retail Loan', category: 'LOAN_REPAYMENT', customerParamsSchema: { consumerNumber: { label: 'Loan Number', regex: '^[A-Z0-9]{6,16}$' } } },
    { billerId: 'NHAI000000FAST1', name: 'NHAI FASTag Recharge', category: 'FASTAG', customerParamsSchema: { consumerNumber: { label: 'Vehicle Registration No', regex: '^[A-Z0-9]{6,12}$' } } },
    { billerId: 'BWSSB00000BLR01', name: 'BWSSB (Bangalore Water Supply)', category: 'WATER', customerParamsSchema: { consumerNumber: { label: 'RR Number', regex: '^[A-Z0-9]{6,12}$' } } },
  ];
  for (const biller of billers) {
    await db.insert(bbpsBillers).values(biller).onConflictDoNothing();
  }
}

export async function resetAllAndReseed(conn: DbConnection, port?: number): Promise<void> {
  await conn.execRawSql(`
    TRUNCATE TABLE
      webhook_sink_messages,
      webhook_deliveries,
      bbps_bills,
      esign_requests,
      upi_mandate_executions,
      upi_mandates,
      upi_payments,
      upi_qrs,
      fi_sessions,
      consents,
      mock_mf_holdings,
      mock_transactions,
      mock_accounts,
      mock_customers,
      idempotency_keys,
      auth_tokens,
      workspaces,
      fip_institutions,
      system_keys
    CASCADE;
  `);
  await seedDatabase(conn.db, port);
}
