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
  ChevronDown,
  FolderKanban,
  Plus,
  Pencil,
  Trash2,
  ArrowUpRight,
  FileCheck2,
  Gauge,
  DatabaseBackup,
  CalendarClock,
  Globe,
  Bot,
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
      { to: '/payouts', label: 'Payouts (Money-Out)', icon: ArrowUpRight },
      { to: '/enach', label: 'eNACH Mandates', icon: FileCheck2 },
      { to: '/bureau', label: 'Credit Bureau', icon: Gauge },
    ],
  },
  {
    title: 'DATA & RESILIENCE',
    items: [
      { to: '/personas', label: 'Personas & FIPs', icon: Users },
      { to: '/snapshots', label: 'Snapshots (CI/CD)', icon: DatabaseBackup },
      { to: '/settings', label: 'Chaos & Settings', icon: Sliders },
    ],
  },
  {
    title: 'INSPECT',
    items: [
      { to: '/crypto', label: 'Crypto Playground', icon: ShieldCheck },
      { to: '/webhooks', label: 'Webhooks & Sink', icon: Webhook },
      { to: '/mcp-studio', label: 'AI & MCP Server', icon: Bot },
    ],
  },
];

export function ConsoleLayout() {
  const {
    theme,
    toggleTheme,
    projects,
    activeProjectId,
    switchProject,
    refreshProjects,
    workspace,
    health,
    refreshStatus,
    setPaletteOpen,
    drawerOpen,
  } = useWorkbench();

  const [collapsed, setCollapsed] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [copiedLan, setCopiedLan] = useState(false);
  const [projMenuOpen, setProjMenuOpen] = useState(false);
  const [newProjModal, setNewProjModal] = useState(false);
  const [newProjName, setNewProjName] = useState('');
  const [clockMenuOpen, setClockMenuOpen] = useState(false);
  const [clockBusy, setClockBusy] = useState(false);
  const [clockToast, setClockToast] = useState<string | null>(null);

  async function handleReset() {
    if (!confirm(`Reset project "${workspace?.name || activeProjectId}" back to seeded defaults? Other projects will not be touched.`)) return;
    setResetting(true);
    try {
      await apiFetch('/api/v2/sim/reset', { method: 'POST' });
      switchProject(activeProjectId);
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setResetting(false);
    }
  }

  async function handleCreateProject(e: React.FormEvent) {
    e.preventDefault();
    if (!newProjName.trim()) return;
    try {
      const res = await apiFetch<{ project: { id: string } }>('/api/v2/projects', {
        method: 'POST',
        body: JSON.stringify({ name: newProjName.trim() }),
      });
      setNewProjName('');
      setNewProjModal(false);
      setProjMenuOpen(false);
      await refreshProjects();
      switchProject(res.project.id);
    } catch (err) {
      alert((err as Error).message);
    }
  }

  async function handleRenameProject() {
    const nextName = prompt('New project name:', workspace?.name || '');
    if (!nextName?.trim()) return;
    try {
      await apiFetch(`/api/v2/projects/${activeProjectId}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: nextName.trim() }),
      });
      setProjMenuOpen(false);
      await refreshProjects();
      switchProject(activeProjectId);
    } catch (err) {
      alert((err as Error).message);
    }
  }

  async function handleDeleteProject(id: string) {
    if (!confirm('Delete this project and all its logs, consents, QRs, and personas?')) return;
    try {
      await apiFetch(`/api/v2/projects/${id}`, { method: 'DELETE' });
      setProjMenuOpen(false);
      await refreshProjects();
      if (id === activeProjectId) {
        switchProject('dev_sandbox_01');
      }
    } catch (err) {
      alert((err as Error).message);
    }
  }

  function copyLan() {
    const url = `http://${health?.lanIp || '127.0.0.1'}:4000`;
    navigator.clipboard.writeText(url);
    setCopiedLan(true);
    setTimeout(() => setCopiedLan(false), 1500);
  }

  const chaosActive = (workspace?.latencyMs ?? 0) > 0 || (workspace?.chaosRate ?? 0) > 0;
  const virtualDateLabel = workspace?.virtualNow
    ? new Date(workspace.virtualNow).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      })
    : 'Live';

  async function advanceClock(days: number) {
    setClockBusy(true);
    try {
      const res = await apiFetch<{
        daysAdvanced: number;
        eventsExecuted: {
          salariesCredited: number;
          enachSettled: number;
          enachBounced: number;
          sipsExecuted: number;
        };
      }>('/api/v2/world/clock/advance', {
        method: 'POST',
        body: JSON.stringify({ days }),
      });
      await refreshStatus();
      setClockToast(
        `+${res.daysAdvanced}d: ${res.eventsExecuted.salariesCredited} salaries, ${res.eventsExecuted.enachSettled} eNACH settled, ${res.eventsExecuted.enachBounced} bounced`,
      );
      setTimeout(() => setClockToast(null), 5000);
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setClockBusy(false);
    }
  }

  async function resetClock() {
    setClockBusy(true);
    try {
      await apiFetch('/api/v2/world/clock/reset', { method: 'POST', body: '{}' });
      await refreshStatus();
      setClockToast('Virtual clock reset to real time');
      setTimeout(() => setClockToast(null), 3000);
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setClockBusy(false);
    }
  }

  async function toggleWorldMode() {
    const next = workspace?.worldMode === 'CLASSIC_STUB' ? 'CONNECTED' : 'CLASSIC_STUB';
    await apiFetch('/api/v2/workspaces/current', {
      method: 'PATCH',
      body: JSON.stringify({ worldMode: next }),
    });
    await refreshStatus();
  }

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Top Status Bar (48px fixed) */}
      {clockToast && (
        <div className="fixed top-14 right-4 z-50 px-3.5 py-2 rounded-lg border border-cyan-500/40 bg-[#111114] text-cyan-300 font-mono text-xs shadow-2xl">
          {clockToast}
        </div>
      )}
      <header className="h-12 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between px-3 lg:px-4 sticky top-0 z-20 shrink-0">
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="p-1.5 rounded-md hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hidden md:inline-flex cursor-pointer"
            title="Toggle sidebar"
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
          <img
            src="/logo-tra.png"
            alt="Trestle"
            className="h-7 w-7 rounded-md object-contain"
          />
          <span className="font-semibold text-sm tracking-tight hidden sm:inline">Trestle</span>

          {/* Postman-Style Project Switcher Dropdown */}
          <div className="relative">
            <button
              onClick={() => setProjMenuOpen(!projMenuOpen)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs cursor-pointer"
            >
              <FolderKanban className="w-3.5 h-3.5 text-emerald-400" />
              <span className="font-medium max-w-[130px] truncate">{workspace?.name || activeProjectId}</span>
              <span className="font-mono text-[10px] text-[var(--text-muted)] hidden md:inline">{activeProjectId}</span>
              <ChevronDown className="w-3 h-3 text-[var(--text-muted)]" />
            </button>

            {projMenuOpen && (
              <div
                className="absolute left-0 mt-1.5 w-72 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl p-1.5 z-50 space-y-1"
                onMouseLeave={() => setProjMenuOpen(false)}
              >
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Projects ({projects.length})
                </div>
                <div className="max-h-48 overflow-y-auto space-y-0.5">
                  {projects.map((p) => (
                    <div
                      key={p.id}
                      onClick={() => {
                        switchProject(p.id);
                        setProjMenuOpen(false);
                      }}
                      className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs cursor-pointer ${
                        p.id === activeProjectId
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'hover:bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-medium truncate">{p.name}</div>
                        <div className="font-mono text-[10px] text-[var(--text-muted)]">{p.id}</div>
                      </div>
                      {p.id === activeProjectId && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                    </div>
                  ))}
                </div>
                <div className="border-t border-[var(--border-subtle)] pt-1 space-y-0.5 text-xs">
                  <button
                    onClick={() => {
                      setProjMenuOpen(false);
                      setNewProjModal(true);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-emerald-400 font-medium cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> New Project
                  </button>
                  <button
                    onClick={handleRenameProject}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" /> Rename Current
                  </button>
                  {activeProjectId !== 'dev_sandbox_01' && (
                    <button
                      onClick={() => handleDeleteProject(activeProjectId)}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-rose-500/10 text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete Current
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          <span className="hidden lg:inline font-mono text-[10px] px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
            {health?.driver === 'postgres' ? 'PostgreSQL' : 'PGlite'}
          </span>
        </div>

        {/* Center: Cmd+K Global Command Palette */}
        <button
          onClick={() => setPaletteOpen(true)}
          className="hidden sm:flex items-center justify-between gap-6 px-3 py-1.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs text-[var(--text-muted)] w-60 lg:w-72 cursor-pointer transition"
        >
          <span className="inline-flex items-center gap-2">
            <Search className="w-3.5 h-3.5" /> Search rails, VUAs, IDs...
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
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span>{health?.lanIp || '127.0.0.1'}:4000</span>
            {copiedLan ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          </button>

          <span className="hidden md:inline font-mono text-[10px] px-2 py-1 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
            {workspace?.cryptoMode === 'STRICT_REBIT' ? 'STRICT_REBIT' : 'PLAIN'}
          </span>

          {/* Virtual Clock & World Mode Popover */}
          <div className="relative">
            <button
              onClick={() => setClockMenuOpen(!clockMenuOpen)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-cyan-300 cursor-pointer"
              title="Virtual Simulation Clock & World Mode"
            >
              <CalendarClock className="w-3.5 h-3.5 text-cyan-400" />
              <span className="hidden sm:inline">{virtualDateLabel}</span>
              <span
                className={`px-1 py-0.2 rounded text-[9px] ${
                  workspace?.worldMode === 'CLASSIC_STUB'
                    ? 'bg-zinc-700 text-zinc-300'
                    : 'bg-emerald-500/20 text-emerald-400'
                }`}
              >
                {workspace?.worldMode === 'CLASSIC_STUB' ? 'STUB' : 'WORLD'}
              </span>
            </button>

            {clockMenuOpen && (
              <div
                className="absolute right-0 mt-1.5 w-72 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl p-3 z-50 space-y-3 text-xs"
                onMouseLeave={() => setClockMenuOpen(false)}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--text-primary)]">Virtual Time-Warp Clock</span>
                  <span className="font-mono text-[10px] text-cyan-400">{virtualDateLabel}</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    disabled={clockBusy}
                    onClick={() => advanceClock(1)}
                    className="px-2.5 py-1.5 rounded-md bg-[var(--bg-elevated)] hover:bg-cyan-500/15 border border-[var(--border-subtle)] font-mono text-[11px] cursor-pointer disabled:opacity-50"
                  >
                    +1 Day
                  </button>
                  <button
                    disabled={clockBusy}
                    onClick={() => advanceClock(7)}
                    className="px-2.5 py-1.5 rounded-md bg-[var(--bg-elevated)] hover:bg-cyan-500/15 border border-[var(--border-subtle)] font-mono text-[11px] cursor-pointer disabled:opacity-50"
                  >
                    +7 Days
                  </button>
                  <button
                    disabled={clockBusy}
                    onClick={() => advanceClock(30)}
                    className="px-2.5 py-1.5 rounded-md bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 font-mono text-[11px] cursor-pointer disabled:opacity-50"
                  >
                    +1 Month (30d)
                  </button>
                  <button
                    disabled={clockBusy}
                    onClick={resetClock}
                    className="px-2.5 py-1.5 rounded-md bg-[var(--bg-elevated)] hover:bg-zinc-800 border border-[var(--border-subtle)] font-mono text-[11px] text-[var(--text-secondary)] cursor-pointer disabled:opacity-50"
                  >
                    Reset Clock
                  </button>
                </div>

                <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                    <Globe className="w-3.5 h-3.5 text-emerald-400" />
                    World Mode
                  </span>
                  <button
                    onClick={toggleWorldMode}
                    className={`px-2 py-1 rounded font-mono text-[10px] border cursor-pointer ${
                      workspace?.worldMode === 'CLASSIC_STUB'
                        ? 'bg-zinc-800 border-zinc-600 text-zinc-300'
                        : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                    }`}
                  >
                    {workspace?.worldMode === 'CLASSIC_STUB' ? 'CLASSIC_STUB' : 'CONNECTED'}
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            onClick={toggleTheme}
            className="p-1.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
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

        <main
          key={activeProjectId}
          className="flex-1 p-4 lg:p-6 overflow-x-hidden"
          style={{ paddingBottom: drawerOpen ? '360px' : '56px' }}
        >
          <Outlet />
        </main>
      </div>

      {/* New Project Modal */}
      {newProjModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setNewProjModal(false)}>
          <form
            onSubmit={handleCreateProject}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 space-y-4 shadow-2xl"
          >
            <div className="text-sm font-bold">Create Isolated Project</div>
            <p className="text-xs text-[var(--text-secondary)]">
              Generates isolated API keys, webhook sink, and a fresh copy of all 8 Indian personas.
            </p>
            <input
              autoFocus
              value={newProjName}
              onChange={(e) => setNewProjName(e.target.value)}
              placeholder="e.g. My Lending App"
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setNewProjModal(false)} className="px-3 py-1.5 rounded-lg text-xs text-[var(--text-secondary)] cursor-pointer">
                Cancel
              </button>
              <button type="submit" className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer">
                Create Project
              </button>
            </div>
          </form>
        </div>
      )}

      <WorkbenchDrawer />
      <CommandPalette />
    </div>
  );
}
