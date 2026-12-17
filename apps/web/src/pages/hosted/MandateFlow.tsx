import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Repeat, CheckCircle2, XCircle, ArrowLeft } from 'lucide-react';
import { apiFetch } from '../../api';

interface Mandate {
  id: string;
  status: string;
  vpa: string;
  maxAmount: string;
  frequency: string;
  startDate: string;
  endDate: string;
}

export function MandateFlow() {
  const { id } = useParams<{ id: string }>();
  const [mandate, setMandate] = useState<Mandate | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadMandate() {
    if (!id) return;
    try {
      const res = await apiFetch<{ mandate: Mandate }>(`/api/v2/mandates/${id}`);
      setMandate(res.mandate);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    loadMandate();
  }, [id]);

  async function decide(action: 'APPROVE' | 'REJECT') {
    if (!id) return;
    await apiFetch(`/api/v2/sim/mandates/${id}/decide`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
    await loadMandate();
  }

  if (!mandate) {
    return <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center text-sm">{error || 'Loading Mandate...'}</div>;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md mb-2 flex items-center justify-between text-[11px] text-slate-400">
        <span className="font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
          OpenSetu Simulator Sandbox
        </span>
        <Link to="/" className="inline-flex items-center gap-1 hover:text-slate-100">
          <ArrowLeft className="w-3 h-3" /> Return to OpenBridge
        </Link>
      </div>
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-sm">
            <Repeat className="w-5 h-5 text-sky-400" /> UPI AutoPay Mandate
          </div>
          <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-emerald-300">
            {mandate.status}
          </span>
        </div>

        <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs space-y-1.5">
          <div className="flex justify-between"><span className="text-slate-400">Customer VPA</span><span className="font-mono">{mandate.vpa}</span></div>
          <div className="flex justify-between"><span className="text-slate-400">Max Amount</span><span className="font-mono text-emerald-400">₹{mandate.maxAmount}</span></div>
          <div className="flex justify-between"><span className="text-slate-400">Frequency</span><span className="font-mono">{mandate.frequency}</span></div>
          <div className="flex justify-between"><span className="text-slate-400">Validity</span><span className="font-mono">{mandate.startDate} → {mandate.endDate}</span></div>
        </div>

        {mandate.status === 'CREATED' && (
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => decide('APPROVE')}
              className="inline-flex items-center justify-center gap-1 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" /> Authorize
            </button>
            <button
              onClick={() => decide('REJECT')}
              className="inline-flex items-center justify-center gap-1 py-2.5 rounded-lg bg-rose-600/20 border border-rose-500/40 text-rose-300 text-xs font-semibold cursor-pointer"
            >
              <XCircle className="w-4 h-4" /> Reject
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
