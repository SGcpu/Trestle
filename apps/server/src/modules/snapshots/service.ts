import crypto from 'node:crypto';
import { eq, asc, inArray } from 'drizzle-orm';
import {
  TrestleSnapshotV1Schema,
  type TrestleSnapshotV1,
  TrestleError,
  ERROR_CODES,
} from '@trestle/shared';
import type { AppDatabase } from '../../db/client.js';
import {
  workspaces,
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
  idempotencyKeys,
  authTokens,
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
} from '../../db/schema.js';
import { computeScoreBand } from '../bureau/seed.js';
import { indexCustomerIdentifiers } from '../../world/identity-graph.js';
import { sha256Hex, secretPreview } from '../../db/seed.js';

export interface SnapshotImportResult {
  importedWorkspaceId: string;
  summary: {
    personas: number;
    accounts: number;
    transactions: number;
    mandates: number;
    contacts: number;
    payoutBalanceInr: string;
  };
}

export async function exportWorkspaceSnapshot(
  db: AppDatabase,
  workspaceId: string,
): Promise<TrestleSnapshotV1> {
  const [ws] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  if (!ws) {
    throw new TrestleError(404, ERROR_CODES.NOT_FOUND, `Workspace ${workspaceId} not found`);
  }

  const fips = await db.select().from(fipInstitutions).orderBy(asc(fipInstitutions.id));
  const customers = await db
    .select()
    .from(mockCustomers)
    .where(eq(mockCustomers.workspaceId, workspaceId))
    .orderBy(asc(mockCustomers.id));

  const customerIds = customers.map((c) => c.id);
  const accounts =
    customerIds.length > 0
      ? await db
          .select()
          .from(mockAccounts)
          .where(inArray(mockAccounts.customerId, customerIds))
          .orderBy(asc(mockAccounts.id))
      : [];

  const accountIds = accounts.map((a) => a.id);

  const txns =
    accountIds.length > 0
      ? await db
          .select()
          .from(mockTransactions)
          .where(inArray(mockTransactions.accountId, accountIds))
          .orderBy(asc(mockTransactions.txnTimestamp))
      : [];
  const mfHoldings =
    accountIds.length > 0
      ? await db.select().from(mockMfHoldings).where(inArray(mockMfHoldings.accountId, accountIds))
      : [];
  const eqHoldings =
    accountIds.length > 0
      ? await db
          .select()
          .from(mockEquityHoldings)
          .where(inArray(mockEquityHoldings.accountId, accountIds))
      : [];
  const eqTxns =
    accountIds.length > 0
      ? await db
          .select()
          .from(mockEquityTxns)
          .where(inArray(mockEquityTxns.accountId, accountIds))
      : [];
  const gstRows =
    accountIds.length > 0
      ? await db
          .select()
          .from(mockGstReturns)
          .where(inArray(mockGstReturns.accountId, accountIds))
      : [];
  const insRows =
    accountIds.length > 0
      ? await db
          .select()
          .from(mockInsurancePolicies)
          .where(inArray(mockInsurancePolicies.accountId, accountIds))
      : [];

  const wsConsents = await db
    .select()
    .from(consents)
    .where(eq(consents.workspaceId, workspaceId))
    .orderBy(asc(consents.createdAt));

  const wsQrs = await db
    .select()
    .from(upiQrs)
    .where(eq(upiQrs.workspaceId, workspaceId))
    .orderBy(asc(upiQrs.createdAt));

  const [treasury] = await db
    .select()
    .from(payoutTreasuryAccounts)
    .where(eq(payoutTreasuryAccounts.workspaceId, workspaceId))
    .limit(1);

  const wsContacts = await db
    .select()
    .from(payoutContacts)
    .where(eq(payoutContacts.workspaceId, workspaceId))
    .orderBy(asc(payoutContacts.createdAt));

  const wsFundAccounts = await db
    .select()
    .from(payoutFundAccounts)
    .where(eq(payoutFundAccounts.workspaceId, workspaceId))
    .orderBy(asc(payoutFundAccounts.createdAt));

  const wsEnachMandates = await db
    .select()
    .from(enachMandates)
    .where(eq(enachMandates.workspaceId, workspaceId))
    .orderBy(asc(enachMandates.createdAt));

  const wsBureauProfiles = await db
    .select()
    .from(bureauProfiles)
    .where(eq(bureauProfiles.workspaceId, workspaceId));

  const wsMandates = await db
    .select()
    .from(upiMandates)
    .where(eq(upiMandates.workspaceId, workspaceId))
    .orderBy(asc(upiMandates.createdAt));

  const personas = customers.map((c) => {
    const custAccounts = accounts
      .filter((a) => a.customerId === c.id)
      .map((a) => ({
        id: a.id,
        fipId: a.fipId,
        fiType: a.fiType as TrestleSnapshotV1['personas'][number]['accounts'][number]['fiType'],
        accType: a.accType,
        linkRefNumber: a.linkRefNumber,
        maskedAccNumber: a.maskedAccNumber,
        ifscCode: a.ifscCode,
        branch: a.branch,
        openingBalancePaise: a.openingBalancePaise.toString(),
        currentBalancePaise: a.currentBalancePaise.toString(),
        metadataJson: a.metadataJson,
        transactions: txns
          .filter((t) => t.accountId === a.id)
          .map((t) => ({
            id: t.id,
            txnId: t.txnId,
            referenceRrn: t.referenceRrn,
            type: t.type as 'CREDIT' | 'DEBIT',
            mode: t.mode as TrestleSnapshotV1['personas'][number]['accounts'][number]['transactions'][number]['mode'],
            amountPaise: t.amountPaise.toString(),
            balanceAfterPaise: t.balanceAfterPaise.toString(),
            narration: t.narration,
            valueDate: t.valueDate,
            txnTimestamp: t.txnTimestamp.toISOString(),
          })),
        mfHoldings: mfHoldings
          .filter((m) => m.accountId === a.id)
          .map((m) => ({
            id: m.id,
            amc: m.amc,
            registrar: m.registrar,
            schemeCode: m.schemeCode,
            isin: m.isin,
            amfiCode: m.amfiCode,
            schemeName: m.schemeName,
            schemeCategory: m.schemeCategory,
            closingUnits: String(m.closingUnits),
            nav: String(m.nav),
            costValuePaise: m.costValuePaise.toString(),
            currentValuePaise: m.currentValuePaise.toString(),
            navDate: m.navDate,
          })),
        equityHoldings: eqHoldings
          .filter((e) => e.accountId === a.id)
          .map((e) => ({
            id: e.id,
            symbol: e.symbol,
            companyName: e.companyName,
            isin: e.isin,
            exchange: e.exchange,
            units: e.units,
            avgBuyPricePaise: e.avgBuyPricePaise.toString(),
            ltpPaise: e.ltpPaise.toString(),
            currentValuePaise: e.currentValuePaise.toString(),
          })),
        equityTxns: eqTxns
          .filter((e) => e.accountId === a.id)
          .map((e) => ({
            id: e.id,
            orderId: e.orderId,
            symbol: e.symbol,
            isin: e.isin,
            exchange: e.exchange,
            txnType: e.txnType,
            units: e.units,
            pricePaise: e.pricePaise.toString(),
            brokeragePaise: e.brokeragePaise.toString(),
            sttPaise: e.sttPaise.toString(),
            txnTimestamp: e.txnTimestamp.toISOString(),
          })),
        gstReturns: gstRows
          .filter((g) => g.accountId === a.id)
          .map((g) => ({
            id: g.id,
            returnType: g.returnType,
            returnPeriod: g.returnPeriod,
            filingDate: g.filingDate,
            dueDate: g.dueDate,
            filedOnTime: g.filedOnTime,
            taxableValuePaise: g.taxableValuePaise.toString(),
            igstPaise: g.igstPaise.toString(),
            cgstPaise: g.cgstPaise.toString(),
            sgstPaise: g.sgstPaise.toString(),
            itcClaimedPaise: g.itcClaimedPaise.toString(),
            payloadJson: g.payloadJson,
          })),
        insurancePolicies: insRows
          .filter((p) => p.accountId === a.id)
          .map((p) => ({
            id: p.id,
            policyNumber: p.policyNumber,
            insurerName: p.insurerName,
            policyType: p.policyType,
            sumAssuredPaise: p.sumAssuredPaise.toString(),
            annualPremiumPaise: p.annualPremiumPaise.toString(),
            renewalDate: p.renewalDate,
            nomineeName: p.nomineeName,
            taxSection: p.taxSection,
          })),
      }));

    const bp = wsBureauProfiles.find((b) => b.pan === c.pan);
    return {
      customer: {
        id: c.id,
        vua: c.vua,
        mobile: c.mobile,
        fullName: c.fullName,
        dob: c.dob,
        email: c.email,
        pan: c.pan,
        address: c.address,
        personaTag: c.personaTag,
        primaryVpa: c.primaryVpa,
        dnaProfileJson: c.dnaProfileJson,
      },
      accounts: custAccounts,
      ...(bp
        ? {
            bureauOverride: {
              score: bp.score,
              scoreBand: bp.scoreBand,
              tradelines: bp.tradelinesJson,
              enquiries: bp.enquiriesJson,
            },
          }
        : {}),
    };
  });

  return {
    schemaVersion: 'trestle.snapshot.v1',
    exportedAt: new Date().toISOString(),
    projectMeta: {
      name: ws.name,
      cryptoMode: ws.cryptoMode as 'PLAIN_SANDBOX' | 'STRICT_REBIT',
      qrScanMode: ws.qrScanMode as 'STANDARD_UPI' | 'LAN_WEB_SCAN',
      latencyMs: ws.latencyMs,
      chaosRate: Number(ws.chaosRate),
      fastForwardPreDebit: ws.fastForwardPreDebit,
      worldMode: ws.worldMode as 'CONNECTED' | 'CLASSIC_STUB',
      virtualNow: ws.virtualNow.toISOString(),
    },
    fipStatuses: fips.map((f) => ({
      id: f.id,
      status: f.status as 'ONLINE' | 'DEGRADED' | 'OFFLINE',
      simulatedLatencyMs: f.simulatedLatencyMs,
    })),
    payoutAccount: {
      balancePaise: treasury ? treasury.balancePaise.toString() : '100000000',
      reservedPaise: treasury ? treasury.reservedPaise.toString() : '0',
    },
    personas,
    consents: wsConsents.map((c) => ({
      id: c.id,
      consentHandle: c.consentHandle,
      consentId: c.consentId,
      vua: c.vua,
      status: c.status,
      fetchType: c.fetchType,
      consentMode: c.consentMode,
      fiTypes: c.fiTypes,
      purposeJson: c.purposeJson,
      dataRangeFrom: c.dataRangeFrom.toISOString(),
      dataRangeTo: c.dataRangeTo.toISOString(),
      consentStart: c.consentStart.toISOString(),
      consentExpiry: c.consentExpiry.toISOString(),
      redirectUrl: c.redirectUrl,
      webhookUrl: c.webhookUrl,
      linkedAccountIds: c.linkedAccountIds,
      artefactJson: c.artefactJson,
      signedConsentJws: c.signedConsentJws,
      useCount: c.useCount,
      traceId: c.traceId,
    })),
    upiQrs: wsQrs.map((q) => ({
      id: q.id,
      qrType: q.qrType as 'DYNAMIC' | 'STATIC',
      status: q.status,
      merchantRefId: q.merchantRefId,
      payeeVpa: q.payeeVpa,
      payeeName: q.payeeName,
      amountPaise: q.amountPaise !== null ? q.amountPaise.toString() : null,
      minAmountPaise: q.minAmountPaise !== null ? q.minAmountPaise.toString() : null,
      note: q.note,
      mcc: q.mcc,
      upiUri: q.upiUri,
      tpvAccountNumber: q.tpvAccountNumber,
      tpvIfsc: q.tpvIfsc,
      expiresAt: q.expiresAt ? q.expiresAt.toISOString() : null,
    })),
    upiMandates: wsMandates.map((m) => ({
      id: m.id,
      status: m.status,
      vpa: m.vpa,
      maxAmountPaise: m.maxAmountPaise.toString(),
      frequency: m.frequency,
      startDate: m.startDate,
      endDate: m.endDate,
      lastPreDebitNotifiedAt: m.lastPreDebitNotifiedAt
        ? m.lastPreDebitNotifiedAt.toISOString()
        : null,
    })),
    enachMandates: wsEnachMandates.map((m) => ({
      id: m.id,
      umrn: m.umrn,
      status: m.status,
      authMode: m.authMode,
      customerName: m.customerName,
      customerEmail: m.customerEmail,
      customerMobile: m.customerMobile,
      bankCode: m.bankCode,
      ifscCode: m.ifscCode,
      accountNumber: m.accountNumber,
      accountType: m.accountType,
      amountType: m.amountType,
      maxAmountPaise: m.maxAmountPaise.toString(),
      frequency: m.frequency,
      categoryCode: m.categoryCode,
      startDate: m.startDate,
      endDate: m.endDate,
      redirectUrl: m.redirectUrl,
    })),
    payoutContacts: wsContacts.map((c) => ({
      id: c.id,
      name: c.name,
      email: c.email,
      phone: c.phone,
      contactType: c.contactType,
      referenceId: c.referenceId,
      active: c.active,
    })),
    payoutFundAccounts: wsFundAccounts.map((fa) => ({
      id: fa.id,
      contactId: fa.contactId,
      accountType: fa.accountType as 'bank_account' | 'vpa',
      bankAccountName: fa.bankAccountName,
      bankAccountNumber: fa.bankAccountNumber,
      bankIfsc: fa.bankIfsc,
      vpaAddress: fa.vpaAddress,
      active: fa.active,
    })),
  };
}

