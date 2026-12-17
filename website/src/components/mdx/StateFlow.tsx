import React from 'react';

interface StateFlowProps {
  states: string[];
}

export function StateFlow({ states }: StateFlowProps) {
  return (
    <div className="my-4 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--trestle-border)] bg-[var(--trestle-surface)] p-4 font-mono text-xs">
      {states.map((s, idx) => (
        <React.Fragment key={s}>
          <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-medium text-emerald-400">
            {s}
          </span>
          {idx < states.length - 1 && (
            <span className="text-[var(--trestle-text-muted)]">&rarr;</span>
          )}
        </React.Fragment>
      ))}
    </div>
  );
}
