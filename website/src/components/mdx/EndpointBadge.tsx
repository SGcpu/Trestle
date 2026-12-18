'use client';

import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface EndpointBadgeProps {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
}

const METHOD_COLORS: Record<EndpointBadgeProps['method'], string> = {
  GET: 'border-cyan-500/35 bg-cyan-500/12 text-cyan-400',
  POST: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-400',
  PATCH: 'border-amber-500/35 bg-amber-500/12 text-amber-400',
  DELETE: 'border-rose-500/35 bg-rose-500/12 text-rose-400',
};

export function EndpointBadge({ method, path }: EndpointBadgeProps) {
  const [copied, setCopied] = useState(false);

  function handleCopy() {
    navigator.clipboard.writeText(path);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="my-3 inline-flex max-w-full items-center gap-2.5 rounded-xl border border-[var(--trestle-border)] bg-[var(--trestle-surface)] px-3 py-2 font-mono text-xs">
      <span
        className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-semibold tracking-wider ${METHOD_COLORS[method]}`}
      >
        {method}
      </span>
      <code className="min-w-0 truncate text-[var(--trestle-text)]">{path}</code>
      <button
        type="button"
        onClick={handleCopy}
        aria-label={`Copy ${path}`}
        className="ml-1 inline-flex shrink-0 items-center justify-center rounded-md p-1 text-[var(--trestle-text-muted)] hover:bg-white/[0.06] hover:text-[var(--trestle-text)] transition-colors cursor-pointer"
      >
        {copied ? (
          <Check className="h-3.5 w-3.5 text-emerald-400" />
        ) : (
          <Copy className="h-3.5 w-3.5" />
        )}
      </button>
    </div>
  );
}
