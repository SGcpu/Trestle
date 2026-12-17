import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ShieldCheck, CheckCircle2, RefreshCw, ArrowLeft, Building2 } from 'lucide-react';
import { apiFetch } from '../../api';

interface RpdRecord {
  id: string;
  status: string;
  amount: string;
  payeeVpa: string;
  expectedName: string | null;
  verifiedAccountNumber: string | null;
  verifiedIfsc: string | null;
  verifiedAccountHolderName: string | null;
  nameMatchScore: number | null;
  paymentUtr: string | null;
  refundUtr: string | null;
}

const MOCK_BANKS = [
  { label: 'Aarav Deshmukh — HDFC (XXXXXX4821)', acc: '0000123456784821', ifsc: 'HDFC0000001', name: 'AARAV DESHMUKH', vpa: '9876543210@openaa' },
  { label: 'Priya Nair — Axis (XXXXXX7710)', acc: '0000987654327710', ifsc: 'UTIB0000001', name: 'PRIYA NAIR', vpa: '9876500001@openaa' },
  { label: 'Mismatch Name — SBI (XXXXXX1104)', acc: '0000555566661104', ifsc: 'SBIN0000001', name: 'VIKRAMADITYA SHARMA', vpa: 'vikram@sbi' },
];

export function RpdFlow() {
  const { id } = useParams<{ id: string }>();
  const [rpd, setRpd] = useState<RpdRecord | null>(null);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadRpd() {
    if (!id) return;
    try {
      const res = await apiFetch<{ rpd: RpdRecord }>(`/api/v2/verify/reverse-penny-drop/${id}`);
      setRpd(res.rpd);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    loadRpd();
  }, [id]);

  // Poll for automatic ₹1.00 refund when status is VERIFIED
  useEffect(() => {
    if (rpd?.status !== 'VERIFIED') return;
    const t = setInterval(loadRpd, 600);
    return () => clearInterval(t);
  }, [rpd?.status]);

  async function handlePay() {
    if (!id) return;
    setSubmitting(true);
    setError(null);
    const bank = MOCK_BANKS[selectedIdx];
    try {
      const res = await apiFetch<{ rpd: RpdRecord }>(`/api/v2/sim/rpd/${id}/complete`, {
        method: 'POST',
        body: JSON.stringify({
          accountNumber: bank.acc,
          ifsc: bank.ifsc,
          accountHolderName: bank.name,
          payerVpa: bank.vpa,
        }),
      });
      setRpd(res.rpd);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  if (!rpd) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center p-4 text-sm">
        {error || 'Loading Reverse Penny Drop...'}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-[420px] mb-2 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
        <span className="font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
          OpenSetu Simulator Sandbox
        </span>
        <Link to="/" className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]">
          <ArrowLeft className="w-3 h-3" /> Return to OpenBridge
        </Link>
      </div>

      <div className="w-full max-w-[420px] rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden">
        <div className="p-4 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            <div>
              <div className="text-sm font-bold">Reverse Penny Drop</div>
              <div className="text-[11px] text-[var(--text-muted)]">₹1.00 UPI Bank Ownership Verify</div>
            </div>
          </div>
          <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-emerald-400">
            {rpd.status}
          </span>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <div className="text-center py-2">
            <div className="text-[var(--text-muted)]">Verification Amount (Auto-Refunded)</div>
            <div className="text-3xl font-bold font-mono tabular-nums text-emerald-400 mt-1">₹{rpd.amount}</div>
            {rpd.expectedName && (
              <div className="text-[11px] text-[var(--text-secondary)] mt-1">
                Expected Account Holder: <span className="font-semibold">{rpd.expectedName}</span>
              </div>
            )}
          </div>

          {rpd.status === 'CREATED' && (
            <>
              <div className="space-y-2">
                <div className="font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-indigo-400" /> Select Mock Bank Account to Pay ₹1
                </div>
                {MOCK_BANKS.map((b, idx) => (
                  <label
                    key={b.acc}
                    className={`flex items-center gap-2.5 p-2.5 rounded-lg border cursor-pointer ${
                      selectedIdx === idx
                        ? 'bg-emerald-500/10 border-emerald-500/40'
                        : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)]'
                    }`}
                  >
                    <input
                      type="radio"
                      checked={selectedIdx === idx}
                      onChange={() => setSelectedIdx(idx)}
                      className="accent-emerald-500"
                    />
                    <div>
                      <div className="font-medium">{b.label}</div>
                      <div className="font-mono text-[10px] text-[var(--text-muted)]">{b.ifsc} · {b.vpa}</div>
                    </div>
                  </label>
                ))}
              </div>

              <button
                onClick={handlePay}
                disabled={submitting}
                className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                {submitting ? 'Verifying...' : 'Pay ₹1.00 & Verify Bank Account'}
              </button>
            </>
          )}

          {(rpd.status === 'VERIFIED' || rpd.status === 'REFUNDED') && (
            <div className="space-y-3">
              <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 space-y-1.5 font-mono text-[11px]">
                <div className="flex items-center gap-1.5 text-emerald-400 font-semibold font-sans text-xs">
                  <CheckCircle2 className="w-4 h-4" /> Bank Account Verified
                </div>
                <div>Holder: {rpd.verifiedAccountHolderName}</div>
                <div>Account: {rpd.verifiedAccountNumber}</div>
                <div>IFSC: {rpd.verifiedIfsc}</div>
                <div>Name Match Score: {rpd.nameMatchScore}/100</div>
                <div>Payment UTR: {rpd.paymentUtr}</div>
              </div>

              {rpd.status === 'VERIFIED' ? (
                <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Processing automatic ₹1.00 refund (~1.5s)...</span>
                </div>
              ) : (
                <div className="p-2.5 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 font-mono text-[11px]">
                  ₹1.00 Refunded! Refund UTR: {rpd.refundUtr}
                </div>
              )}
            </div>
          )}

          {error && <div className="text-rose-400">{error}</div>}
        </div>
      </div>
    </div>
  );
}
