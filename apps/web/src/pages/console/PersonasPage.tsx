import { useEffect, useState } from 'react';
import { Building2, PlusCircle, ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { apiFetch } from '../../api';

interface Fip {
  id: string;
  name: string;
  fipType: string;
  status: 'ONLINE' | 'DEGRADED' | 'OFFLINE';
  simulatedLatencyMs: number;
}

interface Account {
  id: string;
  fipId: string;
  fiType: string;
  accType: string;
  maskedAccNumber: string;
  ifscCode: string | null;
  openingBalance: string;
  currentBalance: string;
  transactionCount: number;
  recentTransactions: Array<{
    id: string;
    txnId: string;
    type: 'CREDIT' | 'DEBIT';
    mode: string;
    amount: string;
    balanceAfter: string;
    narration: string;
    valueDate: string;
  }>;
  holdings: Array<{
    id: string;
    schemeName: string;
    closingUnits: string;
    currentValue: string;
  }>;
}

interface Persona {
  id: string;
  vua: string;
  fullName: string;
  pan: string;
  personaTag: string;
  accounts: Account[];
}

export function PersonasPage() {
  const [fips, setFips] = useState<Fip[]>([]);
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [selectedVua, setSelectedVua] = useState<string>('9876543210@openaa');

  // Inject Txn form
  const [accountId, setAccountId] = useState('');
  const [txnType, setTxnType] = useState<'CREDIT' | 'DEBIT'>('DEBIT');
  const [txnMode, setTxnMode] = useState('UPI');
  const [amount, setAmount] = useState('500.00');
  const [narration, setNarration] = useState('UPI/TEST/Simulated spend');
  const [injectMsg, setInjectMsg] = useState<string | null>(null);

  async function loadAll() {
    const [fipRes, pRes] = await Promise.all([
      apiFetch<{ institutions: Fip[] }>('/api/v2/sim/fip/institutions'),
      apiFetch<{ personas: Persona[] }>('/api/v2/sim/fip/personas'),
    ]);
    setFips(fipRes.institutions);
    setPersonas(pRes.personas);

    const active = pRes.personas.find((p) => p.vua === selectedVua) || pRes.personas[0];
    if (active && active.accounts.length > 0 && !accountId) {
      const dep = active.accounts.find((a) => a.fiType === 'DEPOSIT') || active.accounts[0];
      setAccountId(dep.id);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function toggleFip(fip: Fip, nextStatus: 'ONLINE' | 'OFFLINE' | 'DEGRADED') {
    await apiFetch(`/api/v2/sim/fip/institutions/${fip.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    await loadAll();
  }

  async function handleInject(e: React.FormEvent) {
    e.preventDefault();
    setInjectMsg(null);
    try {
      const res = await apiFetch<{ newCurrentBalance: string }>('/api/v2/sim/fip/inject-transaction', {
        method: 'POST',
        body: JSON.stringify({
          accountId,
          type: txnType,
          mode: txnMode,
          amount,
          narration,
        }),
      });
      setInjectMsg(`Injected! New closing balance: ₹${res.newCurrentBalance}`);
      await loadAll();
    } catch (err) {
      setInjectMsg(`Error: ${(err as Error).message}`);
    }
  }

  const activePersona = personas.find((p) => p.vua === selectedVua) || personas[0];

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Mock FIPs & Financial Personas</h1>
        <p className="text-sm text-slate-400 mt-1">
          Toggle bank FIP availability to test PARTIAL/FAILED sessions, or inject live transactions into any persona ledger.
        </p>
      </div>

      {/* Mock FIP Institutions */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Building2 className="w-4 h-4 text-sky-400" /> Mock FIP Institutions
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {fips.map((fip) => (
            <div key={fip.id} className="p-3 rounded-lg bg-slate-950/70 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-mono font-semibold text-slate-200">{fip.id}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                    fip.status === 'ONLINE'
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : fip.status === 'OFFLINE'
                        ? 'bg-rose-500/15 text-rose-300'
                        : 'bg-amber-500/15 text-amber-300'
                  }`}
                >
                  {fip.status}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 truncate">{fip.name}</div>
              <div className="flex gap-1">
                {(['ONLINE', 'OFFLINE'] as const).map((st) => (
                  <button
                    key={st}
                    onClick={() => toggleFip(fip, st)}
                    className={`flex-1 py-1 rounded text-[10px] font-medium border cursor-pointer ${
                      fip.status === st
                        ? 'bg-slate-800 border-slate-600 text-slate-100'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Persona Selector Tabs */}
      <div className="flex flex-wrap gap-2">
        {personas.map((p) => (
          <button
            key={p.id}
            onClick={() => {
              setSelectedVua(p.vua);
              const dep = p.accounts.find((a) => a.fiType === 'DEPOSIT') || p.accounts[0];
              if (dep) setAccountId(dep.id);
            }}
            className={`px-3.5 py-2 rounded-lg text-left border cursor-pointer transition ${
              activePersona?.vua === p.vua
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
            }`}
          >
            <div className="text-xs font-semibold">{p.fullName}</div>
            <div className="text-[11px] font-mono text-slate-400">{p.vua}</div>
            <div className="text-[10px] text-emerald-400/80 mt-0.5">{p.personaTag}</div>
          </button>
        ))}
      </div>

      {activePersona && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Accounts & Ledgers */}
          <div className="lg:col-span-2 space-y-4">
            {activePersona.accounts.map((acc) => (
              <div key={acc.id} className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold">{acc.fipId}</span>
                      <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                        {acc.fiType} · {acc.accType}
                      </span>
                    </div>
                    <div className="text-xs font-mono text-slate-400 mt-0.5">
                      {acc.maskedAccNumber} {acc.ifscCode ? `· ${acc.ifscCode}` : ''}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-slate-400">Current Balance</div>
                    <div className="text-lg font-bold font-mono text-emerald-400">₹{acc.currentBalance}</div>
                  </div>
                </div>

                {acc.recentTransactions.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-left text-slate-500 border-b border-slate-800">
                          <th className="py-1.5 pr-2">Date</th>
                          <th className="py-1.5 pr-2">Narration</th>
                          <th className="py-1.5 pr-2">Mode</th>
                          <th className="py-1.5 pr-2 text-right">Amount</th>
                          <th className="py-1.5 text-right">Balance</th>
                        </tr>
                      </thead>
                      <tbody>
                        {acc.recentTransactions.slice(0, 6).map((t) => (
                          <tr key={t.id} className="border-b border-slate-800/50">
                            <td className="py-1.5 pr-2 font-mono text-slate-400 whitespace-nowrap">{t.valueDate}</td>
                            <td className="py-1.5 pr-2 text-slate-200 max-w-[200px] truncate">{t.narration}</td>
                            <td className="py-1.5 pr-2 font-mono text-slate-400">{t.mode}</td>
                            <td className={`py-1.5 pr-2 font-mono text-right whitespace-nowrap ${t.type === 'CREDIT' ? 'text-emerald-400' : 'text-rose-400'}`}>
                              <span className="inline-flex items-center gap-0.5">
                                {t.type === 'CREDIT' ? <ArrowDownRight className="w-3 h-3" /> : <ArrowUpRight className="w-3 h-3" />}
                                ₹{t.amount}
                              </span>
                            </td>
                            <td className="py-1.5 font-mono text-right text-slate-300">₹{t.balanceAfter}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {acc.holdings.length > 0 && (
                  <div className="space-y-1.5">
                    {acc.holdings.map((h) => (
                      <div key={h.id} className="flex justify-between text-xs p-2 rounded bg-slate-950/60 border border-slate-800">
                        <span className="text-slate-200">{h.schemeName}</span>
                        <span className="font-mono text-emerald-400">₹{h.currentValue} ({h.closingUnits} units)</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Time Travel / Inject Transaction */}
          <form onSubmit={handleInject} className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-4 h-fit">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <PlusCircle className="w-4 h-4 text-emerald-400" /> Time Travel / Inject Transaction
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Target Account</label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200"
              >
                {activePersona.accounts
                  .filter((a) => a.fiType === 'DEPOSIT')
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.fipId} ({a.maskedAccNumber}) — ₹{a.currentBalance}
                    </option>
                  ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Type</label>
                <select
                  value={txnType}
                  onChange={(e) => setTxnType(e.target.value as 'CREDIT' | 'DEBIT')}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200"
                >
                  <option value="DEBIT">DEBIT</option>
                  <option value="CREDIT">CREDIT</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Mode</label>
                <select
                  value={txnMode}
                  onChange={(e) => setTxnMode(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200"
                >
                  <option value="UPI">UPI</option>
                  <option value="NEFT">NEFT</option>
                  <option value="IMPS">IMPS</option>
                  <option value="ACH">ACH</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Amount (INR)</label>
              <input
                type="text"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-slate-200"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Narration</label>
              <input
                type="text"
                value={narration}
                onChange={(e) => setNarration(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
            >
              Inject & Recalculate Ledger
            </button>

            {injectMsg && <div className="text-xs text-emerald-400 font-mono">{injectMsg}</div>}
          </form>
        </div>
      )}
    </div>
  );
}
