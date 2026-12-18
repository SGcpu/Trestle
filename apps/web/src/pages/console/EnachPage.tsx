import { useEffect, useState } from 'react';
import {
  FileCheck2,
  ExternalLink,
  Play,
  Pause,
  XCircle,
  RefreshCw,
  AlertCircle,
  Layers,
} from 'lucide-react';
import { apiFetch } from '../../api';
import { useWorkbench } from '../../context/WorkbenchContext';
import { DevGuideBanner } from '../../components/DevGuideBanner';

interface EnachMandate {
  id: string;
  umrn: string | null;
  status: string;
  authMode: string;
  customerName: string;
  customerMobile: string;
  bankCode: string;
  ifscCode: string;
  accountNumber: string;
  maxAmountInr: string;
  frequency: string;
  categoryCode: string;
  startDate: string;
  endDate: string;
  authUrl: string;
}

interface EnachPresentment {
  id: string;
  batchId: string;
  mandateId: string;
  umrn: string;
  amountInr: string;
  presentmentDate: string;
  status: string;
  npciCode: string | null;
  npciCategory: string | null;
  npciReason: string | null;
  utr: string | null;
}

interface Analytics {
  total: number;
  settled: number;
  technicalRejects: number;
  capacityReturns: number;
  intentReturns: number;
  accountStatusReturns: number;
}

function mandateBadge(status: string) {
  switch (status) {
    case 'ACTIVE':
      return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
    case 'INITIATED':
      return 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30';
    case 'SUSPENDED':
      return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
    default:
      return 'bg-rose-500/15 text-rose-400 border-rose-500/30';
  }
}

