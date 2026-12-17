import { OpenSetuError, ERROR_CODES } from '@opensetu/shared';
import type { WorkspaceRow } from './auth.js';

export async function applyChaosAndLatency(workspace: WorkspaceRow): Promise<void> {
  if (workspace.latencyMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, workspace.latencyMs));
  }

  const rate = Number(workspace.chaosRate);
  if (rate > 0 && Math.random() < rate) {
    const use429 = Math.random() < 0.35;
    throw new OpenSetuError(
      use429 ? 429 : 500,
      use429 ? ERROR_CODES.RATE_LIMIT_EXCEEDED : ERROR_CODES.CHAOS_INJECTED,
      use429
        ? 'Simulated 429 Too Many Requests injected by workspace chaos configuration.'
        : 'Simulated 500 Internal Server Error injected by workspace chaos configuration.',
    );
  }
}
