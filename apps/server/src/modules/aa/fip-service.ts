import crypto from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import { OpenSetuError, ERROR_CODES, paiseToInrString, inrStringToPaise } from '@opensetu/shared';
import type { AppDatabase } from '../../db/client.js';
import {
  fipInstitutions,
  mockCustomers,
  mockAccounts,
  mockTransactions,
  mockMfHoldings,
  mockEquityHoldings,
  mockEquityTxns,
  mockGstReturns,
  mockInsurancePolicies,
} from '../../db/schema.js';

export async function listPersonasWithAccounts(db: AppDatabase, workspaceId: string) {
  const customers = await db
    .select()
    .from(mockCustomers)
    .where(eq(mockCustomers.workspaceId, workspaceId));

  const results = [];
  for (const cust of customers) {
    const accounts = await db
      .select()
      .from(mockAccounts)
      .where(eq(mockAccounts.customerId, cust.id));

    const enrichedAccounts = [];
    for (const acc of accounts) {
      const txns = await db
        .select()
        .from(mockTransactions)
        .where(eq(mockTransactions.accountId, acc.id))
        .orderBy(asc(mockTransactions.txnTimestamp));

      const holdings =
        acc.fiType === 'MUTUAL_FUNDS'
          ? await db.select().from(mockMfHoldings).where(eq(mockMfHoldings.accountId, acc.id))
          : [];

      const equityHoldings =
        acc.fiType === 'EQUITIES'
          ? await db.select().from(mockEquityHoldings).where(eq(mockEquityHoldings.accountId, acc.id))
          : [];

      const equityTxns =
        acc.fiType === 'EQUITIES'
          ? await db.select().from(mockEquityTxns).where(eq(mockEquityTxns.accountId, acc.id))
          : [];

      const gstReturns =
        acc.fiType === 'GST'
          ? await db.select().from(mockGstReturns).where(eq(mockGstReturns.accountId, acc.id))
          : [];

      const insurancePolicies =
        acc.fiType === 'INSURANCE_POLICIES'
          ? await db.select().from(mockInsurancePolicies).where(eq(mockInsurancePolicies.accountId, acc.id))
          : [];

      enrichedAccounts.push({
        id: acc.id,
        fipId: acc.fipId,
        fiType: acc.fiType,
        accType: acc.accType,
        linkRefNumber: acc.linkRefNumber,
        maskedAccNumber: acc.maskedAccNumber,
        ifscCode: acc.ifscCode,
        branch: acc.branch,
        openingBalance: paiseToInrString(acc.openingBalancePaise),
        currentBalance: paiseToInrString(acc.currentBalancePaise),
        openingBalancePaise: acc.openingBalancePaise.toString(),
        currentBalancePaise: acc.currentBalancePaise.toString(),
        metadata: acc.metadataJson,
        transactionCount: txns.length,
        recentTransactions: txns.slice(-10).reverse().map((t) => ({
          id: t.id,
          txnId: t.txnId,
          type: t.type,
          mode: t.mode,
          amount: paiseToInrString(t.amountPaise),
          balanceAfter: paiseToInrString(t.balanceAfterPaise),
          narration: t.narration,
          valueDate: t.valueDate,
          txnTimestamp: t.txnTimestamp.toISOString(),
        })),
        holdings: holdings.map((h) => ({
          id: h.id,
          amc: h.amc,
          schemeName: h.schemeName,
          isin: h.isin,
          closingUnits: h.closingUnits,
          nav: h.nav,
          costValue: paiseToInrString(h.costValuePaise),
          currentValue: paiseToInrString(h.currentValuePaise),
        })),
        equityHoldings: equityHoldings.map((e) => ({
          id: e.id,
          symbol: e.symbol,
          companyName: e.companyName,
          isin: e.isin,
          exchange: e.exchange,
          units: e.units,
          avgBuyPrice: paiseToInrString(e.avgBuyPricePaise),
          ltp: paiseToInrString(e.ltpPaise),
          currentValue: paiseToInrString(e.currentValuePaise),
        })),
        equityTxns: equityTxns.map((t) => ({
          id: t.id,
          orderId: t.orderId,
          symbol: t.symbol,
          txnType: t.txnType,
          units: t.units,
          price: paiseToInrString(t.pricePaise),
          txnTimestamp: t.txnTimestamp.toISOString(),
        })),
        gstReturns: gstReturns.map((g) => ({
          id: g.id,
          returnType: g.returnType,
          returnPeriod: g.returnPeriod,
          filingDate: g.filingDate,
          dueDate: g.dueDate,
          filedOnTime: g.filedOnTime,
          taxableValue: paiseToInrString(g.taxableValuePaise),
          igst: paiseToInrString(g.igstPaise),
          itcClaimed: paiseToInrString(g.itcClaimedPaise),
        })),
        insurancePolicies: insurancePolicies.map((p) => ({
          id: p.id,
          policyNumber: p.policyNumber,
          insurerName: p.insurerName,
          policyType: p.policyType,
          sumAssured: paiseToInrString(p.sumAssuredPaise),
          annualPremium: paiseToInrString(p.annualPremiumPaise),
          renewalDate: p.renewalDate,
          taxSection: p.taxSection,
        })),
      });
    }

    results.push({
      id: cust.id,
      vua: cust.vua,
      mobile: cust.mobile,
      fullName: cust.fullName,
      dob: cust.dob,
      email: cust.email,
      pan: cust.pan,
      address: cust.address,
      personaTag: cust.personaTag,
      accounts: enrichedAccounts,
    });
  }

  return results;
}

