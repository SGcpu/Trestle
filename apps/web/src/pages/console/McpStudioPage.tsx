import { useEffect, useState } from 'react';
import { Bot, Copy, Check, ExternalLink, Wrench, FileText, Activity, RefreshCw } from 'lucide-react';
import { apiFetch } from '../../api';
import { useWorkbench } from '../../context/WorkbenchContext';

interface McpToolCall {
  id: string;
  toolName: string;
  workspaceId: string;
  args: Record<string, unknown>;
  status: 'OK' | 'ERROR';
  durationMs: number;
  summary: string;
  timestamp: string;
}

interface CatalogTool {
  name: string;
  description: string;
}

interface CatalogResource {
  uri: string;
  name: string;
  mimeType: string;
}

type IdeTab = 'antigravity' | 'vscode' | 'cursor' | 'claude' | 'stdio';

export function McpStudioPage() {
  const { mcpTick } = useWorkbench();
  const [ideTab, setIdeTab] = useState<IdeTab>('antigravity');
  const [copied, setCopied] = useState(false);
  const [tools, setTools] = useState<CatalogTool[]>([]);
  const [resources, setResources] = useState<CatalogResource[]>([]);
  const [calls, setCalls] = useState<McpToolCall[]>([]);

  async function refreshCalls() {
    try {
      const res = await apiFetch<{ calls: McpToolCall[] }>('/api/v2/mcp/calls');
      setCalls(res.calls);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    apiFetch<{ tools: CatalogTool[]; resources: CatalogResource[] }>('/api/v2/mcp/catalog')
      .then((r) => {
        setTools(r.tools);
        setResources(r.resources);
      })
      .catch(() => {});
    refreshCalls();
  }, []);

  useEffect(() => {
    if (mcpTick > 0) refreshCalls();
  }, [mcpTick]);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:4000';
  const mcpUrl = `${origin}/mcp`;

  const configs: Record<IdeTab, { label: string; filename: string; code: string }> = {
    antigravity: {
      label: 'Antigravity',
      filename: '~/.gemini/config/mcp_config.json',
      code: JSON.stringify(
        {
          mcpServers: {
            trestle: {
              url: mcpUrl,
            },
          },
        },
        null,
        2,
      ),
    },
    vscode: {
      label: 'VS Code Copilot',
      filename: '.vscode/mcp.json',
      code: JSON.stringify(
        {
          servers: {
            trestle: {
              type: 'http',
              url: mcpUrl,
            },
          },
        },
        null,
        2,
      ),
    },
    cursor: {
      label: 'Cursor',
      filename: '.cursor/mcp.json',
      code: JSON.stringify(
        {
          mcpServers: {
            trestle: {
              url: mcpUrl,
            },
          },
        },
        null,
        2,
      ),
    },
    claude: {
      label: 'Claude Code',
      filename: 'CLI Command',
      code: `claude mcp add --transport http trestle ${mcpUrl}`,
    },
    stdio: {
      label: 'Local stdio',
      filename: 'Command + Env',
      code: JSON.stringify(
        {
          command: 'npm',
          args: ['run', 'mcp'],
          env: { TRESTLE_URL: origin },
        },
        null,
        2,
      ),
    },
  };

  function copyConfig() {
    navigator.clipboard.writeText(configs[ideTab].code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
            <Bot className="w-5 h-5 text-emerald-400" />
            AI &amp; MCP Server Studio
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Connect VS Code Copilot, Cursor, Claude Code, or Antigravity IDE directly to Trestle via Model Context Protocol.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 font-mono text-xs">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            MCP Streamable HTTP: {mcpUrl} · READY
          </span>
          <a
            href="/llms.txt"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] font-mono text-xs text-cyan-300"
          >
            /llms.txt
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* 1-Click IDE Config */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(['antigravity', 'vscode', 'cursor', 'claude', 'stdio'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setIdeTab(t)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium border cursor-pointer ${
                  ideTab === t
                    ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40'
                    : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                }`}
              >
                {configs[t].label}
              </button>
            ))}
          </div>
          <span className="font-mono text-[11px] text-[var(--text-muted)]">{configs[ideTab].filename}</span>
        </div>

        <div className="relative rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
          <button
            onClick={copyConfig}
            className="absolute top-3 right-3 inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs hover:text-[var(--text-primary)] cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy Config'}
          </button>
          <pre className="font-mono text-xs text-cyan-300 overflow-x-auto pr-24">{configs[ideTab].code}</pre>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Tools & Resources Catalog */}
        <div className="space-y-4">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <Wrench className="w-4 h-4 text-emerald-400" />
              MCP Tools ({tools.length})
            </h2>
            <div className="space-y-1.5 max-h-80 overflow-y-auto">
              {tools.map((tool) => (
                <div
                  key={tool.name}
                  className="p-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]"
                >
                  <div className="font-mono text-xs text-emerald-400">{tool.name}</div>
                  <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">{tool.description}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <FileText className="w-4 h-4 text-cyan-400" />
              Read-Only MCP Resources ({resources.length})
            </h2>
            <div className="space-y-1.5">
              {resources.map((r) => (
                <div
                  key={r.uri}
                  className="p-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="font-mono text-cyan-300">{r.uri}</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">{r.name}</div>
                  </div>
                  <span className="font-mono text-[10px] text-[var(--text-muted)]">{r.mimeType}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Live MCP Tool Call Log */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3 h-fit">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <Activity className="w-4 h-4 text-cyan-400" />
              Live MCP Tool Call Log ({calls.length})
            </h2>
            <button
              onClick={refreshCalls}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[var(--border-subtle)] text-[11px] hover:bg-[var(--bg-elevated)] cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              Refresh
            </button>
          </div>
          {calls.length === 0 ? (
            <div className="py-12 text-center text-xs text-[var(--text-muted)]">
              Waiting for AI agent tool calls... Ask your IDE agent to call <code className="font-mono text-emerald-400">trestle_list_personas</code> or <code className="font-mono text-emerald-400">trestle_get_recent_api_logs</code>.
            </div>
          ) : (
            <div className="space-y-2 max-h-[480px] overflow-y-auto">
              {calls.map((c) => (
                <div
                  key={c.id}
                  className="p-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-1 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-emerald-400">{c.toolName}</span>
                    <div className="flex items-center gap-2 font-mono text-[10px]">
                      <span className="text-[var(--text-muted)]">{c.durationMs}ms</span>
                      <span
                        className={`px-1.5 py-0.5 rounded border ${
                          c.status === 'OK'
                            ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                            : 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                        }`}
                      >
                        {c.status}
                      </span>
                    </div>
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">{c.summary}</div>
                  <div className="text-[10px] font-mono text-[var(--text-muted)]">
                    ws: {c.workspaceId} · {new Date(c.timestamp).toLocaleTimeString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
