import React from 'react';

interface StateFlowProps {
  states?: string[];
  steps?: string[];
}

export function StateFlow({ states, steps }: StateFlowProps) {
  const items = states ?? steps ?? [];

  return (
    <div className="my-4 flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--trestle-border)] bg-[var(--trestle-surface)] p-4 font-mono text-xs">
      {items.map((s, idx) => {
        const isError =
          s.includes('FAIL') || s.includes('ERROR') || s.includes('REVOKED') || s.includes('REJECT');
        return (
          <React.Fragment key={`${s}-${idx}`}>
            <span
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium ${
                isError
                  ? 'border-rose-500/35 bg-rose-500/10 text-rose-400'
                  : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isError ? 'bg-rose-400' : 'bg-emerald-400'
                }`}
              />
              {s}
            </span>
            {idx < items.length - 1 && (
              <span className="text-[var(--trestle-text-muted)]" aria-hidden="true">
                &rarr;
              </span>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}
