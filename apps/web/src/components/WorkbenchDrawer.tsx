import { useEffect, useState } from 'react';
import {
  ChevronUp,
  ChevronDown,
  Activity,
  GitCommitHorizontal,
  Webhook,
  Terminal,
  Copy,
  Check,
  Trash2,
  RotateCw,
  CheckCircle2,
  XCircle,
  Play,
} from 'lucide-react';
import { useWorkbench, type ApiLogEntry } from '../context/WorkbenchContext';
import { apiFetch } from '../api';

interface InspectorData {
  resourceType: string;
  resourceId: string;
  currentStatus: string;
  lifecycleSteps: Array<{
    state: string;
    label: string;
    status: 'completed' | 'current' | 'upcoming' | 'failed';
    timestamp: string | null;
  }>;
  object: unknown;
  relatedRequests: ApiLogEntry[];
  relatedWebhooks: Array<{ id: string; eventType: string; status: string; createdAt: string }>;
  causalEvents?: Array<{
    id: string;
    triggerEvent: string;
    sideEffectsJson: Array<{ target: string; action: string; summary: string; delta?: string }>;
    effectiveAt: string;
  }>;
}

export function WorkbenchDrawer() {
  const {
    drawerOpen,
    setDrawerOpen,
    activeTab,
    setActiveTab,
    logs,
    clearLogs,
    inspectedId,
    inspectObject,
    webhookTick,
    sseConnected,
  } = useWorkbench();

  const [heightPx, setHeightPx] = useState(320);
  const [statusFilter, setStatusFilter] = useState<'ALL' | '2xx' | '4xx' | '5xx'>('ALL');
  const [selectedLog, setSelectedLog] = useState<ApiLogEntry | null>(null);
  const [copiedCurl, setCopiedCurl] = useState(false);

  // Inspector
  const [inspectorInput, setInspectorInput] = useState('');
  const [inspectorData, setInspectorData] = useState<InspectorData | null>(null);
  const [inspectorErr, setInspectorErr] = useState<string | null>(null);

  // Webhooks
  const [deliveries, setDeliveries] = useState<
    Array<{ id: string; eventType: string; status: string; lastHttpStatus: number | null; lastLatencyMs: number | null }>
  >([]);
  const [sinkMessages, setSinkMessages] = useState<
    Array<{ id: string; eventType: string | null; signatureValid: boolean; bodyText: string; receivedAt: string }>
  >([]);

  // Quick Shell
  const [shellMethod, setShellMethod] = useState<'GET' | 'POST' | 'PATCH'>('GET');
  const [shellPath, setShellPath] = useState('/api/v2/workspaces/current');
  const [shellBody, setShellBody] = useState('{}');
  const [shellOut, setShellOut] = useState('');

  useEffect(() => {
    if (inspectedId) {
      setInspectorInput(inspectedId);
      fetchInspector(inspectedId);
    }
  }, [inspectedId]);

  useEffect(() => {
    if (!drawerOpen || activeTab !== 'webhooks') return;
    Promise.all([
      apiFetch<{ deliveries: typeof deliveries }>('/api/v2/webhooks/deliveries'),
      apiFetch<{ messages: typeof sinkMessages }>('/api/v2/sim/webhook-sink'),
    ])
      .then(([d, s]) => {
        setDeliveries(d.deliveries.slice(0, 20));
        setSinkMessages(s.messages.slice(0, 15));
      })
      .catch(() => {});
  }, [drawerOpen, activeTab, webhookTick]);

  async function fetchInspector(id: string) {
    if (!id.trim()) return;
    setInspectorErr(null);
    try {
      const res = await apiFetch<InspectorData>(`/api/v2/inspector/${encodeURIComponent(id.trim())}`);
      setInspectorData(res);
    } catch (err) {
      setInspectorData(null);
      setInspectorErr((err as Error).message);
    }
  }

  function startResize(e: React.MouseEvent) {
    e.preventDefault();
    const startY = e.clientY;
    const startH = heightPx;
    function onMove(ev: MouseEvent) {
      const next = Math.min(Math.max(startH + (startY - ev.clientY), 240), window.innerHeight * 0.65);
      setHeightPx(next);
    }
    function onUp() {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    }
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }

  function copyCurl(log: ApiLogEntry) {
    const cmd = [
      `curl -X ${log.method} "http://localhost:4000${log.path}"`,
      `  -H "x-client-id: cli_trestle_dev_01"`,
      `  -H "x-client-secret: sec_trestle_dev_secret_01"`,
      `  -H "x-product-instance-id: pi_trestle_dev_01"`,
      log.requestBodyText ? `  -H "Content-Type: application/json" \\\n  -d '${log.requestBodyText}'` : '',
    ]
      .filter(Boolean)
      .join(' \\\n');
    navigator.clipboard.writeText(cmd);
    setCopiedCurl(true);
    setTimeout(() => setCopiedCurl(false), 1500);
  }

  async function runShell() {
    try {
      const res = await apiFetch(shellPath, {
        method: shellMethod,
        body: shellMethod === 'GET' ? undefined : shellBody,
      });
      setShellOut(JSON.stringify(res, null, 2));
    } catch (err) {
      setShellOut(`Error: ${(err as Error).message}`);
    }
  }

  const filteredLogs = logs.filter((l) => {
    if (statusFilter === '2xx') return l.statusCode >= 200 && l.statusCode < 300;
    if (statusFilter === '4xx') return l.statusCode >= 400 && l.statusCode < 500;
    if (statusFilter === '5xx') return l.statusCode >= 500;
    return true;
  });

  const errorCount = logs.filter((l) => l.statusCode >= 400).length;

  return (
    <div
      className="fixed bottom-0 left-0 right-0 z-30 border-t border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl flex flex-col"
      style={{ height: drawerOpen ? `${heightPx}px` : '36px' }}
    >
      {/* Drag Handle */}
      {drawerOpen && (
        <div
          onMouseDown={startResize}
          className="h-1.5 w-full cursor-ns-resize hover:bg-emerald-500/40 transition shrink-0"
          title="Drag to resize Workbench"
        />
      )}

      {/* Minimized / Tab Bar (36px) */}
      <div className="h-9 px-3 flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] shrink-0">
        <div className="flex items-center gap-1 overflow-x-auto">
          <button
            onClick={() => {
              setActiveTab('logs');
              setDrawerOpen(true);
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
              drawerOpen && activeTab === 'logs'
                ? 'bg-emerald-500/15 text-emerald-400'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>API Logs</span>
            <span className="font-mono tabular-nums text-[10px] px-1 rounded bg-[var(--bg-canvas)]">{logs.length}</span>
            {errorCount > 0 && (
              <span className="font-mono tabular-nums text-[10px] px-1 rounded bg-rose-500/20 text-rose-400">
                {errorCount} err
              </span>
            )}
          </button>

          <button
            onClick={() => {
              setActiveTab('inspector');
              setDrawerOpen(true);
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
              drawerOpen && activeTab === 'inspector'
                ? 'bg-indigo-500/15 text-indigo-400'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <GitCommitHorizontal className="w-3.5 h-3.5" />
            <span>Object Inspector</span>
          </button>

          <button
            onClick={() => {
              setActiveTab('webhooks');
              setDrawerOpen(true);
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
              drawerOpen && activeTab === 'webhooks'
                ? 'bg-cyan-500/15 text-cyan-400'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Webhook className="w-3.5 h-3.5" />
            <span>Webhooks</span>
          </button>

          <button
            onClick={() => {
              setActiveTab('shell');
              setDrawerOpen(true);
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
              drawerOpen && activeTab === 'shell'
                ? 'bg-amber-500/15 text-amber-400'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>Quick Shell</span>
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono text-[var(--text-muted)]">
            <span className={`w-1.5 h-1.5 rounded-full ${sseConnected ? 'bg-emerald-400' : 'bg-amber-400'}`} />
            {sseConnected ? 'SSE LIVE' : 'RECONNECTING'}
          </span>
          <button
            onClick={() => setDrawerOpen(!drawerOpen)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <span className="hidden sm:inline">Ctrl+`</span>
            {drawerOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Drawer Body */}
      {drawerOpen && (
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
          {activeTab === 'logs' && (
            <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-subtle)]">
              {/* Left: Log Stream */}
              <div className="flex flex-col min-h-0">
                <div className="px-3 py-1.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
                  <div className="flex gap-1">
                    {(['ALL', '2xx', '4xx', '5xx'] as const).map((f) => (
                      <button
                        key={f}
                        onClick={() => setStatusFilter(f)}
                        className={`px-2 py-0.5 rounded text-[11px] font-mono cursor-pointer ${
                          statusFilter === f
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                  <button
                    onClick={clearLogs}
                    className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" /> Clear
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]">
                  {filteredLogs.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[var(--text-muted)]">
                      No API requests captured yet. Call any endpoint to see live traffic here.
                    </div>
                  ) : (
                    filteredLogs.map((l) => (
                      <div
                        key={l.id}
                        onClick={() => setSelectedLog(l)}
                        className={`px-3 py-1.5 text-xs flex items-center justify-between gap-2 cursor-pointer hover:bg-[var(--bg-elevated)] ${
                          selectedLog?.id === l.id ? 'bg-[var(--bg-elevated)]' : ''
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                              l.statusCode < 300
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : l.statusCode < 500
                                  ? 'bg-amber-500/15 text-amber-400'
                                  : 'bg-rose-500/15 text-rose-400'
                            }`}
                          >
                            {l.statusCode}
                          </span>
                          <span className="font-mono text-[11px] font-semibold text-indigo-400 w-10 shrink-0">{l.method}</span>
                          <span className="font-mono text-[11px] text-[var(--text-primary)] truncate">{l.path}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {l.resourceId && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                inspectObject(l.resourceId!);
                              }}
                              className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25 cursor-pointer"
                            >
                              {l.resourceId}
                            </button>
                          )}
                          <span className="font-mono tabular-nums text-[10px] text-[var(--text-muted)]">{l.latencyMs}ms</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Right: Request/Response Split */}
              <div className="p-3 overflow-y-auto text-xs space-y-2">
                {!selectedLog ? (
                  <div className="text-[var(--text-muted)] text-center py-8">Click any log row to inspect headers, body, and cURL</div>
                ) : (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-[var(--text-primary)]">
                        {selectedLog.method} {selectedLog.path} · {selectedLog.traceId}
                      </span>
                      <button
                        onClick={() => copyCurl(selectedLog)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] cursor-pointer"
                      >
                        {copiedCurl ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />} Copy cURL
                      </button>
                    </div>
                    {selectedLog.requestBodyText && (
                      <div>
                        <div className="text-[10px] uppercase text-[var(--text-muted)] mb-1">Request Body</div>
                        <pre className="p-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono text-[11px] overflow-x-auto">
                          {selectedLog.requestBodyText}
                        </pre>
                      </div>
                    )}
                    {selectedLog.responseBodyText && (
                      <div>
                        <div className="text-[10px] uppercase text-[var(--text-muted)] mb-1">Response Body</div>
                        <pre className="p-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono text-[11px] text-emerald-400 overflow-x-auto max-h-40">
                          {selectedLog.responseBodyText}
                        </pre>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {activeTab === 'inspector' && (
            <div className="p-3 overflow-y-auto space-y-3 text-xs">
              <div className="flex gap-2">
                <input
                  value={inspectorInput}
                  onChange={(e) => setInspectorInput(e.target.value)}
                  placeholder="Enter any object ID (cns_*, fis_*, qr_*, pay_*, pout_*, enm_*, prs_*, bur_*, rpd_*, mnd_*, esg_*, dl_*, ref_*)"
                  className="flex-1 px-3 py-1.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono text-xs"
                />
                <button
                  onClick={() => fetchInspector(inspectorInput)}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium cursor-pointer"
                >
                  Inspect
                </button>
              </div>
              {inspectorErr && <div className="text-rose-400">{inspectorErr}</div>}
              {inspectorData && (
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-bold text-indigo-400">{inspectorData.resourceType}</span>
                    <span className="font-mono text-[var(--text-secondary)]">{inspectorData.resourceId}</span>
                    <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 font-mono text-[11px]">
                      {inspectorData.currentStatus}
                    </span>
                  </div>
                  {/* Horizontal State Machine Timeline */}
                  <div className="flex items-center gap-2 overflow-x-auto py-1">
                    {inspectorData.lifecycleSteps.map((step, i) => (
                      <div key={step.state} className="flex items-center gap-2 shrink-0">
                        <div
                          className={`px-3 py-1.5 rounded-lg border text-[11px] ${
                            step.status === 'completed'
                              ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                              : step.status === 'current'
                                ? 'bg-indigo-500/15 border-indigo-500/50 text-indigo-300 font-semibold'
                                : step.status === 'failed'
                                  ? 'bg-rose-500/15 border-rose-500/50 text-rose-300'
                                  : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-muted)]'
                          }`}
                        >
                          <div className="font-mono">{step.state}</div>
                          <div className="text-[10px] opacity-80">{step.label}</div>
                        </div>
                        {i < inspectorData.lifecycleSteps.length - 1 && (
                          <span className="text-[var(--text-muted)]">→</span>
                        )}
                      </div>
                    ))}
                  </div>
                  <pre className="p-2.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono text-[11px] overflow-x-auto max-h-36">
                    {JSON.stringify(inspectorData.object, null, 2)}
                  </pre>

                  {inspectorData.causalEvents && inspectorData.causalEvents.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[10px] uppercase tracking-wider text-cyan-400 font-semibold">
                        Downstream Causal Ripples ({inspectorData.causalEvents.length})
                      </div>
                      {inspectorData.causalEvents.map((ce) => (
                        <div
                          key={ce.id}
                          className="p-2 rounded-lg bg-cyan-500/5 border border-cyan-500/25 space-y-1"
                        >
                          <div className="font-mono text-[11px] text-cyan-300">{ce.triggerEvent}</div>
                          {ce.sideEffectsJson.map((se, idx) => (
                            <div key={idx} className="text-[11px] text-[var(--text-secondary)] flex items-center justify-between gap-2">
                              <span>
                                <code className="font-mono text-emerald-400">{se.action}</code> · {se.summary}
                              </span>
                              {se.delta && <span className="font-mono text-amber-300 shrink-0">{se.delta}</span>}
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'webhooks' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-subtle)] overflow-hidden min-h-0 flex-1">
              <div className="p-3 overflow-y-auto space-y-1.5 text-xs">
                <div className="font-semibold text-[var(--text-secondary)] mb-1">Recent Deliveries</div>
                {deliveries.map((d) => (
                  <div key={d.id} className="flex items-center justify-between p-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                    <div className="flex items-center gap-2">
                      <span className="font-mono">{d.eventType}</span>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${d.status === 'DELIVERED' ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-400'}`}>
                        {d.status}
                      </span>
                    </div>
                    <button
                      onClick={() => apiFetch(`/api/v2/webhooks/deliveries/${d.id}/replay`, { method: 'POST' })}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--bg-elevated)] text-[10px] cursor-pointer"
                    >
                      <RotateCw className="w-3 h-3" /> Replay
                    </button>
                  </div>
                ))}
              </div>
              <div className="p-3 overflow-y-auto space-y-1.5 text-xs">
                <div className="font-semibold text-[var(--text-secondary)] mb-1">Built-in Sink Inbox</div>
                {sinkMessages.map((m) => (
                  <div key={m.id} className="p-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold">{m.eventType || 'WEBHOOK'}</span>
                      {m.signatureValid ? (
                        <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400"><CheckCircle2 className="w-3 h-3" /> HMAC Valid</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] text-rose-400"><XCircle className="w-3 h-3" /> Invalid</span>
                      )}
                    </div>
                    <pre className="text-[10px] font-mono text-[var(--text-muted)] truncate">{m.bodyText}</pre>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'shell' && (
            <div className="p-3 overflow-y-auto space-y-2 text-xs">
              <div className="flex gap-2">
                <select
                  value={shellMethod}
                  onChange={(e) => setShellMethod(e.target.value as 'GET' | 'POST' | 'PATCH')}
                  className="px-2.5 py-1.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono"
                >
                  <option>GET</option>
                  <option>POST</option>
                  <option>PATCH</option>
                </select>
                <input
                  value={shellPath}
                  onChange={(e) => setShellPath(e.target.value)}
                  className="flex-1 px-3 py-1.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono"
                />
                <button
                  onClick={runShell}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                >
                  <Play className="w-3 h-3" /> Run
                </button>
              </div>
              {shellMethod !== 'GET' && (
                <textarea
                  rows={2}
                  value={shellBody}
                  onChange={(e) => setShellBody(e.target.value)}
                  className="w-full p-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono text-[11px]"
                />
              )}
              {shellOut && (
                <pre className="p-2.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono text-[11px] text-emerald-400 max-h-36 overflow-auto">
                  {shellOut}
                </pre>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
