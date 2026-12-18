import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ShieldCheck, CheckCircle2, XCircle, Landmark, CreditCard, KeyRound, Zap } from 'lucide-react';
import { apiFetch } from '../../api';

interface MandateDetails {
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
  redirectUrl: string | null;
}

export function EnachFlow() {
  const { id } = useParams<{ id: string }>();
  const [mandate, setMandate] = useState<MandateDetails | null>(null);
  const [tab, setTab] = useState<'NETBANKING' | 'DEBIT_CARD' | 'ESIGN_SANDBOX'>('NETBANKING');
  const [cardLast4, setCardLast4] = useState('4821');
  const [cardExpiry, setCardExpiry] = useState('08/29');
  const [esignToken, setEsignToken] = useState('SIM-ESIGN-01');
  const [otp, setOtp] = useState('123456');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    apiFetch<MandateDetails>(`/api/v2/enach/mandates/${id}`)
      .then((m) => {
        setMandate(m);
        if (m.authMode === 'DEBIT_CARD' || m.authMode === 'ESIGN_SANDBOX') {
          setTab(m.authMode);
        }
      })
      .catch((e) => setError((e as Error).message));
  }, [id]);

  async function decide(decision: 'AUTHORIZE' | 'REJECT', authModeOverride?: string) {
    if (!id) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await apiFetch<MandateDetails>(`/api/v2/sim/enach/mandates/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision, authMode: authModeOverride || tab }),
      });
      setMandate(updated);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-[#111114] overflow-hidden shadow-2xl">
        {/* NPCI ONMAGS Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-indigo-950/80 via-zinc-900 to-emerald-950/60 border-b border-zinc-800 flex items-center justify-between">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-widest text-emerald-400">
              NPCI ONMAGS · Sandbox eMandate
            </div>
            <div className="text-base font-semibold mt-0.5">
              {mandate ? `${mandate.bankCode} Sponsor Bank` : 'Loading Mandate...'}
            </div>
          </div>
          <div className="text-right">
            <div className="text-[10px] font-mono text-zinc-400">Utility Code</div>
            <div className="text-xs font-mono text-zinc-200">NACH00000000012345</div>
          </div>
        </div>

        {error && (
          <div className="m-4 px-3 py-2 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs">
            {error}
          </div>
        )}

        {mandate && (
          <div className="p-6 space-y-5">
            {/* Mandate Summary */}
            <div className="rounded-xl border border-zinc-800 bg-[#18181B] p-4 grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-[10px] text-zinc-400 uppercase">Max Amount</div>
                <div className="text-lg font-mono font-semibold text-emerald-400 tabular-nums">
                  ₹{Number(mandate.maxAmountInr).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-zinc-400 uppercase">Frequency / Purpose</div>
                <div className="font-mono text-zinc-200 mt-1">
                  {mandate.frequency} · {mandate.categoryCode}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-zinc-400 uppercase">Account</div>
                <div className="font-mono text-zinc-200">
                  {mandate.accountNumber} ({mandate.ifscCode})
                </div>
              </div>
              <div>
                <div className="text-[10px] text-zinc-400 uppercase">Validity</div>
                <div className="font-mono text-zinc-200">
                  {mandate.startDate} → {mandate.endDate}
                </div>
              </div>
            </div>

            {mandate.status !== 'INITIATED' ? (
              <div className="rounded-xl border border-zinc-800 bg-[#18181B] p-5 text-center space-y-3">
                {mandate.status === 'ACTIVE' ? (
                  <>
                    <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
                    <div className="text-sm font-semibold">eNACH Mandate Authorized</div>
                    <div className="text-xs text-zinc-400">20-Character NPCI UMRN Minted:</div>
                    <div className="px-3 py-2 rounded-md bg-zinc-950 border border-emerald-500/30 font-mono text-sm text-emerald-400">
                      {mandate.umrn}
                    </div>
                  </>
                ) : (
                  <>
                    <XCircle className="w-10 h-10 text-rose-400 mx-auto" />
                    <div className="text-sm font-semibold">Mandate {mandate.status}</div>
                  </>
                )}
              </div>
            ) : (
              <>
                {/* 1-Click Auto-Fill & Authorize */}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => decide('AUTHORIZE', tab)}
                  className="w-full py-2.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25 text-xs font-medium flex items-center justify-center gap-2"
                >
                  <Zap className="w-4 h-4" />
                  1-Click Auto-Fill & Authorize Mandate
                </button>

                {/* Auth Mode Tabs */}
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'NETBANKING', label: 'NetBanking', icon: Landmark },
                    { id: 'DEBIT_CARD', label: 'Debit Card', icon: CreditCard },
                    { id: 'ESIGN_SANDBOX', label: 'Sandbox eSign', icon: KeyRound },
                  ].map((t) => {
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setTab(t.id as typeof tab)}
                        className={`px-2 py-2 rounded-lg border text-[11px] font-medium flex items-center justify-center gap-1.5 ${
                          tab === t.id
                            ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                            : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {t.label}
                      </button>
                    );
                  })}
                </div>

                {tab === 'NETBANKING' && (
                  <div className="p-3.5 rounded-lg border border-zinc-800 bg-zinc-900/60 text-xs text-zinc-300 space-y-1">
                    <div>Synthetic Bank Session: <code className="font-mono text-cyan-300">SIM-NB-{mandate.bankCode}-01</code></div>
                    <div className="text-zinc-400">Zero real bank credentials required.</div>
                  </div>
                )}

                {tab === 'DEBIT_CARD' && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">Card Last 4 Digits</label>
                      <input
                        value={cardLast4}
                        onChange={(e) => setCardLast4(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-md border border-zinc-800 bg-zinc-950 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">Expiry (MM/YY)</label>
                      <input
                        value={cardExpiry}
                        onChange={(e) => setCardExpiry(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-md border border-zinc-800 bg-zinc-950 font-mono text-xs"
                      />
                    </div>
                  </div>
                )}

                {tab === 'ESIGN_SANDBOX' && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">Sandbox Token</label>
                      <input
                        value={esignToken}
                        onChange={(e) => setEsignToken(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-md border border-zinc-800 bg-zinc-950 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">Sandbox OTP</label>
                      <input
                        value={otp}
                        onChange={(e) => setOtp(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-md border border-zinc-800 bg-zinc-950 font-mono text-xs"
                      />
                    </div>
                  </div>
                )}

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => decide('AUTHORIZE')}
                    className="flex-1 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-zinc-950 font-semibold text-xs flex items-center justify-center gap-1.5"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    Authorize Mandate
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => decide('REJECT')}
                    className="px-4 py-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 font-medium text-xs"
                  >
                    Reject Mandate
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
