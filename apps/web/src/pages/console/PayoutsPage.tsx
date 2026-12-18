import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Plus,
  RefreshCw,
  RotateCcw,
  XCircle,
  Wallet,
  Zap,
  AlertCircle,
} from 'lucide-react';
import { apiFetch } from '../../api';
import { useWorkbench } from '../../context/WorkbenchContext';
import { DevGuideBanner } from '../../components/DevGuideBanner';

interface Treasury {
  workspaceId: string;
  accountNumber: string;
  ifscCode: string;
  balancePaise: string;
  balanceInr: string;
  reservedPaise: string;
  reservedInr: string;
  queuedCount: number;
}

interface Payout {
  id: string;
  fundAccountId: string;
  mode: 'IMPS' | 'NEFT' | 'RTGS' | 'UPI';
  purpose: string;
  amountInr: string;
  feeInr: string;
  status: string;
  queueReason: string | null;
  utr: string | null;
  failureReason: string | null;
  reversalReason: string | null;
  narration: string | null;
  createdAt: string;
}

const RAIL_HINTS: Record<'IMPS' | 'NEFT' | 'RTGS' | 'UPI', string> = {
  IMPS: 'Max ₹5,00,000 · Fee ₹5.00 · Bank Account · Instant',
  NEFT: 'No limit · Fee ₹2.00 · Bank Account · 2s Settlement',
  RTGS: 'Min ₹2,00,000 · Fee ₹25.00 · Bank Account · Instant',
  UPI: 'Max ₹1,00,000 · Fee ₹0.00 · VPA Address · Instant',
};

function statusBadgeClass(status: string): string {
  switch (status) {
    case 'PROCESSED':
      return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
    case 'PROCESSING':
      return 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30';
    case 'QUEUED':
      return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
    case 'FAILED':
    case 'REVERSED':
      return 'bg-rose-500/15 text-rose-400 border-rose-500/30';
    default:
      return 'bg-zinc-500/15 text-zinc-400 border-zinc-500/30';
  }
}

