import { NavLink, Outlet } from 'react-router-dom';
import {
  Activity,
  TerminalSquare,
  Landmark,
  QrCode,
  UserCheck,
  Receipt,
  Users,
  Sliders,
  ShieldCheck,
  Webhook,
  Search,
  Sun,
  Moon,
  RotateCcw,
  AlertTriangle,
  Copy,
  Check,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { useState } from 'react';
import { apiFetch } from '../api';
import { useWorkbench } from '../context/WorkbenchContext';
import { WorkbenchDrawer } from './WorkbenchDrawer';
import { CommandPalette } from './CommandPalette';

const navGroups = [
  {
    title: 'START',
    items: [
      { to: '/', label: 'Mission Control', icon: Activity, end: true },
      { to: '/api-explorer', label: 'API Explorer', icon: TerminalSquare },
    ],
  },
  {
    title: 'FINTECH RAILS',
    items: [
      { to: '/aa', label: 'Account Aggregator', icon: Landmark },
      { to: '/upi', label: 'UPI, QR & AutoPay', icon: QrCode },
      { to: '/kyc', label: 'KYC, RPD & eSign', icon: UserCheck },
      { to: '/bbps', label: 'Bharat Connect (BBPS)', icon: Receipt },
    ],
  },
  {
    title: 'DATA & RESILIENCE',
    items: [
      { to: '/personas', label: 'Personas & FIPs', icon: Users },
      { to: '/settings', label: 'Chaos & Settings', icon: Sliders },
    ],
  },
  {
    title: 'INSPECT',
    items: [
      { to: '/crypto', label: 'Crypto Playground', icon: ShieldCheck },
      { to: '/webhooks', label: 'Webhooks & Sink', icon: Webhook },
    ],
  },
];

export function ConsoleLayout() {
  const { theme, toggleTheme, workspace, health, setPaletteOpen, drawerOpen } = useWorkbench();
  const [collapsed, setCollapsed] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [copiedLan, setCopiedLan] = useState(false);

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

  function copyLan() {
    const url = `http://${health?.lanIp || '127.0.0.1'}:4000`;
    navigator.clipboard.writeText(url);
    setCopiedLan(true);
    setTimeout(() => setCopiedLan(false), 1500);
  }

  const chaosActive = (workspace?.latencyMs ?? 0) > 0 || (workspace?.chaosRate ?? 0) > 0;

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Top Status Bar (48px fixed) */}
      <header className="h-12 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between px-3 lg:px-4 sticky top-0 z-20 shrink-0">
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="p-1.5 rounded-md hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hidden md:inline-flex cursor-pointer"
            title="Toggle sidebar"
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
          <div className="h-7 w-7 rounded-md bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400 font-bold text-xs font-mono">
            OS
          </div>
          <span className="font-semibold text-sm tracking-tight">OpenSetu</span>
          <span className="hidden sm:inline font-mono text-[11px] px-2 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
            {workspace?.id || 'dev_sandbox_01'}
          </span>
          <span className="hidden lg:inline font-mono text-[10px] px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
            {health?.driver === 'postgres' ? 'PostgreSQL' : 'PGlite'}
          </span>
        </div>

        {/* Center: Cmd+K Global Command Palette */}
        <button
          onClick={() => setPaletteOpen(true)}
          className="hidden sm:flex items-center justify-between gap-6 px-3 py-1.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs text-[var(--text-muted)] w-64 lg:w-80 cursor-pointer transition"
        >
          <span className="inline-flex items-center gap-2">
            <Search className="w-3.5 h-3.5" /> Search rails, VUAs, object IDs...
          </span>
          <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
            Ctrl K
          </kbd>
        </button>

        {/* Right: Status Pills & Actions */}
        <div className="flex items-center gap-2">
          {chaosActive && (
            <NavLink
              to="/settings"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-mono bg-amber-500/15 text-amber-400 border border-amber-500/40 animate-pulse"
              title="Chaos / Latency injection active"
            >
              <AlertTriangle className="w-3 h-3" />
              <span className="hidden md:inline">
                {workspace?.latencyMs}ms · {Math.round((workspace?.chaosRate || 0) * 100)}%
              </span>
            </NavLink>
          )}

          <button
            onClick={copyLan}
            className="hidden xl:inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-mono bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            title="Copy LAN IP for mobile QR testing"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span>{health?.lanIp || '127.0.0.1'}:4000</span>
            {copiedLan ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          </button>

          <span className="hidden md:inline font-mono text-[10px] px-2 py-1 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
            {workspace?.cryptoMode === 'STRICT_REBIT' ? 'STRICT_REBIT' : 'PLAIN'}
          </span>

          <button
            onClick={toggleTheme}
            className="p-1.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            title="Toggle Dark / Light theme"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>

          <button
            onClick={handleReset}
            disabled={resetting}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-rose-500/10 text-rose-400 border border-rose-500/30 hover:bg-rose-500/20 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{resetting ? 'Resetting...' : 'Reset'}</span>
          </button>
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Left Navigation Rail */}
        <aside
          className={`border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] hidden md:flex flex-col shrink-0 transition-all ${
            collapsed ? 'w-14 p-2' : 'w-56 p-3'
          }`}
        >
          <div className="space-y-4">
            {navGroups.map((grp) => (
              <div key={grp.title} className="space-y-1">
                {!collapsed && (
                  <div className="px-2.5 text-[10px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                    {grp.title}
                  </div>
                )}
                {grp.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      title={collapsed ? item.label : undefined}
                      className={({ isActive }) =>
                        `flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[13px] font-medium transition ${
                          isActive
                            ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] border border-transparent'
                        }`
                      }
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </NavLink>
                  );
                })}
              </div>
            ))}
          </div>
        </aside>

        {/* Main Content */}
        <main
          className="flex-1 p-4 lg:p-6 overflow-x-hidden"
          style={{ paddingBottom: drawerOpen ? '360px' : '56px' }}
        >
          <Outlet />
        </main>
      </div>

      <WorkbenchDrawer />
      <CommandPalette />
    </div>
  );
}
