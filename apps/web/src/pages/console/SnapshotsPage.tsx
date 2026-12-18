import { useEffect, useState } from 'react';
import {
  Download,
  Upload,
  Copy,
  Check,
  FileJson,
  AlertCircle,
  CheckCircle2,
  Terminal,
} from 'lucide-react';
import { apiFetch, getActiveProjectId } from '../../api';
import { useWorkbench } from '../../context/WorkbenchContext';
import { DevGuideBanner } from '../../components/DevGuideBanner';

interface SnapshotPreview {
  schemaVersion?: string;
  projectMeta?: { name?: string };
  personas?: unknown[];
  consents?: unknown[];
  upiQrs?: unknown[];
  upiMandates?: unknown[];
  enachMandates?: unknown[];
  payoutAccount?: { balancePaise?: string };
}

export function SnapshotsPage() {
  const { activeProjectId, refreshProjects, switchProject } = useWorkbench();
  const [liveSnapshot, setLiveSnapshot] = useState<SnapshotPreview | null>(null);
  const [jsonText, setJsonText] = useState('');
  const [importMode, setImportMode] = useState<'replace' | 'new_project'>('replace');
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);

  async function loadCurrentSummary() {
    try {
      const snap = await apiFetch<SnapshotPreview>('/api/v2/snapshots/export');
      setLiveSnapshot(snap);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadCurrentSummary();
  }, [activeProjectId]);

  let parsedPreview: SnapshotPreview | null = null;
  let parseError: string | null = null;
  if (jsonText.trim()) {
    try {
      parsedPreview = JSON.parse(jsonText) as SnapshotPreview;
    } catch (e) {
      parseError = (e as Error).message;
    }
  }

  async function handleFileDrop(file: File) {
    const text = await file.text();
    setJsonText(text);
    setError(null);
    setResultMsg(null);
  }

  async function handleImport(e: React.FormEvent) {
    e.preventDefault();
    if (!jsonText.trim()) return;
    setImporting(true);
    setError(null);
    setResultMsg(null);
    try {
      const payload = JSON.parse(jsonText);
      const res = await apiFetch<{
        importedWorkspaceId: string;
        summary: {
          personas: number;
          accounts: number;
          transactions: number;
          mandates: number;
          payoutBalanceInr: string;
        };
      }>(`/api/v2/snapshots/import?mode=${importMode}`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await refreshProjects();
      if (importMode === 'new_project') {
        switchProject(res.importedWorkspaceId);
      } else {
        await loadCurrentSummary();
      }
      setResultMsg(
        `Imported into ${res.importedWorkspaceId}: ${res.summary.personas} personas, ${res.summary.accounts} accounts, ${res.summary.transactions} txns, ${res.summary.mandates} mandates.`,
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setImporting(false);
    }
  }

  const ciCmd = `TRESTLE_SEED_FILE=./fixtures/trestle-seed.json npm run dev`;

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">State Snapshots (CI/CD Fixtures)</h1>
        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
          Save your entire sandbox setup (balances, overridden credit scores, mandates) into one JSON file for teammates or CI/CD tests.
        </p>
      </div>

      <DevGuideBanner
        title="How State Snapshots Help Your Team & CI/CD"
        plainEnglishSummary="Instead of manually recreating test users and balances every time you run tests, craft your exact scenario once in Trestle, export it as trestle-seed.json, commit it to your repo's fixtures/ folder, and boot Trestle directly into that exact state."
        steps={[
          'Mutate personas, override a bureau score, or create mandates in Trestle Studio.',
          'Click Download trestle-seed.json to save the entire project state safely (paise stored as strings).',
          'Boot CI with TRESTLE_SEED_FILE=./fixtures/trestle-seed.json npm run dev or POST /api/v2/snapshots/import.',
        ]}
        glossary={[
          { term: 'Replace Mode', meaning: 'Wipes the active workspace and loads the snapshot atomically.' },
          { term: 'New Project Mode', meaning: 'Creates a brand-new isolated project populated from the snapshot.' },
          { term: '--seed Flag', meaning: 'CLI flag to auto-load a snapshot JSON file on server startup.' },
          { term: 'Paise Strings', meaning: 'Integer paise serialized as strings so 64-bit balances never lose precision.' },
        ]}
        snippetMethod="GET"
        snippetPath="/api/v2/snapshots/export"
      />

      {error && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-md border border-rose-500/40 bg-rose-500/10 text-rose-400 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {resultMsg && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-md border border-emerald-500/40 bg-emerald-500/10 text-emerald-400 text-xs">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{resultMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Export Card */}
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <FileJson className="w-4 h-4 text-emerald-400" />
              Export Active Project
            </h2>
            <span className="text-[11px] font-mono text-[var(--text-muted)]">{activeProjectId}</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="p-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
              <div className="text-[10px] text-[var(--text-muted)] uppercase">Personas</div>
              <div className="font-mono text-sm font-semibold mt-0.5">{liveSnapshot?.personas?.length ?? 8}</div>
            </div>
            <div className="p-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
              <div className="text-[10px] text-[var(--text-muted)] uppercase">Consents / QRs</div>
              <div className="font-mono text-sm font-semibold mt-0.5">
                {(liveSnapshot?.consents?.length ?? 0) + (liveSnapshot?.upiQrs?.length ?? 0)}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
              <div className="text-[10px] text-[var(--text-muted)] uppercase">eNACH + UPI Mandates</div>
              <div className="font-mono text-sm font-semibold mt-0.5">
                {(liveSnapshot?.enachMandates?.length ?? 0) + (liveSnapshot?.upiMandates?.length ?? 0)}
              </div>
            </div>
          </div>

          <a
            href={`/api/v2/snapshots/export?workspaceId=${encodeURIComponent(getActiveProjectId())}`}
            download={`trestle-seed-${getActiveProjectId()}.json`}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-zinc-950 font-medium text-xs transition-colors"
          >
            <Download className="w-4 h-4" />
            Download trestle-seed-{getActiveProjectId()}.json
          </a>

          <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
            <div className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5 text-cyan-400" />
              CI/CD Boot Command (<code className="font-mono">--seed</code> / <code className="font-mono">TRESTLE_SEED_FILE</code>)
            </div>
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono text-[11px] text-cyan-300">
              <span className="truncate">{ciCmd}</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(ciCmd);
                  setCopiedCmd(true);
                  setTimeout(() => setCopiedCmd(false), 1500);
                }}
                className="shrink-0 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {copiedCmd ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </div>

        {/* Import Card */}
        <form
          onSubmit={handleImport}
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4"
        >
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <Upload className="w-4 h-4 text-cyan-400" />
            Import Snapshot JSON
          </h2>

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const file = e.dataTransfer.files?.[0];
              if (file) handleFileDrop(file);
            }}
            className="border border-dashed border-[var(--border-strong)] rounded-lg p-3 text-center bg-[var(--bg-canvas)]"
          >
            <label className="cursor-pointer text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
              Drag & drop <code className="font-mono">trestle-seed.json</code> here or{' '}
              <span className="text-emerald-400 underline">browse file</span>
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileDrop(file);
                }}
              />
            </label>
          </div>

          <textarea
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
            rows={6}
            placeholder='Paste trestle.snapshot.v1 JSON here...'
            className="w-full px-3 py-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] font-mono text-[11px]"
          />

          {parseError && (
            <div className="text-[11px] text-rose-400 font-mono">JSON Parse Error: {parseError}</div>
          )}

          {parsedPreview && (
            <div className="p-2.5 rounded-md border border-cyan-500/30 bg-cyan-500/10 text-[11px] font-mono text-cyan-300">
              Preview: {parsedPreview.schemaVersion || 'unknown'} ·{' '}
              {parsedPreview.projectMeta?.name || 'Unnamed'} ·{' '}
              {parsedPreview.personas?.length ?? 0} personas ·{' '}
              {(parsedPreview.enachMandates?.length ?? 0) + (parsedPreview.upiMandates?.length ?? 0)} mandates
            </div>
          )}

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="importMode"
                checked={importMode === 'replace'}
                onChange={() => setImportMode('replace')}
              />
              Replace Current Project
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="importMode"
                checked={importMode === 'new_project'}
                onChange={() => setImportMode('new_project')}
              />
              Import as New Isolated Project
            </label>
          </div>

          <button
            type="submit"
            disabled={importing || !jsonText.trim() || !!parseError}
            className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-600 text-zinc-950 font-medium text-xs disabled:opacity-50"
          >
            {importing ? 'Importing Snapshot...' : 'Validate & Import Snapshot'}
          </button>
        </form>
      </div>
    </div>
  );
}