export function PayoutsPage() {
  const { inspectObject, lastPulse, activeProjectId } = useWorkbench();
  const [treasury, setTreasury] = useState<Treasury | null>(null);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [personas, setPersonas] = useState<Array<{
    id: string;
    fullName: string;
    primaryVpa?: string | null;
    accounts: Array<{ fiType: string; ifscCode: string | null; metadata: Record<string, unknown> }>;
  }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Top-up modal
  const [topupOpen, setTopupOpen] = useState(false);
  const [topupAmount, setTopupAmount] = useState('50000.00');
  const [topupBusy, setTopupBusy] = useState(false);

  // Composite payout form
  const [mode, setMode] = useState<'IMPS' | 'NEFT' | 'RTGS' | 'UPI'>('IMPS');
  const [purpose, setPurpose] = useState('loan_disbursal');
  const [amountInr, setAmountInr] = useState('25000.00');
  const [beneficiaryName, setBeneficiaryName] = useState('Aarav Deshmukh');
  const [bankAccountNumber, setBankAccountNumber] = useState('501000123456');
  const [bankIfsc, setBankIfsc] = useState('HDFC0000001');
  const [vpaAddress, setVpaAddress] = useState('aarav@okhdfcbank');
  const [narration, setNarration] = useState('Loan Disbursal #LN-904');
  const [queueIfLowBalance, setQueueIfLowBalance] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  async function refresh() {
    try {
      const [trRes, pRes] = await Promise.all([
        apiFetch<{ treasury: Treasury }>('/api/v2/payouts/treasury'),
        apiFetch<{ payouts: Payout[] }>('/api/v2/payouts'),
      ]);
      setTreasury(trRes.treasury);
      setPayouts(pRes.payouts);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
    apiFetch<{ personas: typeof personas }>('/api/v2/sim/fip/personas')
      .then((r) => setPersonas(r.personas))
      .catch(() => {});
  }, [activeProjectId]);

  useEffect(() => {
    if (lastPulse?.rail === 'PAYOUTS' && lastPulse.method !== 'GET') {
      refresh();
    }
  }, [lastPulse]);

  // Poll briefly while any payout is PROCESSING or newly PROCESSED (< 6s old, for ...7777 auto-reversal)
  useEffect(() => {
    const now = Date.now();
    const hasPendingTransition = payouts.some(
      (p) =>
        p.status === 'PROCESSING' ||
        (p.status === 'PROCESSED' && now - Date.parse(p.createdAt) < 6000),
    );
    if (!hasPendingTransition) return;
    const t = setInterval(refresh, 1500);
    return () => clearInterval(t);
  }, [payouts]);

  async function handleTopup(e: React.FormEvent) {
    e.preventDefault();
    setTopupBusy(true);
    setError(null);
    try {
      await apiFetch('/api/v2/payouts/treasury/topup', {
        method: 'POST',
        body: JSON.stringify({ amountInr: topupAmount }),
      });
      setTopupOpen(false);
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setTopupBusy(false);
    }
  }

  async function handleCreatePayout(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<Payout>('/api/v2/payouts', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          purpose,
          amountInr,
          narration,
          queueIfLowBalance,
          contact: { name: beneficiaryName, contactType: 'borrower' },
          fundAccount:
            mode === 'UPI'
              ? { accountType: 'vpa', vpaAddress }
              : { accountType: 'bank_account', bankAccountNumber, bankIfsc },
        }),
      });
      inspectObject(res.id);
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancel(id: string) {
    setError(null);
    try {
      await apiFetch(`/api/v2/payouts/${id}/cancel`, { method: 'POST', body: '{}' });
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleReverse(id: string) {
    setError(null);
    try {
      await apiFetch(`/api/v2/sim/payouts/${id}/reverse`, { method: 'POST', body: '{}' });
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="max-w-7xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Money-Out Payouts Engine</h1>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Send money OUT from your app&apos;s funding account to borrowers, vendors, or drivers via IMPS, NEFT, RTGS, or UPI.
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
        title="How Money-Out Payouts Work in Your App"
        plainEnglishSummary="When your app disburses a loan, pays a seller, or refunds a user, it calls POST /api/v2/payouts. Money is deducted from your Virtual Treasury (funding account). Always listen for webhooks (PAYOUT_PROCESSED, PAYOUT_FAILED, PAYOUT_REVERSED) instead of assuming instant success—banks can reverse a transfer minutes or hours later."
        steps={[
          'Call POST /api/v2/payouts with an Idempotency-Key header so retries never double-pay.',
          'If your Treasury balance is low, the payout enters QUEUED (FIFO) and auto-runs when you top up.',
          'Save the returned utr (bank tracking ID) and handle PAYOUT_REVERSED webhooks to claw back/reconcile.',
        ]}
        glossary={[
          { term: 'Treasury', meaning: 'Your app’s funded escrow balance (money goes out from here).' },
          { term: 'UTR / RRN', meaning: 'Bank-issued tracking number proving the transfer happened.' },
          { term: 'Reversal', meaning: 'Bank rejected the credit after initial success and refunded you.' },
          { term: 'FIFO Queue', meaning: 'First-In-First-Out waiting line when Treasury balance is too low.' },
        ]}
        snippetPath="/api/v2/payouts"
        snippetBody={{
          mode: 'IMPS',
          purpose: 'loan_disbursal',
          amountInr: '25000.00',
          contact: { name: 'Aarav Deshmukh', contactType: 'borrower' },
          fundAccount: { accountType: 'bank_account', bankAccountNumber: '501000123456', bankIfsc: 'HDFC0000001' },
        }}
      />

      {error && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-md border border-rose-500/40 bg-rose-500/10 text-rose-400 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Virtual Treasury Header Card */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 flex flex-wrap items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <div className="w-11 h-11 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
              Virtual Escrow Treasury · {treasury?.accountNumber || '990011223344'} ({treasury?.ifscCode || 'TRST0000001'})
            </div>
            <div className="text-3xl font-mono font-semibold tabular-nums text-[var(--text-primary)] mt-0.5">
              ₹{treasury ? Number(treasury.balanceInr).toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '10,00,000.00'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
            <div className="text-[10px] uppercase text-[var(--text-muted)]">Reserved (In-Flight)</div>
            <div className="text-sm font-mono tabular-nums text-cyan-400">
              ₹{treasury ? Number(treasury.reservedInr).toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '0.00'}
            </div>
          </div>
          <div className="px-3 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
            <div className="text-[10px] uppercase text-[var(--text-muted)]">FIFO Queued</div>
            <div className="text-sm font-mono tabular-nums text-amber-400">
              {treasury?.queuedCount ?? 0} payouts
            </div>
          </div>
          <button
            onClick={() => setTopupOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-zinc-950 font-medium text-xs transition-colors"
          >
            <Plus className="w-4 h-4" />
            Add Funds (Top-Up)
          </button>
        </div>
      </div>

      {topupOpen && (
        <form
          onSubmit={handleTopup}
          className="rounded-xl border border-emerald-500/30 bg-[var(--bg-surface)] p-4 flex flex-wrap items-end gap-3"
        >
          <div>
            <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Top-Up Amount (INR)</label>
            <input
              type="text"
              value={topupAmount}
              onChange={(e) => setTopupAmount(e.target.value)}
              className="px-3 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] font-mono text-xs w-44"
              placeholder="50000.00"
            />
          </div>
          <button
            type="submit"
            disabled={topupBusy}
            className="px-3.5 py-1.5 rounded-md bg-emerald-500 hover:bg-emerald-600 text-zinc-950 font-medium text-xs disabled:opacity-50"
          >
            {topupBusy ? 'Crediting & Draining Queue...' : 'Credit Treasury & Drain FIFO Queue'}
          </button>
          <button
            type="button"
            onClick={() => setTopupOpen(false)}
            className="px-3 py-1.5 rounded-md border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]"
          >
            Cancel
          </button>
        </form>
      )}

      {/* Composite Payout Builder */}
      <form
        onSubmit={handleCreatePayout}
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <ArrowUpRight className="w-4 h-4 text-emerald-400" />
            Quick Composite Payout Builder
          </h2>
          <div className="flex flex-wrap items-center gap-1.5">
            {personas.length > 0 && (
              <select
                defaultValue=""
                onChange={(e) => {
                  const p = personas.find((x) => x.id === e.target.value);
                  if (!p) return;
                  setBeneficiaryName(p.fullName);
                  const dep = p.accounts.find((a) => a.fiType === 'DEPOSIT');
                  if (dep) {
                    const accNum = dep.metadata?.accountNumber;
                    if (typeof accNum === 'string') setBankAccountNumber(accNum);
                    if (dep.ifscCode) setBankIfsc(dep.ifscCode);
                  }
                  if (p.primaryVpa) setVpaAddress(p.primaryVpa);
                }}
                className="px-2 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[11px]"
              >
                <option value="">Fill from Live Persona...</option>
                {personas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => {
                setMode('IMPS');
                setBankAccountNumber('99990000');
                setBeneficiaryName('Closed Account Test');
              }}
              className="px-2 py-1 rounded border border-rose-500/30 bg-rose-500/10 text-rose-400 text-[11px] font-mono hover:bg-rose-500/20"
            >
              Magic Fail ...0000
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('IMPS');
                setBankAccountNumber('88887777');
                setBeneficiaryName('Bank Reversal Test');
              }}
              className="px-2 py-1 rounded border border-amber-500/30 bg-amber-500/10 text-amber-400 text-[11px] font-mono hover:bg-amber-500/20"
            >
              Magic Reversal ...7777
            </button>
          </div>
        </div>

        {/* Mode Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {(['IMPS', 'NEFT', 'RTGS', 'UPI'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`px-3 py-1.5 rounded-md text-xs font-mono font-medium border transition-colors ${
                mode === m
                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40'
                  : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
              }`}
            >
              {m}
            </button>
          ))}
          <span className="text-[11px] text-[var(--text-muted)] font-mono ml-2">
            {RAIL_HINTS[mode]}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Beneficiary Name</label>
            <input
              type="text"
              value={beneficiaryName}
              onChange={(e) => setBeneficiaryName(e.target.value)}
              className="w-full px-3 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs"
              required
            />
          </div>

          {mode === 'UPI' ? (
            <div>
              <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Beneficiary VPA</label>
              <input
                type="text"
                value={vpaAddress}
                onChange={(e) => setVpaAddress(e.target.value)}
                className="w-full px-3 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] font-mono text-xs"
                required
              />
            </div>
          ) : (
            <>
              <div>
                <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Account Number</label>
                <input
                  type="text"
                  value={bankAccountNumber}
                  onChange={(e) => setBankAccountNumber(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] font-mono text-xs"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--text-secondary)] mb-1">IFSC Code</label>
                <input
                  type="text"
                  value={bankIfsc}
                  onChange={(e) => setBankIfsc(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] font-mono text-xs uppercase"
                  required
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Amount (INR)</label>
            <input
              type="text"
              value={amountInr}
              onChange={(e) => setAmountInr(e.target.value)}
              className="w-full px-3 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] font-mono text-xs"
              required
            />
          </div>

          <div>
            <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Purpose</label>
            <select
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              className="w-full px-3 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs"
            >
              <option value="loan_disbursal">loan_disbursal</option>
              <option value="vendor_settlement">vendor_settlement</option>
              <option value="payout">payout</option>
              <option value="salary">salary</option>
              <option value="refund">refund</option>
              <option value="cashback">cashback</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Narration</label>
            <input
              type="text"
              value={narration}
              onChange={(e) => setNarration(e.target.value)}
              className="w-full px-3 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={queueIfLowBalance}
              onChange={(e) => setQueueIfLowBalance(e.target.checked)}
              className="rounded border-[var(--border-subtle)]"
            />
            Queue FIFO if Treasury Balance is Low
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-zinc-950 font-medium text-xs disabled:opacity-50"
          >
            <Zap className="w-3.5 h-3.5" />
            {submitting ? 'Dispatching...' : `Send ${mode} Payout`}
          </button>
        </div>
      </form>

      {/* Payouts Table */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <h2 className="text-sm font-semibold">Recent Payouts ({payouts.length})</h2>
          <span className="text-[11px] text-[var(--text-muted)]">Click any pout_* ID to inspect lifecycle</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--bg-elevated)] text-[var(--text-secondary)] text-[11px] uppercase">
              <tr>
                <th className="px-4 py-2.5">Payout ID</th>
                <th className="px-4 py-2.5">Mode</th>
                <th className="px-4 py-2.5">Amount</th>
                <th className="px-4 py-2.5">Fee</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">UTR / Reason</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[var(--text-muted)]">
                    Loading payouts...
                  </td>
                </tr>
              ) : payouts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[var(--text-muted)]">
                    No payouts yet. Create a Composite Payout above to test IMPS, NEFT, RTGS, or UPI.
                  </td>
                </tr>
              ) : (
                payouts.map((p) => (
                  <tr key={p.id} className="hover:bg-[var(--bg-elevated)]/50">
                    <td className="px-4 py-2.5 font-mono">
                      <button
                        onClick={() => inspectObject(p.id)}
                        className="text-emerald-400 hover:underline"
                      >
                        {p.id}
                      </button>
                    </td>
                    <td className="px-4 py-2.5 font-mono">{p.mode}</td>
                    <td className="px-4 py-2.5 font-mono tabular-nums">₹{p.amountInr}</td>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-[var(--text-muted)]">₹{p.feeInr}</td>
                    <td className="px-4 py-2.5">
                      <span className={`inline-flex px-2 py-0.5 rounded border text-[10px] font-mono ${statusBadgeClass(p.status)}`}>
                        {p.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--text-secondary)]">
                      {p.utr || p.failureReason || p.reversalReason || p.queueReason || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right space-x-2">
                      {p.status === 'QUEUED' && (
                        <button
                          onClick={() => handleCancel(p.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-zinc-600/40 text-zinc-300 hover:bg-zinc-800 text-[11px]"
                        >
                          <XCircle className="w-3 h-3" />
                          Cancel
                        </button>
                      )}
                      {p.status === 'PROCESSED' && (
                        <button
                          onClick={() => handleReverse(p.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-rose-500/30 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 text-[11px]"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Simulate Bank Reversal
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
    </div>
  );
}
