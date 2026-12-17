import { NavLink, Outlet } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  ShieldCheck,
  Webhook,
  QrCode,
  PlayCircle,
  RotateCcw,
  WifiOff,
} from 'lucide-react';
import { useState } from 'react';
import { apiFetch } from '../api';

const navItems = [
  { to: '/', label: 'Overview & Keys', icon: LayoutDashboard, end: true },
  { to: '/personas', label: 'Mock FIPs & Personas', icon: Users },
  { to: '/simulators', label: 'Protocol Simulators', icon: PlayCircle },
  { to: '/crypto', label: 'ReBIT Crypto Playground', icon: ShieldCheck },
  { to: '/webhooks', label: 'Webhooks & Sink', icon: Webhook },
  { to: '/sim/upi/scanner', label: 'UPI Virtual Scanner', icon: QrCode },
];

export function ConsoleLayout() {
  const [resetting, setResetting] = useState(false);

  async function handleReset() {
    if (!confirm('Reset entire sandbox database back to seeded defaults?')) return;
    setResetting(true);
    try {
      await apiFetch('/api/v2/sim/reset', { method: 'POST' });
      window.location.reload();
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100">
      {/* Top Header */}
      <header className="h-14 border-b border-slate-800 bg-slate-900/80 backdrop-blur flex items-center justify-between px-4 lg:px-6 sticky top-0 z-20">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded-lg bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 font-bold text-sm">
            OS
          </div>
          <div>
            <span className="font-semibold tracking-tight text-slate-100">OpenSetu</span>
            <span className="ml-2 text-xs text-slate-400 hidden sm:inline">OpenBridge Developer Console</span>
          </div>
          <span className="ml-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
            <WifiOff className="w-3 h-3" /> 100% OFFLINE
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs font-mono px-2.5 py-1 rounded bg-slate-800 text-slate-300 border border-slate-700">
            dev_sandbox_01
          </span>
          <button
            onClick={handleReset}
            disabled={resetting}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-rose-500/10 text-rose-300 border border-rose-500/30 hover:bg-rose-500/20 transition cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {resetting ? 'Resetting...' : 'Reset Sandbox'}
          </button>
        </div>
      </header>

      <div className="flex flex-1">
        {/* Sidebar */}
        <aside className="w-60 border-r border-slate-800 bg-slate-900/40 p-3 hidden md:flex flex-col gap-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition ${
                    isActive
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </aside>

        {/* Mobile Nav */}
        <div className="md:hidden fixed bottom-0 left-0 right-0 bg-slate-900 border-t border-slate-800 flex justify-around py-2 z-20">
          {navItems.slice(0, 4).map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex flex-col items-center gap-0.5 text-[10px] ${
                    isActive ? 'text-emerald-400' : 'text-slate-400'
                  }`
                }
              >
                <Icon className="w-4 h-4" />
                <span>{item.label.split(' ')[0]}</span>
              </NavLink>
            );
          })}
        </div>

        {/* Main Content */}
        <main className="flex-1 p-4 lg:p-6 pb-20 md:pb-6 overflow-x-hidden">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
