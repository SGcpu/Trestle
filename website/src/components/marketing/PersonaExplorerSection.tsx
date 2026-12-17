'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Users, ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { PERSONAS_SHOWCASE } from '@/lib/trestle-data';
import { EASE_TRUSS } from '../motion/constants';
import { Reveal } from '../motion/Reveal';

export function PersonaExplorerSection() {
  const [selectedId, setSelectedId] = useState(PERSONAS_SHOWCASE[0].id);
  const persona = PERSONAS_SHOWCASE.find((p) => p.id === selectedId) || PERSONAS_SHOWCASE[0];

  return (
    <section id="personas" className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6 lg:py-28 border-t border-[var(--trestle-border)]">
      <Reveal>
        <div className="max-w-2xl mb-8">
          <div className="font-mono text-xs font-medium uppercase tracking-wider text-emerald-400">
            Deterministic Seeded Data
          </div>
          <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[var(--trestle-text)] sm:text-4xl">
            8 Indian financial personas, ready out of the box.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[var(--trestle-text-secondary)]">
            Every <code className="font-mono text-xs text-[var(--trestle-text)]">POST /api/v2/sim/reset</code> deterministically re-seeds 12-month ledgers across salaried, MSME GST, high-risk, gig economy, HNI, fraud mule, empty, and retiree profiles.
          </p>
        </div>
      </Reveal>

      {/* Horizontal Persona Selector */}
      <div className="flex flex-wrap gap-2 mb-6">
        {PERSONAS_SHOWCASE.map((p) => {
          const isActive = p.id === selectedId;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelectedId(p.id)}
              className={`rounded-lg border px-3 py-1.5 font-mono text-xs transition-colors cursor-pointer ${
                isActive
                  ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-400'
                  : 'border-[var(--trestle-border)] bg-[var(--trestle-surface)] text-[var(--trestle-text-secondary)] hover:border-[var(--trestle-border-strong)] hover:text-[var(--trestle-text)]'
              }`}
            >
              {p.shortLabel}
            </button>
          );
        })}
      </div>

      {/* Persona Detail Card */}
      <AnimatePresence mode="wait">
        <motion.div
          key={persona.id}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2, ease: EASE_TRUSS }}
          className="rounded-2xl specular-card p-6 grid grid-cols-1 gap-6 lg:grid-cols-12"
        >
          {/* Left Metadata */}
          <div className="lg:col-span-5 space-y-4 border-b lg:border-b-0 lg:border-r border-[var(--trestle-border)] pb-5 lg:pb-0 lg:pr-6">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-emerald-400" />
                  <h3 className="font-display text-lg font-semibold text-[var(--trestle-text)]">
                    {persona.name}
                  </h3>
                </div>
                <div className="mt-1 font-mono text-xs text-emerald-400">{persona.vua}</div>
              </div>
              <span className="rounded border border-[var(--trestle-border)] bg-[var(--trestle-bg)] px-2 py-0.5 font-mono text-[11px] text-[var(--trestle-text-secondary)]">
                PAN: {persona.pan}
              </span>
            </div>

            <p className="text-sm text-[var(--trestle-text-secondary)] leading-relaxed">
              {persona.summary}
            </p>

            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--trestle-text-muted)] mb-1.5">
                Linked FIPs &amp; FI Types
              </div>
              <div className="flex flex-wrap gap-1.5 font-mono text-[11px]">
                {persona.fips.map((fip) => (
                  <span
                    key={fip}
                    className="rounded border border-[var(--trestle-border)] bg-[var(--trestle-bg)] px-2 py-0.5 text-[var(--trestle-text)]"
                  >
                    {fip}
                  </span>
                ))}
                {persona.fiTypes.map((fi) => (
                  <span
                    key={fi}
                    className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-emerald-400"
                  >
                    {fi}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {persona.signals.map((sig) => (
                <span
                  key={sig}
                  className="rounded-full border border-[var(--trestle-border)] bg-[var(--trestle-elevated)] px-2.5 py-0.5 text-[11px] text-[var(--trestle-text-secondary)]"
                >
                  {sig}
                </span>
              ))}
            </div>
          </div>

          {/* Right: Realistic Indian Bank Narrations */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between font-mono text-xs text-[var(--trestle-text-muted)]">
              <span>SAMPLE LEDGER NARRATIONS</span>
              <span>INTEGER PAISE ACCOUNTED</span>
            </div>
            <div className="space-y-2.5">
              {persona.narrations.map((tx, i) => (
                <div
                  key={i}
                  className="rounded-xl border border-[var(--trestle-border)] bg-[var(--trestle-bg)] p-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 font-mono text-[11px]">
                      <span
                        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          tx.type === 'CREDIT'
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'bg-amber-500/15 text-amber-400'
                        }`}
                      >
                        {tx.type === 'CREDIT' ? (
                          <ArrowDownLeft className="h-3 w-3" />
                        ) : (
                          <ArrowUpRight className="h-3 w-3" />
                        )}
                        {tx.type}
                      </span>
                      <span className="text-[var(--trestle-text-muted)]">{tx.mode}</span>
                      <span className="text-[var(--trestle-text-muted)]">{tx.date}</span>
                    </div>
                    <div className="truncate font-mono text-xs text-[var(--trestle-text)]">
                      {tx.narration}
                    </div>
                  </div>
                  <div
                    className={`font-mono text-sm font-semibold tabular-nums shrink-0 ${
                      tx.type === 'CREDIT' ? 'text-emerald-400' : 'text-[var(--trestle-text)]'
                    }`}
                  >
                    {tx.type === 'CREDIT' ? '+' : '-'}
                    {tx.amount}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    </section>
  );
}
