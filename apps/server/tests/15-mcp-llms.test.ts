import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp, type BuiltApp } from '../src/app.js';

describe('Phase V4 — Local MCP Server (/mcp) & /llms.txt', () => {
  let built: BuiltApp;

  const mcpHeaders = {
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
  };

  beforeAll(async () => {
    built = await buildApp({ databaseUrl: 'memory://', enableWorker: false });
  });

  afterAll(async () => {
    await built.close();
  });

  it('serves dynamic GET /llms.txt with endpoints, magic inputs, and MCP config', async () => {
    const res = await built.app.inject({
      method: 'GET',
      url: '/llms.txt',
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/plain');
    expect(res.body).toContain('/api/v2/payouts');
    expect(res.body).toContain('/api/v2/enach/mandates');
    expect(res.body).toContain('/api/v2/bureau/report');
    expect(res.body).toContain('/mcp');
  });

  it('handles MCP initialize, tools/list (11), resources/list (4), resources/read, and tool calls over /mcp', async () => {
    // 1. initialize
    const initRes = await built.app.inject({
      method: 'POST',
      url: '/mcp',
      headers: mcpHeaders,
      payload: {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'vitest-mcp-client', version: '1.0.0' },
        },
      },
    });
    expect(initRes.statusCode).toBe(200);
    expect(initRes.json().result.serverInfo.name).toBe('trestle-fintech-simulator');

    // 2. tools/list
    const toolsRes = await built.app.inject({
      method: 'POST',
      url: '/mcp',
      headers: mcpHeaders,
      payload: { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
    });
    expect(toolsRes.statusCode).toBe(200);
    const toolNames = toolsRes.json().result.tools.map((t: { name: string }) => t.name);
    expect(toolNames).toHaveLength(11);
    expect(toolNames).toContain('trestle_list_personas');
    expect(toolNames).toContain('trestle_pull_bureau_report');
    expect(toolNames).toContain('trestle_simulate_payout_reversal');

    // 3. resources/list & resources/read
    const resList = await built.app.inject({
      method: 'POST',
      url: '/mcp',
      headers: mcpHeaders,
      payload: { jsonrpc: '2.0', id: 3, method: 'resources/list', params: {} },
    });
    expect(resList.statusCode).toBe(200);
    expect(resList.json().result.resources).toHaveLength(4);

    const readRes = await built.app.inject({
      method: 'POST',
      url: '/mcp',
      headers: mcpHeaders,
      payload: {
        jsonrpc: '2.0',
        id: 4,
        method: 'resources/read',
        params: { uri: 'trestle://magic-inputs' },
      },
    });
    expect(readRes.statusCode).toBe(200);
    expect(readRes.json().result.contents[0].text).toContain('123456');

    // 4. tools/call -> trestle_list_personas
    const listPersonas = await built.app.inject({
      method: 'POST',
      url: '/mcp',
      headers: mcpHeaders,
      payload: {
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: { name: 'trestle_list_personas', arguments: { workspaceId: 'dev_sandbox_01' } },
      },
    });
    expect(listPersonas.statusCode).toBe(200);
    const personasPayload = JSON.parse(listPersonas.json().result.content[0].text);
    expect(personasPayload.personas).toHaveLength(8);

    // 5. tools/call -> trestle_pull_bureau_report
    const pullBureau = await built.app.inject({
      method: 'POST',
      url: '/mcp',
      headers: mcpHeaders,
      payload: {
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: {
          name: 'trestle_pull_bureau_report',
          arguments: { pan: 'ABCPD1234E', bureau: 'CIBIL' },
        },
      },
    });
    expect(pullBureau.statusCode).toBe(200);
    const bureauPayload = JSON.parse(pullBureau.json().result.content[0].text);
    expect(bureauPayload.score).toBe(782);

    // 6. Live MCP tool call log recorded
    const callsRes = await built.app.inject({
      method: 'GET',
      url: '/api/v2/mcp/calls',
      headers: { 'x-trestle-console': '1' },
    });
    expect(callsRes.statusCode).toBe(200);
    expect(callsRes.json().calls.length).toBeGreaterThanOrEqual(2);
  });
});
