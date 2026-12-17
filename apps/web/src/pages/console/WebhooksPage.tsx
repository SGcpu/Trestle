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
          <h1 className="text-2xl font-bold">Webhook Inspector & Built-in Sink</h1>
          <p className="text-sm text-slate-400 mt-1">
            Inspect outbound HMAC-SHA256 webhook deliveries and verify incoming payloads in the local sink.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          <button
            onClick={handlePing}
            disabled={pinging}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" /> {pinging ? 'Sending...' : 'Send Test Ping'}
          </button>
        </div>
      </div>

      {/* Outbound Deliveries */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
        <h2 className="text-sm font-semibold">Outbound Webhook Deliveries ({deliveries.length})</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-400 border-b border-slate-800">
                <th className="py-2 pr-3">Event Type</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">HTTP</th>
                <th className="py-2 pr-3">Latency</th>
                <th className="py-2 pr-3">Attempts</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {deliveries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-4 text-center text-slate-500">
                    No outbound deliveries yet. Click "Send Test Ping" to test.
                  </td>
                </tr>
              ) : (
                deliveries.map((d) => (
                  <tr key={d.id} className="border-b border-slate-800/50">
                    <td className="py-2 pr-3 font-mono text-slate-200">{d.eventType}</td>
                    <td className="py-2 pr-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                          d.status === 'DELIVERED'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : d.status === 'DEAD_LETTER'
                              ? 'bg-rose-500/15 text-rose-300'
                              : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {d.status}
                      </span>
                    </td>
                    <td className="py-2 pr-3 font-mono text-slate-300">{d.lastHttpStatus ?? '-'}</td>
                    <td className="py-2 pr-3 font-mono text-slate-400">
                      {d.lastLatencyMs !== null ? `${d.lastLatencyMs}ms` : '-'}
                    </td>
                    <td className="py-2 pr-3 font-mono text-slate-400">{d.attemptCount}</td>
                    <td className="py-2 text-right">
                      <button
                        onClick={() => handleReplay(d.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 cursor-pointer"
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
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Built-in Webhook Catcher Sink ({sinkMessages.length})</h2>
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
            <div className="text-xs text-slate-500 py-4 text-center">
              Sink is empty. Default workspace webhookUrl points here automatically.
            </div>
          ) : (
            sinkMessages.map((m) => (
              <div key={m.id} className="p-3 rounded-lg bg-slate-950/70 border border-slate-800 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-semibold text-slate-200">{m.eventType || 'WEBHOOK'}</span>
                    {m.signatureValid ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                        <CheckCircle2 className="w-3 h-3" /> Signature Valid
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-rose-500/15 text-rose-300 border border-rose-500/30">
                        <XCircle className="w-3 h-3" /> Invalid Signature
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-mono text-slate-500">
                    {new Date(m.receivedAt).toLocaleTimeString()}
                  </span>
                </div>
                <pre className="text-[11px] font-mono text-slate-300 overflow-x-auto bg-slate-900/80 p-2 rounded">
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
