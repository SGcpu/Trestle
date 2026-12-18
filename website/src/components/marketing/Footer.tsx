import React from 'react';
import Link from 'next/link';
import { TrestleMark } from '../brand/TrestleMark';

export function Footer() {
  return (
    <footer className="relative overflow-hidden bg-black pt-12 pb-12">
      {/* Oversized Outlined Watermark */}
      <div className="mx-auto max-w-[1320px] px-4 sm:px-6 overflow-hidden">
        <div
          aria-hidden="true"
          className="select-none text-center font-display font-bold tracking-[-0.04em] leading-[0.85] text-transparent"
          style={{
            fontSize: 'clamp(4.5rem, 17vw, 14rem)',
            WebkitTextStroke: '1px rgba(255, 255, 255, 0.14)',
          }}
        >
          trestle
        </div>
      </div>

      {/* 1px Rule + 4-Column Link Grid */}
      <div className="mx-auto mt-8 max-w-[1200px] border-t border-white/[0.08] px-4 pt-12 sm:px-6">
        <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
          <div className="space-y-3">
            <h3 className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-400">
              Rails
            </h3>
            <ul className="space-y-2.5 text-sm text-zinc-400">
              <li>
                <Link href="/docs/rails/account-aggregator" className="hover:text-white transition-colors">
                  Account Aggregator
                </Link>
              </li>
              <li>
                <Link href="/docs/rails/upi-payments" className="hover:text-white transition-colors">
                  UPI &amp; AutoPay
                </Link>
              </li>
              <li>
                <Link href="/docs/rails/kyc-rpd-esign" className="hover:text-white transition-colors">
                  KYC, RPD &amp; eSign
                </Link>
              </li>
              <li>
                <Link href="/docs/rails/bbps" className="hover:text-white transition-colors">
                  Bharat Connect (BBPS)
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h3 className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-400">
              Engineering
            </h3>
            <ul className="space-y-2.5 text-sm text-zinc-400">
              <li>
                <Link href="/docs/engineering/rebit-cryptography" className="hover:text-white transition-colors">
                  ReBIT Cryptography
                </Link>
              </li>
              <li>
                <Link href="/docs/engineering/webhooks-idempotency" className="hover:text-white transition-colors">
                  Webhooks &amp; Chaos
                </Link>
              </li>
              <li>
                <Link href="/docs/engineering/mock-personas" className="hover:text-white transition-colors">
                  8 Indian Personas
                </Link>
              </li>
              <li>
                <Link href="/docs/engineering/magic-inputs" className="hover:text-white transition-colors">
                  Magic Test Inputs
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h3 className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-400">
              Integration
            </h3>
            <ul className="space-y-2.5 text-sm text-zinc-400">
              <li>
                <Link href="/docs/quickstart" className="hover:text-white transition-colors">
                  60s Quickstart
                </Link>
              </li>
              <li>
                <Link href="/docs/integration/sdks-and-exports" className="hover:text-white transition-colors">
                  SDKs &amp; Exports
                </Link>
              </li>
              <li>
                <Link href="/docs/integration/docker-ci" className="hover:text-white transition-colors">
                  Docker &amp; CI/CD
                </Link>
              </li>
              <li>
                <Link href="/llms.txt" className="hover:text-white transition-colors">
                  llms.txt
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h3 className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-400">
              Project
            </h3>
            <ul className="space-y-2.5 text-sm text-zinc-400">
              <li>
                <a
                  href="https://github.com/SGcpu/Trestle"
                  target="_blank"
                  rel="noreferrer"
                  className="hover:text-white transition-colors"
                >
                  GitHub Repository
                </a>
              </li>
              <li>
                <a
                  href="https://github.com/SGcpu/Trestle/blob/main/LICENSE"
                  target="_blank"
                  rel="noreferrer"
                  className="hover:text-white transition-colors"
                >
                  Apache 2.0 License
                </a>
              </li>
              <li>
                <Link href="/docs" className="hover:text-white transition-colors">
                  Documentation Hub
                </Link>
              </li>
              <li>
                <span className="font-mono text-xs text-emerald-400">
                  localhost:4000
                </span>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Attribution Bar */}
        <div className="mt-12 flex flex-col items-start justify-between gap-4 border-t border-white/[0.08] pt-6 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5">
            <TrestleMark size={18} />
            <span className="text-xs text-zinc-500">
              &copy; 2026 Trestle Contributors. Released under the Apache License 2.0.
            </span>
          </div>
          <p className="font-mono text-[11px] text-zinc-500">
            0 external network calls &middot; Simulator only (no RBI / ReBIT / NPCI affiliation)
          </p>
        </div>
      </div>
    </footer>
  );
}
