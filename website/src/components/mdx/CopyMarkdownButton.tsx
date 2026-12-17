'use client';

import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface CopyMarkdownButtonProps {
  title: string;
  description?: string;
  url: string;
}

export function CopyMarkdownButton({ title, description, url }: CopyMarkdownButtonProps) {
  const [copied, setCopied] = useState(false);

  function handleCopy() {
    const md = `# ${title}\n\n${description ? `${description}\n\n` : ''}Source: ${typeof window !== 'undefined' ? window.location.origin : ''}${url}\n`;
    navigator.clipboard.writeText(md);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--trestle-border)] bg-[var(--trestle-surface)] px-2.5 py-1 font-mono text-[11px] text-[var(--trestle-text-secondary)] hover:border-[var(--trestle-border-strong)] hover:text-[var(--trestle-text)] transition-colors cursor-pointer"
    >
      {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
      {copied ? 'Copied Markdown' : 'Copy Markdown'}
    </button>
  );
}
