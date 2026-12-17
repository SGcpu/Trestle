import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { FileCheck2, Download, ShieldCheck, ArrowLeft } from 'lucide-react';
import { apiFetch, getActiveProjectId } from '../../api';

interface ESignReq {
  id: string;
  status: string;
  signerName: string;
  signerEmail: string | null;
  documentSha256: string;
  auditCertificateId: string | null;
  redirectUrl: string | null;
}

export function ESignFlow() {
  const { id } = useParams<{ id: string }>();
  const [reqData, setReqData] = useState<ESignReq | null>(null);
  const [vidToken, setVidToken] = useState('SIM-VID-0001');
  const [otp, setOtp] = useState('123456');
  const [agreed, setAgreed] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadReq() {
    if (!id) return;
    try {
      const res = await apiFetch<{ request: ESignReq }>(`/api/v2/esign/requests/${id}`);
      setReqData(res.request);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    loadReq();
  }, [id]);

  async function handleSign() {
    if (!id) return;
    if (!agreed) {
      setError('Please accept the simulated Aadhaar eSign consent.');
      return;
    }
    setError(null);
    try {
      await apiFetch(`/api/v2/sim/esign/${id}/complete`, {
        method: 'POST',
        body: JSON.stringify({ action: 'SIGN', vidToken, otp }),
      });
      await loadReq();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  if (!reqData) {
    return <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center text-sm">{error || 'Loading eSign...'}</div>;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 lg:p-8 flex flex-col items-center justify-center">
      <div className="w-full max-w-4xl mb-2 flex items-center justify-between text-[11px] text-slate-400">
        <span className="font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
          Trestle Simulator Sandbox
        </span>
        <Link to="/" className="inline-flex items-center gap-1 hover:text-slate-100">
          <ArrowLeft className="w-3 h-3" /> Return to OpenBridge
        </Link>
      </div>
      <div className="w-full max-w-4xl rounded-2xl border border-slate-800 bg-slate-900 overflow-hidden grid grid-cols-1 lg:grid-cols-2">
        {/* PDF Preview */}
        <div className="bg-slate-950 border-b lg:border-b-0 lg:border-r border-slate-800 p-4 flex flex-col">
          <div className="text-xs font-semibold text-slate-300 mb-2">Source PDF Preview</div>
          <iframe
            title="Source PDF"
            src={`/api/v2/esign/requests/${reqData.id}/source-pdf?workspaceId=${encodeURIComponent(getActiveProjectId())}`}
            className="w-full flex-1 min-h-[340px] rounded border border-slate-800 bg-white"
          />
        </div>

        {/* eSign Controls */}
        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-sm">
              <FileCheck2 className="w-5 h-5 text-emerald-400" /> Mock Aadhaar eSign
            </div>
            <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-emerald-300">
              {reqData.status}
            </span>
          </div>

          <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs space-y-1">
            <div><span className="text-slate-400">Signer:</span> {reqData.signerName}</div>
            <div className="font-mono text-[11px] text-slate-400 break-all">SHA-256: {reqData.documentSha256}</div>
          </div>

          {reqData.status === 'INITIATED' ? (
            <>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Sandbox VID Token</label>
                <input
                  type="text"
                  value={vidToken}
                  onChange={(e) => setVidToken(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Sandbox OTP (use 123456)</label>
                <input
                  type="text"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="accent-emerald-500" />
                I consent to stamp the Trestle Simulated eSign Audit Certificate page.
              </label>
              <button
                onClick={handleSign}
                className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
              >
                Verify OTP & Sign PDF
              </button>
            </>
          ) : (
            <div className="space-y-3">
              <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Signed! Audit Certificate ID: <code className="font-mono">{reqData.auditCertificateId}</code></span>
              </div>
              <a
                href={`/api/v2/esign/requests/${reqData.id}/signed-pdf?workspaceId=${encodeURIComponent(getActiveProjectId())}`}
                className="w-full py-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" /> Download Signed PDF
              </a>
            </div>
          )}

          {error && <div className="text-xs text-rose-400">{error}</div>}
        </div>
      </div>
    </div>
  );
}
