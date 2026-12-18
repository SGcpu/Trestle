import React from 'react';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { MacWindowCard } from '@/components/ui/MacWindowCard';

const HUB_CARDS = [
  {
    title: '60-Second Quickstart',
    windowTitle: 'trestle://quickstart',
    badge: 'START HERE',
    description: 'Boot localhost:4000 with PGlite WASM, zero Docker, and default dev_sandbox_01 keys.',
    href: '/docs/quickstart',
    variant: 'tinted' as const,
  },
  {
    title: 'Account Aggregator (ReBIT v2.0)',
    windowTitle: 'rebit://aa-v2',
    badge: 'X25519 + JWS',
    description: 'Consents, hosted OTP screen, 11 FIPs, 8 FI types, and forward-secret ECDH encryption.',
    href: '/docs/rails/account-aggregator',
    variant: 'neutral' as const,
  },
  {
    title: 'UPI QR, Collect & AutoPay',
    windowTitle: 'npci://upi-autopay',
    badge: 'TPV + RRN',
    description: 'Dynamic/static QR PNGs, TPV enforcement, AutoPay mandates, and partial BIGINT refunds.',
    href: '/docs/rails/upi-payments',
    variant: 'neutral' as const,
  },
  {
    title: 'Magic Inputs & Chaos Testing',
    windowTitle: 'sim://magic-inputs',
    badge: 'DETERMINISTIC',
    description: 'Trigger U30, TPV_ERROR, PAN mismatches, 504 bank timeouts, and BBPS outages on demand.',
    href: '/docs/engineering/magic-inputs',
    variant: 'tinted' as const,
  },
];

export function DocsHubGrid() {
  return (
    <div className="not-prose my-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
      {HUB_CARDS.map((card) => (
        <Link key={card.href} href={card.href} className="group block">
          <MacWindowCard
            title={card.windowTitle}
            variant={card.variant}
            className="h-full transition-colors duration-200 group-hover:border-emerald-500/45"
          >
            <div className="p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-emerald-400">
                  {card.badge}
                </span>
                <ArrowUpRight className="h-4 w-4 text-zinc-400 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-emerald-400" />
              </div>
              <h3 className="mt-3 font-display text-base font-semibold text-white">
                {card.title}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                {card.description}
              </p>
            </div>
          </MacWindowCard>
        </Link>
      ))}
    </div>
  );
}
