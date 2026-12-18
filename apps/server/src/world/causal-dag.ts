import crypto from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import type { AppDatabase } from '../db/client.js';
import { bureauProfiles, worldCausalEvents } from '../db/schema.js';
import { observabilityHub } from '../modules/observability/hub.js';
import type { BureauEnquiry, BureauTradeline } from '../modules/bureau/seed.js';
import { executeTransfer } from './clearing-house.js';

export interface CausalSideEffect {
  target: string;
  action: string;
  summary: string;
  delta?: string;
}

export function recalculateBureauScore(
  tradelines: BureauTradeline[],
  enquiries: BureauEnquiry[],
  referenceNow: Date = new Date(),
): { score: number; scoreBand: string; scoreFactors: string[] } {
  if (!tradelines || tradelines.length === 0) {
    return {
      score: -1,
      scoreBand: 'NTC',
      scoreFactors: ['New to Credit — no active or closed tradelines'],
    };
  }

  // 1. H_pay (35%): last 24 months of dpdHistory36m
  let hPay = 1.0;
  for (const tl of tradelines) {
    const recent24 = (tl.dpdHistory36m || []).slice(-24);
    for (const cell of recent24) {
      if (cell.dpd === '030') hPay -= 0.08;
      else if (cell.dpd === '060') hPay -= 0.18;
      else if (cell.dpd === '090' || cell.dpd === '120+') hPay -= 0.32;
    }
  }
  hPay = Math.max(0, Math.min(1, hPay));

  // 2. U_cred (30%): aggregate credit card utilization
  let cardBal = 0;
  let cardLimit = 0;
  let hasCard = false;
  for (const tl of tradelines) {
    if (tl.status === 'ACTIVE' && tl.accountType === 'CREDIT_CARD') {
      hasCard = true;
      cardBal += Number(BigInt(tl.currentBalancePaise || '0'));
      cardLimit += Number(BigInt(tl.creditLimitPaise || '0'));
    }
  }
  let uCred = 0.8;
  if (hasCard && cardLimit > 0) {
    const u = cardBal / cardLimit;
    if (u <= 0.3) uCred = 1.0;
    else if (u >= 1.0) uCred = 0.1;
    else uCred = 1.0 - ((u - 0.3) / 0.7) * 0.9;
  }

  // 3. V_age (15%): oldest tradeline months / 84
  let oldestMonths = 1;
  const nowMs = referenceNow.getTime();
  for (const tl of tradelines) {
    const ms = Date.parse(tl.openDate);
    if (!Number.isNaN(ms)) {
      const m = Math.max(1, Math.round((nowMs - ms) / (30.4375 * 86_400_000)));
      if (m > oldestMonths) oldestMonths = m;
    }
  }
  const vAge = Math.min(1.0, oldestMonths / 84);

  // 4. M_mix (10%): both secured & unsecured
  const securedTypes = new Set(['HOME_LOAN', 'AUTO_LOAN']);
  const unsecuredTypes = new Set(['CREDIT_CARD', 'PERSONAL_LOAN', 'CONSUMER_LOAN', 'BUSINESS_LOAN']);
  const hasSecured = tradelines.some((t) => securedTypes.has(t.accountType));
  const hasUnsecured = tradelines.some((t) => unsecuredTypes.has(t.accountType));
  const mMix = hasSecured && hasUnsecured ? 1.0 : 0.65;

  // 5. E_inq (10%): enquiries in last 90 days
  const cutoff90 = nowMs - 90 * 86_400_000;
  const enq90 = enquiries.filter((e) => {
    const ms = Date.parse(e.date);
    return !Number.isNaN(ms) && ms >= cutoff90;
  }).length;
  const eInq = Math.max(0, 1.0 - 0.12 * enq90);

  const weighted = 0.35 * hPay + 0.3 * uCred + 0.15 * vAge + 0.1 * mMix + 0.1 * eInq;
  const score = Math.max(300, Math.min(900, Math.floor(300 + 600 * weighted)));

  const scoreBand =
    score >= 790
      ? 'SUPER_PRIME'
      : score >= 730
        ? 'PRIME'
        : score >= 650
          ? 'NEAR_PRIME'
          : 'SUBPRIME';

  const scoreFactors: string[] = [];
  if (hPay < 0.85) scoreFactors.push('Recent DPD delinquencies lowered payment history score');
  else scoreFactors.push('Clean recent repayment track record');
  if (uCred < 0.7) scoreFactors.push('High revolving credit card utilization');
  if (vAge < 0.4) scoreFactors.push('Short credit history vintage');
  if (eInq < 0.7) scoreFactors.push(`Elevated hard credit enquiries (${enq90} in 90 days)`);

  return { score, scoreBand, scoreFactors };
}

