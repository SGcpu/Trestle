import React from 'react';

interface TrestleMarkProps {
  size?: number;
  className?: string;
}

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || '';

export function TrestleMark({ size = 24, className = '' }: TrestleMarkProps) {
  return (
    <img
      src={`${BASE_PATH}/brand/trestle-logo.png`}
      alt="Trestle"
      width={size}
      height={size}
      className={`shrink-0 object-contain ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
