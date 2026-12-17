import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { ConsoleLayout } from './components/ConsoleLayout';
import { OverviewPage } from './pages/console/OverviewPage';
import { PersonasPage } from './pages/console/PersonasPage';
import { CryptoPlaygroundPage } from './pages/console/CryptoPlaygroundPage';
import { WebhooksPage } from './pages/console/WebhooksPage';
import { SimulatorsPage } from './pages/console/SimulatorsPage';
import { ConsentFlow } from './pages/hosted/ConsentFlow';
import { MockPayCheckout, MockPayScanner } from './pages/hosted/MockPay';
import { MandateFlow } from './pages/hosted/MandateFlow';
import { ESignFlow } from './pages/hosted/ESignFlow';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<ConsoleLayout />}>
          <Route path="/" element={<OverviewPage />} />
          <Route path="/personas" element={<PersonasPage />} />
          <Route path="/simulators" element={<SimulatorsPage />} />
          <Route path="/crypto" element={<CryptoPlaygroundPage />} />
          <Route path="/webhooks" element={<WebhooksPage />} />
          <Route path="/sim/upi/scanner" element={<MockPayScanner />} />
        </Route>

        {/* Hosted Interactive Flows (Standalone Mobile/Modal UIs) */}
        <Route path="/consent/:id" element={<ConsentFlow />} />
        <Route path="/sim/upi/pay/:id" element={<MockPayCheckout />} />
        <Route path="/sim/upi/mandate/:id" element={<MandateFlow />} />
        <Route path="/sim/esign/:id" element={<ESignFlow />} />
      </Routes>
    </BrowserRouter>
  );
}
