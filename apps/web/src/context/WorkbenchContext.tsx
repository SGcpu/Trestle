import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import { apiFetch, getActiveProjectId, setActiveProjectId } from '../api';

export interface ApiLogEntry {
  id: string;
  traceId: string;
  method: string;
  path: string;
  statusCode: number;
  latencyMs: number;
  requestHeadersJson: Record<string, string>;
  requestBodyText: string | null;
  responseBodyText: string | null;
  resourceId: string | null;
  source: string;
  errorCode: string | null;
  createdAt: string;
}

export interface TopologyPulse {
  rail: string;
  method: string;
  path: string;
  statusCode: number;
  latencyMs: number;
  source: string;
  resourceId: string | null;
  timestamp: string;
}

export type WorkbenchTab = 'logs' | 'inspector' | 'webhooks' | 'shell';

export interface WorkspaceSummary {
  id: string;
  name: string;
  description?: string | null;
  cryptoMode: string;
  qrScanMode: string;
  latencyMs: number;
  chaosRate: number;
  clientId: string;
  productInstanceId: string;
  webhookSecret: string;
  webhookUrl: string | null;
  worldMode?: 'CONNECTED' | 'CLASSIC_STUB';
  virtualNow?: string;
  requestCount?: number;
  webhookCount?: number;
}

interface WorkbenchContextValue {
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  projects: WorkspaceSummary[];
  activeProjectId: string;
  switchProject: (id: string) => void;
  refreshProjects: () => Promise<void>;
  workspace: WorkspaceSummary | null;
  health: { driver: string; lanIp: string } | null;
  refreshStatus: () => Promise<void>;
  logs: ApiLogEntry[];
  clearLogs: () => Promise<void>;
  lastPulse: TopologyPulse | null;
  sseConnected: boolean;
  webhookTick: number;
  mcpTick: number;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  activeTab: WorkbenchTab;
  setActiveTab: (tab: WorkbenchTab) => void;
  inspectedId: string;
  inspectObject: (resourceId: string) => void;
  paletteOpen: boolean;
  setPaletteOpen: (open: boolean) => void;
}

const WorkbenchContext = createContext<WorkbenchContextValue | null>(null);

export function WorkbenchProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('trestle-theme');
    return saved === 'light' ? 'light' : 'dark';
  });

  const [projects, setProjects] = useState<WorkspaceSummary[]>([]);
  const [activeProjectId, setActiveProjectState] = useState<string>(() => getActiveProjectId());
  const [workspace, setWorkspace] = useState<WorkspaceSummary | null>(null);
  const [health, setHealth] = useState<{ driver: string; lanIp: string } | null>(null);
  const [logs, setLogs] = useState<ApiLogEntry[]>([]);
  const [lastPulse, setLastPulse] = useState<TopologyPulse | null>(null);
  const [sseConnected, setSseConnected] = useState(false);
  const [webhookTick, setWebhookTick] = useState(0);
  const [mcpTick, setMcpTick] = useState(0);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<WorkbenchTab>('logs');
  const [inspectedId, setInspectedId] = useState('');
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('trestle-theme', theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const refreshProjects = useCallback(async () => {
    try {
      const res = await apiFetch<{ projects: WorkspaceSummary[] }>('/api/v2/projects');
      setProjects(res.projects);
    } catch {
      // ignore
    }
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      const [wsRes, hRes] = await Promise.all([
        apiFetch<{ workspace: WorkspaceSummary }>('/api/v2/workspaces/current'),
        fetch('/health').then((r) => r.json()),
      ]);
      setWorkspace(wsRes.workspace);
      setHealth({ driver: hRes.driver || 'pglite', lanIp: hRes.lanIp || '127.0.0.1' });
    } catch {
      // ignore
    }
  }, []);

  const switchProject = useCallback(
    (id: string) => {
      setActiveProjectId(id);
      setActiveProjectState(id);
      setLogs([]);
      setLastPulse(null);
      setInspectedId('');
      setWebhookTick((t) => t + 1);
      refreshStatus();
      refreshProjects();
      apiFetch<{ logs: ApiLogEntry[] }>('/api/v2/logs?limit=100')
        .then((r) => setLogs(r.logs))
        .catch(() => {});
    },
    [refreshStatus, refreshProjects],
  );

  const clearLogs = useCallback(async () => {
    await apiFetch('/api/v2/logs', { method: 'DELETE' });
    setLogs([]);
  }, []);

  const inspectObject = useCallback((resourceId: string) => {
    setInspectedId(resourceId);
    setActiveTab('inspector');
    setDrawerOpen(true);
  }, []);

  useEffect(() => {
    refreshProjects();
    refreshStatus();
    apiFetch<{ logs: ApiLogEntry[] }>('/api/v2/logs?limit=100')
      .then((r) => setLogs(r.logs))
      .catch(() => {});
  }, [refreshStatus, refreshProjects]);

  // Real-time SSE Subscription scoped to activeProjectId
  useEffect(() => {
    const es = new EventSource(`/api/v2/stream/events?workspaceId=${encodeURIComponent(activeProjectId)}`);
    es.addEventListener('connected', () => setSseConnected(true));
    es.onerror = () => setSseConnected(false);

    es.addEventListener('api.request', (e) => {
      try {
        const parsed = JSON.parse((e as MessageEvent).data) as { data: ApiLogEntry; timestamp: string };
        const entry = { ...parsed.data, createdAt: parsed.data.createdAt || parsed.timestamp };
        setLogs((prev) => [entry, ...prev].slice(0, 200));
      } catch {
        // ignore
      }
    });

    es.addEventListener('topology.pulse', (e) => {
      try {
        const parsed = JSON.parse((e as MessageEvent).data) as { data: Omit<TopologyPulse, 'timestamp'>; timestamp: string };
        setLastPulse({ ...parsed.data, timestamp: parsed.timestamp });
      } catch {
        // ignore
      }
    });

    es.addEventListener('webhook.delivery', () => setWebhookTick((t) => t + 1));
    es.addEventListener('webhook.sink', () => setWebhookTick((t) => t + 1));
    es.addEventListener('mcp.tool_call', () => setMcpTick((t) => t + 1));

    return () => {
      es.close();
    };
  }, [activeProjectId]);

  // Global keyboard shortcuts: Cmd/Ctrl+K & Ctrl+`
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if (e.ctrlKey && e.key === '`') {
        e.preventDefault();
        setDrawerOpen((prev) => !prev);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <WorkbenchContext.Provider
      value={{
        theme,
        toggleTheme,
        projects,
        activeProjectId,
        switchProject,
        refreshProjects,
        workspace,
        health,
        refreshStatus,
        logs,
        clearLogs,
        lastPulse,
        sseConnected,
        webhookTick,
        mcpTick,
        drawerOpen,
        setDrawerOpen,
        activeTab,
        setActiveTab,
        inspectedId,
        inspectObject,
        paletteOpen,
        setPaletteOpen,
      }}
    >
      {children}
    </WorkbenchContext.Provider>
  );
}

export function useWorkbench() {
  const ctx = useContext(WorkbenchContext);
  if (!ctx) throw new Error('useWorkbench must be used inside WorkbenchProvider');
  return ctx;
}
