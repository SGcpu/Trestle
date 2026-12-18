import React from 'react';

interface MacWindowCardProps {
  children: React.ReactNode;
  title?: string;
  live?: boolean;
  variant?: 'tinted' | 'neutral';
  rightSlot?: React.ReactNode;
  className?: string;
}

export function MacWindowCard({
  children,
  title = 'trestle://localhost:4000',
  live = false,
  variant = 'tinted',
  rightSlot,
  className = '',
}: MacWindowCardProps) {
  const bgClass = variant === 'tinted' ? 'bg-[#050C0A]' : 'bg-[#0A0A0A]';

  return (
    <div
      className={`rounded-2xl border border-white/10 ${bgClass} overflow-hidden shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06),0_20px_50px_-20px_rgba(0,0,0,0.85)] ${className}`}
    >
      {/* 34px macOS window chrome bar */}
      <div className="flex h-[34px] items-center justify-between border-b border-white/[0.06] bg-white/[0.02] px-3.5">
        <div className="flex items-center gap-[6px]" aria-hidden="true">
          <span className="h-[10px] w-[10px] rounded-full bg-[#FF5F56]" />
          <span className="h-[10px] w-[10px] rounded-full bg-[#FFBD2E]" />
          <span className="h-[10px] w-[10px] rounded-full bg-[#27C93F]" />
        </div>

        <span className="truncate px-2 font-mono text-[11px] text-zinc-400">
          {title}
        </span>

        <div className="flex min-w-[44px] items-center justify-end">
          {rightSlot ? (
            rightSlot
          ) : live ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] font-medium tracking-wider text-zinc-200">
              <span className="h-1.5 w-1.5 rounded-full bg-[#EF4444] animate-pulse" />
              LIVE
            </span>
          ) : (
            <span className="w-8" aria-hidden="true" />
          )}
        </div>
      </div>

      {children}
    </div>
  );
}
