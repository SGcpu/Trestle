import React from 'react';

interface EndpointBadgeProps {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
}

const METHOD_COLORS: Record<EndpointBadgeProps['method'], string> = {
  GET: 'border-sky-500/30 bg-sky-500/10 text-sky-400',
  POST: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400',
  PATCH: 'border-amber-500/30 bg-amber-500/10 text-amber-400',
  DELETE: 'border-rose-500/30 bg-rose-500/10 text-rose-400',
};

export function EndpointBadge({ method, path }: EndpointBadgeProps) {
  return (
    <div className="my-3 inline-flex flex-wrap items-center gap-2 rounded-lg border border-[var(--trestle-border)] bg-[var(--trestle-surface)] px-3 py-1.5 font-mono text-xs">
      <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${METHOD_COLORS[method]}`}>
        {method}
      </span>
      <code className="text-[var(--trestle-text)]">{path}</code>
    </div>
  );
}
