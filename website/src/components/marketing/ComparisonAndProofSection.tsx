'use client';

import React, { useState } from 'react';
import { Check, X, ChevronDown } from 'lucide-react';
import { FigmaBox } from '@/components/ui/FigmaBox';
import { RevealBlur } from '@/components/motion/RevealBlur';

const COMPARISON_ROWS = [
  {
    trestle: 'Instant git clone zero-gate setup',
    traditional: 'Weeks of KYB, NDA & whitelisting',
  },
  {
    trestle: '100% offline local PGlite / Postgres',
    traditional: 'Flaky shared cloud staging uptime',
  },
  {
    trestle: 'Inject U30, TPV_ERROR, FIP outages & chaos on demand',
    traditional: 'Manual support tickets to trigger edge errors',
  },
  {
    trestle: 'Visual X25519 / JWS Crypto Playground',
    traditional: 'Opaque cipher failures with zero trace',
  },
  {
    trestle: 'Built-in Webhook Sink + HMAC replay',
    traditional: 'Requires ngrok tunnels & manual curl scripts',
  },
  {
    trestle: 'Multi-project isolation + Postman/Bruno export',
    traditional: 'Single shared API key across your whole team',
  },
];

const FAQ_ITEMS = [
  {
    q: 'Does Trestle touch real RBI, ReBIT, or NPCI networks?',
    a: 'No. Trestle executes 100% locally on localhost:4000 with zero external API calls. It is an open-source simulator for local development and CI/CD—never connected to live banking rails.',
  },
  {
    q: 'Can I use my existing PostgreSQL + pgAdmin?',
    a: 'Yes. Trestle boots instantly on embedded PGlite WASM by default, and supports switching DATABASE_URL to your own PostgreSQL instance so you can inspect tables in pgAdmin or Prisma Studio.',
  },
  {
    q: 'How do I test real phone QR scanning?',
    a: 'Trestle generates standard NPCI upi://pay?... URIs and scannable QR codes alongside a hosted local checkout (/sim/upi/...) so you can test both mobile deep-link formatting and instant simulated settlement.',
  },
  {
    q: 'Does STRICT_REBIT match real Sahamati crypto?',
    a: 'Yes. When STRICT_REBIT is enabled, Trestle runs full Curve25519 (X25519) ECDH key agreement, 32-byte Nonce XOR, HKDF-SHA256 key derivation, AES-256-GCM encryption, and RFC 7515 detached RS256 JWS signing.',
  },
  {
    q: 'How do I switch from Trestle to production APIs?',
    a: 'Swap your single BASE_URL and client credentials from localhost:4000 to your TSP/TSP-aggregator endpoint. Request/response schemas, headers, and webhook HMAC signatures match production contracts.',
  },
  {
    q: 'Why zero node-gyp?',
    a: 'Native C++ SQLite/crypto bindings frequently break across Node versions, Apple Silicon, and Windows CI runners. Trestle uses pure WebAssembly (PGlite) and Node WebCrypto so npm install works everywhere.',
  },
];

