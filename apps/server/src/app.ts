import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import rawBody from 'fastify-raw-body';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { ZodError } from 'zod';
import { buildErrorEnvelope, TrestleError, ERROR_CODES } from '@trestle/shared';
import { createDbConnection, type DbConnection } from './db/client.js';
import { runMigrations } from './db/migrate.js';
import { seedDatabase } from './db/seed.js';
import { systemKeys } from './db/schema.js';
import { registerWorkspaceRoutes } from './modules/workspace/routes.js';
import { registerWebhookRoutes } from './modules/webhooks/routes.js';
import { registerAaRoutes } from './modules/aa/routes.js';
import { processFiSessions } from './modules/aa/worker.js';
import { registerUpiRoutes } from './modules/upi/routes.js';
import { processDelayedUpiSettlements } from './modules/upi/worker.js';
import { registerUpiCollectAndRefundRoutes } from './modules/upi/collect-refunds.js';
import { registerKycRoutes } from './modules/kyc/routes.js';
import { registerRpdAndDigilockerRoutes, processRpdRefunds } from './modules/kyc/rpd-digilocker.js';
import { registerBbpsRoutes } from './modules/bbps/routes.js';
import { registerCryptoPlaygroundRoutes } from './modules/crypto/routes.js';
import { registerObservabilityRoutes } from './modules/observability/routes.js';
import { registerExportRoutes } from './modules/observability/exports.js';
import { registerDxRoutes } from './modules/dx/routes.js';
import { registerSnapshotRoutes } from './modules/snapshots/routes.js';
import { registerPayoutRoutes } from './modules/payouts/routes.js';
import { processPayouts } from './modules/payouts/worker.js';
import { registerEnachRoutes } from './modules/enach/routes.js';
import { registerBureauRoutes } from './modules/bureau/routes.js';
import { registerWorldRoutes } from './world/routes.js';
import { registerLlmsRoute } from './mcp/llms.js';
import { registerMcpHttpRoutes } from './mcp/http.js';
import { importWorkspaceSnapshot } from './modules/snapshots/service.js';
import { DEFAULT_WORKSPACE_ID } from './db/seed.js';
import { extractResourceId, inferRailFromPath, observabilityHub } from './modules/observability/hub.js';
import { apiRequestLogs } from './db/schema.js';
import { startBackgroundWorker, type WorkerHandle } from './workers/engine.js';
import { authenticateRequest } from './middleware/auth.js';
import { checkIdempotency, storeIdempotencyResult } from './middleware/idempotency.js';
import { applyChaosAndLatency } from './middleware/chaos.js';

export interface BuildAppOptions {
  databaseUrl?: string;
  port?: number;
  enableWorker?: boolean;
  mountFrontend?: boolean;
  logger?: boolean;
  seedFile?: string;
}

export interface BuiltApp {
  app: FastifyInstance;
  conn: DbConnection;
  worker?: WorkerHandle;
  seedSummary?: string;
  close: () => Promise<void>;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<BuiltApp> {
  const port = options.port ?? Number(process.env.PORT || 4000);
  const conn = await createDbConnection(options.databaseUrl);
  await runMigrations(conn);
  await seedDatabase(conn.db, port);

  let seedSummary: string | undefined;
  const seedFilePath = options.seedFile ?? process.env.TRESTLE_SEED_FILE;
  if (seedFilePath && seedFilePath.trim().length > 0) {
    const resolved = path.resolve(seedFilePath.trim());
    const raw = fs.readFileSync(resolved, 'utf8');
    const json = JSON.parse(raw);
    const res = await importWorkspaceSnapshot(conn.db, DEFAULT_WORKSPACE_ID, json, 'replace');
    seedSummary = `Loaded seed snapshot: ${seedFilePath.trim()} (${res.summary.personas} personas, ${res.summary.mandates} mandates)`;
  }

  const app = Fastify({
    logger: options.logger ?? false,
  });

  const corsEnv = process.env.CORS_ORIGINS || '*';
  const corsOrigin =
    corsEnv === '*'
      ? true
      : corsEnv
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

  await app.register(cors, {
    origin: corsOrigin,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'x-client-id',
      'x-client-secret',
      'x-product-instance-id',
      'Idempotency-Key',
      'x-jws-signature',
      'x-trestle-crypto-mode',
      'x-trestle-console',
    ],
    exposedHeaders: [
      'x-trestle-trace-id',
      'x-idempotent-replayed',
      'x-idempotency-replayed',
    ],
  });

