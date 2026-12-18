import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Play, QrCode, FileCheck2, UserCheck, Zap, Receipt, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../../api';
import { useWorkbench } from '../../context/WorkbenchContext';

export function SimulatorsPage({ defaultTab = 'AA' }: { defaultTab?: 'AA' | 'UPI' | 'KYC' | 'BBPS' }) {
  const { inspectObject, activeProjectId } = useWorkbench();
  const [tab, setTab] = useState<'AA' | 'UPI' | 'KYC' | 'BBPS'>(defaultTab);

  useEffect(() => {
    setTab(defaultTab);
  }, [defaultTab]);

  // --- AA State ---
  const [personas, setPersonas] = useState<Array<{ id: string; vua: string; fullName: string; personaTag: string }>>([]);
  const [vua, setVua] = useState(() => sessionStorage.getItem('trestle-selected-vua') || '9876543210@openaa');
  const [fiTypes, setFiTypes] = useState<string[]>(['DEPOSIT', 'MUTUAL_FUNDS', 'EQUITIES']);
  const [consentResult, setConsentResult] = useState<{ id: string; status: string; hostedConsentUrl: string } | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessionData, setSessionData] = useState<unknown>(null);

  // --- UPI State ---
  const [qrPayeeVpa, setQrPayeeVpa] = useState('merchant@openupi');
  const [qrPayeeName, setQrPayeeName] = useState('Trestle Coffee');
  const [qrAmount, setQrAmount] = useState('499.00');
  const [qrTpvAcc, setQrTpvAcc] = useState('');
  const [qrTpvIfsc, setQrTpvIfsc] = useState('');
  const [qrResult, setQrResult] = useState<{ id: string; upiUri: string; qrImageUrl: string; hostedPayUrl: string } | null>(null);
  const [collectVpa, setCollectVpa] = useState('9876543210@openaa');
  const [collectAmt, setCollectAmt] = useState('250.00');
  const [collectResult, setCollectResult] = useState<{ id: string; status: string } | null>(null);
  const [refundPaymentId, setRefundPaymentId] = useState('');
  const [refundAmt, setRefundAmt] = useState('100.00');
  const [settlements, setSettlements] = useState<Array<{ settlementDate: string; grossAmount: string; refundAmount: string; netSettledAmount: string; settlementUtr: string }>>([]);

  // --- KYC / RPD / DigiLocker / eSign State ---
  const [panInput, setPanInput] = useState('ABCDE9999F');
  const [panName, setPanName] = useState('AARAV DESHMUKH');
  const [vpaCheck, setVpaCheck] = useState('merchant@openupi');
  const [accInput, setAccInput] = useState('111122223333');
  const [ifscInput, setIfscInput] = useState('HDFC0000001');
  const [rpdResult, setRpdResult] = useState<{ id: string; shortUrl: string; qrImageUrl: string } | null>(null);
  const [dlResult, setDlResult] = useState<{ id: string; hostedUrl: string } | null>(null);
  const [signerName, setSignerName] = useState('Aarav Deshmukh');
  const [esignResult, setEsignResult] = useState<{ id: string; hostedEsignUrl: string } | null>(null);
  const [kycOutput, setKycOutput] = useState<unknown>(null);

  // --- BBPS State ---
  const [billers, setBillers] = useState<Array<{ billerId: string; name: string; category: string }>>([]);
  const [selectedBiller, setSelectedBiller] = useState('BESCOM0000KAR01');
  const [consumerNo, setConsumerNo] = useState('987654321');
  const [fetchedBill, setFetchedBill] = useState<{ id: string; amount: string; status: string } | null>(null);
  const [bbpsOut, setBbpsOut] = useState<unknown>(null);

  useEffect(() => {
    apiFetch<{ billers: typeof billers }>('/api/v2/bbps/billers').then((r) => setBillers(r.billers)).catch(() => {});
  }, []);

  useEffect(() => {
    apiFetch<{ personas: Array<{ id: string; vua: string; fullName: string; personaTag: string }> }>('/api/v2/sim/fip/personas')
      .then((r) => {
        setPersonas(r.personas);
        if (r.personas.length > 0 && !r.personas.some((p) => p.vua === vua)) {
          setVua(r.personas[0].vua);
        }
      })
      .catch(() => {});
  }, [activeProjectId]);

  async function createConsent() {
    const res = await apiFetch<{ id: string; status: string; hostedConsentUrl: string }>('/api/v2/consents', {
      method: 'POST',
      body: JSON.stringify({
        vua,
        fetchType: 'ONETIME',
        consentMode: 'STORE',
        fiTypes,
        purpose: { code: '101', text: 'OpenBridge AA Explorer' },
        dataRange: { from: new Date(Date.now() - 365 * 86_400_000).toISOString(), to: new Date().toISOString() },
      }),
    });
    setConsentResult(res);
    setSessionId(null);
    setSessionData(null);
  }

  async function createAndFetchSession() {
    if (!consentResult) return;
    const sRes = await apiFetch<{ sessionId: string }>('/api/v2/sessions', {
      method: 'POST',
      body: JSON.stringify({ consentId: consentResult.id }),
    });
    setSessionId(sRes.sessionId);
    setTimeout(async () => {
      const data = await apiFetch(`/api/v2/sessions/${sRes.sessionId}`);
      setSessionData(data);
    }, 600);
  }

  async function createQr() {
    const res = await apiFetch<{ id: string; upiUri: string; qrImageUrl: string; hostedPayUrl: string }>('/api/v2/payments/qr', {
      method: 'POST',
      body: JSON.stringify({
        qrType: 'DYNAMIC',
        payeeVpa: qrPayeeVpa,
        payeeName: qrPayeeName,
        amount: qrAmount,
        note: 'OpenBridge QR',
        tpvAccountNumber: qrTpvAcc || undefined,
        tpvIfsc: qrTpvIfsc || undefined,
      }),
    });
    setQrResult(res);
  }

  async function createCollect() {
    const res = await apiFetch<{ collect: { id: string; status: string } }>('/api/v2/payments/collect', {
      method: 'POST',
      body: JSON.stringify({ payerVpa: collectVpa, amount: collectAmt, note: 'OpenBridge Collect' }),
    });
    setCollectResult(res.collect);
  }

  async function issueRefund() {
    if (!refundPaymentId.trim()) return;
    try {
      const res = await apiFetch(`/api/v2/payments/${refundPaymentId.trim()}/refund`, {
        method: 'POST',
        body: JSON.stringify({ amount: refundAmt, reason: 'OpenBridge Partial Refund' }),
      });
      alert(`Refund processed: ${JSON.stringify(res)}`);
      loadSettlements();
    } catch (err) {
      alert((err as Error).message);
    }
  }

  async function loadSettlements() {
    const res = await apiFetch<{ settlements: typeof settlements }>('/api/v2/settlements');
    setSettlements(res.settlements);
  }

  async function createRpd() {
    const res = await apiFetch<{ id: string; shortUrl: string; qrImageUrl: string }>('/api/v2/verify/reverse-penny-drop', {
      method: 'POST',
      body: JSON.stringify({ expectedName: panName, expiryMinutes: 10 }),
    });
    setRpdResult(res);
  }

  async function createDigilocker() {
    const res = await apiFetch<{ id: string; hostedUrl: string }>('/api/v2/digilocker/requests', {
      method: 'POST',
      body: JSON.stringify({ requestedDocs: ['PAN', 'DRIVING_LICENSE', 'IDENTITY_CARD'] }),
    });
    setDlResult(res);
  }

  async function createSamplePdfEsign() {
    const minimalPdf = `%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >> endobj\nxref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \ntrailer << /Size 4 /Root 1 0 R >>\nstartxref\n190\n%%EOF`;
    const res = await apiFetch<{ id: string; hostedEsignUrl: string }>('/api/v2/esign/requests', {
      method: 'POST',
      body: JSON.stringify({ signerName, signerEmail: 'aarav@example.in', pdfBase64: btoa(minimalPdf) }),
    });
    setEsignResult(res);
  }

  const IdChip = ({ id }: { id: string }) => (
    <button
      onClick={() => inspectObject(id)}
      className="font-mono text-xs px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 hover:bg-indigo-500/25 cursor-pointer"
      title="Inspect Lifecycle in Workbench"
    >
      {id}
    </button>
  );

  return (
    <div className="max-w-6xl space-y-5">
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'AA', label: 'Account Aggregator', icon: Zap },
          { id: 'UPI', label: 'UPI, QR, Collect & Refunds', icon: QrCode },
          { id: 'KYC', label: 'KYC, RPD, DigiLocker & eSign', icon: UserCheck },
          { id: 'BBPS', label: 'Bharat Connect (BBPS)', icon: Receipt },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                tab === t.id
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'AA' && (
        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div className="flex flex-wrap gap-2">
            <select value={vua} onChange={(e) => setVua(e.target.value)} className="flex-1 px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono">
              {personas.length > 0 ? (
                personas.map((p) => (
                  <option key={p.id} value={p.vua}>
                    {p.vua} ({p.fullName} — {p.personaTag})
                  </option>
                ))
              ) : (
                <option value="9876543210@openaa">9876543210@openaa (Aarav Deshmukh)</option>
              )}
            </select>
            <button onClick={createConsent} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer">
              <Play className="w-3.5 h-3.5" /> Create Consent
            </button>
          </div>
          <div className="flex flex-wrap gap-2 text-[11px]">
            {['DEPOSIT', 'TERM_DEPOSIT', 'RECURRING_DEPOSIT', 'MUTUAL_FUNDS', 'EQUITIES', 'GST', 'NPS', 'INSURANCE_POLICIES'].map((ft) => (
              <label key={ft} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] cursor-pointer font-mono">
                <input
                  type="checkbox"
                  checked={fiTypes.includes(ft)}
                  onChange={(e) => setFiTypes((p) => (e.target.checked ? [...p, ft] : p.filter((x) => x !== ft)))}
                  className="accent-emerald-500"
                />
                {ft}
              </label>
            ))}
          </div>

          {consentResult && (
            <div className="p-4 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span>Consent:</span> <IdChip id={consentResult.id} />
                </div>
                <div className="flex gap-2">
                  <a href={`/consent/${consentResult.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-medium">
                    Open Hosted Consent UI <ExternalLink className="w-3 h-3" />
                  </a>
                  <button onClick={createAndFetchSession} className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium cursor-pointer">
                    Create FI Session
                  </button>
                </div>
              </div>
              {sessionId && <div className="flex items-center gap-2"><span>Session:</span> <IdChip id={sessionId} /></div>}
              {sessionData !== null && (
                <pre className="max-h-72 overflow-auto p-3 rounded bg-[var(--bg-surface)] font-mono text-[11px] text-emerald-400">
                  {JSON.stringify(sessionData, null, 2)}
                </pre>
              )}
            </div>
          )}
        </section>
      )}

      {tab === 'UPI' && (
        <div className="space-y-4">
          <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Dynamic UPI QR & MockPay</h2>
              <Link to="/sim/upi/scanner" className="text-xs text-emerald-400 hover:underline">Open Virtual Scanner & Collect Inbox →</Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <input value={qrPayeeVpa} onChange={(e) => setQrPayeeVpa(e.target.value)} placeholder="Payee VPA" className="px-3 py-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono" />
              <input value={qrPayeeName} onChange={(e) => setQrPayeeName(e.target.value)} placeholder="Payee Name" className="px-3 py-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)]" />
              <input value={qrAmount} onChange={(e) => setQrAmount(e.target.value)} placeholder="Amount" className="px-3 py-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono" />
              <input value={qrTpvAcc} onChange={(e) => setQrTpvAcc(e.target.value)} placeholder="TPV Account (optional)" className="px-3 py-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono" />
              <input value={qrTpvIfsc} onChange={(e) => setQrTpvIfsc(e.target.value)} placeholder="TPV IFSC (optional)" className="px-3 py-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono" />
              <button onClick={createQr} className="py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer">Generate Dynamic QR</button>
            </div>
            {qrResult && (
              <div className="p-4 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex flex-col sm:flex-row items-center gap-4 text-xs">
                <img src={`${qrResult.qrImageUrl}?workspaceId=${encodeURIComponent(activeProjectId)}`} alt="UPI QR" className="w-36 h-36 rounded bg-white p-1" />
                <div className="space-y-2 flex-1 min-w-0">
                  <div className="flex items-center gap-2"><span>QR ID:</span> <IdChip id={qrResult.id} /></div>
                  <div className="font-mono text-[11px] text-[var(--text-muted)] break-all">{qrResult.upiUri}</div>
                  <div className="flex gap-2">
                    <a href={`${qrResult.qrImageUrl}?workspaceId=${encodeURIComponent(activeProjectId)}`} download={`${qrResult.id}.png`} className="px-3 py-1.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">Download PNG</a>
                    <a href={qrResult.hostedPayUrl} target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded bg-indigo-600 text-white">Open MockPay Checkout</a>
                  </div>
                </div>
              </div>
            )}
          </section>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3 text-xs">
              <div className="font-semibold">UPI Collect Request</div>
              <div className="flex gap-2">
                <input value={collectVpa} onChange={(e) => setCollectVpa(e.target.value)} className="flex-1 px-2.5 py-1.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono" />
                <input value={collectAmt} onChange={(e) => setCollectAmt(e.target.value)} className="w-24 px-2.5 py-1.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono" />
                <button onClick={createCollect} className="px-3 py-1.5 rounded bg-emerald-600 text-white font-semibold cursor-pointer">Send Collect</button>
              </div>
              {collectResult && <div className="flex items-center gap-2"><span>Collect ID:</span> <IdChip id={collectResult.id} /> <span className="font-mono text-emerald-400">({collectResult.status})</span></div>}
            </section>

            <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold">Partial Refund & Settlements</span>
                <button onClick={loadSettlements} className="text-emerald-400 hover:underline cursor-pointer">Load Settlements</button>
              </div>
              <div className="flex gap-2">
                <input value={refundPaymentId} onChange={(e) => setRefundPaymentId(e.target.value)} placeholder="Payment ID (pay_...)" className="flex-1 px-2.5 py-1.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono" />
                <input value={refundAmt} onChange={(e) => setRefundAmt(e.target.value)} className="w-24 px-2.5 py-1.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono" />
                <button onClick={issueRefund} className="px-3 py-1.5 rounded bg-amber-600 text-white font-semibold cursor-pointer">Refund</button>
              </div>
              {settlements.length > 0 && (
                <div className="space-y-1 font-mono text-[11px] tabular-nums">
                  {settlements.map((s) => (
                    <div key={s.settlementDate} className="p-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex justify-between">
                      <span>{s.settlementDate} · {s.settlementUtr}</span>
                      <span className="text-emerald-400">Net ₹{s.netSettledAmount} (Gross ₹{s.grossAmount} - Ref ₹{s.refundAmount})</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {tab === 'KYC' && (
        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-2">
              <div className="font-semibold">PAN, VPA & Penny-Drop</div>
              <input value={panInput} onChange={(e) => setPanInput(e.target.value)} placeholder="PAN" className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-mono" />
              <input value={panName} onChange={(e) => setPanName(e.target.value)} placeholder="Name" className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)]" />
              <input value={vpaCheck} onChange={(e) => setVpaCheck(e.target.value)} placeholder="VPA" className="w-full px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-mono" />
              <div className="flex gap-1.5">
                <button onClick={() => apiFetch('/api/v2/verify/pan', { method: 'POST', body: JSON.stringify({ pan: panInput, name: panName }) }).then(setKycOutput).catch((e) => setKycOutput({ error: e.message }))} className="flex-1 py-1.5 rounded bg-emerald-600 text-white cursor-pointer">PAN</button>
                <button onClick={() => apiFetch('/api/v2/verify/vpa', { method: 'POST', body: JSON.stringify({ vpa: vpaCheck }) }).then(setKycOutput).catch((e) => setKycOutput({ error: e.message }))} className="flex-1 py-1.5 rounded bg-indigo-600 text-white cursor-pointer">VPA</button>
                <button onClick={() => apiFetch('/api/v2/verify/bank-account', { method: 'POST', body: JSON.stringify({ accountNumber: accInput, ifsc: ifscInput, name: panName }) }).then(setKycOutput).catch((e) => setKycOutput({ error: e.message }))} className="flex-1 py-1.5 rounded bg-sky-600 text-white cursor-pointer">Penny-Drop</button>
              </div>
              <div className="flex gap-1.5">
                <input value={accInput} onChange={(e) => setAccInput(e.target.value)} className="flex-1 px-2 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-mono text-[11px]" />
                <input value={ifscInput} onChange={(e) => setIfscInput(e.target.value)} className="w-28 px-2 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-mono text-[11px]" />
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-2.5">
              <div className="font-semibold flex items-center gap-1.5"><ShieldCheck className="w-4 h-4 text-emerald-400" /> Reverse Penny Drop (₹1)</div>
              <p className="text-[11px] text-[var(--text-muted)]">Generates ₹1 UPI intent, extracts verified bank details, and auto-refunds after 1.5s.</p>
              <button onClick={createRpd} className="w-full py-2 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer">Initiate ₹1 RPD</button>
              {rpdResult && (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2"><span>RPD:</span> <IdChip id={rpdResult.id} /></div>
                  <a href={rpdResult.shortUrl} target="_blank" rel="noreferrer" className="block text-center py-1.5 rounded bg-indigo-600 text-white">Open Hosted RPD Checkout</a>
                </div>
              )}
            </div>

            <div className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-2.5">
              <div className="font-semibold flex items-center gap-1.5"><FileCheck2 className="w-4 h-4 text-sky-400" /> Mock DigiLocker & eSign</div>
              <button onClick={createDigilocker} className="w-full py-2 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-semibold cursor-pointer">Create DigiLocker Request</button>
              {dlResult && (
                <div className="flex items-center justify-between gap-2">
                  <IdChip id={dlResult.id} />
                  <a href={dlResult.hostedUrl} target="_blank" rel="noreferrer" className="text-sky-400 hover:underline">Open UI →</a>
                </div>
              )}
              <div className="flex gap-2 pt-1">
                <input value={signerName} onChange={(e) => setSignerName(e.target.value)} className="flex-1 px-2 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)]" />
                <button onClick={createSamplePdfEsign} className="px-2.5 py-1 rounded bg-emerald-600 text-white cursor-pointer">eSign PDF</button>
              </div>
              {esignResult && (
                <div className="flex items-center justify-between gap-2">
                  <IdChip id={esignResult.id} />
                  <a href={esignResult.hostedEsignUrl} target="_blank" rel="noreferrer" className="text-sky-400 hover:underline">Open eSign →</a>
                </div>
              )}
            </div>
          </div>

          {kycOutput !== null && (
            <pre className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono text-[11px] text-emerald-400 overflow-auto">
              {JSON.stringify(kycOutput, null, 2)}
            </pre>
          )}
        </section>
      )}

      {tab === 'BBPS' && (
        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4 text-xs">
          <div className="flex flex-wrap gap-2">
            <select value={selectedBiller} onChange={(e) => setSelectedBiller(e.target.value)} className="flex-1 px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono">
              {billers.map((b) => <option key={b.billerId} value={b.billerId}>{b.name} ({b.category})</option>)}
            </select>
            <input value={consumerNo} onChange={(e) => setConsumerNo(e.target.value)} placeholder="Consumer No (..000 none, ..999 down, ..888 fail)" className="w-64 px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono" />
            <button onClick={() => apiFetch<{ bill: { id: string; amount: string; status: string } }>('/api/v2/bbps/bills/fetch', { method: 'POST', body: JSON.stringify({ billerId: selectedBiller, consumerNumber: consumerNo }) }).then((r) => { setFetchedBill(r.bill); setBbpsOut(r); }).catch((e) => setBbpsOut({ error: e.message }))} className="px-4 py-2 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer">
              Fetch Bill
            </button>
            <button disabled={!fetchedBill} onClick={() => apiFetch('/api/v2/bbps/bills/pay', { method: 'POST', body: JSON.stringify({ billId: fetchedBill!.id }) }).then(setBbpsOut).catch((e) => setBbpsOut({ error: e.message }))} className="px-4 py-2 rounded-lg bg-indigo-600 text-white font-semibold cursor-pointer disabled:opacity-40">
              Pay Bill
            </button>
          </div>
          {fetchedBill && <div className="flex items-center gap-2"><span>Bill:</span> <IdChip id={fetchedBill.id} /></div>}
          {bbpsOut !== null && (
            <pre className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono text-[11px] text-emerald-400 overflow-auto">
              {JSON.stringify(bbpsOut, null, 2)}
            </pre>
          )}
        </section>
      )}
    </div>
  );
}
