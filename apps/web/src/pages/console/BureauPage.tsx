import { useEffect, useState } from 'react';
import { Shield, Sliders, Search, AlertCircle, TrendingUp } from 'lucide-react';
import { apiFetch } from '../../api';
import { useWorkbench } from '../../context/WorkbenchContext';
import { DevGuideBanner } from '../../components/DevGuideBanner';

interface BureauProfile {
  id: string;
  pan: string;
  vua: string | null;
  fullName: string;
  score: number;
  scoreBand: string;
}

interface DpdCell {
  month: string;
  dpd: string;
}

interface Tradeline {
  accountId: string;
  institution: string;
  accountType: string;
  status: string;
  sanctionedAmountPaise: string;
  currentBalancePaise: string;
  overdueAmountPaise: string;
  creditLimitPaise: string;
  dpdHistory36m: DpdCell[];
}

interface Enquiry {
  date: string;
  institution: string;
  purpose: string;
  amountPaise: string;
}

interface BureauReport {
  reportId: string;
  bureau: 'CIBIL' | 'EXPERIAN' | 'CRIF';
  generatedAt: string;
  pan: string;
  fullName: string;
  score: number;
  scoreBand: string;
  scoreFactors: string[];
  derivedAttributes: {
    creditVintageMonths: number;
    totalActiveAccounts: number;
    totalSanctionedPaise: string;
    totalCurrentBalancePaise: string;
    totalOverduePaise: string;
    creditCardUtilizationPct: number;
    maxDpdLast12Months: number;
    maxDpdLast36Months: number;
    enquiriesLast30Days: number;
    enquiriesLast90Days: number;
  };
  tradelines: Tradeline[];
  enquiries: Enquiry[];
}

function bandClass(band: string) {
  switch (band) {
    case 'SUPER_PRIME':
      return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
    case 'PRIME':
      return 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30';
    case 'NEAR_PRIME':
      return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
    case 'SUBPRIME':
      return 'bg-rose-500/15 text-rose-400 border-rose-500/30';
    default:
      return 'bg-zinc-500/15 text-zinc-300 border-zinc-500/30';
  }
}

function dpdCellClass(dpd: string) {
  if (dpd === '000') return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
  if (dpd === '030') return 'bg-amber-500/25 text-amber-300 border-amber-500/40';
  if (dpd === '060') return 'bg-orange-500/30 text-orange-300 border-orange-500/50';
  return 'bg-rose-500/35 text-rose-200 border-rose-500/60';
}

