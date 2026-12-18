import React from 'react';
import { FigmaBox } from '@/components/ui/FigmaBox';
import { MacWindowCard } from '@/components/ui/MacWindowCard';
import { RollingButton } from '@/components/ui/RollingButton';
import { RevealBlur } from '@/components/motion/RevealBlur';

interface RailCardItem {
  id: string;
  windowTitle: string;
  title: string;
  badge: string;
  topics: string[];
  description: string;
  href: string;
  preview: string;
  variant: 'tinted' | 'neutral';
}

const RAIL_CARDS: RailCardItem[] = [
  {
    id: 'aa',
    windowTitle: 'rebit://aa-v2',
    title: 'Account Aggregator',
    badge: 'X25519 + JWS',
    topics: ['ReBIT v2.0', '8 FI Types', '11 FIPs'],
    description:
      'Full consent handle lifecycle, hosted OTP consent screen, X25519 ECDH forward-secret session encryption, and detached RS256 JWS signatures.',
    href: '/docs/rails/account-aggregator',
    variant: 'tinted',
    preview: `POST /api/v2/consents -> 201
vua: "9876543210@openaa"
status: "ACTIVE" | cipher: "AES-256-GCM"`,
  },
  {
    id: 'upi',
    windowTitle: 'npci://upi-autopay',
    title: 'UPI QR & AutoPay',
    badge: '0ms–10s CHAOS',
    topics: ['upi://pay QR', 'TPV Guard', 'Mandates'],
    description:
      'Dynamic & static QR codes, Collect intents, TPV bank-account enforcement, AutoPay recurring mandates, atomic QR locks, and instant 12-digit RRN refunds.',
    href: '/docs/rails/upi-payments',
    variant: 'neutral',
    preview: `POST /api/v2/payments/qr -> 201
rrn: "435190112233"
tpvVerified: true · status: "PAID"`,
  },
  {
    id: 'payouts',
    windowTitle: 'rails://payouts',
    title: 'Money-Out Payouts',
    badge: 'IMPS · NEFT · RTGS',
    topics: ['Idempotent', 'Beneficiary', 'UTR'],
    description:
      'Simulate IMPS, NEFT, and RTGS disbursements with deterministic UTR generation, beneficiary validation, insufficient-balance guards, and reversal webhooks.',
    href: '/docs/rails/payouts',
    variant: 'neutral',
    preview: `POST /api/v2/payouts -> 202
mode: "IMPS" | amount: "25000.00"
utr: "TRST435190884411"`,
  },
  {
    id: 'enach',
    windowTitle: 'npci://enach-umrn',
    title: 'NPCI eNACH',
    badge: '20-CHAR UMRN',
    topics: ['Mandates', 'Presentments', 'Bounces'],
    description:
      'Register eNACH mandates with 20-character UMRNs, run recurring debit presentments, and test ECS/ACH insufficient-funds bounce codes deterministically.',
    href: '/docs/rails/enach',
    variant: 'tinted',
    preview: `POST /api/v2/enach/mandates -> 201
umrn: "HDFC0000000000849201"
maxAmount: "50000.00" · "ACTIVE"`,
  },
  {
    id: 'kyc',
    windowTitle: 'verify://rpd-kyc',
    title: 'KYC, RPD & eSign',
    badge: '₹1 AUTO-REFUND',
    topics: ['PAN / IFSC', '₹1 RPD', 'DigiLocker'],
    description:
      'Verify PAN & IFSC, run ₹1 Reverse Penny Drop with automatic refund webhooks, pull mock DigiLocker Aadhaar/PAN XML, and complete Aadhaar eSign flows.',
    href: '/docs/rails/kyc-rpd-esign',
    variant: 'neutral',
    preview: `POST /api/v2/verify/rpd -> 201
ifsc: "HDFC0000019" · match: 1.00
refund: "₹1.00 PROCESSED"`,
  },
  {
    id: 'bureau',
    windowTitle: 'connect://bbps-bureau',
    title: 'Credit Bureau & BBPS',
    badge: '36M DPD + 10 BILLERS',
    topics: ['CIBIL-Style', 'BBPS', 'Fetch & Pay'],
    description:
      'Pull CIBIL-style credit reports with 36-month DPD payment strings and enquiries, plus Bharat Connect (BBPS) bill fetch & pay across 10 seeded billers.',
    href: '/docs/rails/credit-bureau',
    variant: 'tinted',
    preview: `GET /api/v2/bureau/report -> 200
score: 792 | dpd36m: "000000..."
bbps: "BESCOM · ₹2,410 PAID"`,
  },
];

export function RailsCatalogSection() {
  return (
    <section id="rails" className="bg-black py-20 sm:py-28">
      <div className="mx-auto max-w-[1160px] px-4 sm:px-6">
        <RevealBlur>
          <div className="max-w-2xl">
            <FigmaBox>SIMULATED RAILS</FigmaBox>
            <h2
              className="mt-5 font-display font-semibold tracking-[-0.025em] leading-[1.1] text-white"
              style={{ fontSize: 'clamp(1.85rem, 3.6vw, 3.15rem)' }}
            >
              Every Indian rail,{' '}
              <span className="font-serif-editorial text-emerald-300">wired</span>{' '}
              together.
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-[#9CA3AF] sm:text-base">
              Six core Indian FinTech infrastructure rails running on one local engine with
              shared personas, deterministic magic inputs, and signed webhooks.
            </p>
          </div>
        </RevealBlur>

        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {RAIL_CARDS.map((card, idx) => (
            <RevealBlur key={card.id} delay={idx * 0.05}>
              <MacWindowCard
                title={card.windowTitle}
                variant={card.variant}
                className="flex h-full flex-col transition-colors duration-300 hover:border-emerald-500/35"
              >
                <div className="flex flex-1 flex-col p-5">
                  {/* Mini dark code preview header */}
                  <div className="rounded-xl border border-white/[0.07] bg-black/75 p-3 font-mono text-[11px] leading-relaxed text-emerald-300/90">
                    <pre className="overflow-x-auto no-scrollbar whitespace-pre">
                      <code>{card.preview}</code>
                    </pre>
                  </div>

                  {/* Topic pills + high-contrast white badge */}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {card.topics.map((topic) => (
                        <span
                          key={topic}
                          className="rounded-full border border-white/12 px-2.5 py-0.5 font-mono text-[10px] text-zinc-300"
                        >
                          {topic}
                        </span>
                      ))}
                    </div>
                    <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-black">
                      {card.badge}
                    </span>
                  </div>

                  <h3 className="mt-4 font-display text-lg font-semibold text-white">
                    {card.title}
                  </h3>

                  <p className="mt-2 flex-1 text-sm leading-relaxed text-[#9CA3AF]">
                    {card.description}
                  </p>

                  <div className="mt-5 border-t border-white/[0.08] pt-4">
                    <RollingButton
                      label="Read Rail Docs"
                      href={card.href}
                      variant="ghost-link"
                    />
                  </div>
                </div>
              </MacWindowCard>
            </RevealBlur>
          ))}
        </div>
      </div>
    </section>
  );
}
