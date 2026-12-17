import defaultMdxComponents from 'fumadocs-ui/mdx';
import type { MDXComponents } from 'mdx/types';
import { EndpointBadge } from './components/mdx/EndpointBadge';
import { MagicInputTable } from './components/mdx/MagicInputTable';
import { StateFlow } from './components/mdx/StateFlow';

export function getMDXComponents(components?: MDXComponents): MDXComponents {
  return {
    ...defaultMdxComponents,
    EndpointBadge,
    MagicInputTable,
    StateFlow,
    ...components,
  };
}
