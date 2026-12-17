'use client';

import React from 'react';
import { motion } from 'motion/react';

interface DataPacketBeamProps {
  d: string;
  active?: boolean;
  delay?: number;
  duration?: number;
  strokeColor?: string;
}

export function DataPacketBeam({
  d,
  active = false,
  delay = 0,
  duration = 2.6,
  strokeColor = '#10b981',
}: DataPacketBeamProps) {
  return (
    <>
      <path
        d={d}
        fill="none"
        stroke={active ? 'rgba(16, 185, 129, 0.45)' : 'rgba(148, 163, 184, 0.18)'}
        strokeWidth={active ? 1.75 : 1.25}
        className="transition-colors duration-200"
      />
      <motion.path
        d={d}
        fill="none"
        stroke={strokeColor}
        strokeWidth={active ? 2.4 : 1.8}
        strokeLinecap="round"
        strokeDasharray="18 140"
        initial={{ strokeDashoffset: 158 }}
        animate={{ strokeDashoffset: 0 }}
        transition={{
          duration,
          delay,
          repeat: Infinity,
          ease: 'linear',
        }}
        style={{ opacity: active ? 1 : 0.7 }}
      />
    </>
  );
}
