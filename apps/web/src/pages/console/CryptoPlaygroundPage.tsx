import { useState } from 'react';
import { Key, Lock, Unlock, FileSignature } from 'lucide-react';
import { apiFetch } from '../../api';

interface KeyPairResult {
  publicKeySpkiB64: string;
  privateKeyPkcs8B64: string;
  rawPublicKeyB64: string;
  nonceB64: string;
}

export function CryptoPlaygroundPage() {
  // FIU & FIP keys
  const [fiuKeys, setFiuKeys] = useState<KeyPairResult | null>(null);
  const [fipPubB64, setFipPubB64] = useState('');
  const [fipNonceB64, setFipNonceB64] = useState('');
  const [encryptedFI, setEncryptedFI] = useState('');
  const [sessionIdInput, setSessionIdInput] = useState('');

  // Debug trace & decrypted output
  const [trace, setTrace] = useState<Record<string, string> | null>(null);
  const [decryptedJson, setDecryptedJson] = useState<string>('');
  const [cryptoError, setCryptoError] = useState<string | null>(null);

  // Detached JWS
  const [jwsBody, setJwsBody] = useState('{"consentHandle":"ch_demo_01","amount":"499.00"}');
  const [jwsSig, setJwsSig] = useState('');
  const [jwsResult, setJwsResult] = useState<string>('');

  async function generateFiuKeys() {
    const res = await apiFetch<KeyPairResult>('/api/v2/sim/crypto/keygen', { method: 'POST' });
    setFiuKeys(res);
  }

  async function loadFromSession() {
    setCryptoError(null);
    try {
      const s = await apiFetch<{
        KeyMaterial?: { DHPublicKey?: { KeyValue?: string }; Nonce?: string };
        encryptedFI?: string;
        cryptoDebugTrace?: Record<string, string>;
      }>(`/api/v2/sessions/${sessionIdInput.trim()}`);
      if (s.KeyMaterial?.DHPublicKey?.KeyValue) setFipPubB64(s.KeyMaterial.DHPublicKey.KeyValue);
      if (s.KeyMaterial?.Nonce) setFipNonceB64(s.KeyMaterial.Nonce);
      if (s.encryptedFI) setEncryptedFI(s.encryptedFI);
      if (s.cryptoDebugTrace) setTrace(s.cryptoDebugTrace);
    } catch (err) {
      setCryptoError((err as Error).message);
    }
  }

  async function runSampleRoundtrip() {
    setCryptoError(null);
    const fiu = fiuKeys || (await apiFetch<KeyPairResult>('/api/v2/sim/crypto/keygen', { method: 'POST' }));
    if (!fiuKeys) setFiuKeys(fiu);
    const fip = await apiFetch<KeyPairResult>('/api/v2/sim/crypto/keygen', { method: 'POST' });

    const enc = await apiFetch<{ encryptedBase64: string; trace: Record<string, string> }>(
      '/api/v2/sim/crypto/encrypt',
      {
        method: 'POST',
        body: JSON.stringify({
          plaintextJson: JSON.stringify({ fipId: 'HDFC-FIP', balance: '145000.00', currency: 'INR' }, null, 2),
          senderPrivateKeyPkcs8B64: fip.privateKeyPkcs8B64,
          recipientPublicKeyB64: fiu.publicKeySpkiB64,
          senderNonceB64: fip.nonceB64,
          recipientNonceB64: fiu.nonceB64,
        }),
      },
    );

    setFipPubB64(fip.publicKeySpkiB64);
    setFipNonceB64(fip.nonceB64);
    setEncryptedFI(enc.encryptedBase64);
    setTrace(enc.trace);

    const dec = await apiFetch<{ plaintext: string }>('/api/v2/sim/crypto/decrypt', {
      method: 'POST',
      body: JSON.stringify({
        encryptedBase64: enc.encryptedBase64,
        recipientPrivateKeyPkcs8B64: fiu.privateKeyPkcs8B64,
        senderPublicKeyB64: fip.publicKeySpkiB64,
        senderNonceB64: fip.nonceB64,
        recipientNonceB64: fiu.nonceB64,
      }),
    });
    setDecryptedJson(dec.plaintext);
  }

  async function handleDecrypt() {
    setCryptoError(null);
    if (!fiuKeys) {
      setCryptoError('Generate or provide FIU Private Key + Nonce first.');
      return;
    }
    try {
      const dec = await apiFetch<{ plaintext: string; parsed: unknown }>('/api/v2/sim/crypto/decrypt', {
        method: 'POST',
        body: JSON.stringify({
          encryptedBase64: encryptedFI.trim(),
          recipientPrivateKeyPkcs8B64: fiuKeys.privateKeyPkcs8B64,
          senderPublicKeyB64: fipPubB64.trim(),
          senderNonceB64: fipNonceB64.trim(),
          recipientNonceB64: fiuKeys.nonceB64,
        }),
      });
      setDecryptedJson(dec.parsed ? JSON.stringify(dec.parsed, null, 2) : dec.plaintext);
    } catch (err) {
      setCryptoError((err as Error).message);
    }
  }

  async function handleSignJws() {
    const res = await apiFetch<{ signature: string; header: unknown }>('/api/v2/sim/crypto/jws', {
      method: 'POST',
      body: JSON.stringify({ rawBody: jwsBody }),
    });
    setJwsSig(res.signature);
    setJwsResult(`Signed! Header: ${JSON.stringify(res.header)}`);
  }

  async function handleVerifyJws() {
    const res = await apiFetch<{ valid: boolean; reason?: string }>('/api/v2/sim/crypto/jws', {
      method: 'POST',
      body: JSON.stringify({ rawBody: jwsBody, jwsSignature: jwsSig }),
    });
    setJwsResult(res.valid ? 'VALID RS256 Detached JWS (b64: false)' : `INVALID: ${res.reason}`);
  }

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">ReBIT Crypto Playground</h1>
        <p className="text-xs text-[var(--text-secondary)] mt-1">
          Test X25519 ECDH + 32B Nonce XOR + HKDF-SHA256 + AES-256-GCM encryption and RFC 7515 Detached JWS (b64: false).
        </p>
      </div>

      {/* ECDH + AES-GCM Section */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold text-sm text-[var(--text-primary)]">
            <Key className="w-4 h-4 text-emerald-400" /> X25519 ECDH & AES-256-GCM Inspector
          </div>
          <div className="flex gap-2">
            <button
              onClick={generateFiuKeys}
              className="px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] cursor-pointer transition"
            >
              Generate FIU X25519 Keypair
            </button>
            <button
              onClick={runSampleRoundtrip}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer transition"
            >
              Run Sample Encrypt & Decrypt
            </button>
          </div>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={sessionIdInput}
            onChange={(e) => setSessionIdInput(e.target.value)}
            placeholder="Optional: Paste FI Session ID (fis_...) to load encryptedFI"
            className="flex-1 px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-emerald-500"
          />
          <button
            onClick={loadFromSession}
            className="px-3 py-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] cursor-pointer transition"
          >
            Load Session
          </button>
        </div>

        {fiuKeys && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
              <div className="text-[var(--text-muted)] mb-1">FIU Public Key (44-byte SPKI Base64)</div>
              <div className="font-mono text-emerald-400 break-all">{fiuKeys.publicKeySpkiB64}</div>
            </div>
            <div className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
              <div className="text-[var(--text-muted)] mb-1">FIU 32-Byte Nonce (Base64)</div>
              <div className="font-mono text-cyan-400 break-all">{fiuKeys.nonceB64}</div>
            </div>
          </div>
        )}

        {trace && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px] font-mono">
            <div className="p-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
              <div className="text-[var(--text-muted)]">sharedSecretSha256</div>
              <div className="text-amber-400 truncate">{trace.sharedSecretSha256}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
              <div className="text-[var(--text-muted)]">saltHex (20B)</div>
              <div className="text-emerald-400 truncate">{trace.saltHex}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
              <div className="text-[var(--text-muted)]">ivHex (12B)</div>
              <div className="text-cyan-400 truncate">{trace.ivHex}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
              <div className="text-[var(--text-muted)]">authTagHex (16B)</div>
              <div className="text-indigo-400 truncate">{trace.authTagHex}</div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
              <Lock className="w-3.5 h-3.5 text-amber-400" /> Encrypted FI Payload (Base64)
            </label>
            <textarea
              rows={5}
              value={encryptedFI}
              onChange={(e) => setEncryptedFI(e.target.value)}
              className="w-full p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-emerald-500"
            />
            <button
              onClick={handleDecrypt}
              className="px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] cursor-pointer transition"
            >
              Decrypt with FIU Private Key
            </button>
          </div>
          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
              <Unlock className="w-3.5 h-3.5 text-emerald-400" /> Decrypted Plaintext JSON
            </label>
            <textarea
              rows={5}
              readOnly
              value={decryptedJson}
              className="w-full p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono text-emerald-400 focus:outline-none"
            />
          </div>
        </div>
        {cryptoError && <div className="text-xs text-rose-400">{cryptoError}</div>}
      </section>

      {/* Detached JWS Section */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
        <div className="flex items-center gap-2 font-semibold text-sm text-[var(--text-primary)]">
          <FileSignature className="w-4 h-4 text-indigo-400" /> RFC 7515 Detached JWS (RS256, b64: false)
        </div>
        <textarea
          rows={3}
          value={jwsBody}
          onChange={(e) => setJwsBody(e.target.value)}
          className="w-full p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-emerald-500"
        />
        <input
          type="text"
          value={jwsSig}
          onChange={(e) => setJwsSig(e.target.value)}
          placeholder="x-jws-signature (header..signature)"
          className="w-full px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono text-amber-400 focus:outline-none focus:border-emerald-500"
        />
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleSignJws}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium cursor-pointer transition"
          >
            Sign Raw Body
          </button>
          <button
            onClick={handleVerifyJws}
            className="px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] cursor-pointer transition"
          >
            Verify Signature
          </button>
          {jwsResult && <span className="text-xs font-mono text-emerald-400">{jwsResult}</span>}
        </div>
      </section>
    </div>
  );
}
