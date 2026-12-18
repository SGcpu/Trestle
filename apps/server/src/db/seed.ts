import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { exportJWK, importSPKI } from 'jose';
import { eq } from 'drizzle-orm';
import type { AppDatabase, DbConnection } from './client.js';
import {
  systemKeys,
  workspaces,
  authTokens,
  idempotencyKeys,
  fipInstitutions,
  mockCustomers,
  mockAccounts,
  mockTransactions,
  mockMfHoldings,
  mockEquityHoldings,
  mockEquityTxns,
  mockGstReturns,
  mockInsurancePolicies,
  consents,
  fiSessions,
  upiQrs,
  upiPayments,
  upiMandates,
  upiCollects,
  upiRefunds,
  esignRequests,
  digilockerRequests,
  reversePennyDrops,
  bbpsBills,
  webhookDeliveries,
  webhookSinkMessages,
  apiRequestLogs,
  ifscDirectory,
  bbpsBillers,
  payoutTreasuryAccounts,
  payoutContacts,
  payoutFundAccounts,
  payouts,
  enachMandates,
  enachPresentments,
  bureauProfiles,
  bureauPullLogs,
  entityIdentifiers,
  clearingTransfers,
  worldCausalEvents,
} from './schema.js';
import { seedBureauProfilesForWorkspace } from '../modules/bureau/seed.js';
import { indexCustomerIdentifiers } from '../world/identity-graph.js';
import {
  mulberry32,
  dateAtMonthDay,
  finalizeBalancedTransactions,
  generate12MonthSalariedTxns,
  generate12MonthMsmeTxns,
  generate12MonthHighRiskTxns,
  generate12MonthGigTxns,
  generate12MonthMuleTxns,
  generate12MonthRetireeTxns,
} from './mock-generator.js';

export const DEFAULT_WORKSPACE_ID = 'dev_sandbox_01';
export const DEFAULT_CLIENT_ID = 'cli_trestle_dev_01';
export const DEFAULT_CLIENT_SECRET = 'sec_trestle_dev_secret_01';
export const DEFAULT_PRODUCT_INSTANCE_ID = 'pi_trestle_dev_01';
export const DEFAULT_WEBHOOK_SECRET = 'whsec_trestle_dev_01';
export const DEFAULT_KID = 'trestle-rs256-v1';

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function secretPreview(secret: string): string {
  if (secret.length <= 8) return '****';
  return `${secret.slice(0, 4)}...${secret.slice(-4)}`;
}

