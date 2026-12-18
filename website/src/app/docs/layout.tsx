import React from 'react';
import { DocsLayout } from 'fumadocs-ui/layouts/docs';
import { source } from '@/lib/source';
import { TrestleMark } from '@/components/brand/TrestleMark';

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <DocsLayout
      tree={source.pageTree}
      nav={{
        title: (
          <span className="inline-flex items-center gap-2.5 font-display font-bold tracking-tight">
            <TrestleMark size={20} />
            <span className="h-4 w-px bg-white/20" aria-hidden="true" />
            <span>trestle</span>
            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-emerald-400">
              docs
            </span>
          </span>
        ),
      }}
      githubUrl="https://github.com/SGcpu/Trestle"
      sidebar={{
        collapsible: true,
      }}
    >
      {children}
    </DocsLayout>
  );
}
