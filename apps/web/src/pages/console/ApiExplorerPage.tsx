import { useEffect, useState } from 'react';
import { Play, Copy, Check, Download } from 'lucide-react';
import { apiFetch } from '../../api';
import { useWorkbench } from '../../context/WorkbenchContext';

interface OpenApiOp {
  method: string;
  path: string;
  tag: string;
  summary: string;
  exampleBody?: string;
}

export function ApiExplorerPage() {
  const { inspectObject, activeProjectId } = useWorkbench();
  const [ops, setOps] = useState<OpenApiOp[]>([]);
  const [selected, setSelected] = useState<OpenApiOp | null>(null);
  const [pathInput, setPathInput] = useState('');
  const [bodyInput, setBodyInput] = useState('{}');
  const [responseText, setResponseText] = useState('');
  const [statusInfo, setStatusInfo] = useState<{ status: number; ms: number } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch('/openapi.json')
      .then((r) => r.json())
      .then((spec: { paths: Record<string, Record<string, { tags?: string[]; summary?: string; requestBody?: { content?: { 'application/json'?: { schema?: { properties?: Record<string, { example?: unknown; default?: unknown }> } } } } }>> }) => {
        const list: OpenApiOp[] = [];
        for (const [p, methods] of Object.entries(spec.paths || {})) {
          for (const [m, def] of Object.entries(methods)) {
            const props = def.requestBody?.content?.['application/json']?.schema?.properties;
            let ex: Record<string, unknown> | undefined;
            if (props) {
              ex = {};
              for (const [k, v] of Object.entries(props)) {
                if (v.example !== undefined) ex[k] = v.example;
                else if (v.default !== undefined) ex[k] = v.default;
              }
            }
            list.push({
              method: m.toUpperCase(),
              path: p,
              tag: def.tags?.[0] || 'General',
              summary: def.summary || p,
              exampleBody: ex && Object.keys(ex).length > 0 ? JSON.stringify(ex, null, 2) : undefined,
            });
          }
        }
        setOps(list);
        if (list.length > 0) selectOp(list[0]);
      })
      .catch(() => {});
  }, []);

  function selectOp(op: OpenApiOp) {
    setSelected(op);
    setPathInput(op.path);
    setBodyInput(op.exampleBody || '{}');
    setResponseText('');
    setStatusInfo(null);
  }

  async function executeOp() {
    if (!selected) return;
    const t0 = performance.now();
    try {
      const res = await apiFetch(pathInput, {
        method: selected.method,
        body: selected.method === 'GET' ? undefined : bodyInput,
      });
      const ms = Math.round(performance.now() - t0);
      setStatusInfo({ status: 200, ms });
      const text = JSON.stringify(res, null, 2);
      setResponseText(text);
      const idMatch = text.match(/"(?:id|sessionId)"\s*:\s*"((?:cns|fis|qr|pay|rpd|mnd|esg|dl|bill|col|ref)_[a-zA-Z0-9]+)"/);
      if (idMatch) {
        // user can click it or we keep it ready
      }
    } catch (err) {
      const ms = Math.round(performance.now() - t0);
      setStatusInfo({ status: 400, ms });
      setResponseText((err as Error).message);
    }
  }

  function copyCurl() {
    if (!selected) return;
    const cmd = `curl -X ${selected.method} "http://localhost:4000${pathInput}" \\\n  -H "x-client-id: cli_opensetu_dev_01" \\\n  -H "x-client-secret: sec_opensetu_dev_secret_01" \\\n  -H "x-product-instance-id: pi_opensetu_dev_01"${
      selected.method !== 'GET' ? ` \\\n  -H "Content-Type: application/json" \\\n  -d '${bodyInput.replace(/\n/g, ' ')}'` : ''
    }`;
    navigator.clipboard.writeText(cmd);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  const tags = [...new Set(ops.map((o) => o.tag))];

  return (
    <div className="max-w-7xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Offline OpenAPI 3.1 Explorer</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Auto-generated from <code className="text-emerald-400">/openapi.json</code>. Execute live requests and copy snippets.
          </p>
        </div>
        <div className="flex gap-2">
          <a
            href={`/api/v2/export/postman?workspaceId=${encodeURIComponent(activeProjectId)}`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-mono"
          >
            <Download className="w-3.5 h-3.5 text-amber-400" /> Download Postman
          </a>
          <a
            href={`/api/v2/export/bruno?workspaceId=${encodeURIComponent(activeProjectId)}`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-mono"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" /> Download Bruno
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Left: Endpoint Tree */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 max-h-[70vh] overflow-y-auto space-y-3">
          {tags.map((tag) => (
            <div key={tag} className="space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] px-2">{tag}</div>
              {ops
                .filter((o) => o.tag === tag)
                .map((op) => (
                  <button
                    key={`${op.method}-${op.path}`}
                    onClick={() => selectOp(op)}
                    className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left text-xs cursor-pointer ${
                      selected === op
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <span className="font-mono text-[10px] font-bold w-10 text-indigo-400 shrink-0">{op.method}</span>
                    <span className="font-mono text-[11px] truncate">{op.path}</span>
                  </button>
                ))}
            </div>
          ))}
        </div>

        {/* Right: Runner */}
        <div className="lg:col-span-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-4">
          {selected && (
            <>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold">{selected.summary}</div>
                  <div className="text-[11px] font-mono text-[var(--text-muted)]">{selected.tag}</div>
                </div>
                <button
                  onClick={copyCurl}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />} Copy cURL
                </button>
              </div>

              <div className="flex gap-2">
                <span className="px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono text-xs font-bold text-indigo-400">
                  {selected.method}
                </span>
                <input
                  value={pathInput}
                  onChange={(e) => setPathInput(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono text-xs"
                />
                <button
                  onClick={executeOp}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" /> Execute
                </button>
              </div>

              {selected.method !== 'GET' && (
                <div>
                  <div className="text-[11px] text-[var(--text-muted)] mb-1">Request JSON Body</div>
                  <textarea
                    rows={6}
                    value={bodyInput}
                    onChange={(e) => setBodyInput(e.target.value)}
                    className="w-full p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono text-xs"
                  />
                </div>
              )}

              {statusInfo && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className={statusInfo.status < 300 ? 'text-emerald-400' : 'text-rose-400'}>
                      HTTP {statusInfo.status} · {statusInfo.ms}ms
                    </span>
                    {(() => {
                      const m = responseText.match(/"((?:cns|fis|qr|pay|rpd|mnd|esg|dl|bill|col|ref)_[a-zA-Z0-9]+)"/);
                      return m ? (
                        <button
                          onClick={() => inspectObject(m[1])}
                          className="text-indigo-400 hover:underline cursor-pointer"
                        >
                          Inspect {m[1]} in Workbench →
                        </button>
                      ) : null;
                    })()}
                  </div>
                  <pre className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono text-[11px] text-emerald-300 max-h-72 overflow-auto">
                    {responseText}
                  </pre>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
