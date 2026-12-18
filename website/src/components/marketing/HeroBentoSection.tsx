'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Copy, Check, Play, ArrowUpRight, RotateCcw, Star } from 'lucide-react';
import { FigmaBox } from '@/components/ui/FigmaBox';
import { RollingButton } from '@/components/ui/RollingButton';
import { MacWindowCard } from '@/components/ui/MacWindowCard';
import { WORKBENCH_SCENARIOS } from '@/lib/trestle-data';

const CLONE_CMD =
  'git clone https://github.com/SGcpu/Trestle.git && cd Trestle && npm install && npm run dev';

const WORKBENCH_TABS = [
  { id: 'aa-ecdh', label: 'AA + ECDH' },
  { id: 'upi-tpv', label: 'UPI + TPV' },
  { id: 'rpd-flow', label: '₹1 RPD' },
  { id: 'webhook-sink', label: 'Webhooks' },
];

export function HeroBentoSection() {
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState(WORKBENCH_SCENARIOS[0].id);
  const [simStep, setSimStep] = useState<number>(3);
  const [isSimulating, setIsSimulating] = useState(false);

  const scenario =
    WORKBENCH_SCENARIOS.find((s) => s.id === activeTab) ?? WORKBENCH_SCENARIOS[0];

  function handleCopy() {
    navigator.clipboard.writeText(CLONE_CMD);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handleSimulate() {
    if (isSimulating) return;
    setIsSimulating(true);
    setSimStep(0);
    setTimeout(() => setSimStep(1), 280);
    setTimeout(() => setSimStep(2), 620);
    setTimeout(() => {
      setSimStep(3);
      setIsSimulating(false);
    }, 950);
  }

  function handleTabChange(id: string) {
    setActiveTab(id);
    setSimStep(3);
    setIsSimulating(false);
  }

  return (
    <section className="relative overflow-hidden bg-black pt-10 pb-16 sm:pt-14 sm:pb-24">
      {/* z-1: Architectural SVG Truss Wireframe & Rotated Diamond Linework */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1] h-full w-full opacity-[0.055]"
        viewBox="0 0 1440 820"
        fill="none"
        preserveAspectRatio="xMidYMin slice"
      >
        {/* Center rotated diamond */}
        <polygon
          points="720,40 1020,340 720,640 420,340"
          stroke="white"
          strokeWidth="1"
        />
        <polygon
          points="720,120 940,340 720,560 500,340"
          stroke="white"
          strokeWidth="1"
          strokeDasharray="4 6"
        />
        {/* Truss bridge diagonals */}
        <line x1="0" y1="220" x2="1440" y2="220" stroke="white" strokeWidth="1" />
        <line x1="180" y1="220" x2="360" y2="40" stroke="white" strokeWidth="1" />
        <line x1="360" y1="40" x2="540" y2="220" stroke="white" strokeWidth="1" />
        <line x1="900" y1="220" x2="1080" y2="40" stroke="white" strokeWidth="1" />
        <line x1="1080" y1="40" x2="1260" y2="220" stroke="white" strokeWidth="1" />
      </svg>

      {/* z-1: Symmetrical Emerald Halftone Dot Matrices (Desktop edges, masked inward) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 z-[1] hidden h-[520px] w-[260px] bg-halftone-emerald lg:block"
        style={{
          maskImage:
            'radial-gradient(ellipse 90% 80% at 0% 35%, #000 10%, transparent 78%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 90% 80% at 0% 35%, #000 10%, transparent 78%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 right-0 z-[1] hidden h-[520px] w-[260px] bg-halftone-emerald lg:block"
        style={{
          maskImage:
            'radial-gradient(ellipse 90% 80% at 100% 35%, #000 10%, transparent 78%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 90% 80% at 100% 35%, #000 10%, transparent 78%)',
        }}
      />

      {/* z-2: Soft Elliptical Bottom-Center Ambient Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[2]"
        style={{
          background:
            'radial-gradient(ellipse 60% 45% at 50% 85%, rgba(16, 185, 129, 0.22), rgba(6, 182, 212, 0.08) 45%, transparent 72%)',
        }}
      />

      {/* z-10: Foreground Interactive Content */}
      <div className="relative z-10 mx-auto max-w-[1160px] px-4 sm:px-6">
        {/* Top Centered Stack */}
        <div className="mx-auto flex max-w-[780px] flex-col items-center text-center">
          <FigmaBox>APACHE 2.0 OPEN-SOURCE · 100% OFFLINE SANDBOX</FigmaBox>

          <h1
            className="mt-6 font-display font-bold tracking-[-0.035em] leading-[1.05] text-white"
            style={{ fontSize: 'clamp(2.35rem, 5.5vw, 4.75rem)' }}
          >
            Local infrastructure for{' '}
            <FigmaBox variant="headline" className="mt-1 sm:mt-0">
              <span className="text-truss-gradient">Indian FinTech.</span>
            </FigmaBox>
          </h1>

          <p
            className="mt-5 max-w-[650px] text-[#9CA3AF] leading-[1.6]"
            style={{ fontSize: 'clamp(0.95rem, 1.3vw, 1.125rem)' }}
          >
            Simulate ReBIT Account Aggregator, UPI QR &amp; AutoPay, Reverse Penny Drop,
            eNACH, Payouts, and Credit Bureau locally on{' '}
            <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[0.9em] text-emerald-300">
              localhost:4000
            </code>
            .
          </p>

          {/* Action Row */}
          <div className="mt-7 flex w-full max-w-[460px] flex-wrap items-center justify-center gap-3 sm:max-w-none">
            <RollingButton
              label="Start in 60s"
              href="/docs/quickstart"
              variant="primary"
              className="flex-1 sm:flex-none"
            />
            <RollingButton
              label="Explore Docs"
              href="/docs"
              variant="outline"
              icon="none"
              className="flex-1 sm:flex-none"
            />
            <a
              href="https://github.com/SGcpu/Trestle"
              target="_blank"
              rel="noreferrer"
              className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-full border border-white/15 bg-[#0A0A0A] px-5 py-3 text-sm font-medium text-zinc-200 transition-colors hover:border-amber-400/50 hover:text-white"
            >
              <Star className="h-4 w-4 fill-amber-300 text-amber-300" />
              <span>Star on GitHub</span>
            </a>
          </div>

          {/* Mobile-Safe Single-Line Scrollable Quick-Clone Bar */}
          <div className="mt-6 flex w-full max-w-[700px] items-center gap-2 rounded-full border border-white/15 bg-[#0A0A0A] p-1.5 pl-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
            <span className="shrink-0 font-mono text-xs font-semibold text-emerald-400">
              $
            </span>
            <div className="min-w-0 flex-1 overflow-x-auto no-scrollbar">
              <code className="block whitespace-nowrap font-mono text-xs text-zinc-200">
                {CLONE_CMD}
              </code>
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 font-mono text-xs font-medium transition-colors cursor-pointer ${
                copied
                  ? 'bg-emerald-500 text-black'
                  : 'border border-white/12 bg-white/[0.06] text-zinc-200 hover:bg-white/[0.12]'
              }`}
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Asymmetric 2-Column Hero Bento */}
        <div className="mt-12 grid grid-cols-1 gap-4 lg:mt-14 lg:grid-cols-[1.05fr_0.95fr]">
          {/* Left Column: Nested 2-Row Bento */}
          <div className="flex flex-col gap-4">
            {/* Top Row: 2 Equal Compact Stat Tiles */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {/* Tile 1: 08 Indian Personas */}
              <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#09090B] bg-micro-dots p-6">
                <div className="flex items-start justify-between">
                  <span className="font-mono text-4xl font-semibold tracking-tight text-white tabular-nums sm:text-5xl">
                    08
                  </span>
                  <div className="flex -space-x-2">
                    {['AD', 'PN', 'RK', 'VY'].map((initials) => (
                      <span
                        key={initials}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#09090B] bg-zinc-800 font-mono text-[10px] font-semibold text-zinc-200"
                      >
                        {initials}
                      </span>
                    ))}
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#09090B] bg-emerald-500/20 font-mono text-[10px] font-semibold text-emerald-300">
                      +4
                    </span>
                  </div>
                </div>
                <h2 className="mt-5 font-display text-base font-semibold text-white">
                  Indian Personas
                </h2>
                <p className="mt-1 font-mono text-[11px] tracking-wider text-zinc-400">
                  SALARIED · MSME · GIG · FRAUD
                </p>
              </div>

              {/* Tile 2: 00 External API Calls (Emerald Tinted Featured) */}
              <div className="relative overflow-hidden rounded-2xl border border-[rgba(16,185,129,0.28)] bg-[#050C0A] bg-micro-dots-emerald p-6">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-mono text-4xl font-semibold tracking-tight text-emerald-400 tabular-nums sm:text-5xl">
                    00
                  </span>
                  <span className="inline-flex items-center rounded-full bg-white px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-black">
                    100% OFFLINE
                  </span>
                </div>
                <h2 className="mt-5 font-display text-base font-semibold text-white">
                  External API Calls
                </h2>
                <p className="mt-1 font-mono text-[11px] tracking-wider text-emerald-300/80">
                  LOCALHOST PGLITE + POSTGRES
                </p>
              </div>
            </div>

            {/* Bottom Row: Wide Typographic Callout Tile */}
            <Link
              href="/docs/quickstart"
              className="group relative flex flex-1 flex-col justify-between overflow-hidden rounded-2xl border border-white/10 bg-[#0A0A0A] p-6 transition-colors hover:border-emerald-500/40 sm:p-7"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-emerald-400">
                  ONE BASE_URL SWAP
                </span>
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-white transition-all duration-300 group-hover:border-emerald-400 group-hover:bg-emerald-500 group-hover:text-black">
                  <ArrowUpRight className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-6">
                <p className="font-display text-xl font-semibold leading-snug tracking-tight text-white sm:text-2xl">
                  Test real X25519 crypto, UPI TPV &amp; webhook retries before touching prod.
                </p>
                <p className="mt-2 font-mono text-xs text-zinc-400">
                  Setu route aliases · OpenAPI 3.1 · Zero-dep TS &amp; Python SDKs
                </p>
              </div>
            </Link>
          </div>

          {/* Right Column: Tall MacWindowCard Interactive Workbench */}
          <MacWindowCard
            title="trestle://localhost:4000"
            live
            variant="tinted"
            className="flex flex-col"
          >
            <div className="flex flex-1 flex-col p-4 sm:p-5">
              {/* Compact 4-Tab Pill Bar + Simulate */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {WORKBENCH_TABS.map((tab) => {
                    const active = tab.id === activeTab;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => handleTabChange(tab.id)}
                        className={`rounded-full px-2.5 py-1 font-mono text-[11px] font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-emerald-500 text-black font-semibold'
                            : 'bg-white/[0.05] text-zinc-400 hover:bg-white/[0.1] hover:text-white'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={handleSimulate}
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 font-mono text-[11px] font-medium text-emerald-300 transition-colors hover:bg-emerald-500 hover:text-black cursor-pointer"
                >
                  {isSimulating ? (
                    <RotateCcw className="h-3 w-3 animate-spin" />
                  ) : (
                    <Play className="h-3 w-3 fill-current" />
                  )}
                  <span>Simulate</span>
                </button>
              </div>

              {/* Animated Step Timeline */}
              <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
                {scenario.timeline.map((state, idx) => {
                  const reached = idx <= simStep;
                  return (
                    <React.Fragment key={state}>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[10px] transition-all duration-300 ${
                          reached
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                            : 'border-white/10 bg-white/[0.02] text-zinc-500'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            reached ? 'bg-emerald-400' : 'bg-zinc-600'
                          }`}
                        />
                        {state}
                      </span>
                      {idx < scenario.timeline.length - 1 && (
                        <span className="font-mono text-[10px] text-zinc-600">-&gt;</span>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>

              {/* Compact Step Execution List */}
              <div className="mt-3.5 space-y-2">
                {scenario.steps.map((step, idx) => {
                  const active = idx <= simStep;
                  return (
                    <div
                      key={step.label}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 transition-all duration-300 ${
                        active
                          ? 'border-white/10 bg-white/[0.03]'
                          : 'border-white/[0.04] bg-transparent opacity-40'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] font-semibold text-emerald-400">
                            {step.method}
                          </span>
                          <span className="truncate font-mono text-[11px] text-zinc-200">
                            {step.path}
                          </span>
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-[10px] text-zinc-400">
                        {step.status}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Syntax-Colored JSON Payload */}
              <div className="mt-3.5 flex-1 rounded-xl border border-white/[0.08] bg-black/80 p-3">
                <div className="mb-2 flex items-center justify-between border-b border-white/[0.06] pb-1.5">
                  <span className="truncate font-mono text-[10px] text-zinc-400">
                    {scenario.payloadTitle}
                  </span>
                  <span className="font-mono text-[10px] text-emerald-400">JSON</span>
                </div>
                <pre className="max-h-[168px] overflow-auto font-mono text-[11px] leading-relaxed text-emerald-200/90">
                  <code>{scenario.payloadJson}</code>
                </pre>
              </div>
            </div>
          </MacWindowCard>
        </div>
      </div>
    </section>
  );
}
