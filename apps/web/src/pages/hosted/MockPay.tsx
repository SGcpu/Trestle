import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import jsQR from 'jsqr';
import { QrCode, Upload, CheckCircle2, Smartphone, ShieldAlert } from 'lucide-react';
import { apiFetch } from '../../api';

interface QrRecord {
  id: string;
  qrType: 'DYNAMIC' | 'STATIC';
  status: string;
  merchantRefId: string;
  payeeVpa: string;
  payeeName: string;
  amount: string | null;
  note: string | null;
  mcc: string;
  upiUri: string;
  tpvAccountNumber: string | null;
  tpvIfsc: string | null;
}

export function MockPayScanner() {
  const navigate = useNavigate();
  const [decodedText, setDecodedText] = useState('');
  const [parsed, setParsed] = useState<{ validNpci: boolean; params: Record<string, string> } | null>(null);
  const [matchedQrId, setMatchedQrId] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  async function processDecodedPayload(text: string) {
    setDecodedText(text);
    setScanError(null);
    setParsed(null);
    setMatchedQrId(null);

    const lanMatch = text.match(/\/sim\/upi\/pay\/(qr_[a-zA-Z0-9]+)/);
    if (lanMatch) {
      setMatchedQrId(lanMatch[1]);
      return;
    }

    if (text.startsWith('upi://pay?')) {
      const res = await apiFetch<{ validNpci: boolean; params: Record<string, string> }>(
        '/api/v2/sim/upi/parse-uri',
        { method: 'POST', body: JSON.stringify({ uri: text }) },
      );
      setParsed(res);

      // Try matching against workspace QRs by merchantRefId (tr) or upiUri
      const listRes = await apiFetch<{ qrs: QrRecord[] }>('/api/v2/payments/qr');
      const found = listRes.qrs.find(
        (q) => q.upiUri === text || (res.params.tr && q.merchantRefId === res.params.tr),
      );
      if (found) setMatchedQrId(found.id);
    } else {
      setScanError('QR payload is neither a upi://pay URI nor an OpenSetu LAN_WEB_SCAN URL.');
    }
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(imageData.data, imageData.width, imageData.height);
      if (!code) {
        setScanError('Could not detect a valid QR code in this image.');
        return;
      }
      processDecodedPayload(code.data);
    };
    img.src = URL.createObjectURL(file);
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">MockPay Virtual UPI Scanner</h1>
        <p className="text-sm text-slate-400 mt-1">
          Drop or upload any generated UPI QR PNG to decode client-side with <code className="text-emerald-400">jsQR</code>, validate NPCI parameters, and launch MockPay checkout.
        </p>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
        <label className="flex flex-col items-center justify-center gap-2 p-8 rounded-xl border-2 border-dashed border-slate-700 hover:border-emerald-500/60 bg-slate-950/60 cursor-pointer transition">
          <Upload className="w-7 h-7 text-emerald-400" />
          <span className="text-sm font-medium text-slate-200">Upload QR PNG / Image</span>
          <span className="text-xs text-slate-500">Decoded 100% locally in-browser via jsQR</span>
          <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
        </label>

        <div className="space-y-1.5">
          <label className="block text-xs text-slate-400">Or paste raw upi://pay URI / LAN URL</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={decodedText}
              onChange={(e) => setDecodedText(e.target.value)}
              placeholder="upi://pay?pa=merchant@openupi&pn=..."
              className="flex-1 px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono"
            />
            <button
              onClick={() => processDecodedPayload(decodedText)}
              className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium cursor-pointer"
            >
              Parse
            </button>
          </div>
        </div>

        {scanError && <div className="text-xs text-rose-400">{scanError}</div>}

        {parsed && (
          <div className="p-4 rounded-lg bg-slate-950 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200">Decoded NPCI Parameters</span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium ${
                  parsed.validNpci
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-rose-500/15 text-rose-300'
                }`}
              >
                <CheckCircle2 className="w-3 h-3" /> {parsed.validNpci ? 'NPCI Spec Valid' : 'Invalid NPCI URI'}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs font-mono">
              {Object.entries(parsed.params).map(([k, v]) => (
                <div key={k} className="p-2 rounded bg-slate-900 border border-slate-800">
                  <div className="text-[10px] text-slate-500">{k}</div>
                  <div className="text-slate-200 truncate">{v}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {matchedQrId && (
          <button
            onClick={() => navigate(`/sim/upi/pay/${matchedQrId}`)}
            className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Smartphone className="w-4 h-4" /> Open in MockPay Checkout ({matchedQrId})
          </button>
        )}
      </div>
    </div>
  );
}

export function MockPayCheckout() {
  const { id } = useParams<{ id: string }>();
  const [qr, setQr] = useState<QrRecord | null>(null);
  const [amount, setAmount] = useState('');
  const [payerProfile, setPayerProfile] = useState<'MATCH_TPV' | 'MISMATCH_TPV' | 'CUSTOM'>('MATCH_TPV');
  const [payerVpa, setPayerVpa] = useState('9876543210@openaa');
  const [payerAcc, setPayerAcc] = useState('');
  const [payerIfsc, setPayerIfsc] = useState('');
  const [pin, setPin] = useState('1234');
  const [result, setResult] = useState<{ status: string; rrn?: string; failureCode?: string; message?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadQr() {
    if (!id) return;
    const res = await apiFetch<{ qr: QrRecord }>(`/api/v2/payments/qr/${id}`);
    setQr(res.qr);
    if (res.qr.amount) setAmount(res.qr.amount);
    if (res.qr.tpvAccountNumber && res.qr.tpvIfsc) {
      setPayerAcc(res.qr.tpvAccountNumber);
      setPayerIfsc(res.qr.tpvIfsc);
    } else {
      setPayerAcc('123456789012');
      setPayerIfsc('HDFC0000001');
    }
  }

  useEffect(() => {
    loadQr();
  }, [id]);

  function switchPayerProfile(mode: 'MATCH_TPV' | 'MISMATCH_TPV') {
    setPayerProfile(mode);
    if (mode === 'MATCH_TPV' && qr?.tpvAccountNumber && qr?.tpvIfsc) {
      setPayerAcc(qr.tpvAccountNumber);
      setPayerIfsc(qr.tpvIfsc);
    } else {
      setPayerAcc('999900001111');
      setPayerIfsc('SBIN0000001');
    }
  }

  async function triggerPay(outcome: 'SUCCESS' | 'U30' | 'ZM' | 'BT' | 'Z6', delaySeconds = 0) {
    if (!qr) return;
    setError(null);
    setResult(null);
    try {
      const res = await apiFetch<{
        payment: { status: string; rrn?: string; failureCode?: string; failureReason?: string };
      }>('/api/v2/sim/upi/pay', {
        method: 'POST',
        body: JSON.stringify({
          qrId: qr.id,
          amount: qr.qrType === 'STATIC' ? amount : undefined,
          payerVpa,
          payerAccountNumber: payerAcc || undefined,
          payerIfsc: payerIfsc || undefined,
          outcome,
          delaySeconds,
        }),
      });
      setResult({
        status: res.payment.status,
        rrn: res.payment.rrn,
        failureCode: res.payment.failureCode,
        message: res.payment.failureReason,
      });
      await loadQr();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  if (!qr) {
    return <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center text-sm">Loading MockPay...</div>;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl overflow-hidden">
        <div className="bg-gradient-to-r from-indigo-600/25 to-emerald-600/20 border-b border-slate-800 p-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <QrCode className="w-5 h-5 text-emerald-400" />
            <div>
              <div className="text-sm font-bold">MockPay UPI</div>
              <div className="text-[11px] text-slate-400">Virtual NPCI Payer App</div>
            </div>
          </div>
          <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-emerald-300">
            {qr.status}
          </span>
        </div>

        <div className="p-5 space-y-4">
          <div className="text-center py-2 space-y-1">
            <div className="text-xs text-slate-400">Paying to</div>
            <div className="text-lg font-bold">{qr.payeeName}</div>
            <div className="text-xs font-mono text-slate-400">{qr.payeeVpa}</div>
            {qr.qrType === 'DYNAMIC' ? (
              <div className="text-3xl font-bold font-mono text-emerald-400 pt-1">₹{qr.amount}</div>
            ) : (
              <div className="pt-2">
                <input
                  type="text"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Enter INR amount (e.g. 250.00)"
                  className="w-48 text-center px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-lg font-mono text-emerald-400"
                />
              </div>
            )}
          </div>

          {qr.tpvAccountNumber && (
            <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                <ShieldAlert className="w-4 h-4" /> TPV Enabled ({qr.tpvAccountNumber} · {qr.tpvIfsc})
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => switchPayerProfile('MATCH_TPV')}
                  className={`py-1.5 px-2 rounded border text-[11px] cursor-pointer ${
                    payerProfile === 'MATCH_TPV'
                      ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200'
                      : 'bg-slate-950 border-slate-800 text-slate-400'
                  }`}
                >
                  Use Matching Bank
                </button>
                <button
                  type="button"
                  onClick={() => switchPayerProfile('MISMATCH_TPV')}
                  className={`py-1.5 px-2 rounded border text-[11px] cursor-pointer ${
                    payerProfile === 'MISMATCH_TPV'
                      ? 'bg-rose-500/20 border-rose-500/50 text-rose-200'
                      : 'bg-slate-950 border-slate-800 text-slate-400'
                  }`}
                >
                  Use Wrong Bank (TPV_ERROR)
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <label className="block text-slate-400 mb-1">Payer VPA</label>
              <input
                type="text"
                value={payerVpa}
                onChange={(e) => setPayerVpa(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Dummy UPI PIN</label>
              <input
                type="password"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 font-mono"
              />
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <button
              onClick={() => triggerPay('SUCCESS', 0)}
              className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
            >
              Pay Now (Instant SUCCESS)
            </button>
            <div className="grid grid-cols-3 gap-1.5 text-[11px]">
              <button
                onClick={() => triggerPay('SUCCESS', 3)}
                className="py-1.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 cursor-pointer"
              >
                Delay 3s
              </button>
              <button
                onClick={() => triggerPay('U30')}
                className="py-1.5 rounded bg-rose-500/15 border border-rose-500/30 text-rose-300 cursor-pointer"
              >
                U30 (No Funds)
              </button>
              <button
                onClick={() => triggerPay('ZM')}
                className="py-1.5 rounded bg-rose-500/15 border border-rose-500/30 text-rose-300 cursor-pointer"
              >
                ZM (Bad PIN)
              </button>
              <button
                onClick={() => triggerPay('BT')}
                className="py-1.5 rounded bg-rose-500/15 border border-rose-500/30 text-rose-300 cursor-pointer"
              >
                BT (Timeout)
              </button>
              <button
                onClick={() => triggerPay('Z6')}
                className="py-1.5 rounded bg-rose-500/15 border border-rose-500/30 text-rose-300 cursor-pointer"
              >
                Z6 (Limit)
              </button>
            </div>
          </div>

          {error && <div className="p-2.5 rounded bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">{error}</div>}
          {result && (
            <div className={`p-3 rounded border text-xs font-mono ${
              result.status === 'PAID'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
            }`}>
              <div>Status: {result.status}</div>
              {result.rrn && <div>RRN: {result.rrn}</div>}
              {result.failureCode && <div>Failure: {result.failureCode} — {result.message}</div>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
