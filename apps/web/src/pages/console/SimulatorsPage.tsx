import { useEffect, useState } from 'react';
import { ExternalLink, Play, QrCode, FileCheck2, UserCheck, Zap } from 'lucide-react';
import { apiFetch } from '../../api';

export function SimulatorsPage() {
  const [tab, setTab] = useState<'AA' | 'UPI' | 'KYC' | 'ESIGN'>('AA');

  // --- AA State ---
  const [vua, setVua] = useState('9876543210@openaa');
  const [consentResult, setConsentResult] = useState<{ id: string; status: string; hostedConsentUrl: string } | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessionData, setSessionData] = useState<unknown>(null);

  // --- UPI QR State ---
  const [qrPayeeVpa, setQrPayeeVpa] = useState('merchant@openupi');
  const [qrPayeeName, setQrPayeeName] = useState('OpenSetu Coffee');
  const [qrAmount, setQrAmount] = useState('499.00');
  const [qrTpvAcc, setQrTpvAcc] = useState('123456789012');
  const [qrTpvIfsc, setQrTpvIfsc] = useState('HDFC0000001');
  const [qrResult, setQrResult] = useState<{ id: string; upiUri: string; qrImageUrl: string; hostedPayUrl: string } | null>(null);

  // --- KYC & BBPS State ---
  const [panInput, setPanInput] = useState('ABCDE9999F');
  const [panName, setPanName] = useState('AARAV DESHMUKH');
  const [accInput, setAccInput] = useState('111122223333');
  const [ifscInput, setIfscInput] = useState('HDFC0000001');
  const [kycOutput, setKycOutput] = useState<unknown>(null);
  const [billers, setBillers] = useState<Array<{ billerId: string; name: string; category: string }>>([]);
  const [selectedBiller, setSelectedBiller] = useState('BESCOM0000KAR01');
  const [consumerNo, setConsumerNo] = useState('987654321');
  const [fetchedBill, setFetchedBill] = useState<{ id: string; amount: string; status: string } | null>(null);

  // --- eSign State ---
  const [signerName, setSignerName] = useState('Aarav Deshmukh');
  const [esignResult, setEsignResult] = useState<{ id: string; hostedEsignUrl: string } | null>(null);

  useEffect(() => {
    apiFetch<{ billers: Array<{ billerId: string; name: string; category: string }> }>('/api/v2/bbps/billers')
      .then((r) => setBillers(r.billers))
      .catch(() => {});
  }, []);

  async function createConsent() {
    const from = new Date(Date.now() - 180 * 86_400_000).toISOString();
    const to = new Date().toISOString();
    const res = await apiFetch<{ id: string; status: string; hostedConsentUrl: string }>('/api/v2/consents', {
      method: 'POST',
      body: JSON.stringify({
        vua,
        fetchType: 'ONETIME',
        consentMode: 'STORE',
        fiTypes: ['DEPOSIT', 'TERM_DEPOSIT', 'MUTUAL_FUNDS'],
        purpose: { code: '101', text: 'OpenBridge Interactive Test' },
        dataRange: { from, to },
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
    const res = await apiFetch<{ id: string; upiUri: string; qrImageUrl: string; hostedPayUrl: string }>(
      '/api/v2/payments/qr',
      {
        method: 'POST',
        body: JSON.stringify({
          qrType: 'DYNAMIC',
          payeeVpa: qrPayeeVpa,
          payeeName: qrPayeeName,
          amount: qrAmount,
          note: 'OpenBridge Test QR',
          tpvAccountNumber: qrTpvAcc || undefined,
          tpvIfsc: qrTpvIfsc || undefined,
        }),
      },
    );
    setQrResult(res);
  }

  async function runPan() {
    try {
      const res = await apiFetch('/api/v2/verify/pan', {
        method: 'POST',
        body: JSON.stringify({ pan: panInput, name: panName }),
      });
      setKycOutput(res);
    } catch (err) {
      setKycOutput({ error: (err as Error).message });
    }
  }

  async function runPennyDrop() {
    try {
      const res = await apiFetch('/api/v2/verify/bank-account', {
        method: 'POST',
        body: JSON.stringify({ accountNumber: accInput, ifsc: ifscInput, name: panName }),
      });
      setKycOutput(res);
    } catch (err) {
      setKycOutput({ error: (err as Error).message });
    }
  }

  async function runBbpsFetch() {
    try {
      const res = await apiFetch<{ bill: { id: string; amount: string; status: string } }>('/api/v2/bbps/bills/fetch', {
        method: 'POST',
        body: JSON.stringify({ billerId: selectedBiller, consumerNumber: consumerNo }),
      });
      setFetchedBill(res.bill);
      setKycOutput(res);
    } catch (err) {
      setKycOutput({ error: (err as Error).message });
    }
  }

  async function runBbpsPay() {
    if (!fetchedBill) return;
    try {
      const res = await apiFetch('/api/v2/bbps/bills/pay', {
        method: 'POST',
        body: JSON.stringify({ billId: fetchedBill.id }),
      });
      setKycOutput(res);
    } catch (err) {
      setKycOutput({ error: (err as Error).message });
    }
  }

  async function handlePdfUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('signerName', signerName);
    fd.append('file', file);
    const res = await fetch('/api/v2/esign/requests', {
      method: 'POST',
      headers: { 'x-opensetu-console': '1' },
      body: fd,
    });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error?.message || 'Upload failed');
      return;
    }
    setEsignResult(data);
  }

  async function createSamplePdfEsign() {
    const minimalPdf = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >> endobj
xref
0 4
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
trailer << /Size 4 /Root 1 0 R >>
startxref
190
%%EOF`;
    const pdfBase64 = btoa(minimalPdf);
    const res = await apiFetch<{ id: string; hostedEsignUrl: string }>('/api/v2/esign/requests', {
      method: 'POST',
      body: JSON.stringify({ signerName, signerEmail: 'aarav@example.in', pdfBase64 }),
    });
    setEsignResult(res);
  }

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Interactive Protocol Simulators</h1>
        <p className="text-sm text-slate-400 mt-1">
          Quick-launch AA Consents, UPI QRs, KYC/BBPS magic inputs, and Mock eSign PDFs directly from OpenBridge.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { id: 'AA', label: 'AA Consent & FI Session', icon: Zap },
          { id: 'UPI', label: 'UPI QR & MockPay', icon: QrCode },
          { id: 'KYC', label: 'KYC & BBPS Magic Inputs', icon: UserCheck },
          { id: 'ESIGN', label: 'Mock eSign PDF', icon: FileCheck2 },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border cursor-pointer ${
                tab === t.id
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-slate-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'AA' && (
        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
          <div className="flex gap-2">
            <select
              value={vua}
              onChange={(e) => setVua(e.target.value)}
              className="flex-1 px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono"
            >
              <option value="9876543210@openaa">9876543210@openaa (Aarav — Salaried)</option>
              <option value="9876500001@openaa">9876500001@openaa (Priya — Freelancer)</option>
              <option value="9876500002@openaa">9876500002@openaa (Rohan — High Risk)</option>
              <option value="9876500003@openaa">9876500003@openaa (Meera — Empty)</option>
            </select>
            <button
              onClick={createConsent}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" /> Create Consent
            </button>
          </div>

          {consentResult && (
            <div className="p-4 rounded-lg bg-slate-950 border border-slate-800 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-emerald-400">Consent ID: {consentResult.id}</span>
                <div className="flex gap-2">
                  <a
                    href={`/consent/${consentResult.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-medium"
                  >
                    Open Hosted Consent UI <ExternalLink className="w-3 h-3" />
                  </a>
                  <button
                    onClick={createAndFetchSession}
                    className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium cursor-pointer"
                  >
                    Create FI Session
                  </button>
                </div>
              </div>
              {sessionId && <div className="font-mono text-slate-400">Session ID: {sessionId}</div>}
              {sessionData !== null && (
                <pre className="max-h-72 overflow-auto p-3 rounded bg-slate-900 font-mono text-[11px] text-emerald-300">
                  {JSON.stringify(sessionData, null, 2)}
                </pre>
              )}
            </div>
          )}
        </section>
      )}

      {tab === 'UPI' && (
        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <input value={qrPayeeVpa} onChange={(e) => setQrPayeeVpa(e.target.value)} placeholder="Payee VPA" className="px-3 py-2 rounded bg-slate-950 border border-slate-800 font-mono" />
            <input value={qrPayeeName} onChange={(e) => setQrPayeeName(e.target.value)} placeholder="Payee Name" className="px-3 py-2 rounded bg-slate-950 border border-slate-800" />
            <input value={qrAmount} onChange={(e) => setQrAmount(e.target.value)} placeholder="Amount (INR)" className="px-3 py-2 rounded bg-slate-950 border border-slate-800 font-mono" />
            <input value={qrTpvAcc} onChange={(e) => setQrTpvAcc(e.target.value)} placeholder="TPV Account (optional)" className="px-3 py-2 rounded bg-slate-950 border border-slate-800 font-mono" />
            <input value={qrTpvIfsc} onChange={(e) => setQrTpvIfsc(e.target.value)} placeholder="TPV IFSC (optional)" className="px-3 py-2 rounded bg-slate-950 border border-slate-800 font-mono" />
            <button onClick={createQr} className="py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer">
              Generate Dynamic QR
            </button>
          </div>

          {qrResult && (
            <div className="p-4 rounded-lg bg-slate-950 border border-slate-800 flex flex-col sm:flex-row items-center gap-5">
              <img src={qrResult.qrImageUrl} alt="UPI QR" className="w-44 h-44 rounded-lg bg-white p-1" />
              <div className="space-y-2 text-xs min-w-0 flex-1">
                <div className="font-mono text-emerald-400">QR ID: {qrResult.id}</div>
                <div className="font-mono text-slate-400 break-all">{qrResult.upiUri}</div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <a
                    href={qrResult.qrImageUrl}
                    download={`${qrResult.id}.png`}
                    className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium"
                  >
                    Download PNG
                  </a>
                  <a
                    href={qrResult.hostedPayUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-medium"
                  >
                    Open MockPay Checkout <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {tab === 'KYC' && (
        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2 p-3 rounded bg-slate-950 border border-slate-800">
              <div className="font-semibold text-slate-200">PAN & Penny-Drop</div>
              <input value={panInput} onChange={(e) => setPanInput(e.target.value)} placeholder="PAN (e.g. ABCDE9999F)" className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-800 font-mono" />
              <input value={panName} onChange={(e) => setPanName(e.target.value)} placeholder="Name" className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-800" />
              <div className="flex gap-2">
                <input value={accInput} onChange={(e) => setAccInput(e.target.value)} placeholder="Account (..0000 closed)" className="flex-1 px-2.5 py-1.5 rounded bg-slate-900 border border-slate-800 font-mono" />
                <input value={ifscInput} onChange={(e) => setIfscInput(e.target.value)} placeholder="IFSC" className="w-32 px-2.5 py-1.5 rounded bg-slate-900 border border-slate-800 font-mono" />
              </div>
              <div className="flex gap-2">
                <button onClick={runPan} className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium cursor-pointer">Verify PAN</button>
                <button onClick={runPennyDrop} className="px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-medium cursor-pointer">Penny-Drop</button>
              </div>
            </div>

            <div className="space-y-2 p-3 rounded bg-slate-950 border border-slate-800">
              <div className="font-semibold text-slate-200">BBPS Bill Fetch & Pay</div>
              <select value={selectedBiller} onChange={(e) => setSelectedBiller(e.target.value)} className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-800 font-mono">
                {billers.map((b) => (
                  <option key={b.billerId} value={b.billerId}>{b.name} ({b.category})</option>
                ))}
              </select>
              <input value={consumerNo} onChange={(e) => setConsumerNo(e.target.value)} placeholder="Consumer No (..000 none, ..999 down, ..888 fail)" className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-800 font-mono" />
              <div className="flex gap-2">
                <button onClick={runBbpsFetch} className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium cursor-pointer">Fetch Bill</button>
                <button onClick={runBbpsPay} disabled={!fetchedBill} className="px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-medium cursor-pointer disabled:opacity-40">Pay Bill</button>
              </div>
            </div>
          </div>

          {kycOutput !== null && (
            <pre className="p-3 rounded bg-slate-950 border border-slate-800 font-mono text-[11px] text-emerald-300 overflow-auto">
              {JSON.stringify(kycOutput, null, 2)}
            </pre>
          )}
        </section>
      )}

      {tab === 'ESIGN' && (
        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <input value={signerName} onChange={(e) => setSignerName(e.target.value)} placeholder="Signer Name" className="px-3 py-2 rounded bg-slate-950 border border-slate-800" />
            <label className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium cursor-pointer">
              Upload PDF File
              <input type="file" accept="application/pdf" onChange={handlePdfUpload} className="hidden" />
            </label>
            <button onClick={createSamplePdfEsign} className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer">
              Use 1-Click Sample PDF
            </button>
          </div>
          {esignResult && (
            <div className="p-3 rounded bg-slate-950 border border-slate-800 flex items-center justify-between">
              <span className="font-mono text-emerald-400">eSign Request: {esignResult.id}</span>
              <a
                href={esignResult.hostedEsignUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-medium"
              >
                Open Hosted eSign UI <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
