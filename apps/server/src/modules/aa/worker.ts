import crypto from 'node:crypto';
import { and, asc, eq, gte, inArray, lte } from 'drizzle-orm';
import { paiseToInrString } from '@opensetu/shared';
import type { DbConnection } from '../../db/client.js';
import {
  consents,
  fiSessions,
  fipInstitutions,
  mockAccounts,
  mockCustomers,
  mockMfHoldings,
  mockTransactions,
  workspaces,
} from '../../db/schema.js';
import { encryptRebitPayload, generateX25519KeyPair } from '../../crypto/rebit-ecdh.js';
import { enqueueWebhook } from '../webhooks/service.js';

export async function processFiSessions(conn: DbConnection): Promise<void> {
  const { db } = conn;
  const pending = await db
    .select()
    .from(fiSessions)
    .where(eq(fiSessions.status, 'PENDING'))
    .limit(10);

  for (const session of pending) {
    await db
      .update(fiSessions)
      .set({ status: 'PROCESSING' })
      .where(eq(fiSessions.id, session.id));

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

        fiBundles.push({
          fipId: acc.fipId,
          fiType: 'DEPOSIT',
          maskedAccNumber: acc.maskedAccNumber,
          linkRefNumber: acc.linkRefNumber,
          Profile: { Holders: { Holder: [holder] } },
          Summary: {
            currentBalance: paiseToInrString(acc.currentBalancePaise),
            openingBalance: paiseToInrString(acc.openingBalancePaise),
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
