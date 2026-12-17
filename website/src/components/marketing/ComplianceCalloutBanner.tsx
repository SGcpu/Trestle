import React from 'react';
import { ShieldAlert } from 'lucide-react';

export function ComplianceCalloutBanner() {
  return (
    <section className="border-y border-[var(--trestle-border)] bg-[var(--trestle-surface)]/40">
      <div className="mx-auto max-w-[1200px] px-4 py-6 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center gap-3">
        <ShieldAlert className="h-5 w-5 shrink-0 text-amber-400" />
        <p className="text-xs leading-relaxed text-[var(--trestle-text-secondary)]">
          <strong className="text-[var(--trestle-text)]">SIMULATOR ONLY:</strong>{' '}
          Trestle is an offline developer and educational sandbox with no affiliation to RBI, ReBIT,
          NPCI, UIDAI, or Setu (Pine Labs). All keys, personas, and identifiers (e.g.{' '}
          <code className="font-mono text-[var(--trestle-text)]">SIM-VID-0001</code>) are synthetic
          fixtures. Never use with real customer PII or live financial credentials.
        </p>
      </div>
    </section>
  );
}
