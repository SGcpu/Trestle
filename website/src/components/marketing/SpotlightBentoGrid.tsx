'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Cpu, FolderKanban, Lock, Calculator, Sliders, FileOutput, ArrowUpRight } from 'lucide-react';
import { SpotlightCard } from '../motion/SpotlightCard';
import { Reveal } from '../motion/Reveal';

export function SpotlightBentoGrid() {
  const [selectedProj, setSelectedProj] = useState<'lending' | 'pfm'>('lending');
  const [latencyMs, setLatencyMs] = useState(400);

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6 lg:py-28 border-t border-[var(--trestle-border)]">
      <Reveal>
        <div className="max-w-2xl mb-12">
          <div className="font-mono text-xs font-medium uppercase tracking-wider text-emerald-400">
            Engineering Guarantees
          </div>
          <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[var(--trestle-text)] sm:text-4xl">
            Built for deterministic testing, not flaky mocks.
          </h2>
        </div>
      </Reveal>

      {/* Asymmetric 12-column Bento Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Card 1: 7 cols */}
        <SpotlightCard className="lg:col-span-7 p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 font-mono text-xs text-emerald-400">
                <Cpu className="h-4 w-4" />
                <span>ZERO NATIVE ADDONS</span>
              </div>
              <h3 className="mt-2 font-display text-lg font-semibold text-[var(--trestle-text)]">
                100% Offline &amp; Zero <code className="font-mono text-base">node-gyp</code>
              </h3>
              <p className="mt-1.5 text-sm text-[var(--trestle-text-secondary)]">
                Runs embedded WASM PostgreSQL (<code className="font-mono text-xs">@electric-sql/pglite</code>) out of the box—or swap <code className="font-mono text-xs">DATABASE_URL</code> to local PostgreSQL 16 + pgAdmin.
              </p>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap gap-2 font-mono text-[11px]">
            {['ubuntu-latest · pass', 'macos-latest · pass', 'windows-latest · pass', 'Node 22'].map((pill) => (
              <span
                key={pill}
                className="rounded-md border border-[var(--trestle-border)] bg-[var(--trestle-bg)] px-2.5 py-1 text-[var(--trestle-text-secondary)]"
              >
                <span className="text-emerald-400 mr-1.5">&bull;</span>
                {pill}
              </span>
            ))}
          </div>
        </SpotlightCard>

        {/* Card 2: 5 cols */}
        <SpotlightCard className="lg:col-span-5 p-6">
          <div className="inline-flex items-center gap-2 font-mono text-xs text-emerald-400">
            <FolderKanban className="h-4 w-4" />
            <span>WORKSPACE ISOLATION</span>
          </div>
          <h3 className="mt-2 font-display text-lg font-semibold text-[var(--trestle-text)]">
            Postman-Style Multi-Project Isolation
          </h3>
          <div className="mt-4 flex gap-1.5 rounded-lg border border-[var(--trestle-border)] bg-[var(--trestle-bg)] p-1 font-mono text-[11px]">
            <button
              type="button"
              onClick={() => setSelectedProj('lending')}
              className={`flex-1 rounded-md py-1.5 cursor-pointer transition-colors ${
                selectedProj === 'lending'
                  ? 'bg-[var(--trestle-elevated)] text-[var(--trestle-text)]'
                  : 'text-[var(--trestle-text-muted)]'
              }`}
            >
              My Lending App
            </button>
            <button
              type="button"
              onClick={() => setSelectedProj('pfm')}
              className={`flex-1 rounded-md py-1.5 cursor-pointer transition-colors ${
                selectedProj === 'pfm'
                  ? 'bg-[var(--trestle-elevated)] text-[var(--trestle-text)]'
                  : 'text-[var(--trestle-text-muted)]'
              }`}
            >
              PFM Hackathon
            </button>
          </div>
          <div className="mt-3 rounded-lg border border-[var(--trestle-border)] bg-[var(--trestle-bg)] p-3 font-mono text-[11px] text-[var(--trestle-text-secondary)] space-y-1">
            <div>x-client-id: {selectedProj === 'lending' ? 'cli_lending_a91f' : 'cli_pfm_hack_4c02'}</div>
            <div className="text-emerald-400">
              Scoped reset · Isolated logs &amp; personas
            </div>
          </div>
        </SpotlightCard>

        {/* Card 3: 4 cols */}
        <SpotlightCard className="lg:col-span-4 p-6">
          <div className="inline-flex items-center gap-2 font-mono text-xs text-emerald-400">
            <Lock className="h-4 w-4" />
            <span>CONCURRENCY GUARDS</span>
          </div>
          <h3 className="mt-2 font-display text-lg font-semibold text-[var(--trestle-text)]">
            Atomic Concurrency Locks
          </h3>
          <p className="mt-1.5 text-sm text-[var(--trestle-text-secondary)]">
            5 simultaneous Dynamic QR payments resolve deterministically:
          </p>
          <div className="mt-4 space-y-1.5 font-mono text-[11px] tabular-nums">
            <div className="flex justify-between rounded border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-emerald-400">
              <span>1&times; Request #1</span>
              <span>200 PAID</span>
            </div>
            <div className="flex justify-between rounded border border-[var(--trestle-border)] bg-[var(--trestle-bg)] px-2.5 py-1 text-[var(--trestle-text-muted)]">
              <span>4&times; Concurrent</span>
              <span>409 QR_ALREADY_PAID</span>
            </div>
          </div>
        </SpotlightCard>

        {/* Card 4: 8 cols */}
        <SpotlightCard className="lg:col-span-8 p-6 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2 font-mono text-xs text-emerald-400">
              <Calculator className="h-4 w-4" />
              <span>ZERO FLOAT DRIFT</span>
            </div>
            <h3 className="mt-2 font-display text-lg font-semibold text-[var(--trestle-text)]">
              Integer Paise Ledger Math (<code className="font-mono text-base">BIGINT</code>)
            </h3>
            <p className="mt-1.5 text-sm text-[var(--trestle-text-secondary)]">
              Every rupee amount, ledger transaction, and partial UPI refund is computed in integer paise so balances reconcile to the exact paisa.
            </p>
          </div>
          <div className="mt-5 rounded-xl border border-[var(--trestle-border)] bg-[var(--trestle-bg)] p-4 font-mono text-xs tabular-nums flex flex-wrap items-center gap-2">
            <span className="text-[var(--trestle-text-secondary)]">19500000</span>
            <span className="text-[var(--trestle-text-muted)]">+</span>
            <span className="text-emerald-400">14500000</span>
            <span className="text-[var(--trestle-text-muted)]">&minus;</span>
            <span className="text-amber-400">9108950</span>
            <span className="text-[var(--trestle-text-muted)]">===</span>
            <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-emerald-400">
              24891050 (₹2,48,910.50)
            </span>
          </div>
        </SpotlightCard>

        {/* Card 5: 5 cols */}
        <SpotlightCard className="lg:col-span-5 p-6">
          <div className="inline-flex items-center gap-2 font-mono text-xs text-emerald-400">
            <Sliders className="h-4 w-4" />
            <span>RESILIENCE TESTING</span>
          </div>
          <h3 className="mt-2 font-display text-lg font-semibold text-[var(--trestle-text)]">
            Chaos &amp; Latency Engineering
          </h3>
          <div className="mt-4 space-y-2">
            <div className="flex justify-between font-mono text-xs tabular-nums">
              <span className="text-[var(--trestle-text-secondary)]">Simulated Latency</span>
              <span className="text-emerald-400">{latencyMs} ms</span>
            </div>
            <input
              type="range"
              min={0}
              max={2500}
              step={100}
              value={latencyMs}
              onChange={(e) => setLatencyMs(Number(e.target.value))}
              className="w-full accent-emerald-500 cursor-pointer"
            />
            <div className="font-mono text-[11px] text-[var(--trestle-text-muted)]">
              Inject 500 / 429 faults &amp; test Idempotency-Key replay
            </div>
          </div>
        </SpotlightCard>

        {/* Card 6: 7 cols */}
        <SpotlightCard className="lg:col-span-7 p-6 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 font-mono text-xs text-emerald-400">
                <FileOutput className="h-4 w-4" />
                <span>DEVELOPER EXPORTS</span>
              </div>
              <h3 className="mt-2 font-display text-lg font-semibold text-[var(--trestle-text)]">
                Postman, Bruno, HAR 1.2 &amp; OpenAPI 3.1
              </h3>
              <p className="mt-1.5 text-sm text-[var(--trestle-text-secondary)]">
                Export auto-chaining API collections, HTTP inspector captures, CSV/JSON ledgers, and zero-dependency TypeScript &amp; Python clients.
              </p>
            </div>
            <Link
              href="/docs/integration/sdks-and-exports"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--trestle-border)] bg-[var(--trestle-elevated)] px-3 py-1.5 font-mono text-xs text-[var(--trestle-text)] hover:border-[var(--trestle-border-strong)]"
            >
              Docs <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="mt-4 flex flex-wrap gap-2 font-mono text-[11px]">
            {['/openapi.json', '/api/v2/export/postman', '/api/v2/export/bruno', '/api/v2/export/har'].map((ep) => (
              <span
                key={ep}
                className="rounded border border-[var(--trestle-border)] bg-[var(--trestle-bg)] px-2.5 py-1 text-[var(--trestle-text-secondary)]"
              >
                {ep}
              </span>
            ))}
          </div>
        </SpotlightCard>
      </div>
    </section>
  );
}
