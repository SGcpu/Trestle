import { useEffect, useState } from 'react';
import { Copy, Check, KeyRound, Sliders, RefreshCw, ExternalLink } from 'lucide-react';
import { apiFetch } from '../../api';
import { useWorkbench } from '../../context/WorkbenchContext';

interface Workspace {
  id: string;
  name: string;
  clientId: string;
  clientSecretPreview: string;
  productInstanceId: string;
  webhookUrl: string | null;
  webhookSecret: string;
  cryptoMode: 'PLAIN_SANDBOX' | 'STRICT_REBIT';
  qrScanMode: 'STANDARD_UPI' | 'LAN_WEB_SCAN';
  latencyMs: number;
  chaosRate: number;
  fastForwardPreDebit: boolean;
}

export function OverviewPage() {
  const { refreshStatus } = useWorkbench();
  const [ws, setWs] = useState<Workspace | null>(null);
  const [rotatedSecret, setRotatedSecret] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Editable form state
  const [webhookUrl, setWebhookUrl] = useState('');
  const [cryptoMode, setCryptoMode] = useState<'PLAIN_SANDBOX' | 'STRICT_REBIT'>('PLAIN_SANDBOX');
  const [qrScanMode, setQrScanMode] = useState<'STANDARD_UPI' | 'LAN_WEB_SCAN'>('STANDARD_UPI');
  const [latencyMs, setLatencyMs] = useState(0);
  const [chaosRatePct, setChaosRatePct] = useState(0);
  const [fastForwardPreDebit, setFastForwardPreDebit] = useState(true);

  async function loadWorkspace() {
    const res = await apiFetch<{ workspace: Workspace }>('/api/v2/workspaces/current');
    const w = res.workspace;
    setWs(w);
    setWebhookUrl(w.webhookUrl || '');
    setCryptoMode(w.cryptoMode);
    setQrScanMode(w.qrScanMode);
    setLatencyMs(w.latencyMs);
    setChaosRatePct(Math.round(w.chaosRate * 100));
    setFastForwardPreDebit(w.fastForwardPreDebit);
  }

  useEffect(() => {
    loadWorkspace();
  }, []);

  function copyText(label: string, text: string) {
    navigator.clipboard.writeText(text);
    setCopiedKey(label);
    setTimeout(() => setCopiedKey(null), 1500);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{ workspace: Workspace }>('/api/v2/workspaces/current', {
        method: 'PATCH',
        body: JSON.stringify({
          webhookUrl: webhookUrl.trim() || null,
          cryptoMode,
          qrScanMode,
          latencyMs,
          chaosRate: chaosRatePct / 100,
          fastForwardPreDebit,
        }),
      });
      setWs(res.workspace);
      setStatusMsg('Simulation settings saved.');
      await refreshStatus();
    } catch (err) {
      setStatusMsg(`Error: ${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  }

  async function handleRotate() {
    if (!confirm('Rotate clientSecret and webhookSecret? Existing API callers using the old secret will fail.')) return;
    const res = await apiFetch<{ workspace: Workspace; clientSecret: string }>(
      '/api/v2/workspaces/rotate-keys',
      { method: 'POST' },
    );
    setWs(res.workspace);
    setRotatedSecret(res.clientSecret);
  }

  if (!ws) {
    return <div className="text-slate-400 text-sm">Loading workspace...</div>;
  }

  const credRows = [
    { label: 'Client ID (x-client-id)', value: ws.clientId },
    { label: 'Client Secret (x-client-secret)', value: rotatedSecret || `${ws.clientSecretPreview} (default: sec_opensetu_dev_secret_01)` },
    { label: 'Product Instance ID (x-product-instance-id)', value: ws.productInstanceId },
    { label: 'Webhook Secret (HMAC-SHA256)', value: ws.webhookSecret },
  ];

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-100">Workspace Overview & Controls</h1>
        <p className="text-sm text-slate-400 mt-1">
          Zero-gate local sandbox. All Indian FinTech protocol endpoints share origin{' '}
          <code className="text-emerald-400">http://localhost:4000</code>.
        </p>
      </div>

      {/* API Credentials Card */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-emerald-400" />
            <h2 className="text-base font-semibold">API Credentials</h2>
          </div>
          <div className="flex items-center gap-3">
            <a
              href="/.well-known/jwks.json"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-emerald-400"
            >
              JWKS Endpoint <ExternalLink className="w-3 h-3" />
            </a>
            <button
              onClick={handleRotate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-500/10 text-amber-300 border border-amber-500/30 hover:bg-amber-500/20 transition cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Rotate Keys
            </button>
          </div>
        </div>

        {rotatedSecret && (
          <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
            <strong>New Client Secret generated:</strong>{' '}
            <code className="font-mono">{rotatedSecret}</code> — copy it now, it will not be shown in full again.
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {credRows.map((row) => (
            <div key={row.label} className="p-3 rounded-lg bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] text-slate-400">{row.label}</div>
                <div className="text-xs font-mono text-slate-200 truncate mt-0.5">{row.value}</div>
              </div>
              <button
                onClick={() => copyText(row.label, row.value)}
                className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 shrink-0 cursor-pointer"
                title="Copy"
              >
                {copiedKey === row.label ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Global Simulation Controls */}
      <form onSubmit={handleSave} className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-5">
        <div className="flex items-center gap-2">
          <Sliders className="w-5 h-5 text-sky-400" />
          <h2 className="text-base font-semibold">Global Simulation Controls</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              ReBIT Crypto Mode
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(['PLAIN_SANDBOX', 'STRICT_REBIT'] as const).map((mode) => (
                <button
                  type="button"
                  key={mode}
                  onClick={() => setCryptoMode(mode)}
                  className={`px-3 py-2 rounded-lg text-xs font-mono border text-left cursor-pointer transition ${
                    cryptoMode === mode
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              UPI QR Scan Mode
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(['STANDARD_UPI', 'LAN_WEB_SCAN'] as const).map((mode) => (
                <button
                  type="button"
                  key={mode}
                  onClick={() => setQrScanMode(mode)}
                  className={`px-3 py-2 rounded-lg text-xs font-mono border text-left cursor-pointer transition ${
                    qrScanMode === mode
                      ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="flex justify-between text-xs font-medium text-slate-300 mb-1.5">
              <span>Simulated Network Latency</span>
              <span className="font-mono text-emerald-400">{latencyMs} ms</span>
            </label>
            <input
              type="range"
              min={0}
              max={10000}
              step={100}
              value={latencyMs}
              onChange={(e) => setLatencyMs(Number(e.target.value))}
              className="w-full accent-emerald-500"
            />
          </div>

          <div>
            <label className="flex justify-between text-xs font-medium text-slate-300 mb-1.5">
              <span>Chaos Failure Rate (500 / 429)</span>
              <span className="font-mono text-rose-400">{chaosRatePct}%</span>
            </label>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={chaosRatePct}
              onChange={(e) => setChaosRatePct(Number(e.target.value))}
              className="w-full accent-rose-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">
            Webhook Target URL
          </label>
          <input
            type="url"
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            placeholder="http://localhost:4000/api/v2/sim/webhook-sink/dev_sandbox_01"
            className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-slate-200 focus:outline-none focus:border-emerald-500"
          />
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={fastForwardPreDebit}
            onChange={(e) => setFastForwardPreDebit(e.target.checked)}
            className="accent-emerald-500"
          />
          Fast-forward UPI AutoPay 24h Pre-Debit Notification guard
        </label>

        <div className="flex items-center gap-3 pt-1">
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Simulation Settings'}
          </button>
          {statusMsg && <span className="text-xs text-emerald-400">{statusMsg}</span>}
        </div>
      </form>
    </div>
  );
}