export async function recordCausalEvent(
  db: AppDatabase,
  params: {
    workspaceId: string;
    customerId: string | null;
    triggerEvent: string;
    sourceObjectId?: string;
    sideEffects: CausalSideEffect[];
    effectiveAt?: Date;
  },
): Promise<string> {
  const id = `wevt_${crypto.randomBytes(8).toString('hex')}`;
  const effectiveAt = params.effectiveAt ?? new Date();

  await db.insert(worldCausalEvents).values({
    id,
    workspaceId: params.workspaceId,
    customerId: params.customerId,
    triggerEvent: params.triggerEvent,
    sourceObjectId: params.sourceObjectId ?? null,
    sideEffectsJson: params.sideEffects,
    effectiveAt,
  });

  observabilityHub.emitEvent('world.causal_event', {
    id,
    workspaceId: params.workspaceId,
    customerId: params.customerId,
    triggerEvent: params.triggerEvent,
    sourceObjectId: params.sourceObjectId ?? null,
    sideEffects: params.sideEffects,
    effectiveAt: effectiveAt.toISOString(),
  });

  return id;
}

function getMonthKey(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function escalateDpd(current: string): string {
  if (current === '000') return '030';
  if (current === '030') return '060';
  if (current === '060') return '090';
  return '120+';
}

export async function onLoanPayoutProcessed(
  db: AppDatabase,
  workspaceId: string,
  customer: { id: string; pan: string; fullName: string; vua: string },
  payout: { id: string; amountPaise: bigint },
  effectiveAt: Date = new Date(),
): Promise<void> {
  const [bp] = await db
    .select()
    .from(bureauProfiles)
    .where(and(eq(bureauProfiles.workspaceId, workspaceId), eq(bureauProfiles.pan, customer.pan.toUpperCase())))
    .limit(1);

  if (!bp) return;

  const tradelines = (bp.tradelinesJson as unknown as BureauTradeline[]) || [];
  const enquiries = (bp.enquiriesJson as unknown as BureauEnquiry[]) || [];
  const emiPaise = (payout.amountPaise / 12n).toString();
  const ym = getMonthKey(effectiveAt);

  const newTradeline: BureauTradeline = {
    accountId: `TL-${payout.id.slice(5, 13).toUpperCase()}`,
    institution: 'TRESTLE LENDING PARTNER',
    accountType: 'PERSONAL_LOAN',
    ownership: 'INDIVIDUAL',
    openDate: effectiveAt.toISOString().slice(0, 10),
    closedDate: null,
    status: 'ACTIVE',
    sanctionedAmountPaise: payout.amountPaise.toString(),
    currentBalancePaise: payout.amountPaise.toString(),
    overdueAmountPaise: '0',
    emiAmountPaise: emiPaise,
    creditLimitPaise: '0',
    dpdHistory36m: [{ month: ym, dpd: '000' }],
  };

  const nextTradelines = [...tradelines, newTradeline];
  const prevScore = bp.score;
  const scored = recalculateBureauScore(nextTradelines, enquiries, effectiveAt);

  await db
    .update(bureauProfiles)
    .set({
      tradelinesJson: nextTradelines as unknown as Array<Record<string, unknown>>,
      score: scored.score,
      scoreBand: scored.scoreBand,
      updatedAt: new Date(),
    })
    .where(eq(bureauProfiles.id, bp.id));

  await recordCausalEvent(db, {
    workspaceId,
    customerId: customer.id,
    triggerEvent: 'PAYOUT_PROCESSED',
    sourceObjectId: payout.id,
    effectiveAt,
    sideEffects: [
      {
        target: `bureau:${bp.pan}`,
        action: 'TRADELINE_ADDED',
        summary: `Added ACTIVE PERSONAL_LOAN (${newTradeline.accountId})`,
        delta: `${prevScore} -> ${scored.score}`,
      },
    ],
  });
}

export async function onLoanPayoutReversed(
  db: AppDatabase,
  workspaceId: string,
  customer: { id: string; pan: string },
  payout: { id: string },
  effectiveAt: Date = new Date(),
): Promise<void> {
  const [bp] = await db
    .select()
    .from(bureauProfiles)
    .where(and(eq(bureauProfiles.workspaceId, workspaceId), eq(bureauProfiles.pan, customer.pan.toUpperCase())))
    .limit(1);

  if (!bp) return;

  const targetAccId = `TL-${payout.id.slice(5, 13).toUpperCase()}`;
  const tradelines = (bp.tradelinesJson as unknown as BureauTradeline[]) || [];
  const enquiries = (bp.enquiriesJson as unknown as BureauEnquiry[]) || [];

  const nextTradelines = tradelines.map((tl) =>
    tl.accountId === targetAccId
      ? { ...tl, status: 'CLOSED' as const, closedDate: effectiveAt.toISOString().slice(0, 10), currentBalancePaise: '0' }
      : tl,
  );
  const prevScore = bp.score;
  const scored = recalculateBureauScore(nextTradelines, enquiries, effectiveAt);

  await db
    .update(bureauProfiles)
    .set({
      tradelinesJson: nextTradelines as unknown as Array<Record<string, unknown>>,
      score: scored.score,
      scoreBand: scored.scoreBand,
      updatedAt: new Date(),
    })
    .where(eq(bureauProfiles.id, bp.id));

  await recordCausalEvent(db, {
    workspaceId,
    customerId: customer.id,
    triggerEvent: 'PAYOUT_REVERSED',
    sourceObjectId: payout.id,
    effectiveAt,
    sideEffects: [
      {
        target: `bureau:${bp.pan}`,
        action: 'TRADELINE_CANCELLED',
        summary: `Closed reversed loan tradeline ${targetAccId}`,
        delta: `${prevScore} -> ${scored.score}`,
      },
    ],
  });
}

export async function onEnachPresentmentSettled(
  db: AppDatabase,
  workspaceId: string,
  customer: { id: string; pan: string },
  mandate: { id: string; umrn: string | null; categoryCode: string },
  presentment: { id: string; amountPaise: bigint },
  effectiveAt: Date = new Date(),
): Promise<void> {
  if (mandate.categoryCode !== 'L001') return;

  const [bp] = await db
    .select()
    .from(bureauProfiles)
    .where(and(eq(bureauProfiles.workspaceId, workspaceId), eq(bureauProfiles.pan, customer.pan.toUpperCase())))
    .limit(1);

  if (!bp) return;

  const tradelines = (bp.tradelinesJson as unknown as BureauTradeline[]) || [];
  const enquiries = (bp.enquiriesJson as unknown as BureauEnquiry[]) || [];
  const ym = getMonthKey(effectiveAt);

  const loanIdx = tradelines.findIndex(
    (t) =>
      t.status === 'ACTIVE' &&
      (t.accountType === 'PERSONAL_LOAN' || t.accountType === 'HOME_LOAN' || t.accountType === 'BUSINESS_LOAN'),
  );
  if (loanIdx === -1) return;

  const tl = tradelines[loanIdx];
  const curBal = BigInt(tl.currentBalancePaise || '0');
  const nextBal = curBal > presentment.amountPaise ? curBal - presentment.amountPaise : 0n;
  const grid = [...(tl.dpdHistory36m || [])];
  const cellIdx = grid.findIndex((c) => c.month === ym);
  if (cellIdx >= 0) grid[cellIdx] = { month: ym, dpd: '000' };
  else grid.push({ month: ym, dpd: '000' });

  const nextTradelines = [...tradelines];
  nextTradelines[loanIdx] = {
    ...tl,
    currentBalancePaise: nextBal.toString(),
    dpdHistory36m: grid,
  };

  const prevScore = bp.score;
  const scored = recalculateBureauScore(nextTradelines, enquiries, effectiveAt);

  await db
    .update(bureauProfiles)
    .set({
      tradelinesJson: nextTradelines as unknown as Array<Record<string, unknown>>,
      score: scored.score,
      scoreBand: scored.scoreBand,
      updatedAt: new Date(),
    })
    .where(eq(bureauProfiles.id, bp.id));

  await recordCausalEvent(db, {
    workspaceId,
    customerId: customer.id,
    triggerEvent: 'ENACH_PRESENTMENT_SETTLED',
    sourceObjectId: presentment.id,
    effectiveAt,
    sideEffects: [
      {
        target: `bureau:${bp.pan}`,
        action: 'LOAN_BALANCE_REDUCED',
        summary: `EMI settled on ${tl.accountId}; recorded 000 DPD`,
        delta: `${prevScore} -> ${scored.score}`,
      },
    ],
  });
}

export async function onEnachPresentmentReturned(
  db: AppDatabase,
  workspaceId: string,
  customer: { id: string; pan: string },
  accountId: string | null,
  mandate: { id: string; umrn: string | null },
  presentment: { id: string; amountPaise: bigint; npciCode: string | null },
  effectiveAt: Date = new Date(),
): Promise<void> {
  if (!['04', '06', '55', '61'].includes(presentment.npciCode || '')) return;

  const sideEffects: CausalSideEffect[] = [];

  // 1. Post ₹590.00 NACH bounce fee
  if (accountId) {
    const feeUtr = `FEE${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
    await executeTransfer(db, {
      workspaceId,
      rail: 'FEE',
      utr: feeUtr,
      source: { type: 'MOCK_ACCOUNT', accountId },
      destination: { type: 'EXTERNAL_WORLD', label: 'Bank Bounce Fee' },
      amountPaise: 59000n,
      enforceBalance: false,
      narrationDebit: `ACH RTN CHG-INSUFFICIENT FUNDS-${mandate.umrn || mandate.id}`,
      narrationCredit: `FEE/ACH_RTN/${feeUtr}`,
      relatedObjectId: presentment.id,
      effectiveAt,
    });
    sideEffects.push({
      target: `account:${accountId}`,
      action: 'BOUNCE_FEE_DEBITED',
      summary: 'Posted ₹590.00 ACH RTN CHG bounce penalty',
      delta: '-590.00 INR',
    });
  }

  // 2. Escalate DPD & recalculate Bureau Score
  const [bp] = await db
    .select()
    .from(bureauProfiles)
    .where(and(eq(bureauProfiles.workspaceId, workspaceId), eq(bureauProfiles.pan, customer.pan.toUpperCase())))
    .limit(1);

  if (bp) {
    const tradelines = (bp.tradelinesJson as unknown as BureauTradeline[]) || [];
    const enquiries = (bp.enquiriesJson as unknown as BureauEnquiry[]) || [];
    const ym = getMonthKey(effectiveAt);

    const loanIdx = tradelines.findIndex((t) => t.status === 'ACTIVE');
    if (loanIdx >= 0) {
      const tl = tradelines[loanIdx];
      const grid = [...(tl.dpdHistory36m || [])];
      const cellIdx = grid.findIndex((c) => c.month === ym);
      const prevDpd = cellIdx >= 0 ? grid[cellIdx].dpd : '000';
      const nextDpd = escalateDpd(prevDpd);
      if (cellIdx >= 0) grid[cellIdx] = { month: ym, dpd: nextDpd };
      else grid.push({ month: ym, dpd: nextDpd });

      const nextOverdue = BigInt(tl.overdueAmountPaise || '0') + presentment.amountPaise;
      const nextTradelines = [...tradelines];
      nextTradelines[loanIdx] = {
        ...tl,
        overdueAmountPaise: nextOverdue.toString(),
        dpdHistory36m: grid,
      };

      const prevScore = bp.score;
      const scored = recalculateBureauScore(nextTradelines, enquiries, effectiveAt);
      const nextScore =
        prevScore > 300 ? Math.min(scored.score, Math.max(300, prevScore - 28)) : scored.score;
      const nextBand =
        nextScore === -1
          ? 'NTC'
          : nextScore >= 790
            ? 'SUPER_PRIME'
            : nextScore >= 730
              ? 'PRIME'
              : nextScore >= 650
                ? 'NEAR_PRIME'
                : 'SUBPRIME';

      await db
        .update(bureauProfiles)
        .set({
          tradelinesJson: nextTradelines as unknown as Array<Record<string, unknown>>,
          score: nextScore,
          scoreBand: nextBand,
          updatedAt: new Date(),
        })
        .where(eq(bureauProfiles.id, bp.id));

      sideEffects.push({
        target: `bureau:${bp.pan}`,
        action: 'DPD_ESCALATED',
        summary: `Escalated ${tl.accountId} DPD (${prevDpd} -> ${nextDpd})`,
        delta: `${prevScore} -> ${nextScore}`,
      });
    }
  }

  await recordCausalEvent(db, {
    workspaceId,
    customerId: customer.id,
    triggerEvent: 'ENACH_PRESENTMENT_RETURNED',
    sourceObjectId: presentment.id,
    effectiveAt,
    sideEffects,
  });
}

export async function onBureauReportPulled(
  db: AppDatabase,
  workspaceId: string,
  customer: { id: string; pan: string },
  workspaceName: string,
  purpose: string,
  reportId: string,
  effectiveAt: Date = new Date(),
): Promise<void> {
  if (purpose !== 'CREDIT_UNDERWRITING') return;

  const [bp] = await db
    .select()
    .from(bureauProfiles)
    .where(and(eq(bureauProfiles.workspaceId, workspaceId), eq(bureauProfiles.pan, customer.pan.toUpperCase())))
    .limit(1);

  if (!bp) return;

  const tradelines = (bp.tradelinesJson as unknown as BureauTradeline[]) || [];
  const enquiries = (bp.enquiriesJson as unknown as BureauEnquiry[]) || [];
  const nextEnquiries: BureauEnquiry[] = [
    ...enquiries,
    {
      date: effectiveAt.toISOString().slice(0, 10),
      institution: workspaceName.toUpperCase(),
      purpose,
      amountPaise: '50000000',
    },
  ];

  const prevScore = bp.score;
  const scored = recalculateBureauScore(tradelines, nextEnquiries, effectiveAt);
  const nextScore = prevScore > 300 ? Math.min(scored.score, prevScore) : scored.score;

  await db
    .update(bureauProfiles)
    .set({
      enquiriesJson: nextEnquiries as unknown as Array<Record<string, unknown>>,
      score: nextScore,
      scoreBand:
        nextScore === -1
          ? 'NTC'
          : nextScore >= 790
            ? 'SUPER_PRIME'
            : nextScore >= 730
              ? 'PRIME'
              : nextScore >= 650
                ? 'NEAR_PRIME'
                : 'SUBPRIME',
      updatedAt: new Date(),
    })
    .where(eq(bureauProfiles.id, bp.id));

  await recordCausalEvent(db, {
    workspaceId,
    customerId: customer.id,
    triggerEvent: 'BUREAU_REPORT_PULLED',
    sourceObjectId: reportId,
    effectiveAt,
    sideEffects: [
      {
        target: `bureau:${bp.pan}`,
        action: 'HARD_ENQUIRY_LOGGED',
        summary: `Logged CREDIT_UNDERWRITING enquiry from ${workspaceName}`,
        delta: `${prevScore} -> ${nextScore}`,
      },
    ],
  });
}