export async function seedPersonasForWorkspace(db: AppDatabase, workspaceId: string): Promise<void> {
  const existing = await db
    .select({ id: mockCustomers.id })
    .from(mockCustomers)
    .where(eq(mockCustomers.workspaceId, workspaceId))
    .limit(1);

  if (existing.length > 0) return;

  await seedBureauProfilesForWorkspace(db, workspaceId);

  await db
    .insert(payoutTreasuryAccounts)
    .values({
      workspaceId,
      accountNumber:
        workspaceId === DEFAULT_WORKSPACE_ID
          ? '990011223344'
          : `99${crypto.createHash('sha256').update(workspaceId).digest('hex').slice(0, 10).replace(/[a-f]/g, (c) => String(c.charCodeAt(0) % 10))}`,
      ifscCode: 'TRST0000001',
      balancePaise: 100000000n,
      reservedPaise: 0n,
    })
    .onConflictDoNothing();

  const p = workspaceId === DEFAULT_WORKSPACE_ID ? '' : `${workspaceId}_`;
  const id = (base: string) => `${p}${base}`;

  const rng = mulberry32(20261217);
  const now = new Date();
  const anchor = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0));

  const seededCustomers = [
    { id: id('cust_aarav'), workspaceId, vua: '9876543210@openaa', mobile: '9876543210', fullName: 'Aarav Deshmukh', dob: '1994-06-15', email: 'aarav.deshmukh@example.in', pan: 'ABCPD1234E', address: '402 Indiranagar 100ft Rd, Bengaluru, KA 560038', personaTag: 'Salaried Tech Professional', primaryVpa: 'aarav@openupi' },
    { id: id('cust_priya'), workspaceId, vua: '9876500001@openaa', mobile: '9876500001', fullName: 'Priya Nair', dob: '1991-11-22', email: 'priya.nair@studio.in', pan: 'ABCPN5678K', address: '18 Panampilly Nagar, Kochi, KL 682036', personaTag: 'MSME / Freelance Studio', primaryVpa: 'priya.studio@openupi' },
    { id: id('cust_rohan'), workspaceId, vua: '9876500002@openaa', mobile: '9876500002', fullName: 'Rohan Kulkarni', dob: '1989-03-08', email: 'rohan.kulkarni@example.in', pan: 'ABCPK9012M', address: '72 Kothrud Paud Rd, Pune, MH 411038', personaTag: 'High-Risk / Over-Leveraged', primaryVpa: 'rohan@openupi' },
    { id: id('cust_meera'), workspaceId, vua: '9876500003@openaa', mobile: '9876500003', fullName: 'Meera Joshi', dob: '2001-09-12', email: 'meera.joshi@example.in', pan: 'ABCPJ3456P', address: '11 Malviya Nagar, Jaipur, RJ 302017', personaTag: 'New-to-Bank / Empty State', primaryVpa: 'meera@openupi' },
    { id: id('cust_vikram'), workspaceId, vua: '9876500004@openaa', mobile: '9876500004', fullName: 'Vikram Yadav', dob: '1997-04-19', email: 'vikram.yadav@example.in', pan: 'ABCPY7812R', address: '24 Gomti Nagar, Lucknow, UP 226010', personaTag: 'Gig Economy / Thin-File', primaryVpa: 'vikram@openupi' },
    { id: id('cust_ananya'), workspaceId, vua: '9876500005@openaa', mobile: '9876500005', fullName: 'Ananya Singhania', dob: '1984-08-29', email: 'ananya.singhania@wealth.in', pan: 'ABCPS4411L', address: '14 Worli Sea Face, Mumbai, MH 400018', personaTag: 'HNI Multi-Asset Investor', primaryVpa: 'ananya@openupi' },
    { id: id('cust_karan'), workspaceId, vua: '9876500006@openaa', mobile: '9876500006', fullName: 'Karan Verma', dob: '1993-01-17', email: 'karan.verma@example.in', pan: 'ABCPV2299Q', address: '89 Sector 18, Noida, UP 201301', personaTag: 'Fraud / Mule Pattern Account', primaryVpa: 'karan@openupi' },
    { id: id('cust_suresh'), workspaceId, vua: '9876500007@openaa', mobile: '9876500007', fullName: 'Suresh Kulkarni', dob: '1958-12-03', email: 'suresh.kulkarni@example.in', pan: 'ABCPK1122N', address: '5 Shivaji Nagar, Nagpur, MH 440010', personaTag: 'Retiree / Pensioner', primaryVpa: 'suresh@openupi' },
  ];
  await db.insert(mockCustomers).values(seededCustomers);

  const aaravHdfc = finalizeBalancedTransactions(id('acc_aarav_hdfc'), 15000000n, generate12MonthSalariedTxns(anchor, rng), id('ahdfc'), rng);
  const aaravIcici = finalizeBalancedTransactions(
    id('acc_aarav_icici'),
    4500000n,
    [
      { txnTimestamp: dateAtMonthDay(anchor, 2, 15, 11, 0), type: 'CREDIT', mode: 'IMPS', amountPaise: 2500000n, narration: 'IMPS/P2A/410099112233/SELF HDFC/HDFC0000001/XFER' },
      { txnTimestamp: dateAtMonthDay(anchor, 1, 18, 16, 0), type: 'DEBIT', mode: 'CARD', amountPaise: 1245000n, narration: 'POS 4111XXXXXXXX9012 ICICI SAPPHIRO CC' },
    ],
    id('aicici'),
    rng,
  );
  const priyaAxis = finalizeBalancedTransactions(id('acc_priya_axis'), 21000000n, generate12MonthMsmeTxns(anchor, rng), id('paxis'), rng);
  const priyaSbi = finalizeBalancedTransactions(
    id('acc_priya_sbi'),
    8200000n,
    [
      { txnTimestamp: dateAtMonthDay(anchor, 1, 16, 12, 0), type: 'CREDIT', mode: 'IMPS', amountPaise: 3000000n, narration: 'IMPS/P2A/410088112244/AXIS CURRENT/UTIB0000001/DRAW' },
      { txnTimestamp: dateAtMonthDay(anchor, 0, 7, 18, 0), type: 'DEBIT', mode: 'UPI', amountPaise: 620000n, narration: 'UPI/DR/410088112255/BIGBASKET/ICICI/bb@icici/GROCERY' },
    ],
    id('psbi'),
    rng,
  );
  const rohanKotak = finalizeBalancedTransactions(id('acc_rohan_kotak'), 3200000n, generate12MonthHighRiskTxns(anchor, rng), id('rkotak'), rng);
  const rohanYes = finalizeBalancedTransactions(
    id('acc_rohan_yes'),
    1200000n,
    [
      { txnTimestamp: dateAtMonthDay(anchor, 1, 10, 14, 0), type: 'CREDIT', mode: 'UPI', amountPaise: 1000000n, narration: 'UPI/CR/410077112266/FRIEND/YESB/friend@ybl/LOAN' },
      { txnTimestamp: dateAtMonthDay(anchor, 0, 9, 1, 30), type: 'DEBIT', mode: 'UPI', amountPaise: 980000n, narration: 'UPI/DR/410077112277/GAMING/YESB/spinwin@yesbank/PLAY' },
    ],
    id('ryes'),
    rng,
  );
  const vikramSbi = finalizeBalancedTransactions(id('acc_vikram_sbi'), 850000n, generate12MonthGigTxns(anchor, rng), id('vsbi'), rng);
  const ananyaHdfc = finalizeBalancedTransactions(id('acc_ananya_hdfc'), 85000000n, generate12MonthSalariedTxns(anchor, rng), id('anhdfc'), rng);
  const karanYes = finalizeBalancedTransactions(id('acc_karan_yes'), 450000n, generate12MonthMuleTxns(anchor, rng), id('kyes'), rng);
  const sureshSbi = finalizeBalancedTransactions(id('acc_suresh_sbi'), 32000000n, generate12MonthRetireeTxns(anchor, rng), id('ssbi'), rng);

  const seededAccounts = [
    { id: id('acc_aarav_hdfc'), customerId: id('cust_aarav'), fipId: 'HDFC-FIP', fiType: 'DEPOSIT', accType: 'SAVINGS', linkRefNumber: id('LNK-HDFC-4821'), maskedAccNumber: 'XXXXXX4821', ifscCode: 'HDFC0000001', branch: 'Indiranagar, Bengaluru', openingBalancePaise: 15000000n, currentBalancePaise: aaravHdfc.closingBalancePaise, metadataJson: { accountNumber: '501000004821', micrCode: '560240002', currency: 'INR' } },
    { id: id('acc_aarav_fd'), customerId: id('cust_aarav'), fipId: 'HDFC-FIP', fiType: 'TERM_DEPOSIT', accType: 'FIXED_DEPOSIT', linkRefNumber: id('LNK-HDFC-FD99'), maskedAccNumber: 'XXXXXX4899', ifscCode: 'HDFC0000001', branch: 'Indiranagar, Bengaluru', openingBalancePaise: 50000000n, currentBalancePaise: 53625000n, metadataJson: { interestRate: '7.25', tenureMonths: 24, maturityDate: '2027-06-15' } },
    { id: id('acc_aarav_icici'), customerId: id('cust_aarav'), fipId: 'ICICI-FIP', fiType: 'DEPOSIT', accType: 'SAVINGS', linkRefNumber: id('LNK-ICICI-9012'), maskedAccNumber: 'XXXXXX9012', ifscCode: 'ICIC0000001', branch: 'Koramangala, Bengaluru', openingBalancePaise: 4500000n, currentBalancePaise: aaravIcici.closingBalancePaise, metadataJson: { accountNumber: '621000009012', micrCode: '560229004', currency: 'INR' } },
    { id: id('acc_aarav_mf'), customerId: id('cust_aarav'), fipId: 'CAMS-MF-FIP', fiType: 'MUTUAL_FUNDS', accType: 'FOLIO', linkRefNumber: id('LNK-CAMS-9012'), maskedAccNumber: 'FOLIO-XXXX9012', ifscCode: null, branch: 'CAMS Central', openingBalancePaise: 0n, currentBalancePaise: 48500000n, metadataJson: { folioNumber: '9102837465' } },
    { id: id('acc_aarav_eq'), customerId: id('cust_aarav'), fipId: 'CDSL-FIP', fiType: 'EQUITIES', accType: 'DEMAT', linkRefNumber: id('LNK-CDSL-4821'), maskedAccNumber: '12081600XXXX4821', ifscCode: null, branch: 'CDSL Central', openingBalancePaise: 0n, currentBalancePaise: 32500000n, metadataJson: { dpId: '12081600', clientId: '00984821' } },
    { id: id('acc_aarav_nps'), customerId: id('cust_aarav'), fipId: 'CAMS-NPS-FIP', fiType: 'NPS', accType: 'TIER_I', linkRefNumber: id('LNK-NPS-4821'), maskedAccNumber: 'PRAN-XXXX4821', ifscCode: null, branch: 'CAMS CRA', openingBalancePaise: 0n, currentBalancePaise: 24500000n, metadataJson: { pran: '110099884821', tier1Status: 'ACTIVE', tier2Status: 'INACTIVE', equityAssetValue: '147000.00', corporateDebtValue: '61250.00', govtSecuritiesValue: '36750.00' } },

    { id: id('acc_priya_axis'), customerId: id('cust_priya'), fipId: 'AXIS-FIP', fiType: 'DEPOSIT', accType: 'CURRENT', linkRefNumber: id('LNK-AXIS-7710'), maskedAccNumber: 'XXXXXX7710', ifscCode: 'UTIB0000001', branch: 'MG Road, Kochi', openingBalancePaise: 21000000n, currentBalancePaise: priyaAxis.closingBalancePaise, metadataJson: { accountNumber: '912000007710', micrCode: '682211002', currency: 'INR' } },
    { id: id('acc_priya_sbi'), customerId: id('cust_priya'), fipId: 'SBI-FIP', fiType: 'DEPOSIT', accType: 'SAVINGS', linkRefNumber: id('LNK-SBI-1104'), maskedAccNumber: 'XXXXXX1104', ifscCode: 'SBIN0000001', branch: 'Panampilly Nagar, Kochi', openingBalancePaise: 8200000n, currentBalancePaise: priyaSbi.closingBalancePaise, metadataJson: { accountNumber: '301000001104', micrCode: '682002001', currency: 'INR' } },
    { id: id('acc_priya_gst'), customerId: id('cust_priya'), fipId: 'GSTN-FIP', fiType: 'GST', accType: 'REGULAR', linkRefNumber: id('LNK-GSTN-7710'), maskedAccNumber: '32ABCPN5678K1Z5', ifscCode: null, branch: 'GSTN Kerala', openingBalancePaise: 0n, currentBalancePaise: 0n, metadataJson: { gstin: '32ABCPN5678K1Z5', legalName: 'NAIR CREATIVE STUDIO OPC PVT LTD', tradeName: 'Nair Studio', stateCode: '32', registrationDate: '2021-04-01', filingFrequency: 'MONTHLY' } },

    { id: id('acc_rohan_kotak'), customerId: id('cust_rohan'), fipId: 'KOTAK-FIP', fiType: 'DEPOSIT', accType: 'SAVINGS', linkRefNumber: id('LNK-KOTAK-3390'), maskedAccNumber: 'XXXXXX3390', ifscCode: 'KKBK0000001', branch: 'Kothrud, Pune', openingBalancePaise: 3200000n, currentBalancePaise: rohanKotak.closingBalancePaise, metadataJson: { accountNumber: '441000003390', micrCode: '411485002', currency: 'INR' } },
    { id: id('acc_rohan_yes'), customerId: id('cust_rohan'), fipId: 'YES-FIP', fiType: 'DEPOSIT', accType: 'SAVINGS', linkRefNumber: id('LNK-YES-5512'), maskedAccNumber: 'XXXXXX5512', ifscCode: 'YESB0000001', branch: 'Shivajinagar, Pune', openingBalancePaise: 1200000n, currentBalancePaise: rohanYes.closingBalancePaise, metadataJson: { accountNumber: '221000005512', micrCode: '411532001', currency: 'INR' } },

    { id: id('acc_meera_sbi'), customerId: id('cust_meera'), fipId: 'SBI-FIP', fiType: 'DEPOSIT', accType: 'SAVINGS', linkRefNumber: id('LNK-SBI-0001'), maskedAccNumber: 'XXXXXX0001', ifscCode: 'SBIN0000001', branch: 'Malviya Nagar, Jaipur', openingBalancePaise: 50000n, currentBalancePaise: 50000n, metadataJson: { accountNumber: '301000000001', micrCode: '302002011', currency: 'INR' } },

    { id: id('acc_vikram_sbi'), customerId: id('cust_vikram'), fipId: 'SBI-FIP', fiType: 'DEPOSIT', accType: 'SAVINGS', linkRefNumber: id('LNK-SBI-4004'), maskedAccNumber: 'XXXXXX4004', ifscCode: 'SBIN0000001', branch: 'Gomti Nagar, Lucknow', openingBalancePaise: 850000n, currentBalancePaise: vikramSbi.closingBalancePaise, metadataJson: { accountNumber: '301000004004', micrCode: '226002008', currency: 'INR' } },
    { id: id('acc_vikram_rd'), customerId: id('cust_vikram'), fipId: 'SBI-FIP', fiType: 'RECURRING_DEPOSIT', accType: 'RD', linkRefNumber: id('LNK-SBI-RD04'), maskedAccNumber: 'RD-XXXX4099', ifscCode: 'SBIN0000001', branch: 'Gomti Nagar, Lucknow', openingBalancePaise: 0n, currentBalancePaise: 2485000n, metadataJson: { monthlyInstallment: '2000.00', interestRate: '6.80', maturityDate: '2027-04-01', maturityValue: '51400.00', missedInstallments: 0 } },

    { id: id('acc_ananya_hdfc'), customerId: id('cust_ananya'), fipId: 'HDFC-FIP', fiType: 'DEPOSIT', accType: 'SAVINGS', linkRefNumber: id('LNK-HDFC-5505'), maskedAccNumber: 'XXXXXX5505', ifscCode: 'HDFC0000001', branch: 'Worli, Mumbai', openingBalancePaise: 85000000n, currentBalancePaise: ananyaHdfc.closingBalancePaise, metadataJson: { accountNumber: '501000005505', micrCode: '400240015', currency: 'INR' } },
    { id: id('acc_ananya_fd'), customerId: id('cust_ananya'), fipId: 'HDFC-FIP', fiType: 'TERM_DEPOSIT', accType: 'FIXED_DEPOSIT', linkRefNumber: id('LNK-HDFC-FD05'), maskedAccNumber: 'XXXXXX5599', ifscCode: 'HDFC0000001', branch: 'Worli, Mumbai', openingBalancePaise: 250000000n, currentBalancePaise: 268125000n, metadataJson: { interestRate: '7.50', tenureMonths: 36, maturityDate: '2028-08-29' } },
    { id: id('acc_ananya_eq'), customerId: id('cust_ananya'), fipId: 'CDSL-FIP', fiType: 'EQUITIES', accType: 'DEMAT', linkRefNumber: id('LNK-CDSL-5505'), maskedAccNumber: '12081600XXXX5505', ifscCode: null, branch: 'CDSL Central', openingBalancePaise: 0n, currentBalancePaise: 185000000n, metadataJson: { dpId: '12081600', clientId: '00985505' } },
    { id: id('acc_ananya_mf'), customerId: id('cust_ananya'), fipId: 'CAMS-MF-FIP', fiType: 'MUTUAL_FUNDS', accType: 'FOLIO', linkRefNumber: id('LNK-CAMS-5505'), maskedAccNumber: 'FOLIO-XXXX5505', ifscCode: null, branch: 'CAMS Central', openingBalancePaise: 0n, currentBalancePaise: 92000000n, metadataJson: { folioNumber: '5505837465' } },
    { id: id('acc_ananya_nps'), customerId: id('cust_ananya'), fipId: 'CAMS-NPS-FIP', fiType: 'NPS', accType: 'TIER_I', linkRefNumber: id('LNK-NPS-5505'), maskedAccNumber: 'PRAN-XXXX5505', ifscCode: null, branch: 'CAMS CRA', openingBalancePaise: 0n, currentBalancePaise: 68000000n, metadataJson: { pran: '110099885505', tier1Status: 'ACTIVE', tier2Status: 'ACTIVE', equityAssetValue: '408000.00', corporateDebtValue: '170000.00', govtSecuritiesValue: '102000.00' } },
    { id: id('acc_ananya_ins'), customerId: id('cust_ananya'), fipId: 'HDFC-LIFE-FIP', fiType: 'INSURANCE_POLICIES', accType: 'INSURANCE', linkRefNumber: id('LNK-INS-5505'), maskedAccNumber: 'POL-XXXX5505', ifscCode: null, branch: 'HDFC Life Mumbai', openingBalancePaise: 0n, currentBalancePaise: 0n, metadataJson: {} },

    { id: id('acc_karan_yes'), customerId: id('cust_karan'), fipId: 'YES-FIP', fiType: 'DEPOSIT', accType: 'SAVINGS', linkRefNumber: id('LNK-YES-6606'), maskedAccNumber: 'XXXXXX6606', ifscCode: 'YESB0000001', branch: 'Sector 18, Noida', openingBalancePaise: 450000n, currentBalancePaise: karanYes.closingBalancePaise, metadataJson: { accountNumber: '221000006606', micrCode: '110532005', currency: 'INR' } },

    { id: id('acc_suresh_sbi'), customerId: id('cust_suresh'), fipId: 'SBI-FIP', fiType: 'DEPOSIT', accType: 'SAVINGS', linkRefNumber: id('LNK-SBI-7707'), maskedAccNumber: 'XXXXXX7707', ifscCode: 'SBIN0000001', branch: 'Shivaji Nagar, Nagpur', openingBalancePaise: 32000000n, currentBalancePaise: sureshSbi.closingBalancePaise, metadataJson: { accountNumber: '301000007707', micrCode: '440002003', currency: 'INR' } },
    { id: id('acc_suresh_fd'), customerId: id('cust_suresh'), fipId: 'SBI-FIP', fiType: 'TERM_DEPOSIT', accType: 'FIXED_DEPOSIT', linkRefNumber: id('LNK-SBI-FD07'), maskedAccNumber: 'XXXXXX7799', ifscCode: 'SBIN0000001', branch: 'Shivaji Nagar, Nagpur', openingBalancePaise: 150000000n, currentBalancePaise: 162000000n, metadataJson: { interestRate: '8.00', tenureMonths: 60, seniorCitizen: true, maturityDate: '2029-12-03' } },
    { id: id('acc_suresh_ins'), customerId: id('cust_suresh'), fipId: 'HDFC-LIFE-FIP', fiType: 'INSURANCE_POLICIES', accType: 'INSURANCE', linkRefNumber: id('LNK-INS-7707'), maskedAccNumber: 'POL-XXXX7707', ifscCode: null, branch: 'HDFC Ergo Nagpur', openingBalancePaise: 0n, currentBalancePaise: 0n, metadataJson: {} },
  ];
  await db.insert(mockAccounts).values(seededAccounts);

  for (const cust of seededCustomers) {
    const custAccs = seededAccounts.filter((a) => a.customerId === cust.id);
    await indexCustomerIdentifiers(db, workspaceId, cust, custAccs);
  }

  const allTxns = [
    ...aaravHdfc.rows, ...aaravIcici.rows, ...priyaAxis.rows, ...priyaSbi.rows,
    ...rohanKotak.rows, ...rohanYes.rows, ...vikramSbi.rows, ...ananyaHdfc.rows,
    ...karanYes.rows, ...sureshSbi.rows,
  ];
  for (let i = 0; i < allTxns.length; i += 150) {
    await db.insert(mockTransactions).values(allTxns.slice(i, i + 150));
  }

  const todayStr = anchor.toISOString().slice(0, 10);
  await db.insert(mockMfHoldings).values([
    { id: id('mf_aarav_nifty50'), accountId: id('acc_aarav_mf'), amc: 'UTI Mutual Fund', registrar: 'CAMS', schemeCode: 'UTIN50DG', isin: 'INF789F01XA0', amfiCode: '120716', schemeName: 'UTI Nifty 50 Index Fund - Direct Plan - Growth', schemeCategory: 'EQUITY', closingUnits: '1850.4250', nav: '168.4200', costValuePaise: 24000000n, currentValuePaise: 31164858n, navDate: todayStr },
    { id: id('mf_aarav_elss'), accountId: id('acc_aarav_mf'), amc: 'Mirae Asset Mutual Fund', registrar: 'KFINTECH', schemeCode: 'MAELSSDG', isin: 'INF769K01DM9', amfiCode: '135781', schemeName: 'Mirae Asset ELSS Tax Saver Fund - Direct Plan - Growth', schemeCategory: 'ELSS', closingUnits: '3620.1100', nav: '47.8850', costValuePaise: 13500000n, currentValuePaise: 17335142n, navDate: todayStr },
    { id: id('mf_ananya_ppfas'), accountId: id('acc_ananya_mf'), amc: 'PPFAS Mutual Fund', registrar: 'CAMS', schemeCode: 'PPFCF-DG', isin: 'INF879O01027', amfiCode: '122639', schemeName: 'Parag Parikh Flexi Cap Fund - Direct Plan - Growth', schemeCategory: 'EQUITY', closingUnits: '10500.0000', nav: '87.6190', costValuePaise: 64000000n, currentValuePaise: 92000000n, navDate: todayStr },
  ]);

  const blueChips = [
    { symbol: 'RELIANCE', companyName: 'Reliance Industries Ltd', isin: 'INE002A01018', units: 120, avg: 245000n, ltp: 294000n },
    { symbol: 'TCS', companyName: 'Tata Consultancy Services Ltd', isin: 'INE467B01029', units: 85, avg: 352000n, ltp: 412000n },
    { symbol: 'HDFCBANK', companyName: 'HDFC Bank Ltd', isin: 'INE040A01034', units: 200, avg: 151000n, ltp: 172500n },
    { symbol: 'INFY', companyName: 'Infosys Ltd', isin: 'INE009A01021', units: 150, avg: 142000n, ltp: 186000n },
    { symbol: 'ICICIBANK', companyName: 'ICICI Bank Ltd', isin: 'INE090A01021', units: 220, avg: 98000n, ltp: 128000n },
    { symbol: 'ITC', companyName: 'ITC Ltd', isin: 'INE154A01025', units: 400, avg: 38500n, ltp: 47200n },
    { symbol: 'LT', companyName: 'Larsen & Toubro Ltd', isin: 'INE018A01030', units: 45, avg: 310000n, ltp: 365000n },
    { symbol: 'BHARTIARTL', companyName: 'Bharti Airtel Ltd', isin: 'INE397D01024', units: 110, avg: 112000n, ltp: 158000n },
  ];

  await db.insert(mockEquityHoldings).values([
    ...blueChips.slice(0, 3).map((s, idx) => ({
      id: id(`eq_aarav_${idx}`), accountId: id('acc_aarav_eq'), symbol: s.symbol, companyName: s.companyName, isin: s.isin, exchange: 'NSE',
      units: Math.floor(s.units / 4), avgBuyPricePaise: s.avg, ltpPaise: s.ltp, currentValuePaise: BigInt(Math.floor(s.units / 4)) * s.ltp,
    })),
    ...blueChips.map((s, idx) => ({
      id: id(`eq_ananya_${idx}`), accountId: id('acc_ananya_eq'), symbol: s.symbol, companyName: s.companyName, isin: s.isin, exchange: 'NSE',
      units: s.units, avgBuyPricePaise: s.avg, ltpPaise: s.ltp, currentValuePaise: BigInt(s.units) * s.ltp,
    })),
  ]);

  await db.insert(mockEquityTxns).values([
    { id: id('eqt_ananya_1'), accountId: id('acc_ananya_eq'), orderId: 'ORD-NSE-9001', symbol: 'RELIANCE', isin: 'INE002A01018', exchange: 'NSE', txnType: 'BUY', units: 120, pricePaise: 245000n, brokeragePaise: 2000n, sttPaise: 29400n, txnTimestamp: dateAtMonthDay(anchor, 8, 12, 11, 15) },
    { id: id('eqt_ananya_2'), accountId: id('acc_ananya_eq'), orderId: 'ORD-NSE-9002', symbol: 'TCS', isin: 'INE467B01029', exchange: 'NSE', txnType: 'SELL', units: 20, pricePaise: 405000n, brokeragePaise: 2000n, sttPaise: 8100n, txnTimestamp: dateAtMonthDay(anchor, 3, 19, 14, 30) },
    { id: id('eqt_ananya_3'), accountId: id('acc_ananya_eq'), orderId: 'DIV-NSE-9003', symbol: 'ITC', isin: 'INE154A01025', exchange: 'NSE', txnType: 'DIVIDEND', units: 400, pricePaise: 750n, brokeragePaise: 0n, sttPaise: 0n, txnTimestamp: dateAtMonthDay(anchor, 2, 5, 10, 0) },
    { id: id('eqt_aarav_1'), accountId: id('acc_aarav_eq'), orderId: 'ORD-NSE-4821', symbol: 'HDFCBANK', isin: 'INE040A01034', exchange: 'NSE', txnType: 'BUY', units: 50, pricePaise: 151000n, brokeragePaise: 2000n, sttPaise: 7550n, txnTimestamp: dateAtMonthDay(anchor, 5, 14, 10, 45) },
  ]);

  const gstRows = [];
  for (let m = 11; m >= 0; m--) {
    const d = dateAtMonthDay(anchor, m, 11, 12, 0);
    const period = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const taxable = BigInt((95 + (m % 5) * 15) * 100000);
    const igst = (taxable * 18n) / 100n;
    const late = m === 4;
    const g1Filing = dateAtMonthDay(anchor, m, late ? 15 : 10, 16, 0).toISOString().slice(0, 10);
    const g1Due = dateAtMonthDay(anchor, m, 11, 23, 59).toISOString().slice(0, 10);
    const g3Filing = dateAtMonthDay(anchor, m, late ? 24 : 19, 17, 0).toISOString().slice(0, 10);
    const g3Due = dateAtMonthDay(anchor, m, 20, 23, 59).toISOString().slice(0, 10);

    gstRows.push(
      {
        id: id(`gst1_${m}`), accountId: id('acc_priya_gst'), returnType: 'GSTR1', returnPeriod: period, filingDate: g1Filing, dueDate: g1Due, filedOnTime: !late,
        taxableValuePaise: taxable, igstPaise: igst, cgstPaise: 0n, sgstPaise: 0n, itcClaimedPaise: 0n,
        payloadJson: { b2bInvoices: 4 + (m % 3), buyerGstins: ['29ABCDE1234F1Z5', '27AAACR5055K1Z7'] },
      },
      {
        id: id(`gst3b_${m}`), accountId: id('acc_priya_gst'), returnType: 'GSTR3B', returnPeriod: period, filingDate: g3Filing, dueDate: g3Due, filedOnTime: !late,
        taxableValuePaise: taxable, igstPaise: igst, cgstPaise: 0n, sgstPaise: 0n, itcClaimedPaise: 261000n,
        payloadJson: { cashLedgerPaidPaise: Number(igst - 261000n) },
      },
    );
  }
  await db.insert(mockGstReturns).values(gstRows);

  await db.insert(mockInsurancePolicies).values([
    { id: id('ins_ananya_life'), accountId: id('acc_ananya_ins'), policyNumber: 'HDFCLIFE-TERM-55051', insurerName: 'HDFC Life Insurance', policyType: 'TERM_LIFE', sumAssuredPaise: 500000000n, annualPremiumPaise: 4200000n, renewalDate: '2027-08-29', nomineeName: 'Rohan Singhania', taxSection: '80C' },
    { id: id('ins_ananya_health'), accountId: id('acc_ananya_ins'), policyNumber: 'HDFCERGO-MED-55052', insurerName: 'HDFC ERGO Health', policyType: 'HEALTH', sumAssuredPaise: 250000000n, annualPremiumPaise: 3450000n, renewalDate: '2027-03-15', nomineeName: 'Rohan Singhania', taxSection: '80D' },
    { id: id('ins_suresh_health'), accountId: id('acc_suresh_ins'), policyNumber: 'HDFCERGO-SNR-77071', insurerName: 'HDFC ERGO Senior Care', policyType: 'HEALTH', sumAssuredPaise: 100000000n, annualPremiumPaise: 4850000n, renewalDate: '2027-01-10', nomineeName: 'Meena Kulkarni', taxSection: '80D' },
  ]);
}

