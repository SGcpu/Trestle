import React from 'react';
import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, JetBrains_Mono, Instrument_Serif } from 'next/font/google';
import { RootProvider } from 'fumadocs-ui/provider';
import { MotionConfig } from 'motion/react';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-jakarta',
  weight: ['400', '500', '600', '700'],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  weight: ['400', '500', '600'],
});

const instrumentSerif = Instrument_Serif({
  subsets: ['latin'],
  variable: '--font-serif',
  weight: '400',
  style: ['normal', 'italic'],
});

export const metadata: Metadata = {
  metadataBase: new URL('https://sgcpu.github.io/Trestle'),
  title: {
    default: 'Trestle — Offline Indian FinTech Infrastructure Simulator',
    template: '%s | Trestle',
  },
  description:
    '100% offline, self-hosted Indian FinTech simulator for ReBIT Account Aggregator v2.0, NPCI UPI QR/Collect/AutoPay/Refunds, Reverse Penny Drop, KYC/DigiLocker/eSign, and Bharat Connect BBPS.',
  keywords: [
    'Trestle',
    'Indian FinTech',
    'Account Aggregator',
    'ReBIT v2.0',
    'UPI QR',
    'Reverse Penny Drop',
    'BBPS',
    'Bharat Connect',
    'Setu Sandbox',
    'X25519 ECDH',
  ],
  openGraph: {
    title: 'Trestle — Offline Indian FinTech Infrastructure Simulator',
    description:
      'Simulate Account Aggregator, UPI, Reverse Penny Drop, DigiLocker, eSign, and BBPS completely offline on localhost:4000.',
    type: 'website',
    images: [{ url: '/brand/trestle-logo.png', width: 512, height: 512, alt: 'Trestle' }],
  },
  twitter: {
    card: 'summary',
    title: 'Trestle — Offline Indian FinTech Infrastructure Simulator',
    description:
      '100% offline Indian FinTech simulator on localhost:4000 with X25519 crypto, signed webhooks, and 8 seeded Indian personas.',
    images: ['/brand/trestle-logo.png'],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`dark ${plusJakarta.variable} ${jetbrainsMono.variable} ${instrumentSerif.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] antialiased selection:bg-emerald-500/30 selection:text-emerald-200">
        <RootProvider
          theme={{ defaultTheme: 'dark' }}
          search={{
            options: {
              type: 'static',
              api: `${process.env.NEXT_PUBLIC_BASE_PATH || ''}/api/search`,
            },
          }}
        >
          <MotionConfig reducedMotion="user">{children}</MotionConfig>
        </RootProvider>
      </body>
    </html>
  );
}
