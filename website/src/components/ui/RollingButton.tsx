'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight } from 'lucide-react';

type RollingVariant = 'primary' | 'truss-pill' | 'outline' | 'light-dark' | 'ghost-link';

interface RollingButtonProps {
  label: string;
  href?: string;
  external?: boolean;
  onClick?: () => void;
  variant?: RollingVariant;
  icon?: 'arrow-right' | 'arrow-up-right' | 'none';
  className?: string;
  type?: 'button' | 'submit';
}

export function RollingButton({
  label,
  href,
  external = false,
  onClick,
  variant = 'primary',
  icon = 'arrow-right',
  className = '',
  type = 'button',
}: RollingButtonProps) {
  const baseStyles =
    'group relative inline-flex items-center justify-center gap-2.5 font-medium transition-colors duration-300 cursor-pointer select-none whitespace-nowrap';

  const variantStyles: Record<RollingVariant, string> = {
    primary:
      'rounded-full bg-[#10B981] px-5 py-3 text-sm font-semibold text-black hover:bg-[#34D399]',
    'truss-pill':
      'rounded-full border border-white/16 bg-[#0A0A0A] pl-5 pr-1.5 py-1.5 text-sm font-semibold text-white hover:border-emerald-500/50',
    outline:
      'rounded-full border border-white/15 bg-white/[0.03] px-5 py-3 text-sm font-medium text-white hover:border-[#10B981] hover:bg-[#10B981] hover:text-black',
    'light-dark':
      'rounded-full bg-[#111111] px-5 py-3 text-sm font-semibold text-white hover:bg-[#10B981] hover:text-black',
    'ghost-link':
      'text-xs font-mono font-medium text-emerald-400 hover:text-emerald-300',
  };

  const renderIcon = () => {
    if (variant === 'truss-pill') {
      return (
        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-truss-gradient text-black transition-transform duration-300 group-hover:scale-105">
          <ArrowUpRight className="h-4 w-4 stroke-[2.25]" />
        </span>
      );
    }
    if (icon === 'none') return null;
    if (icon === 'arrow-up-right') {
      return (
        <ArrowUpRight className="h-4 w-4 shrink-0 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
      );
    }
    return (
      <ArrowRight className="h-4 w-4 shrink-0 transition-transform duration-300 group-hover:translate-x-0.5" />
    );
  };

  const innerContent = (
    <>
      <span className="rolling-btn-track">
        <span className="rolling-btn-inner">
          <span>{label}</span>
          <span aria-hidden="true">{label}</span>
        </span>
      </span>
      {renderIcon()}
    </>
  );

  const combinedClass = `${baseStyles} ${variantStyles[variant]} ${className}`;

  if (href) {
    if (external) {
      return (
        <a href={href} target="_blank" rel="noreferrer" className={combinedClass}>
          {innerContent}
        </a>
      );
    }
    return (
      <Link href={href} className={combinedClass}>
        {innerContent}
      </Link>
    );
  }

  return (
    <button type={type} onClick={onClick} className={combinedClass}>
      {innerContent}
    </button>
  );
}
