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
          <span className="inline-flex items-center gap-2 font-display font-bold tracking-tight">
            <TrestleMark size={20} />
            <span>trestle</span>
          </span>
        ),
      }}
      githubUrl="https://github.com/SGcpu/Trestle"
    >
      {children}
    </DocsLayout>
  );
}
