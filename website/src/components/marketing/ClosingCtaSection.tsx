'use client';

import React, { useState } from 'react';
import { Copy, Check, Star } from 'lucide-react';
import { RollingButton } from '@/components/ui/RollingButton';
import { RevealBlur } from '@/components/motion/RevealBlur';

const CLONE_CMD = 'git clone https://github.com/SGcpu/Trestle.git';

export function ClosingCtaSection() {
  const [copied, setCopied] = useState(false);

  function handleCopy() {
    navigator.clipboard.writeText(CLONE_CMD);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <section className="relative overflow-hidden bg-black py-24 sm:py-32">
      {/* Ambient Emerald-Cyan Radial Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 65% 55% at 50% 50%, rgba(16, 185, 129, 0.16), rgba(6, 182, 212, 0.06) 45%, transparent 75%)',
        }}
      />

      {/* Faint Orbiting Blurred UI Cards Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 mx-auto max-w-[1160px] hidden md:block opacity-25 blur-[2px]"
      >
        <div className="absolute top-12 left-6 w-56 rounded-xl border border-white/15 bg-[#050C0A] p-3 font-mono text-[10px] text-emerald-300">
          POST /api/v2/consents · 201
        </div>
        <div className="absolute top-16 right-8 w-56 rounded-xl border border-white/15 bg-[#0A0A0A] p-3 font-mono text-[10px] text-cyan-300">
          X25519 + HKDF-SHA256 · OK
        </div>
        <div className="absolute bottom-14 left-12 w-52 rounded-xl border border-white/15 bg-[#0A0A0A] p-3 font-mono text-[10px] text-zinc-300">
          ₹1.00 RPD AUTO-REFUNDED
        </div>
        <div className="absolute bottom-12 right-12 w-52 rounded-xl border border-white/15 bg-[#050C0A] p-3 font-mono text-[10px] text-emerald-300">
          HMAC-SHA256 WEBHOOK · 200
        </div>
      </div>

      <div className="relative z-10 mx-auto max-w-[760px] px-4 text-center sm:px-6">
        <RevealBlur>
          <h2
            className="font-display font-bold tracking-[-0.03em] leading-[1.08] text-white"
            style={{ fontSize: 'clamp(2rem, 4.2vw, 3.5rem)' }}
          >
            Build Indian FinTech without waiting for sandbox keys.
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-[#9CA3AF] sm:text-base">
            Boot all 6 simulated rails, 8 seeded Indian personas, and ReBIT X25519
            cryptography locally in under 60 seconds.
          </p>
        </RevealBlur>

        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row sm:flex-wrap">
          <RollingButton
            label="Read Quickstart"
            href="/docs/quickstart"
            variant="truss-pill"
          />

          <a
            href="https://github.com/SGcpu/Trestle"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-[#0A0A0A] px-5 py-3 text-sm font-medium text-zinc-200 transition-colors hover:border-amber-400/50 hover:text-white"
          >
            <Star className="h-4 w-4 fill-amber-300 text-amber-300" />
            <span>Star on GitHub</span>
          </a>

          <div className="flex items-center gap-2 rounded-full border border-white/15 bg-[#0A0A0A] p-1 pl-4">
            <code className="font-mono text-xs text-zinc-300 whitespace-nowrap">
              {CLONE_CMD}
            </code>
            <button
              type="button"
              onClick={handleCopy}
              aria-label="Copy git clone command"
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-xs font-medium transition-colors cursor-pointer ${
                copied
                  ? 'bg-emerald-500 text-black'
                  : 'bg-white/[0.08] text-zinc-200 hover:bg-white/[0.15]'
              }`}
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>

        <p className="mt-8 font-mono text-[11px] text-zinc-500">
          Apache 2.0 Open-Source Simulator · Zero affiliation with RBI, ReBIT, NPCI, UIDAI, or Setu (Pine Labs).
        </p>
      </div>
    </section>
  );
}
