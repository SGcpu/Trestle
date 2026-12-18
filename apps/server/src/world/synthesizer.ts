import crypto from 'node:crypto';
import { z } from 'zod';
import { paiseToInrString } from '@trestle/shared';
import type { AppDatabase } from '../db/client.js';
import {
  bureauProfiles,
  enachMandates,
  mockAccounts,
  mockCustomers,
  mockEquityHoldings,
  mockGstReturns,
  mockMfHoldings,
  mockTransactions,
  upiMandates,
} from '../db/schema.js';
import {
  dateAtMonthDay,
  finalizeBalancedTransactions,
  mulberry32,
} from '../db/mock-generator.js';
import { generateUmrn } from '../modules/enach/routes.js';
import type { BureauTradeline, DpdEntry } from '../modules/bureau/seed.js';
import { indexCustomerIdentifiers } from './identity-graph.js';
import { recalculateBureauScore, recordCausalEvent } from './causal-dag.js';

export const SynthesizePersonaSchema = z.object({
  name: z.string().min(2).max(100).default('Siddharth Rao'),
  city: z.string().min(2).max(60).default('Bengaluru'),
  employmentType: z.enum(['SALARIED', 'MSME', 'GIG', 'RETIREE']).default('SALARIED'),
  monthlyNetIncomeInr: z.number().min(10000).max(5000000).default(120000),
  foirTargetPct: z.number().min(0).max(75).default(40),
  savingsRatePct: z.number().min(0).max(60).default(22),
  riskProfile: z.enum(['LOW', 'MODERATE', 'HIGH', 'NTC']).default('MODERATE'),
  creditHistoryMonths: z.number().int().min(0).max(240).default(48),
  modules: z
    .array(z.enum(['DEPOSIT', 'MUTUAL_FUNDS', 'EQUITIES', 'ENACH_EMI', 'BUREAU', 'GST']))
    .default(['DEPOSIT', 'MUTUAL_FUNDS', 'EQUITIES', 'ENACH_EMI', 'BUREAU']),
  seed: z.number().int().optional(),
  count: z.number().int().min(1).max(25).default(1),
});

export type SynthesizePersonaInput = z.infer<typeof SynthesizePersonaSchema>;

function makePan(rng: () => number): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const pick = (s: string) => s[Math.floor(rng() * s.length)];
  const d = () => String(Math.floor(rng() * 10));
  return `${pick(letters)}${pick(letters)}${pick(letters)}P${pick(letters)}${d()}${d()}${d()}${d()}${pick(letters)}`;
}

