import React from 'react';

const METRICS = [
  { value: '8', label: 'ReBIT FI Types' },
  { value: '8', label: 'Indian Personas' },
  { value: '0', label: 'External Calls' },
  { value: '3-OS', label: 'CI Verified' },
  { value: '100%', label: 'Integer Paise' },
];

export function ProofMetricsBar() {
  return (
    <section className="border-y border-[var(--trestle-border)] bg-[var(--trestle-surface)]/50">
      <div className="mx-auto max-w-[1200px] px-4 py-6 sm:px-6">
        <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-5 lg:gap-0 lg:divide-x lg:divide-[var(--trestle-border)]">
          {METRICS.map((item) => (
            <div key={item.label} className="flex flex-col items-start lg:items-center lg:px-6">
              <span className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-[var(--trestle-text)]">
                {item.value}
              </span>
              <span className="mt-1 text-xs text-[var(--trestle-text-secondary)]">
                {item.label}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