  await app.register(rawBody, {
    field: 'rawBody',
    global: true,
    encoding: false,
    runFirst: true,
  });

  await app.register(multipart, {
    limits: {
      fileSize: 10 * 1024 * 1024, // 10 MB
    },
  });

  // Allow empty/form-urlencoded POSTs (e.g. PowerShell Invoke-RestMethod without -Body)
  app.addContentTypeParser('application/x-www-form-urlencoded', (_req, payload, done) => {
    let data = '';
    payload.on('data', (chunk) => {
      data += chunk;
    });
    payload.on('end', () => {
      done(null, data ? Object.fromEntries(new URLSearchParams(data)) : {});
    });
  });

  // Assign traceId and start timer on every request
  app.addHook('onRequest', async (request) => {
    request.traceId = `trc_${crypto.randomBytes(8).toString('hex')}`;
    (request as unknown as { _startMs?: number })._startMs = Date.now();
  });

  // Central Auth, Idempotency & Chaos preHandler for /api/v2/* and Setu aliases
  app.addHook('preHandler', async (request, reply) => {
    const urlPath = request.url.split('?')[0];
    const isSetuAlias =
      urlPath === '/consents' ||
      urlPath.startsWith('/consents/') ||
      urlPath === '/sessions' ||
      urlPath.startsWith('/sessions/') ||
      urlPath.startsWith('/api/verify/');

    if (!urlPath.startsWith('/api/v2/') && !isSetuAlias) return;

    // Public unauthenticated endpoints
    if (urlPath.startsWith('/api/v2/sim/webhook-sink/') && request.method === 'POST') {
      return;
    }

    // Browser asset & SSE/SDK download endpoints default to dev_sandbox_01 if no auth headers sent
    const isBrowserAsset =
      request.method === 'GET' &&
      (urlPath.endsWith('/image') ||
        urlPath.endsWith('/source-pdf') ||
        urlPath.endsWith('/signed-pdf') ||
        urlPath === '/api/v2/stream/events' ||
        urlPath === '/api/v2/snapshots/export' ||
        urlPath.startsWith('/api/v2/sdk/') ||
        urlPath.startsWith('/api/v2/export/'));
    if (
      isBrowserAsset &&
      !request.headers.authorization &&
      !request.headers['x-client-id'] &&
      !request.headers['x-trestle-console']
    ) {
      request.headers['x-trestle-console'] = '1';
      const qWs = (request.query as { workspaceId?: string }).workspaceId;
      if (qWs) {
        request.headers['x-trestle-workspace-id'] = qWs;
      }
    }

    const ws = await authenticateRequest(conn.db, request, reply, {
      allowConsoleBypass: true,
    });

    // Skip chaos on workspace config & reset routes so user can always disable chaos
    if (!urlPath.startsWith('/api/v2/workspaces/') && urlPath !== '/api/v2/sim/reset') {
      await applyChaosAndLatency(ws);
    }

    const replayed = await checkIdempotency(conn.db, request, reply);
    if (replayed) {
      return reply;
    }
  });

  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('x-trestle-trace-id', request.traceId);

    if (
      request.workspace &&
      request.headers['idempotency-key'] &&
      !reply.getHeader('x-idempotent-replayed') &&
      typeof payload === 'string'
    ) {
      const headers: Record<string, string> = {};
      const rawHeaders = reply.getHeaders();
      for (const [k, v] of Object.entries(rawHeaders)) {
        if (typeof v === 'string') headers[k] = v;
      }
      await storeIdempotencyResult(conn.db, request, reply.statusCode, headers, payload);
    }

