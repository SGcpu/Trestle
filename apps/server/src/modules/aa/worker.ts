import crypto from 'node:crypto';
import { and, asc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import { paiseToInrString } from '@opensetu/shared';
import type { DbConnection } from '../../db/client.js';
import {
  consents,
  fiSessions,
  fipInstitutions,
  mockAccounts,
  mockCustomers,
  mockEquityHoldings,
  mockEquityTxns,
  mockGstReturns,
  mockInsurancePolicies,
  mockMfHoldings,
  mockTransactions,
  workspaces,
} from '../../db/schema.js';
import { encryptRebitPayload, generateX25519KeyPair } from '../../crypto/rebit-ecdh.js';
import { enqueueWebhook } from '../webhooks/service.js';

export async function processFiSessions(conn: DbConnection): Promise<void> {
  const { db } = conn;
  const claimed = await db.execute(sql`
    UPDATE fi_sessions
    SET status = 'PROCESSING'
    WHERE id IN (
      SELECT id FROM fi_sessions
      WHERE status = 'PENDING'
      ORDER BY created_at ASC
      LIMIT 10
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id
  `);
  const claimedIds = (claimed.rows as Array<{ id: string }>).map((r) => r.id);
  if (claimedIds.length === 0) return;

  const pending = await db
    .select()
    .from(fiSessions)
    .where(inArray(fiSessions.id, claimedIds));

  for (const session of pending) {

    const [consentRows, wsRows] = await Promise.all([
      db.select().from(consents).where(eq(consents.id, session.consentId)).limit(1),
      db.select().from(workspaces).where(eq(workspaces.id, session.workspaceId)).limit(1),
    ]);

    if (consentRows.length === 0 || wsRows.length === 0) {
      await db
        .update(fiSessions)
        .set({ status: 'FAILED', errorCode: 'CONSENT_NOT_FOUND', completedAt: new Date() })
        .where(eq(fiSessions.id, session.id));
      continue;
    }

    const consent = consentRows[0];
    const ws = wsRows[0];
    const linkedIds = consent.linkedAccountIds || [];

    const accounts =
      linkedIds.length > 0
        ? await db.select().from(mockAccounts).where(inArray(mockAccounts.id, linkedIds))
        : [];

    if (accounts.length === 0) {
      await db
        .update(fiSessions)
        .set({ status: 'FAILED', errorCode: 'NO_LINKED_ACCOUNTS', completedAt: new Date() })
        .where(eq(fiSessions.id, session.id));
      continue;
    }

    const fipIds = [...new Set(accounts.map((a) => a.fipId))];
    const fips = await db
      .select()
      .from(fipInstitutions)
      .where(inArray(fipInstitutions.id, fipIds));
    const fipMap = new Map(fips.map((f) => [f.id, f]));

    const custIds = [...new Set(accounts.map((a) => a.customerId))];
    const customers = await db
      .select()
      .from(mockCustomers)
      .where(inArray(mockCustomers.id, custIds));
    const custMap = new Map(customers.map((c) => [c.id, c]));

    const fiBundles: Record<string, unknown>[] = [];
    const fipErrors: Array<{ fipId: string; errorCode: string; message: string }> = [];

    for (const acc of accounts) {
      const fip = fipMap.get(acc.fipId);
      if (!fip || fip.status === 'OFFLINE') {
        fipErrors.push({
          fipId: acc.fipId,
          errorCode: 'FIP_OFFLINE',
          message: `FIP ${acc.fipId} is currently OFFLINE`,
        });
        continue;
      }

      const cust = custMap.get(acc.customerId);
      const holder = cust
        ? {
            name: cust.fullName,
            dob: cust.dob,
            mobile: cust.mobile,
            email: cust.email,
            pan: cust.pan,
            address: cust.address,
          }
        : {};

      if (acc.fiType === 'DEPOSIT') {
        const txns = await db
          .select()
          .from(mockTransactions)
          .where(
            and(
              eq(mockTransactions.accountId, acc.id),
              gte(mockTransactions.txnTimestamp, session.dataRangeFrom),
              lte(mockTransactions.txnTimestamp, session.dataRangeTo),
            ),
          )
          .orderBy(asc(mockTransactions.txnTimestamp));

        const windowOpeningPaise =
          txns.length > 0
            ? txns[0].type === 'CREDIT'
              ? txns[0].balanceAfterPaise - txns[0].amountPaise
              : txns[0].balanceAfterPaise + txns[0].amountPaise
            : acc.openingBalancePaise;
        const windowClosingPaise =
          txns.length > 0 ? txns[txns.length - 1].balanceAfterPaise : acc.currentBalancePaise;

        fiBundles.push({
          fipId: acc.fipId,
          fiType: 'DEPOSIT',
          maskedAccNumber: acc.maskedAccNumber,
          linkRefNumber: acc.linkRefNumber,
          Profile: { Holders: { Holder: [holder] } },
          Summary: {
            currentBalance: paiseToInrString(windowClosingPaise),
            openingBalance: paiseToInrString(windowOpeningPaise),
            currency: 'INR',
            branch: acc.branch,
            ifscCode: acc.ifscCode,
            type: acc.accType,
            status: 'ACTIVE',
          },
          Transactions: {
            startDate: session.dataRangeFrom.toISOString(),
            endDate: session.dataRangeTo.toISOString(),
            Transaction: txns.map((t) => ({
              txnId: t.txnId,
              type: t.type,
              mode: t.mode,
              amount: paiseToInrString(t.amountPaise),
              currentBalance: paiseToInrString(t.balanceAfterPaise),
              transactionTimestamp: t.txnTimestamp.toISOString(),
              valueDate: t.valueDate,
              narration: t.narration,
              reference: t.referenceRrn,
            })),
          },
        });
      } else if (acc.fiType === 'TERM_DEPOSIT') {
        fiBundles.push({
          fipId: acc.fipId,
          fiType: 'TERM_DEPOSIT',
          maskedAccNumber: acc.maskedAccNumber,
          linkRefNumber: acc.linkRefNumber,
          Profile: { Holders: { Holder: [holder] } },
          Summary: {
            principalAmount: paiseToInrString(acc.openingBalancePaise),
            currentValue: paiseToInrString(acc.currentBalancePaise),
            currency: 'INR',
            branch: acc.branch,
            ifscCode: acc.ifscCode,
            ...acc.metadataJson,
          },
        });
      } else if (acc.fiType === 'MUTUAL_FUNDS') {
        const holdings = await db
          .select()
          .from(mockMfHoldings)
          .where(eq(mockMfHoldings.accountId, acc.id));

        const totalCostPaise = holdings.reduce((sum, h) => sum + h.costValuePaise, 0n);
        const totalCurrentPaise = holdings.reduce((sum, h) => sum + h.currentValuePaise, 0n);

        fiBundles.push({
          fipId: acc.fipId,
          fiType: 'MUTUAL_FUNDS',
          maskedAccNumber: acc.maskedAccNumber,
          linkRefNumber: acc.linkRefNumber,
          Profile: { Holders: { Holder: [holder] } },
          Summary: {
            costValue: paiseToInrString(totalCostPaise),
            currentValue: paiseToInrString(totalCurrentPaise),
            currency: 'INR',
            ...acc.metadataJson,
            Holdings: {
              Holding: holdings.map((h) => ({
                amc: h.amc,
                registrar: h.registrar,
                schemeCode: h.schemeCode,
                isin: h.isin,
                amfiCode: h.amfiCode,
                schemeName: h.schemeName,
                schemeCategory: h.schemeCategory,
                closingUnits: h.closingUnits,
                nav: h.nav,
                costValue: paiseToInrString(h.costValuePaise),
                currentValue: paiseToInrString(h.currentValuePaise),
                navDate: h.navDate,
              })),
            },
          },
        });
      } else if (acc.fiType === 'EQUITIES') {
        const eqHoldings = await db
          .select()
          .from(mockEquityHoldings)
          .where(eq(mockEquityHoldings.accountId, acc.id));
        const eqTxns = await db
          .select()
          .from(mockEquityTxns)
          .where(eq(mockEquityTxns.accountId, acc.id))
          .orderBy(asc(mockEquityTxns.txnTimestamp));

        const totalCurrent = eqHoldings.reduce((s, h) => s + h.currentValuePaise, 0n);
        fiBundles.push({
          fipId: acc.fipId,
          fiType: 'EQUITIES',
          maskedAccNumber: acc.maskedAccNumber,
          linkRefNumber: acc.linkRefNumber,
          Profile: { Holders: { Holder: [holder] } },
          Summary: {
            currentValue: paiseToInrString(totalCurrent),
            currency: 'INR',
            ...acc.metadataJson,
            Investment: {
              Holdings: {
                Holding: eqHoldings.map((h) => ({
                  symbol: h.symbol,
                  companyName: h.companyName,
                  isin: h.isin,
                  exchange: h.exchange,
                  units: h.units,
                  avgBuyPrice: paiseToInrString(h.avgBuyPricePaise),
                  lastTradedPrice: paiseToInrString(h.ltpPaise),
                  currentValue: paiseToInrString(h.currentValuePaise),
                })),
              },
            },
          },
          Transactions: {
            Transaction: eqTxns.map((t) => ({
              orderId: t.orderId,
              symbol: t.symbol,
              isin: t.isin,
              exchange: t.exchange,
              type: t.txnType,
              units: t.units,
              rate: paiseToInrString(t.pricePaise),
              brokerage: paiseToInrString(t.brokeragePaise),
              stt: paiseToInrString(t.sttPaise),
              txnTimestamp: t.txnTimestamp.toISOString(),
            })),
          },
        });
      } else if (acc.fiType === 'GST') {
        const returns = await db
          .select()
          .from(mockGstReturns)
          .where(eq(mockGstReturns.accountId, acc.id));

        const gstr1 = returns.filter((r) => r.returnType === 'GSTR1');
        const gstr3b = returns.filter((r) => r.returnType === 'GSTR3B');
        const totalTurnover = gstr3b.reduce((s, r) => s + r.taxableValuePaise, 0n);
        const totalTax = gstr3b.reduce((s, r) => s + r.igstPaise + r.cgstPaise + r.sgstPaise, 0n);
        const totalItc = gstr3b.reduce((s, r) => s + r.itcClaimedPaise, 0n);
        const onTimeCount = returns.filter((r) => r.filedOnTime).length;

        fiBundles.push({
          fipId: acc.fipId,
          fiType: 'GST',
          maskedAccNumber: acc.maskedAccNumber,
          linkRefNumber: acc.linkRefNumber,
          Profile: { ...acc.metadataJson, Holders: { Holder: [holder] } },
          Summary: {
            annualTaxableTurnover: paiseToInrString(totalTurnover),
            totalTaxPaid: paiseToInrString(totalTax),
            totalItcClaimed: paiseToInrString(totalItc),
            onTimeFilingPct: returns.length > 0 ? Math.round((onTimeCount / returns.length) * 100) : 100,
          },
          Transactions: {
            GSTR1: gstr1.map((r) => ({
              returnPeriod: r.returnPeriod,
              filingDate: r.filingDate,
              dueDate: r.dueDate,
              filedOnTime: r.filedOnTime,
              taxableValue: paiseToInrString(r.taxableValuePaise),
              igst: paiseToInrString(r.igstPaise),
              ...r.payloadJson,
            })),
            GSTR3B: gstr3b.map((r) => ({
              returnPeriod: r.returnPeriod,
              filingDate: r.filingDate,
              dueDate: r.dueDate,
              filedOnTime: r.filedOnTime,
              taxableValue: paiseToInrString(r.taxableValuePaise),
              igst: paiseToInrString(r.igstPaise),
              itcClaimed: paiseToInrString(r.itcClaimedPaise),
              ...r.payloadJson,
            })),
          },
        });
      } else if (acc.fiType === 'NPS') {
        fiBundles.push({
          fipId: acc.fipId,
          fiType: 'NPS',
          maskedAccNumber: acc.maskedAccNumber,
          linkRefNumber: acc.linkRefNumber,
          Profile: { Holders: { Holder: [holder] }, pran: (acc.metadataJson as { pran?: string }).pran },
          Summary: {
            currentValue: paiseToInrString(acc.currentBalancePaise),
            currency: 'INR',
            ...acc.metadataJson,
          },
        });
      } else if (acc.fiType === 'RECURRING_DEPOSIT') {
        fiBundles.push({
          fipId: acc.fipId,
          fiType: 'RECURRING_DEPOSIT',
          maskedAccNumber: acc.maskedAccNumber,
          linkRefNumber: acc.linkRefNumber,
          Profile: { Holders: { Holder: [holder] } },
          Summary: {
            currentValue: paiseToInrString(acc.currentBalancePaise),
            currency: 'INR',
            ...acc.metadataJson,
          },
        });
      } else if (acc.fiType === 'INSURANCE_POLICIES') {
        const policies = await db
          .select()
          .from(mockInsurancePolicies)
          .where(eq(mockInsurancePolicies.accountId, acc.id));

        fiBundles.push({
          fipId: acc.fipId,
          fiType: 'INSURANCE_POLICIES',
          maskedAccNumber: acc.maskedAccNumber,
          linkRefNumber: acc.linkRefNumber,
          Profile: { Holders: { Holder: [holder] } },
          Summary: {
            policyCount: policies.length,
            Policies: policies.map((p) => ({
              policyNumber: p.policyNumber,
              insurerName: p.insurerName,
              policyType: p.policyType,
              sumAssured: paiseToInrString(p.sumAssuredPaise),
              annualPremium: paiseToInrString(p.annualPremiumPaise),
              renewalDate: p.renewalDate,
              nomineeName: p.nomineeName,
              taxSection: p.taxSection,
            })),
          },
        });
      }
    }

    if (fiBundles.length === 0 && fipErrors.length > 0) {
      await db
        .update(fiSessions)
        .set({
          status: 'FAILED',
          errorCode: 'FIP_OFFLINE',
          payloadJson: { fipErrors },
          completedAt: new Date(),
        })
        .where(eq(fiSessions.id, session.id));

      await enqueueWebhook(db, ws, 'FI_SESSION_FAILED', {
        sessionId: session.id,
        consentId: consent.id,
        status: 'FAILED',
        fipErrors,
      });
      continue;
    }

    let fipKeyMaterial: Record<string, unknown> | null = null;
    let encryptedFI: string | undefined;
    let cryptoDebugTrace: Record<string, unknown> | null = null;

    const fiuKm = session.fiuKeyMaterial as {
      DHPublicKey?: { KeyValue?: string };
      Nonce?: string;
    } | null;

    if (fiuKm?.DHPublicKey?.KeyValue && fiuKm?.Nonce) {
      const fipKeys = generateX25519KeyPair();
      const fipNonceB64 = crypto.randomBytes(32).toString('base64');
      const plaintextJson = JSON.stringify(fiBundles);

      const encResult = encryptRebitPayload({
        plaintextJson,
        senderPrivateKeyPkcs8B64: fipKeys.privateKeyPkcs8B64,
        recipientPublicKeyB64: fiuKm.DHPublicKey.KeyValue,
        senderNonceB64: fipNonceB64,
        recipientNonceB64: fiuKm.Nonce,
      });

      encryptedFI = encResult.encryptedBase64;
      cryptoDebugTrace = {
        ...encResult.trace,
        fipPublicKeySpkiB64: fipKeys.publicKeySpkiB64,
        fipNonceB64,
      };
      fipKeyMaterial = {
        cryptoAlg: 'ECDH',
        curve: 'Curve25519',
        DHPublicKey: {
          expiry: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          KeyValue: fipKeys.publicKeySpkiB64,
        },
        Nonce: fipNonceB64,
      };
    }

    const finalStatus = fipErrors.length > 0 ? 'PARTIAL' : 'COMPLETED';
    const payloadJson: Record<string, unknown> =
      session.cryptoMode === 'STRICT_REBIT'
        ? {
            encryptedFI,
            ...(fipErrors.length > 0 ? { fipErrors } : {}),
          }
        : {
            data: fiBundles,
            ...(encryptedFI ? { encryptedFI } : {}),
            ...(fipErrors.length > 0 ? { fipErrors } : {}),
          };

    await db
      .update(fiSessions)
      .set({
        status: finalStatus,
        fipKeyMaterial,
        payloadJson,
        cryptoDebugTrace,
        completedAt: new Date(),
      })
      .where(eq(fiSessions.id, session.id));

    await enqueueWebhook(db, ws, 'FI_DATA_READY', {
      sessionId: session.id,
      consentId: consent.id,
      status: finalStatus,
    });
  }
}
