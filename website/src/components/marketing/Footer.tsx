import React from 'react';
import Link from 'next/link';
import { TrestleMark } from '../brand/TrestleMark';

export function Footer() {
  return (
    <footer className="border-t border-[var(--trestle-border)] bg-[var(--trestle-bg)]">
      <div className="mx-auto max-w-[1200px] px-4 py-14 sm:px-6">
        <div className="grid grid-cols-2 gap-8 md:grid-cols-5">
          <div className="col-span-2 space-y-3">
            <Link href="/" className="inline-flex items-center gap-2">
              <TrestleMark size={22} />
              <span className="font-display text-sm font-bold tracking-tight text-[var(--trestle-text)]">
                trestle
              </span>
            </Link>
            <p className="max-w-xs text-xs leading-relaxed text-[var(--trestle-text-secondary)]">
              100% offline, self-hosted Indian FinTech infrastructure simulator on{' '}
              <code className="font-mono text-[var(--trestle-text)]">localhost:4000</code>.
            </p>
            <p className="max-w-xs text-[11px] leading-relaxed text-[var(--trestle-text-muted)]">
              Simulator only. No affiliation with RBI, ReBIT, NPCI, UIDAI, or Setu (Pine Labs).
            </p>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--trestle-text)]">
              Rails
            </h3>
            <ul className="space-y-2 text-xs text-[var(--trestle-text-secondary)]">
              <li><Link href="/docs/rails/account-aggregator" className="hover:text-[var(--trestle-text)]">Account Aggregator</Link></li>
              <li><Link href="/docs/rails/upi-payments" className="hover:text-[var(--trestle-text)]">UPI &amp; AutoPay</Link></li>
              <li><Link href="/docs/rails/kyc-rpd-esign" className="hover:text-[var(--trestle-text)]">KYC, RPD &amp; eSign</Link></li>
              <li><Link href="/docs/rails/bbps" className="hover:text-[var(--trestle-text)]">Bharat Connect (BBPS)</Link></li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--trestle-text)]">
              Engineering
            </h3>
            <ul className="space-y-2 text-xs text-[var(--trestle-text-secondary)]">
              <li><Link href="/docs/engineering/rebit-cryptography" className="hover:text-[var(--trestle-text)]">ReBIT Cryptography</Link></li>
              <li><Link href="/docs/engineering/webhooks-idempotency" className="hover:text-[var(--trestle-text)]">Webhooks &amp; Chaos</Link></li>
              <li><Link href="/docs/engineering/mock-personas" className="hover:text-[var(--trestle-text)]">8 Indian Personas</Link></li>
              <li><Link href="/docs/engineering/magic-inputs" className="hover:text-[var(--trestle-text)]">Magic Test Inputs</Link></li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--trestle-text)]">
              Resources
            </h3>
            <ul className="space-y-2 text-xs text-[var(--trestle-text-secondary)]">
              <li><Link href="/docs/quickstart" className="hover:text-[var(--trestle-text)]">60s Quickstart</Link></li>
              <li><Link href="/docs/integration/sdks-and-exports" className="hover:text-[var(--trestle-text)]">SDKs &amp; Exports</Link></li>
              <li><Link href="/llms.txt" className="hover:text-[var(--trestle-text)]">llms.txt</Link></li>
              <li><a href="https://github.com/SGcpu/Trestle" target="_blank" rel="noreferrer" className="hover:text-[var(--trestle-text)]">GitHub (Apache 2.0)</a></li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-t border-[var(--trestle-border)] pt-6 text-[11px] text-[var(--trestle-text-muted)]">
          <span>Copyright &copy; 2026 Trestle Contributors. Released under Apache License 2.0.</span>
          <span className="font-mono">localhost:4000 &middot; 0 external calls</span>
        </div>
      </div>
    </footer>
  );
}
