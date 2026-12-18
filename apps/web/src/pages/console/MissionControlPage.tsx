import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Copy,
  Check,
  Download,
  ExternalLink,
  Play,
  ArrowRight,
  Zap,
} from 'lucide-react';
import { useWorkbench } from '../../context/WorkbenchContext';
import { apiFetch } from '../../api';

type SnippetLang = 'curl' | 'ts' | 'py' | 'go' | 'env';

export function MissionControlPage() {
  const { workspace, lastPulse, inspectObject, activeProjectId } = useWorkbench();
  const navigate = useNavigate();
  const [lang, setLang] = useState<SnippetLang>('curl');
  const [copied, setCopied] = useState(false);
  const [pulseActive, setPulseActive] = useState<string | null>(null);
  const [journeyMsg, setJourneyMsg] = useState<{ text: string; url?: string; id?: string } | null>(null);

  useEffect(() => {
    if (!lastPulse) return;
    setPulseActive(lastPulse.rail);
    const t = setTimeout(() => setPulseActive(null), 1400);
    return () => clearTimeout(t);
  }, [lastPulse]);

  const clientId = workspace?.clientId || 'cli_opensetu_dev_01';
  const piId = workspace?.productInstanceId || 'pi_opensetu_dev_01';

  const snippets: Record<SnippetLang, string> = {
    curl: `curl -X POST http://localhost:4000/api/v2/consents \\
  -H "Content-Type: application/json" \\
  -H "x-client-id: ${clientId}" \\
  -H "x-client-secret: sec_opensetu_dev_secret_01" \\
  -H "x-product-instance-id: ${piId}" \\
  -d '{"vua":"9876543210@openaa","fiTypes":["DEPOSIT"],"purpose":{"code":"101","text":"Loan Underwriting"},"dataRange":{"from":"2026-01-01T00:00:00Z","to":"2026-12-31T23:59:59Z"}}'`,
    ts: `import { OpenSetuClient } from './opensetu-client';

const client = new OpenSetuClient({ baseUrl: 'http://localhost:4000' });
const consent = await client.createConsent({
  vua: '9876543210@openaa',
  fiTypes: ['DEPOSIT', 'MUTUAL_FUNDS'],
  purpose: { code: '101', text: 'Wealth Management' },
  dataRange: { from: '2026-01-01T00:00:00Z', to: '2026-12-31T23:59:59Z' },
});
console.log('Open Hosted Consent:', consent.hostedConsentUrl);`,
    py: `from opensetu_client import OpenSetuClient

client = OpenSetuClient(base_url="http://localhost:4000")
consent = client.create_consent(
    vua="9876543210@openaa",
    fi_types=["DEPOSIT", "GST"],
    purpose={"code": "101", "text": "MSME Cashflow"},
    data_range={"from": "2026-01-01T00:00:00Z", "to": "2026-12-31T23:59:59Z"},
)
print("Hosted URL:", consent["hostedConsentUrl"])`,
    go: `req, _ := http.NewRequest("POST", "http://localhost:4000/api/v2/verify/reverse-penny-drop", bytes.NewBufferString(\`{"expectedName":"Aarav Deshmukh"}\`))
req.Header.Set("Content-Type", "application/json")
req.Header.Set("x-client-id", "${clientId}")
req.Header.Set("x-client-secret", "sec_opensetu_dev_secret_01")
req.Header.Set("x-product-instance-id", "${piId}")
resp, _ := http.DefaultClient.Do(req)`,
    env: `OPENSETU_BASE_URL=http://localhost:4000
OPENSETU_CLIENT_ID=${clientId}
OPENSETU_CLIENT_SECRET=sec_opensetu_dev_secret_01
OPENSETU_PRODUCT_INSTANCE_ID=${piId}
OPENSETU_WEBHOOK_SECRET=${workspace?.webhookSecret || 'whsec_opensetu_dev_01'}`,
  };

  function copySnippet() {
    navigator.clipboard.writeText(snippets[lang]);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  async function launchJourney(id: 1 | 2 | 3 | 4) {
    setJourneyMsg(null);
    if (id === 1) {
      const res = await apiFetch<{ id: string; hostedConsentUrl: string }>('/api/v2/consents', {
        method: 'POST',
        body: JSON.stringify({
          vua: '9876543210@openaa',
          fiTypes: ['DEPOSIT', 'MUTUAL_FUNDS', 'EQUITIES'],
          purpose: { code: '101', text: 'Journey 1 — AA Consent & ECDH' },
          dataRange: { from: new Date(Date.now() - 180 * 86_400_000).toISOString(), to: new Date().toISOString() },
        }),
      });
      inspectObject(res.id);
      setJourneyMsg({ text: `Created AA Consent ${res.id}`, url: `/consent/${res.id}`, id: res.id });
    } else if (id === 2) {
      const res = await apiFetch<{ id: string; hostedPayUrl: string }>('/api/v2/payments/qr', {
        method: 'POST',
        body: JSON.stringify({
          qrType: 'DYNAMIC',
          payeeVpa: 'merchant@openupi',
          payeeName: 'Trestle Demo Store',
          amount: '499.00',
          note: 'Journey 2 Checkout',
        }),
      });
      inspectObject(res.id);
      setJourneyMsg({ text: `Created Dynamic QR ${res.id}`, url: res.hostedPayUrl, id: res.id });
    } else if (id === 3) {
      const res = await apiFetch<{ id: string; shortUrl: string }>('/api/v2/verify/reverse-penny-drop', {
        method: 'POST',
        body: JSON.stringify({ expectedName: 'Aarav Deshmukh', expiryMinutes: 10 }),
      });
      inspectObject(res.id);
      setJourneyMsg({ text: `Initiated ₹1 Reverse Penny Drop ${res.id}`, url: res.shortUrl, id: res.id });
    } else {
      const res = await apiFetch<{ id: string }>('/api/v2/consents', {
        method: 'POST',
        body: JSON.stringify({
          vua: '9876500001@openaa',
          fiTypes: ['DEPOSIT', 'GST'],
          purpose: { code: '102', text: 'MSME Cashflow Underwriting' },
          dataRange: { from: new Date(Date.now() - 360 * 86_400_000).toISOString(), to: new Date().toISOString() },
        }),
      });
      inspectObject(res.id);
      setJourneyMsg({ text: `Created MSME + GST Consent ${res.id}`, url: `/consent/${res.id}`, id: res.id });
    }
  }

  const railNodes = [
    { id: 'AA', title: 'Account Aggregator', sub: 'ReBIT v2.0 + ECDH', to: '/aa' },
    { id: 'UPI', title: 'UPI & Settlements', sub: 'QR · Collect · RPD · AutoPay', to: '/upi' },
    { id: 'PAYOUTS', title: 'Money-Out Payouts', sub: 'IMPS · NEFT · RTGS · FIFO Queue', to: '/payouts' },
    { id: 'ENACH', title: 'NPCI eNACH', sub: 'UMRN · ONMAGS · Batch Debit', to: '/enach' },
    { id: 'BUREAU', title: 'Credit Bureau', sub: 'CIBIL · Experian · CRIF · DPD', to: '/bureau' },
    { id: 'KYC', title: 'KYC & eSign', sub: 'PAN · PennyDrop · DigiLocker', to: '/kyc' },
    { id: 'BBPS', title: 'Bharat Connect', sub: '10 Billers · Fetch & Pay', to: '/bbps' },
  ];

  const isErrorPulse = lastPulse && lastPulse.statusCode >= 400;

  return (
    <div className="max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Mission Control</h1>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Live local FinTech infrastructure topology, 60-second SDK connect, and guided E2E launchers.
          </p>
        </div>
        {lastPulse && (
          <div
            className={`px-3 py-1 rounded-full border text-[11px] font-mono tabular-nums flex items-center gap-2 ${
              isErrorPulse
                ? 'bg-rose-500/10 border-rose-500/40 text-rose-400'
                : 'bg-emerald-500/10 border-emerald-500/40 text-emerald-400'
            }`}
          >
            <Zap className="w-3 h-3" />
            <span>{lastPulse.method} {lastPulse.path}</span>
            <span>{lastPulse.statusCode}</span>
            <span>{lastPulse.latencyMs}ms</span>
          </div>
        )}
      </div>

      {/* 1. Live System Topology Visualizer */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Live System Topology (SSE)
          </h2>
          <span className="text-[11px] text-[var(--text-muted)]">Click any node to open its rail</span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-3 items-center">
          {/* Client App */}
          <div
            onClick={() => navigate('/api-explorer')}
            className="p-3.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] cursor-pointer hover:border-emerald-500/50 transition"
          >
            <div className="text-xs font-semibold">Your App / Client</div>
            <div className="text-[11px] font-mono text-[var(--text-muted)] mt-0.5">cURL · TS · Python</div>
          </div>

          {/* Gateway */}
          <div
            onClick={() => navigate('/settings')}
            className={`p-3.5 rounded-lg border cursor-pointer transition ${
              pulseActive === 'GATEWAY'
                ? 'border-emerald-400 bg-emerald-500/15 shadow-lg shadow-emerald-500/10'
                : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]'
            }`}
          >
            <div className="text-xs font-semibold">Trestle Gateway</div>
            <div className="text-[11px] font-mono text-[var(--text-muted)] mt-0.5">Auth · Idempotency · Chaos</div>
          </div>

          {/* 4 FinTech Rails */}
          <div className="lg:col-span-2 grid grid-cols-2 gap-2">
            {railNodes.map((n) => {
              const active = pulseActive === n.id;
              return (
                <div
                  key={n.id}
                  onClick={() => navigate(n.to)}
                  className={`p-2.5 rounded-lg border cursor-pointer transition ${
                    active
                      ? isErrorPulse
                        ? 'border-rose-400 bg-rose-500/15'
                        : 'border-emerald-400 bg-emerald-500/15'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="text-xs font-semibold">{n.title}</div>
                  <div className="text-[10px] font-mono text-[var(--text-muted)] truncate">{n.sub}</div>
                </div>
              );
            })}
          </div>

          {/* FIPs & Webhooks */}
          <div className="space-y-2">
            <div
              onClick={() => navigate('/personas')}
              className="p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)] cursor-pointer"
            >
              <div className="text-xs font-semibold">11 Mock FIPs & Ledger</div>
              <div className="text-[10px] font-mono text-[var(--text-muted)]">8 Personas · 12mo PRNG</div>
            </div>
            <div
              onClick={() => navigate('/webhooks')}
              className={`p-2.5 rounded-lg border cursor-pointer transition ${
                pulseActive === 'WEBHOOK'
                  ? 'border-cyan-400 bg-cyan-500/15'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]'
              }`}
            >
              <div className="text-xs font-semibold">Webhook Outbox & Sink</div>
              <div className="text-[10px] font-mono text-[var(--text-muted)]">HMAC-SHA256 · Retries</div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Connect Your App in 60 Seconds */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">Connect Your App in 60 Seconds</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Point your app's base URL to <code className="text-emerald-400">http://localhost:4000</code> or download a zero-dependency starter client.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href={`/api/v2/sdk/typescript?workspaceId=${encodeURIComponent(activeProjectId)}`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-mono"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" /> opensetu-client.ts
            </a>
            <a
              href={`/api/v2/sdk/python?workspaceId=${encodeURIComponent(activeProjectId)}`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-mono"
            >
              <Download className="w-3.5 h-3.5 text-sky-400" /> opensetu_client.py
            </a>
            <a
              href={`/api/v2/export/postman?workspaceId=${encodeURIComponent(activeProjectId)}`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-mono"
            >
              <Download className="w-3.5 h-3.5 text-amber-400" /> Download Postman
            </a>
            <a
              href={`/api/v2/export/bruno?workspaceId=${encodeURIComponent(activeProjectId)}`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-mono"
            >
              <Download className="w-3.5 h-3.5 text-cyan-400" /> Download Bruno
            </a>
            <a
              href="/openapi.json"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-mono"
            >
              <ExternalLink className="w-3.5 h-3.5 text-indigo-400" /> openapi.json
            </a>
          </div>
        </div>

        <div className="flex items-center justify-between border-b border-[var(--border-subtle)]">
          <div className="flex gap-1">
            {([
              ['curl', 'cURL'],
              ['ts', 'TypeScript'],
              ['py', 'Python'],
              ['go', 'Go'],
              ['env', '.env'],
            ] as const).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setLang(k)}
                className={`px-3 py-1.5 text-xs font-mono border-b-2 cursor-pointer transition ${
                  lang === k
                    ? 'border-emerald-400 text-emerald-400'
                    : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            onClick={copySnippet}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            Copy
          </button>
        </div>

        <pre className="p-3.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono text-emerald-300 overflow-x-auto">
          {snippets[lang]}
        </pre>
      </section>

      {/* 3. 4 Guided End-to-End Flow Launchers */}
      <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Guided End-to-End Flow Launchers
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { id: 1 as const, title: 'AA Consent → ECDH Decrypt', desc: 'Create ReBIT consent, approve via OTP, inspect lifecycle' },
            { id: 2 as const, title: 'UPI Dynamic QR → MockPay', desc: 'Generate NPCI QR, pay via Virtual Scanner, issue refund' },
            { id: 3 as const, title: 'Reverse Penny Drop (₹1)', desc: 'Verify bank ownership via ₹1 UPI intent + auto-refund' },
            { id: 4 as const, title: 'MSME Lending (Current + GST)', desc: 'Fetch Priya Nair GSTR-1/3B + Axis Current Account' },
          ].map((j) => (
            <button
              key={j.id}
              onClick={() => launchJourney(j.id)}
              className="p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-emerald-500/50 text-left space-y-2 transition cursor-pointer group"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--text-primary)]">{j.title}</span>
                <Play className="w-3.5 h-3.5 text-emerald-400 group-hover:translate-x-0.5 transition" />
              </div>
              <p className="text-[11px] text-[var(--text-secondary)]">{j.desc}</p>
            </button>
          ))}
        </div>

        {journeyMsg && (
          <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-emerald-300">{journeyMsg.text}</span>
            {journeyMsg.url && (
              <a
                href={journeyMsg.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
              >
                Open Hosted Flow <ArrowRight className="w-3 h-3" />
              </a>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
