'use client';

import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Check, Copy, Terminal } from 'lucide-react';
import { SPRING_SNAPPY } from '../motion/constants';
import { Reveal } from '../motion/Reveal';

const SNIPPETS: Record<string, { label: string; code: string }> = {
  ts: {
    label: 'TypeScript',
    code: `import { OpenSetuClient } from './opensetu-client';

const client = new OpenSetuClient({
  baseUrl: 'http://localhost:4000',
  clientId: 'cli_opensetu_dev_01',
  clientSecret: 'sec_opensetu_dev_secret_01',
  productInstanceId: 'pi_opensetu_dev_01',
});

const consent = await client.createConsent({
  vua: '9876543210@openaa',
  fiTypes: ['DEPOSIT', 'MUTUAL_FUNDS'],
  purpose: { code: '101', text: 'Wealth Management' },
  dataRange: { from: '2025-12-01T00:00:00Z', to: '2026-12-17T00:00:00Z' },
});`,
  },
  py: {
    label: 'Python',
    code: `from opensetu_client import OpenSetuClient

client = OpenSetuClient(base_url="http://localhost:4000")

rpd = client.initiate_reverse_penny_drop(expected_name="Aarav Deshmukh")
print("Open checkout:", rpd["hostedUrl"])`,
  },
  curl: {
    label: 'cURL',
    code: `curl -X POST http://localhost:4000/api/v2/payments/qr \\
  -H "Content-Type: application/json" \\
  -H "x-client-id: cli_opensetu_dev_01" \\
  -H "x-client-secret: sec_opensetu_dev_secret_01" \\
  -H "x-product-instance-id: pi_opensetu_dev_01" \\
  -d '{"payeeVpa":"merchant@openupi","payeeName":"Trestle Store","amount":"499.00"}'`,
  },
  postman: {
    label: 'Postman / Bruno',
    code: `# Auto-Chaining Collections & OpenAPI 3.1
GET http://localhost:4000/openapi.json
GET http://localhost:4000/api/v2/export/postman
GET http://localhost:4000/api/v2/export/bruno

# Setu Drop-In Compatibility Aliases
POST http://localhost:4000/consents
POST http://localhost:4000/sessions
POST http://localhost:4000/api/verify/pan
POST http://localhost:4000/api/verify/ban/reverse`,
  },
  env: {
    label: '.env',
    code: `OPENSETU_BASE_URL=http://localhost:4000
OPENSETU_CLIENT_ID=cli_opensetu_dev_01
OPENSETU_CLIENT_SECRET=sec_opensetu_dev_secret_01
OPENSETU_PRODUCT_INSTANCE_ID=pi_opensetu_dev_01
OPENSETU_WEBHOOK_SECRET=whsec_opensetu_dev_01`,
  },
};

export function ConnectIn60sSection() {
  const [tab, setTab] = useState<string>('ts');
  const [copied, setCopied] = useState(false);

  const current = SNIPPETS[tab];

  function handleCopy() {
    navigator.clipboard.writeText(current.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6 lg:py-28 border-t border-[var(--trestle-border)]">
      <Reveal>
        <div className="max-w-2xl mb-10">
          <div className="font-mono text-xs font-medium uppercase tracking-wider text-emerald-400">
            Drop-In Integration
          </div>
          <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[var(--trestle-text)] sm:text-4xl">
            Connect any app in 60 seconds.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[var(--trestle-text-secondary)]">
            Includes drop-in compatibility aliases for Setu-style AA &amp; Data Gateway routes—test locally and swap to production providers with a single <code className="font-mono text-xs text-[var(--trestle-text)]">BASE_URL</code> change.
          </p>
        </div>
      </Reveal>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Simulated Boot Terminal */}
        <div className="lg:col-span-5 rounded-2xl specular-card overflow-hidden flex flex-col">
          <div className="flex items-center gap-2 border-b border-[var(--trestle-border)] bg-[var(--trestle-elevated)]/60 px-4 py-2.5 font-mono text-xs text-[var(--trestle-text-secondary)]">
            <Terminal className="h-3.5 w-3.5 text-emerald-400" />
            <span>trestle-boot &mdash; zsh</span>
          </div>
          <pre className="flex-1 overflow-x-auto p-4 font-mono text-[11px] leading-relaxed text-[var(--trestle-text-secondary)]">
{`$ git clone https://github.com/SGcpu/Trestle.git
$ cd Trestle && npm install && npm run dev

==============================================================
  Trestle — Offline Indian FinTech Infrastructure Simulator
==============================================================
  Local Console : http://localhost:4000
  JWKS Endpoint : http://localhost:4000/.well-known/jwks.json
  Health Check  : http://localhost:4000/health
--------------------------------------------------------------
  Default Workspace : dev_sandbox_01
  Client ID         : cli_opensetu_dev_01
  Product Inst ID   : pi_opensetu_dev_01
==============================================================`}
          </pre>
        </div>

        {/* Right: Tabbed SDK & Integration Snippets */}
        <div className="lg:col-span-7 rounded-2xl specular-card overflow-hidden flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--trestle-border)] bg-[var(--trestle-elevated)]/60 px-4 py-2">
            <div className="flex flex-wrap gap-1">
              {Object.entries(SNIPPETS).map(([key, item]) => {
                const isActive = key === tab;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setTab(key)}
                    className={`relative rounded-md px-2.5 py-1 font-mono text-xs cursor-pointer transition-colors ${
                      isActive ? 'text-[var(--trestle-text)]' : 'text-[var(--trestle-text-muted)] hover:text-[var(--trestle-text)]'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="connect-tab-pill"
                        transition={SPRING_SNAPPY}
                        className="absolute inset-0 rounded-md border border-[var(--trestle-border-strong)] bg-[var(--trestle-surface)]"
                      />
                    )}
                    <span className="relative z-10">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--trestle-border)] bg-[var(--trestle-surface)] px-2.5 py-1 font-mono text-[11px] text-[var(--trestle-text-secondary)] hover:text-[var(--trestle-text)] cursor-pointer"
            >
              {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre className="flex-1 overflow-x-auto p-4 font-mono text-xs leading-relaxed text-[var(--trestle-text)]">
            {current.code}
          </pre>
        </div>
      </div>
    </section>
  );
}