export async function importWorkspaceSnapshot(
  db: AppDatabase,
  activeWorkspaceId: string,
  rawPayload: unknown,
  mode: 'replace' | 'new_project' = 'replace',
): Promise<SnapshotImportResult> {
  const parsed = TrestleSnapshotV1Schema.safeParse(rawPayload);
  if (!parsed.success) {
    throw new TrestleError(
      400,
      ERROR_CODES.INVALID_SNAPSHOT_SCHEMA,
      'Snapshot JSON failed trestle.snapshot.v1 schema validation',
      { issues: parsed.error.issues },
    );
  }

  const snap = parsed.data;
  const isNewProject = mode === 'new_project';
  const port = Number(process.env.PORT || 4000);

  let targetWorkspaceId = activeWorkspaceId;
  let totalAccounts = 0;
  let totalTxns = 0;

  await db.transaction(async (tx) => {
    if (isNewProject) {
      const slug =
        snap.projectMeta.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 14) || 'snap';
      const rand = crypto.randomBytes(4).toString('hex');
      targetWorkspaceId = `proj_${crypto.randomBytes(6).toString('hex')}`;
      const clientSecret = `sec_${crypto.randomBytes(12).toString('hex')}`;
      const webhookSecret = `whsec_${crypto.randomBytes(12).toString('hex')}`;

      await tx.insert(workspaces).values({
        id: targetWorkspaceId,
        name: snap.projectMeta.name,
        description: 'Imported from trestle.snapshot.v1',
        clientId: `cli_${slug}_${rand}`,
        clientSecretHash: sha256Hex(clientSecret),
        clientSecretPreview: secretPreview(clientSecret),
        productInstanceId: `pi_${slug}_${rand}`,
        webhookUrl: `http://localhost:${port}/api/v2/sim/webhook-sink/${targetWorkspaceId}`,
        webhookSecret,
        cryptoMode: snap.projectMeta.cryptoMode,
        qrScanMode: snap.projectMeta.qrScanMode,
        latencyMs: snap.projectMeta.latencyMs,
        chaosRate: String(snap.projectMeta.chaosRate),
        fastForwardPreDebit: snap.projectMeta.fastForwardPreDebit,
        worldMode: snap.projectMeta.worldMode ?? 'CONNECTED',
        ...(snap.projectMeta.virtualNow ? { virtualNow: new Date(snap.projectMeta.virtualNow) } : {}),
      });
    } else {
      await tx.delete(worldCausalEvents).where(eq(worldCausalEvents.workspaceId, targetWorkspaceId));
      await tx.delete(clearingTransfers).where(eq(clearingTransfers.workspaceId, targetWorkspaceId));
      await tx.delete(entityIdentifiers).where(eq(entityIdentifiers.workspaceId, targetWorkspaceId));
      await tx.delete(bureauPullLogs).where(eq(bureauPullLogs.workspaceId, targetWorkspaceId));
      await tx.delete(bureauProfiles).where(eq(bureauProfiles.workspaceId, targetWorkspaceId));
      await tx.delete(enachPresentments).where(eq(enachPresentments.workspaceId, targetWorkspaceId));
      await tx.delete(enachMandates).where(eq(enachMandates.workspaceId, targetWorkspaceId));
      await tx.delete(payouts).where(eq(payouts.workspaceId, targetWorkspaceId));
      await tx.delete(payoutFundAccounts).where(eq(payoutFundAccounts.workspaceId, targetWorkspaceId));
      await tx.delete(payoutContacts).where(eq(payoutContacts.workspaceId, targetWorkspaceId));
      await tx.delete(payoutTreasuryAccounts).where(eq(payoutTreasuryAccounts.workspaceId, targetWorkspaceId));
      await tx.delete(upiRefunds).where(eq(upiRefunds.workspaceId, targetWorkspaceId));
      await tx.delete(upiCollects).where(eq(upiCollects.workspaceId, targetWorkspaceId));
      await tx.delete(digilockerRequests).where(eq(digilockerRequests.workspaceId, targetWorkspaceId));
      await tx.delete(reversePennyDrops).where(eq(reversePennyDrops.workspaceId, targetWorkspaceId));
      await tx.delete(bbpsBills).where(eq(bbpsBills.workspaceId, targetWorkspaceId));
      await tx.delete(esignRequests).where(eq(esignRequests.workspaceId, targetWorkspaceId));
      await tx.delete(upiMandates).where(eq(upiMandates.workspaceId, targetWorkspaceId));
      await tx.delete(upiPayments).where(eq(upiPayments.workspaceId, targetWorkspaceId));
      await tx.delete(upiQrs).where(eq(upiQrs.workspaceId, targetWorkspaceId));
      await tx.delete(fiSessions).where(eq(fiSessions.workspaceId, targetWorkspaceId));
      await tx.delete(consents).where(eq(consents.workspaceId, targetWorkspaceId));
      await tx.delete(mockCustomers).where(eq(mockCustomers.workspaceId, targetWorkspaceId));
      await tx.delete(idempotencyKeys).where(eq(idempotencyKeys.workspaceId, targetWorkspaceId));
      await tx.delete(authTokens).where(eq(authTokens.workspaceId, targetWorkspaceId));

      await tx
        .update(workspaces)
        .set({
          name: snap.projectMeta.name,
          cryptoMode: snap.projectMeta.cryptoMode,
          qrScanMode: snap.projectMeta.qrScanMode,
          latencyMs: snap.projectMeta.latencyMs,
          chaosRate: String(snap.projectMeta.chaosRate),
          fastForwardPreDebit: snap.projectMeta.fastForwardPreDebit,
          worldMode: snap.projectMeta.worldMode ?? 'CONNECTED',
          ...(snap.projectMeta.virtualNow ? { virtualNow: new Date(snap.projectMeta.virtualNow) } : {}),
          updatedAt: new Date(),
        })
        .where(eq(workspaces.id, targetWorkspaceId));
    }

    for (const fip of snap.fipStatuses) {
      await tx
        .update(fipInstitutions)
        .set({
          status: fip.status,
          simulatedLatencyMs: fip.simulatedLatencyMs,
        })
        .where(eq(fipInstitutions.id, fip.id));
    }

    const ns = isNewProject ? `${targetWorkspaceId.slice(-8)}_` : '';
    const mapId = (rawId: string | undefined, prefix: string) =>
      rawId ? `${ns}${rawId}` : `${prefix}_${crypto.randomBytes(6).toString('hex')}`;

    const accountIdMap = new Map<string, string>();

    for (const p of snap.personas) {
      const custId = mapId(p.customer.id, 'cust');
      const [insertedCust] = await tx
        .insert(mockCustomers)
        .values({
          id: custId,
          workspaceId: targetWorkspaceId,
          vua: p.customer.vua,
          mobile: p.customer.mobile,
          fullName: p.customer.fullName,
          dob: p.customer.dob,
          email: p.customer.email,
          pan: p.customer.pan,
          address: p.customer.address,
          personaTag: p.customer.personaTag,
          primaryVpa: p.customer.primaryVpa ?? null,
          dnaProfileJson: p.customer.dnaProfileJson ?? null,
        })
        .returning();

      const insertedAccs: Array<{ id: string; fiType: string; ifscCode: string | null; metadataJson: Record<string, unknown> }> = [];

      if (p.bureauOverride) {
        await tx.insert(bureauProfiles).values({
          id: `${ns}bprof_${crypto.randomBytes(6).toString('hex')}`,
          workspaceId: targetWorkspaceId,
          pan: p.customer.pan.toUpperCase(),
          vua: p.customer.vua,
          fullName: p.customer.fullName,
          score: p.bureauOverride.score,
          scoreBand: p.bureauOverride.scoreBand ?? computeScoreBand(p.bureauOverride.score),
          tradelinesJson: p.bureauOverride.tradelines,
          enquiriesJson: p.bureauOverride.enquiries,
        });
      }

      for (const acc of p.accounts) {
        totalAccounts++;
        const accId = mapId(acc.id, 'acc');
        if (acc.id) accountIdMap.set(acc.id, accId);

        await tx.insert(mockAccounts).values({
          id: accId,
          customerId: custId,
          fipId: acc.fipId,
          fiType: acc.fiType,
          accType: acc.accType,
          linkRefNumber: `${ns}${acc.linkRefNumber}`,
          maskedAccNumber: acc.maskedAccNumber,
          ifscCode: acc.ifscCode ?? null,
          branch: acc.branch ?? null,
          openingBalancePaise: BigInt(acc.openingBalancePaise),
          currentBalancePaise: BigInt(acc.currentBalancePaise),
          metadataJson: acc.metadataJson,
        });
        insertedAccs.push({
          id: accId,
          fiType: acc.fiType,
          ifscCode: acc.ifscCode ?? null,
          metadataJson: acc.metadataJson,
        });

        if (acc.transactions.length > 0) {
          totalTxns += acc.transactions.length;
          await tx.insert(mockTransactions).values(
            acc.transactions.map((t, idx) => ({
              id: t.id ? `${ns}${t.id}` : `txn_${crypto.randomBytes(6).toString('hex')}_${idx}`,
              accountId: accId,
              txnId: t.txnId,
              referenceRrn: t.referenceRrn,
              type: t.type,
              mode: t.mode,
              amountPaise: BigInt(t.amountPaise),
              balanceAfterPaise: BigInt(t.balanceAfterPaise),
              narration: t.narration,
              valueDate: t.valueDate,
              txnTimestamp: new Date(t.txnTimestamp),
            })),
          );
        }

        if (acc.mfHoldings.length > 0) {
          await tx.insert(mockMfHoldings).values(
            acc.mfHoldings.map((m, idx) => ({
              id: m.id ? `${ns}${m.id}` : `mf_${crypto.randomBytes(6).toString('hex')}_${idx}`,
              accountId: accId,
              amc: m.amc,
              registrar: m.registrar,
              schemeCode: m.schemeCode,
              isin: m.isin,
              amfiCode: m.amfiCode,
              schemeName: m.schemeName,
              schemeCategory: m.schemeCategory,
              closingUnits: m.closingUnits,
              nav: m.nav,
              costValuePaise: BigInt(m.costValuePaise),
              currentValuePaise: BigInt(m.currentValuePaise),
              navDate: m.navDate,
            })),
          );
        }

        if (acc.equityHoldings.length > 0) {
          await tx.insert(mockEquityHoldings).values(
            acc.equityHoldings.map((e, idx) => ({
              id: e.id ? `${ns}${e.id}` : `eqh_${crypto.randomBytes(6).toString('hex')}_${idx}`,
              accountId: accId,
              symbol: e.symbol,
              companyName: e.companyName,
              isin: e.isin,
              exchange: e.exchange,
              units: e.units,
              avgBuyPricePaise: BigInt(e.avgBuyPricePaise),
              ltpPaise: BigInt(e.ltpPaise),
              currentValuePaise: BigInt(e.currentValuePaise),
            })),
          );
        }

        if (acc.equityTxns.length > 0) {
          await tx.insert(mockEquityTxns).values(
            acc.equityTxns.map((e, idx) => ({
              id: e.id ? `${ns}${e.id}` : `eqt_${crypto.randomBytes(6).toString('hex')}_${idx}`,
              accountId: accId,
              orderId: e.orderId,
              symbol: e.symbol,
              isin: e.isin,
              exchange: e.exchange,
              txnType: e.txnType,
              units: e.units,
              pricePaise: BigInt(e.pricePaise),
              brokeragePaise: BigInt(e.brokeragePaise),
              sttPaise: BigInt(e.sttPaise),
              txnTimestamp: new Date(e.txnTimestamp),
            })),
          );
        }

        if (acc.gstReturns.length > 0) {
          await tx.insert(mockGstReturns).values(
            acc.gstReturns.map((g, idx) => ({
              id: g.id ? `${ns}${g.id}` : `gst_${crypto.randomBytes(6).toString('hex')}_${idx}`,
              accountId: accId,
              returnType: g.returnType,
              returnPeriod: g.returnPeriod,
              filingDate: g.filingDate,
              dueDate: g.dueDate,
              filedOnTime: g.filedOnTime,
              taxableValuePaise: BigInt(g.taxableValuePaise),
              igstPaise: BigInt(g.igstPaise),
              cgstPaise: BigInt(g.cgstPaise),
              sgstPaise: BigInt(g.sgstPaise),
              itcClaimedPaise: BigInt(g.itcClaimedPaise),
              payloadJson: g.payloadJson,
            })),
          );
        }

        if (acc.insurancePolicies.length > 0) {
          await tx.insert(mockInsurancePolicies).values(
            acc.insurancePolicies.map((pol, idx) => ({
              id: pol.id ? `${ns}${pol.id}` : `ins_${crypto.randomBytes(6).toString('hex')}_${idx}`,
              accountId: accId,
              policyNumber: pol.policyNumber,
              insurerName: pol.insurerName,
              policyType: pol.policyType,
              sumAssuredPaise: BigInt(pol.sumAssuredPaise),
              annualPremiumPaise: BigInt(pol.annualPremiumPaise),
              renewalDate: pol.renewalDate,
              nomineeName: pol.nomineeName,
              taxSection: pol.taxSection,
            })),
          );
        }
      }

      await indexCustomerIdentifiers(tx, targetWorkspaceId, insertedCust, insertedAccs);
    }

    for (const c of snap.consents) {
      await tx.insert(consents).values({
        id: `${ns}${c.id}`,
        workspaceId: targetWorkspaceId,
        consentHandle: `${ns}${c.consentHandle}`,
        consentId: c.consentId ? `${ns}${c.consentId}` : null,
        vua: c.vua,
        status: c.status,
        fetchType: c.fetchType,
        consentMode: c.consentMode,
        fiTypes: c.fiTypes,
        purposeJson: c.purposeJson,
        dataRangeFrom: new Date(c.dataRangeFrom),
        dataRangeTo: new Date(c.dataRangeTo),
        consentStart: new Date(c.consentStart),
        consentExpiry: new Date(c.consentExpiry),
        redirectUrl: c.redirectUrl ?? null,
        webhookUrl: c.webhookUrl ?? null,
        linkedAccountIds: c.linkedAccountIds.map((aid) => accountIdMap.get(aid) ?? `${ns}${aid}`),
        artefactJson: c.artefactJson ?? null,
        signedConsentJws: c.signedConsentJws ?? null,
        useCount: c.useCount,
        traceId: c.traceId,
      });
    }

    for (const q of snap.upiQrs) {
      await tx.insert(upiQrs).values({
        id: `${ns}${q.id}`,
        workspaceId: targetWorkspaceId,
        qrType: q.qrType,
        status: q.status,
        merchantRefId: q.merchantRefId ?? null,
        payeeVpa: q.payeeVpa,
        payeeName: q.payeeName,
        amountPaise: q.amountPaise ? BigInt(q.amountPaise) : null,
        minAmountPaise: q.minAmountPaise ? BigInt(q.minAmountPaise) : null,
        note: q.note ?? null,
        mcc: q.mcc,
        upiUri: q.upiUri,
        tpvAccountNumber: q.tpvAccountNumber ?? null,
        tpvIfsc: q.tpvIfsc ?? null,
        expiresAt: q.expiresAt ? new Date(q.expiresAt) : null,
      });
    }

    for (const m of snap.upiMandates) {
      await tx.insert(upiMandates).values({
        id: `${ns}${m.id}`,
        workspaceId: targetWorkspaceId,
        status: m.status,
        vpa: m.vpa,
        maxAmountPaise: BigInt(m.maxAmountPaise),
        frequency: m.frequency,
        startDate: m.startDate,
        endDate: m.endDate,
        lastPreDebitNotifiedAt: m.lastPreDebitNotifiedAt
          ? new Date(m.lastPreDebitNotifiedAt)
          : null,
      });
    }

    await tx
      .insert(payoutTreasuryAccounts)
      .values({
        workspaceId: targetWorkspaceId,
        accountNumber:
          targetWorkspaceId === 'dev_sandbox_01'
            ? '990011223344'
            : `99${crypto.createHash('sha256').update(targetWorkspaceId).digest('hex').slice(0, 10).replace(/[a-f]/g, (c) => String(c.charCodeAt(0) % 10))}`,
        ifscCode: 'TRST0000001',
        balancePaise: BigInt(snap.payoutAccount.balancePaise),
        reservedPaise: BigInt(snap.payoutAccount.reservedPaise ?? '0'),
      })
      .onConflictDoUpdate({
        target: payoutTreasuryAccounts.workspaceId,
        set: {
          balancePaise: BigInt(snap.payoutAccount.balancePaise),
          reservedPaise: BigInt(snap.payoutAccount.reservedPaise ?? '0'),
          updatedAt: new Date(),
        },
      });

    for (const c of snap.payoutContacts) {
      await tx.insert(payoutContacts).values({
        id: `${ns}${c.id}`,
        workspaceId: targetWorkspaceId,
        name: c.name,
        email: c.email ?? null,
        phone: c.phone ?? null,
        contactType: c.contactType,
        referenceId: c.referenceId ?? null,
        active: c.active,
      });
    }

    for (const fa of snap.payoutFundAccounts) {
      await tx.insert(payoutFundAccounts).values({
        id: `${ns}${fa.id}`,
        workspaceId: targetWorkspaceId,
        contactId: `${ns}${fa.contactId}`,
        accountType: fa.accountType,
        bankAccountName: fa.bankAccountName ?? null,
        bankAccountNumber: fa.bankAccountNumber ?? null,
        bankIfsc: fa.bankIfsc ?? null,
        vpaAddress: fa.vpaAddress ?? null,
        active: fa.active,
      });
    }

    for (const em of snap.enachMandates) {
      await tx.insert(enachMandates).values({
        id: `${ns}${em.id}`,
        workspaceId: targetWorkspaceId,
        umrn: em.umrn ? `${ns}${em.umrn}` : null,
        status: em.status,
        authMode: em.authMode,
        customerName: em.customerName,
        customerEmail: em.customerEmail ?? null,
        customerMobile: em.customerMobile,
        bankCode: em.bankCode,
        ifscCode: em.ifscCode,
        accountNumber: em.accountNumber,
        accountType: em.accountType,
        amountType: em.amountType,
        maxAmountPaise: BigInt(em.maxAmountPaise),
        frequency: em.frequency,
        categoryCode: em.categoryCode,
        startDate: em.startDate,
        endDate: em.endDate,
        redirectUrl: em.redirectUrl ?? null,
      });
    }
  });

  const payoutInr = (Number(BigInt(snap.payoutAccount.balancePaise)) / 100).toFixed(2);

  return {
    importedWorkspaceId: targetWorkspaceId,
    summary: {
      personas: snap.personas.length,
      accounts: totalAccounts,
      transactions: totalTxns,
      mandates: snap.upiMandates.length + snap.enachMandates.length,
      contacts: snap.payoutContacts.length,
      payoutBalanceInr: payoutInr,
    },
  };
}
