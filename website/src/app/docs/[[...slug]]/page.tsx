import React from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DocsPage, DocsBody, DocsDescription, DocsTitle } from 'fumadocs-ui/page';
import { FileText } from 'lucide-react';
import { source } from '@/lib/source';
import { getMDXComponents } from '@/mdx-components';
import { CopyMarkdownButton } from '@/components/mdx/CopyMarkdownButton';
import { FigmaBox } from '@/components/ui/FigmaBox';

function getCategoryLabel(slug?: string[]): string {
  const first = slug?.[0]?.toLowerCase();
  if (first === 'rails') return 'SIMULATED RAIL';
  if (first === 'engineering') return 'ENGINEERING';
  if (first === 'integration') return 'INTEGRATION';
  if (first === 'quickstart') return 'QUICKSTART';
  return 'DOCUMENTATION';
}

export default async function Page(props: { params: Promise<{ slug?: string[] }> }) {
  const params = await props.params;
  const page = source.getPage(params.slug);
  if (!page) notFound();

  const MDXContent = page.data.body;
  const category = getCategoryLabel(params.slug);

  return (
    <DocsPage
      toc={page.data.toc}
      full={page.data.full}
      tableOfContentPopover={{
        enabled: true,
      }}
    >
      {/* Editorial Doc Page Header */}
      <div className="space-y-4">
        <div>
          <FigmaBox>{category}</FigmaBox>
        </div>

        <DocsTitle className="font-display tracking-[-0.03em] text-3xl sm:text-4xl font-bold">
          {page.data.title}
        </DocsTitle>

        {page.data.description && (
          <DocsDescription className="text-sm sm:text-base text-[var(--trestle-text-muted)] mb-0">
            {page.data.description}
          </DocsDescription>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <CopyMarkdownButton
            title={page.data.title}
            description={page.data.description}
            url={page.url}
          />
          <Link
            href="/llms.txt"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--trestle-border)] bg-[var(--trestle-surface)] px-2.5 py-1 font-mono text-[11px] text-[var(--trestle-text-secondary)] hover:border-emerald-500/40 hover:text-[var(--trestle-text)] transition-colors"
          >
            <FileText className="h-3 w-3 text-emerald-400" />
            <span>View /llms.txt</span>
          </Link>
        </div>

        <div
          aria-hidden="true"
          className="h-px w-full bg-gradient-to-r from-emerald-500/45 via-cyan-500/20 to-transparent"
        />
      </div>

      <DocsBody>
        <MDXContent components={getMDXComponents()} />
      </DocsBody>
    </DocsPage>
  );
}

export async function generateStaticParams() {
  return source.generateParams();
}

export async function generateMetadata(props: { params: Promise<{ slug?: string[] }> }) {
  const params = await props.params;
  const page = source.getPage(params.slug);
  if (!page) notFound();

  return {
    title: page.data.title,
    description: page.data.description,
  };
}