export function EnachPage() {
  const { inspectObject, lastPulse, activeProjectId } = useWorkbench();
  const [mandates, setMandates] = useState<EnachMandate[]>([]);
  const [personas, setPersonas] = useState<Array<{
    id: string;
    fullName: string;
    mobile: string;
    accounts: Array<{ fiType: string; ifscCode: string | null; metadata: Record<string, unknown> }>;
  }>>([]);
  const [presentments, setPresentments] = useState<EnachPresentment[]>([]);
  const [analytics, setAnalytics] = useState<Analytics>({
    total: 0,
    settled: 0,
    technicalRejects: 0,
    capacityReturns: 0,
    intentReturns: 0,
    accountStatusReturns: 0,
  });
  const [error, setError] = useState<string | null>(null);

  // Create Mandate Form
  const [customerName, setCustomerName] = useState('Aarav Deshmukh');
  const [customerMobile, setCustomerMobile] = useState('9876543210');
  const [bankCode, setBankCode] = useState('HDFC');
  const [ifscCode, setIfscCode] = useState('HDFC0000001');
  const [accountNumber, setAccountNumber] = useState('501000991122');
  const [authMode, setAuthMode] = useState('NETBANKING');
  const [maxAmountInr, setMaxAmountInr] = useState('250000.00');
  const [frequency, setFrequency] = useState('MONTHLY');
  const [categoryCode, setCategoryCode] = useState('L001');
  const [startDate, setStartDate] = useState('2026-01-01');
  const [endDate, setEndDate] = useState('2030-12-31');
  const [creating, setCreating] = useState(false);

  // Batch Presentment Runner
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [prsAmountInr, setPrsAmountInr] = useState('25000.00');
  const [simulateCode, setSimulateCode] = useState('');
  const [runningBatch, setRunningBatch] = useState(false);

  async function refresh() {
    try {
      const [mRes, pRes] = await Promise.all([
        apiFetch<{ mandates: EnachMandate[] }>('/api/v2/enach/mandates'),
        apiFetch<{ presentments: EnachPresentment[]; analytics: Analytics }>('/api/v2/enach/presentments'),
      ]);
      setMandates(mRes.mandates);
      setPresentments(pRes.presentments);
      setAnalytics(pRes.analytics);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    refresh();
    apiFetch<{ personas: typeof personas }>('/api/v2/sim/fip/personas')
      .then((r) => setPersonas(r.personas))
      .catch(() => {});
  }, [activeProjectId]);

  useEffect(() => {
    if (lastPulse?.rail === 'ENACH' && lastPulse.method !== 'GET') {
      refresh();
    }
  }, [lastPulse]);

  async function handleCreateMandate(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const res = await apiFetch<EnachMandate>('/api/v2/enach/mandates', {
        method: 'POST',
        body: JSON.stringify({
          authMode,
          customerName,
          customerMobile,
          bankCode,
          ifscCode,
          accountNumber,
          maxAmountInr,
          frequency,
          categoryCode,
          startDate,
          endDate,
        }),
      });
      inspectObject(res.id);
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCreating(false);
    }
  }

  async function handleLifecycle(id: string, action: 'suspend' | 'resume' | 'cancel') {
    setError(null);
    try {
      await apiFetch(`/api/v2/enach/mandates/${id}/${action}`, { method: 'POST', body: '{}' });
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleRunBatch(e: React.FormEvent) {
    e.preventDefault();
    if (selectedIds.length === 0) return;
    setRunningBatch(true);
    setError(null);
    try {
      await apiFetch('/api/v2/enach/presentments', {
        method: 'POST',
        body: JSON.stringify({
          presentments: selectedIds.map((mandateId) => ({
            mandateId,
            amountInr: prsAmountInr,
            presentmentDate: new Date().toISOString().slice(0, 10),
            ...(simulateCode ? { simulateCode } : {}),
          })),
        }),
      });
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRunningBatch(false);
    }
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  return (
    <div className="max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">NPCI eNACH / NACH Mandates</h1>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Set up recurring bank auto-debits (EMIs, SIPs, insurance up to ₹1 Cr) and handle bank bounces cleanly.
          </p>
        </div>
        <button
          onClick={refresh}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs hover:bg-[var(--bg-elevated)]"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      <DevGuideBanner
        title="How eNACH Recurring Auto-Debit Works"
        plainEnglishSummary="Think of eNACH as 'UPI AutoPay for larger amounts (up to ₹1 Crore)' directly on a user's bank account. First, the user gives one-time permission (which mints a 20-char UMRN). Then your backend triggers monthly debits ('presentments') against that UMRN."
        steps={[
          'POST /api/v2/enach/mandates → redirect your user to the returned authUrl (/sim/enach/:id).',
          'User approves via NetBanking/Card/eSign → you receive ENACH_MANDATE_ACTIVE with the 20-char UMRN.',
          'Each month, call POST /api/v2/enach/presentments with the UMRN & amount to collect payment.',
        ]}
        glossary={[
          { term: 'UMRN', meaning: '20-char Unique Mandate Reference Number — save this in your DB to debit later.' },
          { term: 'Presentment', meaning: 'A debit request sent to the bank using an active UMRN.' },
          { term: 'Technical Reject', meaning: 'Your app sent invalid params (e.g. amount > max). Fix your code!' },
          { term: 'Bank Return', meaning: 'Bank bounced the debit (04=Low balance: retry; 06/61=User stopped it).' },
        ]}
        snippetPath="/api/v2/enach/mandates"
        snippetBody={{
          authMode: 'NETBANKING',
          customerName: 'Aarav Deshmukh',
          customerMobile: '9876543210',
          bankCode: 'HDFC',
          ifscCode: 'HDFC0000001',
          accountNumber: '501000991122',
          maxAmountInr: '250000.00',
          frequency: 'MONTHLY',
          startDate: '2026-01-01',
          endDate: '2030-12-31',
        }}
      />

      {error && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-md border border-rose-500/40 bg-rose-500/10 text-rose-400 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Return vs Reject Analytics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <div className="text-[10px] uppercase text-[var(--text-muted)]">Settled</div>
          <div className="text-xl font-mono font-semibold text-emerald-400 tabular-nums mt-0.5">{analytics.settled}</div>
        </div>
        <div className="p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <div className="text-[10px] uppercase text-[var(--text-muted)]">Technical Rejects (Ops)</div>
          <div className="text-xl font-mono font-semibold text-indigo-400 tabular-nums mt-0.5">{analytics.technicalRejects}</div>
        </div>
        <div className="p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <div className="text-[10px] uppercase text-[var(--text-muted)]">Capacity Returns (04/55)</div>
          <div className="text-xl font-mono font-semibold text-amber-400 tabular-nums mt-0.5">{analytics.capacityReturns}</div>
        </div>
        <div className="p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <div className="text-[10px] uppercase text-[var(--text-muted)]">Intent Returns (06/61)</div>
          <div className="text-xl font-mono font-semibold text-orange-400 tabular-nums mt-0.5">{analytics.intentReturns}</div>
        </div>
        <div className="p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <div className="text-[10px] uppercase text-[var(--text-muted)]">Account Status (53/68)</div>
          <div className="text-xl font-mono font-semibold text-rose-400 tabular-nums mt-0.5">{analytics.accountStatusReturns}</div>
        </div>
      </div>

      {/* Create Mandate Form */}
      <form
        onSubmit={handleCreateMandate}
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <FileCheck2 className="w-4 h-4 text-emerald-400" />
            Initiate NPCI eNACH Mandate
          </h2>
          {personas.length > 0 && (
            <select
              defaultValue=""
              onChange={(e) => {
                const p = personas.find((x) => x.id === e.target.value);
                if (!p) return;
                setCustomerName(p.fullName);
                setCustomerMobile(p.mobile);
                const dep = p.accounts.find((a) => a.fiType === 'DEPOSIT');
                if (dep) {
                  const accNum = dep.metadata?.accountNumber;
                  if (typeof accNum === 'string') setAccountNumber(accNum);
                  if (dep.ifscCode) {
                    setIfscCode(dep.ifscCode);
                    setBankCode(dep.ifscCode.slice(0, 4));
                  }
                }
              }}
              className="px-2.5 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[11px]"
            >
              <option value="">Fill from Live Persona...</option>
              {personas.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Customer Name</label>
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className="w-full px-3 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs"
              required
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Mobile</label>
            <input
              type="text"
              value={customerMobile}
              onChange={(e) => setCustomerMobile(e.target.value)}
              className="w-full px-3 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] font-mono text-xs"
              required
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Destination Bank</label>
            <select
              value={bankCode}
              onChange={(e) => setBankCode(e.target.value)}
              className="w-full px-3 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] font-mono text-xs"
            >
              <option value="HDFC">HDFC Bank</option>
              <option value="SBIN">State Bank of India</option>
              <option value="ICIC">ICICI Bank</option>
              <option value="KKBK">Kotak Mahindra</option>
              <option value="UTIB">Axis Bank</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-secondary)] mb-1">IFSC</label>
            <input
              type="text"
              value={ifscCode}
              onChange={(e) => setIfscCode(e.target.value)}
              className="w-full px-3 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] font-mono text-xs uppercase"
              required
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Account Number</label>
            <input
              type="text"
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
              className="w-full px-3 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] font-mono text-xs"
              required
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Max Amount (INR, up to ₹1 Cr)</label>
            <input
              type="text"
              value={maxAmountInr}
              onChange={(e) => setMaxAmountInr(e.target.value)}
              className="w-full px-3 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] font-mono text-xs"
              required
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Auth Mode</label>
            <select
              value={authMode}
              onChange={(e) => setAuthMode(e.target.value)}
              className="w-full px-3 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs"
            >
              <option value="NETBANKING">NETBANKING</option>
              <option value="DEBIT_CARD">DEBIT_CARD</option>
              <option value="ESIGN_SANDBOX">ESIGN_SANDBOX</option>
              <option value="PHYSICAL_NACH">PHYSICAL_NACH</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Frequency / Category</label>
            <div className="flex gap-2">
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value)}
                className="w-1/2 px-2 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs"
              >
                <option value="MONTHLY">MONTHLY</option>
                <option value="QUARTERLY">QUARTERLY</option>
                <option value="YEARLY">YEARLY</option>
                <option value="AS_PRESENTED">AS_PRESENTED</option>
              </select>
              <select
                value={categoryCode}
                onChange={(e) => setCategoryCode(e.target.value)}
                className="w-1/2 px-2 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] font-mono text-xs"
              >
                <option value="L001">L001 Loan</option>
                <option value="M001">M001 SIP</option>
                <option value="I001">I001 Ins</option>
                <option value="U099">U099 Util</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Start Date</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-3 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] font-mono text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-secondary)] mb-1">End Date</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-3 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] font-mono text-xs"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={creating}
          className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-zinc-950 font-medium text-xs disabled:opacity-50"
        >
          {creating ? 'Initiating...' : 'Create Mandate & Generate Hosted ONMAGS Link'}
        </button>
      </form>

      {/* Mandates Table */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <h2 className="text-sm font-semibold">eNACH Mandates ({mandates.length})</h2>
          <span className="text-[11px] text-[var(--text-muted)]">Select mandates below to run a Batch Presentment</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--bg-elevated)] text-[var(--text-secondary)] text-[11px] uppercase">
              <tr>
                <th className="px-3 py-2.5 w-8">Sel</th>
                <th className="px-3 py-2.5">Mandate ID</th>
                <th className="px-3 py-2.5">20-Char UMRN</th>
                <th className="px-3 py-2.5">Customer</th>
                <th className="px-3 py-2.5">Max Amount</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {mandates.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-[var(--text-muted)]">
                    No eNACH mandates yet. Create one above.
                  </td>
                </tr>
              ) : (
                mandates.map((m) => (
                  <tr key={m.id} className="hover:bg-[var(--bg-elevated)]/50">
                    <td className="px-3 py-2.5">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(m.id)}
                        onChange={() => toggleSelect(m.id)}
                      />
                    </td>
                    <td className="px-3 py-2.5 font-mono">
                      <button onClick={() => inspectObject(m.id)} className="text-emerald-400 hover:underline">
                        {m.id}
                      </button>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-cyan-300">{m.umrn || '— (Pending Auth)'}</td>
                    <td className="px-3 py-2.5">{m.customerName}</td>
                    <td className="px-3 py-2.5 font-mono tabular-nums">₹{m.maxAmountInr}</td>
                    <td className="px-3 py-2.5">
                      <span className={`inline-flex px-2 py-0.5 rounded border text-[10px] font-mono ${mandateBadge(m.status)}`}>
                        {m.status}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right space-x-1.5">
                      {m.status === 'INITIATED' && (
                        <a
                          href={m.authUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 hover:bg-cyan-500/25 text-[11px]"
                        >
                          <ExternalLink className="w-3 h-3" />
                          Open Hosted ONMAGS
                        </a>
                      )}
                      {m.status === 'ACTIVE' && (
                        <button
                          onClick={() => handleLifecycle(m.id, 'suspend')}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-amber-500/30 text-amber-400 text-[11px]"
                        >
                          <Pause className="w-3 h-3" />
                          Suspend
                        </button>
                      )}
                      {m.status === 'SUSPENDED' && (
                        <button
                          onClick={() => handleLifecycle(m.id, 'resume')}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-emerald-500/30 text-emerald-400 text-[11px]"
                        >
                          <Play className="w-3 h-3" />
                          Resume
                        </button>
                      )}
                      {m.status !== 'CANCELLED' && m.status !== 'REJECTED' && (
                        <button
                          onClick={() => handleLifecycle(m.id, 'cancel')}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-rose-500/30 text-rose-400 text-[11px]"
                        >
                          <XCircle className="w-3 h-3" />
                          Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Batch Presentment Runner */}
      <form
        onSubmit={handleRunBatch}
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4"
      >
        <h2 className="text-sm font-semibold flex items-center gap-2">
          <Layers className="w-4 h-4 text-cyan-400" />
          Batch Presentment Runner ({selectedIds.length} selected)
        </h2>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Debit Amount (INR)</label>
            <input
              type="text"
              value={prsAmountInr}
              onChange={(e) => setPrsAmountInr(e.target.value)}
              className="px-3 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] font-mono text-xs w-40"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Simulate NPCI Bounce Code</label>
            <select
              value={simulateCode}
              onChange={(e) => setSimulateCode(e.target.value)}
              className="px-3 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] font-mono text-xs"
            >
              <option value="">None (Settle Normal)</option>
              <option value="04">04 — Insufficient Balance (CAPACITY_RETURN)</option>
              <option value="55">55 — Zero Balance / No Activity (CAPACITY_RETURN)</option>
              <option value="06">06 — Payment Stopped by Drawer (INTENT_RETURN)</option>
              <option value="61">61 — Mandate Cancelled by Customer (INTENT_RETURN)</option>
              <option value="53">53 — Account Inoperative (ACCOUNT_STATUS_RETURN)</option>
              <option value="68">68 — Account Blocked / Frozen (ACCOUNT_STATUS_RETURN)</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={runningBatch || selectedIds.length === 0}
            className="px-4 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-600 text-zinc-950 font-medium text-xs disabled:opacity-50"
          >
            {runningBatch ? 'Submitting Batch...' : 'Execute Batch Presentment'}
          </button>
        </div>

        {presentments.length > 0 && (
          <div className="overflow-x-auto pt-2">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--bg-elevated)] text-[var(--text-secondary)] text-[11px] uppercase">
                <tr>
                  <th className="px-3 py-2">Presentment ID</th>
                  <th className="px-3 py-2">UMRN</th>
                  <th className="px-3 py-2">Amount</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">NPCI Classification</th>
                  <th className="px-3 py-2">UTR / Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {presentments.slice(0, 20).map((p) => (
                  <tr key={p.id}>
                    <td className="px-3 py-2 font-mono">
                      <button type="button" onClick={() => inspectObject(p.id)} className="text-emerald-400 hover:underline">
                        {p.id}
                      </button>
                    </td>
                    <td className="px-3 py-2 font-mono">{p.umrn}</td>
                    <td className="px-3 py-2 font-mono tabular-nums">₹{p.amountInr}</td>
                    <td className="px-3 py-2 font-mono">{p.status}</td>
                    <td className="px-3 py-2 font-mono text-[11px]">
                      {p.npciCategory ? `${p.npciCode} · ${p.npciCategory}` : 'SETTLED'}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-[var(--text-secondary)]">
                      {p.utr || p.npciReason || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </form>
    </div>
  );
}
