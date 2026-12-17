import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Building2, PlusCircle, ArrowDownRight, ArrowUpRight, Zap, Search } from 'lucide-react';
import { apiFetch } from '../../api';
import { useWorkbench } from '../../context/WorkbenchContext';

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
  metadata: Record<string, unknown>;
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
  holdings: Array<{ id: string; schemeName: string; closingUnits: string; currentValue: string }>;
  equityHoldings: Array<{ id: string; symbol: string; units: number; avgBuyPrice: string; ltp: string; currentValue: string }>;
  gstReturns: Array<{ id: string; returnType: string; returnPeriod: string; filingDate: string; filedOnTime: boolean; taxableValue: string; igst: string }>;
  insurancePolicies: Array<{ id: string; policyNumber: string; insurerName: string; policyType: string; sumAssured: string; annualPremium: string; taxSection: string }>;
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
  const [searchParams] = useSearchParams();
  const { refreshStatus } = useWorkbench();
  const [fips, setFips] = useState<Fip[]>([]);
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [selectedVua, setSelectedVua] = useState<string>(searchParams.get('vua') || '9876543210@openaa');
  const [narrationFilter, setNarrationFilter] = useState('');
  const [scenarioMsg, setScenarioMsg] = useState<string | null>(null);

  const [accountId, setAccountId] = useState('');
  const [txnType, setTxnType] = useState<'CREDIT' | 'DEBIT'>('DEBIT');
  const [txnMode, setTxnMode] = useState('UPI');
  const [amount, setAmount] = useState('500.00');
  const [narration, setNarration] = useState('UPI/DR/410099887766/TEST/HDFC/test@ybl/INJECTED');
  const [injectMsg, setInjectMsg] = useState<string | null>(null);

  useEffect(() => {
    const qVua = searchParams.get('vua');
    if (qVua) setSelectedVua(qVua);
  }, [searchParams]);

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

  async function toggleFip(fip: Fip, nextStatus: 'ONLINE' | 'OFFLINE') {
    await apiFetch(`/api/v2/sim/fip/institutions/${fip.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    await loadAll();
  }

  async function triggerScenario(scenarioId: string) {
    setScenarioMsg(null);
    const res = await apiFetch<Record<string, unknown>>(`/api/v2/sim/scenarios/${scenarioId}/trigger`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    setScenarioMsg(`Scenario "${scenarioId}" triggered: ${JSON.stringify(res)}`);
    await Promise.all([loadAll(), refreshStatus()]);
  }

  async function handleInject(e: React.FormEvent) {
    e.preventDefault();
    setInjectMsg(null);
    try {
      const res = await apiFetch<{ newCurrentBalance: string }>('/api/v2/sim/fip/inject-transaction', {
        method: 'POST',
        body: JSON.stringify({ accountId, type: txnType, mode: txnMode, amount, narration }),
      });
      setInjectMsg(`Injected! New closing balance: ₹${res.newCurrentBalance}`);
      await loadAll();
    } catch (err) {
      setInjectMsg(`Error: ${(err as Error).message}`);
    }
  }

  const activePersona = personas.find((p) => p.vua === selectedVua) || personas[0];

  return (
    <div className="max-w-7xl space-y-5">
      <div>
        <h1 className="text-xl font-bold">8 Indian Personas, 11 Mock FIPs & Scenario Presets</h1>
        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
          Inspect 12-month deterministic ledgers, Equities, GST GSTR-1/3B, NPS, Insurance, toggle FIP availability, or trigger 1-click scenarios.
        </p>
      </div>

      {/* 1-Click Scenario Presets */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold">
          <Zap className="w-4 h-4 text-amber-400" /> 1-Click Scenario Presets
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            ['fraud_mule_burst', 'Fraud Mule Burst (Karan)'],
            ['bank_outage_partial', 'Bank Outage (HDFC Offline)'],
            ['emi_bounce_event', 'EMI Bounce + Penalty (Rohan)'],
            ['webhook_retry_storm', 'Webhook Storm (3 Events)'],
            ['reset_all_healthy', 'Restore All Healthy'],
          ].map(([id, label]) => (
            <button
              key={id}
              onClick={() => triggerScenario(id)}
              className="px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-emerald-500/50 text-xs font-medium cursor-pointer"
            >
              {label}
            </button>
          ))}
        </div>
        {scenarioMsg && <div className="text-[11px] font-mono text-emerald-400">{scenarioMsg}</div>}
      </section>

      {/* Mock FIP Institutions */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold">
          <Building2 className="w-4 h-4 text-indigo-400" /> Mock FIP Institutions ({fips.length})
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {fips.map((fip) => (
            <div key={fip.id} className="p-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-1.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-mono font-semibold truncate">{fip.id}</span>
                <span
                  className={`text-[9px] px-1.5 py-0.5 rounded font-mono ${
                    fip.status === 'ONLINE'
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : fip.status === 'OFFLINE'
                        ? 'bg-rose-500/15 text-rose-400'
                        : 'bg-amber-500/15 text-amber-400'
                  }`}
                >
                  {fip.status}
                </span>
              </div>
              <div className="flex gap-1">
                {(['ONLINE', 'OFFLINE'] as const).map((st) => (
                  <button
                    key={st}
                    onClick={() => toggleFip(fip, st)}
                    className={`flex-1 py-0.5 rounded text-[10px] font-mono border cursor-pointer ${
                      fip.status === st
                        ? 'bg-[var(--bg-elevated)] border-[var(--border-strong)] text-[var(--text-primary)]'
                        : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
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

      {/* 8 Persona Selector Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {personas.map((p) => (
          <button
            key={p.id}
            onClick={() => {
              setSelectedVua(p.vua);
              const dep = p.accounts.find((a) => a.fiType === 'DEPOSIT') || p.accounts[0];
              if (dep) setAccountId(dep.id);
            }}
            className={`p-3 rounded-lg text-left border cursor-pointer transition ${
              activePersona?.vua === p.vua
                ? 'bg-emerald-500/10 border-emerald-500/40'
                : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
            }`}
          >
            <div className="text-xs font-semibold truncate">{p.fullName}</div>
            <div className="text-[11px] font-mono text-[var(--text-muted)]">{p.vua}</div>
            <div className="text-[10px] text-emerald-400 mt-0.5 truncate">{p.personaTag}</div>
          </button>
        ))}
      </div>

      {activePersona && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 space-y-4">
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              <input
                value={narrationFilter}
                onChange={(e) => setNarrationFilter(e.target.value)}
                placeholder="Filter transactions by narration (e.g. SWIGGY, ACH, RTN, NEFT)..."
                className="flex-1 bg-transparent text-xs focus:outline-none"
              />
            </div>

            {activePersona.accounts.map((acc) => {
              const txns = acc.recentTransactions.filter(
                (t) => !narrationFilter || t.narration.toLowerCase().includes(narrationFilter.toLowerCase()),
              );
              return (
                <div key={acc.id} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold">{acc.fipId}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] font-mono">
                          {acc.fiType} · {acc.accType}
                        </span>
                      </div>
                      <div className="text-xs font-mono text-[var(--text-muted)] mt-0.5">
                        {acc.maskedAccNumber} {acc.ifscCode ? `· ${acc.ifscCode}` : ''}
                      </div>
                    </div>
                    {acc.currentBalance !== '0.00' && (
                      <div className="text-right">
                        <div className="text-[10px] text-[var(--text-muted)]">Current Value / Balance</div>
                        <div className="text-base font-bold font-mono tabular-nums text-emerald-400">₹{acc.currentBalance}</div>
                      </div>
                    )}
                  </div>

                  {txns.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-left text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
                            <th className="py-1.5 pr-2">Date</th>
                            <th className="py-1.5 pr-2">Narration</th>
                            <th className="py-1.5 pr-2 text-right">Amount</th>
                            <th className="py-1.5 text-right">Balance</th>
                          </tr>
                        </thead>
                        <tbody>
                          {txns.slice(0, 8).map((t) => (
                            <tr key={t.id} className="border-b border-[var(--border-subtle)]/50">
                              <td className="py-1.5 pr-2 font-mono tabular-nums text-[var(--text-muted)] whitespace-nowrap">{t.valueDate}</td>
                              <td className="py-1.5 pr-2 font-mono text-[11px] max-w-[240px] truncate">{t.narration}</td>
                              <td className={`py-1.5 pr-2 font-mono tabular-nums text-right whitespace-nowrap ${t.type === 'CREDIT' ? 'text-emerald-400' : 'text-rose-400'}`}>
                                <span className="inline-flex items-center gap-0.5">
                                  {t.type === 'CREDIT' ? <ArrowDownRight className="w-3 h-3" /> : <ArrowUpRight className="w-3 h-3" />}
                                  ₹{t.amount}
                                </span>
                              </td>
                              <td className="py-1.5 font-mono tabular-nums text-right">₹{t.balanceAfter}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {acc.equityHoldings?.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs font-mono tabular-nums">
                        <thead>
                          <tr className="text-left text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
                            <th className="py-1">Symbol</th><th className="py-1 text-right">Units</th><th className="py-1 text-right">LTP</th><th className="py-1 text-right">Value</th>
                          </tr>
                        </thead>
                        <tbody>
                          {acc.equityHoldings.map((e) => (
                            <tr key={e.id} className="border-b border-[var(--border-subtle)]/50">
                              <td className="py-1 font-semibold">{e.symbol}</td>
                              <td className="py-1 text-right">{e.units}</td>
                              <td className="py-1 text-right">₹{e.ltp}</td>
                              <td className="py-1 text-right text-emerald-400">₹{e.currentValue}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {acc.gstReturns?.length > 0 && (
                    <div className="overflow-x-auto max-h-48 overflow-y-auto">
                      <table className="w-full text-xs font-mono tabular-nums">
                        <thead>
                          <tr className="text-left text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
                            <th className="py-1">Return</th><th className="py-1">Period</th><th className="py-1">Status</th><th className="py-1 text-right">Taxable</th>
                          </tr>
                        </thead>
                        <tbody>
                          {acc.gstReturns.slice(0, 10).map((g) => (
                            <tr key={g.id} className="border-b border-[var(--border-subtle)]/50">
                              <td className="py-1">{g.returnType}</td>
                              <td className="py-1">{g.returnPeriod}</td>
                              <td className={`py-1 ${g.filedOnTime ? 'text-emerald-400' : 'text-amber-400'}`}>{g.filedOnTime ? 'ON TIME' : 'LATE'}</td>
                              <td className="py-1 text-right">₹{g.taxableValue}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {acc.holdings?.length > 0 && (
                    <div className="space-y-1">
                      {acc.holdings.map((h) => (
                        <div key={h.id} className="flex justify-between text-xs p-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                          <span>{h.schemeName}</span>
                          <span className="font-mono tabular-nums text-emerald-400">₹{h.currentValue}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {acc.insurancePolicies?.length > 0 && (
                    <div className="space-y-1">
                      {acc.insurancePolicies.map((p) => (
                        <div key={p.id} className="flex justify-between text-xs p-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                          <span>{p.insurerName} ({p.policyType} · Sec {p.taxSection})</span>
                          <span className="font-mono tabular-nums text-emerald-400">Cover ₹{p.sumAssured}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {acc.fiType === 'NPS' && (
                    <div className="grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums">
                      <div className="p-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                        <div className="text-[var(--text-muted)]">Equity</div>
                        <div>₹{String(acc.metadata?.equityAssetValue || '0')}</div>
                      </div>
                      <div className="p-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                        <div className="text-[var(--text-muted)]">Corp Debt</div>
                        <div>₹{String(acc.metadata?.corporateDebtValue || '0')}</div>
                      </div>
                      <div className="p-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                        <div className="text-[var(--text-muted)]">Govt Sec</div>
                        <div>₹{String(acc.metadata?.govtSecuritiesValue || '0')}</div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <form onSubmit={handleInject} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3 h-fit">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <PlusCircle className="w-4 h-4 text-emerald-400" /> Time Travel / Inject Transaction
            </div>
            <select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs"
            >
              {activePersona.accounts
                .filter((a) => a.fiType === 'DEPOSIT')
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.fipId} ({a.maskedAccNumber}) — ₹{a.currentBalance}
                  </option>
                ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <select value={txnType} onChange={(e) => setTxnType(e.target.value as 'CREDIT' | 'DEBIT')} className="px-2.5 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs">
                <option value="DEBIT">DEBIT</option>
                <option value="CREDIT">CREDIT</option>
              </select>
              <select value={txnMode} onChange={(e) => setTxnMode(e.target.value)} className="px-2.5 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs">
                <option value="UPI">UPI</option><option value="NEFT">NEFT</option><option value="IMPS">IMPS</option><option value="ACH">ACH</option>
              </select>
            </div>
            <input type="text" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full px-2.5 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono" />
            <input type="text" value={narration} onChange={(e) => setNarration(e.target.value)} className="w-full px-2.5 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono" />
            <button type="submit" className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer">
              Inject & Recalculate Ledger
            </button>
            {injectMsg && <div className="text-xs text-emerald-400 font-mono">{injectMsg}</div>}
          </form>
        </div>
      )}
    </div>
  );
}
