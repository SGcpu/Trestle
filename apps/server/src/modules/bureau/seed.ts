import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { AppDatabase } from '../../db/client.js';
import { bureauProfiles } from '../../db/schema.js';

export interface DpdEntry {
  month: string; // YYYY-MM
  dpd: string; // '000' | '030' | '060' | '090' | '120+'
}

export interface BureauTradeline {
  accountId: string;
  institution: string;
  accountType: 'HOME_LOAN' | 'PERSONAL_LOAN' | 'BUSINESS_LOAN' | 'AUTO_LOAN' | 'CONSUMER_LOAN' | 'CREDIT_CARD';
  ownership: 'INDIVIDUAL' | 'JOINT' | 'AUTHORIZED_USER';
  openDate: string;
  closedDate: string | null;
  status: 'ACTIVE' | 'CLOSED';
  sanctionedAmountPaise: string;
  currentBalancePaise: string;
  overdueAmountPaise: string;
  emiAmountPaise: string;
  creditLimitPaise: string;
  dpdHistory36m: DpdEntry[];
}

export interface BureauEnquiry {
  date: string;
  institution: string;
  purpose: string;
  amountPaise: string;
}

export function computeScoreBand(score: number): string {
  if (score === -1) return 'NTC';
  if (score >= 800) return 'SUPER_PRIME';
  if (score >= 720) return 'PRIME';
  if (score >= 610) return 'NEAR_PRIME';
  return 'SUBPRIME';
}

function build36mGrid(overrides: Record<number, string> = {}, monthsCount = 36): DpdEntry[] {
  const now = new Date();
  const entries: DpdEntry[] = [];
  for (let i = monthsCount - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const ym = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    entries.push({
      month: ym,
      dpd: overrides[i] ?? '000',
    });
  }
  return entries;
}

function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}

export function computeDerivedAttributes(
  tradelines: BureauTradeline[],
  enquiries: BureauEnquiry[],
) {
  const now = new Date();
  let earliestOpenMs = now.getTime();
  let totalActiveAccounts = 0;
  let totalSanctioned = 0n;
  let totalCurrent = 0n;
  let totalOverdue = 0n;
  let ccLimit = 0n;
  let ccBalance = 0n;
  let maxDpd12 = 0;
  let maxDpd36 = 0;

  for (const tl of tradelines) {
    const openMs = Date.parse(tl.openDate);
    if (!Number.isNaN(openMs) && openMs < earliestOpenMs) {
      earliestOpenMs = openMs;
    }
    if (tl.status === 'ACTIVE') {
      totalActiveAccounts++;
      totalSanctioned += BigInt(tl.sanctionedAmountPaise || '0');
      totalCurrent += BigInt(tl.currentBalancePaise || '0');
      totalOverdue += BigInt(tl.overdueAmountPaise || '0');
      if (tl.accountType === 'CREDIT_CARD') {
        ccLimit += BigInt(tl.creditLimitPaise || '0');
        ccBalance += BigInt(tl.currentBalancePaise || '0');
      }
    }
    const grid = tl.dpdHistory36m || [];
    const last12 = grid.slice(-12);
    for (const e of grid) {
      const n = e.dpd === '120+' ? 120 : Number.parseInt(e.dpd, 10) || 0;
      if (n > maxDpd36) maxDpd36 = n;
    }
    for (const e of last12) {
      const n = e.dpd === '120+' ? 120 : Number.parseInt(e.dpd, 10) || 0;
      if (n > maxDpd12) maxDpd12 = n;
    }
  }

  const creditVintageMonths =
    tradelines.length === 0
      ? 0
      : Math.max(1, Math.round((now.getTime() - earliestOpenMs) / (30.4375 * 86_400_000)));

  const creditCardUtilizationPct =
    ccLimit > 0n ? Math.round(Number((ccBalance * 10000n) / ccLimit) / 100) : 0;

  const cutoff30 = Date.now() - 30 * 86_400_000;
  const cutoff90 = Date.now() - 90 * 86_400_000;
  let enquiriesLast30Days = 0;
  let enquiriesLast90Days = 0;
  for (const enq of enquiries) {
    const ms = Date.parse(enq.date);
    if (!Number.isNaN(ms)) {
      if (ms >= cutoff30) enquiriesLast30Days++;
      if (ms >= cutoff90) enquiriesLast90Days++;
    }
  }

  return {
    creditVintageMonths,
    totalActiveAccounts,
    totalSanctionedPaise: totalSanctioned.toString(),
    totalCurrentBalancePaise: totalCurrent.toString(),
    totalOverduePaise: totalOverdue.toString(),
    creditCardUtilizationPct,
    maxDpdLast12Months: maxDpd12,
    maxDpdLast36Months: maxDpd36,
    enquiriesLast30Days,
    enquiriesLast90Days,
  };
}

