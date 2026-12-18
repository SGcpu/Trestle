'use client';

import React from 'react';
import { motion, useReducedMotion } from 'motion/react';

interface RevealBlurProps {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}

export function RevealBlur({ children, delay = 0, className = '' }: RevealBlurProps) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, filter: 'blur(10px)', y: 18 }}
      whileInView={{ opacity: 1, filter: 'blur(0px)', y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.65, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