    // Capture incoming API request logs & broadcast SSE pulse
    const urlPath = request.url.split('?')[0];
    const isLoggablePath =
      urlPath.startsWith('/api/v2/') ||
      urlPath.startsWith('/v1/') ||
      urlPath === '/consents' ||
      urlPath.startsWith('/consents/') ||
      urlPath === '/sessions' ||
      urlPath.startsWith('/sessions/') ||
      urlPath.startsWith('/api/verify/');

    const isInternalObservability =
      urlPath === '/api/v2/stream/events' ||
      urlPath.startsWith('/api/v2/logs') ||
      urlPath.startsWith('/api/v2/inspector/') ||
      (urlPath === '/api/v2/webhooks/deliveries' && request.method === 'GET') ||
      (urlPath === '/api/v2/sim/webhook-sink' && (request.method === 'GET' || request.method === 'DELETE'));

    if (isLoggablePath && !isInternalObservability && request.method !== 'OPTIONS') {
      const startMs = (request as unknown as { _startMs?: number })._startMs ?? Date.now();
      const latencyMs = Math.max(0, Date.now() - startMs);
      const reqBodyText = Buffer.isBuffer(request.rawBody)
        ? request.rawBody.toString('utf8').slice(0, 16384)
        : typeof request.rawBody === 'string'
          ? request.rawBody.slice(0, 16384)
          : null;
      const respBodyText = typeof payload === 'string' ? payload.slice(0, 16384) : null;
      const resourceId = extractResourceId(urlPath, respBodyText);

      let errorCode: string | null = null;
      if (reply.statusCode >= 400 && respBodyText) {
        try {
          errorCode = (JSON.parse(respBodyText) as { error?: { code?: string } })?.error?.code ?? null;
        } catch {
          // ignore
        }
      }

      const redactedHeaders: Record<string, string> = {};
      for (const [k, v] of Object.entries(request.headers)) {
        if (typeof v !== 'string') continue;
        if (k.toLowerCase() === 'x-client-secret' || k.toLowerCase() === 'authorization') {
          redactedHeaders[k] = v.length > 10 ? `${v.slice(0, 6)}...${v.slice(-4)}` : '***';
        } else {
          redactedHeaders[k] = v;
        }
      }

      const source = request.headers['x-trestle-console'] === '1' ? 'CONSOLE_UI' : 'EXTERNAL_APP';
      const logEntry = {
        id: `req_${crypto.randomBytes(8).toString('hex')}`,
        workspaceId: request.workspace?.id || 'dev_sandbox_01',
        traceId: request.traceId,
        method: request.method,
        path: urlPath,
        queryJson: (request.query as Record<string, unknown>) || {},
        statusCode: reply.statusCode,
        latencyMs,
        requestHeadersJson: redactedHeaders,
        requestBodyText: reqBodyText,
        responseBodyText: respBodyText,
        resourceId,
        source,
        errorCode,
      };

      try {
        await conn.db.insert(apiRequestLogs).values(logEntry);
        observabilityHub.emitEvent('api.request', logEntry);
        observabilityHub.emitEvent('topology.pulse', {
          workspaceId: logEntry.workspaceId,
          rail: inferRailFromPath(urlPath),
          method: request.method,
          path: urlPath,
          statusCode: reply.statusCode,
          latencyMs,
          source,
          resourceId,
        });
      } catch {
        // never fail request on logging error
      }
    }