export function computeScoreFactors(
  score: number,
  derived: ReturnType<typeof computeDerivedAttributes>,
): string[] {
  if (score === -1) {
    return ['Insufficient credit history (New-to-Credit / Thin File)'];
  }
  const factors: string[] = [];
  if (derived.maxDpdLast12Months >= 60) {
    factors.push(`Recent ${derived.maxDpdLast12Months}+ DPD delinquency in last 12 months`);
  } else if (derived.maxDpdLast36Months > 0) {
    factors.push(`Historical ${derived.maxDpdLast36Months} DPD observed within 36 months`);
  } else {
    factors.push('Consistent 000 DPD repayment history across tradelines');
  }
  if (derived.creditCardUtilizationPct >= 75) {
    factors.push(`High credit card utilization (${derived.creditCardUtilizationPct}%)`);
  } else if (derived.creditCardUtilizationPct > 0) {
    factors.push(`Healthy revolving credit utilization (${derived.creditCardUtilizationPct}%)`);
  }
  if (derived.enquiriesLast30Days >= 5) {
    factors.push(`High-velocity credit enquiries (${derived.enquiriesLast30Days} in last 30 days)`);
  } else if (derived.enquiriesLast90Days >= 4) {
    factors.push(`Elevated recent enquiries (${derived.enquiriesLast90Days} in last 90 days)`);
  }
  if (derived.creditVintageMonths >= 60) {
    factors.push(`Strong credit vintage (${Math.floor(derived.creditVintageMonths / 12)}+ years)`);
  }
  return factors;
}

export function generateDeterministicBureauProfile(pan: string, fullName?: string) {
  const upper = pan.toUpperCase();
  if (upper.includes('0000')) {
    return {
      pan: upper,
      fullName: fullName || 'Sandbox NTC Applicant',
      score: -1,
      scoreBand: 'NTC',
      tradelines: [] as BureauTradeline[],
      enquiries: [] as BureauEnquiry[],
    };
  }
  if (upper.includes('5555')) {
    const tl: BureauTradeline = {
      accountId: 'TL-5555-PL1',
      institution: 'AXIS BANK',
      accountType: 'PERSONAL_LOAN',
      ownership: 'INDIVIDUAL',
      openDate: '2024-02-01',
      closedDate: null,
      status: 'ACTIVE',
      sanctionedAmountPaise: '30000000',
      currentBalancePaise: '24000000',
      overdueAmountPaise: '4500000',
      emiAmountPaise: '1150000',
      creditLimitPaise: '0',
      dpdHistory36m: build36mGrid({ 1: '090', 2: '060', 3: '030' }, 24),
    };
    return {
      pan: upper,
      fullName: fullName || 'Sandbox High-Risk Applicant',
      score: 540,
      scoreBand: 'SUBPRIME',
      tradelines: [tl],
      enquiries: [
        { date: daysAgoIso(10), institution: 'BAJAJ FINANCE', purpose: 'PERSONAL_LOAN', amountPaise: '20000000' },
      ],
    };
  }

  const hash = crypto.createHash('sha256').update(upper).digest();
  const score = 620 + (hash[0] % 210); // 620..829
  const tl: BureauTradeline = {
    accountId: `TL-${upper.slice(0, 5)}-01`,
    institution: 'HDFC BANK',
    accountType: 'CREDIT_CARD',
    ownership: 'INDIVIDUAL',
    openDate: '2022-05-10',
    closedDate: null,
    status: 'ACTIVE',
    sanctionedAmountPaise: '20000000',
    currentBalancePaise: String((hash[1] % 50) * 100000),
    overdueAmountPaise: '0',
    emiAmountPaise: '0',
    creditLimitPaise: '20000000',
    dpdHistory36m: build36mGrid({}, 36),
  };
  return {
    pan: upper,
    fullName: fullName || `Applicant ${upper}`,
    score,
    scoreBand: computeScoreBand(score),
    tradelines: [tl],
    enquiries: [],
  };
}

