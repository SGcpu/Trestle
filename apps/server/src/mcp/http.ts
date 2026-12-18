import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { NodeStreamableHTTPServerTransport } from '@modelcontextprotocol/node';
import type { DbConnection } from '../db/client.js';
import {
  createTrestleMcpServer,
  getRecentMcpCalls,
  MCP_RESOURCES_CATALOG,
  MCP_TOOLS_CATALOG,
} from './server.js';

export function registerMcpHttpRoutes(app: FastifyInstance, conn: DbConnection): void {
  const handleMcp = async (request: FastifyRequest, reply: FastifyReply) => {
    const proto = (request.headers['x-forwarded-proto'] as string) || 'http';
    const host = request.headers.host || 'localhost:4000';
    const serverUrl = `${proto}://${host}`;

    const mcpServer = createTrestleMcpServer(app, conn, serverUrl);
    const transport = new NodeStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    reply.hijack();
    await mcpServer.connect(transport);
    try {
      await transport.handleRequest(request.raw, reply.raw, request.body);
    } finally {
      await mcpServer.close();
    }
  };

  app.post('/mcp', handleMcp);
  app.get('/mcp', handleMcp);
  app.delete('/mcp', handleMcp);

  // Studio endpoints for /mcp-studio
  app.get('/api/v2/mcp/calls', async () => ({
    calls: getRecentMcpCalls(),
  }));

  app.get('/api/v2/mcp/catalog', async () => ({
    tools: MCP_TOOLS_CATALOG,
    resources: MCP_RESOURCES_CATALOG,
  }));
}
