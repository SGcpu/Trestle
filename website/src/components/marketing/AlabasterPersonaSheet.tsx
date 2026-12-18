'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { FigmaBox } from '@/components/ui/FigmaBox';
import { RollingButton } from '@/components/ui/RollingButton';
import { RevealBlur } from '@/components/motion/RevealBlur';
import { PERSONAS_SHOWCASE } from '@/lib/trestle-data';

const CROSS_RAIL_HIGHLIGHTS: Record<
  string,
  {
    eyebrow: string;
    title: string;
    rows: Array<{ label: string; value: string; tone?: 'good' | 'warn' | 'neutral' }>;
  }
> = {
  aarav: {
    eyebrow: 'BUREAU + RPD READINESS',
    title: 'Salaried Prime Profile',
    rows: [
      { label: 'CIBIL-Style Score', value: '792 / 900', tone: 'good' },
      { label: '36M DPD String', value: '000000000000', tone: 'good' },
      { label: 'RPD Name Match', value: '100% (AARAV DESHMUKH)', tone: 'good' },
    ],
  },
  priya: {
    eyebrow: 'GSTN-FIP CROSS-RAIL',
    title: 'GSTR-1 / GSTR-3B Reconciled',
    rows: [
      { label: 'Filing Cadence', value: '12 / 12 Months On-Time', tone: 'good' },
      { label: 'Quarterly Turnover', value: '₹8,55,000.00', tone: 'neutral' },
      { label: 'ITC Mismatch Flag', value: '0.0% Variance', tone: 'good' },
    ],
  },
  rohan: {
    eyebrow: 'UNDERWRITING RISK SIGNAL',
    title: 'Over-Leveraged & DPD Preview',
    rows: [
      { label: 'Estimated FOIR', value: '62.4% (High)', tone: 'warn' },
      { label: 'ACH EMI Bounces (90d)', value: '3 Returned', tone: 'warn' },
      { label: 'Bureau Score', value: '614 / 900', tone: 'warn' },
    ],
  },
  vikram: {
    eyebrow: 'THIN-FILE ALTERNATIVE DATA',
    title: 'Gig Platform Cashflow',
    rows: [
      { label: 'Settlement Frequency', value: 'Daily IMPS Payouts', tone: 'good' },
      { label: 'Active RD Discipline', value: '₹2,000 / mo (SBI)', tone: 'good' },
      { label: 'Bureau File', value: 'Thin-File (NTC)', tone: 'neutral' },
    ],
  },
  ananya: {
    eyebrow: 'MULTI-ASSET WEALTH GRAPH',
    title: '6 FI Types Linked',
    rows: [
      { label: 'Portfolio Coverage', value: 'DEPOSIT · EQ · MF · NPS · INS', tone: 'good' },
      { label: 'Estimated Net Assets', value: '₹48.4L+', tone: 'good' },
      { label: 'eNACH Insurance', value: 'Active Mandate', tone: 'good' },
    ],
  },
  karan: {
    eyebrow: 'AML / FRAUD VELOCITY GUARD',
    title: 'Mule Pattern Triggered',
    rows: [
      { label: 'Dormancy Break', value: '90d -> ₹1.8L Credit', tone: 'warn' },
      { label: 'Split-Debit Burst', value: '2 Outflows < 5 mins', tone: 'warn' },
      { label: 'End-of-Day Retention', value: '0.14% Retained', tone: 'warn' },
    ],
  },
  meera: {
    eyebrow: 'EDGE-CASE SANITY GUARD',
    title: 'Empty Ledger State',
    rows: [
      { label: 'Transaction Count', value: '0 Debits / 1 Opening', tone: 'neutral' },
      { label: 'Closing Balance', value: '₹500.00', tone: 'neutral' },
      { label: 'Division-by-Zero Guard', value: 'Safe Fallback Tested', tone: 'good' },
    ],
  },
  suresh: {
    eyebrow: 'RETIREE INCOME STABILITY',
    title: 'Pension + Senior FD',
    rows: [
      { label: 'Monthly Pension', value: '₹54,200.00 (CPPC)', tone: 'good' },
      { label: 'Quarterly FD Interest', value: '₹12,840.00', tone: 'good' },
      { label: 'Debit Volatility', value: 'Very Low', tone: 'good' },
    ],
  },
};

