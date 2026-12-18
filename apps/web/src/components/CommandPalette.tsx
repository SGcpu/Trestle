import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, ArrowRight, Terminal, Users, Zap } from 'lucide-react';
import { useWorkbench } from '../context/WorkbenchContext';
import { apiFetch } from '../api';

interface CommandItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  action: () => void;
}

const PERSONA_ITEMS = [
  { vua: '9876543210@openaa', name: 'Aarav Deshmukh (Salaried)' },
  { vua: '9876500001@openaa', name: 'Priya Nair (MSME + GST)' },
  { vua: '9876500002@openaa', name: 'Rohan Kulkarni (High-Risk)' },
  { vua: '9876500003@openaa', name: 'Meera Joshi (Empty)' },
  { vua: '9876500004@openaa', name: 'Vikram Yadav (Gig + RD)' },
  { vua: '9876500005@openaa', name: 'Ananya Singhania (HNI)' },
  { vua: '9876500006@openaa', name: 'Karan Verma (Fraud/Mule)' },
  { vua: '9876500007@openaa', name: 'Suresh Kulkarni (Retiree)' },
];

export function CommandPalette() {
  const { paletteOpen, setPaletteOpen, inspectObject, setDrawerOpen, setActiveTab } = useWorkbench();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (paletteOpen) setQuery('');
  }, [paletteOpen]);

  useEffect(() => {
    function onEsc(e: KeyboardEvent) {
      if (e.key === 'Escape' && paletteOpen) setPaletteOpen(false);
    }
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [paletteOpen, setPaletteOpen]);

  const items = useMemo<CommandItem[]>(() => {
    const q = query.trim();
    const list: CommandItem[] = [];

    if (/^(?:cns|fis|ses|qr|pay|rpd|mnd|esg|dl|bill|col|ref|pout|enm|prs|bur)_[a-zA-Z0-9]+$/.test(q)) {
      list.push({
        id: `inspect-${q}`,
        group: 'Object Inspector',
        label: `Inspect Object ${q}`,
        hint: 'Open in Workbench',
        action: () => {
          inspectObject(q);
          setPaletteOpen(false);
        },
      });
    }

    const pages = [
      { to: '/', label: 'Mission Control', hint: 'Topology & 60s Connect' },
      { to: '/api-explorer', label: 'API Explorer', hint: 'OpenAPI 3.1 Runner' },
      { to: '/aa', label: 'Account Aggregator', hint: 'Consents & FI Sessions' },
      { to: '/upi', label: 'UPI, QR & AutoPay', hint: 'QRs, Collect, Refunds, Settlements' },
      { to: '/kyc', label: 'KYC, RPD & eSign', hint: 'Reverse Penny Drop, PAN, DigiLocker' },
      { to: '/bbps', label: 'Bharat Connect (BBPS)', hint: 'Billers, Fetch & Pay' },
      { to: '/payouts', label: 'Payouts (Money-Out)', hint: 'Treasury, IMPS/NEFT/RTGS/UPI, Reversals' },
      { to: '/enach', label: 'eNACH Mandates', hint: '20-char UMRN, Batch Presentments' },
      { to: '/bureau', label: 'Credit Bureau', hint: 'CIBIL/Experian/CRIF, 36m DPD Heatmap' },
      { to: '/personas', label: 'Personas & FIPs', hint: '8 Indian Personas & Scenarios' },
      { to: '/snapshots', label: 'Snapshots (CI/CD)', hint: 'Export & Import trestle.snapshot.v1' },
      { to: '/settings', label: 'Chaos & Settings', hint: 'Keys, Latency, Chaos, Crypto Mode' },
      { to: '/crypto', label: 'Crypto Playground', hint: 'X25519 ECDH & Detached JWS' },
      { to: '/webhooks', label: 'Webhooks & Sink', hint: 'Deliveries & Catcher Sink' },
      { to: '/mcp-studio', label: 'AI & MCP Server', hint: 'MCP Tools, Resources & IDE Config' },
      { to: '/sim/upi/scanner', label: 'MockPay Virtual Scanner', hint: 'Scan QR & Collect Inbox' },
    ];

    for (const p of pages) {
      list.push({
        id: `nav-${p.to}`,
        group: 'Navigation',
        label: p.label,
        hint: p.hint,
        action: () => {
          navigate(p.to);
          setPaletteOpen(false);
        },
      });
    }

    for (const per of PERSONA_ITEMS) {
      list.push({
        id: `persona-${per.vua}`,
        group: 'Personas',
        label: `${per.name}`,
        hint: per.vua,
        action: () => {
          navigate(`/personas?vua=${encodeURIComponent(per.vua)}`);
          setPaletteOpen(false);
        },
      });
    }

    list.push(
      {
        id: 'wb-logs',
        group: 'Actions',
        label: 'Open Workbench: Live API Traffic',
        hint: 'Ctrl+`',
        action: () => {
          setActiveTab('logs');
          setDrawerOpen(true);
          setPaletteOpen(false);
        },
      },
      {
        id: 'act-ping',
        group: 'Actions',
        label: 'Send Test Ping Webhook',
        hint: 'POST /api/v2/webhooks/test-ping',
        action: async () => {
          await apiFetch('/api/v2/webhooks/test-ping', { method: 'POST' });
          setActiveTab('webhooks');
          setDrawerOpen(true);
          setPaletteOpen(false);
        },
      },
      {
        id: 'act-reset',
        group: 'Actions',
        label: 'Reset Sandbox to Seeded Defaults',
        hint: 'POST /api/v2/sim/reset',
        action: async () => {
          await apiFetch('/api/v2/sim/reset', { method: 'POST' });
          setPaletteOpen(false);
          window.location.reload();
        },
      },
    );

    if (!q) return list.slice(0, 14);
    const low = q.toLowerCase();
    return list.filter(
      (i) => i.label.toLowerCase().includes(low) || (i.hint && i.hint.toLowerCase().includes(low)),
    );
  }, [query, navigate, inspectObject, setPaletteOpen, setActiveTab, setDrawerOpen]);

  if (!paletteOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-start justify-center pt-[15vh] p-4"
      onClick={() => setPaletteOpen(false)}
    >
      <div
        className="w-full max-w-xl rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[var(--border-subtle)]">
          <Search className="w-4 h-4 text-[var(--text-muted)]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to page, persona VUA, object ID (cns_*, rpd_*, qr_*), or action..."
            className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
            ESC
          </kbd>
        </div>
        <div className="max-h-80 overflow-y-auto p-1.5 space-y-0.5">
          {items.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--text-muted)]">No matching commands</div>
          ) : (
            items.map((item) => (
              <button
                key={item.id}
                onClick={item.action}
                className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-left hover:bg-[var(--bg-elevated)] transition cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {item.group === 'Personas' ? (
                    <Users className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : item.group === 'Actions' ? (
                    <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  ) : (
                    <Terminal className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                  )}
                  <span className="text-xs font-medium text-[var(--text-primary)] truncate">{item.label}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {item.hint && (
                    <span className="text-[11px] font-mono text-[var(--text-muted)]">{item.hint}</span>
                  )}
                  <ArrowRight className="w-3 h-3 text-[var(--text-muted)]" />
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
