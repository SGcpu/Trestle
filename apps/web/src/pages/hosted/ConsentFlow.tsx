import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ShieldCheck, CheckCircle2, XCircle, Clock, Zap, ArrowLeft } from 'lucide-react';
import { apiFetch } from '../../api';

interface ConsentData {
  consent: {
    id: string;
    consentHandle: string;
    vua: string;
    status: string;
    fetchType: string;
    consentMode: string;
    fiTypes: string[];
    purposeJson: { code?: string; text?: string };
    dataRangeFrom: string;
    dataRangeTo: string;
    consentExpiry: string;
    redirectUrl: string | null;
  };
  customer: { fullName: string; mobile: string } | null;
  availableAccounts: Array<{
    id: string;
    fipId: string;
    fiType: string;
    accType: string;
    maskedAccNumber: string;
  }>;
}

export function ConsentFlow() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<ConsentData | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);

  async function loadConsent() {
    if (!id) return;
    try {
      const res = await apiFetch<ConsentData>(`/api/v2/consents/${id}`);
      setData(res);
      setSelectedIds(
        res.availableAccounts
          .filter((a) => res.consent.fiTypes.includes(a.fiType))
          .map((a) => a.id),
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadConsent();
  }, [id]);

  async function handleDecide(action: 'APPROVE' | 'REJECT' | 'EXPIRE', bypassOtp = false) {
    if (!id || !data) return;
    if (action === 'APPROVE' && !bypassOtp && otp.trim() !== '123456') {
      setError('Enter sandbox OTP 123456 (or click 1-Click Auto-Fill & Approve).');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<{ consent: { status: string } }>(`/api/v2/sim/consents/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          linkedAccountIds: action === 'APPROVE' ? selectedIds : undefined,
        }),
      });
      setDoneMsg(`Consent ${res.consent.status}! Webhook dispatched.`);
      await loadConsent();
      if (data.consent.redirectUrl) {
        setTimeout(() => {
          window.location.href = data.consent.redirectUrl!;
        }, 1200);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center text-sm">Loading AA Consent...</div>;
  }

  if (!data) {
    return <div className="min-h-screen bg-slate-950 text-rose-400 flex items-center justify-center text-sm">{error || 'Consent not found'}</div>;
  }

  const { consent, customer, availableAccounts } = data;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-lg mb-2 flex items-center justify-between text-[11px] text-slate-400">
        <span className="font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
          OpenSetu Simulator Sandbox
        </span>
        <Link to="/" className="inline-flex items-center gap-1 hover:text-slate-100">
          <ArrowLeft className="w-3 h-3" /> Return to OpenBridge
        </Link>
      </div>
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900/90 shadow-2xl overflow-hidden">
        <div className="bg-gradient-to-r from-emerald-600/20 to-sky-600/20 border-b border-slate-800 p-5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 text-emerald-400" />
            <div>
              <div className="text-sm font-bold">OpenAA Account Aggregator</div>
              <div className="text-[11px] text-slate-400">ReBIT v2.0 Hosted Consent Flow</div>
            </div>
          </div>
          <span className="text-xs font-mono px-2.5 py-1 rounded-full bg-slate-950 border border-slate-700 text-emerald-300">
            {consent.status}
          </span>
        </div>

        <div className="p-5 space-y-4">
          <div className="p-3 rounded-lg bg-slate-950/70 border border-slate-800 text-xs space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-400">Customer VUA</span>
              <span className="font-mono text-slate-200">{consent.vua} ({customer?.fullName || 'Sandbox User'})</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Purpose</span>
              <span className="text-slate-200">{consent.purposeJson?.text || 'Financial Analysis'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">FI Types & Mode</span>
              <span className="font-mono text-emerald-300">{consent.fiTypes.join(', ')} ({consent.fetchType})</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Data Range</span>
              <span className="font-mono text-slate-300">
                {consent.dataRangeFrom.slice(0, 10)} → {consent.dataRangeTo.slice(0, 10)}
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-300">Discovered Accounts ({availableAccounts.length})</div>
            {availableAccounts.map((acc) => {
              const checked = selectedIds.includes(acc.id);
              return (
                <label
                  key={acc.id}
                  className={`flex items-center justify-between p-3 rounded-lg border text-xs cursor-pointer ${
                    checked
                      ? 'bg-emerald-500/10 border-emerald-500/40'
                      : 'bg-slate-950/60 border-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setSelectedIds((prev) =>
                          e.target.checked ? [...prev, acc.id] : prev.filter((x) => x !== acc.id),
                        )
                      }
                      className="accent-emerald-500"
                    />
                    <div>
                      <div className="font-semibold text-slate-200">{acc.fipId} · {acc.accType}</div>
                      <div className="font-mono text-slate-400">{acc.maskedAccNumber}</div>
                    </div>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400">{acc.fiType}</span>
                </label>
              );
            })}
          </div>

          {consent.status === 'PENDING' && (
            <>
              <div className="p-3 rounded-lg bg-sky-500/10 border border-sky-500/30 text-xs text-sky-200 flex items-center justify-between gap-2">
                <span>Sandbox Hint: VUA <code className="font-mono">9876543210@openaa</code> · OTP <code className="font-mono">123456</code></span>
                <button
                  type="button"
                  onClick={() => {
                    setOtp('123456');
                    handleDecide('APPROVE', true);
                  }}
                  disabled={submitting}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold shrink-0 cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5" /> 1-Click Auto-Fill & Approve
                </button>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Aadhaar / Mobile OTP</label>
                <input
                  type="text"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  placeholder="Enter 123456"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono"
                />
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1">
                <button
                  onClick={() => handleDecide('APPROVE')}
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-1 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" /> Approve
                </button>
                <button
                  onClick={() => handleDecide('REJECT')}
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-1 py-2.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-300 text-xs font-semibold cursor-pointer"
                >
                  <XCircle className="w-4 h-4" /> Reject
                </button>
                <button
                  onClick={() => handleDecide('EXPIRE')}
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-1 py-2.5 rounded-lg bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/40 text-amber-300 text-xs font-semibold cursor-pointer"
                >
                  <Clock className="w-4 h-4" /> Expire
                </button>
              </div>
            </>
          )}

          {error && <div className="text-xs text-rose-400">{error}</div>}
          {doneMsg && <div className="text-xs text-emerald-400 font-medium">{doneMsg}</div>}
        </div>
      </div>
    </div>
  );
}
