import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import { apiFetch } from '../api';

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

interface WorkspaceSummary {
  id: string;
  cryptoMode: string;
  qrScanMode: string;
  latencyMs: number;
  chaosRate: number;
  clientId: string;
  productInstanceId: string;
  webhookSecret: string;
  webhookUrl: string | null;
}

interface WorkbenchContextValue {
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  workspace: WorkspaceSummary | null;
  health: { driver: string; lanIp: string } | null;
  refreshStatus: () => Promise<void>;
  logs: ApiLogEntry[];
  clearLogs: () => Promise<void>;
  lastPulse: TopologyPulse | null;
  sseConnected: boolean;
  webhookTick: number;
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
    const saved = localStorage.getItem('opensetu-theme');
    return saved === 'light' ? 'light' : 'dark';
  });

  const [workspace, setWorkspace] = useState<WorkspaceSummary | null>(null);
  const [health, setHealth] = useState<{ driver: string; lanIp: string } | null>(null);
  const [logs, setLogs] = useState<ApiLogEntry[]>([]);
  const [lastPulse, setLastPulse] = useState<TopologyPulse | null>(null);
  const [sseConnected, setSseConnected] = useState(false);
  const [webhookTick, setWebhookTick] = useState(0);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<WorkbenchTab>('logs');
  const [inspectedId, setInspectedId] = useState('');
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('opensetu-theme', theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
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
    refreshStatus();
    apiFetch<{ logs: ApiLogEntry[] }>('/api/v2/logs?limit=100')
      .then((r) => setLogs(r.logs))
      .catch(() => {});
  }, [refreshStatus]);

  // Real-time SSE Subscription
  useEffect(() => {
    const es = new EventSource('/api/v2/stream/events');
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

    return () => {
      es.close();
    };
  }, []);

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
        workspace,
        health,
        refreshStatus,
        logs,
        clearLogs,
        lastPulse,
        sseConnected,
        webhookTick,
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
