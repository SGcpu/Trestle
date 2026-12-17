'use client';

import React, { useState } from 'react';
import { Lock, Unlock, ShieldCheck, ArrowRight } from 'lucide-react';
import { Reveal } from '../motion/Reveal';

const PIPELINE_STEPS = [
  { step: '01', title: 'X25519 ECDH', detail: '44B SPKI DER keypair → 32B shared secret' },
  { step: '02', title: '32B Nonce XOR', detail: 'FIP ⊕ FIU → 20B HKDF Salt + 12B GCM IV' },
  { step: '03', title: 'HKDF-SHA256', detail: 'Derives 256-bit ephemeral symmetric key' },
  { step: '04', title: 'AES-256-GCM', detail: 'Ciphertext + trailing 16B authTag + Detached JWS' },
];

const PLAINTEXT_JSON = `{
  "fipId": "HDFC-FIP",
  "fiType": "DEPOSIT",
  "maskedAccNumber": "XXXX4821",
  "currentBalance": "248910.50",
  "currency": "INR"
}`;

const CIPHER_B64 = `eyJhbGciOiJSUzI1NiIsImI2NCI6ZmFsc2V9..
k8X9mP2vQ7zL4nR1wT6yB3cF5hJ8kM0pS3vX6zA9cE2gH5jK8mN1pQ4rT7uW0yZ
3bD6fH9jL2nP5rS8tV1xY4zB7dE0gH3jK6mN9pQ2sT5vW8yZ1aC4eF7hJ0kM3nP
6rS9tU2wX5yZ8bC1dE4fG7hI0jK3lM6nO9pQ2rS5tU8vW1xY4zA7bC0dE3fG6h==`;

export function CryptoVisualizerSection() {
  const [encrypted, setEncrypted] = useState(false);

  return (
    <section id="cryptography" className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6 lg:py-28 border-t border-[var(--trestle-border)]">
      <Reveal>
        <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
          <div className="max-w-2xl">
            <div className="font-mono text-xs font-medium uppercase tracking-wider text-emerald-400">
              ReBIT Rahasya Cryptography
            </div>
            <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[var(--trestle-text)] sm:text-4xl">
              Real X25519 ECDH &amp; Detached JWS—verified locally.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[var(--trestle-text-secondary)]">
              Toggle <code className="font-mono text-xs text-[var(--trestle-text)]">STRICT_REBIT</code> to test your decryption pipeline against authentic Sahamati/ReBIT ECDH + HKDF + AES-GCM before touching production.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-mono text-xs text-emerald-400">
            <ShieldCheck className="h-3.5 w-3.5" />
            Python cryptography Interop Verified
          </span>
        </div>
      </Reveal>

      {/* 4-Step Pipeline */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 mb-6">
        {PIPELINE_STEPS.map((item, idx) => (
          <div key={item.step} className="relative rounded-xl specular-card p-4">
            <div className="flex items-center justify-between font-mono text-xs">
              <span className="text-emerald-400 font-semibold">{item.step}</span>
              {idx < PIPELINE_STEPS.length - 1 && (
                <ArrowRight className="hidden lg:block h-3.5 w-3.5 text-[var(--trestle-text-muted)]" />
              )}
            </div>
            <div className="mt-2 font-display text-sm font-semibold text-[var(--trestle-text)]">
              {item.title}
            </div>
            <div className="mt-1 text-xs text-[var(--trestle-text-secondary)]">{item.detail}</div>
          </div>
        ))}
      </div>

      {/* Interactive Plaintext <-> Cipher Card */}
      <div className="rounded-2xl specular-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--trestle-border)] bg-[var(--trestle-elevated)]/60 px-5 py-3">
          <div className="flex items-center gap-2 font-mono text-xs text-[var(--trestle-text)]">
            {encrypted ? (
              <Lock className="h-3.5 w-3.5 text-amber-400" />
            ) : (
              <Unlock className="h-3.5 w-3.5 text-emerald-400" />
            )}
            <span>{encrypted ? 'Encrypted FIP Payload (AES-256-GCM + Detached JWS)' : 'Decrypted FIP JSON (HDFC-FIP)'}</span>
          </div>
          <button
            type="button"
            onClick={() => setEncrypted(!encrypted)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--trestle-border-strong)] bg-[var(--trestle-surface)] px-3 py-1.5 font-mono text-xs font-medium text-[var(--trestle-text)] hover:bg-[var(--trestle-elevated)] transition-colors cursor-pointer"
          >
            {encrypted ? 'Decrypt to Plaintext JSON' : 'Encrypt with X25519 + AES-GCM'}
          </button>
        </div>
        <pre className="overflow-x-auto p-5 font-mono text-xs leading-relaxed text-[var(--trestle-text)]">
          {encrypted ? CIPHER_B64 : PLAINTEXT_JSON}
        </pre>
      </div>
    </section>
  );
}
