import React from 'react';
import dynamic from 'next/dynamic';
import { HeroBentoSection } from '@/components/marketing/HeroBentoSection';
import { ProtocolMarquee } from '@/components/marketing/ProtocolMarquee';
import { RailsCatalogSection } from '@/components/marketing/RailsCatalogSection';

const AlabasterPersonaSheet = dynamic(() =>
  import('@/components/marketing/AlabasterPersonaSheet').then(
    (m) => m.AlabasterPersonaSheet,
  ),
);
const StickyProcessSection = dynamic(() =>
  import('@/components/marketing/StickyProcessSection').then(
    (m) => m.StickyProcessSection,
  ),
);
const ComparisonAndProofSection = dynamic(() =>
  import('@/components/marketing/ComparisonAndProofSection').then(
    (m) => m.ComparisonAndProofSection,
  ),
);
const ClosingCtaSection = dynamic(() =>
  import('@/components/marketing/ClosingCtaSection').then(
    (m) => m.ClosingCtaSection,
  ),
);

export default function HomePage() {
  return (
    <>
      <HeroBentoSection />
      <ProtocolMarquee />
      <RailsCatalogSection />
      <AlabasterPersonaSheet />
      <StickyProcessSection />
      <ComparisonAndProofSection />
      <ClosingCtaSection />
    </>
  );
}
