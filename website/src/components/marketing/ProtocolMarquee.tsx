import React from 'react';

const PROTOCOLS = [
  'ReBIT AA v2.0',
  'X25519 ECDH',
  'RFC 7515 Detached JWS',
  'NPCI upi://pay QR',
  'UPI AutoPay',
  'Reverse Penny Drop',
  'Bharat Connect BBPS',
  'NPCI eNACH',
  'IMPS / NEFT / RTGS Payouts',
  'CIBIL-Style Bureau',
  'PGlite WASM',
  'HMAC-SHA256 Webhooks',
];

export function ProtocolMarquee() {
  return (
    <section
      aria-label="Supported FinTech protocols"
      className="border-y border-white/[0.08] bg-[#040405] py-4"
    >
      <div className="marquee-mask overflow-hidden">
        <div className="animate-marquee flex w-max items-center gap-3">
          {[...PROTOCOLS, ...PROTOCOLS].map((item, idx) => (
            <span
              key={`${item}-${idx}`}
              className="inline-flex shrink-0 items-center gap-2 rounded-full border border-white/10 bg-[#09090B] px-3.5 py-1.5 font-mono text-xs text-zinc-300 transition-colors hover:border-emerald-500/40 hover:text-emerald-300"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400/80" />
              {item}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
