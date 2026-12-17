import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { ConsoleLayout } from './components/ConsoleLayout';
import { OverviewPage } from './pages/console/OverviewPage';
import { PersonasPage } from './pages/console/PersonasPage';
import { CryptoPlaygroundPage } from './pages/console/CryptoPlaygroundPage';
import { WebhooksPage } from './pages/console/WebhooksPage';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<ConsoleLayout />}>
          <Route path="/" element={<OverviewPage />} />
          <Route path="/personas" element={<PersonasPage />} />
          <Route path="/crypto" element={<CryptoPlaygroundPage />} />
          <Route path="/webhooks" element={<WebhooksPage />} />
          <Route
            path="/sim/upi/scanner"
            element={
              <div className="text-sm text-slate-400">
                UPI Virtual Scanner & Hosted Flows will be built in Phase 6.
              </div>
            }
          />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
