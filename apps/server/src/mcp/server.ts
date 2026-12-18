import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { desc, eq, and, gte } from 'drizzle-orm';
import type { DbConnection } from '../db/client.js';
import {
  apiRequestLogs,
  bureauProfiles,
  webhookDeliveries,
  webhookSinkMessages,
  workspaces,
} from '../db/schema.js';
import { listPersonasWithAccounts } from '../modules/aa/fip-service.js';
import { NPCI_RETURN_CODES } from '../modules/enach/routes.js';
import { buildOpenApiSpec } from '../modules/dx/openapi.js';
import { observabilityHub } from '../modules/observability/hub.js';
import { buildLlmsTxt, MAGIC_INPUTS_DATA } from './llms.js';

function mcpSchema<T extends z.ZodRawShape>(
  shape: T,
  properties: Record<string, unknown>,
  required?: string[],
) {
  const schema = z.object(shape);
  return {
    '~standard': {
      version: 1 as const,
      vendor: 'trestle-zod',
      validate(value: unknown) {
        const res = schema.safeParse(value ?? {});
        if (res.success) return { value: res.data };
        return {
          issues: res.error.issues.map((i) => ({ message: i.message, path: i.path })),
        };
      },
      jsonSchema: {
        input: () => ({
          type: 'object',
          properties,
          ...(required && required.length > 0 ? { required } : {}),
        }),
        output: () => ({ type: 'object' }),
      },
      types: undefined as unknown as {
        input: z.input<typeof schema>;
        output: z.output<typeof schema>;
      },
    },
  };
}

export interface McpToolCallLog {
  id: string;
  toolName: string;
  workspaceId: string;
  args: Record<string, unknown>;
  status: 'OK' | 'ERROR';
  durationMs: number;
  summary: string;
  timestamp: string;
}

const MAX_MCP_CALL_LOGS = 50;
const recentMcpCalls: McpToolCallLog[] = [];

export function getRecentMcpCalls(): McpToolCallLog[] {
  return [...recentMcpCalls];
}

export const MCP_TOOLS_CATALOG = [
  { name: 'trestle_list_projects', description: 'List all isolated projects and active credentials' },
  { name: 'trestle_get_recent_api_logs', description: 'Fetch latest HTTP logs (filterable by statusClass: 4xx | 5xx | all)' },
  { name: 'trestle_inspect_object', description: 'Inspect full lifecycle state machine & correlated webhooks for any ID' },
  { name: 'trestle_list_webhooks', description: 'Inspect outbound webhook deliveries and built-in sink messages' },
  { name: 'trestle_replay_webhook', description: 'Replay a failed or dead-letter webhook delivery' },
  { name: 'trestle_list_personas', description: 'Inspect all personas, VUAs, balances, FIPs, and credit scores' },
  { name: 'trestle_inject_transaction', description: 'Inject a realistic debit/credit transaction into any persona account' },
  { name: 'trestle_trigger_scenario', description: 'Fire fraud_mule_burst, bank_outage_partial, emi_bounce_event, webhook_retry_storm, or reset_all_healthy' },
  { name: 'trestle_pull_bureau_report', description: 'Pull synthetic CIBIL/Experian/CRIF JSON for a persona or PAN' },
  { name: 'trestle_simulate_payout_reversal', description: 'Simulate a bank reversal on any PROCESSED payout' },
  { name: 'trestle_reset_project', description: 'Wipe & deterministically re-seed a project cleanly between test runs' },
];

export const MCP_RESOURCES_CATALOG = [
  { uri: 'trestle://llms', name: 'Trestle llms.txt', mimeType: 'text/plain' },
  { uri: 'trestle://openapi', name: 'OpenAPI 3.1 Specification', mimeType: 'application/json' },
  { uri: 'trestle://magic-inputs', name: 'Master Magic Test Inputs', mimeType: 'application/json' },
  { uri: 'trestle://enach-codes', name: 'NPCI eNACH Return vs. Reject Codes', mimeType: 'application/json' },
];

function recordMcpCall(entry: McpToolCallLog) {
  recentMcpCalls.unshift(entry);
  if (recentMcpCalls.length > MAX_MCP_CALL_LOGS) {
    recentMcpCalls.length = MAX_MCP_CALL_LOGS;
  }
  observabilityHub.emitEvent('mcp.tool_call', entry as unknown as Record<string, unknown>);
}

