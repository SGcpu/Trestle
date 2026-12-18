import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { WorkbenchProvider } from './context/WorkbenchContext';
import { ConsoleLayout } from './components/ConsoleLayout';
import { MissionControlPage } from './pages/console/MissionControlPage';
import { ApiExplorerPage } from './pages/console/ApiExplorerPage';
import { OverviewPage } from './pages/console/OverviewPage';
import { PersonasPage } from './pages/console/PersonasPage';
import { CryptoPlaygroundPage } from './pages/console/CryptoPlaygroundPage';
import { WebhooksPage } from './pages/console/WebhooksPage';
import { SimulatorsPage } from './pages/console/SimulatorsPage';
import { PayoutsPage } from './pages/console/PayoutsPage';
import { EnachPage } from './pages/console/EnachPage';
import { BureauPage } from './pages/console/BureauPage';
import { SnapshotsPage } from './pages/console/SnapshotsPage';
import { McpStudioPage } from './pages/console/McpStudioPage';
import { ConsentFlow } from './pages/hosted/ConsentFlow';
import { MockPayCheckout, MockPayScanner } from './pages/hosted/MockPay';
import { MandateFlow } from './pages/hosted/MandateFlow';
import { ESignFlow } from './pages/hosted/ESignFlow';
import { RpdFlow } from './pages/hosted/RpdFlow';
import { DigiLockerFlow } from './pages/hosted/DigiLockerFlow';
import { EnachFlow } from './pages/hosted/EnachFlow';

export function App() {
  return (
    <WorkbenchProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<ConsoleLayout />}>
            <Route path="/" element={<MissionControlPage />} />
            <Route path="/api-explorer" element={<ApiExplorerPage />} />
            <Route path="/aa" element={<SimulatorsPage defaultTab="AA" />} />
            <Route path="/upi" element={<SimulatorsPage defaultTab="UPI" />} />
            <Route path="/kyc" element={<SimulatorsPage defaultTab="KYC" />} />
            <Route path="/bbps" element={<SimulatorsPage defaultTab="BBPS" />} />
            <Route path="/payouts" element={<PayoutsPage />} />
            <Route path="/enach" element={<EnachPage />} />
            <Route path="/bureau" element={<BureauPage />} />
            <Route path="/personas" element={<PersonasPage />} />
            <Route path="/snapshots" element={<SnapshotsPage />} />
            <Route path="/settings" element={<OverviewPage />} />
            <Route path="/crypto" element={<CryptoPlaygroundPage />} />
            <Route path="/webhooks" element={<WebhooksPage />} />
            <Route path="/mcp-studio" element={<McpStudioPage />} />
            <Route path="/sim/upi/scanner" element={<MockPayScanner />} />
          </Route>

          {/* Hosted Interactive Flows (Standalone Mobile/Modal UIs) */}
          <Route path="/consent/:id" element={<ConsentFlow />} />
          <Route path="/sim/upi/pay/:id" element={<MockPayCheckout />} />
          <Route path="/sim/upi/rpd/:id" element={<RpdFlow />} />
          <Route path="/sim/upi/mandate/:id" element={<MandateFlow />} />
          <Route path="/sim/digilocker/:id" element={<DigiLockerFlow />} />
          <Route path="/sim/esign/:id" element={<ESignFlow />} />
          <Route path="/sim/enach/:id" element={<EnachFlow />} />
        </Routes>
      </BrowserRouter>
    </WorkbenchProvider>
  );
}