export async function seedBureauProfilesForWorkspace(
  db: AppDatabase,
  workspaceId: string,
): Promise<void> {
  const existing = await db
    .select({ id: bureauProfiles.id })
    .from(bureauProfiles)
    .where(eq(bureauProfiles.workspaceId, workspaceId))
    .limit(1);

  if (existing.length > 0) return;

  const p = workspaceId === 'dev_sandbox_01' ? '' : `${workspaceId}_`;
  const id = (s: string) => `${p}${s}`;

  const profiles: Array<{
    id: string;
    workspaceId: string;
    pan: string;
    vua: string;
    fullName: string;
    score: number;
    scoreBand: string;
    tradelinesJson: Array<Record<string, unknown>>;
    enquiriesJson: Array<Record<string, unknown>>;
  }> = [
    // 1. Aarav Deshmukh — 782 PRIME
    {
      id: id('bprof_aarav'),
      workspaceId,
      pan: 'ABCPD1234E',
      vua: '9876543210@openaa',
      fullName: 'Aarav Deshmukh',
      score: 782,
      scoreBand: 'PRIME',
      tradelinesJson: [
        {
          accountId: 'TL-AARAV-HL1',
          institution: 'HDFC BANK',
          accountType: 'HOME_LOAN',
          ownership: 'INDIVIDUAL',
          openDate: '2022-04-01',
          closedDate: null,
          status: 'ACTIVE',
          sanctionedAmountPaise: '420000000', // ₹42L
          currentBalancePaise: '365000000',
          overdueAmountPaise: '0',
          emiAmountPaise: '2800000', // ₹28k
          creditLimitPaise: '0',
          dpdHistory36m: build36mGrid({}, 36),
        },
        {
          accountId: 'TL-AARAV-CC1',
          institution: 'ICICI BANK',
          accountType: 'CREDIT_CARD',
          ownership: 'INDIVIDUAL',
          openDate: '2021-08-15',
          closedDate: null,
          status: 'ACTIVE',
          sanctionedAmountPaise: '30000000',
          currentBalancePaise: '4200000', // 14% of ₹3L
          overdueAmountPaise: '0',
          emiAmountPaise: '0',
          creditLimitPaise: '30000000', // ₹3L
          dpdHistory36m: build36mGrid({}, 36),
        },
        {
          accountId: 'TL-AARAV-AL1',
          institution: 'KOTAK MAHINDRA BANK',
          accountType: 'AUTO_LOAN',
          ownership: 'INDIVIDUAL',
          openDate: '2019-01-10',
          closedDate: '2023-01-10',
          status: 'CLOSED',
          sanctionedAmountPaise: '85000000',
          currentBalancePaise: '0',
          overdueAmountPaise: '0',
          emiAmountPaise: '0',
          creditLimitPaise: '0',
          dpdHistory36m: build36mGrid({}, 36),
        },
      ],
      enquiriesJson: [
        { date: daysAgoIso(45), institution: 'HDFC BANK', purpose: 'CREDIT_CARD', amountPaise: '50000000' },
      ],
    },
    // 2. Priya Nair — 744 PRIME
    {
      id: id('bprof_priya'),
      workspaceId,
      pan: 'ABCPN5678K',
      vua: '9876500001@openaa',
      fullName: 'Priya Nair',
      score: 744,
      scoreBand: 'PRIME',
      tradelinesJson: [
        {
          accountId: 'TL-PRIYA-BL1',
          institution: 'AXIS BANK',
          accountType: 'BUSINESS_LOAN',
          ownership: 'INDIVIDUAL',
          openDate: '2023-03-01',
          closedDate: null,
          status: 'ACTIVE',
          sanctionedAmountPaise: '120000000', // ₹12L
          currentBalancePaise: '78000000',
          overdueAmountPaise: '0',
          emiAmountPaise: '3200000',
          creditLimitPaise: '0',
          dpdHistory36m: build36mGrid({ 14: '030' }, 36),
        },
        {
          accountId: 'TL-PRIYA-CC1',
          institution: 'STATE BANK OF INDIA',
          accountType: 'CREDIT_CARD',
          ownership: 'INDIVIDUAL',
          openDate: '2021-11-20',
          closedDate: null,
          status: 'ACTIVE',
          sanctionedAmountPaise: '50000000',
          currentBalancePaise: '15500000', // 31% of ₹5L
          overdueAmountPaise: '0',
          emiAmountPaise: '0',
          creditLimitPaise: '50000000',
          dpdHistory36m: build36mGrid({}, 36),
        },
      ],
      enquiriesJson: [
        { date: daysAgoIso(25), institution: 'AXIS BANK', purpose: 'BUSINESS_LOAN', amountPaise: '100000000' },
        { date: daysAgoIso(70), institution: 'IDFC FIRST BANK', purpose: 'OVERDRAFT', amountPaise: '50000000' },
      ],
    },
    // 3. Rohan Kulkarni — 595 SUBPRIME
    {
      id: id('bprof_rohan'),
      workspaceId,
      pan: 'ABCPK9012M',
      vua: '9876500002@openaa',
      fullName: 'Rohan Kulkarni',
      score: 595,
      scoreBand: 'SUBPRIME',
      tradelinesJson: [
        {
          accountId: 'TL-ROHAN-PL1',
          institution: 'BAJAJ FINANCE',
          accountType: 'PERSONAL_LOAN',
          ownership: 'INDIVIDUAL',
          openDate: '2024-01-15',
          closedDate: null,
          status: 'ACTIVE',
          sanctionedAmountPaise: '50000000',
          currentBalancePaise: '43000000',
          overdueAmountPaise: '3600000',
          emiAmountPaise: '1800000',
          creditLimitPaise: '0',
          dpdHistory36m: build36mGrid({ 1: '090', 2: '060', 3: '030' }, 30),
        },
        {
          accountId: 'TL-ROHAN-PL2',
          institution: 'KOTAK MAHINDRA BANK',
          accountType: 'PERSONAL_LOAN',
          ownership: 'INDIVIDUAL',
          openDate: '2024-06-01',
          closedDate: null,
          status: 'ACTIVE',
          sanctionedAmountPaise: '30000000',
          currentBalancePaise: '27500000',
          overdueAmountPaise: '1200000',
          emiAmountPaise: '1200000',
          creditLimitPaise: '0',
          dpdHistory36m: build36mGrid({ 0: '060', 1: '030', 4: '030' }, 24),
        },
        {
          accountId: 'TL-ROHAN-CD1',
          institution: 'IDFC FIRST BANK',
          accountType: 'CONSUMER_LOAN',
          ownership: 'INDIVIDUAL',
          openDate: '2025-02-01',
          closedDate: null,
          status: 'ACTIVE',
          sanctionedAmountPaise: '8000000',
          currentBalancePaise: '4500000',
          overdueAmountPaise: '0',
          emiAmountPaise: '450000',
          creditLimitPaise: '0',
          dpdHistory36m: build36mGrid({ 2: '030' }, 18),
        },
        {
          accountId: 'TL-ROHAN-CC1',
          institution: 'YES BANK',
          accountType: 'CREDIT_CARD',
          ownership: 'INDIVIDUAL',
          openDate: '2022-09-01',
          closedDate: null,
          status: 'ACTIVE',
          sanctionedAmountPaise: '15000000',
          currentBalancePaise: '13200000', // 88%
          overdueAmountPaise: '1500000',
          emiAmountPaise: '0',
          creditLimitPaise: '15000000',
          dpdHistory36m: build36mGrid({ 0: '030', 1: '030' }, 36),
        },
        {
          accountId: 'TL-ROHAN-CC2',
          institution: 'RBL BANK',
          accountType: 'CREDIT_CARD',
          ownership: 'INDIVIDUAL',
          openDate: '2023-05-01',
          closedDate: null,
          status: 'ACTIVE',
          sanctionedAmountPaise: '10000000',
          currentBalancePaise: '8800000', // 88%
          overdueAmountPaise: '0',
          emiAmountPaise: '0',
          creditLimitPaise: '10000000',
          dpdHistory36m: build36mGrid({ 3: '060', 4: '030' }, 36),
        },
      ],
      enquiriesJson: [
        { date: daysAgoIso(5), institution: 'TATA CAPITAL', purpose: 'PERSONAL_LOAN', amountPaise: '30000000' },
        { date: daysAgoIso(12), institution: 'FULLERTON INDIA', purpose: 'PERSONAL_LOAN', amountPaise: '25000000' },
        { date: daysAgoIso(21), institution: 'HDFC BANK', purpose: 'PERSONAL_LOAN', amountPaise: '40000000' },
        { date: daysAgoIso(35), institution: 'INDUSIND BANK', purpose: 'CREDIT_CARD', amountPaise: '10000000' },
        { date: daysAgoIso(52), institution: 'PIRAMAL FINANCE', purpose: 'PERSONAL_LOAN', amountPaise: '20000000' },
        { date: daysAgoIso(68), institution: 'KREDITBEE', purpose: 'PERSONAL_LOAN', amountPaise: '5000000' },
        { date: daysAgoIso(84), institution: 'MONEYVIEW', purpose: 'PERSONAL_LOAN', amountPaise: '10000000' },
      ],
    },
    // 4. Meera Joshi — -1 NTC
    {
      id: id('bprof_meera'),
      workspaceId,
      pan: 'ABCPJ3456P',
      vua: '9876500003@openaa',
      fullName: 'Meera Joshi',
      score: -1,
      scoreBand: 'NTC',
      tradelinesJson: [],
      enquiriesJson: [],
    },
    // 5. Vikram Yadav — -1 NTC (Thin File)
    {
      id: id('bprof_vikram'),
      workspaceId,
      pan: 'ABCPY7812R',
      vua: '9876500004@openaa',
      fullName: 'Vikram Yadav',
      score: -1,
      scoreBand: 'NTC',
      tradelinesJson: [],
      enquiriesJson: [
        { date: daysAgoIso(18), institution: 'SIMPL BNPL', purpose: 'BNPL_CREDIT_LINE', amountPaise: '1500000' },
      ],
    },
    // 6. Ananya Singhania — 818 SUPER_PRIME
    {
      id: id('bprof_ananya'),
      workspaceId,
      pan: 'ABCPS4411L',
      vua: '9876500005@openaa',
      fullName: 'Ananya Singhania',
      score: 818,
      scoreBand: 'SUPER_PRIME',
      tradelinesJson: [
        {
          accountId: 'TL-ANANYA-HL1',
          institution: 'HDFC BANK',
          accountType: 'HOME_LOAN',
          ownership: 'INDIVIDUAL',
          openDate: '2016-06-01',
          closedDate: '2024-06-01',
          status: 'CLOSED',
          sanctionedAmountPaise: '1800000000',
          currentBalancePaise: '0',
          overdueAmountPaise: '0',
          emiAmountPaise: '0',
          creditLimitPaise: '0',
          dpdHistory36m: build36mGrid({}, 36),
        },
        {
          accountId: 'TL-ANANYA-CC1',
          institution: 'HDFC BANK INFINIA',
          accountType: 'CREDIT_CARD',
          ownership: 'INDIVIDUAL',
          openDate: '2018-02-01',
          closedDate: null,
          status: 'ACTIVE',
          sanctionedAmountPaise: '100000000',
          currentBalancePaise: '6000000',
          overdueAmountPaise: '0',
          emiAmountPaise: '0',
          creditLimitPaise: '100000000', // ₹10L
          dpdHistory36m: build36mGrid({}, 36),
        },
        {
          accountId: 'TL-ANANYA-CC2',
          institution: 'AMEX PLATINUM',
          accountType: 'CREDIT_CARD',
          ownership: 'INDIVIDUAL',
          openDate: '2020-09-01',
          closedDate: null,
          status: 'ACTIVE',
          sanctionedAmountPaise: '50000000',
          currentBalancePaise: '3000000', // total ₹90k / ₹15L = 6%
          overdueAmountPaise: '0',
          emiAmountPaise: '0',
          creditLimitPaise: '50000000', // ₹5L
          dpdHistory36m: build36mGrid({}, 36),
        },
      ],
      enquiriesJson: [],
    },
    // 7. Karan Verma — 612 NEAR_PRIME (11 high-velocity enquiries in 30d)
    {
      id: id('bprof_karan'),
      workspaceId,
      pan: 'ABCPV2299Q',
      vua: '9876500006@openaa',
      fullName: 'Karan Verma',
      score: 612,
      scoreBand: 'NEAR_PRIME',
      tradelinesJson: [
        {
          accountId: 'TL-KARAN-CL1',
          institution: 'BAJAJ FINANCE',
          accountType: 'CONSUMER_LOAN',
          ownership: 'INDIVIDUAL',
          openDate: '2025-04-01',
          closedDate: null,
          status: 'ACTIVE',
          sanctionedAmountPaise: '6000000',
          currentBalancePaise: '4200000',
          overdueAmountPaise: '0',
          emiAmountPaise: '500000',
          creditLimitPaise: '0',
          dpdHistory36m: build36mGrid({ 1: '030' }, 18),
        },
      ],
      enquiriesJson: [
        { date: daysAgoIso(2), institution: 'LENDER A', purpose: 'PERSONAL_LOAN', amountPaise: '50000000' },
        { date: daysAgoIso(4), institution: 'LENDER B', purpose: 'PERSONAL_LOAN', amountPaise: '50000000' },
        { date: daysAgoIso(6), institution: 'LENDER C', purpose: 'CREDIT_CARD', amountPaise: '20000000' },
        { date: daysAgoIso(9), institution: 'LENDER D', purpose: 'PERSONAL_LOAN', amountPaise: '30000000' },
        { date: daysAgoIso(11), institution: 'LENDER E', purpose: 'PERSONAL_LOAN', amountPaise: '40000000' },
        { date: daysAgoIso(14), institution: 'LENDER F', purpose: 'CONSUMER_LOAN', amountPaise: '15000000' },
        { date: daysAgoIso(17), institution: 'LENDER G', purpose: 'PERSONAL_LOAN', amountPaise: '25000000' },
        { date: daysAgoIso(20), institution: 'LENDER H', purpose: 'CREDIT_CARD', amountPaise: '10000000' },
        { date: daysAgoIso(23), institution: 'LENDER I', purpose: 'PERSONAL_LOAN', amountPaise: '35000000' },
        { date: daysAgoIso(26), institution: 'LENDER A', purpose: 'PERSONAL_LOAN', amountPaise: '50000000' },
        { date: daysAgoIso(28), institution: 'LENDER B', purpose: 'PERSONAL_LOAN', amountPaise: '50000000' },
      ],
    },
    // 8. Suresh Kulkarni — 765 PRIME (14-year vintage)
    {
      id: id('bprof_suresh'),
      workspaceId,
      pan: 'ABCPK1122N',
      vua: '9876500007@openaa',
      fullName: 'Suresh Kulkarni',
      score: 765,
      scoreBand: 'PRIME',
      tradelinesJson: [
        {
          accountId: 'TL-SURESH-HL1',
          institution: 'STATE BANK OF INDIA',
          accountType: 'HOME_LOAN',
          ownership: 'INDIVIDUAL',
          openDate: '2012-07-01',
          closedDate: '2022-07-01',
          status: 'CLOSED',
          sanctionedAmountPaise: '350000000',
          currentBalancePaise: '0',
          overdueAmountPaise: '0',
          emiAmountPaise: '0',
          creditLimitPaise: '0',
          dpdHistory36m: build36mGrid({}, 36),
        },
        {
          accountId: 'TL-SURESH-AL1',
          institution: 'HDFC BANK',
          accountType: 'AUTO_LOAN',
          ownership: 'INDIVIDUAL',
          openDate: '2018-03-15',
          closedDate: '2023-03-15',
          status: 'CLOSED',
          sanctionedAmountPaise: '65000000',
          currentBalancePaise: '0',
          overdueAmountPaise: '0',
          emiAmountPaise: '0',
          creditLimitPaise: '0',
          dpdHistory36m: build36mGrid({}, 36),
        },
        {
          accountId: 'TL-SURESH-CC1',
          institution: 'STATE BANK OF INDIA',
          accountType: 'CREDIT_CARD',
          ownership: 'INDIVIDUAL',
          openDate: '2015-05-01',
          closedDate: null,
          status: 'ACTIVE',
          sanctionedAmountPaise: '20000000',
          currentBalancePaise: '1600000', // 8%
          overdueAmountPaise: '0',
          emiAmountPaise: '0',
          creditLimitPaise: '20000000',
          dpdHistory36m: build36mGrid({}, 36),
        },
      ],
      enquiriesJson: [],
    },
  ];

  await db.insert(bureauProfiles).values(profiles);
}