export function ComparisonAndProofSection() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <section className="bg-black py-20 sm:py-28">
      <div className="mx-auto max-w-[1100px] px-4 sm:px-6">
        {/* 3.7 Polarized 2-Column Comparison */}
        <RevealBlur>
          <div className="mx-auto max-w-2xl text-center">
            <FigmaBox>WHY TRESTLE</FigmaBox>
            <h2
              className="mt-5 font-display font-semibold tracking-[-0.025em] leading-[1.1] text-white"
              style={{ fontSize: 'clamp(1.85rem, 3.6vw, 3.15rem)' }}
            >
              Stop fighting{' '}
              <span className="font-serif-editorial text-emerald-300">gated</span>{' '}
              sandboxes.
            </h2>
          </div>
        </RevealBlur>

        <div className="mx-auto mt-12 grid max-w-[1000px] grid-cols-1 gap-6 md:grid-cols-2">
          {/* Left Column: Trestle */}
          <div
            className="relative overflow-hidden rounded-2xl border border-[rgba(34,197,94,0.45)] bg-[#09090B] p-6 sm:p-7"
            style={{
              backgroundImage:
                'radial-gradient(ellipse 80% 45% at 50% 0%, rgba(34, 197, 94, 0.14), transparent 70%)',
            }}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <span className="font-display text-lg font-bold text-white">
                Trestle Local Engine
              </span>
              <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                APACHE 2.0 · OFFLINE
              </span>
            </div>

            <ul className="mt-5 space-y-3.5">
              {COMPARISON_ROWS.map((row) => (
                <li key={row.trestle} className="flex items-start gap-3 text-sm text-zinc-200">
                  <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-[#22C55E]">
                    <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                  </span>
                  <span>{row.trestle}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Right Column: Traditional Sandboxes */}
          <div className="rounded-2xl border border-white/10 bg-[#09090B] p-6 sm:p-7">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <span className="font-display text-lg font-semibold text-zinc-400">
                Traditional Sandboxes
              </span>
              <span className="rounded-full border border-white/10 px-2.5 py-0.5 font-mono text-[10px] text-zinc-500">
                GATED CLOUD
              </span>
            </div>

            <ul className="mt-5 space-y-3.5">
              {COMPARISON_ROWS.map((row) => (
                <li key={row.traditional} className="flex items-start gap-3 text-sm text-zinc-400">
                  <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-red-500/10 text-[#EF4444]">
                    <X className="h-3.5 w-3.5 stroke-[2.5]" />
                  </span>
                  <span>{row.traditional}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* 3.8 Quantitative Proof: 10x10 Waffle Dot-Matrix + 3 Monospace Stats */}
        <div className="mx-auto mt-16 max-w-[1000px] rounded-2xl border border-white/10 bg-[#050C0A] p-6 sm:p-8">
          <div className="grid grid-cols-1 items-center gap-8 md:grid-cols-12">
            {/* 10x10 Waffle Dot-Matrix */}
            <div className="md:col-span-5 flex items-center gap-6">
              <div
                className="grid grid-cols-10 gap-1.5"
                aria-label="100% offline execution waffle chart"
              >
                {Array.from({ length: 100 }).map((_, idx) => (
                  <span
                    key={idx}
                    className={`h-2.5 w-2.5 rounded-[2px] ${
                      idx < 96 ? 'bg-emerald-400' : 'bg-cyan-400'
                    }`}
                  />
                ))}
              </div>
              <div>
                <div className="font-mono text-3xl font-bold text-white tabular-nums">
                  100%
                </div>
                <p className="mt-1 font-mono text-[11px] uppercase tracking-wider text-emerald-300">
                  Offline Local Execution
                </p>
              </div>
            </div>

            {/* 3 Monospace Stats */}
            <div className="grid grid-cols-3 gap-4 border-t border-white/10 pt-6 md:col-span-7 md:border-t-0 md:border-l md:pt-0 md:pl-8">
              <div>
                <div className="font-mono text-2xl font-bold text-white tabular-nums sm:text-3xl">
                  0ms
                </div>
                <div className="mt-1 font-mono text-[11px] text-zinc-400">
                  Sandbox Approval Wait
                </div>
              </div>
              <div>
                <div className="font-mono text-2xl font-bold text-white tabular-nums sm:text-3xl">
                  11
                </div>
                <div className="mt-1 font-mono text-[11px] text-zinc-400">
                  Seeded FIPs &amp; Billers
                </div>
              </div>
              <div>
                <div className="font-mono text-2xl font-bold text-white tabular-nums sm:text-3xl">
                  00
                </div>
                <div className="mt-1 font-mono text-[11px] text-zinc-400">
                  External Network Calls
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Narrow Centered FAQ Accordion */}
        <div className="mx-auto mt-24 max-w-[780px]">
          <RevealBlur>
            <div className="text-center">
              <FigmaBox>FREQUENT QUESTIONS</FigmaBox>
              <h2 className="mt-4 font-display text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                Built for local speed &amp; production parity.
              </h2>
            </div>
          </RevealBlur>

          <div className="mt-8 space-y-3">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div
                  key={item.q}
                  className="rounded-xl border border-white/10 bg-[#0A0A0A] transition-colors hover:border-white/20"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left cursor-pointer"
                  >
                    <span className="font-display text-sm font-semibold text-white sm:text-base">
                      {item.q}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-zinc-400 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-emerald-400' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="border-t border-white/[0.06] px-5 pb-4 pt-3 text-sm leading-relaxed text-[#9CA3AF]">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
