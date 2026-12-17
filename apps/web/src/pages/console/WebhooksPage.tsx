import { useEffect, useState } from 'react';
import { Send, RotateCw, Trash2, CheckCircle2, XCircle, RefreshCw } from 'lucide-react';
import { apiFetch } from '../../api';

interface Delivery {
  id: string;
  eventId: string;
  eventType: string;
  targetUrl: string;
  status: string;
  attemptCount: number;
  lastHttpStatus: number | null;
  lastLatencyMs: number | null;
  payloadJson: unknown;
  createdAt: string;
}

interface SinkMessage {
  id: string;
  eventId: string | null;
  eventType: string | null;
  signatureValid: boolean;
  bodyText: string;
  headersJson: Record<string, string>;
  receivedAt: string;
}

export function WebhooksPage() {
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [sinkMessages, setSinkMessages] = useState<SinkMessage[]>([]);
  const [pinging, setPinging] = useState(false);

  async function loadAll() {
    const [dRes, sRes] = await Promise.all([
      apiFetch<{ deliveries: Delivery[] }>('/api/v2/webhooks/deliveries'),
      apiFetch<{ messages: SinkMessage[] }>('/api/v2/sim/webhook-sink'),
    ]);
    setDeliveries(dRes.deliveries);
    setSinkMessages(sRes.messages);
  }

  useEffect(() => {
    loadAll();
    const t = setInterval(loadAll, 2000);
    return () => clearInterval(t);
  }, []);

  async function handlePing() {
    setPinging(true);
    try {
      await apiFetch('/api/v2/webhooks/test-ping', { method: 'POST' });
      setTimeout(loadAll, 400);
    } finally {
      setPinging(false);
    }
  }

  async function handleReplay(id: string) {
    await apiFetch(`/api/v2/webhooks/deliveries/${id}/replay`, { method: 'POST' });
    setTimeout(loadAll, 400);
  }

  async function handleClearSink() {
    await apiFetch('/api/v2/sim/webhook-sink', { method: 'DELETE' });
    await loadAll();
  }

  return (
    <div className="max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">Webhook Inspector & Built-in Sink</h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Inspect outbound HMAC-SHA256 webhook deliveries and verify incoming payloads in the local sink.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] cursor-pointer transition"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          <button
            onClick={handlePing}
            disabled={pinging}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer transition disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" /> {pinging ? 'Sending...' : 'Send Test Ping'}
          </button>
        </div>
      </div>

      {/* Outbound Deliveries */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">Outbound Webhook Deliveries ({deliveries.length})</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
                <th className="py-2 pr-3 font-medium">Event Type</th>
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 pr-3 font-medium">HTTP</th>
                <th className="py-2 pr-3 font-medium">Latency</th>
                <th className="py-2 pr-3 font-medium">Attempts</th>
                <th className="py-2 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {deliveries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-4 text-center text-[var(--text-muted)]">
                    No outbound deliveries yet. Click "Send Test Ping" to test.
                  </td>
                </tr>
              ) : (
                deliveries.map((d) => (
                  <tr key={d.id} className="border-b border-[var(--border-subtle)]/60">
                    <td className="py-2.5 pr-3 font-mono text-[var(--text-primary)]">{d.eventType}</td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-medium border ${
                          d.status === 'DELIVERED'
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                            : d.status === 'DEAD_LETTER'
                              ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                              : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                        }`}
                      >
                        {d.status}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-[var(--text-secondary)]">{d.lastHttpStatus ?? '-'}</td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-[var(--text-muted)]">
                      {d.lastLatencyMs !== null ? `${d.lastLatencyMs}ms` : '-'}
                    </td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-[var(--text-muted)]">{d.attemptCount}</td>
                    <td className="py-2.5 text-right">
                      <button
                        onClick={() => handleReplay(d.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[11px] text-[var(--text-primary)] cursor-pointer transition"
                      >
                        <RotateCw className="w-3 h-3" /> Replay
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Built-in Webhook Sink */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Built-in Webhook Catcher Sink ({sinkMessages.length})</h2>
          {sinkMessages.length > 0 && (
            <button
              onClick={handleClearSink}
              className="inline-flex items-center gap-1 text-xs text-rose-400 hover:text-rose-300 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Clear Sink
            </button>
          )}
        </div>

        <div className="space-y-2.5">
          {sinkMessages.length === 0 ? (
            <div className="text-xs text-[var(--text-muted)] py-4 text-center">
              Sink is empty. Default workspace webhookUrl points here automatically.
            </div>
          ) : (
            sinkMessages.map((m) => (
              <div key={m.id} className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-semibold text-[var(--text-primary)]">{m.eventType || 'WEBHOOK'}</span>
                    {m.signatureValid ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                        <CheckCircle2 className="w-3 h-3" /> Signature Valid
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-rose-500/10 text-rose-400 border border-rose-500/30">
                        <XCircle className="w-3 h-3" /> Invalid Signature
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                    {new Date(m.receivedAt).toLocaleTimeString()}
                  </span>
                </div>
                <pre className="text-[11px] font-mono text-[var(--text-secondary)] overflow-x-auto bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-2.5 rounded">
                  {m.bodyText}
                </pre>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
