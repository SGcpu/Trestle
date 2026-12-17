'use client';

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Landmark, QrCode, FileCheck2, Layers, Wifi, WifiOff, CheckCircle2, AlertTriangle } from 'lucide-react';
import { EASE_TRUSS } from '../motion/constants';

interface Chapter {
  id: string;
  num: string;
  title: string;
  description: string;
  endpoint: string;
  icon: React.ComponentType<{ className?: string }>;
}

const CHAPTERS: Chapter[] = [
  {
    id: 'aa',
    num: '01',
    title: 'ReBIT AA v2.0 & Mock FIPs',
    description:
      'Create consents, approve via hosted OTP (123456), and fetch encrypted financial data from 11 seeded Mock FIPs. Toggle any bank OFFLINE to test PARTIAL session recovery.',
    endpoint: 'POST /api/v2/consents · POST /api/v2/sessions',
    icon: Landmark,
  },
  {
    id: 'upi',
    num: '02',
    title: 'Dual-Mode UPI QR, Collect & Refunds',
    description:
      'Generate RFC 3986 upi://pay PNG QRs, enforce Third-Party Validation (TPV), scan with physical phones on your Wi-Fi via LAN_WEB_SCAN, and test partial BIGINT refunds.',
    endpoint: 'POST /api/v2/payments/qr · POST /api/v2/payments/collect',
    icon: QrCode,
  },
  {
    id: 'kyc',
    num: '03',
    title: 'Reverse Penny Drop, DigiLocker & PDF eSign',
    description:
      'Verify bank accounts via ₹1.00 UPI checkout with automatic 1.5s refunds, pull synthetic DigiLocker docs, and stamp real downloadable PDFs with pdf-lib Audit Certificates.',
    endpoint: 'POST /api/v2/verify/reverse-penny-drop · /api/v2/esign/requests',
    icon: FileCheck2,
  },
  {
    id: 'chaos',
    num: '04',
    title: 'Multi-Project Isolation & Chaos Testing',
    description:
      'Run multiple apps simultaneously with isolated credentials, webhooks, and personas. Inject deterministic network latency or 500/429 failures per workspace.',
    endpoint: 'POST /api/v2/projects · POST /api/v2/sim/reset',
    icon: Layers,
  },
];

