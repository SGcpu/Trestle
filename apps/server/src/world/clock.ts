import crypto from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import type { AppDatabase } from '../db/client.js';
import {
  bbpsBills,
  bureauProfiles,
  enachMandates,
  enachPresentments,
  mockAccounts,
  mockCustomers,
  mockMfHoldings,
  upiMandates,
  workspaces,
} from '../db/schema.js';
import { enqueueWebhook } from '../modules/webhooks/service.js';
import { generateUmrn } from '../modules/enach/routes.js';
import type { BureauEnquiry, BureauTradeline } from '../modules/bureau/seed.js';
import { resolveIdentity } from './identity-graph.js';
import { executeTransfer } from './clearing-house.js';
import {
  onEnachPresentmentReturned,
  onEnachPresentmentSettled,
  recalculateBureauScore,
  recordCausalEvent,
} from './causal-dag.js';

export interface ClockAdvanceResult {
  previousVirtualNow: string;
  newVirtualNow: string;
  daysAdvanced: number;
  eventsExecuted: {
    salariesCredited: number;
    enachSettled: number;
    enachBounced: number;
    sipsExecuted: number;
    bbpsBillsGenerated: number;
    bureauScoresUpdated: number;
  };
}

export async function advanceVirtualClock(
  db: AppDatabase,
  workspaceId: string,
  daysToAdvance: number,
): Promise<ClockAdvanceResult> {
  const [ws] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  if (!ws) {
    throw new Error(`Workspace ${workspaceId} not found`);
  }

  const oldVirtualNow = new Date(ws.virtualNow);
  const newVirtualNow = new Date(oldVirtualNow.getTime() + daysToAdvance * 86_400_000);

  let salariesCredited = 0;
  let enachSettled = 0;
  let enachBounced = 0;
  let sipsExecuted = 0;
  let bbpsBillsGenerated = 0;
  let bureauScoresUpdated = 0;

  const customers = await db
    .select()
    .from(mockCustomers)
    .where(eq(mockCustomers.workspaceId, workspaceId));

  const activeMandates = await db
    .select()
    .from(enachMandates)
    .where(and(eq(enachMandates.workspaceId, workspaceId), eq(enachMandates.status, 'ACTIVE')));

  const activeUpiMandates = await db
    .select()
    .from(upiMandates)
    .where(and(eq(upiMandates.workspaceId, workspaceId), eq(upiMandates.status, 'ACTIVE')));

  // Iterate day-by-day from oldVirtualNow + 1d to newVirtualNow
  for (let d = 1; d <= daysToAdvance; d++) {
    const tickDate = new Date(oldVirtualNow.getTime() + d * 86_400_000);
    const dayOfMonth = tickDate.getUTCDate();

    // Day 1: Monthly Salary / Pension Credits
    if (dayOfMonth === 1) {
      for (const cust of customers) {
        const dna = cust.dnaProfileJson as { monthlyNetIncomeInr?: number; employmentType?: string } | null;
        let salaryPaise = 0n;
        if (dna?.monthlyNetIncomeInr) {
          salaryPaise = BigInt(Math.round(dna.monthlyNetIncomeInr * 100));
        } else if (cust.vua === '9876543210@openaa') {
          salaryPaise = 14500000n; // Aarav ₹1,45,000
        } else if (cust.vua === '9876500007@openaa') {
          salaryPaise = 4200000n; // Suresh pension ₹42,000
        }
        if (salaryPaise <= 0n) continue;

        const [depAcc] = await db
          .select()
          .from(mockAccounts)
          .where(and(eq(mockAccounts.customerId, cust.id), eq(mockAccounts.fiType, 'DEPOSIT')))
          .limit(1);
        if (!depAcc) continue;

        const utr = `SAL${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
        const clr = await executeTransfer(db, {
          workspaceId,
          rail: 'SALARY',
          utr,
          source: { type: 'EXTERNAL_WORLD', label: 'Employer Payroll' },
          destination: { type: 'MOCK_ACCOUNT', accountId: depAcc.id },
          amountPaise: salaryPaise,
          narrationDebit: `PAYROLL/${utr}/${cust.fullName}`,
          narrationCredit: `NEFT/CR/${utr}/MONTHLY SALARY/${cust.fullName.toUpperCase()}`,
          effectiveAt: tickDate,
        });
        if (clr.ok) salariesCredited++;
      }
    }

    // Day 5: Execute all ACTIVE eNACH mandates against live balances
    if (dayOfMonth === 5) {
      for (const m of activeMandates) {
        const res = await resolveIdentity(
          db,
          workspaceId,
          'ACCOUNT_IFSC',
          `${m.accountNumber}:${m.ifscCode}`,
        );
        if (res.tier !== 'LIVE_ENTITY' || !res.account) continue;

        const debitAmount = m.maxAmountPaise / 2n > 0n ? m.maxAmountPaise / 2n : m.maxAmountPaise;
        const prsId = `prs_${crypto.randomBytes(8).toString('hex')}`;
        const utr = `${crypto.randomInt(100000000000, 999999999999)}`;
        const clr = await executeTransfer(db, {
          workspaceId,
          rail: 'ENACH',
          utr,
          source: { type: 'MOCK_ACCOUNT', accountId: res.account.id },
          destination: { type: 'EXTERNAL_WORLD', label: `eNACH ${m.umrn}` },
          amountPaise: debitAmount,
          enforceBalance: true,
          narrationDebit: `ACH D-${m.umrn || generateUmrn(m.bankCode)}-${m.categoryCode}`,
          narrationCredit: `ACH/CR/${utr}`,
          relatedObjectId: prsId,
          effectiveAt: tickDate,
        });

        const status = clr.ok ? 'SETTLED' : 'RETURNED';
        const [prsRow] = await db
          .insert(enachPresentments)
          .values({
            id: prsId,
            workspaceId,
            batchId: `clock_${tickDate.toISOString().slice(0, 10)}`,
            mandateId: m.id,
            umrn: m.umrn || 'UNASSIGNED',
            amountPaise: debitAmount,
            presentmentDate: tickDate.toISOString().slice(0, 10),
            status,
            npciCode: clr.ok ? null : '04',
            npciCategory: clr.ok ? null : 'CAPACITY_RETURN',
            npciReason: clr.ok ? null : 'Insufficient Balance',
            utr: clr.ok ? utr : null,
            settledAt: clr.ok ? tickDate : null,
          })
          .returning();

        if (clr.ok) {
          enachSettled++;
          await onEnachPresentmentSettled(db, workspaceId, res.customer, m, prsRow, tickDate);
          await enqueueWebhook(db, ws, 'ENACH_PRESENTMENT_SETTLED', {
            presentmentId: prsRow.id,
            mandateId: m.id,
            umrn: m.umrn,
            status: 'SETTLED',
          });
        } else {
          enachBounced++;
          await onEnachPresentmentReturned(
            db,
            workspaceId,
            res.customer,
            res.account.id,
            m,
            prsRow,
            tickDate,
          );
          await enqueueWebhook(db, ws, 'ENACH_PRESENTMENT_RETURNED', {
            presentmentId: prsRow.id,
            mandateId: m.id,
            umrn: m.umrn,
            npciCode: '04',
            status: 'RETURNED',
          });
        }
      }
    }

    // Day 10: Execute ACTIVE UPI AutoPay SIPs & update MF NAV/Units
    if (dayOfMonth === 10) {
      for (const um of activeUpiMandates) {
        const res = await resolveIdentity(db, workspaceId, 'VPA', um.vpa);
        if (res.tier !== 'LIVE_ENTITY' || !res.account) continue;

        const utr = `SIP${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
        const clr = await executeTransfer(db, {
          workspaceId,
          rail: 'SIP',
          utr,
          source: { type: 'MOCK_ACCOUNT', accountId: res.account.id },
          destination: { type: 'EXTERNAL_WORLD', label: 'Mutual Fund AMC' },
          amountPaise: um.maxAmountPaise,
          enforceBalance: true,
          narrationDebit: `UPI/DR/${utr}/MF SIP/${um.id}`,
          narrationCredit: `SIP/CR/${utr}`,
          relatedObjectId: um.id,
          effectiveAt: tickDate,
        });

        if (clr.ok) {
          sipsExecuted++;
          const mfAcc = res.allAccounts.find((a) => a.fiType === 'MUTUAL_FUNDS');
          if (mfAcc) {
            const [holding] = await db
              .select()
              .from(mockMfHoldings)
              .where(eq(mockMfHoldings.accountId, mfAcc.id))
              .limit(1);
            if (holding) {
              const prevNav = Number(holding.nav) || 100;
              const drift = 1 + (crypto.randomInt(-150, 151) / 10000); // ±1.5%
              const nextNav = Math.max(10, prevNav * drift);
              const addedUnits = Number(um.maxAmountPaise) / 100 / nextNav;
              const nextUnits = Number(holding.closingUnits) + addedUnits;
              const nextCost = holding.costValuePaise + um.maxAmountPaise;
              const nextCurrent = BigInt(Math.round(nextUnits * nextNav * 100));

              await db
                .update(mockMfHoldings)
                .set({
                  closingUnits: nextUnits.toFixed(4),
                  nav: nextNav.toFixed(4),
                  costValuePaise: nextCost,
                  currentValuePaise: nextCurrent,
                  navDate: tickDate.toISOString().slice(0, 10),
                })
                .where(eq(mockMfHoldings.id, holding.id));
            }
          }
        }
      }
    }

    // Day 15: Generate fresh unpaid BBPS bill for billing cycle
    if (dayOfMonth === 15) {
      await db.insert(bbpsBills).values({
        id: `bill_${crypto.randomBytes(6).toString('hex')}`,
        workspaceId,
        billerId: 'BESCOM0000KAR01',
        consumerNumber: `987654${String(tickDate.getUTCMonth() + 1).padStart(2, '0')}1`,
        billNumber: `BES-${tickDate.getUTCFullYear()}${String(tickDate.getUTCMonth() + 1).padStart(2, '0')}`,
        customerName: customers[0]?.fullName || 'Sandbox Consumer',
        amountPaise: 185000n,
        dueDate: new Date(tickDate.getTime() + 10 * 86_400_000).toISOString().slice(0, 10),
        status: 'FETCHED',
      });
      bbpsBillsGenerated++;
    }

    // Month-End Rollover: shift Bureau 36m DPD grids by 1 month and recalculate scores
    const nextDay = new Date(tickDate.getTime() + 86_400_000);
    if (nextDay.getUTCDate() === 1) {
      const ym = `${tickDate.getUTCFullYear()}-${String(tickDate.getUTCMonth() + 1).padStart(2, '0')}`;
      const profiles = await db
        .select()
        .from(bureauProfiles)
        .where(eq(bureauProfiles.workspaceId, workspaceId));

      for (const bp of profiles) {
        const tradelines = (bp.tradelinesJson as unknown as BureauTradeline[]) || [];
        if (tradelines.length === 0) continue;

        const enquiries = (bp.enquiriesJson as unknown as BureauEnquiry[]) || [];
        const updatedTls = tradelines.map((tl) => {
          const grid = [...(tl.dpdHistory36m || [])];
          if (!grid.some((c) => c.month === ym)) {
            grid.push({ month: ym, dpd: '000' });
            if (grid.length > 36) grid.shift();
          }
          return { ...tl, dpdHistory36m: grid };
        });

        const scored = recalculateBureauScore(updatedTls, enquiries, tickDate);
        await db
          .update(bureauProfiles)
          .set({
            tradelinesJson: updatedTls as unknown as Array<Record<string, unknown>>,
            score: scored.score,
            scoreBand: scored.scoreBand,
            updatedAt: new Date(),
          })
          .where(eq(bureauProfiles.id, bp.id));
        bureauScoresUpdated++;
      }
    }
  }

  await db
    .update(workspaces)
    .set({ virtualNow: newVirtualNow, updatedAt: new Date() })
    .where(eq(workspaces.id, workspaceId));

  await recordCausalEvent(db, {
    workspaceId,
    customerId: null,
    triggerEvent: 'CLOCK_ADVANCED',
    effectiveAt: newVirtualNow,
    sideEffects: [
      {
        target: `workspace:${workspaceId}`,
        action: 'TIME_WARP',
        summary: `Advanced +${daysToAdvance}d (${salariesCredited} salaries, ${enachSettled} eNACH settled, ${enachBounced} bounced, ${sipsExecuted} SIPs)`,
      },
    ],
  });

  return {
    previousVirtualNow: oldVirtualNow.toISOString(),
    newVirtualNow: newVirtualNow.toISOString(),
    daysAdvanced: daysToAdvance,
    eventsExecuted: {
      salariesCredited,
      enachSettled,
      enachBounced,
      sipsExecuted,
      bbpsBillsGenerated,
      bureauScoresUpdated,
    },
  };
}
