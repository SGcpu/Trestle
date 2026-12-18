import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Building2, PlusCircle, ArrowDownRight, ArrowUpRight, Zap, Search, Sparkles, Copy, Check, X, GitBranch } from 'lucide-react';
import { apiFetch } from '../../api';
import { useWorkbench } from '../../context/WorkbenchContext';

interface Customer360 {
  customer: { id: string; fullName: string; pan: string; mobile: string; vua: string; primaryVpa: string | null };
  identifiers: Array<{ identifierType: string; normalizedValue: string }>;
  kpis: {
    totalBankBalanceInr: string;
    portfolioValueInr: string;
    bureauScore: number;
    bureauBand: string;
    activeMandatesCount: number;
  };
  causalEvents: Array<{
    id: string;
    triggerEvent: string;
    sourceObjectId: string | null;
    sideEffectsJson: Array<{ target: string; action: string; summary: string; delta?: string }>;
    effectiveAt: string;
  }>;
}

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
  const { refreshStatus, activeProjectId } = useWorkbench();
  const [fips, setFips] = useState<Fip[]>([]);
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [selectedVua, setSelectedVua] = useState<string>(
    () => searchParams.get('vua') || sessionStorage.getItem('trestle-selected-vua') || '9876543210@openaa',
  );
  const [narrationFilter, setNarrationFilter] = useState('');
  const [scenarioMsg, setScenarioMsg] = useState<string | null>(null);

  const [accountId, setAccountId] = useState('');
  const [txnType, setTxnType] = useState<'CREDIT' | 'DEBIT'>('DEBIT');
  const [txnMode, setTxnMode] = useState('UPI');
  const [amount, setAmount] = useState('500.00');
  const [narration, setNarration] = useState('UPI/DR/410099887766/TEST/HDFC/test@ybl/INJECTED');
  const [injectMsg, setInjectMsg] = useState<string | null>(null);

  // Customer 360° & DNA Synthesizer
  const [c360, setC360] = useState<Customer360 | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [synthOpen, setSynthOpen] = useState(false);
  const [synthName, setSynthName] = useState('Siddharth Rao');
  const [synthCity, setSynthCity] = useState('Bengaluru');
  const [synthEmp, setSynthEmp] = useState<'SALARIED' | 'MSME' | 'GIG' | 'RETIREE'>('SALARIED');
  const [synthIncome, setSynthIncome] = useState(120000);
  const [synthFoir, setSynthFoir] = useState(40);
  const [synthSavings, setSynthSavings] = useState(22);
  const [synthRisk, setSynthRisk] = useState<'LOW' | 'MODERATE' | 'HIGH' | 'NTC'>('MODERATE');
  const [synthModules, setSynthModules] = useState<string[]>(['DEPOSIT', 'MUTUAL_FUNDS', 'EQUITIES', 'ENACH_EMI', 'BUREAU']);
  const [synthBusy, setSynthBusy] = useState(false);

  useEffect(() => {
    const qVua = searchParams.get('vua');
    if (qVua) {
      setSelectedVua(qVua);
      sessionStorage.setItem('trestle-selected-vua', qVua);
    }
  }, [searchParams]);

  useEffect(() => {
    if (selectedVua) {
      sessionStorage.setItem('trestle-selected-vua', selectedVua);
    }
  }, [selectedVua]);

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
  }, [activeProjectId]);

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

  useEffect(() => {
    if (activePersona && activePersona.accounts.length > 0) {
      const dep = activePersona.accounts.find((a) => a.fiType === 'DEPOSIT') || activePersona.accounts[0];
      if (dep) setAccountId(dep.id);
    }
  }, [activePersona?.id]);

  useEffect(() => {
    if (!activePersona) return;
    apiFetch<Customer360>(`/api/v2/world/customer-360/${activePersona.id}`)
      .then(setC360)
      .catch(() => setC360(null));
  }, [activePersona?.id, personas]);

  async function handleSynthesize(e: React.FormEvent) {
    e.preventDefault();
    setSynthBusy(true);
    try {
      const res = await apiFetch<{ personas: Array<{ vua: string; depositAccountId: string }> }>(
        '/api/v2/world/personas/synthesize',
        {
          method: 'POST',
          body: JSON.stringify({
            name: synthName,
            city: synthCity,
            employmentType: synthEmp,
            monthlyNetIncomeInr: synthIncome,
            foirTargetPct: synthFoir,
            savingsRatePct: synthSavings,
            riskProfile: synthRisk,
            modules: synthModules,
          }),
        },
      );
      setSynthOpen(false);
      await loadAll();
      if (res.personas[0]) {
        setSelectedVua(res.personas[0].vua);
        setAccountId(res.personas[0].depositAccountId);
      }
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setSynthBusy(false);
    }
  }

  function copyIdVal(key: string, val: string) {
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1200);
  }

  return (
    <div className="max-w-7xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Living Personas, Customer 360° &amp; Mock FIPs</h1>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Inspect unified identities, 12-month ledgers, causal ripples, or synthesize custom personas with realistic financial DNA.
          </p>
        </div>
        <button
          onClick={() => setSynthOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-zinc-950 font-semibold text-xs cursor-pointer"
        >
          <Sparkles className="w-4 h-4" />
          Synthesize Custom Persona
        </button>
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
        <div className="space-y-5">
          {/* Customer 360° Living Profile */}
          {c360 && (
            <section className="rounded-xl border border-emerald-500/30 bg-[var(--bg-surface)] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-400">
                    Customer 360° Unified Identity Graph · Connected World
                  </div>
                  <div className="text-base font-semibold mt-0.5">{c360.customer.fullName}</div>
                </div>
                <div className="flex flex-wrap gap-3 text-xs">
                  <div className="px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                    <div className="text-[10px] text-[var(--text-muted)] uppercase">Bank Balance</div>
                    <div className="font-mono font-semibold tabular-nums text-emerald-400">₹{c360.kpis.totalBankBalanceInr}</div>
                  </div>
                  <div className="px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                    <div className="text-[10px] text-[var(--text-muted)] uppercase">Bureau Score</div>
                    <div className="font-mono font-semibold tabular-nums text-cyan-400">
                      {c360.kpis.bureauScore === -1 ? 'NTC (-1)' : `${c360.kpis.bureauScore} ${c360.kpis.bureauBand}`}
                    </div>
                  </div>
                  <div className="px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                    <div className="text-[10px] text-[var(--text-muted)] uppercase">Active Mandates</div>
                    <div className="font-mono font-semibold tabular-nums">{c360.kpis.activeMandatesCount}</div>
                  </div>
                  <div className="px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                    <div className="text-[10px] text-[var(--text-muted)] uppercase">Investments</div>
                    <div className="font-mono font-semibold tabular-nums">₹{c360.kpis.portfolioValueInr}</div>
                  </div>
                </div>
              </div>

              {/* Copyable Identity Root Strip */}
              <div className="flex flex-wrap gap-1.5">
                {c360.identifiers.map((idItem, i) => (
                  <button
                    key={`${idItem.identifierType}-${i}`}
                    type="button"
                    onClick={() => copyIdVal(`${idItem.identifierType}-${i}`, idItem.normalizedValue)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)] hover:border-emerald-500/40 text-[11px] font-mono cursor-pointer"
                  >
                    <span className="text-[var(--text-muted)]">{idItem.identifierType}:</span>
                    <span className="text-[var(--text-primary)]">{idItem.normalizedValue}</span>
                    {copiedKey === `${idItem.identifierType}-${i}` ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3 text-[var(--text-muted)]" />
                    )}
                  </button>
                ))}
              </div>

              {/* Live Causal Event Timeline */}
              {c360.causalEvents.length > 0 && (
                <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
                  <div className="text-[11px] font-semibold flex items-center gap-1.5 text-cyan-400">
                    <GitBranch className="w-3.5 h-3.5" />
                    Live Causal Event Timeline ({c360.causalEvents.length})
                  </div>
                  <div className="space-y-1 max-h-36 overflow-y-auto">
                    {c360.causalEvents.slice(0, 6).map((ce) => (
                      <div
                        key={ce.id}
                        className="px-2.5 py-1.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[11px] flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-cyan-300">{ce.triggerEvent}</span>
                          <span className="text-[var(--text-secondary)]">
                            {ce.sideEffectsJson.map((s) => s.summary).join(' → ')}
                          </span>
                        </div>
                        <span className="font-mono text-[10px] text-amber-300">
                          {ce.sideEffectsJson.find((s) => s.delta)?.delta || ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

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
        </div>
      )}

      {/* Financial DNA Persona Synthesizer Slide-Over Drawer */}
      {synthOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex justify-end">
          <form
            onSubmit={handleSynthesize}
            className="w-full max-w-md h-full bg-[#111114] border-l border-[var(--border-strong)] p-5 overflow-y-auto space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <div>
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-emerald-400" />
                  Financial DNA Persona Synthesizer
                </h2>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Constraint-solved 12m ledger, eNACH UMRNs, SIPs &amp; Bureau score
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSynthOpen(false)}
                className="p-1 rounded hover:bg-[var(--bg-elevated)] text-[var(--text-muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Full Name</label>
                <input
                  value={synthName}
                  onChange={(e) => setSynthName(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)]"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--text-secondary)] mb-1">City</label>
                <input
                  value={synthCity}
                  onChange={(e) => setSynthCity(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)]"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Employment Type</label>
                <select
                  value={synthEmp}
                  onChange={(e) => setSynthEmp(e.target.value as typeof synthEmp)}
                  className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)]"
                >
                  <option value="SALARIED">SALARIED</option>
                  <option value="MSME">MSME (with GST)</option>
                  <option value="GIG">GIG</option>
                  <option value="RETIREE">RETIREE</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Risk Profile</label>
                <select
                  value={synthRisk}
                  onChange={(e) => setSynthRisk(e.target.value as typeof synthRisk)}
                  className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)]"
                >
                  <option value="LOW">LOW (Clean)</option>
                  <option value="MODERATE">MODERATE</option>
                  <option value="HIGH">HIGH (Bounces/DPD)</option>
                  <option value="NTC">NTC (-1 No Hit)</option>
                </select>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-[var(--text-secondary)]">Monthly Net Income</span>
                  <span className="font-mono text-emerald-400">₹{synthIncome.toLocaleString('en-IN')}</span>
                </div>
                <input
                  type="range"
                  min={20000}
                  max={500000}
                  step={5000}
                  value={synthIncome}
                  onChange={(e) => setSynthIncome(Number(e.target.value))}
                  className="w-full"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-[var(--text-secondary)]">Target FOIR (EMI % of Income)</span>
                  <span className="font-mono text-cyan-400">{synthFoir}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={75}
                  step={5}
                  value={synthFoir}
                  onChange={(e) => setSynthFoir(Number(e.target.value))}
                  className="w-full"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-[var(--text-secondary)]">Savings Rate</span>
                  <span className="font-mono text-indigo-400">{synthSavings}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={60}
                  step={2}
                  value={synthSavings}
                  onChange={(e) => setSynthSavings(Number(e.target.value))}
                  className="w-full"
                />
              </div>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="text-[11px] text-[var(--text-secondary)]">FI Modules</div>
              <div className="flex flex-wrap gap-1.5">
                {['DEPOSIT', 'MUTUAL_FUNDS', 'EQUITIES', 'ENACH_EMI', 'BUREAU', 'GST'].map((mod) => {
                  const checked = synthModules.includes(mod);
                  return (
                    <button
                      key={mod}
                      type="button"
                      onClick={() =>
                        setSynthModules((prev) =>
                          checked ? prev.filter((x) => x !== mod) : [...prev, mod],
                        )
                      }
                      className={`px-2 py-1 rounded border font-mono text-[10px] cursor-pointer ${
                        checked
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                          : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-muted)]'
                      }`}
                    >
                      {mod}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live Preview */}
            <div className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs space-y-1">
              <div className="text-[10px] uppercase text-[var(--text-muted)]">Live Constraint Preview</div>
              <div className="flex justify-between">
                <span>Monthly EMI Budget:</span>
                <span className="font-mono text-cyan-300">
                  ₹{synthRisk === 'NTC' ? '0' : Math.round((synthIncome * synthFoir) / 100).toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Expected Credit Band:</span>
                <span className="font-mono text-emerald-400">
                  {synthRisk === 'NTC'
                    ? 'NTC (-1)'
                    : synthRisk === 'HIGH'
                      ? 'SUBPRIME (~590–645)'
                      : synthRisk === 'MODERATE'
                        ? 'PRIME (~740–785)'
                        : 'SUPER_PRIME (~800+)'}
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={synthBusy}
              className="w-full py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-zinc-950 font-semibold text-xs disabled:opacity-50 cursor-pointer"
            >
              {synthBusy ? 'Synthesizing Connected World Persona...' : 'Generate Connected Persona'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