export async function injectTransactionAndRebalance(
  db: AppDatabase,
  params: {
    workspaceId?: string;
    accountId: string;
    type: 'CREDIT' | 'DEBIT';
    mode: 'UPI' | 'NEFT' | 'IMPS' | 'ATM' | 'CARD' | 'ACH' | 'INTEREST' | 'FT' | 'OTHERS';
    amountInr: string;
    narration: string;
    txnTimestamp?: string;
  },
) {
  const accRows = await db
    .select()
    .from(mockAccounts)
    .where(eq(mockAccounts.id, params.accountId))
    .limit(1);

  if (accRows.length === 0) {
    throw new OpenSetuError(404, ERROR_CODES.NOT_FOUND, `Account ${params.accountId} not found`);
  }
  const account = accRows[0];

  if (params.workspaceId) {
    const custRows = await db
      .select({ workspaceId: mockCustomers.workspaceId })
      .from(mockCustomers)
      .where(eq(mockCustomers.id, account.customerId))
      .limit(1);
    if (custRows.length === 0 || custRows[0].workspaceId !== params.workspaceId) {
      throw new OpenSetuError(404, ERROR_CODES.NOT_FOUND, `Account ${params.accountId} not found in workspace`);
    }
  }
  const amountPaise = inrStringToPaise(params.amountInr);
  if (amountPaise <= 0n) {
    throw new OpenSetuError(400, ERROR_CODES.VALIDATION_ERROR, 'Transaction amount must be positive');
  }

  const ts = params.txnTimestamp ? new Date(params.txnTimestamp) : new Date();
  const id = `inj_${crypto.randomBytes(8).toString('hex')}`;
  const txnId = `TXN${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
  const rrn = `${Math.floor(100000000000 + Math.random() * 899999999999)}`;

  await db.insert(mockTransactions).values({
    id,
    accountId: account.id,
    txnId,
    referenceRrn: rrn,
    type: params.type,
    mode: params.mode,
    amountPaise,
    balanceAfterPaise: 0n, // recalculated below
    narration: params.narration,
    valueDate: ts.toISOString().slice(0, 10),
    txnTimestamp: ts,
  });

  // Atomically recalculate chronological balances from openingBalancePaise
  const allTxns = await db
    .select()
    .from(mockTransactions)
    .where(eq(mockTransactions.accountId, account.id))
    .orderBy(asc(mockTransactions.txnTimestamp), asc(mockTransactions.id));

  let running = account.openingBalancePaise;
  for (const t of allTxns) {
    if (t.type === 'CREDIT') {
      running += t.amountPaise;
    } else {
      running -= t.amountPaise;
    }
    if (t.balanceAfterPaise !== running) {
      await db
        .update(mockTransactions)
        .set({ balanceAfterPaise: running })
        .where(eq(mockTransactions.id, t.id));
    }
  }

  await db
    .update(mockAccounts)
    .set({ currentBalancePaise: running })
    .where(eq(mockAccounts.id, account.id));

  return {
    transactionId: id,
    txnId,
    accountId: account.id,
    newCurrentBalance: paiseToInrString(running),
    newCurrentBalancePaise: running.toString(),
  };
}

export async function updateFipInstitution(
  db: AppDatabase,
  fipId: string,
  updates: { status?: 'ONLINE' | 'DEGRADED' | 'OFFLINE'; simulatedLatencyMs?: number },
) {
  const [updated] = await db
    .update(fipInstitutions)
    .set(updates)
    .where(eq(fipInstitutions.id, fipId))
    .returning();

  if (!updated) {
    throw new OpenSetuError(404, ERROR_CODES.NOT_FOUND, `FIP institution ${fipId} not found`);
  }
  return updated;
}
