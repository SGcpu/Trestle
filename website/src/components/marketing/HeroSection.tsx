'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import { ArrowRight, Check, Copy, Terminal, ShieldCheck, Activity } from 'lucide-react';
import { DataPacketBeam } from '../motion/DataPacketBeam';
import { EASE_TRUSS } from '../motion/constants';

interface RailNode {
  id: string;
  label: string;
  sublabel: string;
  method: 'POST' | 'GET';
  endpoint: string;
  status: string;
  latency: string;
  y: number;
  pathD: string;
}

const RAIL_NODES: RailNode[] = [
  {
    id: 'aa',
    label: 'Account Aggregator',
    sublabel: 'ReBIT v2.0 · 11 FIPs',
    method: 'POST',
    endpoint: '/api/v2/consents',
    status: '201 CREATED',
    latency: '11ms',
    y: 44,
    pathD: 'M 216 140 C 260 140, 260 44, 304 44',
  },
  {
    id: 'upi',
    label: 'UPI & AutoPay',
    sublabel: 'QR · Collect · Refunds',
    method: 'POST',
    endpoint: '/api/v2/payments/qr',
    status: '200 PAID',
    latency: '9ms',
    y: 108,
    pathD: 'M 216 140 C 260 140, 260 108, 304 108',
  },
  {
    id: 'kyc',
    label: 'KYC, RPD & eSign',
    sublabel: '₹1 RPD · DigiLocker · PDF',
    method: 'POST',
    endpoint: '/api/v2/verify/reverse-penny-drop',
    status: '200 VERIFIED',
    latency: '13ms',
    y: 172,
    pathD: 'M 216 140 C 260 140, 260 172, 304 172',
  },
  {
    id: 'bbps',
    label: 'Bharat Connect (BBPS)',
    sublabel: '10 Billers · Fetch & Pay',
    method: 'POST',
    endpoint: '/api/v2/bbps/bills/fetch',
    status: '200 BILL_DUE',
    latency: '8ms',
    y: 236,
    pathD: 'M 216 140 C 260 140, 260 236, 304 236',
  },
];

const CLONE_CMD = 'git clone https://github.com/SGcpu/Trestle.git && cd Trestle && npm install && npm run dev';

