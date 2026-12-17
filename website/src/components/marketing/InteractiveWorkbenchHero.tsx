'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Play, CheckCircle2, TerminalSquare } from 'lucide-react';
import { WORKBENCH_SCENARIOS } from '@/lib/trestle-data';
import { SPRING_SNAPPY, EASE_TRUSS } from '../motion/constants';

export function InteractiveWorkbenchHero() {
  const [activeId, setActiveId] = useState<string>(WORKBENCH_SCENARIOS[0].id);
  const [simStep, setSimStep] = useState<number>(3);
  const [running, setRunning] = useState(false);

  const active = WORKBENCH_SCENARIOS.find((s) => s.id === activeId) || WORKBENCH_SCENARIOS[0];

  function handleSelectTab(id: string) {
    setActiveId(id);
    setSimStep(3);
    setRunning(false);
  }

  function handleSimulate() {
    if (running) return;
    setRunning(true);
    setSimStep(0);
    setTimeout(() => setSimStep(1), 280);
    setTimeout(() => setSimStep(2), 620);
    setTimeout(() => {
      setSimStep(3);
      setRunning(false);
    }, 980);
  }

  return (
    <section className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6 lg:py-16">
      <div className="rounded-2xl specular-card overflow-hidden">
        {/* Window Chrome Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--trestle-border)] bg-[var(--trestle-elevated)]/70 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--trestle-border-strong)]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--trestle-border-strong)]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--trestle-border-strong)]" />
            </div>
            <div className="flex items-center gap-1.5 font-mono text-xs text-[var(--trestle-text-secondary)]">
              <TerminalSquare className="h-3.5 w-3.5 text-emerald-400" />
              <span>trestle-workbench &mdash; dev_sandbox_01</span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSimulate}
            disabled={running}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 font-mono text-xs font-medium text-emerald-400 hover:bg-emerald-500/20 transition-colors cursor-pointer disabled:opacity-60"
          >
            <Play className="h-3 w-3" />
            {running ? 'Simulating...' : 'Simulate Flow'}
          </button>
        </div>

        {/* 4 Sliding LayoutId Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--trestle-border)] bg-[var(--trestle-bg)]/60 px-4 py-2.5">
          {WORKBENCH_SCENARIOS.map((tab) => {
            const isActive = tab.id === activeId;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectTab(tab.id)}
                className={`relative rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  isActive ? 'text-[var(--trestle-text)]' : 'text-[var(--trestle-text-secondary)] hover:text-[var(--trestle-text)]'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="workbench-tab-pill"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 rounded-lg border border-[var(--trestle-border-strong)] bg-[var(--trestle-elevated)]"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Workbench Split Body */}
        <AnimatePresence mode="wait">
          <motion.div
            key={active.id}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.22, ease: EASE_TRUSS }}
            className="grid grid-cols-1 lg:grid-cols-12"
          >
            {/* Left: State Timeline & Staggered Logs */}
            <div className="lg:col-span-6 border-b lg:border-b-0 lg:border-r border-[var(--trestle-border)] p-5 space-y-5">
              <div>
                <div className="text-xs font-medium text-[var(--trestle-text-muted)]">WORKFLOW TRACE</div>
                <div className="mt-1 text-sm font-medium text-[var(--trestle-text)]">{active.subtitle}</div>
              </div>

              {/* Horizontal State Machine Timeline */}
              <div className="flex flex-wrap items-center gap-2">
                {active.timeline.map((state, idx) => {
                  const done = idx <= simStep;
                  return (
                    <React.Fragment key={state}>
                      <span
                        className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[11px] font-medium transition-colors ${
                          done
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                            : 'border-[var(--trestle-border)] bg-[var(--trestle-bg)] text-[var(--trestle-text-muted)]'
                        }`}
                      >
                        {done && <CheckCircle2 className="h-3 w-3" />}
                        {state}
                      </span>
                      {idx < active.timeline.length - 1 && (
                        <span className="font-mono text-xs text-[var(--trestle-text-muted)]">&rarr;</span>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>

              {/* Staggered Request Steps */}
              <div className="space-y-2.5">
                {active.steps.map((step, idx) => {
                  const visible = idx <= simStep;
                  return (
                    <div
                      key={step.label}
                      className={`rounded-lg border p-3 transition-all duration-200 ${
                        visible
                          ? 'border-[var(--trestle-border)] bg-[var(--trestle-bg)] opacity-100'
                          : 'border-[var(--trestle-border)]/40 bg-[var(--trestle-bg)]/40 opacity-35'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tabular-nums">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="rounded bg-[var(--trestle-elevated)] px-1.5 py-0.5 text-[10px] font-semibold text-emerald-400">
                            {step.method}
                          </span>
                          <span className="truncate text-[var(--trestle-text)]">{step.path}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-emerald-400">{step.status}</span>
                          <span className="text-[var(--trestle-text-muted)]">{step.latency}</span>
                        </div>
                      </div>
                      <div className="mt-1.5 text-xs text-[var(--trestle-text-secondary)]">{step.detail}</div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right: Real JSON Payload */}
            <div className="lg:col-span-6 bg-[var(--trestle-bg)]/70 p-5 flex flex-col">
              <div className="flex items-center justify-between border-b border-[var(--trestle-border)] pb-2.5 mb-3">
                <span className="font-mono text-xs font-medium text-[var(--trestle-text-secondary)]">
                  {active.payloadTitle}
                </span>
                <span className="font-mono text-[10px] text-emerald-400">application/json</span>
              </div>
              <pre className="flex-1 overflow-x-auto font-mono text-xs leading-relaxed text-[var(--trestle-text)] tabular-nums">
                {active.payloadJson}
              </pre>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}
