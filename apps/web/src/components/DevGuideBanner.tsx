import { useState } from 'react';
import { BookOpen, ChevronDown, ChevronRight, Copy, Check, Code2 } from 'lucide-react';
import { useWorkbench } from '../context/WorkbenchContext';

export interface GlossaryItem {
  term: string;
  meaning: string;
}

export interface DevGuideBannerProps {
  title: string;
  plainEnglishSummary: string;
  steps: string[];
  glossary: GlossaryItem[];
  snippetPath: string;
  snippetMethod?: 'GET' | 'POST';
  snippetBody?: Record<string, unknown>;
}

export function DevGuideBanner({
  title,
  plainEnglishSummary,
  steps,
  glossary,
  snippetPath,
  snippetMethod = 'POST',
  snippetBody,
}: DevGuideBannerProps) {
  const { workspace } = useWorkbench();
  const [open, setOpen] = useState(true);
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState(false);

  const clientId = workspace?.clientId || 'cli_opensetu_dev_01';
  const piId = workspace?.productInstanceId || 'pi_opensetu_dev_01';

  const bodyLine =
    snippetMethod === 'POST' && snippetBody
      ? `,\n  body: JSON.stringify(${JSON.stringify(snippetBody, null, 2)})`
      : '';

  const jsSnippet = `const res = await fetch('http://localhost:4000${snippetPath}', {
  method: '${snippetMethod}',
  headers: {
    'Content-Type': 'application/json',
    'x-client-id': '${clientId}',
    'x-client-secret': 'sec_opensetu_dev_secret_01',
    'x-product-instance-id': '${piId}',
  }${bodyLine}
});
const data = await res.json();`;

  function copyCode() {
    navigator.clipboard.writeText(jsSnippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 overflow-hidden">
      <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-2 text-xs font-medium text-indigo-300 hover:text-indigo-200"
        >
          {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          <BookOpen className="w-3.5 h-3.5" />
          <span>Developer Guide: {title}</span>
          <span className="text-[11px] font-normal text-[var(--text-muted)] hidden sm:inline">
            — Plain-English Guide &amp; Integration Steps
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setOpen(true);
            setShowCode((v) => !v);
          }}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-indigo-500/30 bg-indigo-500/10 text-indigo-300 hover:bg-indigo-500/20 text-[11px] font-mono"
        >
          <Code2 className="w-3.5 h-3.5" />
          {showCode ? 'Hide fetch() Snippet' : 'Show fetch() Snippet'}
        </button>
      </div>

      {open && (
        <div className="px-4 pb-4 pt-1 border-t border-indigo-500/20 space-y-3">
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            {plainEnglishSummary}
          </p>

          {/* 3-Step Integration Flow */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            {steps.map((step, i) => (
              <div
                key={i}
                className="px-3 py-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] flex items-start gap-2"
              >
                <span className="w-4 h-4 rounded-full bg-indigo-500/20 text-indigo-300 font-mono text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                  {i + 1}
                </span>
                <span>{step}</span>
              </div>
            ))}
          </div>

          {/* Plain-English Glossary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {glossary.map((g) => (
              <div
                key={g.term}
                className="px-2.5 py-1.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[11px]"
              >
                <span className="font-mono text-emerald-400 font-medium">{g.term}:</span>{' '}
                <span className="text-[var(--text-secondary)]">{g.meaning}</span>
              </div>
            ))}
          </div>

          {showCode && (
            <div className="relative rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
              <button
                type="button"
                onClick={copyCode}
                className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              <pre className="text-[11px] font-mono text-cyan-300 overflow-x-auto pr-16">
                {jsSnippet}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