    return payload;
  });

  // Canonical Error Handler
  app.setErrorHandler((error, request, reply) => {
    const traceId = request.traceId || `trc_${crypto.randomBytes(8).toString('hex')}`;

    if (error instanceof TrestleError) {
      return reply
        .status(error.statusCode)
        .send(buildErrorEnvelope(error.code, error.message, traceId, error.details));
    }

    if (error instanceof ZodError) {
      return reply
        .status(400)
        .send(
          buildErrorEnvelope(
            ERROR_CODES.VALIDATION_ERROR,
            'Request validation failed',
            traceId,
            { issues: error.issues },
          ),
        );
    }

    const fastifyErr = error as { statusCode?: number; code?: string; message?: string };
    if (fastifyErr.statusCode && fastifyErr.statusCode < 500) {
      return reply
        .status(fastifyErr.statusCode)
        .send(
          buildErrorEnvelope(
            fastifyErr.code || ERROR_CODES.VALIDATION_ERROR,
            fastifyErr.message || 'Bad Request',
            traceId,
          ),
        );
    }

    request.log?.error?.(error);
    return reply
      .status(500)
      .send(
        buildErrorEnvelope(
          ERROR_CODES.INTERNAL_ERROR,
          fastifyErr.message || 'Internal Server Error',
          traceId,
        ),
      );
  });

  // Health Check
  app.get('/health', async () => {
    let lanIp = '127.0.0.1';
    for (const entries of Object.values(os.networkInterfaces())) {
      if (!entries) continue;
      for (const e of entries) {
        if (e.family === 'IPv4' && !e.internal) {
          lanIp = e.address;
          break;
        }
      }
      if (lanIp !== '127.0.0.1') break;
    }
    return {
      status: 'ok',
      service: 'trestle',
      driver: conn.driver,
      lanIp,
      timestamp: new Date().toISOString(),
    };
  });

  // JWKS endpoint
  app.get('/.well-known/jwks.json', async () => {
    const keys = await conn.db.select().from(systemKeys);
    return {
      keys: keys.map((k) => k.publicJwk),
    };
  });

  // Register domain modules
  registerWorkspaceRoutes(app, conn);
  registerWebhookRoutes(app, conn);
  registerAaRoutes(app, conn);
  registerUpiRoutes(app, conn);
  registerUpiCollectAndRefundRoutes(app, conn);
  registerKycRoutes(app, conn);
  registerRpdAndDigilockerRoutes(app, conn);
  registerBbpsRoutes(app, conn);
  registerCryptoPlaygroundRoutes(app, conn);
  registerObservabilityRoutes(app, conn);
  registerExportRoutes(app);
  registerSnapshotRoutes(app, conn);
  registerPayoutRoutes(app, conn);
  registerEnachRoutes(app, conn);
  registerBureauRoutes(app, conn);
  registerWorldRoutes(app, conn);
  registerLlmsRoute(app);
  registerMcpHttpRoutes(app, conn);
  registerDxRoutes(app);

  if (options.mountFrontend) {
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    const webRoot = path.resolve(__dirname, '../../web');
    const webDist = path.join(webRoot, 'dist');
    const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(webDist);

    if (isProd) {
      await app.register(fastifyStatic, {
        root: webDist,
        wildcard: false,
      });
      app.setNotFoundHandler((request, reply) => {
        const urlPath = request.url.split('?')[0];
        if (
          urlPath.startsWith('/api/') ||
          urlPath.startsWith('/v1/') ||
          urlPath.startsWith('/.well-known/')
        ) {
          return reply
            .status(404)
            .send(buildErrorEnvelope(ERROR_CODES.NOT_FOUND, `Route ${request.method} ${urlPath} not found`, request.traceId));
        }
        return reply.sendFile('index.html');
      });
    } else if (fs.existsSync(webRoot)) {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        root: webRoot,
        server: {
          middlewareMode: true,
          hmr: { server: app.server },
          watch: { ignored: ['**/dist/**', '**/node_modules/**'] },
        },
        appType: 'spa',
      });
      app.addHook('onClose', async () => {
        await vite.close();
      });
      app.setNotFoundHandler((request, reply) => {
        const urlPath = request.url.split('?')[0];
        if (
          urlPath.startsWith('/api/') ||
          urlPath.startsWith('/v1/') ||
          urlPath.startsWith('/.well-known/')
        ) {
          return reply
            .status(404)
            .send(buildErrorEnvelope(ERROR_CODES.NOT_FOUND, `Route ${request.method} ${urlPath} not found`, request.traceId));
        }
        reply.hijack();
        vite.middlewares(request.raw, reply.raw, () => {
          reply.raw.statusCode = 404;
          reply.raw.end('Not Found');
        });
      });
    }
  }

  const worker = options.enableWorker
    ? startBackgroundWorker(conn, [
        processFiSessions,
        processDelayedUpiSettlements,
        processRpdRefunds,
        processPayouts,
      ])
    : undefined;

  const close = async () => {
    worker?.stop();
    await app.close();
    await conn.close();
  };

  return { app, conn, worker, seedSummary, close };
}