export function AlabasterPersonaSheet() {
  const [selectedId, setSelectedId] = useState(PERSONAS_SHOWCASE[0].id);
  const persona =
    PERSONAS_SHOWCASE.find((p) => p.id === selectedId) ?? PERSONAS_SHOWCASE[0];
  const crossRail = CROSS_RAIL_HIGHLIGHTS[persona.id] ?? CROSS_RAIL_HIGHLIGHTS.aarav;

  return (
    <section id="personas" className="bg-black py-6 sm:py-10">
      <div className="mx-auto max-w-[1380px] px-2 sm:px-4">
        <div className="rounded-[32px] md:rounded-[48px] bg-[#F6F7F4] px-4 py-16 text-[#111111] sm:px-8 md:py-24 lg:px-12">
          <div className="mx-auto max-w-[1140px]">
            {/* Header Row */}
            <RevealBlur>
              <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-end">
                <div className="max-w-2xl">
                  <FigmaBox tone="light">LIVING FINANCIAL DATA</FigmaBox>
                  <h2
                    className="mt-5 font-display font-semibold tracking-[-0.025em] leading-[1.08] text-[#111111]"
                    style={{ fontSize: 'clamp(1.85rem, 3.6vw, 3.15rem)' }}
                  >
                    Real Indian personas.{' '}
                    <span className="font-serif-editorial text-emerald-700">
                      Genuine
                    </span>{' '}
                    bank narrations.
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-[#3F3F46] sm:text-base">
                    Test underwriting, PFM categorization, GST reconciliation, and fraud
                    rules against 8 pre-seeded Indian profiles—zero sanitized lorem-ipsum
                    data.
                  </p>
                </div>

                <RollingButton
                  label="Inspect All 8 Personas"
                  href="/docs/engineering/mock-personas"
                  variant="light-dark"
                />
              </div>
            </RevealBlur>

            {/* Interactive 8-Persona Selector Pills (Horizontal Scroll on Mobile) */}
            <div className="mt-10 flex items-center gap-2 overflow-x-auto no-scrollbar pb-2 md:flex-wrap md:overflow-visible">
              {PERSONAS_SHOWCASE.map((p) => {
                const active = p.id === persona.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedId(p.id)}
                    className={`shrink-0 rounded-full border px-4 py-2 font-mono text-xs font-medium transition-all cursor-pointer ${
                      active
                        ? 'border-[#111111] bg-[#111111] text-white shadow-sm'
                        : 'border-black/12 bg-white text-[#3F3F46] hover:border-black/30 hover:text-[#111111]'
                    }`}
                  >
                    {p.shortLabel}
                  </button>
                );
              })}
            </div>

            {/* Staggered 3-Card Editorial Showcase */}
            <div className="mt-8 grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Card 1: Persona Identity Card */}
              <div className="relative rounded-2xl border border-black/10 bg-white p-6 shadow-sm lg:col-span-4">
                <Link
                  href="/docs/engineering/mock-personas"
                  aria-label={`Inspect ${persona.name}`}
                  className="absolute top-5 right-5 inline-flex h-9 w-9 items-center justify-center rounded-full bg-black text-white transition-transform hover:scale-105"
                >
                  <ArrowUpRight className="h-4 w-4" />
                </Link>

                <span className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-emerald-700">
                  {persona.tag}
                </span>
                <h3 className="mt-2 pr-10 font-display text-2xl font-bold tracking-tight text-[#111111]">
                  {persona.name}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#3F3F46]">
                  {persona.summary}
                </p>

                <div className="mt-5 space-y-2 border-t border-black/8 pt-4 font-mono text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-500">VUA</span>
                    <span className="font-medium text-[#111111]">{persona.vua}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-500">PAN</span>
                    <span className="font-medium text-[#111111]">{persona.pan}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-500">FIPs</span>
                    <span className="truncate font-medium text-[#111111]">
                      {persona.fips.join(', ')}
                    </span>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-1.5">
                  {persona.signals.map((sig) => (
                    <span
                      key={sig}
                      className="rounded-full border border-emerald-700/20 bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-medium text-emerald-900"
                    >
                      {sig}
                    </span>
                  ))}
                </div>
              </div>

              {/* Card 2: Authentic Indian Bank Statement Preview */}
              <div className="relative rounded-2xl border border-black/10 bg-white p-6 shadow-sm lg:col-span-5">
                <Link
                  href="/docs/rails/account-aggregator"
                  aria-label="Read Account Aggregator docs"
                  className="absolute top-5 right-5 inline-flex h-9 w-9 items-center justify-center rounded-full bg-black text-white transition-transform hover:scale-105"
                >
                  <ArrowUpRight className="h-4 w-4" />
                </Link>

                <span className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-zinc-500">
                  DECRYPTED BANK STATEMENT
                </span>
                <h3 className="mt-2 pr-10 font-display text-lg font-semibold text-[#111111]">
                  Indian Narration Ledger
                </h3>

                <div className="mt-4 divide-y divide-black/8">
                  {persona.narrations.map((txn, idx) => (
                    <div key={`${txn.date}-${idx}`} className="py-3 first:pt-1 last:pb-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                            {txn.date}
                          </span>
                          <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-700">
                            {txn.mode}
                          </span>
                        </div>
                        <span
                          className={`font-mono text-xs font-semibold tabular-nums ${
                            txn.type === 'CREDIT' ? 'text-emerald-700' : 'text-[#111111]'
                          }`}
                        >
                          {txn.type === 'CREDIT' ? '+' : '-'}
                          {txn.amount}
                        </span>
                      </div>
                      <p className="mt-1.5 break-words font-mono text-[11px] leading-snug text-[#3F3F46]">
                        {txn.narration}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Card 3: Cross-Rail Highlight */}
              <div className="relative flex flex-col justify-between rounded-2xl border border-black/10 bg-white p-6 shadow-sm lg:col-span-3">
                <Link
                  href="/docs/engineering/magic-inputs"
                  aria-label="Inspect cross-rail signals"
                  className="absolute top-5 right-5 inline-flex h-9 w-9 items-center justify-center rounded-full bg-black text-white transition-transform hover:scale-105"
                >
                  <ArrowUpRight className="h-4 w-4" />
                </Link>

                <div>
                  <span className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-zinc-500">
                    {crossRail.eyebrow}
                  </span>
                  <h3 className="mt-2 pr-10 font-display text-lg font-semibold text-[#111111]">
                    {crossRail.title}
                  </h3>

                  <div className="mt-5 space-y-3">
                    {crossRail.rows.map((row) => (
                      <div
                        key={row.label}
                        className="rounded-xl border border-black/8 bg-[#F6F7F4] p-3"
                      >
                        <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                          {row.label}
                        </div>
                        <div
                          className={`mt-1 font-mono text-xs font-semibold ${
                            row.tone === 'good'
                              ? 'text-emerald-700'
                              : row.tone === 'warn'
                              ? 'text-rose-700'
                              : 'text-[#111111]'
                          }`}
                        >
                          {row.value}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mt-5 border-t border-black/8 pt-3 font-mono text-[11px] text-zinc-500">
                  FI Types: {persona.fiTypes.slice(0, 3).join(' · ')}
                  {persona.fiTypes.length > 3 ? ` +${persona.fiTypes.length - 3}` : ''}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
