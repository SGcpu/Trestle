'use client';

import React from 'react';
import { motion } from 'motion/react';
import { EASE_TRUSS, VIEWPORT_ONCE } from './constants';

interface RevealProps {
  children: React.ReactNode;
  delay?: number;
  y?: number;
  className?: string;
}

export function Reveal({ children, delay = 0, y = 14, className = '' }: RevealProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={VIEWPORT_ONCE}
      transition={{ duration: 0.45, delay, ease: EASE_TRUSS }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