async function runTool<T>(
  toolName: string,
  workspaceId: string,
  args: Record<string, unknown>,
  fn: () => Promise<{ summary: string; data: T }>,
) {
  const start = Date.now();
  try {
    const { summary, data } = await fn();
    recordMcpCall({
      id: `mcp_${crypto.randomBytes(6).toString('hex')}`,
      toolName,
      workspaceId,
      args,
      status: 'OK',
      durationMs: Date.now() - start,
      summary,
      timestamp: new Date().toISOString(),
    });
    return {
      content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
    };
  } catch (err) {
    const msg = (err as Error).message;
    recordMcpCall({
      id: `mcp_${crypto.randomBytes(6).toString('hex')}`,
      toolName,
      workspaceId,
      args,
      status: 'ERROR',
      durationMs: Date.now() - start,
      summary: msg,
      timestamp: new Date().toISOString(),
    });
    return {
      isError: true,
      content: [{ type: 'text' as const, text: JSON.stringify({ error: msg }) }],
    };
  }
}

export function createTrestleMcpServer(
  app: FastifyInstance,
  conn: DbConnection,
  serverUrl: string,
): McpServer {
  const { db } = conn;
  const server = new McpServer({
    name: 'trestle-fintech-simulator',
    version: '1.0.0',
  });

  // 1. trestle_list_projects
  server.registerTool(
    'trestle_list_projects',
    {
      description: 'List all isolated Trestle projects and their active credentials',
      inputSchema: mcpSchema({}, {}),
    },
    async () =>
      runTool('trestle_list_projects', 'system', {}, async () => {
        const rows = await db.select().from(workspaces);
        const projects = rows.map((w) => ({
          id: w.id,
          name: w.name,
          clientId: w.clientId,
          clientSecretPreview: w.clientSecretPreview,
          productInstanceId: w.productInstanceId,
          worldMode: w.worldMode,
          cryptoMode: w.cryptoMode,
          virtualNow: w.virtualNow.toISOString(),
        }));
        return { summary: `Listed ${projects.length} projects`, data: { projects } };
      }),
  );

  // 2. trestle_get_recent_api_logs
  server.registerTool(
    'trestle_get_recent_api_logs',
    {
      description: 'Fetch latest HTTP API logs to diagnose 4xx/5xx errors in your app',
      inputSchema: mcpSchema(
        {
          workspaceId: z.string().default('dev_sandbox_01'),
          statusClass: z.enum(['all', '4xx', '5xx']).default('all'),
          limit: z.number().int().min(1).max(100).default(20),
        },
        {
          workspaceId: { type: 'string', default: 'dev_sandbox_01' },
          statusClass: { type: 'string', enum: ['all', '4xx', '5xx'], default: 'all' },
          limit: { type: 'number', default: 20 },
        },
      ),
    },
    async ({ workspaceId, statusClass, limit }) =>
      runTool('trestle_get_recent_api_logs', workspaceId, { statusClass, limit }, async () => {
        const rows = await db
          .select()
          .from(apiRequestLogs)
          .where(
            statusClass === '5xx'
              ? and(eq(apiRequestLogs.workspaceId, workspaceId), gte(apiRequestLogs.statusCode, 500))
              : statusClass === '4xx'
                ? and(eq(apiRequestLogs.workspaceId, workspaceId), gte(apiRequestLogs.statusCode, 400))
                : eq(apiRequestLogs.workspaceId, workspaceId),
          )
          .orderBy(desc(apiRequestLogs.createdAt))
          .limit(limit);

        const filtered =
          statusClass === '4xx'
            ? rows.filter((r) => r.statusCode >= 400 && r.statusCode < 500)
            : rows;
        return {
          summary: `Fetched ${filtered.length} ${statusClass} logs`,
          data: { logs: filtered },
        };
      }),
  );

  // 3. trestle_inspect_object
  server.registerTool(
    'trestle_inspect_object',
    {
      description: 'Inspect full lifecycle state machine, correlated webhooks, and causal ripples for any resource ID',
      inputSchema: mcpSchema(
        {
          resourceId: z.string().min(1),
          workspaceId: z.string().default('dev_sandbox_01'),
        },
        {
          resourceId: { type: 'string' },
          workspaceId: { type: 'string', default: 'dev_sandbox_01' },
        },
        ['resourceId'],
      ),
    },
    async ({ resourceId, workspaceId }) =>
      runTool('trestle_inspect_object', workspaceId, { resourceId }, async () => {
        const res = await app.inject({
          method: 'GET',
          url: `/api/v2/inspector/${encodeURIComponent(resourceId)}`,
          headers: { 'x-trestle-console': '1', 'x-trestle-workspace-id': workspaceId },
        });
        const data = res.json();
        if (res.statusCode >= 400) {
          throw new Error(data?.error?.message || `Inspector returned ${res.statusCode}`);
        }
        return { summary: `Inspected ${resourceId} (${data.currentStatus})`, data };
      }),
  );

  // 4. trestle_list_webhooks
  server.registerTool(
    'trestle_list_webhooks',
    {
      description: 'Inspect outbound webhook deliveries and built-in sink messages',
      inputSchema: mcpSchema(
        {
          workspaceId: z.string().default('dev_sandbox_01'),
          limit: z.number().int().min(1).max(50).default(20),
        },
        {
          workspaceId: { type: 'string', default: 'dev_sandbox_01' },
          limit: { type: 'number', default: 20 },
        },
      ),
    },
    async ({ workspaceId, limit }) =>
      runTool('trestle_list_webhooks', workspaceId, { limit }, async () => {
        const deliveries = await db
          .select()
          .from(webhookDeliveries)
          .where(eq(webhookDeliveries.workspaceId, workspaceId))
          .orderBy(desc(webhookDeliveries.createdAt))
          .limit(limit);
        const sinkMessages = await db
          .select()
          .from(webhookSinkMessages)
          .where(eq(webhookSinkMessages.workspaceId, workspaceId))
          .orderBy(desc(webhookSinkMessages.receivedAt))
          .limit(limit);
        return {
          summary: `${deliveries.length} deliveries, ${sinkMessages.length} sink messages`,
          data: { deliveries, sinkMessages },
        };
      }),
  );

  // 5. trestle_replay_webhook
  server.registerTool(
    'trestle_replay_webhook',
    {
      description: 'Replay a failed or dead-letter webhook delivery',
      inputSchema: mcpSchema(
        {
          deliveryId: z.string().min(1),
          workspaceId: z.string().default('dev_sandbox_01'),
        },
        {
          deliveryId: { type: 'string' },
          workspaceId: { type: 'string', default: 'dev_sandbox_01' },
        },
        ['deliveryId'],
      ),
    },
    async ({ deliveryId, workspaceId }) =>
      runTool('trestle_replay_webhook', workspaceId, { deliveryId }, async () => {
        const res = await app.inject({
          method: 'POST',
          url: `/api/v2/webhooks/${encodeURIComponent(deliveryId)}/replay`,
          headers: { 'x-trestle-console': '1', 'x-trestle-workspace-id': workspaceId },
          payload: {},
        });
        const data = res.json();
        if (res.statusCode >= 400) {
          throw new Error(data?.error?.message || `Replay returned ${res.statusCode}`);
        }
        return { summary: `Replayed webhook ${deliveryId}`, data };
      }),
  );

  // 6. trestle_list_personas
  server.registerTool(
    'trestle_list_personas',
    {
      description: 'Inspect all personas, VUAs, bank balances, and credit scores in the active project',
      inputSchema: mcpSchema(
        {
          workspaceId: z.string().default('dev_sandbox_01'),
        },
        {
          workspaceId: { type: 'string', default: 'dev_sandbox_01' },
        },
      ),
    },
    async ({ workspaceId }) =>
      runTool('trestle_list_personas', workspaceId, {}, async () => {
        const personas = await listPersonasWithAccounts(db, workspaceId);
        const bureaus = await db
          .select()
          .from(bureauProfiles)
          .where(eq(bureauProfiles.workspaceId, workspaceId));

        const enriched = personas.map((p) => {
          const b = bureaus.find((bp) => bp.pan === p.pan);
          return {
            id: p.id,
            fullName: p.fullName,
            vua: p.vua,
            pan: p.pan,
            mobile: p.mobile,
            personaTag: p.personaTag,
            bureauScore: b?.score ?? -1,
            bureauBand: b?.scoreBand ?? 'NTC',
            accounts: p.accounts.map((a) => ({
              id: a.id,
              fipId: a.fipId,
              fiType: a.fiType,
              maskedAccNumber: a.maskedAccNumber,
              ifscCode: a.ifscCode,
              currentBalanceInr: a.currentBalance,
              currentBalancePaise: a.currentBalancePaise,
            })),
          };
        });
        return { summary: `Listed ${enriched.length} personas`, data: { personas: enriched } };
      }),
  );

  // 7. trestle_inject_transaction
  server.registerTool(
    'trestle_inject_transaction',
    {
      description: 'Inject a realistic CREDIT or DEBIT transaction into any persona deposit account',
      inputSchema: mcpSchema(
        {
          accountId: z.string().min(1),
          type: z.enum(['CREDIT', 'DEBIT']),
          mode: z.enum(['UPI', 'NEFT', 'IMPS', 'ATM', 'CARD', 'ACH', 'INTEREST', 'FT', 'OTHERS']).default('UPI'),
          amount: z.string().regex(/^\d+(\.\d{1,2})?$/),
          narration: z.string().min(1),
          workspaceId: z.string().default('dev_sandbox_01'),
        },
        {
          accountId: { type: 'string' },
          type: { type: 'string', enum: ['CREDIT', 'DEBIT'] },
          mode: { type: 'string', default: 'UPI' },
          amount: { type: 'string' },
          narration: { type: 'string' },
          workspaceId: { type: 'string', default: 'dev_sandbox_01' },
        },
        ['accountId', 'type', 'amount', 'narration'],
      ),
    },
    async ({ accountId, type, mode, amount, narration, workspaceId }) =>
      runTool('trestle_inject_transaction', workspaceId, { accountId, type, amount }, async () => {
        const res = await app.inject({
          method: 'POST',
          url: '/api/v2/sim/fip/inject-transaction',
          headers: { 'x-trestle-console': '1', 'x-trestle-workspace-id': workspaceId },
          payload: { accountId, type, mode, amount, narration },
        });
        const data = res.json();
        if (res.statusCode >= 400) {
          throw new Error(data?.error?.message || `Inject returned ${res.statusCode}`);
        }
        return { summary: `Injected ₹${amount} ${type} into ${accountId}`, data };
      }),
  );

  // 8. trestle_trigger_scenario
  server.registerTool(
    'trestle_trigger_scenario',
    {
      description: 'Trigger a 1-click scenario preset (fraud_mule_burst, bank_outage_partial, emi_bounce_event, webhook_retry_storm, reset_all_healthy)',
      inputSchema: mcpSchema(
        {
          scenarioId: z.enum([
            'fraud_mule_burst',
            'bank_outage_partial',
            'emi_bounce_event',
            'webhook_retry_storm',
            'reset_all_healthy',
          ]),
          workspaceId: z.string().default('dev_sandbox_01'),
        },
        {
          scenarioId: {
            type: 'string',
            enum: [
              'fraud_mule_burst',
              'bank_outage_partial',
              'emi_bounce_event',
              'webhook_retry_storm',
              'reset_all_healthy',
            ],
          },
          workspaceId: { type: 'string', default: 'dev_sandbox_01' },
        },
        ['scenarioId'],
      ),
    },
    async ({ scenarioId, workspaceId }) =>
      runTool('trestle_trigger_scenario', workspaceId, { scenarioId }, async () => {
        const res = await app.inject({
          method: 'POST',
          url: `/api/v2/sim/scenarios/${scenarioId}/trigger`,
          headers: { 'x-trestle-console': '1', 'x-trestle-workspace-id': workspaceId },
          payload: {},
        });
        const data = res.json();
        if (res.statusCode >= 400) {
          throw new Error(data?.error?.message || `Scenario returned ${res.statusCode}`);
        }
        return { summary: `Triggered scenario ${scenarioId}`, data };
      }),
  );

  // 9. trestle_pull_bureau_report
  server.registerTool(
    'trestle_pull_bureau_report',
    {
      description: 'Pull a synthetic CIBIL/Experian/CRIF credit report for any persona PAN',
      inputSchema: mcpSchema(
        {
          pan: z.string().length(10),
          bureau: z.enum(['CIBIL', 'EXPERIAN', 'CRIF']).default('CIBIL'),
          purpose: z.string().default('CREDIT_UNDERWRITING'),
          workspaceId: z.string().default('dev_sandbox_01'),
        },
        {
          pan: { type: 'string' },
          bureau: { type: 'string', enum: ['CIBIL', 'EXPERIAN', 'CRIF'], default: 'CIBIL' },
          purpose: { type: 'string', default: 'CREDIT_UNDERWRITING' },
          workspaceId: { type: 'string', default: 'dev_sandbox_01' },
        },
        ['pan'],
      ),
    },
    async ({ pan, bureau, purpose, workspaceId }) =>
      runTool('trestle_pull_bureau_report', workspaceId, { pan, bureau }, async () => {
        const res = await app.inject({
          method: 'POST',
          url: '/api/v2/bureau/report',
          headers: { 'x-trestle-console': '1', 'x-trestle-workspace-id': workspaceId },
          payload: {
            bureau,
            pan,
            consent: {
              purpose,
              consentText: 'AI agent MCP bureau report pull',
              consentTimestamp: new Date().toISOString(),
            },
          },
        });
        const data = res.json();
        if (res.statusCode >= 400) {
          throw new Error(data?.error?.message || `Bureau pull returned ${res.statusCode}`);
        }
        return { summary: `Pulled ${bureau} for ${pan} (Score: ${data.score})`, data };
      }),
  );

  // 10. trestle_simulate_payout_reversal
  server.registerTool(
    'trestle_simulate_payout_reversal',
    {
      description: 'Simulate a bank reversal on a PROCESSED payout to test reconciliation',
      inputSchema: mcpSchema(
        {
          payoutId: z.string().min(1),
          reason: z.string().default('SIMULATED_BANK_REVERSAL'),
          workspaceId: z.string().default('dev_sandbox_01'),
        },
        {
          payoutId: { type: 'string' },
          reason: { type: 'string', default: 'SIMULATED_BANK_REVERSAL' },
          workspaceId: { type: 'string', default: 'dev_sandbox_01' },
        },
        ['payoutId'],
      ),
    },
    async ({ payoutId, reason, workspaceId }) =>
      runTool('trestle_simulate_payout_reversal', workspaceId, { payoutId }, async () => {
        const res = await app.inject({
          method: 'POST',
          url: `/api/v2/sim/payouts/${encodeURIComponent(payoutId)}/reverse`,
          headers: { 'x-trestle-console': '1', 'x-trestle-workspace-id': workspaceId },
          payload: { reason },
        });
        const data = res.json();
        if (res.statusCode >= 400) {
          throw new Error(data?.error?.message || `Reversal returned ${res.statusCode}`);
        }
        return { summary: `Reversed payout ${payoutId}`, data };
      }),
  );

  // 11. trestle_reset_project
  server.registerTool(
    'trestle_reset_project',
    {
      description: 'Wipe and deterministically re-seed a project cleanly between test runs',
      inputSchema: mcpSchema(
        {
          workspaceId: z.string().default('dev_sandbox_01'),
        },
        {
          workspaceId: { type: 'string', default: 'dev_sandbox_01' },
        },
      ),
    },
    async ({ workspaceId }) =>
      runTool('trestle_reset_project', workspaceId, {}, async () => {
        const res = await app.inject({
          method: 'POST',
          url: '/api/v2/sim/reset',
          headers: { 'x-trestle-console': '1', 'x-trestle-workspace-id': workspaceId },
          payload: {},
        });
        const data = res.json();
        if (res.statusCode >= 400) {
          throw new Error(data?.error?.message || `Reset returned ${res.statusCode}`);
        }
        return { summary: `Reset project ${workspaceId}`, data };
      }),
  );

  // --- 4 Read-Only MCP Resources ---
  server.registerResource(
    'trestle-llms',
    'trestle://llms',
    {
      title: 'Trestle llms.txt',
      description: 'Plain-text documentation, endpoints, and magic test inputs for Trestle',
      mimeType: 'text/plain',
    },
    async (uri) => ({
      contents: [{ uri: uri.href, text: buildLlmsTxt(serverUrl) }],
    }),
  );

  server.registerResource(
    'trestle-openapi',
    'trestle://openapi',
    {
      title: 'Trestle OpenAPI 3.1 Spec',
      description: 'Live OpenAPI 3.1 JSON specification',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [{ uri: uri.href, text: JSON.stringify(buildOpenApiSpec(serverUrl), null, 2) }],
    }),
  );

  server.registerResource(
    'trestle-magic-inputs',
    'trestle://magic-inputs',
    {
      title: 'Trestle Magic Test Inputs',
      description: 'Deterministic QA/CI test inputs across all FinTech rails',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [{ uri: uri.href, text: JSON.stringify(MAGIC_INPUTS_DATA, null, 2) }],
    }),
  );

  server.registerResource(
    'trestle-enach-codes',
    'trestle://enach-codes',
    {
      title: 'NPCI eNACH Bounce Codes',
      description: 'NPCI Technical Reject vs. Capacity/Intent/Account Status Return taxonomy',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [{ uri: uri.href, text: JSON.stringify(NPCI_RETURN_CODES, null, 2) }],
    }),
  );

  return server;
}