export async function synthesizePersonas(
  db: AppDatabase,
  workspaceId: string,
  input: SynthesizePersonaInput,
  anchorNow: Date = new Date(),
) {
  const baseSeed = input.seed ?? crypto.randomInt(1000, 999999);
  const created = [];

  for (let idx = 0; idx < input.count; idx++) {
    const rng = mulberry32(baseSeed + idx * 7919);
    const suffix = input.count > 1 ? ` ${idx + 1}` : '';
    const fullName = `${input.name.trim()}${suffix}`;
    const slug = fullName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '.')
      .replace(/^\.+|\.+$/g, '')
      .slice(0, 16);
    const randHex = crypto.randomBytes(3).toString('hex');
    const mobile = `9${String(Math.floor(100000000 + rng() * 899999999))}`;
    const vua = `${mobile}@openaa`;
    const primaryVpa = `${slug}.${randHex.slice(0, 4)}@openupi`;
    const pan = makePan(rng);
    const custId = `cust_dna_${crypto.randomBytes(5).toString('hex')}`;

    const isMsme = input.employmentType === 'MSME';
    const fipId = isMsme ? 'AXIS-FIP' : 'HDFC-FIP';
    const bankCode = isMsme ? 'UTIB' : 'HDFC';
    const ifscCode = isMsme ? 'UTIB0000001' : 'HDFC0000001';
    const accNum = `${isMsme ? '912' : '501'}${String(Math.floor(100000000 + rng() * 899999999))}`;
    const maskedAcc = `XXXXXX${accNum.slice(-4)}`;
    const depositAccId = `acc_dna_${crypto.randomBytes(6).toString('hex')}`;

    const incomePaise = BigInt(Math.round(input.monthlyNetIncomeInr * 100));
    const emiBudgetPaise =
      input.riskProfile === 'NTC'
        ? 0n
        : (incomePaise * BigInt(Math.round(input.foirTargetPct))) / 100n;
    const sipBudgetPaise =
      (incomePaise * BigInt(Math.round(input.savingsRatePct * 0.6))) / 100n;
    const rentPaise = (incomePaise * 20n) / 100n;

    // 1. Insert customer
    const dnaProfile = {
      employmentType: input.employmentType,
      monthlyNetIncomeInr: input.monthlyNetIncomeInr,
      foirTargetPct: input.foirTargetPct,
      savingsRatePct: input.savingsRatePct,
      riskProfile: input.riskProfile,
      creditHistoryMonths: input.creditHistoryMonths,
      seed: baseSeed + idx * 7919,
    };

    const [customer] = await db
      .insert(mockCustomers)
      .values({
        id: custId,
        workspaceId,
        vua,
        mobile,
        fullName,
        dob: '1993-05-14',
        email: `${slug}.${randHex}@example.in`,
        pan,
        address: `120 Residency Rd, ${input.city}, IN`,
        personaTag: `DNA ${input.employmentType} · ${input.riskProfile}`,
        primaryVpa,
        dnaProfileJson: dnaProfile,
      })
      .returning();

    // 2. Synthesize Liabilities (Loans + Credit Card + eNACH Mandates)
    const tradelines: BureauTradeline[] = [];
    const createdMandates: Array<{ id: string; umrn: string; emiPaise: bigint }> = [];

    if (input.riskProfile !== 'NTC' && emiBudgetPaise > 0n) {
      const loanCount = input.riskProfile === 'HIGH' ? 2 : 1;
      const perLoanEmi = emiBudgetPaise / BigInt(loanCount);

      for (let l = 0; l < loanCount; l++) {
        const tlId = `TL-DNA-${randHex.toUpperCase()}-${l + 1}`;
        const sanctioned = perLoanEmi * 36n;
        const current = perLoanEmi * 24n;
        const dpdGrid: DpdEntry[] = [];
        for (let m = 35; m >= 0; m--) {
          const d = new Date(Date.UTC(anchorNow.getUTCFullYear(), anchorNow.getUTCMonth() - m, 1));
          const ym = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
          let dpd = '000';
          if (input.riskProfile === 'HIGH' && (m === 1 || m === 2 || m === 4)) {
            dpd = m === 1 ? '060' : '030';
          } else if (input.riskProfile === 'MODERATE' && m === 5) {
            dpd = '030';
          }
          dpdGrid.push({ month: ym, dpd });
        }

        tradelines.push({
          accountId: tlId,
          institution: l === 0 ? 'HDFC BANK' : 'BAJAJ FINANCE',
          accountType: l === 0 ? 'PERSONAL_LOAN' : 'CONSUMER_LOAN',
          ownership: 'INDIVIDUAL',
          openDate: new Date(
            Date.now() - Math.max(6, input.creditHistoryMonths) * 30 * 86_400_000,
          )
            .toISOString()
            .slice(0, 10),
          closedDate: null,
          status: 'ACTIVE',
          sanctionedAmountPaise: sanctioned.toString(),
          currentBalancePaise: current.toString(),
          overdueAmountPaise: input.riskProfile === 'HIGH' ? perLoanEmi.toString() : '0',
          emiAmountPaise: perLoanEmi.toString(),
          creditLimitPaise: '0',
          dpdHistory36m: dpdGrid,
        });

        if (input.modules.includes('ENACH_EMI')) {
          const enmId = `enm_${crypto.randomBytes(6).toString('hex')}`;
          const umrn = generateUmrn(bankCode);
          await db.insert(enachMandates).values({
            id: enmId,
            workspaceId,
            umrn,
            status: 'ACTIVE',
            authMode: 'NETBANKING',
            customerName: fullName,
            customerMobile: mobile,
            bankCode,
            ifscCode,
            accountNumber: accNum,
            maxAmountPaise: perLoanEmi * 2n,
            frequency: 'MONTHLY',
            categoryCode: 'L001',
            startDate: '2025-01-01',
            endDate: '2030-12-31',
          });
          createdMandates.push({ id: enmId, umrn, emiPaise: perLoanEmi });
        }
      }

      // Add 1 Credit Card tradeline
      const ccLimit = incomePaise * 2n;
      const ccUtilPct = input.riskProfile === 'HIGH' ? 85n : input.riskProfile === 'MODERATE' ? 35n : 12n;
      const ccBal = (ccLimit * ccUtilPct) / 100n;
      const ccGrid: DpdEntry[] = [];
      for (let m = 35; m >= 0; m--) {
        const d = new Date(Date.UTC(anchorNow.getUTCFullYear(), anchorNow.getUTCMonth() - m, 1));
        ccGrid.push({
          month: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`,
          dpd: '000',
        });
      }
      tradelines.push({
        accountId: `TL-CC-${randHex.toUpperCase()}`,
        institution: 'ICICI BANK',
        accountType: 'CREDIT_CARD',
        ownership: 'INDIVIDUAL',
        openDate: new Date(Date.now() - Math.max(12, input.creditHistoryMonths) * 30 * 86_400_000)
          .toISOString()
          .slice(0, 10),
        closedDate: null,
        status: 'ACTIVE',
        sanctionedAmountPaise: ccLimit.toString(),
        currentBalancePaise: ccBal.toString(),
        overdueAmountPaise: '0',
        emiAmountPaise: '0',
        creditLimitPaise: ccLimit.toString(),
        dpdHistory36m: ccGrid,
      });
    }

    // 3. Generate 12 Months of Bank Transactions derived from income, EMIs, SIPs & savingsRate
    const rawTxns: Parameters<typeof finalizeBalancedTransactions>[2] = [];
    const anchor = new Date(
      Date.UTC(anchorNow.getUTCFullYear(), anchorNow.getUTCMonth(), anchorNow.getUTCDate(), 0, 0, 0),
    );
    const variableSpendBudget =
      incomePaise -
      emiBudgetPaise -
      sipBudgetPaise -
      rentPaise -
      (incomePaise * BigInt(Math.round(input.savingsRatePct * 0.4))) / 100n;
    const monthlyMisc = variableSpendBudget > 500000n ? variableSpendBudget : 500000n;

    const monthlyCreditsForGst: bigint[] = [];

    for (let m = 11; m >= 0; m--) {
      if (isMsme) {
        const inv1 = (incomePaise * 60n) / 100n;
        const inv2 = incomePaise - inv1;
        monthlyCreditsForGst.push(inv1 + inv2);
        rawTxns.push({
          txnTimestamp: dateAtMonthDay(anchor, m, 2, 11, 0),
          type: 'CREDIT',
          mode: 'NEFT',
          amountPaise: inv1,
          narration: `NEFT/CR/CLIENT_RETAINER_A/${slug.toUpperCase()}`,
        });
        rawTxns.push({
          txnTimestamp: dateAtMonthDay(anchor, m, 14, 15, 0),
          type: 'CREDIT',
          mode: 'IMPS',
          amountPaise: inv2,
          narration: `IMPS/P2A/CLIENT_INVOICE_B/${slug.toUpperCase()}`,
        });
      } else {
        rawTxns.push({
          txnTimestamp: dateAtMonthDay(anchor, m, 1, 9, 30),
          type: 'CREDIT',
          mode: 'NEFT',
          amountPaise: incomePaise,
          narration: `NEFT/CR/SALARY/${input.employmentType}/${fullName.toUpperCase()}`,
        });
      }

      if (rentPaise > 0n) {
        rawTxns.push({
          txnTimestamp: dateAtMonthDay(anchor, m, 3, 10, 15),
          type: 'DEBIT',
          mode: 'UPI',
          amountPaise: rentPaise,
          narration: 'UPI/DR/RENT/LANDLORD@OKHDFCBANK',
        });
      }

      for (const emi of createdMandates) {
        const bounced = input.riskProfile === 'HIGH' && (m === 1 || m === 2);
        if (bounced) {
          rawTxns.push({
            txnTimestamp: dateAtMonthDay(anchor, m, 5, 11, 0),
            type: 'DEBIT',
            mode: 'ACH',
            amountPaise: 59000n,
            narration: `ACH RTN CHG-INSUFFICIENT FUNDS-${emi.umrn}`,
          });
        } else {
          rawTxns.push({
            txnTimestamp: dateAtMonthDay(anchor, m, 5, 10, 0),
            type: 'DEBIT',
            mode: 'ACH',
            amountPaise: emi.emiPaise,
            narration: `ACH D-${emi.umrn}-L001`,
          });
        }
      }

      if (sipBudgetPaise > 0n && input.modules.includes('MUTUAL_FUNDS')) {
        rawTxns.push({
          txnTimestamp: dateAtMonthDay(anchor, m, 10, 9, 0),
          type: 'DEBIT',
          mode: 'UPI',
          amountPaise: sipBudgetPaise,
          narration: 'UPI/DR/GROWW SIP/NIFTY50',
        });
      }

      rawTxns.push({
        txnTimestamp: dateAtMonthDay(anchor, m, 18, 19, 0),
        type: 'DEBIT',
        mode: 'UPI',
        amountPaise: monthlyMisc / 2n,
        narration: 'UPI/DR/SWIGGY_ZOMATO/LIVING',
      });
      rawTxns.push({
        txnTimestamp: dateAtMonthDay(anchor, m, 24, 14, 0),
        type: 'DEBIT',
        mode: 'CARD',
        amountPaise: monthlyMisc / 2n,
        narration: 'POS/RETAIL/GROCERY_UTILITIES',
      });
    }

    const openingBal = incomePaise;
    const finalized = finalizeBalancedTransactions(
      depositAccId,
      openingBal,
      rawTxns,
      `dna_${randHex}`,
      rng,
    );

    const accountsToInsert: Array<typeof mockAccounts.$inferInsert> = [
      {
        id: depositAccId,
        customerId: custId,
        fipId,
        fiType: 'DEPOSIT',
        accType: isMsme ? 'CURRENT' : 'SAVINGS',
        linkRefNumber: `LNK-DNA-${randHex.toUpperCase()}`,
        maskedAccNumber: maskedAcc,
        ifscCode,
        branch: `${input.city} Main`,
        openingBalancePaise: openingBal,
        currentBalancePaise: finalized.closingBalancePaise,
        metadataJson: { accountNumber: accNum, currency: 'INR' },
      },
    ];

    // Optional MF + SIP Mandate
    const mfAccId = `acc_mf_${crypto.randomBytes(5).toString('hex')}`;
    if (input.modules.includes('MUTUAL_FUNDS') && sipBudgetPaise > 0n) {
      const mfValue = sipBudgetPaise * 12n;
      accountsToInsert.push({
        id: mfAccId,
        customerId: custId,
        fipId: 'CAMS-MF-FIP',
        fiType: 'MUTUAL_FUNDS',
        accType: 'FOLIO',
        linkRefNumber: `LNK-MF-${randHex.toUpperCase()}`,
        maskedAccNumber: `FOLIO-${randHex.toUpperCase()}`,
        ifscCode: null,
        branch: 'CAMS Central',
        openingBalancePaise: 0n,
        currentBalancePaise: mfValue,
        metadataJson: { folioNumber: `91${randHex.toUpperCase()}` },
      });
    }

    // Optional Equities
    const eqAccId = `acc_eq_${crypto.randomBytes(5).toString('hex')}`;
    if (input.modules.includes('EQUITIES')) {
      accountsToInsert.push({
        id: eqAccId,
        customerId: custId,
        fipId: 'CDSL-FIP',
        fiType: 'EQUITIES',
        accType: 'DEMAT',
        linkRefNumber: `LNK-EQ-${randHex.toUpperCase()}`,
        maskedAccNumber: `12081600XXXX${accNum.slice(-4)}`,
        ifscCode: null,
        branch: 'CDSL Central',
        openingBalancePaise: 0n,
        currentBalancePaise: 2940000n,
        metadataJson: { dpId: '12081600', clientId: randHex.toUpperCase() },
      });
    }

    // Optional Correlated GST Account
    const gstAccId = `acc_gst_${crypto.randomBytes(5).toString('hex')}`;
    const gstin = `29${pan}1Z5`;
    if (isMsme || input.modules.includes('GST')) {
      accountsToInsert.push({
        id: gstAccId,
        customerId: custId,
        fipId: 'GSTN-FIP',
        fiType: 'GST',
        accType: 'REGULAR',
        linkRefNumber: `LNK-GST-${randHex.toUpperCase()}`,
        maskedAccNumber: gstin,
        ifscCode: null,
        branch: 'GSTN',
        openingBalancePaise: 0n,
        currentBalancePaise: 0n,
        metadataJson: {
          gstin,
          legalName: `${fullName.toUpperCase()} ENTERPRISES`,
          tradeName: fullName,
          filingFrequency: 'MONTHLY',
        },
      });
    }

    await db.insert(mockAccounts).values(accountsToInsert);
    for (let i = 0; i < finalized.rows.length; i += 100) {
      await db.insert(mockTransactions).values(finalized.rows.slice(i, i + 100));
    }

    if (input.modules.includes('MUTUAL_FUNDS') && sipBudgetPaise > 0n) {
      const mfValue = sipBudgetPaise * 12n;
      const nav = 150.0;
      const units = (Number(mfValue) / 100 / nav).toFixed(4);
      await db.insert(mockMfHoldings).values({
        id: `mf_dna_${crypto.randomBytes(5).toString('hex')}`,
        accountId: mfAccId,
        amc: 'UTI Mutual Fund',
        registrar: 'CAMS',
        schemeCode: 'UTIN50DG',
        isin: 'INF789F01XA0',
        amfiCode: '120716',
        schemeName: 'UTI Nifty 50 Index Fund - Direct Plan',
        schemeCategory: 'EQUITY',
        closingUnits: units,
        nav: nav.toFixed(4),
        costValuePaise: mfValue,
        currentValuePaise: mfValue,
        navDate: anchor.toISOString().slice(0, 10),
      });

      await db.insert(upiMandates).values({
        id: `mnd_${crypto.randomBytes(6).toString('hex')}`,
        workspaceId,
        status: 'ACTIVE',
        vpa: primaryVpa,
        maxAmountPaise: sipBudgetPaise,
        frequency: 'MONTHLY',
        startDate: '2025-01-01',
        endDate: '2030-12-31',
      });
    }

    if (input.modules.includes('EQUITIES')) {
      await db.insert(mockEquityHoldings).values({
        id: `eq_dna_${crypto.randomBytes(5).toString('hex')}`,
        accountId: eqAccId,
        symbol: 'RELIANCE',
        companyName: 'Reliance Industries Ltd',
        isin: 'INE002A01018',
        exchange: 'NSE',
        units: 10,
        avgBuyPricePaise: 250000n,
        ltpPaise: 294000n,
        currentValuePaise: 2940000n,
      });
    }

    if (isMsme || input.modules.includes('GST')) {
      const gstRows = monthlyCreditsForGst.map((taxable, mIdx) => {
        const d = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() - (11 - mIdx), 1));
        const period = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
        const filingDate = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 18))
          .toISOString()
          .slice(0, 10);
        const igst = (taxable * 18n) / 100n;
        return {
          id: `gst_dna_${crypto.randomBytes(5).toString('hex')}_${mIdx}`,
          accountId: gstAccId,
          returnType: 'GSTR3B',
          returnPeriod: period,
          filingDate,
          dueDate: filingDate,
          filedOnTime: true,
          taxableValuePaise: taxable,
          igstPaise: igst,
          cgstPaise: 0n,
          sgstPaise: 0n,
          itcClaimedPaise: (igst * 25n) / 100n,
          payloadJson: { gstin, source: 'DNA_SYNTHESIZER' },
        };
      });
      if (gstRows.length > 0) {
        await db.insert(mockGstReturns).values(gstRows);
      }
    }

    // 4. Compute Final Credit Score & Store Bureau Profile
    const scored = recalculateBureauScore(tradelines, [], anchor);
    await db.insert(bureauProfiles).values({
      id: `bprof_dna_${crypto.randomBytes(5).toString('hex')}`,
      workspaceId,
      pan,
      vua,
      fullName,
      score: scored.score,
      scoreBand: scored.scoreBand,
      tradelinesJson: tradelines as unknown as Array<Record<string, unknown>>,
      enquiriesJson: [],
    });

    // 5. Index all identifiers in Entity Graph
    await indexCustomerIdentifiers(
      db,
      workspaceId,
      customer,
      accountsToInsert.map((a) => ({
        id: a.id,
        fiType: a.fiType,
        ifscCode: a.ifscCode ?? null,
        metadataJson: a.metadataJson ?? {},
      })),
    );

    await recordCausalEvent(db, {
      workspaceId,
      customerId: custId,
      triggerEvent: 'PERSONA_SYNTHESIZED',
      sourceObjectId: custId,
      effectiveAt: anchorNow,
      sideEffects: [
        {
          target: `customer:${custId}`,
          action: 'DNA_GENERATED',
          summary: `Synthesized ${input.employmentType} (${input.riskProfile}) with ${createdMandates.length} eNACH & score ${scored.score}`,
          delta: `₹${paiseToInrString(finalized.closingBalancePaise)}`,
        },
      ],
    });

    created.push({
      customerId: custId,
      fullName,
      vua,
      primaryVpa,
      pan,
      mobile,
      depositAccountId: depositAccId,
      accountNumber: accNum,
      ifscCode,
      closingBalanceInr: paiseToInrString(finalized.closingBalancePaise),
      bureauScore: scored.score,
      bureauBand: scored.scoreBand,
      enachMandatesCreated: createdMandates.length,
    });
  }

  return created;
}
