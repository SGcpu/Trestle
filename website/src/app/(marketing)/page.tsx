import React from 'react';
import dynamic from 'next/dynamic';
import { HeroSection } from '@/components/marketing/HeroSection';
import { InteractiveWorkbenchHero } from '@/components/marketing/InteractiveWorkbenchHero';
import { ProofMetricsBar } from '@/components/marketing/ProofMetricsBar';
import { ComplianceCalloutBanner } from '@/components/marketing/ComplianceCalloutBanner';
import { FinalCtaSection } from '@/components/marketing/FinalCtaSection';

const ScrollytellingRails = dynamic(() =>
  import('@/components/marketing/ScrollytellingRails').then((m) => m.ScrollytellingRails),
);
const SpotlightBentoGrid = dynamic(() =>
  import('@/components/marketing/SpotlightBentoGrid').then((m) => m.SpotlightBentoGrid),
);
const CryptoVisualizerSection = dynamic(() =>
  import('@/components/marketing/CryptoVisualizerSection').then((m) => m.CryptoVisualizerSection),
);
const PersonaExplorerSection = dynamic(() =>
  import('@/components/marketing/PersonaExplorerSection').then((m) => m.PersonaExplorerSection),
);
const ConnectIn60sSection = dynamic(() =>
  import('@/components/marketing/ConnectIn60sSection').then((m) => m.ConnectIn60sSection),
);

export default function HomePage() {
  return (
    <>
      <HeroSection />
      <InteractiveWorkbenchHero />
      <ProofMetricsBar />
      <ScrollytellingRails />
      <SpotlightBentoGrid />
      <CryptoVisualizerSection />
      <PersonaExplorerSection />
      <ConnectIn60sSection />
      <ComplianceCalloutBanner />
      <FinalCtaSection />
    </>
  );
}
