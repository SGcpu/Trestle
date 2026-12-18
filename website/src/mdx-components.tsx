import React from 'react';
import defaultMdxComponents from 'fumadocs-ui/mdx';
import type { MDXComponents } from 'mdx/types';
import { EndpointBadge } from './components/mdx/EndpointBadge';
import { MagicInputTable } from './components/mdx/MagicInputTable';
import { StateFlow } from './components/mdx/StateFlow';
import { DocsHubGrid } from './components/mdx/DocsHubGrid';

export function getMDXComponents(components?: MDXComponents): MDXComponents {
  return {
    ...defaultMdxComponents,
    EndpointBadge,
    MagicInputTable,
    StateFlow,
    DocsHubGrid,
    table: (props: React.TableHTMLAttributes<HTMLTableElement>) => (
      <div className="docs-table-scroll my-5 overflow-x-auto rounded-xl border border-[var(--trestle-border)] bg-[var(--trestle-surface)]">
        <table {...props} className={`my-0 w-full ${props.className ?? ''}`} />
      </div>
    ),
    ...components,
  };
}