export async function seedDatabase(db: AppDatabase, port = Number(process.env.PORT || 4000)): Promise<void> {
  // 1. System RSA-2048 Keypair
  const existingKey = await db.select().from(systemKeys).where(eq(systemKeys.kid, DEFAULT_KID)).limit(1);
  if (existingKey.length === 0) {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    const josePub = await importSPKI(publicKey, 'RS256');
    const jwk = await exportJWK(josePub);
    await db
      .insert(systemKeys)
      .values({
        kid: DEFAULT_KID,
        alg: 'RS256',
        publicJwk: { ...jwk, kid: DEFAULT_KID, alg: 'RS256', use: 'sig' },
        privatePem: privateKey,
      })
      .onConflictDoNothing();
  }

  // 2. Default Workspace
  await db
    .insert(workspaces)
    .values({
      id: DEFAULT_WORKSPACE_ID,
      name: 'Trestle Default Sandbox',
      description: 'Built-in default workspace',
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

  // 3. 11 Mock FIPs
  const fips = [
    { id: 'HDFC-FIP', name: 'HDFC Bank Ltd.', fipType: 'BANK', status: 'ONLINE', simulatedLatencyMs: 350 },
    { id: 'SBI-FIP', name: 'State Bank of India', fipType: 'BANK', status: 'ONLINE', simulatedLatencyMs: 450 },
    { id: 'ICICI-FIP', name: 'ICICI Bank Ltd.', fipType: 'BANK', status: 'ONLINE', simulatedLatencyMs: 300 },
    { id: 'KOTAK-FIP', name: 'Kotak Mahindra Bank', fipType: 'BANK', status: 'ONLINE', simulatedLatencyMs: 380 },
    { id: 'AXIS-FIP', name: 'Axis Bank Ltd.', fipType: 'BANK', status: 'ONLINE', simulatedLatencyMs: 360 },
    { id: 'YES-FIP', name: 'Yes Bank Ltd.', fipType: 'BANK', status: 'ONLINE', simulatedLatencyMs: 420 },
    { id: 'CAMS-MF-FIP', name: 'CAMS Mutual Fund Central', fipType: 'MUTUAL_FUNDS', status: 'ONLINE', simulatedLatencyMs: 500 },
    { id: 'CDSL-FIP', name: 'CDSL Depository (Equities)', fipType: 'EQUITIES', status: 'ONLINE', simulatedLatencyMs: 350 },
    { id: 'CAMS-NPS-FIP', name: 'CAMS CRA (NPS)', fipType: 'NPS', status: 'ONLINE', simulatedLatencyMs: 400 },
    { id: 'GSTN-FIP', name: 'GST Network (GSTR-1/3B)', fipType: 'GST', status: 'ONLINE', simulatedLatencyMs: 450 },
    { id: 'HDFC-LIFE-FIP', name: 'HDFC Life & Health Insurance', fipType: 'INSURANCE', status: 'ONLINE', simulatedLatencyMs: 380 },
  ];
  for (const fip of fips) {
    await db.insert(fipInstitutions).values(fip).onConflictDoNothing();
  }

  // 4. Default Workspace Personas
  await seedPersonasForWorkspace(db, DEFAULT_WORKSPACE_ID);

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
    ifscRows.push({ ifscCode: `OPEN${num}`, bankName: 'Trestle Sandbox Bank', branch: `Virtual Branch ${i}`, city: 'Bengaluru', state: 'Karnataka', micr: `560999${String(i).padStart(3, '0')}` });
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

export async function resetWorkspaceData(db: AppDatabase, workspaceId: string): Promise<void> {
  await db.delete(worldCausalEvents).where(eq(worldCausalEvents.workspaceId, workspaceId));
  await db.delete(clearingTransfers).where(eq(clearingTransfers.workspaceId, workspaceId));
  await db.delete(entityIdentifiers).where(eq(entityIdentifiers.workspaceId, workspaceId));
  await db.delete(bureauPullLogs).where(eq(bureauPullLogs.workspaceId, workspaceId));
  await db.delete(bureauProfiles).where(eq(bureauProfiles.workspaceId, workspaceId));
  await db.delete(enachPresentments).where(eq(enachPresentments.workspaceId, workspaceId));
  await db.delete(enachMandates).where(eq(enachMandates.workspaceId, workspaceId));
  await db.delete(payouts).where(eq(payouts.workspaceId, workspaceId));
  await db.delete(payoutFundAccounts).where(eq(payoutFundAccounts.workspaceId, workspaceId));
  await db.delete(payoutContacts).where(eq(payoutContacts.workspaceId, workspaceId));
  await db.delete(payoutTreasuryAccounts).where(eq(payoutTreasuryAccounts.workspaceId, workspaceId));
  await db.delete(upiRefunds).where(eq(upiRefunds.workspaceId, workspaceId));
  await db.delete(upiCollects).where(eq(upiCollects.workspaceId, workspaceId));
  await db.delete(digilockerRequests).where(eq(digilockerRequests.workspaceId, workspaceId));
  await db.delete(reversePennyDrops).where(eq(reversePennyDrops.workspaceId, workspaceId));
  await db.delete(apiRequestLogs).where(eq(apiRequestLogs.workspaceId, workspaceId));
  await db.delete(webhookSinkMessages).where(eq(webhookSinkMessages.workspaceId, workspaceId));
  await db.delete(webhookDeliveries).where(eq(webhookDeliveries.workspaceId, workspaceId));
  await db.delete(bbpsBills).where(eq(bbpsBills.workspaceId, workspaceId));
  await db.delete(esignRequests).where(eq(esignRequests.workspaceId, workspaceId));
  await db.delete(upiMandates).where(eq(upiMandates.workspaceId, workspaceId));
  await db.delete(upiPayments).where(eq(upiPayments.workspaceId, workspaceId));
  await db.delete(upiQrs).where(eq(upiQrs.workspaceId, workspaceId));
  await db.delete(fiSessions).where(eq(fiSessions.workspaceId, workspaceId));
  await db.delete(consents).where(eq(consents.workspaceId, workspaceId));
  await db.delete(mockCustomers).where(eq(mockCustomers.workspaceId, workspaceId));
  await db.delete(idempotencyKeys).where(eq(idempotencyKeys.workspaceId, workspaceId));
  await db.delete(authTokens).where(eq(authTokens.workspaceId, workspaceId));

  // Delete project-scoped eSign PDFs on disk
  const esignWsDir = path.resolve(process.env.ESIGN_DIR || './data/esign', workspaceId);
  if (fs.existsSync(esignWsDir)) {
    fs.rmSync(esignWsDir, { recursive: true, force: true });
  }

  // Restore workspace simulation defaults
  await db
    .update(workspaces)
    .set({
      cryptoMode: 'PLAIN_SANDBOX',
      qrScanMode: 'STANDARD_UPI',
      latencyMs: 0,
      chaosRate: '0',
      fastForwardPreDebit: true,
      updatedAt: new Date(),
    })
    .where(eq(workspaces.id, workspaceId));

  await seedPersonasForWorkspace(db, workspaceId);
}

export async function resetAllAndReseed(conn: DbConnection, port?: number): Promise<void> {
  await conn.execRawSql(`
    TRUNCATE TABLE
      world_causal_events, clearing_transfers, entity_identifiers,
      bureau_pull_logs, bureau_profiles, enach_presentments, enach_mandates,
      payouts, payout_fund_accounts, payout_contacts, payout_treasury_accounts,
      upi_refunds, upi_collects, digilocker_requests, reverse_penny_drops,
      api_request_logs, webhook_sink_messages, webhook_deliveries, bbps_bills,
      esign_requests, upi_mandate_executions, upi_mandates, upi_payments, upi_qrs,
      fi_sessions, consents, mock_insurance_policies, mock_gst_returns,
      mock_equity_txns, mock_equity_holdings, mock_mf_holdings, mock_transactions,
      mock_accounts, mock_customers, idempotency_keys, auth_tokens, workspaces,
      fip_institutions, system_keys
    CASCADE;
  `);
  await seedDatabase(conn.db, port);
}
