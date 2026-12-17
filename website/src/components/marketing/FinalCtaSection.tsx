'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, Copy, Terminal } from 'lucide-react';

const CLONE_CMD = 'git clone https://github.com/SGcpu/Trestle.git && cd Trestle && npm install && npm run dev';

export function FinalCtaSection() {
  const [copied, setCopied] = useState(false);

  function handleCopy() {
    navigator.clipboard.writeText(CLONE_CMD);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <section className="relative overflow-hidden bg-[var(--trestle-bg)]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-truss-grid [mask-image:radial-gradient(ellipse_65%_70%_at_50%_50%,#000_35%,transparent_100%)]"
      />
      <div className="relative mx-auto max-w-[1200px] px-4 py-20 sm:px-6 lg:py-28 text-center">
        <h2 className="font-display text-3xl font-bold tracking-tight text-[var(--trestle-text)] sm:text-4xl">
          Ship Indian FinTech integrations without sandbox friction.
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-sm text-[var(--trestle-text-secondary)]">
          Clone Trestle, start Port 4000, and test every consent, QR, RPD, eSign, and BBPS edge case locally.
        </p>

        <div className="mx-auto mt-7 max-w-2xl rounded-xl specular-card p-3 text-left">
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
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--trestle-border)] bg-[var(--trestle-elevated)] px-2.5 py-1.5 font-mono text-[11px] font-medium text-[var(--trestle-text)] hover:border-[var(--trestle-border-strong)] cursor-pointer"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/docs/quickstart"
            className="inline-flex items-center gap-2 rounded-lg bg-[var(--trestle-text)] px-4 py-2.5 text-sm font-semibold text-[var(--trestle-bg)] hover:opacity-90 transition-opacity"
          >
            Read Quickstart <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/docs"
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--trestle-border-strong)] bg-[var(--trestle-surface)] px-4 py-2.5 text-sm font-medium text-[var(--trestle-text)] hover:bg-[var(--trestle-elevated)] transition-colors"
          >
            Browse Documentation
          </Link>
        </div>
      </div>
    </section>
  );
}