export function HeroSection() {
  const [activeRail, setActiveRail] = useState<string>('aa');
  const [copied, setCopied] = useState(false);

  const selectedRail = RAIL_NODES.find((r) => r.id === activeRail) || RAIL_NODES[0];

  function handleCopy() {
    navigator.clipboard.writeText(CLONE_CMD);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <section className="relative overflow-hidden border-b border-[var(--trestle-border)] bg-[var(--trestle-bg)]">
      {/* Subtle architectural blueprint grid + noise texture */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-truss-grid [mask-image:radial-gradient(ellipse_75%_65%_at_50%_30%,#000_45%,transparent_100%)]"
      />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-noise" />

      <div className="relative mx-auto max-w-[1200px] px-4 pt-12 pb-14 sm:px-6 lg:pt-16 lg:pb-16">
        {/* Asymmetric Split Layout: Copy & Command Left | Live Rail Topology Right */}
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-10">
          {/* Left Column (7 cols) */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: EASE_TRUSS }}
            className="lg:col-span-7 space-y-6"
          >
            {/* Eyebrow Pill (synced with Apache 2.0 LICENSE) */}
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--trestle-border)] bg-[var(--trestle-surface)] px-3 py-1 text-xs font-medium text-[var(--trestle-text-secondary)] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              <span>Open-Source &middot; Apache 2.0 Licensed &middot; 100% Offline Local Simulator</span>
            </div>

            {/* Display Headline (No neon gradient text; high-craft crisp typography) */}
            <h1 className="font-display text-4xl font-bold tracking-[-0.035em] leading-[1.06] text-[var(--trestle-text)] sm:text-5xl lg:text-[3.5rem]">
              Local infrastructure for{' '}
              <span className="text-emerald-400">Indian FinTech.</span>
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-[var(--trestle-text-secondary)]">
              Simulate ReBIT Account Aggregator v2.0, UPI QR &amp; AutoPay, Reverse Penny Drop,
              KYC/eSign, and BBPS completely offline on{' '}
              <code className="rounded border border-[var(--trestle-border)] bg-[var(--trestle-surface)] px-1.5 py-0.5 font-mono text-xs text-[var(--trestle-text)]">
                localhost:4000
              </code>
              —with real X25519 cryptography, signed webhooks, and 8 genuine Indian financial personas.
            </p>

            {/* Tactile High-Contrast Action Buttons */}
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/docs/quickstart"
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--trestle-text)] px-4 py-2.5 text-sm font-semibold text-[var(--trestle-bg)] shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] hover:opacity-90 transition-opacity"
              >
                Get Started in 60s <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/docs"
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--trestle-border-strong)] bg-[var(--trestle-surface)] px-4 py-2.5 text-sm font-medium text-[var(--trestle-text)] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] hover:bg-[var(--trestle-elevated)] transition-colors"
              >
                Explore Docs
              </Link>
            </div>

            {/* Non-truncating 1-Click git clone Command Bar */}
            <div className="rounded-xl specular-card p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Terminal className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  <code className="font-mono text-xs leading-relaxed text-[var(--trestle-text)] break-all sm:break-normal">
                    {CLONE_CMD}
                  </code>
                </div>
                <button
                  type="button"
                  onClick={handleCopy}
                  aria-label="Copy git clone command"
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--trestle-border)] bg-[var(--trestle-elevated)] px-2.5 py-1.5 font-mono text-[11px] font-medium text-[var(--trestle-text)] hover:border-[var(--trestle-border-strong)] transition-colors cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span className="text-emerald-400">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-[var(--trestle-text-secondary)]" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </motion.div>

          {/* Right Column (5 cols): Animated SVG Local Rail Topology Above the Fold */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1, ease: EASE_TRUSS }}
            className="lg:col-span-5"
          >
            <div className="relative rounded-2xl specular-card p-4 sm:p-5">
              {/* Architectural corner crosshairs */}
              <span className="pointer-events-none absolute top-2 left-2 font-mono text-[10px] text-[var(--trestle-text-muted)]">+</span>
              <span className="pointer-events-none absolute top-2 right-2 font-mono text-[10px] text-[var(--trestle-text-muted)]">+</span>

              <div className="flex items-center justify-between border-b border-[var(--trestle-border)] pb-3 mb-4">
                <div className="flex items-center gap-2">
                  <Activity className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="font-mono text-[11px] font-medium text-[var(--trestle-text)]">
                    LOCAL RAIL TOPOLOGY
                  </span>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  0.0.0.0:4000
                </span>
              </div>

              {/* Interactive SVG Topology Diagram */}
              <div className="relative w-full overflow-x-auto">
                <svg
                  viewBox="0 0 490 280"
                  className="w-full h-auto min-w-[340px]"
                  role="img"
                  aria-label="Trestle local rail topology"
                >
                  {/* App -> Center Hub beam */}
                  <DataPacketBeam d="M 104 140 L 160 140" active duration={1.8} />

                  {/* Center Hub -> 4 Rails */}
                  {RAIL_NODES.map((node, idx) => (
                    <DataPacketBeam
                      key={node.id}
                      d={node.pathD}
                      active={activeRail === node.id}
                      delay={idx * 0.35}
                      duration={2.4}
                    />
                  ))}

                  {/* Bottom Webhook Feedback Loop */}
                  <DataPacketBeam
                    d="M 380 256 C 380 272, 60 272, 60 166"
                    active={false}
                    delay={0.6}
                    duration={3.4}
                    strokeColor="#94a3b8"
                  />

                  {/* Left Node: Your App */}
                  <g transform="translate(8, 114)">
                    <rect
                      width="96"
                      height="52"
                      rx="8"
                      fill="#070a12"
                      stroke="rgba(148,163,184,0.22)"
                    />
                    <text x="48" y="23" textAnchor="middle" fill="#f8fafc" fontSize="11" fontWeight="600">
                      Your App
                    </text>
                    <text x="48" y="39" textAnchor="middle" fill="#94a3b8" fontSize="9.5" fontFamily="monospace">
                      localhost:3000
                    </text>
                  </g>

                  {/* Center Truss Hub */}
                  <g transform="translate(160, 112)">
                    <rect
                      width="56"
                      height="56"
                      rx="12"
                      fill="#131a2c"
                      stroke="rgba(16,185,129,0.45)"
                      strokeWidth="1.25"
                    />
                    <image
                      href={`${process.env.NEXT_PUBLIC_BASE_PATH || ''}/brand/trestle-logo.png`}
                      x="11"
                      y="11"
                      width="34"
                      height="34"
                      preserveAspectRatio="xMidYMid meet"
                    />
                  </g>

                  {/* 4 Interactive Right Rail Nodes */}
                  {RAIL_NODES.map((node) => {
                    const isSelected = activeRail === node.id;
                    return (
                      <g
                        key={node.id}
                        transform={`translate(304, ${node.y - 22})`}
                        onClick={() => setActiveRail(node.id)}
                        onMouseEnter={() => setActiveRail(node.id)}
                        className="cursor-pointer"
                      >
                        <rect
                          width="178"
                          height="44"
                          rx="8"
                          fill={isSelected ? '#131a2c' : '#070a12'}
                          stroke={isSelected ? '#10b981' : 'rgba(148,163,184,0.2)'}
                          strokeWidth={isSelected ? 1.4 : 1}
                        />
                        <text x="12" y="19" fill="#f8fafc" fontSize="11" fontWeight="600">
                          {node.label}
                        </text>
                        <text x="12" y="34" fill="#94a3b8" fontSize="9.5" fontFamily="monospace">
                          {node.sublabel}
                        </text>
                      </g>
                    );
                  })}

                  {/* Bottom Feedback Label */}
                  <text x="220" y="274" textAnchor="middle" fill="#64748b" fontSize="9" fontFamily="monospace">
                    Signed Webhooks · HMAC-SHA256
                  </text>
                </svg>
              </div>

              {/* Live Telemetry Pill for Selected Rail */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--trestle-border)] bg-[var(--trestle-bg)] px-3 py-2 font-mono text-[11px] tabular-nums">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-400">
                    {selectedRail.method}
                  </span>
                  <span className="truncate text-[var(--trestle-text)]">{selectedRail.endpoint}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-emerald-400">{selectedRail.status}</span>
                  <span className="text-[var(--trestle-text-muted)]">{selectedRail.latency}</span>
                </div>
              </div>

              <div className="mt-2.5 flex items-center justify-between text-[11px] text-[var(--trestle-text-muted)]">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" /> Click any rail node to inspect
                </span>
                <span className="font-mono">PGlite WASM · Single Origin</span>
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
