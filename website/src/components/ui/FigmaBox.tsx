import React from 'react';

interface FigmaBoxProps {
  children: React.ReactNode;
  variant?: 'eyebrow' | 'headline';
  tone?: 'dark' | 'light';
  className?: string;
}

export function FigmaBox({
  children,
  variant = 'eyebrow',
  tone = 'dark',
  className = '',
}: FigmaBoxProps) {
  const isLight = tone === 'light';
  const borderClass = isLight
    ? 'border-emerald-700/60 bg-emerald-500/12 text-emerald-900'
    : 'border-[rgba(16,185,129,0.65)] bg-[rgba(16,185,129,0.10)]';

  const variantClass =
    variant === 'eyebrow'
      ? `px-2.5 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.14em] ${
          isLight ? 'text-emerald-900' : 'text-emerald-300'
        }`
      : 'px-2 py-0.5 inline-block';

  const handleClass = isLight
    ? 'border border-emerald-700 bg-white'
    : 'bg-white';

  return (
    <span
      className={`relative inline-flex items-center border ${borderClass} ${variantClass} ${className}`}
    >
      {/* 4 Figma 5x5px corner anchor handles */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -top-[3px] -left-[3px] h-[5px] w-[5px] ${handleClass}`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -top-[3px] -right-[3px] h-[5px] w-[5px] ${handleClass}`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -bottom-[3px] -left-[3px] h-[5px] w-[5px] ${handleClass}`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -bottom-[3px] -right-[3px] h-[5px] w-[5px] ${handleClass}`}
      />
      {children}
    </span>
  );
}
