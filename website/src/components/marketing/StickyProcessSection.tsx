'use client';

import React, { useState } from 'react';
import { Lock, Unlock } from 'lucide-react';
import { FigmaBox } from '@/components/ui/FigmaBox';
import { RollingButton } from '@/components/ui/RollingButton';
import { RevealBlur } from '@/components/motion/RevealBlur';

const PLAINTEXT_JSON = `{
  "fipId": "HDFC-FIP",
  "maskedAccNumber": "XXXX4821",
  "currentBalance": "248910.50",
  "currency": "INR",
  "latestTxn": "NEFT CR-ACME TECH-SALARY +145000.00"
}`;

const CIPHER_JSON = `{
  "ver": "2.0.0",
  "keyMaterials": {
    "cryptoAlg": "ECDH",
    "curve": "Curve25519",
    "DHPublicKey": { "KeyValue": "mQENBF8x9...32B_X25519_PUB" },
    "Nonce": "7f9a2c4e1b08...32B_XOR_NONCE"
  },
  "encryptedFI": "aes256gcm://kdf=HKDF-SHA256/iv=9c1a.../tag=e4f8.../ct=91d8c3..."
}`;

export function StickyProcessSection() {
  const [cryptoMode, setCryptoMode] = useState<'plaintext' | 'cipher'>('cipher');

  return (
    <section id="cryptography" className="bg-black py-20 sm:py-28">
      <div className="mx-auto max-w-[1040px] px-4 sm:px-6">
        <RevealBlur>
          <div className="max-w-2xl">
            <FigmaBox>WORKFLOW &amp; CRYPTO</FigmaBox>
            <h2
              className="mt-5 font-display font-semibold tracking-[-0.025em] leading-[1.1] text-white"
              style={{ fontSize: 'clamp(1.85rem, 3.6vw, 3.15rem)' }}
            >
              How Trestle fits your{' '}
              <span className="font-serif-editorial text-emerald-300">
                engineering
              </span>{' '}
              workflow.
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-[#9CA3AF] sm:text-base">
              Zero Docker daemon, zero C++ native builds, and full parity with ReBIT
              X25519 cryptography from day one.
            </p>
          </div>
        </RevealBlur>

        {/* Sticky-Stacking 4-Phase Deck */}
        <div className="mt-12 space-y-6">
          {/* 01 */}
          <div className="lg:sticky lg:top-24 rounded-3xl border border-white/10 bg-[#0A0A0A] p-6 sm:p-8 shadow-[0_-12px_40px_rgba(0,0,0,0.85)]">
            <div className="grid grid-cols-1 gap-6 md:grid-cols-12 md:items-center">
              <div className="md:col-span-7 space-y-3">
                <span className="font-mono text-2xl font-semibold text-emerald-400">
                  01
                </span>
                <h3 className="font-display text-2xl font-semibold text-white">
                  Clone &amp; Boot in 60 Seconds
                </h3>
                <p className="text-sm leading-relaxed text-[#9CA3AF]">
                  Zero Docker required, zero <code className="font-mono text-zinc-300">node-gyp</code>{' '}
                  compilation, and instant PGlite WASM storage with full PostgreSQL
                  parity when you want pgAdmin or Prisma Studio.
                </p>
              </div>
              <div className="md:col-span-5 rounded-2xl border border-white/10 bg-black p-4 font-mono text-xs text-zinc-300">
                <div className="text-zinc-500"># Boots API + Dashboard on :4000</div>
                <div className="mt-2 text-emerald-300">$ npm run dev</div>
                <div className="mt-2 text-zinc-400">
                  ✓ PGlite WASM ready (11ms)
                  <br />✓ 8 Indian personas seeded
                  <br />✓ 10 BBPS billers loaded
                </div>
              </div>
            </div>
          </div>

          {/* 02 */}
          <div className="lg:sticky lg:top-28 rounded-3xl border border-white/10 bg-[#0A0A0A] p-6 sm:p-8 shadow-[0_-12px_40px_rgba(0,0,0,0.85)]">
            <div className="grid grid-cols-1 gap-6 md:grid-cols-12 md:items-center">
              <div className="md:col-span-7 space-y-3">
                <span className="font-mono text-2xl font-semibold text-emerald-400">
                  02
                </span>
                <h3 className="font-display text-2xl font-semibold text-white">
                  Isolate Every App in Its Own Project
                </h3>
                <p className="text-sm leading-relaxed text-[#9CA3AF]">
                  Isolated workspaces (<code className="font-mono text-zinc-300">x-trestle-workspace-id</code>)
                  with dedicated API keys, webhook secrets, per-workspace chaos/latency
                  sliders, and HAR 1.2 HTTP inspector capture.
                </p>
              </div>
              <div className="md:col-span-5 space-y-2 rounded-2xl border border-white/10 bg-black p-4 font-mono text-xs">
                {[
                  { name: 'lending-app-dev', key: 'trst_live_881a...', active: true },
                  { name: 'pfm-ios-staging', key: 'trst_live_402c...', active: false },
                  { name: 'ci-e2e-runner', key: 'trst_live_991f...', active: false },
                ].map((proj) => (
                  <div
                    key={proj.name}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2 ${
                      proj.active
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                        : 'border-white/[0.06] bg-white/[0.02] text-zinc-400'
                    }`}
                  >
                    <span>{proj.name}</span>
                    <span className="text-[10px] opacity-75">{proj.key}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 03 — Interactive Plaintext <-> Cipher Toggle */}
          <div className="lg:sticky lg:top-32 rounded-3xl border border-emerald-500/25 bg-[#050C0A] p-6 sm:p-8 shadow-[0_-12px_40px_rgba(0,0,0,0.85)]">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-5 space-y-3">
                <span className="font-mono text-2xl font-semibold text-emerald-400">
                  03
                </span>
                <h3 className="font-display text-2xl font-semibold text-white">
                  Inspect Real ReBIT X25519 Cryptography
                </h3>
                <p className="text-sm leading-relaxed text-[#9CA3AF]">
                  Every AA session executes the real Sahamati/ReBIT pipeline:{' '}
                  <span className="font-mono text-xs text-emerald-300">
                    X25519 → 32B Nonce XOR → HKDF-SHA256 → AES-256-GCM
                  </span>
                  . Toggle below to inspect the exact wire envelope.
                </p>
                <div className="pt-2">
                  <div className="inline-flex rounded-full border border-white/15 bg-black p-1">
                    <button
                      type="button"
                      onClick={() => setCryptoMode('cipher')}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-mono text-xs font-medium transition-colors cursor-pointer ${
                        cryptoMode === 'cipher'
                          ? 'bg-emerald-500 text-black font-semibold'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Lock className="h-3 w-3" />
                      <span>Cipher Envelope</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCryptoMode('plaintext')}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-mono text-xs font-medium transition-colors cursor-pointer ${
                        cryptoMode === 'plaintext'
                          ? 'bg-emerald-500 text-black font-semibold'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Unlock className="h-3 w-3" />
                      <span>Decrypted FI</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 rounded-2xl border border-white/10 bg-black p-4">
                <div className="mb-2 flex items-center justify-between border-b border-white/[0.06] pb-2 font-mono text-[11px]">
                  <span className="text-zinc-400">
                    {cryptoMode === 'cipher'
                      ? 'GET /api/v2/sessions/ses_9a1f (Encrypted)'
                      : 'HKDF-SHA256 + AES-256-GCM Output (Plaintext)'}
                  </span>
                  <span className="text-emerald-400">
                    {cryptoMode === 'cipher' ? 'STRICT_REBIT' : 'VERIFIED'}
                  </span>
                </div>
                <pre className="overflow-x-auto font-mono text-[11px] leading-relaxed text-emerald-200/90">
                  <code>{cryptoMode === 'cipher' ? CIPHER_JSON : PLAINTEXT_JSON}</code>
                </pre>
              </div>
            </div>
          </div>

          {/* 04 */}
          <div className="lg:sticky lg:top-36 rounded-3xl border border-white/10 bg-[#0A0A0A] p-6 sm:p-8 shadow-[0_-12px_40px_rgba(0,0,0,0.85)]">
            <div className="grid grid-cols-1 gap-6 md:grid-cols-12 md:items-center">
              <div className="md:col-span-7 space-y-3">
                <span className="font-mono text-2xl font-semibold text-emerald-400">
                  04
                </span>
                <h3 className="font-display text-2xl font-semibold text-white">
                  Export Snapshots, Postman &amp; Bruno for CI/CD
                </h3>
                <p className="text-sm leading-relaxed text-[#9CA3AF]">
                  One-click export for <code className="font-mono text-zinc-300">trestle.snapshot.v1</code>{' '}
                  fixtures (<code className="font-mono text-zinc-300">--seed</code>), Postman,
                  Bruno, HAR 1.2, and zero-dep TS/Python SDKs—plus deterministic{' '}
                  <code className="font-mono text-emerald-300">
                    POST /api/v2/sim/reset
                  </code>{' '}
                  between CI suites.
                </p>
                <div className="pt-1">
                  <RollingButton
                    label="CI/CD & Exports Guide"
                    href="/docs/integration/sdks-and-exports"
                    variant="ghost-link"
                  />
                </div>
              </div>
              <div className="md:col-span-5 rounded-2xl border border-white/10 bg-black p-4 font-mono text-xs text-zinc-300">
                <div className="text-zinc-500"># Reset sandbox state in CI</div>
                <div className="mt-2 text-emerald-300">
                  curl -X POST localhost:4000/api/v2/sim/reset
                </div>
                <div className="mt-2 text-zinc-400">
                  {`{ "reset": true, "personas": 8, "ms": 14 }`}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