export function ScrollytellingRails() {
  const [activeIdx, setActiveIdx] = useState(0);
  const [hdfcOnline, setHdfcOnline] = useState(true);
  const [qrMode, setQrMode] = useState<'STANDARD_UPI' | 'LAN_WEB_SCAN'>('STANDARD_UPI');
  const [chaosRate, setChaosRate] = useState(15);
  const chapterRefs = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    const observers: IntersectionObserver[] = [];
    chapterRefs.current.forEach((el, idx) => {
      if (!el) return;
      const obs = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) setActiveIdx(idx);
          });
        },
        { rootMargin: '-35% 0px -45% 0px', threshold: 0.1 },
      );
      obs.observe(el);
      observers.push(obs);
    });
    return () => observers.forEach((o) => o.disconnect());
  }, []);

  const active = CHAPTERS[activeIdx];

  return (
    <section id="features" className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6 lg:py-28">
      <div className="max-w-2xl mb-12">
        <div className="font-mono text-xs font-medium uppercase tracking-wider text-emerald-400">
          Architecture Walkthrough
        </div>
        <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[var(--trestle-text)] sm:text-4xl">
          Four Indian FinTech rails, one local origin.
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-[var(--trestle-text-secondary)]">
          Scroll through each rail or click a chapter to interact with live simulator controls.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
        {/* Left: 4 Scrollable Chapters */}
        <div className="lg:col-span-5 space-y-6">
          {CHAPTERS.map((ch, idx) => {
            const Icon = ch.icon;
            const isActive = idx === activeIdx;
            return (
              <div
                key={ch.id}
                ref={(el) => {
                  chapterRefs.current[idx] = el;
                }}
                onClick={() => setActiveIdx(idx)}
                className={`rounded-xl border p-5 transition-all duration-200 cursor-pointer ${
                  isActive
                    ? 'specular-card border-emerald-500/40'
                    : 'border-[var(--trestle-border)] bg-[var(--trestle-bg)] opacity-70 hover:opacity-100'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-xs font-semibold text-emerald-400">{ch.num}</span>
                  <Icon className="h-4 w-4 text-[var(--trestle-text-secondary)]" />
                  <h3 className="font-display text-base font-semibold text-[var(--trestle-text)]">
                    {ch.title}
                  </h3>
                </div>
                <p className="mt-2.5 text-sm leading-relaxed text-[var(--trestle-text-secondary)]">
                  {ch.description}
                </p>
                <div className="mt-3 font-mono text-[11px] text-[var(--trestle-text-muted)]">
                  {ch.endpoint}
                </div>
              </div>
            );
          })}
        </div>

        {/* Right: Sticky Interactive Stage */}
        <div className="lg:col-span-7 lg:sticky lg:top-24">
          <div className="rounded-2xl specular-card p-6 min-h-[380px] flex flex-col justify-between">
            <div className="flex items-center justify-between border-b border-[var(--trestle-border)] pb-3 mb-5">
              <div className="flex items-center gap-2 font-mono text-xs text-[var(--trestle-text)]">
                <span className="text-emerald-400">{active.num}</span>
                <span>/</span>
                <span>{active.title}</span>
              </div>
              <span className="font-mono text-[11px] text-[var(--trestle-text-muted)]">
                Interactive Preview
              </span>
            </div>

            <AnimatePresence mode="wait">
              {active.id === 'aa' && (
                <motion.div
                  key="aa"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.22, ease: EASE_TRUSS }}
                  className="space-y-4"
                >
                  <div className="flex items-center justify-between rounded-xl border border-[var(--trestle-border)] bg-[var(--trestle-bg)] p-4">
                    <div>
                      <div className="font-mono text-xs font-semibold text-[var(--trestle-text)]">
                        HDFC-FIP (Mock Bank)
                      </div>
                      <div className="text-xs text-[var(--trestle-text-secondary)] mt-0.5">
                        Toggle bank availability to test ReBIT PARTIAL sessions
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setHdfcOnline(!hdfcOnline)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-xs font-medium cursor-pointer transition-colors ${
                        hdfcOnline
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                          : 'border-rose-500/40 bg-rose-500/10 text-rose-400'
                      }`}
                    >
                      {hdfcOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
                      {hdfcOnline ? 'ONLINE' : 'OFFLINE'}
                    </button>
                  </div>

                  <div className="rounded-xl border border-[var(--trestle-border)] bg-[var(--trestle-bg)] p-4 font-mono text-xs space-y-2">
                    <div className="flex justify-between text-[var(--trestle-text-secondary)]">
                      <span>Session Status:</span>
                      <span className={hdfcOnline ? 'text-emerald-400' : 'text-amber-400'}>
                        {hdfcOnline ? 'COMPLETED (2/2 FIPs)' : 'PARTIAL (1/2 FIPs)'}
                      </span>
                    </div>
                    <div className="flex justify-between text-[var(--trestle-text-secondary)]">
                      <span>HDFC-FIP:</span>
                      <span className={hdfcOnline ? 'text-emerald-400' : 'text-rose-400'}>
                        {hdfcOnline ? 'DELIVERED · 14ms' : '503 FIP_UNAVAILABLE'}
                      </span>
                    </div>
                    <div className="flex justify-between text-[var(--trestle-text-secondary)]">
                      <span>SBI-FIP:</span>
                      <span className="text-emerald-400">DELIVERED · 11ms</span>
                    </div>
                  </div>
                </motion.div>
              )}

              {active.id === 'upi' && (
                <motion.div
                  key="upi"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.22, ease: EASE_TRUSS }}
                  className="space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--trestle-border)] bg-[var(--trestle-bg)] p-4">
                    <div>
                      <div className="text-xs font-semibold text-[var(--trestle-text)]">QR Scan Mode</div>
                      <div className="text-xs text-[var(--trestle-text-secondary)]">
                        Switch between NPCI UPI URI and phone Wi-Fi checkout
                      </div>
                    </div>
                    <div className="flex rounded-lg border border-[var(--trestle-border)] bg-[var(--trestle-surface)] p-0.5 font-mono text-[11px]">
                      {(['STANDARD_UPI', 'LAN_WEB_SCAN'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setQrMode(m)}
                          className={`rounded-md px-2.5 py-1 cursor-pointer transition-colors ${
                            qrMode === m
                              ? 'bg-[var(--trestle-elevated)] text-emerald-400'
                              : 'text-[var(--trestle-text-muted)]'
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-xl border border-[var(--trestle-border)] bg-[var(--trestle-bg)] p-4 font-mono text-xs space-y-2">
                    <div className="text-[var(--trestle-text-muted)]">Encoded QR Payload:</div>
                    <div className="break-all text-emerald-400">
                      {qrMode === 'STANDARD_UPI'
                        ? 'upi://pay?pa=merchant@openupi&pn=Trestle%20Store&am=499.00&cu=INR&mc=5999&mode=15'
                        : 'http://192.168.1.42:4000/sim/upi/pay/qr_358a620b79b0'}
                    </div>
                    <div className="pt-2 border-t border-[var(--trestle-border)] text-[var(--trestle-text-secondary)]">
                      {qrMode === 'STANDARD_UPI'
                        ? 'Scan in MockPay Virtual Scanner (/sim/upi/scanner) via jsQR.'
                        : 'Scan directly with your physical phone camera on the same Wi-Fi.'}
                    </div>
                  </div>
                </motion.div>
              )}

              {active.id === 'kyc' && (
                <motion.div
                  key="kyc"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.22, ease: EASE_TRUSS }}
                  className="space-y-4"
                >
                  <div className="rounded-xl border border-[var(--trestle-border)] bg-[var(--trestle-bg)] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold text-[var(--trestle-text)]">
                        eSign Audit Certificate (pdf-lib)
                      </span>
                      <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-400">
                        <CheckCircle2 className="h-3 w-3" /> STAMPED
                      </span>
                    </div>
                    <div className="rounded-lg border border-dashed border-[var(--trestle-border-strong)] bg-[var(--trestle-surface)] p-3 font-mono text-[11px] space-y-1 text-[var(--trestle-text-secondary)]">
                      <div>Signer: Aarav Deshmukh (SIM-VID-0001)</div>
                      <div>Doc Hash (SHA-256): 9f84c2a1...e804b1</div>
                      <div>Timestamp: 2026-12-17T18:10:00Z</div>
                    </div>
                  </div>
                  <div className="rounded-xl border border-[var(--trestle-border)] bg-[var(--trestle-bg)] p-4 font-mono text-xs flex items-center justify-between">
                    <span className="text-[var(--trestle-text-secondary)]">Reverse Penny Drop (₹1.00)</span>
                    <span className="text-emerald-400">CREATED &rarr; VERIFIED &rarr; REFUNDED</span>
                  </div>
                </motion.div>
              )}

              {active.id === 'chaos' && (
                <motion.div
                  key="chaos"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.22, ease: EASE_TRUSS }}
                  className="space-y-4"
                >
                  <div className="rounded-xl border border-[var(--trestle-border)] bg-[var(--trestle-bg)] p-4 space-y-3">
                    <div className="flex items-center justify-between font-mono text-xs">
                      <span className="text-[var(--trestle-text)]">Chaos Failure Injection (500 / 429)</span>
                      <span className="tabular-nums text-amber-400">{chaosRate}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={chaosRate}
                      onChange={(e) => setChaosRate(Number(e.target.value))}
                      className="w-full accent-emerald-500 cursor-pointer"
                    />
                  </div>
                  <div className="rounded-xl border border-[var(--trestle-border)] bg-[var(--trestle-bg)] p-4 font-mono text-xs flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[var(--trestle-text-secondary)]">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-400" /> Active Workspace Scope
                    </span>
                    <span className="text-emerald-400">dev_sandbox_01 (Isolated)</span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="mt-5 flex items-center justify-between border-t border-[var(--trestle-border)] pt-3 font-mono text-[11px] text-[var(--trestle-text-muted)]">
              <span>Zero external network calls</span>
              <span>Single origin :4000</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