function paiseToInr(p: string) {
  const num = Number(BigInt(p || '0')) / 100;
  return `₹${num.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

export function BureauPage() {
  const { inspectObject, activeProjectId } = useWorkbench();
  const [profiles, setProfiles] = useState<BureauProfile[]>([]);
  const [bureau, setBureau] = useState<'CIBIL' | 'EXPERIAN' | 'CRIF'>('CIBIL');
  const [panInput, setPanInput] = useState('ABCPD1234E');
  const [report, setReport] = useState<BureauReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Live Override
  const [overrideScore, setOverrideScore] = useState<number>(782);
  const [savingOverride, setSavingOverride] = useState(false);

  async function loadProfiles() {
    try {
      const res = await apiFetch<{ profiles: BureauProfile[] }>('/api/v2/bureau/profiles');
      setProfiles(res.profiles);
    } catch {
      // ignore
    }
  }

  async function pullReport(targetPan: string, targetBureau = bureau) {
    setLoading(true);
    setError(null);
    setPanInput(targetPan);
    try {
      const res = await apiFetch<BureauReport>('/api/v2/bureau/report', {
        method: 'POST',
        body: JSON.stringify({
          bureau: targetBureau,
          pan: targetPan,
          consent: {
            purpose: 'CREDIT_UNDERWRITING',
            consentText: 'I authorize pulling my credit report for loan eligibility.',
            consentTimestamp: new Date().toISOString(),
          },
        }),
      });
      setReport(res);
      setOverrideScore(res.score);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadProfiles();
    pullReport('ABCPD1234E', 'CIBIL');
  }, [activeProjectId]);

  async function handleOverride(e: React.FormEvent) {
    e.preventDefault();
    if (!report) return;
    setSavingOverride(true);
    setError(null);
    try {
      await apiFetch(`/api/v2/bureau/profiles/${report.pan}`, {
        method: 'PUT',
        body: JSON.stringify({ score: Number(overrideScore) }),
      });
      await loadProfiles();
      await pullReport(report.pan, bureau);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSavingOverride(false);
    }
  }

  const gaugePct =
    report && report.score >= 300
      ? Math.min(100, Math.max(0, ((report.score - 300) / 600) * 100))
      : 0;

  return (
    <div className="max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Synthetic Credit Bureau (CIBIL / Experian / CRIF)</h1>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Check a user&apos;s credit score (300–900 or NTC -1), past loan payment history, and test your loan approval rules.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {(['CIBIL', 'EXPERIAN', 'CRIF'] as const).map((b) => (
            <button
              key={b}
              onClick={() => {
                setBureau(b);
                if (panInput.length === 10) pullReport(panInput, b);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-mono border ${
                bureau === b
                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40'
                  : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
              }`}
            >
              {b}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-md border border-rose-500/40 bg-rose-500/10 text-rose-400 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <DevGuideBanner
        title="How Credit Bureau Checks Work in Lending Apps"
        plainEnglishSummary="Before approving a loan, your backend pulls the applicant's credit report using their PAN and explicit consent. You get back a score (300–900, or -1 if they have no credit history yet), their existing loans/cards, and a 36-month late-payment grid."
        steps={[
          'Collect explicit user consent in your UI (API rejects with 400 CONSENT_REQUIRED without it).',
          'Call POST /api/v2/bureau/report with PAN + bureau (CIBIL/EXPERIAN/CRIF) + consent object.',
          'Run your approval rules (BRE) on score, maxDpdLast12Months, creditCardUtilizationPct, and enquiriesLast30Days.',
        ]}
        glossary={[
          { term: 'NTC (-1)', meaning: 'New-to-Credit (no loan/card history). Don’t auto-reject—use AA bank cashflow!' },
          { term: 'DPD (000/030/090)', meaning: 'Days Past Due each month. 000=on time, 030=30d late, 090=90d+ default.' },
          { term: 'Tradeline', meaning: 'An individual loan or credit card account on the user’s credit file.' },
          { term: 'CC Utilization', meaning: '% of credit card limit spent. Above 75% signals financial stress.' },
        ]}
        snippetPath="/api/v2/bureau/report"
        snippetBody={{
          bureau: 'CIBIL',
          pan: 'ABCPD1234E',
          consent: {
            purpose: 'CREDIT_UNDERWRITING',
            consentText: 'I authorize pulling my credit report for loan eligibility.',
            consentTimestamp: '2026-12-18T11:30:00.000Z',
          },
        }}
      />

      {/* Persona Quick-Pull Bar */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-semibold flex items-center gap-1.5">
            <Shield className="w-4 h-4 text-emerald-400" />
            Persona Quick-Pull Bar
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              pullReport(panInput.toUpperCase());
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              maxLength={10}
              value={panInput}
              onChange={(e) => setPanInput(e.target.value.toUpperCase())}
              placeholder="Custom 10-char PAN"
              className="px-2.5 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] font-mono text-xs uppercase w-36"
            />
            <button
              type="submit"
              disabled={loading || panInput.length !== 10}
              className="inline-flex items-center gap-1 px-3 py-1 rounded bg-emerald-500 hover:bg-emerald-600 text-zinc-950 font-medium text-xs disabled:opacity-50"
            >
              <Search className="w-3 h-3" />
              Pull
            </button>
          </form>
        </div>

        <div className="flex flex-wrap gap-2">
          {profiles.map((p) => (
            <button
              key={p.pan}
              onClick={() => pullReport(p.pan)}
              className={`px-2.5 py-1.5 rounded-lg border text-left transition-colors ${
                report?.pan === p.pan
                  ? 'bg-emerald-500/15 border-emerald-500/40'
                  : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
              }`}
            >
              <div className="text-xs font-medium">{p.fullName}</div>
              <div className="text-[10px] font-mono text-[var(--text-muted)]">
                {p.pan} · <span className="text-cyan-400">{p.score === -1 ? 'NTC (-1)' : p.score}</span>
              </div>
            </button>
          ))}
        </div>
      </div>

      {report && (
        <>
          {/* Score Gauge + Derived BRE Attributes + Live Override */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Score Gauge Card */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs text-[var(--text-secondary)]">{report.fullName}</div>
                  <div className="text-[11px] font-mono text-[var(--text-muted)]">
                    {report.pan} ·{' '}
                    <button
                      onClick={() => inspectObject(report.reportId)}
                      className="text-emerald-400 hover:underline"
                    >
                      {report.reportId}
                    </button>
                  </div>
                </div>
                <span className={`px-2 py-0.5 rounded border text-[10px] font-mono ${bandClass(report.scoreBand)}`}>
                  {report.scoreBand}
                </span>
              </div>

              <div className="flex items-baseline gap-2">
                <span className="text-4xl font-mono font-bold tabular-nums">
                  {report.score === -1 ? 'NTC' : report.score}
                </span>
                <span className="text-xs font-mono text-[var(--text-muted)]">
                  {report.score === -1 ? '(-1 No Hit)' : '/ 900'}
                </span>
              </div>

              <div className="w-full h-2.5 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-400 transition-all"
                  style={{ width: `${gaugePct}%` }}
                />
              </div>

              <ul className="space-y-1 pt-1">
                {report.scoreFactors.map((f, i) => (
                  <li key={i} className="text-[11px] text-[var(--text-secondary)] flex items-start gap-1.5">
                    <TrendingUp className="w-3 h-3 text-cyan-400 mt-0.5 shrink-0" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Derived BRE Attributes */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 grid grid-cols-2 gap-3">
              <div>
                <div className="text-[10px] uppercase text-[var(--text-muted)]">Active Accounts</div>
                <div className="text-lg font-mono font-semibold tabular-nums">{report.derivedAttributes.totalActiveAccounts}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-[var(--text-muted)]">CC Utilization</div>
                <div className="text-lg font-mono font-semibold tabular-nums">{report.derivedAttributes.creditCardUtilizationPct}%</div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-[var(--text-muted)]">Credit Vintage</div>
                <div className="text-lg font-mono font-semibold tabular-nums">{report.derivedAttributes.creditVintageMonths}m</div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-[var(--text-muted)]">Max DPD (12m / 36m)</div>
                <div className="text-lg font-mono font-semibold tabular-nums">
                  {report.derivedAttributes.maxDpdLast12Months} / {report.derivedAttributes.maxDpdLast36Months}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-[var(--text-muted)]">Current Exposure</div>
                <div className="text-sm font-mono font-semibold tabular-nums">
                  {paiseToInr(report.derivedAttributes.totalCurrentBalancePaise)}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-[var(--text-muted)]">Enquiries (30d / 90d)</div>
                <div className="text-sm font-mono font-semibold tabular-nums">
                  {report.derivedAttributes.enquiriesLast30Days} / {report.derivedAttributes.enquiriesLast90Days}
                </div>
              </div>
            </div>

            {/* Live BRE Override */}
            <form
              onSubmit={handleOverride}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3"
            >
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <Sliders className="w-4 h-4 text-cyan-400" />
                Live BRE Score Override
              </div>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Temporarily override {report.pan}&apos;s score to test your lending app&apos;s auto-decline or NTC rules.
              </p>
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={300}
                  max={900}
                  value={overrideScore === -1 ? 300 : overrideScore}
                  onChange={(e) => setOverrideScore(Number(e.target.value))}
                  className="flex-1"
                />
                <input
                  type="number"
                  min={-1}
                  max={900}
                  value={overrideScore}
                  onChange={(e) => setOverrideScore(Number(e.target.value))}
                  className="w-20 px-2 py-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] font-mono text-xs"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setOverrideScore(-1)}
                  className="px-2.5 py-1 rounded border border-[var(--border-subtle)] text-[11px] font-mono"
                >
                  Set NTC (-1)
                </button>
                <button
                  type="submit"
                  disabled={savingOverride}
                  className="flex-1 py-1.5 rounded-md bg-cyan-500 hover:bg-cyan-600 text-zinc-950 font-medium text-xs disabled:opacity-50"
                >
                  {savingOverride ? 'Applying...' : 'Apply Override & Re-Pull'}
                </button>
              </div>
            </form>
          </div>

          {/* Tradelines with 36-Month DPD Heatmap Grid */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
            <h2 className="text-sm font-semibold">
              Tradelines & 36-Month DPD Heatmap ({report.tradelines.length})
            </h2>
            {report.tradelines.length === 0 ? (
              <div className="text-xs text-[var(--text-muted)] py-4">
                No tradelines on file (New-to-Credit / Thin-File applicant).
              </div>
            ) : (
              <div className="space-y-4">
                {report.tradelines.map((tl) => (
                  <div
                    key={tl.accountId}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">{tl.institution}</span>
                        <span className="px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-mono text-[10px]">
                          {tl.accountType}
                        </span>
                        <span className="font-mono text-[10px] text-[var(--text-muted)]">{tl.status}</span>
                      </div>
                      <div className="font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                        Sanctioned: {paiseToInr(tl.sanctionedAmountPaise)} · Balance: {paiseToInr(tl.currentBalancePaise)}
                        {BigInt(tl.overdueAmountPaise || '0') > 0n && (
                          <span className="text-rose-400 ml-2">Overdue: {paiseToInr(tl.overdueAmountPaise)}</span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {tl.dpdHistory36m.map((cell) => (
                        <div
                          key={cell.month}
                          title={`${cell.month}: ${cell.dpd} DPD`}
                          className={`px-1.5 py-1 rounded border font-mono text-[10px] tabular-nums ${dpdCellClass(cell.dpd)}`}
                        >
                          {cell.dpd}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Enquiries */}
          {report.enquiries.length > 0 && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
              <h2 className="text-sm font-semibold">Hard Credit Enquiries ({report.enquiries.length})</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {report.enquiries.map((enq, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-xs flex items-center justify-between"
                  >
                    <div>
                      <div className="font-medium">{enq.institution}</div>
                      <div className="text-[10px] font-mono text-[var(--text-muted)]">
                        {enq.date} · {enq.purpose}
                      </div>
                    </div>
                    <div className="font-mono tabular-nums text-[var(--text-secondary)]">
                      {paiseToInr(enq.amountPaise)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
