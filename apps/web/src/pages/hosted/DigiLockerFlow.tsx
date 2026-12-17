import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { FileBadge2, CheckCircle2, XCircle, ArrowLeft, Zap } from 'lucide-react';
import { apiFetch } from '../../api';

interface DigiLockerReq {
  id: string;
  status: string;
  requestedDocs: string[];
  documentsJson: Record<string, unknown> | null;
  redirectUrl: string | null;
}

export function DigiLockerFlow() {
  const { id } = useParams<{ id: string }>();
  const [reqData, setReqData] = useState<DigiLockerReq | null>(null);
  const [otp, setOtp] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function loadReq() {
    if (!id) return;
    try {
      const res = await apiFetch<{ request: DigiLockerReq }>(`/api/v2/digilocker/requests/${id}`);
      setReqData(res.request);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    loadReq();
  }, [id]);

  async function decide(action: 'APPROVE' | 'REJECT', bypassOtp = false) {
    if (!id) return;
    setError(null);
    const useOtp = bypassOtp ? '123456' : otp;
    try {
      const res = await apiFetch<{ request: DigiLockerReq }>(`/api/v2/sim/digilocker/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ action, otp: useOtp }),
      });
      setReqData(res.request);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  if (!reqData) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center p-4 text-sm">
        {error || 'Loading Mock DigiLocker...'}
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
            <FileBadge2 className="w-5 h-5 text-indigo-400" />
            <div>
              <div className="text-sm font-bold">Mock DigiLocker OKYC</div>
              <div className="text-[11px] text-[var(--text-muted)]">Synthetic Sandbox Token: SIM-DL-USER-01</div>
            </div>
          </div>
          <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-emerald-400">
            {reqData.status}
          </span>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <div className="space-y-1.5">
            <div className="font-semibold text-[var(--text-secondary)]">Requested Verified Documents</div>
            <div className="flex flex-wrap gap-1.5">
              {reqData.requestedDocs.map((doc) => (
                <span key={doc} className="px-2.5 py-1 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono text-[11px]">
                  {doc}
                </span>
              ))}
            </div>
          </div>

          {reqData.status === 'INITIATED' && (
            <>
              <div className="p-2.5 rounded-lg bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-between gap-2">
                <span className="text-indigo-200">Sandbox OTP: <code className="font-mono">123456</code></span>
                <button
                  onClick={() => {
                    setOtp('123456');
                    decide('APPROVE', true);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                >
                  <Zap className="w-3 h-3" /> 1-Click Auto-Fill & Approve
                </button>
              </div>

              <input
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                placeholder="Enter OTP 123456"
                className="w-full px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono"
              />

              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => decide('APPROVE')}
                  className="inline-flex items-center justify-center gap-1 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" /> Approve
                </button>
                <button
                  onClick={() => decide('REJECT')}
                  className="inline-flex items-center justify-center gap-1 py-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-400 font-semibold cursor-pointer"
                >
                  <XCircle className="w-4 h-4" /> Deny
                </button>
              </div>
            </>
          )}

          {reqData.documentsJson && (
            <div className="space-y-1.5">
              <div className="font-semibold text-emerald-400">Issued Sandbox Documents (with SHA-256)</div>
              <pre className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono text-[10px] max-h-64 overflow-auto">
                {JSON.stringify(reqData.documentsJson, null, 2)}
              </pre>
            </div>
          )}

          {error && <div className="text-rose-400">{error}</div>}
        </div>
      </div>
    </div>
  );
}
